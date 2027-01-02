# 41 Demo database and website

**Current state 2026-12-29:** phases A-F done and committed. Open: the final content of the website in `demo_4` (Artem) and
the transfer to the server (phase G), both in §15.

**Status: proposal 2026-12-01; scope, datasets, MySQL transfer, one website, the import rule, §4.1 and the schedule
agreed with Artem the same day (§2). Phase A implemented 2026-12-01: heat map (§4.2) and map filter by the
Timeline range (§4.3), both repos, map / timeline / explorer / website deployed, not committed, no browser check.
Phases B–E done 2026-12-01 (§10): database `Demo_Presentation` with 12,788 records of 8 datasets, first versions of
the presentations by script; D2 and D8 from Wikidata instead of the planned sources (§10.1). Next: browser check of the
presentations, map documents in Explorer (§10.5), then phase F (website).** **Map documents by script and story map
limit 1000 (§10.6); website built by script 2026-12-01 (§11.1), validated on the server, no browser check.** **2026-12-04 (§12): new database `demo_4`; datasets corrected in Demo_Presentation and ported with the same record ids — done, all counts equal, website validates; no browser check.** **2026-12-05 (§13): barbarian migrations — Nation type and the Magyars test dataset (25 records) with the story map *Barbarian migrations* in Demo_Presentation; the full dataset (27 nations, 254 elements, 203 places + 55 route waypoints) and its story map in demo_4 (§13.3); no browser check.** Roadmap stage A, item *Demo database and website*. **2026-12-24 (§14): page modules — Map takes the place fields of the page search, Timeline zooms to each new result, Graph option *Expand to the deepest level*; checked in headless Edge, not committed.**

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
| D2 | Cities (founding) | ~~*Princes and Towns*, D. Cantoni~~ → **Wikidata** (§10.1) | 500–1000 most important towns (by the size field of the dataset), always those used in D1 / D3 | CC BY |
| D3 | Plague outbreaks | *Years of the Plague* (Büntgen et al., Zenodo) | outbreaks in the D2 region 1347–1900, linked to the D2 towns | CC BY |
| D4 | Expedition route | Lewis and Clark National Historic Trail, NPS / data.gov: campsites + route | ~100 dated campsites, route line in segments | public domain |
| D5 | Empire polygons | Cliopatria (Seshat, Zenodo); AtlasPI if it exists and is better | Habsburg Monarchy (ties to D1), ~10 time slices; Roman Empire as a second one if time allows | CC BY |
| D6 | Migration flows | Zenodo bilateral migration 1990–2023 (fallback UN DESA International Migrant Stock) | 6–8 countries, capitals as places, 5-year steps | CC BY |
| D7 | Mammal taxonomy | Mammal Diversity Database `mdd.csv` | one order (Carnivora, ~300 species) up to Class | CC BY |
| D7a | Ranges of the D7 species | MDD column *countryDistribution* + Natural Earth country polygons | species → countries; the range is shown as the country polygons. IUCN range maps are not used: their licence forbids redistribution | CC BY / public domain |
| D8 | Life paths of writers and artists | ~~WikiLifeTrajectory~~ → **Wikidata** (§10.1) | 10 prominent writers / artists (e.g. Goethe, Dürer, Rubens, Voltaire, Tolstoy) with (time, place, coordinates) | as given by the authors (checked in B1) |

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
  number hidden), a click shows all / filters again. Fixed 2026-12-16: the button was lost when a map document was
  opened (a new Leaflet map); it is now created again and the number hidden follows the loaded layers.
- **Off by default** (Artem, 2026-12-21; Explorer and websites): a timeline only offers the filter, the user switches it
  on with the clock button (primary colour while on). It goes off when another map document is opened (not on a reload)
  and after a new search while the Workspace document is active. `setTimeFilter(range, {source: 'timeline'})`, sent by
  `ModuleHandle`; without `source` (story map) the filter applies at once and stays, as before.
- **Sync**: `ModuleHandle` turns `heurist-timeline-range-changed` into `timerangechange` (ISO dates) and
  `setTimeRange` → `api.setTimeFilter` for a map. Explorer: `IframeModuleAdapter` forwards it, `SyncEngine.setTimeRange`
  gives it to the other modules that take the results (a map registered later gets the current range). Website:
  `PageSync._timeRangeChanged` gives the range of a page timeline to every map of the page, whatever the selection
  group (§4.1.3).
- **Central date** (2026-12-16): when the timeline toolbar shows the *Central date* (`timeline.dateMode`), the maps are
  filtered by the period it names, not by the visible range: 20th century = 1900 … 1999 (option *Use strict century*,
  `behaviour.strictCentury`, advanced: 1901 … 2000), 1350s = 1350 … 1359, 1350 =
  the year, a month, a day (hours: the day). The event `heurist-timeline-range-changed` has it as `filter`. *Current
  range* or no toolbar: the visible range. A record is shown when its dates fall in the period or overlap it; a
  record date `1350` is the whole year, `1350-05` the whole month.
- **Story map**: `storyElement().time` = first … last date of all date fields of the element (`temporalSpan`: a year =
  the whole year, a month = the whole month, temporal objects `estMinDate` … `estMaxDate`). With *Apply time filter on
  the background map* `HStoryMap._setCurrent` calls `storyMapBinding.setTimeFilter(element.time)` (Start / End: no
  filter); the places of the story have no time and stay; `clear()` removes the filter.
- Localization (map, explorer; eng / fre): *Filter by the timeline*, help, *Filtered by the timeline*, *hidden*,
  *Click to show all*.
- Tests `shared/test/timeFilter.test.js` (spans, element time, SyncEngine, ModuleHandle). `npm test`: 2032 pass.
- Browser check: Explorer with Map + Timeline on a result with dates (drag the timeline, the clock button, the option
  off); a website page with Map + Timeline; a story map with a background map document and the option on.

### 4.4 Timeline filter for Graph and Data — idea, not planned (discussed with Artem 2026-12-16)

**Agreed (Artem)**
- Graph: in Explorer and on websites. Data: on websites only; in Explorer it always shows the whole result.
- Only records of the current result are checked. In the Graph a linked record is hidden when no visible record leads
  to it.
- Filter by record ids given by the timeline, not by dates: records in Data and Graph may have no date fields.

**Proposed (to confirm)**
- The timeline sends the ids **out of** the range. Records it does not know (no date, or above its limit of 500-5000)
  stay visible, as on the Map. Sending the ids that fit would hide them.
- Website: an option per element, off by default, only for a module that shows the same records as the timeline.
- A clock button shows that the filter is on and can pause it, as on the Map.

**How it could work**
- Timeline: ids from its loaded items and the filter range (`timelineFilterRange`); a record with several dates is out
  only when all of them are out. Sent with the event `heurist-timeline-range-changed`, on through `ModuleHandle`,
  `SyncEngine` / `PageSync`.
- Graph: `hidden` flag of vis-network on nodes and on their edges. No reload and no new layout. The legend's way
  (`syncGraph`) runs the layout again, so nodes may move.
- Data: pages come from the server, so the ids go into the request (`ids:-1,2,3` exists), together with the text
  search. Sent when dragging stops; the table goes back to page 1. No new endpoint.

**Open**
- The Map checks dates itself (all date fields of the record), so it can differ from a timeline with chosen or linked
  time fields. The Map could use the same ids later.
- Cost of a request with up to 5000 ids: to measure.

**Estimate** (rough, without tests)
- Common part (ids from the timeline): ~70 lines, low complexity. Graph: ~120 lines, low to medium; the only real logic
  is which linked records stay, calculated again after an expansion or a change in the legend.
- Data: ~150 lines, medium: paging, counts, text search and export are affected.
- Recommendation: the common part and Graph first; Data only when a real website needs it (a Filter widget with a date
  field covers part of it).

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

## 10. Phases B–E — implemented 2026-12-01

All scripts are in the git-ignored `heurist/tests` folder: `DemoCreateDb.php`, `DemoDefinitions.php`,
`DemoDataImport.php`, `DemoPresentations.php`, helpers in `tests/demo/` (`q.php`, `deflist.php`, `terms.php`,
`retitle.php`, `delkeys.php`, `dbinfo.php`). Downloads in `tests/demo/raw/<source>/`, normalised JSON in
`tests/demo/data/`, record keys in `tests/demo/data/keys.json`. The preparation scripts (Python, run with `-I`) are in
`tests/demo/prep/`: `prepare.py` (all datasets), `wd_persons.py`, `wd_towns.py`, `sparql.py`.

### 10.1 Sources — changes from §3

| # | Planned | Used | Why |
|---|---|---|---|
| D2 | Princes and Towns (Cantoni) | Wikidata: European cities and towns (classes city, big city, urban municipality of Germany …) with inception (P571) before 1900 and population; 712 towns west of 45°E | the Cantoni data is not published (on request only) |
| D3 | Years of the Plague (Zenodo) | the same data on EnviDat (doi:10.16904/envidat.181), **ODbL** | the Lat/Lon columns of the source are swapped; the Eisleben rows are broken (comma in the name, no latitude: 51.528 added); Seville year 9999 dropped |
| D5 | Cliopatria | Cliopatria (GitHub, CC BY 4.0): *Habsburg Monarchy* + *Austrian Empire* + *Austria-Hungary* as one polity (11 slices), *Roman Empire* (11 slices) | |
| D6 | migration | Zenodo 17344747 `mig_bilateral.csv` (IIASA, CC BY 4.0): 9 countries (DE, GB, FR, ES, IT, PL, UA, TR, SY), years 1990, 1995 … 2020, 2023, flows of 1000 and more | |
| D7 | MDD | MDD v2.4 (Zenodo 18135819, CC BY 4.0): Carnivora, living species; ranges from *countryDistribution* + Natural Earth 50m | |
| D8 | WikiLifeTrajectory | Wikidata: residence (P551), work location (P937), education (P69) with dates, birth, death, burial; the 10 painters / writers with the most dated places: van Gogh, Michelangelo, Velázquez, Dalí, Goya, Raphael, Rembrandt, Dürer, Rubens, Apollinaire | WikiLifeTrajectory has places as raw text without coordinates ("he, four years, Rio de Janeiro"); its annotated set is in pickle files, which are not loaded from an outside source |

### 10.2 Database and definitions

- `DemoCreateDb.php`: `DbUtils::databaseCreateFull` with the core definitions, owner copied from user 2 of
  `osmak_mapping` (same login). In CLI `HEURIST_DIR` must be defined before the autoloader.
- `DemoDefinitions.php` (can run again):
  1. Legacy definitions import (`DbsImport` with `databaseURL` = the local `osmak_mapping`): Generated report 2-1105,
     File resource 2-1106, the system entity types 2-1107 … 2-1111 and Presentation set 2-1112 — they are not in the
     reference database 2 yet ("Unable to get rectype definition with id#1112 from registered database #2").
     The reference database (2) is **Heurist_Core_Definitions on heuristref.net**:
     `https://heuristref.net/heurist/?db=Heurist_Core_Definitions` (Artem, 2026-12-01). New definitions of the plans
     (Presentation set, system entity types, query source fields 2-1160 … 2-1165) should be added there, so new
     databases get them by the normal import.
  2. Terms: life event types *Reigned*, *Studied at*, *Worked at*; place types *Campsite*, *Territory*; vocabularies
     *Taxonomic rank* (Class … Species) and *IUCN Red List category* (codes LC … DD).
  3. New record types (concept codes 0-121 … 0-125, the database is not registered): **Taxon**, **Plague outbreak**,
     **Migration flow**, **Expedition**, **Polity**; new fields *Wikidata ID* (Person, Place), *Population* (Place),
     *Number of migrants*, *Taxonomic rank*, *Parent taxon*, *Taxonomic authority*, *IUCN status*, *Distribution
     (countries)*. Structures written into `defRecStructure`; existing fields reused (2-134 / 2-864 as origin /
     destination, 1414-1089 story element list, 2-9, 2-10, 2-11, 2-28 …).
  4. Title masks: Story element `[2-1]` (the core mask put HTML and line breaks into titles); Life event
     `[2-247.2-1]: [9-77.code] [2-9] @ [2-134.2-1]` — a term in a title mask always has its parent labels
     (*Life.Birth*), so the life event types got their label as code.
  5. Query source (3-1021), map document, map layer: structure taken over from `osmak_mapping` (fields 2-1160 … 2-1165
     imported; the bounding rectangle optional).
  - Found: `DbsImport` leaves the connection in a transaction — the script commits after it.

### 10.3 Data (`DemoDataImport.php --dataset=D1|D2|D4|D5|D6|D7|D8|all --write|--delete`)

Saved in process with the srv record edit controller (title masks, date index, links), public, marked in
`rec_ScratchPad`: `demo-places` (shared places) / `demo-<dataset>`. Portraits are remote files (Wikimedia Commons URL,
width 600) registered with the srv file controller. About 0.18 s per record (D2: 34 min).

Species images (2026-12-02): Taxon got the field *Image* (2-39, optional). The image of each species is its Wikidata
image (P18, a Wikimedia Commons file, free licence on its Commons page), found by scientific name (P225); names MDD
writes differently were looked up under the Wikidata name (e.g. *Lutra cinerea* → *Aonyx cinereus*,
`tests/demo/raw/mdd/species_alt_names.json`). 297 of 314 species have one; 17 rare species have no image on Commons.
The URL is in `image` of `D7_mammals.json` (a new import registers it); the records imported before got it with
`php tests/DemoDataImport.php --dataset=D7 --images` (remote files, width 600, as the portraits). MDD pages and the
Mammal Society image library were not used: their images are not offered for reuse.

| Dataset | Records |
|---|---|
| Places (all datasets) | 2,914: towns, plague locations, Wikidata places, countries with Natural Earth polygons, 641 campsites, 22 territories |
| D1 Habsburgs | 175 persons (90 best-known Habsburgs born 1400–1900 + their spouses), 884 life events (birth, marriage, reign at the capital of the title, death, burial), 273 relationships (IsFatherOf / IsMotherOf / IsMarriedTo), 185 portraits |
| D2 + D3 | 712 towns with founding date and population; 6,837 plague outbreaks (place and year; duplicates of the source merged) |
| D4 | 1 expedition, 641 camps as story elements (begin = previous camp, end = this camp) |
| D5 | 2 polities, 22 story elements (begin = previous slice, end = this slice; polygons simplified) |
| D6 | 430 migration flows |
| D7 | 460 taxa (1 class, 1 order, 16 families, 128 genera, 314 species) with their countries; 297 species with an image (2026-12-02) |
| D8 | 10 persons, 120 life events |

### 10.4 Presentations (`DemoPresentations.php --write`, first versions)

| Kind | Name | Settings |
|---|---|---|
| Card report | Record card | `Record card.tpl`; template of the story elements |
| Query sources | Habsburg family, Writers and artists, Towns, Plague outbreaks, Towns and plague outbreaks, Migration flows, Carnivora, Lewis and Clark camps | for the website pages and map layers |
| Story map | Habsburg lives | topics = the Habsburgs, Person → Life event, connect auto, *Fly and fade in* |
| Story map | Life paths of artists | the 10 artists, connect path, *Follow the path*, keep |
| Story map | Lewis and Clark Expedition | Expedition → camps, connect path, *Draw the path*, keep; limit 1000 (§10.6) |
| Story map | Territory of the Habsburg Monarchy | Polity → slices, connect change, *Change* (morph), carousel |
| Story map | Migration between European countries | topic = a country, the flows to it (`lt:864`), connect arc, *Draw the path* |
| Crosstab | Plague outbreaks: country × century | heat map, table and chart, drill-down |
| Crosstab | Plague outbreaks per decade | bar chart (peak in the 1630s) |
| Crosstab | Migration: year × destination | sum of *Number of migrants*, line chart |
| Crosstab | Towns: country × founding century | stacked bars |
| Crosstab | Carnivora: family × IUCN status | species only, family = 2 hops over *Parent taxon* |

Checked on the server: all crosstabs answer `/records/aggregate?op=crosstab` (e.g. 30 countries × 7 centuries, 6,837
outbreaks); the story rules give the elements of a topic (Maria Theresa 6, Lewis and Clark 641, Habsburg territory 11,
migration to Germany 64).

### 10.5 Open (next)

1. **Browser check** of every presentation in Explorer (story maps: places, animation, timeline band; crosstabs: chart
   types, heat map).
2. ~~Map documents~~ — made by script (§10.6).
3. ~~Lewis and Clark limit~~ — the limit is 1000 now (§10.6).
4. Graph page configuration: *Hierarchical (top down)* for the taxa, expansion levels for the family.
5. Phase F (website, §11) and G (transfer).

### 10.6 Map documents and story map limit (2026-12-01, Artem: limit up to 1000, map documents by script)

- **Story map limit 1000** (was 500): `STORY_LIMIT.max` in `shared/src/widgets/storymap/storyMapModel.js` (the story
  service uses it, its own constant 500 removed), `StoryMapSettings::MAX_LIMIT` on the server; test input changed to
  1500. The Lewis and Clark story map has limit 1000. Explorer and website deployed.
- `heurist/tests/DemoMaps.php --write` (mark `demo-maps`): a query source, a vector layer and its symbology per layer,
  and four map documents with bounding box, zoom bookmarks (with years) and base map:

| Map document | Layers | Symbology |
|---|---|---|
| Towns and plague | Towns (695), Plague outbreaks (6,837) | towns: `fa-city`, thematic *Founding century* 1000–1899 (blue); outbreaks: circles, thematic *Century of the outbreak* 1300–1899 (yellow → brown) |
| Empires | Territories (22 polygons with dates) | purple fill, 25 % |
| Mammal ranges | Countries of the Carnivora (179) | green fill, 40 % |
| Lewis and Clark | Camps (641) | `fa-campground` |

## 11. Website (phase F) — plan 2026-12-01

**Approach:** built by script, as *Add page* builds pages. The page templates are plain JS on `CmsRecordDocument`
(`shared/src/site/cmsPageTemplates.js` `buildTemplatePage`, catalog entries of `designerCatalog.js` such as *Map with
panels*); a Node script (run like the tests, with the CSS loader) builds the content and configuration of each page into
JSON, `heurist/tests/DemoWebsite.php` saves the website (setup action, then the CMS home and the menu pages) through the
srv record / website services. Artem then polishes the pages in the designer. No new endpoints.

| Page | Template / elements | Data and links |
|---|---|---|
| Home | Cover (banner, title, short text) + Features: one card per scenario with image and link | portraits / maps as card images |
| Royal family | Graph (levels 0–2, family relations) beside the Story map *Habsburg lives*; Map + Timeline below | Graph *Selection* → story topic (`topicFrom`); query source *Habsburg family* |
| Cities and the plague | **Map with panels** (multilevel 27o): map document *Towns and plague* as the base; panels: Filter (century, country), Crosstab *country × century* (heat map), record card of the selected town; Timeline band at the bottom | timeline range filters the map (§4.3); crosstab drill-down → map selection |
| Expedition | Story map page template (published layout): *Lewis and Clark Expedition* + its Map + Timeline | |
| Empires | Story map *Territory of the Habsburg Monarchy* (carousel, morph) + map document *Empires* + Timeline | |
| Migration | Story map *Migration between European countries* (topic list = countries) + Crosstab *Migration: year × destination* (line) | |
| Mammals | Graph (hierarchical top down, query *Carnivora*) + Data list + Map *Mammal ranges* | On selection: map shows `lf:distribution` of the selected species ($SELECTED$, 27l1) |
| Life paths | Story map *Life paths of artists* with topic list (10 persons), own Map + Timeline | |
| Charts | Crosstabs: plague per decade (bar), towns by century (stacked), Carnivora by IUCN (stacked) | |
| Explore | Discover template: Explorer 80vh | |
| About the data | About template: sources and licences (CC0, CC BY 4.0, ODbL, public domain), links to the datasets | §3, §10.1 |

Order: Home, About, Explore (simple templates) first, then the story map pages (the Story map template exists), then
Royal family / Mammals (module links), Cities and the plague (multilevel) last. Estimate 1 day.

### 11.1 Implemented 2026-12-01

- `heurist/tests/DemoWebsite.php --write` (mark `demo-website`; `--write` deletes the website of an earlier run):
  1. `POST /website/setup` in process (the record edit controller with `hserv\web\WebsiteDefinitions`, as
     `hserv/controller/api.php` gives it). It needs field 2-1202 (*Presentations on this page*), which is not in the
     reference database: `DemoDefinitions.php` now aligns 99-51 / 99-52 with `osmak_mapping` too (2-1202 and the page
     translations field imported).
  2. `POST /website/0` with the title: the server writes the starter header, footer, home and an *About* page; the
     starter page is taken out of the menu and deleted.
  3. `tests/demo/website/build.mjs` (Node) builds the pages with the designer code (`CmsRecordDocument`,
     `buildTemplatePage` for the Story map and Discover templates, `insertElement('mapPanels')`, `setInstance` with
     `settings` / `records` / `dataSource`) from `ids.json` (presentations, map documents, query sources by title).
  4. Each page `POST /page/0` (name, version 4, content, configuration), then `POST /website/{id}/assign`.
  5. Second pass of the builder (`--home`): the home content (introduction + one card per page with an *Open* link to
     the page id), `PATCH /website/{id}`.
- Website **12852** *Heurist presentation demo*: `http://127.0.0.1/heurist/Demo_Presentation/site/12852`. Server
  validation (`GET /website/12852/validate`): no issues; all pages render (`/site/12852/{page}`).

| Page | Id | Elements |
|---|---|---|
| Royal family | 12853 | Graph (own records: query source *Habsburg family*) + Story map *Habsburg lives* with `topicFrom` = the graph, its own Map and Timeline |
| Cities and the plague | 12854 | Map with panels (stage *window*): map document *Towns and plague*; panel *Outbreaks per country and century* (34em) with the heat map crosstab; Timeline below (own records: *Towns and plague outbreaks*) — the page timeline filters the map |
| Expedition | 12855 | Story map template: *Lewis and Clark Expedition* + Map + Timeline |
| Empires | 12856 | Story map template: *Territory of the Habsburg Monarchy* |
| Migration | 12857 | Story map template: *Migration between European countries* + crosstab *year × destination* (line) |
| Mammals | 12858 | Graph *Hierarchical (top down)* + Data list (own: *Carnivora*); Map *Mammal ranges* with On selection of both: `[{t:Place},{lf:Distribution:[{ids:$SELECTED$}]}]` |
| Life paths | 12859 | Story map template: *Life paths of artists* (topic list) |
| Charts | 12860 | Crosstabs: plague per decade, towns by century, Carnivora by IUCN status |
| Explore | 12861 | Discover template (Explorer 80vh) |
| About the data | 12862 | Sources and licences table |

Not checked (browser): the look of every page; graph own records and the story topic from its selection; the
multilevel page (panel width, heat map in the panel, timeline filter of the document layers); Mammals On selection;
story map pages with their presets. Header and footer are the server starter (title, menu, copyright).

### 11.2 Review item 5 — Timeline options (Artem, 2026-12-03), implemented 2026-12-03

New options of the timeline form; (a)–(d) in *Default settings*, Advanced only; not committed, no browser check.

- (a) `options.timeline.minYear` / `maxYear` (*Earliest / Latest year*, integer, negative = BCE, empty = no limit) →
  vis-timeline `min` / `max`; `limitToExtent` (*Limit scroll to the extent of the items*): the first / last item plus
  5 % (at least half a year); given years win. With both years the start window is these years.
- (b) `zoomInLimit` / `zoomOutLimit` (*Maximum zoom in / out*): Millennia … Hours, "" = no limit. Zoom in = the
  smallest shown period is one unit (`zoomMin`); zoom out = the largest is ten units (`zoomMax`, the old fixed
  500 000 years when not set).
- (c) `showRectypeIcon` (*Show record type icon*, default on): off → no `.htl-marker` in the item.
- (d) `maxAllowedFeatures` 500 / 1000 / 2000 / 5000, default 1000 (as the map): records loaded **per band** (a band's
  own `limit` or its request's `limit` wins); before it was 100 000. The layer panel already marks a band as partial.
  A change of the value loads the bands again.
- (g) `hideBandLabels` (*Hide band labels*, default off, Advanced): on → class `htl-hide-band-labels` on the
  container hides `.vis-labelset`; vis-timeline then gives the label column no width.
- (e) New group *Behaviour*: `options.behaviour.zoomToExtent` (*Zoom to extent on init*, default on). Off: the first
  load does not fit the items — the view stays on the years of (a), else on the vis default period.
- (f) *Enable edit* (`options.interaction.editEnabled`, existing) — confirmed: it shows the pencil of the map document
  and of each band (layer) and the *Add map document* button; default off on websites, always off in a published page.

Code: `timelineConfigurationDefaults.js` / `Schema.js` / `Form.json`, `VisTimelineEngine` (`_limitOptions`,
`_yearWindow`), `TimelineDocumentApplication` (`starting`, `reloadAllBands`, limit in `loadBand`), localization eng/fre,
test `apps/timeline/test/timelineLimits.test.js`.

### 11.3 Review item 6 — horizontal Filter Form (Artem, 2026-12-03), implemented 2026-12-03

A horizontal Filter Form puts the Filter / Reset buttons (`.h-filter-form-actions`) in the same row as the fields;
fields and buttons wrap when the pane is narrow, groups give up their box (a group heading takes a full row).
Review 2026-12-03 (fields jammed in the left half): the fields share the width of the row (`flex: 1 1 200px`, no
max-width), 16px between them, the buttons keep their size. Before, only the Explorer north pane (`QuerySourcePanel.css`) and the crosstab (`crosstabParams.css`) did
this; the rules are now in `shared/src/widgets/filter/HFilterForm.css` for every horizontal form (website pages,
reports) and removed from those two files. Explorer, reports, website deployed; not committed, no browser check.

### 11.4 Review item 8 — Story map (Artem, 2026-12-03), implemented 2026-12-03

- (a) Close and clear left the story layer on the map and the band on the timeline. **Cause (found by Artem):** on
  the first story two layers *StoryMap: <topic>* were added, both with the place of the first element; the next
  element replaced only the second, Clear removed only the second. Two `showElement` calls at once: the first one,
  stopped by the second while its layer was being added, still stored the layer, and the second overwrote it, so the
  first layer was orphaned. Fix in `StoryMapBinding`: a stopped `showElement` (and an older `showStory`) removes the
  layer it has just added instead of storing it (`_drop`); test `shared/test/storyMapBindingRace.test.js` (fails on
  the old code). Also: `StoryMapTool._clearAll` removes the map
  layers and the timeline bands **first** (before an error of the List, form or picker could stop it);
  `StoryMapBinding._add` removes a layer that was still being added when `clear` / `clearStory` ran;
  `storyTimelineLayer.sync` stops when a reset ran while it waited for the timeline. Browser check needed; if it is
  still there, the console warning of *Story map: Close and clear* tells where it stops.
- (b) A topic chosen outside the picker (selection from another element with the topic list shown) showed `#id` in
  the picker: `HInputResource.setValue` now fetches the title of a record it has no title for (before: only when the
  input was drawn). Applies to every record picker in dropdown mode.
- (c) The popup of a story place on the map showed `rec_ID 3710 story_ID 3710 role begin`: `elementFeatures` now
  gives `rec_Title` (the element title without formatting tags) and `rec_RecTypeID`, so the map's minimal popup shows
  the title and the ID.

### 11.5 Review item 9 — selected node of the Graph (Artem, 2026-12-03), implemented 2026-12-03

No configuration option (as agreed). `VisNetworkAdapter` gives vis-network `chosen.node` / `chosen.label`: a selected
node has a red border (`#e0201b`, 4px), a red glow (also visible on image nodes, which have no border), 30 % more
size and a bold label; a hovered node a 2px border (the default hover colour change is replaced). Test
`apps/graph/test/selectedNode.test.js`. Graph deployed; not committed, no browser check.

### 11.6 Review item 10 — record card templates (Artem, 2026-12-03), implemented 2026-12-03

- Smarty report *recordCardRow* for Demo_Presentation (given as code, Artem adds it): squared thumbnail 120×120
  (`object-fit:cover`, the record type icon faded when there is none) and the plain title below (2 lines).
- HRecordList sizes (before): Rows a fixed 280px wide (all as high as the tallest), Cards grid columns of at least
  190px and at least 150px high, Extended at least 240px high — not taken from the template.
- Two new options of the Data module (`config.defaults`, form after *Extended view template*, Advanced, shown for
  Cards / Rows / Extended), given to HRecordList as `fitTemplate` / `hideRecordInfo` (classes on the content):
  - *Take card size from template* (`fitTemplate`): report-template cards only. Rows: `width:max-content` (at most
    the pane); Cards: no minimum height, each card as high as its template; Extended: as high as the template. Minimum sizes so lazy loading does not load too many cards at once
    (2026-12-03): Rows at least 120px wide, Extended at least 120px high, a Card 120px high while its template loads.
  - *Suppress record info* (`hideRecordInfo`): no `.h-recordlist-card-top` (record type icon, owner info) above the
    template, the template fills the card; the collection checkbox stays when it is shown.
- Test `shared/test/recordListTemplateCards.test.js`. All modules deployed; not committed, no browser check.
- **Review 2026-12-05 (Artem): simpler rule, replaces the CSS-only sizes above.** Cards overlapped the next row
  (few cards) or stayed jammed (many); Rows grew while their templates loaded, so a record scrolled to on the right
  moved out of view. Now the **first loaded item gives the size of all** (`HRecordList#_fitFirstItem`, measured once
  per view mode + template, kept for the next render; CSS variables `--h-recordlist-fit-width` / `-height` on the
  content):
  - Cards: its width = minimum column width (grid `minmax(width,1fr)`), its height = min-height of every card
    (before measuring 190px / 120px);
  - Rows: its width = width of every card (before measuring 280px), at most the pane;
  - Extended: 100 % wide, height from the content, at least 120px.
  - The record scrolled to (selection, current record) is scrolled to again for 3 s while templates load and
    change sizes (all view modes); a wheel / click / key / touch of the user ends that.

### 11.7 Review item 11 — the male line from Rudolf I (Artem, 2026-12-03), done 2026-12-03

Persons of D1 without a father in the tree (Frederick III, Albert VI, Ladislaus the Posthumous) are now connected:
8 persons from Wikidata (Rudolf I of Germany Q76956, Albert I of Germany Q153956, Albert II of Austria Q158434,
Albert III Q166853, Leopold III Q275651, Ernest Q276526, Albert IV Q435978, Albert II of Germany Q157112) with their
life events (birth, reign at the capital, death, burial; no marriages, no spouses) and 12 places, and 10
`IsFatherOf` relations only: Rudolf I → Albert I → Albert II → Albert III / Leopold III; Albert III → Albert IV →
Albert II of Germany → Ladislaus; Leopold III → Ernest → Frederick III / Albert VI (fathers checked against Wikidata
P22).

- `tests/demo/raw/wikidata/habsburg_extra_qids.txt` → `wd_persons.py --positions` → `habsburg_extra.json`;
  `tests/demo/prep/habsburg_extra.py raw data` adds them to `data/D1_habsburg.json` (the file before:
  `D1_habsburg.before-extra.json`); `php tests/DemoDataImport.php --dataset=D1 --write` wrote the 58 new records
  (one place existed already).
- `php tests/DemoHabsburgIds.php --write`: the 8 persons got *Person role* = *Habsburg family* (the topics of the story
  map *Habsburg lives*: `t:10 f:1045:10796`, now 184 records), and the id list of the query source *Habsburg family*
  (12812, the graph of the *Royal family* page) has all 183 D1 persons.

### 11.8 Review 2026-12-05 items 3–4 — Zoom to selection (Artem), implemented 2026-12-05

- **Option *Zoom to selection*** (`options.interaction.zoomToSelection`, default off) in the Interaction section of
  Graph, Map and Timeline: the module zooms to records **selected in another module**. `ModuleHandle.setSelection`
  (Explorer and website pages) now gives `{replace: true, external: true}` instead of `zoom: false`; each application
  zooms on `external` with the option (`MapApplication` / `TimelineApplication` / `GraphApplication#setSelection`).
  The Map's own *Zoom on selection* (a selection made on the map) stays separate; both got a help text.
- **Graph: Zoom to selection button** (`fa-crosshairs`, zoom group after *Fit graph*): native vis-network
  `fit({nodes: selected, maxZoomLevel: 1})` — centred, not closer than the natural node size (`zoomToNodes` in
  `NavControls.js`, `VisNetworkAdapter#zoomToSelection`, public API `zoomToSelection()`).
- Localization map / graph / timeline eng + fre. Tests: `apps/{map,timeline,graph}/test/…zoomToSelection*.test.js`,
  `shared/test/moduleHandle.test.js`. Deployed; not committed, no browser check.

## 12. New demo database demo_4 — preparation and port (agreed with Artem 2026-12-04)

`Demo_Presentation` was made from a local copy of the reference database, so many definitions are out of date. Artem
created `demo_4` (`hdb_demo_4`) with the current definitions. The datasets are corrected in `Demo_Presentation` first
(phase 1), then ported to `demo_4` (phase 2). Demos of the website: (1) Royal family and artists' lives, (2)
Carnivora, (3) polity territories with morphing, (4) migration and plague in crosstabs / charts, (5) Lewis and Clark.

### 12.1 Decisions (Artem, 2026-12-04)

1. Ported as they are: Persons 10 (Habsburgs and artists), Life events 48, Relationships 1, Taxa 121, CMS home and
   pages, Presentation sets, Query sources (and the map documents / layers they use).
2. **Event places** = Place + new Place type term *Event location*; Artem makes Place type (3-1068) multi-value, so a
   place shared with another dataset gets both types. Country points used by life events (Italy 2401, Spain 2408,
   Belgium 2445, Netherlands 2446, Germany 2447) get only *Event location* — they no longer mix with the country
   polygons.
3. **Species ranges** from Zenodo 6644198 (Marsh et al. 2022, expert ranges harmonised to MDD v1.2, CC BY 4.0;
   `MDD_Carnivora.zip`, GeoPackage), simplified, stored in *Mappable location* (2-28) of the species Taxon record.
   *Distribution (countries)* stays as information. Not used: iNaturalist geomodel (predicted ranges, licence not
   confirmed; 118552 is the domestic cat, not in MDD).
4. **Polities**: Roman Empire, Habsburg Monarchy, Mongol Empire, Ming, Qing (Cliopatria), with finer borders; the
   morph is fixed for multi-polygons.
5. **Port = copy with the same record IDs** (record ids in configurations, pages and links stay valid); definitions
   mapped by concept code, definition ids inside JSON / queries rewritten.
6. Towns (D2) are dropped (600 towns, half of them in Poland). Plague (D3) and migration (D6) only in crosstabs and
   charts; their story maps are deferred.

### 12.2 Facts (2026-12-04)

- demo_4 local ids differ and some have another meaning: Presentation Set rectype 114 → 1112; fields 1162 → 1187,
  1163 → 1203, 1186 / 1188 / 1190 / 1191 / 1193 → 1160 / 1162 / 1164 / 1165 / 1204; terms 10610–10613 → 10642–10645.
  The local definitions (Taxon 121 … Polity 125, fields 1178–1185, terms 10775–10796) are missing; demo_4 1182–1185
  are other fields (1182 = *Card View Report*).
- About 45 definition ids inside JSON of query sources, presentations, layers and the Mammals page (`"t":"121"`,
  `"f:1179"`, `"lt:1182"`, `"lf:1185"`, `"topicType":124`, path `"123:lt134:12:28"`, `"field":1180`,
  `"code":"122:9"`, `"f:1181":"10785"`).
- Same users and groups in both; DP records 1 … 12933, owner 2; 489 files, all remote URLs.
- **Morph bug** (`LeafletLayerAnimation.js` `morph`): all 22 slices are multi-polygons; the begin used its *first*
  part, the target its *largest* part, and `setLatLngs` dropped the other parts — the morph started in North Africa
  for 1094 / 1098 and the begin territory disappeared. 1100–1102 worked because their first part is the largest.
- **Generalised borders**: `prepare.py` kept every n-th point (about 60 per ring).
- Lewis and Clark (12822) uses the same place paths as the working territory story map; to check in the browser.

### 12.3 Phases

| # | Work | State |
|---|---|---|
| 1.1 | Event location term + places (`tests/DemoEventPlaces.php`), after 3-1068 is multi-value | done 2026-12-04: 299 places, 5 country points only *Event location* |
| 1.2 | Species ranges (`tests/demo/prep/geoprep.py ranges`, `DemoDataImport.php --dataset=D7 --ranges`), 2-28 on Taxon, Mammals map / On selection | done 2026-12-04 (§12.6) |
| 1.3 | Polities: Douglas–Peucker instead of n-th point, 5 polities, D5 re-imported, story map *Empires* with topic list | done 2026-12-04 (§12.4) |
| 1.4 | Morph fix for multi-polygons (+ test), map deployed | done 2026-12-04 (§12.4) |
| 1.5 | Lewis and Clark: browser check, fix | cause found and fixed 2026-12-04 (§12.4); browser check open |
| 1.6 | Towns removed from presentations, map document and Charts page | done 2026-12-04 (§12.4) |
| 2 | `tests/DemoPort.php --dry\|--write`: definitions into demo_4, id maps, record set + pointer closure, SQL copy with the same ids, JSON / query rewrite + scan of left ids, titles and date index, file store items; checks | done 2026-12-04 (§12.6); browser check open |

### 12.4 Phase 1 — done 2026-12-04

- **Morph** (`apps/map/src/engine/leaflet/LeafletLayerAnimation.js` + new `polygonParts.js`): the largest part of the begin
  polygon morphs into the largest part of the target (both by area); the other parts of the begin are kept in a
  temporary polygon of the same style that fades out during the morph and is removed after it. Test
  `apps/map/test/engine/polygonParts.test.js`. Map deployed. Not checked in a browser.
- **Polities** (`tests/demo/prep/geoprep.py polities raw data`): Douglas–Peucker 0.02°, parts and holes under 0.02 square
  degrees dropped (the largest part stays); about 1,000 points per slice — the n-th point decimation kept about 60 per
  ring. Cliopatria itself is not finer. 5 polities × 12 slices (Roman Empire −31…394, Habsburg Monarchy 1487…1918,
  Mongol Empire 1206…1285, Ming 1375…1644, Qing 1645…1911). D5 deleted and imported again (the old territory places
  deleted with `tests/demo/delkeys.php`): 60 places, 60 story elements, 5 polities. Story map 12823 renamed *Empires*
  (topic type Polity, so the topic list has the 5 polities); map document *Empires* (12844): extent Eurasia, zoom
  bookmarks Mongol Empire and China added (`tests/demo/empdoc.php`).
- **Lewis and Clark** — cause: a server bug of §4.3. `MapFeatureService::featuresForIds` used `$properties` both for the
  callback of the `when` properties and, inside the loop, for the properties of a linked feature; from the second batch
  (500 records) `call_user_func` got an array → HTTP 500 *Unable to produce map data* for every `/map` with place paths
  and more than 500 records (the story map reads the places of its 641 elements in one call). Fixed in
  `srv/Records/Map/MapFeatureService.php` (callback renamed `$extraProperties`); `tests/demo/mapdbg.php` repeats the
  call in CLI (641 features for begin and end now). The story map layer must show now; browser check open.
- **Towns dropped** (`tests/DemoDropTowns.php`): crosstab *Towns: country × founding century*, query sources *Towns*,
  *Towns (map)*, *Towns and plague outbreaks*, layer *Towns* deleted; map document 12841 → *Plague outbreaks* (only
  the outbreak layer); page 12854 → *Plague outbreaks* (timeline on the query source *Plague outbreaks*); the towns
  crosstab and its heading removed from the Charts page. Texts of the home, Empires and About pages and of the
  Empires map document updated (`tests/DemoTexts.php`).
- **Event location** (`tests/DemoEventPlaces.php`): term *Event location* under Place types > Thematic
  (`DemoDefinitions.php`), added to the 299 places of life events; the 5 country points (Italy, Spain, Belgium,
  Netherlands, Germany) have only this type now.

### 12.5 Phase 2 — port script (2026-12-04)

`tests/DemoPort.php [--from=Demo_Presentation] [--to=demo_4] [--clear] [--write]`; without `--write` a dry run.

- Definitions in the target first: `php tests/DemoDefinitions.php --db=demo_4 --no-align` (new option: without the
  alignment of the query source / map / CMS structures with `osmak_mapping` — demo_4 has newer ones). Local types got
  new ids in demo_4: Taxon 1113, Plague outbreak 1114, Migration flow 1115, Expedition 1116, Polity 1117; fields
  1205–1212; terms 10647–10668. It also adds the term *Habsburg family* (Person role) and makes Place type (Place) and
  URL(s) (Person) repeatable, as in Demo_Presentation.
- Maps: record types and fields by concept code, local ones by name (+ type); terms by concept code, local ones by
  label under the mapped parent.
- Record set: Person, Life event, Relationship, Taxon, Plague outbreak, Migration flow, Expedition, Polity, Presentation
  set, Query source, Map document, Map layer, CMS home, CMS page + every record they point to: 12,327 records (2,334
  places; the town-only places are left out).
- Copy in one transaction with plain SQL (the srv save would take about 40 min): Records with the same `rec_ID`,
  recDetails with mapped field ids and enum / relation type values, files with new ids and the same obfuscated key.
  The triggers fill recLinks and the date index. Then the titles with the target masks and the Smarty templates of
  the card reports (`recordCardRow.tpl`).
- JSON rewrite (dry run): 48 texts, 20 records changed — query keys and `t` values, `topicType`, `rectype`, `field`,
  path codes (`122:lt134:12:26` → `1114:lt134:12:26`), term values (also with an operator, `=10785`); no number left
  to check.

### 12.6 Ranges and port — done 2026-12-04

- **Ranges**: `MDD_Carnivora.zip` (1.45 GB, md5 as on Zenodo) → `MDD_Carnivora.gpkg` (4.3 GB, 299 species, MDD v1.2
  names) in `tests/demo/raw/mol/`. `geoprep.py ranges` reads it with sqlite3 + its own WKB reader, simplifies each
  species as it reads (grid snap tol/2 for rings over 5,000 points, Douglas–Peucker 0.05°, parts under 0.05 square
  degrees dropped): 265 million points → 449,000 (60–2,000 per species), `data/D7_ranges.json` 6 MB.
  `DemoDataImport.php --dataset=D7 --ranges` writes them to *Range* (2-28): **296 of 314 species**; 18 renamed species
  of MDD 2.4 found by epithet and checked by hand (`raw/mol/mdd24_to_v12_names.json`: *Arctocephalus* → *Arctophoca*,
  *Neogale* → *Mustela*, *Otaria flavescens* = *O. byronia* …). Without a range (no map in v1.2): 16 recent splits and
  *Canis familiaris*, *Felis catus*.
- **Mammals map** (`tests/DemoMammalsMap.php`): query source / layer *Carnivora ranges (map)* = all species with a
  range, fill 6 % (overlaps show where many species live); map document description; page 12858: the map takes the
  selected species of the graph (`select` query `[{"t":"121"},{"ids":"$SELECTED$"}]`), no own records.
- **Found: fields of the demo types were not public.** `DemoDefinitions.php` made the structure rows *viewable*
  (logged-in users only), so a website visitor got no values of Taxon, Plague outbreak, Migration flow, Expedition,
  Polity, nor *Population* / *Wikidata ID*. Now *public* (structure, field and type), in both databases.
- **Title masks in demo_4**: the reference definitions have the CMS masks with escaped HTML (titles `lt;i&gt;…`) and
  only the placeholder *Please edit any Presentation Set record …* for Presentation set. `DemoDefinitions.php` unescapes
  the CMS masks and sets `[2-1]` for Presentation set. **To fix in Heurist_Core_Definitions too.**
- **Port** `php tests/DemoPort.php --clear --write` (3 min): 12,327 records (Artem's 2 test records deleted), 489
  files, JSON of 20 records rewritten; enum values mapped after the insert per field (a CAST in the insert failed on
  text values in strict mode). Equal in both databases: records per type, recDetails 59,402, recLinks 16,707, date
  index 10,511; no enum value without a term. Checked on the server: `/records?q=t:1113` (460), `/map` of a range,
  crosstabs plague / migration / Carnivora with the new ids, Lewis and Clark places (641), polity story rule (60
  elements), website 12852 validates without issues, all 11 pages render (HTTP 200).
- Local types in demo_4: Taxon 1113, Plague outbreak 1114, Migration flow 1115, Expedition 1116, Polity 1117.
- Open: browser check in demo_4 (story maps incl. morph and Lewis and Clark, Mammals selection → range, crosstabs,
  Royal family); then phase G (transfer of demo_4 instead of Demo_Presentation).


## 13. Barbarian migrations (story map demo) — 2026-12-05

The story map and its animation (27q1, 27q4) are shown with the migrations and invasions of the peoples of the
4th–10th century. Artem gave a test dataset first (*Magyars*: 1 nation, 12 places, 12 story elements = 25 records) to
test the whole workflow; the full dataset (several nations, several hundred story elements) follows in the same format.

### 13.1 Decisions (Artem, 2026-12-05)

1. Database **Demo_Presentation** (demo_4 is not touched).
2. New record type **Nation**: Name, Short description, Date (temporal), Origin (enum). In the file the story element
   points to its nation; in the database the **nation points to its story elements** (1414-1089, as Polity / Expedition).
3. New enum fields: *Origin* (Germanic, Slavic, Semitic, Turkic, Uralic, Iranian, Celtic, Romance, Baltic, Hunnic,
   Unknown) on Nation; *Movement type* (Migration, Invasion (Military intervention), Raid, Conquest, Settlement) and
   *Outcome* (Victory, Defeat, Settlement; repeatable) on Story element.
4. Animation per element by Movement type (field *Animation and Styles* 2-1090, 27q4 §10): Migration / Settlement →
   `connect: path; animation: follow_path` (a moving symbol); Invasion / Raid / Conquest → `connect: arc; animation:
   draw_path`. The story map default is arc + *Draw the path*.
5. No website page yet (later, with the full dataset).

### 13.2 Implemented

- Data file `heurist/tests/demo/data/nations/magyars.json` (as given).
- `heurist/tests/DemoNations.php [--file=magyars.json] --definitions | --write | --delete | --presentation`:
  - `--definitions` (can run again): vocabularies *Origin (language family)*, *Movement type*, *Outcome*; fields
    Origin 1195, Movement type 1196, Outcome 1197; record type **Nation 126** (title mask `[2-1]`); Story element
    (100) + Movement type, Outcome; all public.
  - `--write` (mark `demo-nations`, keys `nat:…` by name, so a later file with its own local ids shares places and
    nations; an existing nation gets the new elements added): places = Place with `POINT`, Place type *Event location*
    (new records — the dataset's places are regions, not the towns of D2); elements = title, the file's temporal
    object as given in *Start date* 2-10 (circa, ranges and determination kept), Start place 1414-1092 = Begin point,
    End place 2-864 = End point, Movement type, Outcome, description 2-3, links 3-1058, 2-1090 by Movement type;
    nation = Name, Short description, Date 2-9, Origin, its elements in file order.
  - `--delete`: all records of the mark.
  - `--presentation` (mark `demo-nations-presentation`): Presentation set **Barbarian migrations** (13110), kind
    story map, topics `t:126` (topic type Nation → topic list), rule *Nation → story elements*, order by date, limit
    1000, layout list, places begin 1414-1092 / transition 1414-1090 / end 2-864, card *Record card* (12811), keep on.
- Records: Magyars 13109, elements 13097–13108, places 13085–13096.
- Checked on the server: 25 records; dates stored with `estMinDate` / `estMaxDate` (E01 *circa* 850, E04 894–895);
  the story rule gives 12 elements; `/map` gives 12 begin and 12 end points; `--delete` removes all 25 and `--write`
  restores them (a second `--write` adds nothing).
- Open: browser check in Explorer (story map *Barbarian migrations*, topic Magyars: arcs for raids / invasions, a moving
  symbol for migrations, timeline band with the circa / range dates); then the full dataset.
- 2026-12-05: Map layer (3-1020) got field 2-1090 in Demo_Presentation (`DemoNations.php --definitions`); story
  elements are drawn with their own 2-1090 in ordinary map layers too (27q4 §12).

### 13.3 Full dataset in demo_4 (Artem, 2026-12-05)

Source `heurist/tests/demo/raw/barabarians/` (README.md of the folder; `historical_movements_301_1000.zip` = the same
files): `places.json` (203 places) + one file per nation in the Magyar schema (27 nations, 254 story elements). The
file ids (P…, N…, E…) are global keys; the Magyar ids are those of the test file.

- `DemoNations.php` generalised: `--dir=<folder in tests/demo/raw>` (places.json first, then the nation files; places
  by id), `--file=` as before. **Crosswalk** file id → record id per database:
  `tests/demo/data/nations/keys_<db>.json` (the Magyar keys of Demo_Presentation moved there from `keys.json`, by id;
  the old file kept as `keys.before-nations.json`). Order as the README asks: places, nations, elements; then each
  nation gets its elements (1414-1089) in file order. `--definitions` adds the terms of the data that are missing
  (Origin *Mixed* for the Avar-Slav coalition).
- **Route waypoints** (Artem's suggestion: no arcs across the sea where the route was overland):
  `tests/demo/data/nations/routes.json` — 55 waypoints (passes, river crossings, coastal stations: Cilician Gates,
  Syrian Gates, Dorylaeum, Nicaea, Nicomedia, Chalcedon; Dniester crossing, Noviodunum (Danube), Marcianopolis,
  Adrianople; Emona / Ljubljana Gap, Aquileia, Siscia, Verona, Montgenèvre, Nîmes, Narbonne; Scodra, central
  Bosnia; Rhegium / Messana; Tarraco, Dertosa, Valentia, Murcia; Roncesvalles, Burgos, León; Taza Gap, Tlemcen, Sétif,
  Tébessa; the Libyan and Egyptian coast road from Gabès to El Alamein; Moravian Gate, Lübeck, Zealand, Øresund;
  Carlisle, Preston) and the routes of **22 elements**: Arabs E116 E117 E118 E121 E122 E124 E131 E148, Avars E149,
  Bulgars E165 E166 E167, Goths E028, Heruli E237, Magyars E11, Ostrogoths E052 E055, Scots E254, Vandals E062,
  Visigoths E033 E038 E040. They are the Transition places (1414-1090) of the element; a waypoint is a Place with
  Place type *Event location* and the short description *Route waypoint added for the map display, not part of the
  source dataset*. Chosen by hand; **to review by Artem** (the data README itself says routes are schematic).
- Check `tests/demo/prep/routes.py` (`python -I -X utf8 prep/routes.py raw/ne/ne_50m_admin_0_countries.geojson
  raw/barabarians data/nations/routes.json`, from tests/demo): the line begin → waypoints → end against Natural Earth
  50m land; *open sea* = no land within about 15 km (a line along a coast that the 50m data draws a little inland
  does not count). Before: 63 elements over 80 km of sea; after: the 22 routed ones 0–21 km, the 40 left are sea
  movements (Viking raids and settlements, islands, North Sea / Channel / Irish Sea crossings, Arab, Vandal and Rus
  fleets) and stay as arcs.
- Run (demo_4): `php tests/DemoNations.php --db=demo_4 --dir=barabarians --definitions`, then `--write` (539 records
  in 96 s: 258 places, 27 nations, 254 elements; a second run adds nothing), then `--presentation`: story map
  *Barbarian migrations* **13603** (topic list = the 27 nations). demo_4 ids: Nation 1118, Origin 1213, Movement type
  1214, Outcome 1215; Map layer has 2-1090.
- Checked on the server: elements per nation = README table; Arabs story rule 42 elements; `/map story=1` of the
  Fatimid conquest of Egypt gives 17 transition places in the stored order.
- **After a new `DemoPort.php --clear`** (deletes every record of demo_4) the three commands above must run again;
  delete `keys_demo_4.json` first.
- Helper `tests/demo/delids.php DB ID,…` (delete records by id).
- Open: browser check of the story map in demo_4 (Arabs along the coast, Visigoths through the passes); review of the
  waypoints.

### 13.4 Background borders 375–1050 (Artem, 2026-12-07)

A tribe's area as *Begin place* did not work (the animation starts at its centre, it fades in for every element), so
the political borders are a **background map document** filtered by the time of the current element (§4.3).

Decisions: (1) demo_4 only; (2) each element filters the background by its own time (as before); the **Start / End
cards** now by the time of the whole story (first … last element) instead of no filter (all borders at once);
(3) Sasanian Empire added (2 slices); (4) Claude proposed the polities Artem had not listed (Great Moravia, Asturias /
León, Papal States, Aghlabids / Emirate of Sicily, Wessex / England, Mercia, Northumbria, Danelaw, Denmark, Norway,
Normandy, Bohemia, Poland, Croatia, Serbia); left out as too small: the duchies of Benevento, Spoleto, Naples, Gascony,
Thuringia, Bavarians, Gwynedd, Alba, Brittany.

- **Data** `tests/demo/prep/geoprep.py borders raw data` → `tests/demo/data/D13_borders.json`: table `BORDERS` =
  group → polity → its Cliopatria names (a chain of one continuing state, e.g. *Kingdom of the Franks* →
  *Carolingian Empire*; *East Franks* → *Kingdom of Germany* → *Holy Roman Empire*; *Magyars* → *Principality* →
  *Kingdom of Hungary*) → sample years (the slice containing the year). Only plain names (the names in brackets are
  composites). **No gaps**: a slice is valid until the next chosen slice of the polity starts, the first from the
  start of the polity, the last until its end; all clipped to 375–1050; Franks until 842, West / East Francia from
  843 (Verdun). Douglas–Peucker 0.02° as D5. **72 slices** in 7 groups, 18,568 → 17,008 points, 287 KB.
  Approximation: the first sampled shape is also used back to the start of the polity (e.g. Wessex 820 from 534).
- **Records** `php tests/DemoNations.php --db=demo_4 --borders` (made again on every run, mark `demo-borders`, keys
  `border:…` in `keys_demo_4.json`): 69 Places of the new Place type **Political border** (sibling of *Territory*, so
  the layer of the map document *Empires* does not show them), name `<polity> <from>–<to>`, Start / End date = the
  valid range, short description with the Cliopatria slice and *CC BY 4.0*; one Map layer per group (`ids` query,
  own colour, fill 0.12): Rome and Byzantium, Persia and the caliphates, Migration-period kingdoms, Franks, Steppe
  peoples and Bulgars, Slavs, North and West; map document **Europe 400–1000: borders 13778** (13691 before the Buyids) (3 zoom bookmarks,
  relief basemap); story map 13603 `map.background = {mapDocument: 13778, timeFilter: true}`. `--presentation`
  keeps the background when it makes the story map again.
- **Client** `storyTimeSpan` (`shared/src/widgets/storymap/storyMapModel.js`), used by `HStoryMap._setCurrent` for
  Start / End. Tests `shared/test/storyMapModel.test.js`, `shared/test/hStoryMap.test.js`; `npm test` 2073 pass;
  explorer and website deployed.
- Checked: `/map when=1` gives all features their `when`; the map document in headless Edge with the time filter
  955 (Holy Roman Empire, West Francia, Hungary, Bulgaria, Byzantium, Rus', Fatimids, Córdoba, England, Denmark,
  Norway) and 560 (Justinian's Byzantium, Sasanians, Franks, Visigoths, Lombards, Ostrogoths).
- **Buyids** (Artem, 2026-12-07): Cliopatria's Abbasid Caliphate after 946 is Egypt / Syria only (Iraq under the
  Buyids), so *Buyid Dynasty* → *Abbasid Caliphate/Buyid Dynasty* added (936–946, 947–979, 980–1050), and the
  Abbasid range ends at 969 (no Abbasid shape until 1202; Egypt Fatimid from 969). Checked at 955 in headless Edge.
- Open: browser check of the story map with the background (Magyars, Arabs).

### 2026-12-10: text queries of the port

- Crosstabs *Plague outbreaks: country × century*, *Plague outbreaks per decade*, *Migration: year × destination*
  (12825-12827) counted nothing with Own query in demo_4: their query is a legacy text (`t:122`, `t:123`), and
  DemoPort rewrote definition ids only in JSON (text was only listed for a check). Fixed in demo_4 by
  `tests/DemoFixTextQueries.php` (`t:1114`, `t:1115`); DemoPort now also rewrites the query field (2-12) as a
  text query (`t:N`, `f:N`, `lt:N` ...).

## 14. Page modules on the website: Map, Timeline, Graph (Artem, 2026-12-24)

Page *Life paths* (http://127.0.0.1/demo_4/site/12852/12859): Graph, Map, Timeline and a Filter widget with the Query
Source *Artists* (14011: place fields 2-1161, connections 2-1090, expansion rules 2-1163).

1. **Map did not show the search.** Outside Explorer the Map takes the page search by `setQuery`, and only the query came
   (`ModuleHandle`). Persons have no geometry of their own, so the *Filtered Result* layer was empty. Now `setQuery` gets
   the DataSource too (`options.dataSource`) and the layer takes its `presentation.map`: place fields, output mode,
   connections (`dataSourceLayerFields` in `MapApplication`; `setQueryForLayer` has `options.source`). The map zooms to
   the result only with *Zoom to result* (`interaction.zoomToResult`, off on this page).
2. **Timeline did not zoom to the result.** *Zoom to extent* (`behaviour.zoomToExtent`) was used only at start. Now every
   new current result (another query or source; also in Explorer) is fitted; the same result again is not.
3. **Graph showed level 0 only.** Agreed: option *Expand to the deepest level* (`config.defaults.expandWhole`, on by
   default; form: website and publication modes). On a website page (`runtimeMode` `published`) every rule is expanded
   to the deepest level that can be loaded, at start and for every new search of the page, as a graph without the
   control panel did already. A publication with its saved state keeps that state at start. Explorer is not changed.
   Note: the website bundle includes the graph code (`apps/graph/src/direct.js`): rebuild the website after graph changes.

Tests: `shared/test/moduleHandle.test.js`, `apps/map/test/core/dynamicDocument.test.js`,
`apps/timeline/test/documents.test.js`, `apps/graph/test/panelOptions.test.js`; `npm test` passes. Checked in headless
Edge: the map shows the places with their connections, the timeline the ten artists, the graph all rules at level 2
(Person 10, Place 65, Life event 120). Not committed.

## 15. Final content of the website and transfer (Artem, 2026-12-29)

The content is changed by Artem in the designer, directly in `demo_4` (website 12852). **`DemoPort.php --clear` and
`DemoWebsite.php --write` must not be run on `demo_4` any more:** they delete these edits.

| Page | Content | State |
|---|---|---|
| Great Migration (14027) | story map *Barbarian migrations* (13603), needs a better name; story map for the selected nations (below) | Artem, to do |
| Royal family (12853) | Graph, Timeline, Story map | done |
| Mammals (12858) | Graph, faceted search; Crosstabs that show the selected records on click | Crosstabs: Artem, to do |
| Empires (12856) | morphing animation; demo story with the various types of paths and animations | morphing done; demo story: Artem, to do |
| Charts (12860) | Crosstabs; Plague outbreaks and Migration merged into it, without map and timeline | done 2027-01-01 (§16) |
| Artists (*Life paths*, 12859) | table, map with network, graph (!), 2 timelines, 3 tables: shows how the widgets are linked | Artem, to do |
| Explore (12861) | selected queries | to do |
| Expedition (12855), Plague outbreaks (12854), Migration (12857) | separate pages are removed | to do |

**Selected nations:** Franks, Arabs, Anglo-Saxons, Slavs · Germans: Burgundians, Vandals, Suebi, Visigoths, Ostrogoths,
Lombards · Normans: Vikings, Varangians · Steppe: Alans, Huns, Avars, Bulgars, Magyars.

**Open for Artem**
1. Name of the first page and story map. Proposal: *Age of Migrations, 300–1000* (*Great Migration* usually means the
   migration of African Americans in the 20th century).
2. *ONE MAP* (12865) and *About the data* (12862) are not in the list. *About the data* should stay, the CC BY licences
   require the sources; its texts must follow the final content. *ONE MAP*: keep or remove?
3. Remove the three pages after Charts is ready; their Crosstabs (12825-12827) stay. The cards of the home page that
   link to them go too.

### 15.1 Transfer

Changed from §8: the package has the format of Heurist's own database archive (a ZIP of the file store with one SQL dump), so
the server restores it with *Restore database*; no separate SQL steps. The dump has the table structure with the constraints,
the data, and the functions and triggers from `admin/setup/dbcreate`.

`heurist/tests/DemoDbTransfer.php` (written and tried 2026-12-29; reads `demo_4` only):

| Command (in the `heurist` folder) | Result |
|---|---|
| `php tests/DemoDbTransfer.php --out=D:/xampp/demo_4_transfer --backup` | full backup, nothing changed |
| `php tests/DemoDbTransfer.php --out=D:/xampp/demo_4_transfer --base-url=https://<server>/heurist/` | package for the server |
| `php tests/DemoDbTransfer.php --trial=<zip> --drop` | restore as `demo_4_check`, compare the counts, delete it |

- Table names are corrected only in the statements (`CREATE`, `DROP`, `INSERT`, `REFERENCES`), never in the data; an unknown
  table stops the script. Work tables of CSV imports are left out, the edit history (`sysArchive`) is empty.
- Local addresses in the data are changed to `--base-url`: now 5, in the website header / footer (12852) and in the
  symbols of three story elements (13485, 13487, 13495).
- Left out of the files: logs, caches, backup and temporary files.
- **Trial 2026-12-29:** restored with `DbUtils::databaseRestoreFromArchive` in 143 s; records (11,954), details (58,780), links,
  dates, files, definitions, triggers and functions are equal; home and six pages give the same HTML as in `demo_4`. The
  trial can not show wrong table names (local MySQL ignores the case); the names in the dump were checked against the
  setup script.
- Backup before the last changes: `D:/xampp/demo_4_transfer/demo_4_backup_2026-12-29_1458.zip`.

**Upload steps (Artem)**
1. The server has the current code of `h7dev` with the bundles of 2026-12-28 or later.
2. Copy the ZIP into `_DBS_TO_RESTORE` in the file store root of the server.
3. *Restore database* with the name **demo_4**: the file addresses in the data contain this name.
4. Open `/demo_4/site/12852` as a guest and check the pages.

**Before the final package**
- The package holds one user account (`osmakov`, with e-mail and password hash): keep the ZIP private, change the
  password on the server if it should differ.
- 17 unsaved drafts (temporary records) are in the database; they are not shown to visitors.

## 16. Charts page (Artem, 2027-01-01)

One accordion with a section per dataset, one open at a time:

| Section | Crosstabs |
|---|---|
| Plague outbreaks | *per decade* (12826, one field), *country × century* (12825) |
| Carnivora | *family × IUCN status* (12829) |
| Migration | *year × destination* (12827), new *origin × destination × year* (14232, the first one with pages: a page for each year) |

- Migration by single years, not decades: the data has 1990, 1995 ... 2020, 2023 only (estimated migrants of that year, routes under
  1,000 left out), so a decade would add up two years.
- Made with `tests/DemoChartsPage.php` (+ `tests/demo/website/charts.mjs`); the page before the change:
  `D:/xampp/demo_4_transfer/page_12860_original_2026-12-04.json` (`--restore=<file>`).
- Later, if wanted: Habsburg life events (type × century × gender, 1,033 records); Carnivora with the century of description as pages.

## 17. "What to look at" (Artem, 2027-01-01)

- Each of the eight content pages has one or two sentences about its data, then the button *What to look at*: a popup in the centre of the
  window with the Heurist features of the page. It opens by itself at the first visit (`data-h-open="first"`, plan 27o §10; needs the
  website build of 2027-01-01 or later), and closes with ×, Esc or a click outside.
- Corrected 2027-01-02 (Artem): the buttons of the map were above the popup (both z-index 1000). Popups of websites outside a stage have now
  1310 (`apps/website/src/style.css`). Checked in Edge on five pages with a map; deployed locally 2027-01-02.
- Each feature was tried on the page first. Not in the lists, because it is switched off on the page (Artem: leave the settings): playback on
  *Empires*, event types in the map legend on *Life paths*. Also left out: colours by century on the plague map (no legend there).
- Corrected: text of *Age of Migration* (was the copy of Life paths), its card on the home page, *About the data* (Lewis and Clark removed;
  the borders of the Age of Migration added to Cliopatria). Artem, 2027-01-01: the territories of the tribes, the event paths
  and the texts are own work (texts generated with AI tools, then edited by hand): a row in the table; below the table a disclaimer common to
  all datasets, as in the Nation records.
- New choice 7500 of *Maximum allowed features* (map and timeline; Artem, 2027-01-01) for the 6,837 outbreaks of page 12854. The builds are deployed
  (2027-01-01 20:07; an older build reads 7500 as its default, 1000). Set on the page
  2027-01-01: 6,837 items on the timeline; the page before: `page_12854_before_limit_7500_2027-01-01.json`.
- Artem removes the Khazars from the story map: the texts say 17 peoples.
- Made with `tests/DemoLookAt.php` (+ `tests/demo/website/lookat.mjs`); the pages before:
  `D:/xampp/demo_4_transfer/pages_lookat_2027-01-01_193010.json` (`--restore=<file> [--page=<id>]`).

## 18. Page "Layout" (Artem, 2027-01-01)

New page 14233, in the menu and on the home page between *Charts* and *Explore*. It shows what the page designer can do, with five cats of the
Mammals data (lion, tiger, leopard, snow leopard, cheetah):

| Part | Content |
|---|---|
| Tabs | the six styles in two columns, and vertical |
| Accordions | one section at a time (first open); several at a time with own title colours |
| Layers | map with the ranges; fixed panel (blue), collapsible panel open (green) and closed (dark green), popup next to its button (orange), popup in the centre closed by a click outside (purple) |
| Action menus | the same four actions in ten forms |
| Media gallery | thumbnails with viewer, carousel, slideshow (photos: Wikimedia Commons, a row in *About the data*) |
| Record cards | template 13060 as a list and in tabs |

- The colours are own styles of this page only (contrast at least 6.9 : 1).
- Different from the agreed table: the closed panel is at the right, not at the bottom right (there it covered the sources of the map); the two
  popups are outside the stage, so the menus lower on the page open them in the visible part of the window.
- Made with `tests/DemoLayoutPage.php` (+ `tests/demo/website/layout.mjs`); `--write` again replaces the content of the same page, also changes
  made by hand in the designer. The pages before: `D:/xampp/demo_4_transfer/pages_before_layout_2027-01-01_202850.json`.
- Checked in Edge at 1400 and 400 px: tabs, accordions, panels, every menu, viewer, slideshow; not in the designer.

Two faults of the program found here, corrected 2027-01-01 (Artem):

1. **Record cards as tabs** were always horizontal with the default style on the website: `PageRenderer::publicSettings` did not give the setting
   `tabs` to the page (test in `WebsiteRenderTest`).
2. **Panels on narrow screens** were not full width (27o §3.5): `justify-self` of the anchor works on blocks in new browsers. Now
   `justify-self: stretch` in the narrow rule of `apps/website/src/style.css`. Deployed.
## 19. Query Sources of the page "Explore" (Artem, 2027-01-01)

11 parameterized Query Sources with Filter Forms, one for each dataset, only for the page *Explore* (12861), in their own public workspace
**Explore page** (14245, a tree with three folders). The page shows the same 11 in the same order; the five old test sources are only off the page.

| Folder | Query Source | Records |
|---|---|---|
| People and events | 14234 Members of the Habsburg family | 184 |
| | 14235 Painters and writers | 10 |
| | 14236 Events in the lives of people | 1,033 |
| | 14241 Migration between countries | 430 |
| History | 14237 Plague outbreaks by time and place | 6,837 |
| | 14238 Territory of empires over time | 60 |
| | 14239 Peoples of the Age of Migration | 30 |
| | 14240 Events of the Age of Migration | 246 |
| | 14244 Borders and tribal territories | 206 |
| Nature and places | 14242 Species of Carnivora | 314 |
| | 14243 Towns and places of events | 1,706 |

- Forms: sliders and from / to for dates and numbers, lists by century or year, terms and short text values as lists, rows or drop-downs with
  counts, text search, filters on linked records. Each source has Expansion Rules; map (network where there is a route) and timeline fields where
  the own ones are not enough.
- Page: limit of map and timeline 7500, marker clustering, one line more in *What to look at*.
- Different from the agreed list: three fields left out because they have one value or almost none: gender of the painters (all male), other names
  of towns (1 record), description of the empires (none).
- Made with `tests/DemoExplorerSources.php`: `--write` again updates the same records and the page, also changes made by hand. The page before:
  `D:/xampp/demo_4_transfer/page_12861_before_sources_2027-01-01_211602.json`.
- Checked as a visitor: each field alone and pairs against SQL or the stored values; all forms in Edge at 1400 and 400 px; map, timeline and graph at
  1600 px; the number of records of every rule. Not checked: the sources in the editor (needs a login).

**Fault of the program, corrected 2027-01-01 (Artem):** an empty list with *several values* of terms was sent as an empty condition, which the
server reads as "has a value", so an empty form lost records (14242: 268 of 314). `resolveQueryParameters`
(`shared/src/data/queryParameters.js`) now takes an empty array as no value (test in `queryParameters.test.js`). The forms do not need
`exact` on lists of terms any more; it was removed. Needs the deploy of the explorer and website builds.

**Fault of the program, corrected 2027-01-02 (Artem):** after a Filter Form search and a reload of the browser, Explorer opened the *filled* query of
the history in the editor, attached to the same Query Source; *Update* then wrote it over the query with parameters (14236 lost them so).

- The history keeps the query with parameters and the values of the search (`search` of an entry, `DataSourceHistory`); a start and the History list
  open the Filter Form with these values. Entries stored before have the filled query only: the saved query is read from the record, form empty.
- Save refuses a query without parameters that has a Filter Form with inputs (`lostQueryParameters`, `querySourceDetails`).
- 14236: only the query was lost; restored from `DemoExplorerSources.php`. The damaged record:
  `D:/xampp/demo_4_transfer/source_14236_before_restore_2027-01-02.json`. No other Query Source of demo_4 or osmak_mapping was damaged.
- Checked in Edge with the new build (guest, search, reload, old entry); save as a user only in tests. Deployed locally 2027-01-02.

**Fault of the program, corrected 2027-01-02 (Artem):** *Add field* of the thematic map editor did not work for a parameterized Query Source (14236):
the record types were asked from the server with the literal `$X1$` ... `$X10$`, and this query did not answer in 25 s ("Loading").

- The editor takes the record type from the query when it names one (`singleRecordType`), without a request.
- The symbology editors use a parameterized query as with an empty form (`queryWithoutParameters`, `SymbologyService.edit`), also for
  *Generate ranges* and the values of a field. Checked in Edge (field tree, a field added). Needs the deploy of explorer, map and website.
- Open (server): 14236 with a value in every field of the form takes 19.5 s (count); with the person or the place only 0.3 s.
