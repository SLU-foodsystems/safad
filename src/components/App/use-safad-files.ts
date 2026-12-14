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

  watch(countryCode, () =>
    trackLoad(async () => {
      resultsEngine.setCountryCode(countryCode.value);

      const promises: Promise<unknown>[] = [];

      if (files.rpcOriginWasteFile.value.state === "default") {
        promises.push(
          resetFile(countryCode.value, files.rpcOriginWasteFile.value)
        );
      }
      if (files.wasteRetailAndConsumerFile.value.state === "default") {
        promises.push(
          resetFile(countryCode.value, files.wasteRetailAndConsumerFile.value)
        );
      }
      if (files.dietFile.value.state === "default") {
        promises.push(
          resetFile(countryCode.value, files.dietFile.value).catch((err) => {
            const fileIsEmpty =
              err instanceof CsvValidationError &&
              err.type === CsvValidationErrorType.Empty;

            if (fileIsEmpty && !hasDietFile(countryCode.value)) {
              files.diet.value = [];
              return;
            }

            throw err;
          })
        );
      }

      await Promise.all(promises);
    })
  );

  onMounted(() =>
    trackLoad(async () => {
      const setupDefaultDiet = !hasDietFile(countryCode.value)
        ? Promise.resolve(files.dietFile.value.setter([]))
        : files.dietFile.value
            .getDefault(countryCode.value)
            .then((data: string) => {
              files.dietFile.value.setter(files.dietFile.value.parser(data));
            });

      await Promise.all([
        DefaultInputFiles.configureResultsEngine(
          resultsEngine,
          countryCode.value
        ),
        files.sfaRecipesFile.value
          .getDefault(countryCode.value)
          .then((data: string) => {
            files.sfaRecipesFile.value.setter(
              files.sfaRecipesFile.value.parser(data)
            );
          }),
        setupDefaultDiet,
      ]);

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
