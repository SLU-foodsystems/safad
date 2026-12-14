import categoryNamesCsv from "@/data/efsa-category-names.csv?raw";
import { parseCsvFile } from "./utils";
import * as DefaultInputFiles from "./default-input-files";

export const _extractRpcNamesFromRecipe = (recipesFileCsv: string) => {
  const names: Record<string, string> = {};
  parseCsvFile(recipesFileCsv)
    .slice(1) // drop header in csv file
    .forEach(
      ([
        code,
        _fx2Code,
        name,
        ingredientCode,
        _ingredientFx2Code,
        ingredientName,
      ]) => {
        if (code && typeof code === "string" && typeof name === "string") {
          names[code] = name;
        }
        if (
          ingredientCode &&
          typeof ingredientCode === "string" &&
          typeof ingredientName === "string"
        ) {
          names[ingredientCode] = ingredientName;
        }
      }
    );
  return names;
};

let _defaultRpcNames: Record<string, string>;
let _defaultRpcNamesPromise: Promise<Record<string, string>> | undefined;
export const defaultRpcNames = () => {
  if (!_defaultRpcNamesPromise) {
    _defaultRpcNamesPromise = DefaultInputFiles.raw
      .foodsRecipes()
      .then((recipes) => {
        const names = Object.freeze(_extractRpcNamesFromRecipe(recipes));
        _defaultRpcNames = names;
        return names;
      })
      .catch((error) => {
        _defaultRpcNamesPromise = undefined;
        throw error;
      });
  }

  return _defaultRpcNamesPromise;
};

export const extractRpcNamesFromRecipe = (
  recipesFileCsv: string,
  withDefault = true
) => ({
  ...(withDefault ? _defaultRpcNames || {} : {}),
  ..._extractRpcNamesFromRecipe(recipesFileCsv),
});

export const categoryNames = Object.fromEntries(
  parseCsvFile(categoryNamesCsv)
    .slice(1)
    .map(([code, name]) => [code, name])
);
