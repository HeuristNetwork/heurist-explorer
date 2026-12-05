# 27l1 Links between modules of a page: Show data and On selection

**DONE 2026-11-29** (Artem): all phases and reviews committed (explorer `3faca23`, heurist `8b675b53b`). Status lines below that say *not committed* are older.

**Status: agreed 2026-11-28 (open points §8 answered); phases A-D implemented 2026-11-28 (§9), both repos, not
committed, not deployed, no browser check. Review 1 (§10, one source per module, simpler *Records and selection*) and §11 (story map topic by
the selection of one module) implemented 2026-11-29, not committed, no browser check.** Phase D of 27l (§2.7, §12.1.4; `leftovers 24, 27-34.md`, row 27l §2.7).

## 1. Context

In Explorer all links are fixed: the search result is the *Current result* of every active module, and a selection in
one module selects the same records in the others. This is predictable, has a long history and is enough for many
users. **It is not changed by this plan.**

A website page needs a simple, clear way to link single modules with each other. 27l gave each page module
*Records from* (`links`, `filter:<id>`, `module:<id>`, `own`) and one shared selection. Two things are missing:

- a) **Show data**: the visitor sends a dataset of a module to other modules — a Result list, a Graph level, a Map
  layer, a Timeline band. Manual, by a *Show data* button. Map and Timeline have the button already; Result and Graph
  (current level) need it.
- b) **On selection**: the visitor selects records in one module and another module (1) selects the same records,
  (2) runs an expansion rule from them, or (3) runs a query with them.

## 2. What exists and is reused

| What | Where | Note |
|---|---|---|
| Show data of Map layer / Timeline band | `shared/src/ui/documents/SourceActions.js` `showDataAction` → `api.showLayerDataSource(id)` → `host.bridge.showDatasource(dataSource)` (`apps/map/src/core/MapApplication.js:1910`, `apps/timeline/src/core/TimelineDocumentApplication.js:455`) | Button shown only with the host capability `showDatasource` and a layer with `options.dataSource`. Payload = the whole DataSource. |
| Show data in Explorer | `apps/explorer/src/modules/IframeModuleAdapter.js:155` → `ExplorerApplication.showDatasource` → `activateDataSource` | New current result; the Map / Timeline that sent it is skipped (`origin`). |
| Show data on a page | `PageSync.bridge()` has only `registerRequestMonitor` | No capability, so the button is **hidden** on pages today. |
| Graph Show data | `GraphControlPanel.js` `showDataSourceAction`, `GraphApplication.showDataSource()` | Sends the whole source, not a level. Levels are node sets from `/graph` (ids + rule step), not stored queries. |
| Data | `HeuristDataHostAdapter.showDatasource` | Exists, never called; no button. |
| A module sends records on the page | `apps/website/src/siteCrosstabs.js:100` | Crosstabs sends a clicked count as origin `module:<id>`. |
| PageSync | `apps/website/src/PageSync.js` | Origins, latest search per origin, a module mounted later gets it, loop guard by path. |
| Rule on ids → one query | `expansionLevelQuery(q, rules, level, {parentIds, cumulative})`, `shared/src/data/expansionRules.js:164` | Used by Data (`ExpansionLevelView.levelQuery`) and the story map. Pages, counts and sorts like any result. |
| Query with the selection | parameter `$SELECTED$`, `shared/src/data/presentationSource.js` `ownQuery`, `queryParameters.js` | Used by Crosstabs and the story map. |
| Rule dialog | `HRuleBuilder`, `apps/explorer/src/widgets/query-source/helpers/HRuleBuilder.js` | Must move to `shared/` (git mv) for the designer: an app does not import another app. |

So nothing new is needed on the server: every link ends in an ordinary DataSource given to a module as now.

## 3. Decisions

1. **Explorer is not changed.** Every new behaviour needs a host capability that only the page bridge gives.
   Explorer's bridge, `IframeModuleAdapter` and its SyncEngine stay as they are. In Explorer no new button appears.
2. **A link is defined in the target** (the module that receives) — *agreed* 2026-11-28. As *Records from* of 27l:
   the target says where its records come from; the source module stores nothing. A deleted module removes its links
   (the checks report an unknown id, as now for `module:<id>`). Another page is the only exception (§3.10).
3. **Show data uses the existing origin `module:<id>`.** No new token. *Records from: Module «Map»* means "what Map
   shows, and what its visitor sends with Show data" — as Crosstabs does with a clicked count. Rejected: a separate
   `show:<id>` token (a second list with almost the same meaning, which authors would mix up).
4. **Show data buttons** (sources):
   - Map layer, Timeline band: existing.
   - Data (new): the current result of the list; with the level pane open, the level query (open point §8.3).
   - Graph (new, pages only): the current level. Level 0 = the source; level *n* =
     `{any: [Q, expansionLevelQuery(Q, enabledRules, n, {cumulative: true})]}` — the same query rule as Data (plan 09
     D2, D9), so the target gets the full set, not the capped node list (open point §8.2).
   - The page bridge gives `showDatasource` and the capability **only to a module that another module takes from**
     (`module:<id>` in some `from`): no button that does nothing.
   - Recipients: Data, Map, Timeline, Graph, Crosstabs (they take `module:<id>` already). Record View: no.
5. **On selection: three types** — *agreed* 2026-11-28. All defined in the target:
   - **Select the same records**: the existing shared selection (`selection: true`). It stays **one group without
     direction**. A parent-child pair simply turns the sharing off in the child.
   - **Expansion rule**: `{rules: [...], level: n}` → `expansionLevelQuery(null, rules, n, {parentIds: selection})`.
   - **Query**: `{query: [... $SELECTED$ ...]}` → `ownQuery` with `$SELECTED$` = the selected ids.

   Rule and query both give an ordinary DataSource. PageSync gives it to the target as origin `select:<source id>`;
   the target sends what it shows on as `module:<target id>`, so chains A → B → C work and the path stops loops.
6. **Storage** (instance keys, beside `records` / `selection` / `dataSource` of 27l):

   ```json
   "records": {
     "from": ["links", "module:<map>", "select:<data1>"],
     "select": {
       "<data1>": { "query": [{"t": "10"}, {"lf:15": {"ids": "$SELECTED$"}}] }
     }
   }
   ```

   or `"<data1>": {"rules": [...], "level": 2}`. One entry per source module (one action per source). Checks: JS
   `CMS_RECORDS_TOKEN` / `cmsRecordsValid` / `cmsInstanceRecords` and PHP `CmsValidator::RECORDS_TOKEN` /
   `recordsValid` accept `select:<id>` only with a matching `select` entry (a query or rules with level 1-4), and the
   id must be a module of the page that has a selection; fixture `hosts.json`; kept on republish
   (`WebsiteEditService`), written by `PageRenderer::instances`.
7. **Runtime** (PageSync only):
   - PageSync listens to `selectionchange` of every member, also of members that do not share the selection.
   - A change in A: every member with `select:A` in its `from` gets the query of its entry. A short delay (300 ms)
     runs only the last selection; the module aborts an older load itself (`ModuleHandle.setDataSource`).
   - **Empty selection**: proposal — nothing happens, the target keeps its last records (open point §8.1).
   - A module mounted later gets the newest kept `select:` search like any origin (`latest`).
8. **Designer** (the *Records and selection* section, `createRecordsSection` in `widgetForms.js`):
   - *Records from* gets entries *Selection in «module»* (built by `CmsDesigner._pageRecordSources`, every module of
     the page with a selection, except itself).
   - A checked entry shows a radio *Query* | *Expansion rule*:
     - *Query*: the existing query field with the Filter Builder; a hint names `$SELECTED$`.
     - *Expansion rule*: a button that opens `HRuleBuilder` (moved to shared) and a *Level* select (1-4).
   - *Share selection with other modules* stays as it is (type 1).
   - No new input controls.
9. **One overview dialog *Module links*** — *agreed* 2026-11-28. A button in the designer toolbar opens a popup with a
   table of all modules of the page (with the header and footer): columns *Records from*, *On selection*, *Shares
   selection*, as short text. A pen in each row opens the same Records section (`createRecordsSection`) in a popup.
   Both write the same instance keys: no second form, no second storage. The per-module forms stay.
10. **Show data to another page: later** — *agreed* 2026-11-28. A target on another page cannot name a source it does
    not see, so this one case is defined in the source: *Show data on page* «page», like the Saved filter action. The
    query of the dataset goes in the URL (a new parameter, e.g. `?q=`, to be agreed), and the receiving page takes it
    as origin `links` (the default of every module). Not in the phases of this plan.

## 4. Rejected approaches

- **Links defined in the source** (a list of targets in each module): a second list besides *Records from*, and
  checks on both sides when a module is deleted.
- **A separate link table of the page** stored apart from the instances: two places for the same thing. The overview
  dialog (§3.9) reads and writes the instance keys instead.
- **Selection with directions or per pair**: the one shared group plus *Query / Expansion rule* covers parent-child.
- **Merged result sets** of several sources: 27l already decided that the latest search wins.
- **Explorer in these links** (Explorer selection on a page, Explorer taking records from page modules): stays a later
  item of 27l.

## 5. Phases

| Phase | Content |
|---|---|
| A | Show data on pages: page bridge `showDatasource` + capability for modules that others take from; Data and Graph buttons behind the capability; tests (PageSync, module handle) |
| B | On selection: storage and checks (JS, PHP, fixture), PageSync origin `select:<id>`, query and rule run, delay; tests |
| C | Designer: *Selection in «module»* entries, Query / Expansion rule fields, `HRuleBuilder` → shared |
| D | *Module links* overview dialog |
| later | Show data to another page (§3.10) |

## 6. Files (expected)

- `apps/website/src/PageSync.js`, `apps/website/src/siteRuntime.js` (the bridge per module)
- `shared/src/site/cmsRecords.js`, `shared/src/site/cmsDocument.js`
- `apps/website/src/designer/widgetForms.js`, `apps/website/src/designer/CmsDesigner.js`
- `apps/data/src/...` control panel (Show data button), `apps/graph/src/core/GraphApplication.js`,
  `apps/graph/src/ui/GraphControlPanel.js`
- `apps/explorer/src/widgets/query-source/helpers/HRuleBuilder.js` → `shared/` (git mv, importers updated)
- heurist `srv/Website/CmsValidator.php`, `WebsiteEditService`, `PageRenderer`; fixture
  `shared/test/fixtures/cms-v4/hosts.json`
- localization eng / fre (website, data, graph)

## 7. Verification

- `npm test`: PageSync — Show data delivered to the modules that take `module:<id>`, no capability without takers,
  `select:<id>` with a query and with a rule, empty selection, delay, loop guard; architecture test after moving
  `HRuleBuilder`.
- `npm run build:all`; heurist `php tests/CmsFormatTest.php`, `php tests/WebsiteEditTest.php`.
- Browser (`osmak_mapping`, test page 209739): Map layer *Show data* → Data shows the layer; Graph level 2 *Show
  data* → Map; selection in a parent Data → the child Data runs its query, and with an expansion rule; Explorer: no
  new buttons, behaviour unchanged.

## 8. Open points (answered by Artem 2026-11-28)

1. **Empty selection** in the source: **the target keeps its last records.**
2. **Graph level**: **all data 0..*n*** (cumulative, what the Graph shows). *Show level N only* later if needed.
3. **Data Show data**: **the main list** (not the level pane).

Artem 2026-11-28: implement phases A-D in one batch.

## 9. Implementation (2026-11-28, phases A-D, both repos, not committed, no browser check)

**Phase A — Show data.**
- `PageSync.bridge(instanceId, instances)`: a module that another module takes from (`pageDatasetTakers`) gets
  `showDatasource` and `pageDataset: true`; `PageSync.showData(id, source)` sends the DataSource as `module:<id>` with
  the sender in the path (not given back to it). `siteRuntime.mountInstance` passes the id and the page instances.
- Map, Timeline: unchanged (their button appears because the bridge now has `showDatasource`).
- Data: capability `pageDataset` (`HeuristDataHostAdapter.getCapabilities`), `DataApplication.showDataSource()` +
  public API `showDataSource()` (the main list, §8.3), button *Show data* (`fa-table`) in the `DataControlPanel`
  header, shown only with the capability.
- Graph: capability `pageDataset` (`HeuristGraphHostAdapter`); `GraphApplication.showDataSource()` sends
  `levelDataSource()` with it — levels 0..n as `{any: [{all: Q}, expansionLevelQuery(Q, enabled rules, n, {cumulative:
  true})]}`, level 0 = the DataSource (§8.2). Explorer (no `pageDataset`): the DataSource as before.

**Phase B — On selection.**
- Format: `CMS_RECORDS_TOKEN` / PHP `RECORDS_TOKEN` accept `select:<id>`; `cmsSelectAction` / PHP
  `CmsValidator::selectActionValid` (`{query}` not empty, or `{rules: [...], level: 1-4}`, level an integer);
  `cmsRecordsValid` / `recordsValid` need an action for every `select:<id>`. Fixture `hosts.json` (i13 valid, i14
  without action). PHP 8.0: no `array_is_list`.
- `cmsInstanceRecords` returns `select` (only tokens with a valid action are kept; Explorer, Record View and crosstabs
  none); `cmsSelectQuery(action, ids)` = `ownQuery` with `$SELECTED$` or `expansionLevelQuery(null, rules, level,
  {parentIds})` (level *n* only, as the level pane of Data).
- `CmsRecordDocument.setInstance` keeps `records.select`; `PageRenderer` / `WebsiteEditService` already copy `records`
  whole.
- PageSync: every record module's `selectionchange` is listened to (also without shared selection). A change in A runs
  the targets of A — and, when A shares the selection, the targets of every module of that group. Delay
  `SELECT_DELAY` = 300 ms per target (the last selection runs); empty selection: nothing (§8.1); the last selection is
  kept per source, so a target mounted later runs it. The result is given to the target (title *Linked records*) and
  sent on as `module:<target>`.

**Phase C — Designer.**
- `_pageRecordSources` lists **every** other record module as `module:<id>` (before: only modules with an own query —
  needed now for Show data) and returns `selections` (`select:<id>`, *Selection in: «name»*) for the module forms only
  (not the crosstabs form).
- *Records and selection* (`recordsForm` / `recordsValues` / `recordsResult` / `recordsIssues` /
  `createRecordsSection`): the selection sources in *Records from*; per source the fields `sel<i>Kind` (Query |
  Expansion rule), `sel<i>Query` (Filter Builder with parameters, help with `$SELECTED$`), `sel<i>Rules` (Edit opens the
  Expansion rules dialog, the rule names as description), `sel<i>Level` (1-4), by `showWhen`. Checks: a query must
  have `$SELECTED$`; rules must exist.
- **Deviation from §3.8:** `HRuleBuilder` is **not moved** to shared (it depends on Explorer's Filter Builder and query
  vocabulary). The designer uses a service, as for `editQuery`: Explorer's website bridge `editRules(rules,
  {recordTypes})` → `ExplorerApplication._editRulesWithBuilder` (opens `HRuleBuilder`, describes unnamed rules, applies
  nothing). Without that bridge method (legacy wrapper) there is no Edit button.

**Phase D — Module links.** Button *Module links* (`fa-link`) in the top bar of the page tree (after Layout). Dialog
(`apps/website/src/designer/moduleLinks.js`: `moduleLinkRows`, `moduleLinksTable`): every record module of the open
part with *Records from*, *On selection*, *Shares selection*; the pen opens `createRecordsSection` in a popup, OK
applies it with `setInstance` (one undo step) and redraws the table. **Deviation:** Explorer rows have the pen too, but
it only says that Explorer's Records and selection are in its configuration (its filters belong to the section).

**Tests:** `apps/website/test/pageSync.test.js` (Show data bridge and delivery, On selection with query and rules,
empty selection, late target, shared group, delay), `shared/test/cmsSelect.test.js` (new), `apps/website/test/moduleLinks.test.js`
(new: form fields, values / result / issues, setInstance, dialog rows and table), `cmsDesigner.test.js` (top bar);
localization graph / data / website eng + fre. `npm test` 1,983 pass; `build:all` passes; heurist `CmsFormatTest` 21,
`WebsiteEditTest` 123, `SavedFilterLinkTest` 40, `StoredTextTest` 119 pass.

**Not done / next:** deploy and browser check (§7); the user manual of the designer (*Module links*, *Selection in*).

## 10. Review 1 (Artem 2026-11-29): one source in *Records and selection*

Artem: too many options and configurations, confusing even for advanced users. Agreed 2026-11-29 and implemented the
same day (not committed, no browser check):

1. **One source per module.** *Records from* is a select with four choices: *Own query only*, *Page search* (the
   default), *Data of a module*, *Selection in a module*. Several sources are **not supported** (nothing used yet): the
   format stays a list (`records.from`, checks unchanged), the form reads the first external source (selection, then
   module, then page search) and writes one; other stored tokens are dropped on save. No *Several sources* option.
2. **Saved filter links and Filter widgets are one choice, *Page search*** (a page usually has both; the stored
   default is `links` + every Filter widget). A *Filter widget* select (*All* | name) appears only when the page has
   two or more Filter widgets.
3. **No checkbox for the own query.** The field *Own query* is always shown: required for *Own query only*, otherwise
   optional = the records shown at start until the source sends records (the 27l rule "the latest search wins").
4. ***Selection in a module* uses an expansion rule only** (each rule step has a full query, so it can filter too).
   The form does not build a `$SELECTED$` query any more; runtime and checks still accept `{query}`. The choice is
   offered only with the bridge method `editRules` (Explorer), or when one is stored. *Level* is shown only for a rule
   with more than one step; a new rule sets its deepest level.
5. **Module select** for *Data of a module* (every other record module, story map, crosstabs) and for *Selection in a
   module* (the record modules), one module each.
6. **Help on every field**; the help of *Records from* and of *Own query* follows the chosen source (texts in
   `RECORDS_FROM_HELP`, `OWN_QUERY_HELP`, `widgetForms.js`).
7. **Fix in PageSync:** a target that follows *Selection in A* and shares the selection with A ran its own rule again
   when the visitor selected in the target itself. `_selectionChanged` now skips the module where the selection was made.
8. *Module links* table: *Page search*, *Data of «module»*, *Selection in «module»: Expansion rule (level n)*.

Not changed: Crosstabs keeps its own *Records from* checkbox list (`crosstabsFormFields`, shared with Explorer's
publication) — to be aligned later if wanted. Explorer: unchanged.

Files: `apps/website/src/designer/widgetForms.js` (`recordsForm`, `recordsValues`, `recordsResult`, `recordsIssues`,
`createRecordsSection`), `CmsDesigner.js` (`_pageRecordSources` selection labels), `moduleLinks.js`, `PageSync.js`,
localization website eng / fre (obsolete `$SELECTED$` texts removed); tests `moduleLinks.test.js`,
`moduleOwnSource.test.js`, `pageSync.test.js` (own selection). `npm test` 1,984 pass; `build:website` passes.

## 11. Story map: the topic by the selection of one module (Artem 2026-11-29)

The Story map element was a member of the shared selection of the page, so a selection in any module chose its topic.
Agreed and implemented 2026-11-29 (not committed, no browser check):

- Setting `topicFrom` of the story map element (`storyMapConfiguration`): the instance id of a record module of the
  page, or `any` (the shared selection, the behaviour before). Not set = **no page selection** (also for existing
  pages); the topic comes from *Selected topic*, the visitor's topic list or the only record of the range. Not written
  by a publication from Explorer.
- Element form: checkbox *Select the topic by selection in module*. The *Module* select (*Any module* + the record
  modules of the page with a selection) is shown only when the page has more than one; with one module the checkbox
  stores that module. No checkbox without modules.
- Runtime (`PageSync`): with a module, only a selection **made in that module** counts (a selection it gets through the
  shared group does not); a story map mounted later gets the last one. With `any` the story map is in the SyncEngine as
  before.

Files: `shared/src/widgets/storymap/storyMapConfiguration.js`, `apps/website/src/designer/widgetForms.js`
(`openStoryMapForm`), `CmsDesigner.js` (modules), `PageSync.js` (`instanceLinks`, `StoryMapMember`, `_ownSelections`),
localization website eng / fre; tests `pageSync.test.js`, `storyMapConfiguration.test.js`. `npm test` 1,986 pass.

## 12. Selection in a module without an expansion rule (Artem 2026-12-05, plan 41 review item 2)

The *Expansion rule* of *Selection in a module* is **optional**. Without a rule the module shows the selected records
themselves: stored as the query action `{query: [{ids: "$SELECTED$"}]}` (`CMS_SELECTED_RECORDS_QUERY` in
`shared/src/site/cmsDocument.js`; the runtime ran query actions already). A query action stored by script (the Mammals
map: `[{t: <Taxon>}, {ids: "$SELECTED$"}]`) is kept on Apply while no rule is given; a rule replaces it. *Selection in a
module* is offered also without the rules dialog. Help of *Records from*: "When the visitor selects records in the
chosen module, this module shows them, or with an expansion rule the records found from them. An empty selection keeps
the last records."; of the rule: "Optional: … Without a rule this module shows the selected records." Module links
dialog: "Selected records" for this action. Files: `widgetForms.js` (`recordsForm`, `recordsValues` `selQuery`,
`recordsResult`, `recordsIssues`, `createRecordsSection`), `moduleLinks.js`, `cmsDocument.js`, localization website
eng / fre; tests `moduleLinks.test.js`. Website deployed, not committed, no browser check.
