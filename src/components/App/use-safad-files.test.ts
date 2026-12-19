import { nextTick, ref } from "vue";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { onMountedMock } = vi.hoisted(() => ({ onMountedMock: vi.fn() }));

vi.mock("vue", async (importOriginal) => {
  const vue = await importOriginal<typeof import("vue")>();
  return { ...vue, onMounted: onMountedMock };
});

vi.mock("@/lib/default-input-files", async (importOriginal) => {
  const inputFiles =
    await importOriginal<typeof import("@/lib/default-input-files")>();
  return { ...inputFiles, configureResultsEngine: vi.fn() };
});

import * as DefaultInputFiles from "@/lib/default-input-files";
import ResultsEngine from "@/lib/ResultsEngine";
import useSafadFiles from "./use-safad-files";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function mockFile<T>(file: InputFile<T>) {
  const getDefault = vi.fn(
    async (country: string, _signal?: AbortSignal) => country
  );
  file.getDefault = getDefault;
  file.parser = (data) => data as unknown as T;
  file.setter = vi.fn();
  return getDefault;
}

describe("useSafadFiles country loading", () => {
  beforeEach(() => {
    onMountedMock.mockReset();
    vi.mocked(DefaultInputFiles.configureResultsEngine).mockReset();
  });

  test("loads the latest country after initial setup", async () => {
    const initialLoad = deferred<void>();
    vi.mocked(DefaultInputFiles.configureResultsEngine).mockReturnValue(
      initialLoad.promise
    );

    const country = ref("SE");
    const files = useSafadFiles(new ResultsEngine(), country);
    const originLoads = mockFile(files.rpcOriginWasteFile.value);
    mockFile(files.wasteRetailAndConsumerFile.value);
    mockFile(files.dietFile.value);
    mockFile(files.sfaRecipesFile.value);

    const mountedLoad = onMountedMock.mock.calls[0]![0]();
    await vi.waitFor(() =>
      expect(DefaultInputFiles.configureResultsEngine).toHaveBeenCalledWith(
        expect.any(ResultsEngine),
        "SE"
      )
    );

    country.value = "DK";
    await nextTick();
    expect(originLoads).not.toHaveBeenCalled();

    initialLoad.resolve();
    await mountedLoad;
    expect(originLoads).toHaveBeenCalledWith("DK", expect.any(AbortSignal));
    expect(files.isInitialized.value).toBe(true);
  });

  test("aborts an in-flight country load when selection changes", async () => {
    vi.mocked(DefaultInputFiles.configureResultsEngine).mockResolvedValue();

    const country = ref("SE");
    const files = useSafadFiles(new ResultsEngine(), country);
    const originLoads = mockFile(files.rpcOriginWasteFile.value);
    mockFile(files.wasteRetailAndConsumerFile.value);
    mockFile(files.dietFile.value);
    mockFile(files.sfaRecipesFile.value);

    let firstSignal: AbortSignal | undefined;
    const firstCountryLoad = deferred<string>();
    originLoads.mockImplementation((code, signal) => {
      if (code === "DK") {
        firstSignal = signal;
        return firstCountryLoad.promise;
      }
      return Promise.resolve(code);
    });

    await onMountedMock.mock.calls[0]![0]();

    country.value = "DK";
    await nextTick();
    await vi.waitFor(() =>
      expect(originLoads).toHaveBeenCalledWith("DK", expect.any(AbortSignal))
    );

    country.value = "PL";
    await nextTick();
    await vi.waitFor(() =>
      expect(originLoads).toHaveBeenCalledWith("PL", expect.any(AbortSignal))
    );

    expect(firstSignal?.aborted).toBe(true);
    firstCountryLoad.resolve("DK");
    await vi.waitFor(() =>
      expect(files.rpcOriginWasteFile.value.setter).toHaveBeenCalledOnce()
    );
    expect(files.rpcOriginWasteFile.value.setter).toHaveBeenCalledWith("PL");
  });
});
