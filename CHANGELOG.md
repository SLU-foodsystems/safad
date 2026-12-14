# Changelog

A record of changes to SAFAD since version 1.4.0 (2026-07-06). For earlier
changes, see the [commit
history](https://github.com/SLU-foodsystems/safad/commits/main).

## Version 2.0.0 (2026-12-XX)

Version 2.0 is primarily a **data and methodology update**. It introduces new
environmental datasets, more detailed food and livestock information, improved
FoodEx code handling, corrections to calculation errors, and clearer
documentation of the sources behind the results.

### Overview of changes

1. We've rewritten the internal logic of how the [RPC Footprints
   file](./src/default-input-files/SAFAD%20ID%20Footprints%20RPC.csv) is
   generated. Instead of it being based solely on excel documents, we've moved
   a lot of the logic into R code (see the directory
   ./data-preprocessing/rpc-footprints/). As part of this, we've made
   improvements to the underlying data as well as the methods for e.g. land-use
   change, yield approximations, and more.

2. We've updated the underlying data sets, including the trade data, the
   land-use change data, blue water consumption, fertiliser use, pesticide use,
   yield data, and more.

3. We've significantly changed the handling of transports and processes.
   Before, all products were treated as if they were produced in the consumption
   country. This is documented in ...

4. We've revised, verified and improved the code matchings between FAO codes,
   SUA (CPC) codes, and RPC (FoodEx1 / 2 codes), added canonical mappings
   between foodex1<->2 systems, and now support recipes in FoodEx2 code system.

5. With more of the code as well as the excel worksheets being open-source,
   we're hoping to increase transparency. One major barrier is still several of
   the datafiles containing LCA-data that requires a licence why we cannot
   open-source them for now. We are working on this.


### Changes to data

- Updated yield-data from FAOSTAT, with complementary use of Eurostat for
  greenhouse crops.
- Added electricity emissions factors for all producing countries in the model.
- Improved data for offals and other animal products, and strategy to allocate
  impacts between them.

### Updated underlying data

#### Environmental indicators

The calculations now use revised and expanded data for several environmental
indicators:

- **Land-use change:** The previous land-use-change data has been replaced with
  data from the **DeDuCE model** [(Sigh et al.,
  2026)](https://doi.org/10.5281/zenodo.18953516).
- **Water use:** Crop water-footprint data has been updated using the dataset by
  [(Mialyk et al., 2024)](https://doi.org/10.1038/s41597-024-03051-3).
- **Biodiversity:** Biodiversity factors and calculations have been revised
  using data from [(Scherer et al.,
  2023)](https://doi.org/10.1021/acs.est.3c04191).
- **Greenhouse-gas emissions:** Rice methane emissions, fertiliser emissions,
  energy use, and soil emissions have been revised. Rice emissions are
  calculated from FAOSTAT country-level rice-emissions and production data.
- **Crop production:** Crop yields now use updated data from FAOSTAT, Eurostat,
  and the Swedish Board of Agriculture. Additional data is included for
  greenhouse-grown crops and selected countries.
- **Pesticides and fertilisers:** Input data and unit conversions have been
  updated.
- **Wild foods:** New estimates have been added where detailed data was
  unavailable.
- **Trade data:** Updated dataset for import origins, continuing to use
  (updateD) data from Thomas Kastner. Methods described by [(Kastner et al.,
  2011)](https://doi.org/10.1016/j.ecolecon.2011.01.012) and [(Laroche et al.,
  2020)](https://doi.org/10.1016/j.gloenvcha.2020.102066).

#### More detailed food and livestock data

The range and detail of foods represented in SAFAD has been expanded:

- Livestock products such as beef, chicken, dairy, eggs, pigs, and lamb are
  represented with more detailed product categories.
- Feed data now includes additional crops, including **soy, rapeseed, and wheat
  bran**.
- Feed-production data has been expanded to include additional countries,
  including **Argentina**.
- New data has been added for fish, novel foods, wild foods, blue foods, and
  miscellaneous ingredients.
- Livestock data files have been flattened and reorganised so that the
  underlying information is easier to process and share. Hopefully we can share
  these soon.

### Changes to file format

- SAFAD ID RPC Footprints now expects a final column (text) appended after the
  footprints, indicating if the N/P/Fuel is approximated or direct. Note that
  this column is not used by the SAFAD program, but only for readability for the
  user. Old files which does not contain this column still work, but we
  recommend migrating - at least adding an empty column with the appropriate
  heading.
- SAFAD IP Recipes.csv now has the preparation processes explicit, as well as
  a column for whether the product is transported after or before the process
  takes place (net or gross yield).
- Added units to all headings of output files.

### New in this version

- Include biogenic CH4 emissions from rice production
- Include allocation factors for energy use of greenhouse production, initially
  only for crop production in the Netherlands, where greenhouses may be
  connected to the district heating system.
- New column of footprints file indicating how data is approximated.

### Bugfixes

- Ireland (IE) was coded as Iran (IR) for six RPC footprints (#31).
- Production waste factor was chosen based on consumption country, not producer
  country.
- Trade data for Sugar cane was based on sugar beets (due to lack of data)
- Rounding errors no longer introduce an incorrect “rest of the world” origin.

### Internal changes

- Data for crop footprints is now organised per data category (e.g.,
  N fertiliser, P fertiliser, Water, Pesticides, Emissions factors, etc) rather
  than per-country.
- File format of RPC footprint data files is now explicit about the default
  value for each crop, as well about approximations (e.g., value "SE" to take
  the value for Sweden, see e.g. the file [N
  fertilizer.xlsx](./data-preprocessing/rpc-footprints/1%20-%20Crops/N%20fertiliser.xlsx)].
  The logic for computing RPC footprints was moved from excel files into R (see
  [`./data-preprocessing/rpc-footprints/`](./data-preprocessing/rpc-footprints/))
  as part of reorganising how the data is structured.
- Rewrote the script for generating Origin- and Waste files from javascript to
  R, to keep consistency with footprints code.

## Version 1.4.4 (2026-10-21)

### Changes to data or file format

- Round floating-point values in the file `SAFAD IP Energy Proc.csv`, as they
  had needlessly many decimal point values originating from imprecise handling
  of floating points in JavaScript. Rounded to 5 decimal points, anything beyond
  that is simply false precision.

## Version 1.4.3 (2026-09-03)

### Changes to data or file format

- Add FoodEx2 code for Swordfish (missing from data, not yet used in app)
- Fixed a few recipes that did not add up to 100%. These were almost exclusively
  L2, aggregate products (spices, dressing, etc).

## Version 1.4.2 (2026-08-26)

### New in this version

- Changes to the layout of the main homepage, with download-buttons now
  appearing at the top of the page and a diet-overview chart added. No changes
  to the input- or output data made.

## Version 1.4.1 (2026-07-22)

### Changes to data or file format

- Correct the RPC code referenced in Swedish Diet file for Kaki fruit (`SAFAD ID
  Diet Spec SE.csv`, line 242). It previously referenced Java plums
  (A.05.06.007) instead of Kaki fruit / Sharon Persimmon (A.05.06.006).

## Version 1.4.0 (2026-07-06)

In preparation for the upcoming release of version 2.0.0, we introduce more
controlled versioning and an explicit changelog to document changes to SAFAD.

### New in this version

- Introduce explicit versioning. Before, we counted the number of commits since
  last major version. Now, we set the version manually in `package.json`. Changes
  are documented in `CHANGELOG.md`.

### Changes to data or file format

No changes to the file format or the underlying data were made.
