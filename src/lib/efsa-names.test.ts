import { afterEach, expect, test, vi } from "vitest";
import * as DefaultInputFiles from "./default-input-files";
import { defaultRpcNames } from "./efsa-names";

afterEach(() => vi.restoreAllMocks());

test("shares the in-flight default recipe request and retries failures", async () => {
  const error = new Error("Network error");
  const fetchRecipes = vi
    .spyOn(DefaultInputFiles.raw, "foodsRecipes")
    .mockRejectedValueOnce(error)
    .mockResolvedValueOnce(
      "code,fx2Code,name,ingredientCode,ingredientFx2Code,ingredientName\nA.01,fx,Food,,,\n"
    );

  const first = defaultRpcNames();
  const second = defaultRpcNames();
  expect(fetchRecipes).toHaveBeenCalledTimes(1);
  await Promise.all([
    expect(first).rejects.toBe(error),
    expect(second).rejects.toBe(error),
  ]);

  const names = await defaultRpcNames();
  expect(fetchRecipes).toHaveBeenCalledTimes(2);
  expect(names["A.01"]).toBe("Food");
});
