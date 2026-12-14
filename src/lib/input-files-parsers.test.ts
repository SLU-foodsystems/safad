import { describe, expect, test, vi } from "vitest";
import * as Parsers from "./input-files-parsers";
import { parseCsvFile } from "./utils";

import emissionsFactorsEnergyCsv from "@/default-input-files/SAFAD IEF Energy.csv?raw";
import emissionsFactorsPackagingCsv from "@/default-input-files/SAFAD IEF Packaging.csv?raw";
import emissionsFactorsTransportCsv from "@/default-input-files/SAFAD IEF Transport.csv?raw";
import processesEnergyDemandsCsv from "@/default-input-files/SAFAD IP Energy Proc.csv?raw";
import packagingCodesCsv from "@/default-input-files/SAFAD IP Packaging.csv?raw";
import footprintsRpcsCsv from "@/default-input-files/SAFAD ID Footprints RPC.csv?raw";
import foodsRecipesCsv from "@/default-input-files/SAFAD IP Recipes.csv?raw";
import sfaRecipesCsv from "@/default-input-files/SAFAD IP SFA Recipes.csv?raw";
import wasteRetailAndConsumerCsv from "@/default-input-files/SAFAD IP Waste Retail and Cons/SAFAD IP Waste Retail and Cons SE.csv?raw";
import dietCsv from "@/default-input-files/SAFAD ID Diet Spec/SAFAD ID Diet Spec SE.csv?raw";
import rpcOriginWasteCsv from "@/default-input-files/SAFAD IP Origin and Waste of RPC/SAFAD IP Origin and Waste of RPC SE.csv?raw";

function expectThrowsForSemicolon(
  parser: (csvStr: string, delim?: string) => any,
  csvString: string
) {
  const reencodedWithSC = parseCsvFile(csvString, { delimiter: "," })
    .map((row) =>
      row
        .map((cell) => (cell && cell.includes(";") ? `"${cell}"` : cell))
        .join(";")
    )
    .join("\n");

  return expect(() => parser(reencodedWithSC, ",")).toThrow(
    expect.objectContaining({
      type: Parsers.CsvValidationErrorType.SemiColon,
    })
  );
}

describe("default-input-files.ts", () => {
  test("parseEmissionsFactorsPackaging", () =>
    Parsers.parseEmissionsFactorsPackaging(emissionsFactorsPackagingCsv));
  test("parseEmissionsFactorsEnergy", () =>
    Parsers.parseEmissionsFactorsEnergy(emissionsFactorsEnergyCsv));
  test("parseEmissionsFactorsTransport", () =>
    Parsers.parseEmissionsFactorsTransport(emissionsFactorsTransportCsv));
  test("parseProcessesEnergyDemands", () =>
    Parsers.parseProcessesEnergyDemands(processesEnergyDemandsCsv));
  test("parsePackagingCodes", () =>
    Parsers.parsePackagingCodes(packagingCodesCsv));
  test("parseFootprintsRpcs", () =>
    Parsers.parseFootprintsRpcs(footprintsRpcsCsv));
  test("parseFoodsRecipes", () => Parsers.parseFoodsRecipes(foodsRecipesCsv));
  test("parseFoodsRecipes deduplicates process codes", () => {
    const csv = [
      Array.from({ length: 17 }, (_, index) => `column${index}`).join(","),
      [
        "A.01.02.001",
        "",
        "",
        "A.01.02.001",
        "",
        "",
        "F28.A0C03$F28.A0C03",
        "",
        "100",
        "1",
        "1",
        "1",
        "F28.A0C03$F28.A0C03",
        "",
        "1",
        "1",
        "0",
      ].join(","),
    ].join("\n");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const recipes = Parsers.parseFoodsRecipes(csv);

    expect(recipes["A.01.02.001"]?.[0]).toMatchObject({
      processFacets: ["F28.A0C03"],
      preparationProcessFacets: ["F28.A0C03"],
    });
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
  test("parseFoodsRecipes reads transport weight flag", () => {
    const recipes = Parsers.parseFoodsRecipes(foodsRecipesCsv);

    expect(recipes["A.01.02.002.002"]?.[0]?.transportOnNetWeight).toBe(true);
  });
  test("parseFoodsRecipes converts include preparation flag", () => {
    const recipes = Parsers.parseFoodsRecipes(foodsRecipesCsv);

    expect(recipes["A.01.02.002.002"]?.[0]?.includeComponentPreparation).toBe(
      true
    );
    expect(recipes["A.08.01.001.003"]?.[0]?.includeComponentPreparation).toBe(
      false
    );
  });
  test("parseFoodsRecipes rejects missing transport weight column", () => {
    const csvWithoutTransportColumn = parseCsvFile(foodsRecipesCsv)
      .slice(0, 2)
      .map((row) => row.slice(0, 14).join(","))
      .join("\n");

    expect(() => Parsers.parseFoodsRecipes(csvWithoutTransportColumn)).toThrow(
      expect.objectContaining({
        type: Parsers.CsvValidationErrorType.MinCols,
      })
    );
  });
  test("parseWasteRetailAndConsumer", () =>
    Parsers.parseWasteRetailAndConsumer(wasteRetailAndConsumerCsv));
  test("parseDiet", () => Parsers.parseDiet(dietCsv));
  test("parseRpcOriginWaste", () =>
    Parsers.parseRpcOriginWaste(rpcOriginWasteCsv));
  test("parseSfaRecipes", () => Parsers.parseSfaRecipes(sfaRecipesCsv));

  describe("Successfully recovers when csv is encoded with a semi-colon", () => {
    test("parseEmissionsFactorsPackaging", () =>
      expectThrowsForSemicolon(
        Parsers.parseEmissionsFactorsPackaging,
        emissionsFactorsPackagingCsv
      ));

    test("parseEmissionsFactorsEnergy", () =>
      expectThrowsForSemicolon(
        Parsers.parseEmissionsFactorsEnergy,
        emissionsFactorsEnergyCsv
      ));

    test("parseEmissionsFactorsTransport", () =>
      expectThrowsForSemicolon(
        Parsers.parseEmissionsFactorsTransport,
        emissionsFactorsTransportCsv
      ));

    test("parseProcessesEnergyDemands", () =>
      expectThrowsForSemicolon(
        Parsers.parseProcessesEnergyDemands,
        processesEnergyDemandsCsv
      ));

    test("parsePackagingCodes", () =>
      expectThrowsForSemicolon(Parsers.parsePackagingCodes, packagingCodesCsv));

    test("parseFootprintsRpcs", () =>
      expectThrowsForSemicolon(Parsers.parseFootprintsRpcs, footprintsRpcsCsv));
    test("parseFoodsRecipes", () =>
      expectThrowsForSemicolon(Parsers.parseFoodsRecipes, foodsRecipesCsv));
    test("parseWasteRetailAndConsumer", () =>
      expectThrowsForSemicolon(
        Parsers.parseWasteRetailAndConsumer,
        wasteRetailAndConsumerCsv
      ));
    test("parseDiet", () =>
      expectThrowsForSemicolon(Parsers.parseDiet, dietCsv));
    test("parseRpcOriginWaste", () =>
      expectThrowsForSemicolon(Parsers.parseRpcOriginWaste, rpcOriginWasteCsv));
    test("parseSfaRecipes", () =>
      expectThrowsForSemicolon(Parsers.parseSfaRecipes, sfaRecipesCsv));
  });
});
