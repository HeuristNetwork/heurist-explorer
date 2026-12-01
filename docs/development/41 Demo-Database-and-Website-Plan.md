# 41 Demo database and website

**Status: proposal 2026-12-01; scope, datasets, MySQL transfer, one website, the import rule, §4.1 and the schedule
agreed with Artem the same day (§2). Phase A implemented 2026-12-01: heat map (§4.2) and map filter by the
Timeline range (§4.3), both repos, map / timeline / explorer / website deployed, not committed, no browser check. Next:
browser check of phase A, then phase B.** Roadmap stage A, item *Demo database and website*.

## 1. Context

The presentation work of November (story map 27q1 / 27q4, crosstabs 27q2, presentation workflow 27q3, page module links
27l1, multilevel layout 27o, expansion levels 09, symbology 17) needs a database with good open data and a website that
shows it. The database is prepared locally and then moved to the target server.

## 2. Decisions (Artem, 2026-12-01)

1. **Database** `Demo_Presentation` (MySQL `hdb_Demo_Presentation`).
2. **MySQL:** the local MySQL 8.0 stays as it is (`lower_case_table_names=1`). This value can be changed only by
   re-initialising the data folder, and value 0 (case sensitive) is not supported on Windows, so a newer MySQL does
   not help. The case of the table names is fixed at the transfer (§8).
3. **One website** in the demo database, one page per scenario.
4. **Datasets:** the core set (§3) plus WikiLifeTrajectory, more towns, species ranges.
5. **Genealogy from Wikidata** (coordinates included, CC0), not Human Lineage (places are text only).
6. **Definitions and data by temporary PHP scripts in `heurist/tests/`** (git-ignored) that write into the demo
   database directly, in process. No HTTP, **no new endpoints**, **no legacy import code** — only the legacy import
   of *existing* definitions is allowed.
7. Missing features built in this plan: **map filter by the Timeline range** and the **Crosstabs heat map** (§4).

## 3. Datasets

Each source is checked for availability and licence first (phase B1); the fallback is used if needed.

| # | Scenario / page | Source (fallback) | Subset | Licence |
|---|---|---|---|---|
| D1 | Royal family on the map | Wikidata SPARQL, House of Habsburg | ~80 persons, 4–5 generations: parents, spouses, birth / marriage / death / burial places with coordinates, reigns (position held + capital), portraits as URLs | CC0 |
| D2 | Cities (founding) | *Princes and Towns*, D. Cantoni (Harvard Dataverse) | 500–1000 most important towns (by the size field of the dataset), always those used in D1 / D3 | CC BY |
| D3 | Plague outbreaks | *Years of the Plague* (Büntgen et al., Zenodo) | outbreaks in the D2 region 1347–1900, linked to the D2 towns | CC BY |
| D4 | Expedition route | Lewis and Clark National Historic Trail, NPS / data.gov: campsites + route | ~100 dated campsites, route line in segments | public domain |
| D5 | Empire polygons | Cliopatria (Seshat, Zenodo); AtlasPI if it exists and is better | Habsburg Monarchy (ties to D1), ~10 time slices; Roman Empire as a second one if time allows | CC BY |
| D6 | Migration flows | Zenodo bilateral migration 1990–2023 (fallback UN DESA International Migrant Stock) | 6–8 countries, capitals as places, 5-year steps | CC BY |
| D7 | Mammal taxonomy | Mammal Diversity Database `mdd.csv` | one order (Carnivora, ~300 species) up to Class | CC BY |
| D7a | Ranges of the D7 species | MDD column *countryDistribution* + Natural Earth country polygons | species → countries; the range is shown as the country polygons. IUCN range maps are not used: their licence forbids redistribution | CC BY / public domain |
| D8 | Life paths of writers and artists | WikiLifeTrajectory (*Paths of a Million People*) | 10 prominent writers / artists (e.g. Goethe, Dürer, Rubens, Voltaire, Tolstoy) with (time, place, coordinates) | as given by the authors (checked in B1) |

Not in scope: GIATAR (invasive species), Human Lineage age histogram.

## 4. Features to build first

| Feature | Now | Work | Estimate |
|---|---|---|---|
| **Map filter by the Timeline range** (leftovers 27q1 §15.8; legacy had it) | the timeline dispatches `heurist-timeline-range-changed` (`apps/timeline/src/core/TimelineApplication.js:58`), nobody listens; map features carry no dates | (1) map layer features get the time span of their record (the same data the timeline uses); (2) bridge event *time range* in `shared/src/contracts` / `shared/src/host`; (3) SyncEngine in Explorer and PageSync on website pages pass the range of the timeline to the map; (4) the map hides features outside the range (option per map + on/off button); (5) story map *Apply time filter on the background map* (`storyMapForm.js`) uses the same filter with the time of the current element | ~2 days; details in §4.1 before coding |
| **Crosstabs heat map** (leftovers 27q2 §16.4) | Chart.js; `heatmap` removed from the allowed types | `chartjs-chart-matrix` in the lazy chart chunk; `heatmap` back in `crosstabModel.js`, `crosstabsForm.js` and the website settings; rows × columns grid coloured by value with a legend; a click on a cell = drill-down | ~0.5 day |
| Graph hierarchical layout (D7) | **exists**: `hierarchical-ud` / `hierarchical-lr` (`apps/graph/src/engine/visnetwork/NetworkLayout.js`, graph configuration form) | only set it in the configuration of the D7 page; check with ~300 nodes | — |

### 4.1 Time filter — decisions (Artem, 2026-12-01, the proposals)

1. A feature's time = the same start / end as the timeline item of its record.
2. Features without a date are always shown.
3. On a website page the page timeline filters all map layers of the page.

### 4.2 Heat map — implemented 2026-12-01

- `shared/src/widgets/crosstabs/crosstabChart.js`: `chartjs-chart-matrix` 3.1 (MIT) loaded in the same lazy chunk as
  Chart.js; `heatmapConfig` — one cell per row × column (one column when there are no columns), colour = first palette
  colour with alpha by value / max (`heatColor`), empty cells transparent, columns on top, tooltip *row × column: value*,
  a gradient legend 0 … max drawn top right (plugin `heatLegend`); a click on a cell = drill-down (row, column).
- `heatmap` allowed again in `crosstabModel.js` `CROSSTAB_CHARTS`, labels in `HCrosstab.js` / `crosstabsForm.js`
  (*Heat map*, French *Carte de chaleur*), server `srv/Presentations/CrosstabSettings.php` `CHARTS`.
- Test `shared/test/crosstabs.test.js` *heat map*.
- Review 1 (Artem, 2026-12-01): (1) the PNG export of every chart was transparent — shown on black, the texts were
  invisible: plugin `canvasBackground` fills the canvas with the page background (`--h-color-bg`, white) before the
  chart; (2) the heat map is a table of coloured cells (colour = value): cell borders removed, the cells are separated
  by a 1px gap of the background.

### 4.3 Map filter by the Timeline range — implemented 2026-12-01

- **Server** `srv/Records/Map/MapFeatureService.php`: `/map` with `when=1` adds `properties.when = [[start, end], …]` to
  each feature, from `TimeDataService::attachWhen` without chosen time fields (all date / year fields, the same spans
  as the timeline; end = start for one date); records without a date get no `when`. `ServiceFactory::mapDataController`
  gives the service a `TimeDataService`. No new endpoint. Cost measured on 1000 places: none noticeable (0.15–0.23 s).
- **Shared** `shared/src/utils/timeSpan.js`: `parseTemporalDate` (moved from the timeline's `TemporalAdapter`, which
  imports it now), `normalizeTimeRange`, `timeSpansVisible` (no range / no date = visible).
- **Map**: `QueryGeoDataProvider` always asks `when: true`. `LeafletMapAdapter` keeps `when` per feature
  (`entry.featureWhen`); `setTimeFilter(range)` removes the features out of the range from their GeoJSON layer or
  cluster group and adds them back (`applyTimeFilter`, also for layers added later). `MapApplication.setTimeFilter /
  getTimeFilter`, public API `setTimeFilter(range|null)` / `getTimeFilter()`, event
  `heurist-map-time-filter-changed`. Configuration `options.interaction.timeFilter` (default on, *Filter by the
  timeline*, tab Interaction). Clock button top left while a range is set: pressed = filtered (tooltip with the
  number hidden), a click shows all / filters again.
- **Sync**: `ModuleHandle` turns `heurist-timeline-range-changed` into `timerangechange` (ISO dates) and
  `setTimeRange` → `api.setTimeFilter` for a map. Explorer: `IframeModuleAdapter` forwards it, `SyncEngine.setTimeRange`
  gives it to the other modules that take the results (a map registered later gets the current range). Website:
  `PageSync._timeRangeChanged` gives the range of a page timeline to every map of the page, whatever the selection
  group (§4.1.3).
- **Story map**: `storyElement().time` = first … last date of all date fields of the element (`temporalSpan`: a year =
  the whole year, a month = the whole month, temporal objects `estMinDate` … `estMaxDate`). With *Apply time filter on
  the background map* `HStoryMap._setCurrent` calls `storyMapBinding.setTimeFilter(element.time)` (Start / End: no
  filter); the places of the story have no time and stay; `clear()` removes the filter.
- Localization (map, explorer; eng / fre): *Filter by the timeline*, help, *Filtered by the timeline*, *hidden*,
  *Click to show all*.
- Tests `shared/test/timeFilter.test.js` (spans, element time, SyncEngine, ModuleHandle). `npm test`: 2032 pass.
- Browser check: Explorer with Map + Timeline on a result with dates (drag the timeline, the clock button, the option
  off); a website page with Map + Timeline; a story map with a background map document and the option on.

## 5. Feature table (what is shown with what)

| Feature (plan) | Dataset | Shown how |
|---|---|---|
| Graph, relationships, expansion levels, Smart expansion (09) | D1 | Person → parent / spouse relationships, levels 0..3 |
| Graph, hierarchy through pointers, layout *Hierarchical* top down / left to right (09) | D7 | Order → Family → Genus → Species |
| Map polygons of a linked record, thematic map (17) | D7a | select a species → its countries on the map |
| Story map points, Fly + fade in (27q4) | D1, D2 | life of one Habsburg; town foundings over the centuries |
| Story map path, *Draw the path*, *Follow the path* (27q4) | D4, D8 | expedition route day by day with a moving symbol; one writer's life path |
| Story map arc / pairs / star (27q4) | D6, D1 | migration origin → destination; marriages (birth place → marriage place) |
| Story map *change* — polygon morph (27q4) | D5 | Habsburg territory per time slice |
| Story topic selection, topic list, `topicFrom` (27q3 §15, 27l1 §11) | D1, D8 | pick a person in Graph / Data → their story; list of 10 writers |
| Story band in Timeline, own map + timeline (27q3) | D1, D4 | |
| Crosstabs pivot + bar / line / pie (27q2) | D3, D2, D6 | outbreaks region × decade (peak in the 1630s); towns by founding century; migration by year (line) |
| Crosstabs heat map (new, §4) | D3 | region × decade grid |
| Crosstabs drill-down to the map (27q2) | D3 | click a cell → its outbreaks on the map |
| Thematic map, symbology (17) | D2, D3 | towns by founding period; outbreaks by century |
| Map filtered by the Timeline range (new, §4) | D2 + D3, D1 | drag the timeline → towns and outbreaks of that period |
| Multilevel layout: map background + panels (27o) | D2 + D3 | full page map; panels: filter, crosstab, town card |
| Page module links *Show data* / *On selection* (27l1) | D2 + D3, D1 | select a town → its outbreaks in timeline / crosstab; select a person → relatives in graph |
| Filter widget / Filter Form, Saved filter action (27i1, 27j) | D2, D3 | century / region facets |
| Smarty card report, record page (27g, 27q3) | D1, D2 | person card with portrait; town page with its outbreaks |
| Export, list report (13, 27q3) | D1 | genealogy list report, CSV export |
| Explorer in the website (27i *Discover*) | all | free exploring |

## 6. Website

One website in `Demo_Presentation`:

Home (cover + short text per scenario with images) → Royal family (graph + story map + timeline, module links) →
Cities and the plague (multilevel map layout) → Expedition (story map, published layout) → Empires (polygon morph) →
Migration (story arcs + crosstab line chart) → Mammals (hierarchical graph + Data list + range map) → Life paths (story
map with topic list) → Explore (Explorer 80vh) → About the data (sources and licences; required by CC BY).

## 7. Phases

| Phase | Content | Estimate |
|---|---|---|
| **A** | Time filter (§4, after §4.1 is answered) and heat map | 2.5 days |
| **B** | Create the database: `heurist/tests/DemoCreateDb.php` calls `hserv/utilities/DbUtils.php::databaseCreateFull()` (bootstrap as in `hserv/utilities/cli_bootstrap.php`), owner user 2. B1: check every source and licence. B2: download each dataset into its own empty folder; Python scripts (run with `-I`, kept outside that folder) reduce it to one normalised JSON per dataset (places with coordinates, persons, events with dates, links by key); Wikidata through the SPARQL endpoint with a generic User-Agent | 0.5 day |
| **C** | Definitions. Reuse core types first (Person 10, Place 12, Relationship 1, Presentation set 2-1112, CMS types). Copy from `osmak_mapping` by concept code with the legacy definitions import (`hserv/structure/import/dbsImport.php`): Life event (geo fields 2-134 / 2-864 / 1088 / 777-1201) and Story element 1414-100. New types inserted by `heurist/tests/DemoDefinitions.php` straight into `defRecTypes` / `defDetailTypes` / `defRecStructure` / `defTerms`, then the definitions cache is cleared: Taxon (rank, parent pointer, authority, year), Polity + Polity extent (pointer to polity, date range, polygon), Disease outbreak (place pointer, year, source), Migration flow (origin / destination place, year, number), Expedition camp (date, place, geo), Country (polygon from Natural Earth). Existing concept codes reused for fields where they exist | 0.5 day |
| **D** | Import: `heurist/tests/DemoDataImport.php --db=Demo_Presentation --dataset=D1..D8 --write\|--delete`, pattern of `heurist/tests/StoryMapTestData.php` (`ServiceFactory::fromLegacySystem($system)->recordEditController()->execute('POST', …)`, `rec_ScratchPad = demo-<dataset>` for re-runs). Saved through the srv save classes so title masks, date index and links are right; plain SQL only if this is too slow for D2 / D3 (then titles and date index rebuilt). Order: places → persons / towns / taxa → events and relationship records. Records public | 1 day |
| **E** | Presentations made in Explorer through the UI (also the browser check of the November work): query sources, map documents and layers with symbology, story maps (topic types, expansion rules, `map.connect` / animation per scenario), crosstabs, card / list reports. Each one listed here with its settings; bugs found go into this plan as review items | 1 day |
| **F** | Website built in the CMS designer from the page templates (Cover, Story map, Map with panels, Discover), module links per page. Artem does the browser work; I prepare texts, queries and settings | 1 day |
| **G** | Transfer (§8) | 0.5 day |

Total about 7 days instead of the 2 days in the roadmap (2–3 Dec), because of §4 and the larger data set. 27p moves
accordingly (agreed 2026-12-01).

## 8. Transfer to the server

`heurist/tests/DemoDbTransfer.php`:

1. `mysqldump --no-create-info --skip-triggers --complete-insert hdb_Demo_Presentation` (locally the database is stored
   as `hdb_demo_presentation`).
2. Replace the back-quoted lower-case table names by the names from `admin/setup/dbcreate/blankDBStructure.sql`
   (`` `records` `` → `` `Records` ``, …); stop if an unknown table name remains.
3. Zip the file store folder of the database (uploaded files, smarty-templates, icons) as `Demo_Presentation`.
4. On the server: create `hdb_Demo_Presentation` from `blankDBStructure.sql` + `addFunctions.sql`, load the data with
   `FOREIGN_KEY_CHECKS=0`, then `addProceduresTriggers.sql` and `addReferentialConstraints.sql`; unzip the file store;
   check that `sys_dbVersion` equals the server version.
5. A trial restore into a second local database first.

## 9. Verification

- Each import: the counts per record type match the normalised JSON; `--delete` removes everything.
- `/api/Demo_Presentation/records?q=t:<type>` returns the records; every place has a geo value.
- Every row of the feature table (§5) opened in a browser (Explorer and website page) and ticked here.
- Transfer: the website opens from the trial restore, then from the server.
