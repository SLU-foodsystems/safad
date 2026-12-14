import { parseCsvFile, roundToPrecision, vectorsSum } from "@/lib/utils";

import processTranslationsCsv from "@/data/sfa-to-efsa-processes.csv?raw";
import { ENV_IMPACTS_ZERO } from "./constants";

const SfaEfsaProcessTranslations: Record<string, string> = Object.fromEntries(
  parseCsvFile(processTranslationsCsv)
    .slice(1)
    .map(([sfaName, efsaCode]) => [sfaName, efsaCode])
);

const asNumber = (str: string, elseValue = 0): number => {
  const maybeNumber = Number.parseFloat((str || "").trim());
  return Number.isNaN(maybeNumber) ? elseValue : maybeNumber;
};

const isNumber = (str: string): boolean =>
  !Number.isNaN(Number.parseFloat(str));

const isFx2Code = (maybeCode: string) =>
  !!maybeCode &&
  maybeCode.startsWith("A") &&
  maybeCode.split("#")[0].length === 5;

const isCode = (maybeCode: string | undefined): boolean =>
  !!maybeCode &&
  (maybeCode[0] === "A" || maybeCode[0] === "I") &&
  maybeCode.includes(".");

interface ValidateCsvOptions {
  minRows: number;
  maxRows: number;
  minCols: number;
  maxCols: number;
  checkNotEmpty: boolean;
  checkSingleCol: boolean;
  checkSemiColon: boolean;
}

export enum CsvValidationErrorType {
  MinRows = "MIN_ROWS",
  MaxRows = "MAX_ROWS",
  MinCols = "MIN_COLS",
  MaxCols = "MAX_COLS",
  SingleCol = "SINGLE_COL",
  SemiColon = "SEMI_COLON",
  Empty = "EMPTY",
  Unknown = "UNKNOWN",
  Other = "OTHER",
}

export class CsvValidationError extends Error {
  public readonly type: CsvValidationErrorType;
  public readonly message: string = "";

  constructor(type: CsvValidationErrorType, message?: string) {
    super("Csv Validation Error: " + type);
    this.type = type;
    this.message = message || String(type);
  }
}

function validateCsv(
  csvData: string[][],
  optionOverrides: Partial<ValidateCsvOptions>
): CsvValidationErrorType | null {
  const options: ValidateCsvOptions = {
    minRows: -1,
    minCols: -1,
    maxRows: Number.POSITIVE_INFINITY,
    maxCols: Number.POSITIVE_INFINITY,
    checkNotEmpty: true,
    checkSingleCol: true,
    checkSemiColon: true,
    ...optionOverrides,
  };

  if (
    (options.checkNotEmpty && csvData.length === 0) ||
    csvData.every((row) => row.length === 0)
  ) {
    return CsvValidationErrorType.Empty;
  }

  const firstNRows = csvData.slice(0, 10);
  if (firstNRows.every((row) => row.some((cell) => cell.includes(";")))) {
    return CsvValidationErrorType.SemiColon;
  }

  const nRows = csvData.length;
  const nCols = Math.max(0, ...csvData.map((row) => row.length));

  if (nRows < options.minRows) return CsvValidationErrorType.MinRows;
  if (nRows > options.maxRows) return CsvValidationErrorType.MaxRows;

  if (options.checkSingleCol && nCols <= 1) {
    return CsvValidationErrorType.SingleCol;
  }

  if (nCols < options.minCols) return CsvValidationErrorType.MinCols;
  if (nCols > options.maxCols) return CsvValidationErrorType.MaxCols;

  return null;
}

export function parseEmissionsFactorsPackaging(
  csvString: string,
  delimiter = ","
) {
  const csv = parseCsvFile(csvString, { delimiter })
    .slice(1) // Drop header
    // Remove empty rows
    .filter((row) => row.some((cell) => cell.length > 0));

  // maxCols = 12 for some flexibility for comments etc
  const err = validateCsv(csv, { minCols: 6, maxCols: 10 });
  if (err) {
    throw new CsvValidationError(err);
  }

  return Object.fromEntries(
    csv.map(([packagingCode, _packagingName, ...efs]) => [
      packagingCode,
      efs.map((x) => asNumber(x)),
    ])
  );
}

export function parseEmissionsFactorsEnergy(
  csvString: string,
  delimiter = ","
) {
  const csv = parseCsvFile(csvString, { delimiter }).slice(1); // Drop Header

  const emissionsFactors: Record<string, Record<string, number[]>> = {};

  // maxCols = 9 for some flexibility for comments etc
  const err = validateCsv(csv, { minCols: 5, maxCols: 9 });
  if (err) {
    throw new CsvValidationError(err);
  }

  csv.forEach(([carrier, countryCode, ...ghgsStrs]: string[], idx: number) => {
    const ghgs = ghgsStrs.map((x) => asNumber(x, 0));
    if (!countryCode) {
      throw new Error(
        `Missing countryCode when parsing energy emissions factors file for row ${idx}.`
      );
    }
    emissionsFactors[carrier] ??= {};
    emissionsFactors[carrier][countryCode] = ghgs;
  });

  return emissionsFactors;
}

export function parseEmissionsFactorsTransport(
  csvString: string,
  delimiter = ","
) {
  const csv = parseCsvFile(csvString, { delimiter }).slice(1); // Drop Header

  // maxCols = 12 for some flexibility for comments etc
  const err = validateCsv(csv, { minCols: 7, maxCols: 12 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const results: NestedRecord<string, number[]> = {};

  csv.forEach(
    ([
      consumptionCountryCode,
      _consumptionCountry,
      productionCountryCode,
      _productionCountry,
      ...ghgsStrs
    ]) => {
      // Skip empty rows
      if (!consumptionCountryCode) return;
      // Convert all GHG factors to numbers, falling back to 0 if missing
      const ghgs = ghgsStrs.map((x) => asNumber(x, 0));

      results[consumptionCountryCode] ??= {};

      results[consumptionCountryCode][productionCountryCode!] = ghgs;
    }
  );

  const countriesMissingRestOfWorld = Object.keys(results).filter(
    (consumptionCountryCode) => !("RoW" in results[consumptionCountryCode]!)
  );

  if (countriesMissingRestOfWorld.length > 0) {
    const missingStr = countriesMissingRestOfWorld.join(", ");
    throw new CsvValidationError(
      CsvValidationErrorType.Other,
      "All countries must have transport emissions factors for RoW. " +
        "Following countries lack RoW entry: " +
        missingStr
    );
  }

  // TODO: Could add a check here to ensure each country has an RoW value

  return results;
}

export function parseProcessesEnergyDemands(
  csvString: string,
  delimiter = ","
): Record<string, number[]> {
  const csv = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(csv, { minCols: 12, maxCols: 18 });
  if (err) {
    throw new CsvValidationError(err);
  }

  // TODO: ensure length of demandsStrs is correct
  return Object.fromEntries(
    csv.map(([code, _processName, _totalEnergy, ...demandsStrs]) => {
      // Covnert from strings to numbers
      const demands = demandsStrs.map((x) => asNumber(x, 0));
      return [code, demands];
    })
  );
}
export function parsePreparationProcesses(
  csvString: string,
  delimiter = ","
): Record<string, string[]> {
  const data = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(data, { minCols: 3 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = data.slice(1, 20);
  // A sanity-check that it's the right file
  const codeInFirstColumn = firstNRows.every(([maybeCode]) =>
    isCode(maybeCode)
  );
  if (!codeInFirstColumn) {
    throw new CsvValidationError(
      CsvValidationErrorType.Unknown,
      "The values in the first column of the file do not look like FoodEx long-codes, i.e. starting with A or I and containing at least one period (e.g. 'A.01.03.001')."
    );
  }

  const splitFacetStr = (str: string) =>
    (str || "").split("$").filter((x) => x.length > 0 && x !== "NA");

  const hasNonEmptyValue = (pair: [any, any[]]): boolean => pair[1]?.length > 0;

  return Object.fromEntries(
    data
      .map((row): [string, string[]] => [row[0]!, splitFacetStr(row[2]!)])
      .filter(hasNonEmptyValue)
  );
}

export function parsePackagingCodes(
  csvString: string,
  delimiter = ","
): Record<string, string> {
  const data = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(data, { minCols: 3 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = data.slice(1, 20);
  // A sanity-check that it's the right file
  const codesInFirstCol = firstNRows.every(([maybeCode]) => isCode(maybeCode));
  if (!codesInFirstCol) {
    throw new CsvValidationError(
      CsvValidationErrorType.Unknown,
      "The values in the first column of the file do not look like FoodEx long-codes, i.e. starting with A or I and containing at least one period (e.g. 'A.01.03.001')."
    );
  }

  return Object.fromEntries(
    data
      .map((row): [string, string] => [row[0]!, row[2]!])
      .filter((kv) => !!kv[1])
  );
}

export function parseFootprintsRpcs(csvString: string, delimiter = ",") {
  const data = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(data, { minCols: 44 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = data.slice(1, 20);
  // Sanity-check: let's not bee too strict on code format
  const codesInFirstRow = firstNRows.every(([maybeCode]) => isCode(maybeCode));
  if (!codesInFirstRow) {
    throw new CsvValidationError(
      CsvValidationErrorType.Unknown,
      "The values in the first column of the file do not look like FoodEx long-codes, i.e. starting with A or I and containing at least one period (e.g. 'A.01.03.001')."
    );
  }

  // We recently introduced a column at the end of the file indicating if the
  // data is approximated or holds direct values.
  // To maintain backward-compatibility, we try to find and drop any rows with a
  // "too long" set of indicators and drop them.
  // This would turn complicated if we want to add or remove more indicators in
  // the future.
  data.filter((row) => row.length == 45).forEach((row) => row.pop());

  const rpcFootprints = {} as RpcFootprintsByOrigin;

  // First, we store all footprints in a nested map, like this:
  // {
  //  "A.01.02.123": {
  //    "ES": [1, 2, 3, ...],
  //    "AR": [3, 2, 1, ...],
  //    ...
  //  }
  // }
  data
    .filter((x) => x.length > 1)
    .forEach(
      ([
        rpcCode,
        _foodEx2Code,
        _name,
        _suaCode,
        _suaName,
        _category,
        _originName,
        originCode,
        ...impactsStr
      ]) => {
        if (!rpcCode || rpcCode.trim() === "NA") return;

        rpcFootprints[rpcCode] ??= {};

        // Handle if someone inputs RoW (or any other case invariant)
        if (originCode!.toLowerCase().trim() === "row") {
          originCode = "RoW";
        }

        // Store values, as number
        const footprints = impactsStr.map((x) => asNumber(x, 0));
        rpcFootprints[rpcCode][originCode!] = footprints;
      }
    );

  // Then, we add RoW where needed. RoW is the average of all footprints across
  // all origins for any RPC-code
  Object.entries(rpcFootprints).forEach(([rpcCode, footprintsPerOrigin]) => {
    // Abort if RoW already is defined
    if (footprintsPerOrigin.RoW) return;

    const numberOfOrigins = Object.keys(footprintsPerOrigin).length;

    // Fall-back when no origins are defined
    if (numberOfOrigins === 0) {
      rpcFootprints[rpcCode]!.RoW = ENV_IMPACTS_ZERO;
      return;
    }

    const averages = vectorsSum(Object.values(footprintsPerOrigin)).map(
      (x: number) => x / numberOfOrigins
    );
    rpcFootprints[rpcCode]!.RoW = averages;
  });

  return rpcFootprints;
}

export function parseWasteRetailAndConsumer(
  csvString: string,
  delimiter = ","
) {
  const csv = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(csv, { minCols: 4 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = csv.slice(0, 10);
  const codesInFirstCol = firstNRows.every(([maybeCode]) => isCode(maybeCode));

  const numbersInWasteCols = firstNRows.every(
    ([_code, _cat, retailWaste, consumerWaste]) =>
      isNumber(retailWaste!) && isNumber(consumerWaste!)
  );
  if (!codesInFirstCol) {
    throw new CsvValidationError(
      CsvValidationErrorType.Unknown,
      "The values in the first column of the file do not look like FoodEx long-codes, i.e. starting with A or I and containing at least one period (e.g. 'A.01.03.001')."
    );
  }
  if (!numbersInWasteCols) {
    throw new CsvValidationError(
      CsvValidationErrorType.Unknown,
      "The 2nd and 3rd column of the file must contain numbers (waste factors)."
    );
  }

  return Object.fromEntries(
    csv.map(([code, _name, retailWaste, consumerWaste]) => [
      code,
      [asNumber(retailWaste || ""), asNumber(consumerWaste || "")],
    ])
  );
}

export function parseDiet(csvString: string, delimiter = ","): Diet {
  const data = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(data, { minCols: 6, maxCols: 8 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = data.slice(0, 10);

  /**
   * Migration, temporary (introduced 2026-10-23):
   * FoodEx1 codes used to be in column 1, and foodex2 in column 2. We switched
   * this for the release of 2.0, but we want to support old versions.
   */
  const isOldFormat = firstNRows.every(
    ([col1, col2]) => isCode(col1) && (!col2 || isFx2Code(col2))
  );

  if (!isOldFormat) {
    const fx1CodesInSecondCol = firstNRows.every(([_fx2Code, maybeFx1Code]) =>
      isCode(maybeFx1Code)
    );
    if (!fx1CodesInSecondCol) {
      throw new CsvValidationError(
        CsvValidationErrorType.Unknown,
        "The values in the second column do not look like foodex-codes (i.e. starting with A or I)."
      );
    }
  }

  const amountsInLastCol = firstNRows.every(([_0, _1, _2, _3, _4, amount]) =>
    isNumber(amount!)
  );
  if (!amountsInLastCol) {
    throw new CsvValidationError(
      CsvValidationErrorType.Unknown,
      "The values in the 6th column do look like numbers, but should contain the amount of the food in the diet."
    );
  }

  const fx2Fx1Map: Record<string, string> = {};

  // Collect diet in a map to merge any food items that re-occur.
  const summarizedDiet: Record<string, number> = {};
  data.forEach(([fx2Code, fx1Code, _l1, _l2, _name, amount], i) => {
    let code;
    if (isOldFormat) {
      code = fx2Code; // Would then be the FoodEx1 code, directly
    } else {
      code = fx2Fx1Map[fx2Code] || fx1Code;
    }
    if (!code) {
      console.warn(
        `Missing diet code for row ${i} (fx2: ${fx2Code}) (oldformat: ${isOldFormat})`
      );
      return;
    }
    summarizedDiet[code!] = (summarizedDiet[code!] || 0) + asNumber(amount!);
  });

  return Object.entries(summarizedDiet);
}

export function parseRpcOriginWaste(csvString: string, delimiter = ",") {
  const parametersCsv = parseCsvFile(csvString, { delimiter }).slice(1);

  const err = validateCsv(parametersCsv, { minCols: 6 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = parametersCsv.slice(0, 20);
  const codesInFirstCol = firstNRows.every(([maybeCode]) => isCode(maybeCode));
  const numCols = firstNRows.every(
    ([_0, _1, _2, _3, share, waste]) => isNumber(share!) && isNumber(waste!)
  );
  if (!codesInFirstCol || !numCols) {
    throw new CsvValidationError(CsvValidationErrorType.Unknown);
  }

  // The CSV has each entry as a line. Even though they're probably sorted and
  // grouped together, we're not going to use that structure in this algorithm,
  // to avoid that assumption causing bugs.
  //
  // We will walk through each line, and successively build an object with the
  // desired shape (see header of this file).
  //
  // If we meet the same (code, origin) pair twice, we will simply overwrite it.
  return parametersCsv.reduce(
    (
      acc,
      [rpcCode, _name, _originName, originCode, originShare, productionWaste]
    ) => {
      // Avoid empty rows
      if (!rpcCode) return acc;
      if (asNumber(originShare!, 0) === 0) return acc;

      // First time we see this RPC code? Add an empty object, which we will
      // populate with one obj per origin
      acc[rpcCode] ??= {};

      acc[rpcCode][originCode!] = [
        asNumber(originShare!),
        asNumber(productionWaste!),
      ];

      // Pass the acc along.
      return acc;
    },
    {} as RpcOriginWaste
  );
}

function deduplicateProcesses(
  processes: string[],
  recipeCode: string,
  field: string
) {
  const uniqueProcesses = [...new Set(processes)];
  if (uniqueProcesses.length !== processes.length) {
    console.warn(
      `Duplicate process codes in ${field} for recipe ${recipeCode}; duplicates removed.`
    );
  }
  return uniqueProcesses;
}

export function parseFoodsRecipes(recipesCsvStr: string, delimiter = ",") {
  function removeCorruptValues(obj: FoodsRecipes) {
    Object.entries(obj).forEach(([id, _values]) => {
      obj[id] = obj[id]!.filter(
        // Remove all cases where the rpc code is "", which can happen for
        // empty rows, etc.
        ({ rpcCode: componentCode }) => componentCode && componentCode !== ""
      );
    });
  }

  /**
   * Precautionary: Delete any empty rulesets.
   */
  function deleteEmptyValues(obj: FoodsRecipes) {
    Object.entries(obj).forEach(([id, values]) => {
      const nSubComponents = values.length;
      if (nSubComponents === 0) delete obj[id];
    });
  }

  const recipes: FoodsRecipes = {};

  // drop header in csv file
  const data = parseCsvFile(recipesCsvStr, { delimiter }).slice(1);

  const err = validateCsv(data, { minCols: 15 });
  if (err) {
    throw new CsvValidationError(err);
  }

  const firstNRows = data.slice(0, 40);
  const codesInFirstCol = firstNRows.every(([code]) => isCode(code));
  const codesInFourthCol = firstNRows.every(([_0, , , code]) => isCode(code));
  if (!codesInFirstCol || !codesInFourthCol) {
    throw new CsvValidationError(CsvValidationErrorType.Unknown);
  }

  data.forEach(
    ([
      code,
      _fx2Code,
      _name,
      component,
      _componentFx2Code,
      _componentName,
      facetStr,
      _facetDescr,
      sharePercentage,
      probability,
      reverseYieldFactor,
      allocationFactor,
      preparationCode,
      _preparationName,
      preparationYield,
      includePreparation,
      transportOnNetWeight,
    ]) => {
      if (code === "") return; // Empty row
      const transportOnNetWeightValue = asNumber(transportOnNetWeight!, NaN);
      if (![0, 1].includes(transportOnNetWeightValue)) {
        throw new CsvValidationError(
          CsvValidationErrorType.Other,
          "Transport on net weight must be 0 or 1"
        );
      }
      const includePreparationValue = asNumber(includePreparation!, 1);
      if (![0, 1].includes(includePreparationValue)) {
        throw new CsvValidationError(
          CsvValidationErrorType.Other,
          "Include component preparation must be 0 or 1"
        );
      }
      const share = roundToPrecision(
        (asNumber(sharePercentage!, 100) * asNumber(probability!, 1)) / 100,
        3
      );

      const netYieldFactor =
        asNumber(reverseYieldFactor!, 1) * asNumber(allocationFactor!, 1);

      if (share === 0) return;

      const PROCESS_UNSPECIFIED = "F28.A07XD";
      const processes = facetStr!
        .split("$")
        .filter((f) => f.startsWith("F28.") && f !== PROCESS_UNSPECIFIED);

      const uniqueProcesses = deduplicateProcesses(
        processes,
        code!,
        "processes"
      );
      const preparationProcesses = deduplicateProcesses(
        preparationCode
          ? preparationCode.split("$").filter((f) => f.startsWith("F28."))
          : [],
        code!,
        "preparation processes"
      );
      const entry: FoodsRecipeElement = {
        rpcCode: component!,
        processFacets: uniqueProcesses,
        share,
        reverseYield: netYieldFactor || 1,
        preparationProcessFacets: preparationProcesses,
        preparationReverseYield: asNumber(preparationYield!, 0),
        includeComponentPreparation: includePreparationValue === 1,
        transportOnNetWeight: transportOnNetWeightValue === 1,
      };

      const c = code!;
      recipes[c] ??= [];
      recipes[c].push(entry);
    }
  );

  removeCorruptValues(recipes);
  deleteEmptyValues(recipes);

  return recipes;
}

export function parseSfaRecipes(
  recipesCsvStr: string,
  delimiter = ","
): SfaRecipeComponent[] {
  const data: string[][] = parseCsvFile(recipesCsvStr, { delimiter }).slice(1);

  const err = validateCsv(data, { minCols: 10 }); // don't need the last 2
  if (err) {
    throw new CsvValidationError(err);
  }

  return (
    data
      .map(
        ([
          sfaCode,
          sfaName,
          _i1Name,
          i1Share,
          _i1Desc,
          i1ProcessName,
          _i1YieldFactor,
          _i1PublicationSource,
          i1FoodEx2Code,
          i1NetShare,
          _i1NetAmountDesc,
          _i2Name,
        ]) => ({
          sfaCode: sfaCode!,
          sfaName: sfaName!,
          foodEx2Code: i1FoodEx2Code!,
          process: SfaEfsaProcessTranslations[i1ProcessName!] || "",
          grossShare: asNumber(i1Share!, 0) / 100,
          netShare: asNumber(i1NetShare!, 0) / 100,
        })
      )
      // Skip any ingredients with a 0-value
      .filter((x) => x.grossShare > 0 && x.netShare > 0)
  );
}
