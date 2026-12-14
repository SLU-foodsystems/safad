/**
 * Reduces a diet to a list of RPCs. The diet is a list of RPC derivatives,
 * each with a code and an amount (in grams).
 */

import { getRpcCodeLevel, getRpcCodeSubset } from "@/lib/utils";

/**
 * Check numeric equality with a tolerance
 */
const isAlmostEqual = (x: number, y: number, tol = 1e-5) =>
  x === y || Math.abs(x - y) < tol;

function recordPackaging(
  diet: Diet,
  packagingCodes: Record<string, string>
): NestedRecord<string, number> {
  const packagingAmounts: NestedRecord<string, number> = {};

  diet.forEach(([code, amount]) => {
    const l1Code = getRpcCodeSubset(code, 1, true);
    if (!l1Code) return; // TODO: warn here?

    let level = getRpcCodeLevel(code);
    let packagingCode = "";
    while (!packagingCode && level > 0) {
      const subcode = getRpcCodeSubset(code, level);
      const maybePackagingCode = packagingCodes[subcode];
      if (maybePackagingCode) packagingCode = maybePackagingCode;
      level -= 1;
    }
    if (!packagingCode) return;

    if (!packagingAmounts[l1Code]) {
      packagingAmounts[l1Code] = {};
    }

    packagingAmounts[l1Code][packagingCode] =
      (packagingAmounts[l1Code][packagingCode] || 0) + amount;
  });

  return packagingAmounts;
}

/**
 * Aggergate a list of rpcs and their amounts by grouping/summing any duplicate
 * entries.
 */
function aggregateDuplicateRpcs(rpcs: Diet) {
  const foundRpcs = new Set();
  const mergedRpcs: Diet = [];
  rpcs.forEach(([code, amount]) => {
    if (foundRpcs.has(code)) {
      const idx = mergedRpcs.findIndex((pair) => pair[0] === code);
      if (!mergedRpcs[idx]) {
        console.error(
          "Unexpected, undefined behaviour in aggregation of RPCs."
        );
        return;
      }
      mergedRpcs[idx][1] += amount;
    } else {
      foundRpcs.add(code);
      mergedRpcs.push([code, amount]);
    }
  });

  return mergedRpcs;
}

/**
 * Checks for inconsistencies in the preparation processes across subcomponent
 * rows — they should have the same data.
 */
function inconsistentPreparationProcesses(
  subcomponents: FoodsRecipeEntry
): string[] {
  if (subcomponents.length < 2) return [];

  const first = subcomponents[0];
  const prepProcesses = new Set(first.preparationProcessFacets);

  // Return any errornous codes so that we can identify where the issue happens
  return subcomponents
    .slice(1)
    .filter(
      (row) =>
        row.preparationProcessFacets.length != prepProcesses.size ||
        !row.preparationProcessFacets.every((facet) =>
          prepProcesses.has(facet)
        ) ||
        !isAlmostEqual(
          row.preparationReverseYield,
          first.preparationReverseYield
        )
    )
    .map((row) => row.rpcCode);
}

/**
 * Recursive function to reduce one RPC (derivative) to a list of the RPC
 * sub-components that constitute it, respecting the amount, yield, and waste.
 * Ensures each RPC only occures once.
 *
 * It also records process contributions and the first transport amount for
 * each terminal RPC branch.
 */
function reduceToRpcs(
  // Main input: Code and amount of the food to reduce
  [componentCode, amount]: FoodEntry,

  // Static: same throughout recursion
  recipes: FoodsRecipes,

  // Modifiers
  recordTransportAmount: (rpcCode: string, amount: number) => void,
  recordProcessLocationContribution: (
    terminalRpc: string,
    location: ProcessLocation,
    code: string,
    facet: string,
    amount: number
  ) => void,

  // State variables
  transportAmount?: number,
  hasGrossAfterTransport = false,
  pendingProcessContributions: {
    location: ProcessLocation;
    code: string;
    facet: string;
    amount: number;
  }[] = [],

  // True in the vast majority of cases. It is specifically for some dairy
  // products that we need to disable this, as the energy accounted for in the
  // 'cheesemaking' process energy factors already includes the e.g.
  // pasturisation of the milk. If we would include the prep. process on milk,
  // we would double-count energy usage.
  includePreparation = true
): Diet {
  const subcomponents = recipes[componentCode];
  if (!subcomponents) {
    recordTransportAmount(componentCode, transportAmount ?? amount);
    pendingProcessContributions.forEach((contribution) =>
      recordProcessLocationContribution(
        componentCode,
        contribution.location,
        contribution.code,
        contribution.facet,
        contribution.amount
      )
    );
    return [[componentCode, amount]];
  }

  const inconsistentPPRows = inconsistentPreparationProcesses(subcomponents);
  if (inconsistentPPRows.length > 0) {
    throw new Error(
      `Inconsistent preparation processes for rows ${componentCode} -> ` +
        `{${inconsistentPPRows.join(", ")}}`
    );
  }

  // Preparation processes are assumed to always take place in the consumer
  // country. Alternative approaches would have been to have two separate flags
  // for net transport: one for ingredient-level processes and one preparation
  // (whole-of-food) processes, or to assume 'producer' when all ingredients
  // have a 1.
  const preparationLocation: ProcessLocation = "consumer";
  // Use subcomponents[0] as we've already verified that all rows are the same.
  // NOTE: includePreparation is inhereted by the parent item, and only relevant
  // for recursive calls.
  const processContributions =
    includePreparation && subcomponents.length > 0
      ? subcomponents[0].preparationProcessFacets.reduce(
          (contributions, facet) => [
            ...contributions,
            {
              location: preparationLocation,
              code: getRpcCodeSubset(componentCode, 1, true),
              facet,
              amount: amount * subcomponents[0].preparationReverseYield,
            },
          ],
          pendingProcessContributions
        )
      : pendingProcessContributions;

  return subcomponents
    .map(
      ({
        rpcCode: subcomponentCode,
        processFacets: processes,
        share: ratio,
        reverseYield: yieldFactor,
        transportOnNetWeight,
        includeComponentPreparation,
      }): Diet => {
        // Scale amounts according to ratio
        const netAmount = yieldFactor * ratio * amount;
        const scaledTransportAmount =
          transportAmount === undefined ? undefined : transportAmount * ratio;

        // Net 1 transport uses the row amount before yield or allocation.
        const preProcessAmount = ratio * amount;
        const location: ProcessLocation =
          transportAmount !== undefined || transportOnNetWeight
            ? "producer"
            : "consumer";

        const branchProcessContributions = processContributions.map(
          (contribution) => ({
            ...contribution,
            amount: contribution.amount * ratio,
          })
        );
        const nextProcessContributions = processes.reduce(
          (contributions, facet) => [
            ...contributions,
            {
              location,
              code: getRpcCodeSubset(componentCode, 1, true),
              facet,
              amount: netAmount,
            },
          ],
          branchProcessContributions
        );

        const isSelfReference = subcomponentCode === componentCode;
        if (isSelfReference) {
          recordTransportAmount(
            subcomponentCode,
            scaledTransportAmount ?? netAmount
          );
          nextProcessContributions.forEach((contribution) =>
            recordProcessLocationContribution(
              subcomponentCode,
              contribution.location,
              contribution.code,
              contribution.facet,
              contribution.amount
            )
          );
          return [[subcomponentCode, netAmount]];
        }

        if (transportOnNetWeight && hasGrossAfterTransport) {
          throw new Error(
            `Invalid transport path: Net=1 -> Net=0 -> Net=1 at ${componentCode} -> ${subcomponentCode}.`
          );
        }

        const nextTransportAmount =
          scaledTransportAmount ??
          (transportOnNetWeight ? preProcessAmount : undefined);

        // Recurse!
        return reduceToRpcs(
          [subcomponentCode, netAmount],
          recipes,
          recordTransportAmount,
          recordProcessLocationContribution,
          nextTransportAmount,
          hasGrossAfterTransport ||
            (transportAmount !== undefined && !transportOnNetWeight),
          nextProcessContributions,
          includeComponentPreparation
        );
      }
    )
    .flat(1);
}

/**
 * Reduce a 'diet' (list of ingredients) to RPCs and amounts, as well as a
 * list of proccesses and packaging (with amounts).
 */
export default function reduceDietToRpcs(
  diet: Diet,
  recipes: FoodsRecipes,
  packagingCodes: Record<string, string>
): [
  Diet,
  ProcessLocationAmounts,
  NestedRecord<string, number>,
  Record<string, number>,
] {
  const transportAmounts: Record<string, number> = {};
  const processLocationAmounts: ProcessLocationAmounts = {};

  const recordTransportAmount = (rpcCode: string, amount: number) => {
    transportAmounts[rpcCode] = (transportAmounts[rpcCode] || 0) + amount;
  };

  const recordProcessLocationContribution = (
    terminalRpc: string,
    location: ProcessLocation,
    code: string,
    facet: string,
    amount: number
  ) => {
    processLocationAmounts[terminalRpc] ??= {
      consumer: {},
      producer: {},
    };
    processLocationAmounts[terminalRpc][location][code] ??= {};
    processLocationAmounts[terminalRpc][location][code]![facet] =
      (processLocationAmounts[terminalRpc][location][code]![facet] || 0) +
      amount;
  };

  const rpcAmounts = diet
    .map((rpcDerivative) =>
      reduceToRpcs(
        rpcDerivative,
        recipes,
        recordTransportAmount,
        recordProcessLocationContribution
      )
    )
    .flat(1);

  const packagingAmounts = recordPackaging(diet, packagingCodes);

  return [
    aggregateDuplicateRpcs(rpcAmounts),
    processLocationAmounts,
    packagingAmounts,
    transportAmounts,
  ];
}
