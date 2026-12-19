export {};

declare global {
  // Env variable
  readonly var __INPUT_FILE_MDATES__: Record<string, string>;
  readonly var __APP_VERSION__: string;

  // Helper type
  type ValueOf<T> = T[keyof T];

  type NestedRecord<K extends string | number, V> = Record<K, Record<K, V>>;

  // A helper type for an [rpcCode, amount] pair
  type FoodEntry = [string, number];

  // Collection type: A diet is a list of food entries
  type Diet = FoodEntry[];

  // FoodEx2.2 recipes
  // component, facet(s), share, reverse yield × allocation, preparation,
  // preparation reverse yield, include component preparation, transport on net
  // weight
  interface FoodsRecipeElement {
    rpcCode: string;
    processFacets: string[];
    share: number;
    reverseYield: number;
    preparationProcessFacets: string[];
    preparationReverseYield: number;
    includeComponentPreparation: boolean;
    transportOnNetWeight: boolean;
  }
  type FoodsRecipeEntry = FoodsRecipeElement[];
  type FoodsRecipes = {
    [foodexCode: string]: FoodsRecipeEntry
  };

  type ProcessLocation = "consumer" | "producer";
  type ProcessLocationAmounts = Record<
    string,
    Record<ProcessLocation, NestedRecord<string, number>>
  >;

  // Factors are multiples of impact per kg of food per day.
  interface RpcFootprintsByOrigin {
    [rpcCode: string]: { [originCode: string]: number[] };
  }

  // Impacts are the factors multiplied by an amount (kg)
  interface RpcFootprints {
    [rpcCode: string]: number[];
  }

  // RPC factors -
  interface RpcOriginWaste {
    [rpcCode: string]: {
      // share, productionWaste, organic
      [originCode: string]: [number, number];
    };
  }

  type ImpactsTuple = [
    Record<string, number[] | null>,
    NestedRecord<string, number[]>,
    NestedRecord<string, number[]>,
    Record<string, number[]>,
  ];

  interface SfaRecipeComponent {
    sfaCode: string;
    sfaName: string;
    foodEx2Code: string;
    process: string;
    grossShare: number;
    netShare: number;
  }

  interface InputFile<T> {
    state: "default" | "custom";
    comment: string;
    defaultName: (country: string) => string;

    getDefault: (country: string, signal?: AbortSignal) => Promise<string>;
    parser: (data: string, delim?: string) => T;
    setter: (data: T) => void;

    // Default-only
    lastModified: (country: string) => string;

    // Custom-only
    name: string;
    data?: string;
  }
}
