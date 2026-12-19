import * as Parsers from "@/lib/input-files-parsers";
import type ResultsEngine from "@/lib/ResultsEngine";

/**
 * Define all files we're importing, first the ones that are independent of
 * country, and then the ones dependent on country (code).
 */
import emissionsFactorsEnergyUrl from "@/default-input-files/SAFAD IEF Energy.csv?url";
import emissionsFactorsPackagingUrl from "@/default-input-files/SAFAD IEF Packaging.csv?url";
import emissionsFactorsTransportUrl from "@/default-input-files/SAFAD IEF Transport.csv?url";
import processesEnergyDemandsUrl from "@/default-input-files/SAFAD IP Energy Proc.csv?url";
import packagingCodesUrl from "@/default-input-files/SAFAD IP Packaging.csv?url";
import footprintsRpcsUrl from "@/default-input-files/SAFAD ID Footprints RPC.csv?url";
import foodsRecipesUrl from "@/default-input-files/SAFAD IP Recipes.csv?url";
import sfaRecipesUrl from "@/default-input-files/SAFAD IP SFA Recipes.csv?url";

// Per country
const wasteRetailAndConsumerUrls: Record<string, string> = import.meta.glob(
  "@/default-input-files/SAFAD IP Waste Retail and Cons/*.csv",
  { query: "?url", import: "default", eager: true }
);

const dietsUrls: Record<string, string> = import.meta.glob(
  "@/default-input-files/SAFAD ID Diet Spec/*.csv",
  { query: "?url", import: "default", eager: true }
);

const rpcOriginWasteUrls: Record<string, string> = import.meta.glob(
  "@/default-input-files/SAFAD IP Origin and Waste of RPC/*.csv",
  { query: "?url", import: "default", eager: true }
);

/**
 * Helper functions for fetching files
 */

async function fetchFile(url: string, signal?: AbortSignal) {
  return await fetch(url, { signal }).then((res) => {
    if (!res.ok) {
      console.error("File not found for url: " + url);
      throw new Error(res.statusText);
    }

    return res.text();
  });
}

async function fetchCountrySpecificFile(
  countryCode: string,
  urlsMap: Record<string, string>,
  signal?: AbortSignal
) {
  const keys = Object.keys(urlsMap);

  const csvFileUrlKey = keys.find((k) => k.endsWith(`${countryCode}.csv`));
  if (!csvFileUrlKey || !urlsMap[csvFileUrlKey]) {
    const alts = keys.join(", ");
    throw new Error(
      `Invalid country code. Received ${countryCode}, expected one of ${alts}.`
    );
  }

  return fetchFile(urlsMap[csvFileUrlKey], signal);
}

export const raw = {
  emissionsFactorsPackaging: () => fetchFile(emissionsFactorsPackagingUrl),
  emissionsFactorsEnergy: () => fetchFile(emissionsFactorsEnergyUrl),
  emissionsFactorsTransport: () => fetchFile(emissionsFactorsTransportUrl),
  processesEnergyDemands: () => fetchFile(processesEnergyDemandsUrl),
  packagingCodes: () => fetchFile(packagingCodesUrl),
  footprintsRpcs: () => fetchFile(footprintsRpcsUrl),
  foodsRecipes: () => fetchFile(foodsRecipesUrl),
  wasteRetailAndConsumer: (countryCode: string, signal?: AbortSignal) =>
    fetchCountrySpecificFile(countryCode, wasteRetailAndConsumerUrls, signal),
  diet: (countryCode: string, signal?: AbortSignal) =>
    fetchCountrySpecificFile(countryCode, dietsUrls, signal),
  rpcOriginWaste: (countryCode: string, signal?: AbortSignal) =>
    fetchCountrySpecificFile(countryCode, rpcOriginWasteUrls, signal),
  sfaRecipes: () => fetchFile(sfaRecipesUrl),
};

export const parsed = {
  async emissionsFactorsPackaging() {
    return Parsers.parseEmissionsFactorsPackaging(
      await raw.emissionsFactorsPackaging()
    );
  },

  async emissionsFactorsEnergy() {
    return Parsers.parseEmissionsFactorsEnergy(
      await raw.emissionsFactorsEnergy()
    );
  },

  async emissionsFactorsTransport() {
    return Parsers.parseEmissionsFactorsTransport(
      await raw.emissionsFactorsTransport()
    );
  },

  async processesEnergyDemands() {
    return Parsers.parseProcessesEnergyDemands(
      await raw.processesEnergyDemands()
    );
  },

  async packagingCodes() {
    return Parsers.parsePackagingCodes(await raw.packagingCodes());
  },

  async footprintsRpcs() {
    return Parsers.parseFootprintsRpcs(await raw.footprintsRpcs());
  },

  async foodsRecipes() {
    return Parsers.parseFoodsRecipes(await raw.foodsRecipes());
  },

  async wasteRetailAndConsumer(countryCode: string) {
    return Parsers.parseWasteRetailAndConsumer(
      await raw.wasteRetailAndConsumer(countryCode)
    );
  },

  async diet(countryCode: string) {
    return Parsers.parseDiet(await raw.diet(countryCode));
  },

  async rpcOriginWaste(countryCode: string) {
    return Parsers.parseRpcOriginWaste(await raw.rpcOriginWaste(countryCode));
  },
};

export async function configureResultsEngine(
  resultsEngine: ResultsEngine,
  countryCode: string
) {
  resultsEngine.setCountryCode(countryCode);

  const inputLoads = [
    parsed.foodsRecipes(),
    parsed.footprintsRpcs(),
    parsed.emissionsFactorsPackaging(),
    parsed.emissionsFactorsEnergy(),
    parsed.emissionsFactorsTransport(),
    parsed.processesEnergyDemands(),
    parsed.packagingCodes(),
    parsed.wasteRetailAndConsumer(countryCode),
    parsed.rpcOriginWaste(countryCode),
  ] as const;

  const [
    foodsRecipes,
    footprintsRpcs,
    emissionsFactorsPackaging,
    emissionsFactorsEnergy,
    emissionsFactorsTransport,
    processesEnergyDemands,
    packagingCodes,
    wasteRetailAndConsumer,
    rpcOriginWaste,
  ] = await Promise.all(inputLoads).catch(async (error) => {
    await Promise.allSettled(inputLoads);
    throw error;
  });

  resultsEngine.setFoodsRecipes(foodsRecipes);
  resultsEngine.setFootprintsRpcs(footprintsRpcs);
  resultsEngine.setEmissionsFactorsPackaging(emissionsFactorsPackaging);
  resultsEngine.setEmissionsFactorsEnergy(emissionsFactorsEnergy);
  resultsEngine.setEmissionsFactorsTransport(emissionsFactorsTransport);
  resultsEngine.setProcessesEnergyDemands(processesEnergyDemands);
  resultsEngine.setPackagingCodes(packagingCodes);
  resultsEngine.setWasteRetailAndConsumer(wasteRetailAndConsumer);
  resultsEngine.setRpcOriginWaste(rpcOriginWaste);
}
