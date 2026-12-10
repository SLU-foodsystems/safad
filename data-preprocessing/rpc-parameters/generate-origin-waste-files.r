{
  library(tidyverse)
  library(readxl)
  library(tibble)
}

# Living-lab countries
ll_countries <- tribble(
  ~`Country code` , ~`Country name` ,
  "DE"            , "Germany"       ,
  "DK"            , "Denmark"       ,
  "ES"            , "Spain"         ,
  "FR"            , "France"        ,
  "GR"            , "Greece"        ,
  "HU"            , "Hungary"       ,
  "IE"            , "Ireland"       ,
  "IT"            , "Italy"         ,
  "PL"            , "Poland"        ,
  "SE"            , "Sweden"
)

.round_to_precision <- function(x, digits) {
  scale <- 10^digits
  scaled <- x * scale
  rounded_down <- floor(scaled)
  remainder <- as.integer(round(scale - sum(rounded_down)))

  if (remainder > 0) {
    indices <- order(scaled - rounded_down, decreasing = TRUE)[seq_len(
      remainder
    )]
    rounded_down[indices] <- rounded_down[indices] + 1
  }

  rounded_down / scale
}

# PART 1: Parse the input data

## List of item names and FAO item codes
item_names <-
  readxl::read_excel(
    "./metadata_level1_tracing.xlsx",
    sheet = "Item Codes",
    skip = 2
  ) |>
  distinct()

## List of country codes (ISO2 and FAO) and names
country_codes <- readxl::read_excel(
  "./metadata_level1_tracing.xlsx",
  sheet = "Country Codes",
  skip = 2
) |>
  transmute(
    `Country FAO Code` = `Country Code`,
    `Country Code` = `ISO2 Code`,
    `Country Name` = Country
  )

read_trade_data <- local({
  cache <- NULL
  function(
    fpath = "./production_consumption_data_level1_2022-2024.csv",
    force_read = FALSE
  ) {
    if (is.null(cache) || force_read) {
      cache <<- read_csv(fpath, show_col_types = FALSE, na = "")
    }
    cache
  }
})

# We use an older dataset for wild foods with better trade data; newer
# dataset had, for example, no domestic wild food for Sweden (should be +90%)
patch_wild_foods <- function(trade_df, fpath = "./wild-foods-trade-data.csv") {
  wf_td <- read_csv(fpath, na = "", show_col_types = FALSE)
  wf_codes <- wf_td |> distinct(`Item Code`) |> pull()

  trade_df |>
    filter(!(`Item Code` %in% wf_codes)) |>
    bind_rows(wf_td)
}

## Raw file with trade data: Average across years
trade_data <- read_trade_data() |>
  # Average across years
  summarise(
    Value = mean(primary.equivalents, na.rm = TRUE),
    .by = c("Consumer.Country", "Producer.Country", "Item.Code")
  ) |>
  # Extend with Item Names and Country Codes
  left_join(item_names, by = c("Item.Code" = "Item Code")) |>
  left_join(country_codes, by = c("Consumer.Country" = "Country FAO Code")) |>
  rename(
    "Consumer Country Name" = "Country Name",
    "Consumer Country Code" = "Country Code"
  ) |>
  left_join(country_codes, by = c("Producer.Country" = "Country FAO Code")) |>
  filter(`Consumer Country Code` %in% ll_countries$`Country code`) |>
  transmute(
    `Consumer Country Code`,
    `Consumer Country Name`,
    `Producer Country Code` = `Country Code`,
    `Producer Country Name` = `Country Name`,
    `Item Code` = `Item.Code`,
    `Item Name` = Item,
    Value
  ) |>
  patch_wild_foods()


# ==============================================================================
# PART 2: Convert into final output
# ==============================================================================
RESULT_PRECISION <- 4
MIN_SHARE_THRESHOLD <- 0.01

# Waste factors are keyed by country-name (e.g. "Sweden") and rpc-category
# We'll join them later on (Country name == consumer_country)
waste_factors <- read_excel(
  "rpc-waste-factors.xlsx",
  sheet = "rpc-waste-factors"
) |>
  setNames(c("Category", "Producer Country Name", "Waste"))

misc_waste_factors <- read_csv("misc-waste-factors.csv", show_col_types = FALSE)

# Build SUA template and validate missing FAO item code (non-BF)
# ------------------------------------------------------------------------------

sua_to_fao <- read_csv("../codes/sua-to-fao.csv", show_col_types = FALSE)
rpc_to_sua <- read_excel("../codes/rpc-to-sua.xlsx", sheet = "All") |>
  transmute(
    `RPC Code` = `Long Code`,
    `FoodEx2 Name`,
    `SUA Code` = Code
  )

sua_to_fao <- sua_to_fao |>
  # There does not seem to be a FAO code for chicken offals: thus, approximate
  # its import shares with the import of chicken itself.
  add_row(
    `SUA Code` = "21160.01",
    `SUA Name` = "Edible offals and liver of chickens and guinea fowl, fresh, chilled or frozen",
    `Category` = "Meat",
    `Item Code` = 1058,
    `Item Name` = "Meat of chickens, fresh or chilled"
  )

missing_fao <- sua_to_fao |>
  filter(
    is.na(`Item Code`) | `Item Code` == "",
    !str_starts(`SUA Code`, "BF-")
  ) |>
  distinct(`SUA Code`, `SUA Name`)

if (nrow(missing_fao) > 0) {
  # print errors but continue
  missing_fao |>
    mutate(
      msg = sprintf(
        'ERR: No matching FAO itemCode for SUA item "%s" (%s) found.',
        `SUA Name`,
        `SUA Code`
      )
    ) |>
    pull(msg) |>
    walk(warning)
}

# Join SUA <-> RPC (expands one SUA to many RPC codes)
rpc_map_unique <- rpc_to_sua |>
  distinct(`RPC Code`, .keep_all = TRUE)

base <- sua_to_fao |>
  # Filter out items we have no matchings for or do not want to include (e.g. BF- codes right now)
  filter(!is.na(`Item Code`) & `Item Code` != "") |>
  left_join(rpc_map_unique, by = "SUA Code")

# TEST: Warn on missing RPC codes
{
  missing_rpc <- base |>
    filter(is.na(`RPC Code`)) |>
    distinct(`SUA Code`, `SUA Name`, `Item Name`, `Item Code`)

  if (nrow(missing_rpc) > 0) {
    # There are most certainly codes missing here.
    # - If their respective SUA code is present in the crop- or livestock data,
    #   that's a missed data point
    # - If not, it is fine to ignore the code.
    missing_rpc |>
      mutate(
        msg = sprintf(
          'ERR: RPC codes missing for SUA item: %s (%s). Item is %s (%s).',
          `SUA Name`,
          `SUA Code`,
          `Item Name`,
          `Item Code`
        )
      ) |>
      pull(msg) |>
      walk(warning)
  }
}

# Drop any items with missing long codes
base <- base |>
  filter(!is.na(`RPC Code`))

# Manual overrides: Blue foods, Novel foods and Misc Ingredients
# ------------------------------------------------------------------------------

# Prepare blue foods
blue_foods <- read_excel(
  "../rpc-footprints/Other/Blue food.xlsx",
  sheet = "Footprints, results per kg"
)

# Prepare overrides for novel foods
novel_foods <- read_excel(
  "../rpc-footprints/Other/Novel foods.xlsx",
  skip = 4,
  sheet = "Footprints, results per kg"
) |>
  transmute(
    `SUA Code` = `Code`,
    `Producer Country Name` = `Country`,
    `Producer Country Code` = `Country code`
  ) |>
  mutate(
    Share = 1 / n(),
    .by = c("SUA Code")
  ) |>
  left_join(rpc_to_sua, by = "SUA Code") |>
  left_join(misc_waste_factors, by = "SUA Code") |>
  transmute(
    `RPC Code`,
    `RPC Name` = `FoodEx2 Name`,
    `Producer Country Name`,
    `Producer Country Code`,
    Share,
    Waste,
    `SUA Code`,
  )

misc_ingredients <- read_excel(
  "../rpc-footprints/Other/Misc ingredients.xlsx",
  sheet = "Used in recipes"
) |>
  # Remove rows where we already have data, e.g. for mushrooms
  filter(!(`SUA code` %in% pull(distinct(base, `SUA Code`)))) |>
  mutate(Share = 1 / n(), .by = c("SUA code")) |>
  transmute(
    `RPC Code` = `Long code`,
    `RPC Name` = `FoodEx2 name`,
    `Producer Country Name` = `Country name`,
    `Producer Country Code` = `Country code`,
    Share,
    Waste = 0,
    `SUA Code` = `SUA code`,
  )

manual_entries <- bind_rows(novel_foods, misc_ingredients)

# Compute 'shares' (%) from absolute values
# ------------------------------------------------------------------------------

consumer_countries <- ll_countries |>
  rename(
    `Consumer Country Code` = `Country code`,
    `Consumer Country Name` = `Country name`
  )

{
  trade_countries <- trade_data |>
    filter(Value > 0) |>
    distinct(`Consumer Country Code`)

  missing_trade_countries <- anti_join(
    consumer_countries,
    trade_countries,
    by = "Consumer Country Code"
  )

  if (nrow(missing_trade_countries) > 0) {
    stop(sprintf(
      "Data for country %s not found.",
      missing_trade_countries$`Consumer Country Code`[[1]]
    ))
  }
}

shares_tbl <- trade_data |>
  select(
    `Consumer Country Code`,
    `Producer Country Code`,
    `Item Code`,
    Value
  ) |>
  drop_na(`Item Code`) |>
  filter(Value > 0) |>
  mutate(
    share = Value / sum(Value),
    .by = c("Consumer Country Code", "Item Code")
  ) |>
  # DROP all below share threshold
  filter(share >= MIN_SHARE_THRESHOLD) |>
  # Re-adjust so percentages add up to 100%
  mutate(
    share = .round_to_precision(share / sum(share), RESULT_PRECISION),
    .by = c("Consumer Country Code", "Item Code")
  ) |>
  select(
    `Consumer Country Code`,
    `Producer Country Code`,
    `Item Code`,
    share
  ) |>
  arrange(`Consumer Country Code`, share)

# Waste factors. If category missing, fall back to "Other".
waste_fallback <- waste_factors |>
  filter(Category == "Other") |>
  transmute(
    `Producer Country Name`,
    `Fallback Waste` = Waste
  )

# ---- blue foods ----
blue_foods_for_country <- blue_foods |>
  cross_join(consumer_countries) |>
  mutate(
    has_country_specific_data = any(
      `Country code` == `Consumer Country Code`
    ),
    .by = c("Long code", "SUA code", "Consumer Country Code")
  ) |>
  filter(if_else(
    has_country_specific_data,
    `Country code` == `Consumer Country Code`,
    `Country code` == "RoW"
  )) |>
  left_join(
    waste_factors |>
      filter(Category == "Fish") |>
      select(`Producer Country Name`, Waste),
    by = c("Country name" = "Producer Country Name")
  ) |>
  transmute(
    `Consumer Country Code`,
    `RPC Code` = `Long code`,
    `RPC Name` = `FoodEx2 name`,
    `Producer Country Name` = `Country name`,
    `Producer Country Code` = `Country code`,
    Share = 1,
    Waste,
    `SUA Code` = `SUA code`
  )

# Build complete table with shares across consumption countries
# =============================================================
shares_complete <- base |>
  cross_join(consumer_countries) |>
  left_join(
    shares_tbl,
    by = c("Consumer Country Code", "Item Code"),
    relationship = "many-to-many"
  ) |>
  # Add in the producer country names
  left_join(
    country_codes,
    by = c("Producer Country Code" = "Country Code")
  ) |>
  rename("Producer Country Name" = "Country Name") |>
  # Some items will not have had shares. Assign them to RoW with share = 1
  mutate(
    `Producer Country Code` = coalesce(`Producer Country Code`, "RoW"),
    share = coalesce(share, 1),
  ) |>
  # Add waste factors based on production countries
  left_join(waste_factors, by = c("Category", "Producer Country Name")) |>
  # Fallback waste where relevant
  left_join(waste_fallback, by = "Producer Country Name") |>
  mutate(Waste = coalesce(Waste, `Fallback Waste`)) |>
  select(-`Fallback Waste`) |>
  # Select and rename variables
  transmute(
    `Consumer Country Code`,
    `RPC Code`,
    `RPC Name` = `FoodEx2 Name`,
    # If producer country name missing (e.g. RoW), keep code as name fallback
    `Producer Country Name` = coalesce(
      `Producer Country Name`,
      `Producer Country Code`
    ),
    `Producer Country Code`,
    Share = share,
    Waste,
    `SUA Code`
  ) |>
  # Skip override codes (added later)
  filter(!(`RPC Code` %in% unique(manual_entries$`RPC Code`))) |>
  bind_rows(
    blue_foods_for_country,
    cross_join(
      manual_entries,
      consumer_countries |> select(`Consumer Country Code`)
    )
  ) |>
  arrange(`Consumer Country Code`, `RPC Code`, `Producer Country Code`)

for (consumer_country_code in consumer_countries$`Consumer Country Code`) {
  country_data <- shares_complete |>
    filter(`Consumer Country Code` == consumer_country_code) |>
    select(-`Consumer Country Code`)
  fpath_out <- sprintf(
    "../../src/default-input-files/SAFAD IP Origin and Waste of RPC/SAFAD IP Origin and Waste of RPC %s.csv",
    consumer_country_code
  )
  write_excel_csv(country_data, fpath_out)
}
