import { computed, onMounted, ref, watch, type Ref } from "vue";

import * as DefaultInputFiles from "@/lib/default-input-files";
import { resetFile } from "@/lib/file-interface-utils";
import ResultsEngine from "@/lib/ResultsEngine";
import {
  CsvValidationError,
  CsvValidationErrorType,
} from "@/lib/input-files-parsers";

import initFileInterfaces from "./init-file-interfaces";

const hasDietFile = (countryCode: string) => countryCode !== "PL";

export default function useSafadFiles(
  resultsEngine: ResultsEngine,
  countryCode: Ref<string>
) {
  const activeLoads = ref(0);
  const isLoading = computed(() => activeLoads.value > 0);
  const isInitialized = ref(false);
  const loadError = ref<string | null>(null);
  const files = initFileInterfaces(resultsEngine);

  const trackLoad = async <T>(load: () => Promise<T>): Promise<T> => {
    if (activeLoads.value === 0) loadError.value = null;
    activeLoads.value += 1;

    try {
      return await load();
    } catch (error) {
      loadError.value = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      activeLoads.value -= 1;
    }
  };

  const loadCountryFiles = (country: string, signal: AbortSignal) =>
    trackLoad(async () => {
      try {
        const promises: Promise<unknown>[] = [];

        if (files.rpcOriginWasteFile.value.state === "default") {
          promises.push(
            resetFile(country, files.rpcOriginWasteFile.value, signal)
          );
        }
        if (files.wasteRetailAndConsumerFile.value.state === "default") {
          promises.push(
            resetFile(country, files.wasteRetailAndConsumerFile.value, signal)
          );
        }
        if (files.dietFile.value.state === "default") {
          promises.push(
            resetFile(country, files.dietFile.value, signal).catch((error) => {
              if (signal.aborted) return;

              const fileIsEmpty =
                error instanceof CsvValidationError &&
                error.type === CsvValidationErrorType.Empty;

              if (fileIsEmpty && !hasDietFile(country)) {
                files.diet.value = [];
                return;
              }

              throw error;
            })
          );
        }

        await Promise.all(promises);
        return !signal.aborted;
      } catch (error) {
        if (signal.aborted) return false;
        throw error;
      }
    });

  let countryLoadController: AbortController | undefined;
  watch(countryCode, (country) => {
    resultsEngine.setCountryCode(country);
    countryLoadController?.abort();

    if (!isInitialized.value) return;

    const controller = new AbortController();
    countryLoadController = controller;
    return loadCountryFiles(country, controller.signal);
  });

  onMounted(() =>
    trackLoad(async () => {
      const initialCountry = countryCode.value;
      const setupDefaultDiet = !hasDietFile(initialCountry)
        ? Promise.resolve(files.dietFile.value.setter([]))
        : files.dietFile.value
            .getDefault(initialCountry)
            .then((data: string) => {
              files.dietFile.value.setter(files.dietFile.value.parser(data));
            });

      await Promise.all([
        DefaultInputFiles.configureResultsEngine(resultsEngine, initialCountry),
        files.sfaRecipesFile.value
          .getDefault(initialCountry)
          .then((data: string) => {
            files.sfaRecipesFile.value.setter(
              files.sfaRecipesFile.value.parser(data)
            );
          }),
        setupDefaultDiet,
      ]);

      let loadedCountry = initialCountry;
      while (loadedCountry !== countryCode.value) {
        const country = countryCode.value;
        resultsEngine.setCountryCode(country);
        const controller = new AbortController();
        countryLoadController = controller;
        if (await loadCountryFiles(country, controller.signal)) {
          loadedCountry = country;
        }
      }

      isInitialized.value = true;
    })
  );

  return {
    ...files,
    isLoading,
    isInitialized,
    loadError,
  };
}
