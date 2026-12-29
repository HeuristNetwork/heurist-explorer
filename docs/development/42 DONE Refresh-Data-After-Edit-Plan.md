# 42 Refresh data after editing

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

*Status: agreed with Artem 2026-12-19; phases A-D implemented 2026-12-19. Tests pass. Built (explorer, data, map, timeline,
graph, recordview, website), not deployed, not committed. Checked in a browser without a login, with simulated changes; not
yet with real edits (Verification 1-3, 8-11), see "Implementation" at the end.*

## Context

After a record is edited or added, the modules keep the old data. After a re-run of the same Query Source only Data loads again. Goal: refresh only what is affected, and keep page, selection, zoom and node positions.

**Why it happens now**

- `ExplorerApplication._recordSaved` only reloads the Query Source list. No module learns about a save.
- Same request = nothing to do, in three modules:
  - Map: `reconcileDynamicDataSourceLayers` compares `workspaceFingerprint`.
  - Timeline: `rebuildDynamicBands` keeps the old band.
  - Graph: `setDataSource` stops at `sameExceptRules`.
- **Bug**, Timeline *Reload map document*: for the Workspace document, `activateMapDocument('dynamic', {force})` keeps bands in state `loaded`, so nothing is requested.
- After a delete in the Actions tool the old `meta.count` stays, because `_withResultCount` returns early.

## Decisions (Artem, 2026-12-19)

1. Edited records are shown again automatically. A popup is shown only when the *list* of records changes (added, or no longer matching).
2. Map / Timeline: load again only the layers / bands that contain the record. No replacement of single features.
3. Refresh buttons in every module. No common button in Explorer.

Proposed by me, please check:

- The refresh runs **once, when the last open editor closes**, not at each save. The editor covers the modules, so nothing is visible before.
- A re-run of the same source by the user refreshes all modules. *Show data* in Map or Timeline does not reload the others.
- A pinned Graph shows edited records but ignores a re-run, as now.

## Design

### 1. One list of changes (answer to a: several records in one editor session)

New `shared/src/sync/RecordChanges.js`:

- `note(kind, ids)`, kind = `changed | added | deleted`. One entry per record: added then changed = added; added then deleted = nothing.
- `begin()` / `end()` count open editors. At 0 it sends one event `recordschange` `{changed, added, deleted}`. A change made with no editor open is sent after a short delay (about 300 ms), so several writes give one event.

Where the changes come from:

- `shared/src/data/RecordEditClient.js`: after a successful `insert`, `update`, `patch`, `remove`, `duplicate` of domain `records` it calls the optional `apiClient.onRecordsWritten({kind, ids})`. Explorer sets it on its one `apiClient`. This covers Save, New, Dupe, stepping through a page, nested editors, relationships and the Story places editor. Files and `sys` records have other domains and are not reported.
- A relationship record also reports its two ends as `changed` (the Graph edge changes).
- `RecordEditorHost.open()` and `mount()` call `begin()` / `end()` (in `finally`). For the legacy host editor `editRecord` / `addRecord` use the `{saved, recordId}` result.
- Batch job of the Actions tool: ids can be many, so it does a full refresh of the result (4) instead of record refresh.

### 2. Edited records: automatic

`SyncEngine.refreshRecords(ids)` → module adapter → `ModuleHandle.refreshRecords` → public API `refreshRecords(ids)`. Like `setSelection`, but not limited by `syncMode`: it is fresh data, not a new result. Each module checks whether it shows any of the ids, otherwise makes no request, and returns the ids it shows.

| Module | What it does |
|---|---|
| Data | Request `ids:…` with the same fields, replace these rows on the page. Page, order, scroll, selection stay. `HRecordList.updateRecords` redraws the items, `DataTablesAdapter.updateRecords` uses `row().data()`. Open expansion levels: `expansion.reload()` when they show the record |
| Map | Loaded layers with a feature of the record: `refreshLayer(id)` |
| Timeline | Loaded bands with an item of the record (`recID`): `reloadLayer(id)` |
| Graph | Node of the record is shown: `refresh()` (below) |
| Record view | Shows the record: `setRecord(id)` again |

- Map `refreshLayer(id)`, new: works for `current-results`, Workspace and MapLayer layers (today `reloadLayer` refuses layers without a record). New data is loaded first, then the old layer is replaced, so it does not blink. Keeps visibility, opacity, theme, selection; no zoom. Base it on the second half of `refreshDynamicLayer`; the error *Retry* of a row uses it too.
- Graph `refresh()`, new: runs the query again and draws with the existing `engine.syncGraph`, which keeps positions and zoom. Keeps hidden types and links, enabled rules and depth.

### 3. Added or no longer matching records: popup

After step 2 Explorer checks the active DataSource:

- `GET /records?q=<current>&filter={"ids":"…"}&fields=rec_ID` tells which changed and added records match now (checked on the local API: works).
- *Added* = new records that match. *No longer in the result* = edited records that a module shows but that do not match, and deleted ones.
- The new total is compared with `meta.count`, to find edited records that match only now.

If there is something: a small box in a corner of Explorer, not modal: **"2 records added, 1 no longer in the result" [Refresh] [×]**. New changes update the same box; another DataSource closes it. New records that do not match: no box.

### 4. Refresh of the result (popup, re-run, Actions tool)

`SyncEngine.refreshResult()` → public API `refreshResult()`. `meta.count` is counted again first.

- **Data**: the current page again (`activeLoad.totals` cleared, as paging skips the count). Last page now empty: go to the previous one. Page, sort, filter, selection stay.
- **Map / Timeline**: only the layer / band of the active DataSource; no zoom, no change of document.
- **Graph**: `refresh()`.
- Deleted records leave the selection.

Re-run: `activateDataSource` compares reference, query and filter with `sync.dataSource`. The same, and no `origin` module: `refreshResult()` instead of `sync.setDataSource`. Changed rules or fields go the usual way. `onRecordsChanged` of the Actions tool calls it too.

### 4a. Hidden modules, layers and documents (questions of Artem, 2026-12-19)

**Module in a hidden or collapsed pane: deferred, yes.** The adapter (`IframeModuleAdapter`) keeps the waiting work: a set of record ids and a flag "refresh the result". Nothing is requested while the module is hidden; when it is shown, it is done once, also after many edits.

- "Shown" is found as in `ExplorerToolModule`: a `ResizeObserver` on the slot. It covers tabs, collapsed and maximized panes and compact mode. Move this check to a shared helper and use it in both.
- Full refresh waiting: it replaces the waiting ids for the current result; ids stay for other layers.
- A new DataSource removes the waiting "refresh the result".
- Not created yet (deferred at start): nothing to do, it loads fresh data.
- For the popup a hidden module only reports which ids it shows; it requests nothing.

**Switched-off layer / band in the active document: deferred.** It is marked as not loaded (`registerDeferredLayer` in Map, `loadState = 'deferred'` in Timeline) and loads when switched on.

**Inactive map document: no manual refresh needed.**

- Map: every switch to another document already loads its layers again from the server (`activateMapDocument`, `activateDynamicMapDocument`). Nothing to do.
- Timeline: keeps the bands of each opened document in `documentBands`, so they would be old. `refreshRecords` checks the bands of **all** opened documents: the active one reloads now, bands of the others are set to `deferred` and load when the document is opened (`loadVisibleBands` already does this).

### 5. Refresh buttons

Icon `fa-arrows-rotate`, title *Refresh*, localization eng + fre in each app:

- Data: toolbar of the list and of the Table. `HeuristDataPublicApi.refresh()` today returns to page 1; change it to keep the page.
- Graph: control panel header.
- Map: `LayerPanelItem`, for loaded layers with Heurist data (not tiles and images).
- Timeline: `TimelineLayerPanel`, every loaded band, also an empty one.
- **Visible: in Explorer only** (host context `heurist-explorer`, not `published`); not on website pages and not in standalone modules.
- **Does not depend on the right to edit** (my proposal): Refresh only reads, and a user without edit rights needs it too, to see changes of other users. If you prefer only with editing, it is one more condition: `host.supportsEditing()`.
- Fix the Timeline bug: with `force` the bands of the Workspace document are set to `deferred`.

## Limits (accepted, use Refresh)

- A change in a *linked* record that changes other rows (a place used by a person on the map, a name in another record's title) is not detected.
- Changes by other users are not detected.
- The symbology editor of Map runs in its own iframe and already updates itself.
- Website pages (PageSync, pen on a page) are not part of this plan.

## Files

- New: `shared/src/sync/RecordChanges.js`, `apps/explorer/src/ui/ExplorerRefreshNotice.js` + `.css`
- Shared: `RecordEditClient.js`, `relationStores.js`, `HRecordEditor.js` (relationship ends), `SyncEngine.js`, `ModuleHandle.js`, `HRecordList.js`
- Explorer: `ExplorerApplication.js`, `RecordEditorHost.js`, `ExplorerModule.js`, `IframeModuleAdapter.js` (`DirectModuleAdapter` inherits)
- Modules: the application class and `Heurist*PublicApi.js` of data, map, timeline, graph, recordview; `DataTablesAdapter.js`, `LayerPanelItem.js`, `TimelineLayerPanel.js`, `GraphControlPanel.js`
- Docs: `docs/integration.md` (new API methods), user manuals

No new server endpoints.

## Order

- **A.** Refresh in the modules, buttons, Timeline bug (section 5, module parts of 2 and 4). Useful alone.
- **B.** Re-run of the same source and the Actions tool (4).
- **C.** List of changes, automatic refresh of edited records, hidden modules and documents (1, 2, 4a).
- **D.** Popup (3), manuals, localization.

## Verification

Unit tests (`npm test`):

- `RecordChanges`: merge of kinds, nested editors, one event.
- `SyncEngine` / `ModuleHandle`: refresh calls; modules without the method are skipped.
- `RecordEditClient`: reports only domain `records`, not after an error.
- Data: page kept, total counted again, row replaced in both engines.
- Map: unchanged query reloads, other layers untouched. Timeline: forced reload requests again. Graph: positions, rules and depth kept.

In a browser, Explorer with `osmak_mapping`, all modules open:

1. Page 3 of Data, edit a title: the row, graph node, map and timeline change; page, selection and map view stay.
2. In one editor: edit, step to the next record, Dupe, New, close: one refresh, one popup with correct numbers.
3. Change a record so that it leaves the query: popup; after Refresh it is gone everywhere.
4. Add a record of another type: no popup.
5. Re-run the same source after a change in another tab: all modules show it.
6. Each Refresh button: only its own layer / band / module sends a request (network panel).
7. Map and Timeline in hidden tabs, edit two records: no request; open the tab: one refresh, new data.
8. Timeline: open map document A, switch to B, edit a record of A, return to A: new data. The same in Map.
9. Switch a layer / band off, edit its record, switch it on: new data.
10. User without edit rights: Refresh buttons are there; published page: they are not.
11. Add a relationship: the new edge appears in Graph, the other nodes stay in place.

## Implementation (2026-12-19)

Review (Artem, 2026-12-19): the Refresh button of Data is in the panel actions before Help, as in Graph (B6), not in the
toolbars of the list and the Table. Apart from this plan: no *Create new map document* in the map editor mode (B7).
One added record was reported as "7 records added" (B8): the count to compare with came from the record types list (loaded
once at start) or the query history (stored), so it could be old. Explorer now always counts when a result is opened.

Where it differs from the plan:

- `SyncEngine.shownRecords` was not made. *No longer in the result* uses the shown page of Data only
  (`shownRecords(ids, {levels: false})`), since Map and Graph also show records that are not in the result. The rest comes
  from the new total compared with `meta.count` (`resultDifference` in `RecordChanges.js`).
- The numbers in the popup therefore also contain changes other users made meanwhile. One record in and another out on a
  page that is not shown: no popup.
- The event is sent about 300 ms after the last editor closes (the Quick editor may open the full one).
- More than 200 changed records, or a source with a filter in the old text format: no look-up by id, only the total.
- Deleted records: other layers and bands at once, the current result with Refresh in the popup.
- A pane with the class `is-collapsed` counts as hidden, also for the tools (Report, Crosstabs ...): before, a tool in a
  collapsed pane did its work. Shared helper: `apps/explorer/src/core/slotVisibility.js`.
- A re-run while Data shows the collection returns to the result. A re-run no longer zooms the map (option *Zoom to
  result*), since the view is kept.
- Refresh after a failed or stopped load runs the query again (Data, Graph).
- Same source with other rules or fields: loaded as before; Map and Timeline then do not get the fresh data.

Checked in headless Edge with `osmak_mapping`, without a login, changes simulated: page of Data, one request per affected module,
Graph in a hidden tab and Timeline in a collapsed pane (one request for two edits), popup and its Refresh, buttons of
all modules, *Reload map document* of Timeline.
