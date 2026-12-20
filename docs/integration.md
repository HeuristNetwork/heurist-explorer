# Heurist client integration and distribution

## Integration principle

Repository consolidation does not create direct runtime coupling. Hosts interact
with each application through its public API, and applications communicate with
their host through `HostAdapter`/host-bridge methods and public events.

Legacy jQuery wrappers remain in the legacy `heurist-client` repository. They load
the distributions produced here and translate legacy events into the public bridge
contract. They must not access application or engine internals.

## Public surfaces

| Application | Public API | Browser global |
| --- | --- | --- |
| Explorer | `HeuristExplorerPublicApi` | `heuristExplorer` |
| Data | `HeuristDataPublicApi` | `heuristData` |
| Graph | `HeuristGraphPublicApi` | `heuristGraph` |
| Map | `HeuristMapPublicApi` | `heuristMap` |
| Timeline | `HeuristTimelinePublicApi` | `heuristTimeline` |
| Record View | `HeuristRecordViewPublicApi` | `heuristRecordview` |
| Reports | `HeuristReportsPublicApi` | `heuristReports` |

Explorer's iframe and direct adapters talk only to these public surfaces.
DataSource, selection and collection synchronization must not bypass them.

The story map (plan 27q1, `shared/src/widgets/storymap/storyMapBinding.js`) drives a Map module through its public
API: `addLayer` (inline GeoJSON and query layers in the active map document), `removeLayer`, `getActiveMapDocument`,
`flyTo(bounds, {duration, maxZoom})` (added for it: an animated `fitBounds`, `duration` 0 jumps; `skipSame`: resolves false without moving when
the map already shows nearly this view) and
`animateLayer(layerId, step, {signal})` (plan 27q4: fade, style, draw the line, follow the path, morph). Explorer gives
it its Map module (`IframeModuleAdapter.getPublicApi()`); a website page the map instance chosen in the element.

The story places editor of Explorer (plan 27q5) uses a Map of its own in drawing mode: `beginDrawing` with
`hostActions: true` (the drawing panel hides its Save / Cancel) and `editOnLoad: true` (a loaded geometry is in vertex
edit at once), `setDrawing` / `getDrawing` per place, `addLayer` / `removeLayer` for the context layers,
`getViewState().bounds` for the neighbour places, and `setPopupActions([{id, label, icon, title}])`: buttons under the
record of the feature popup; a click dispatches `heurist-map-popup-action` `{action, recordId, title, layerId}`
(features of inline layers with `rec_ID` get the basic popup with the buttons).

## Run modes

The same application source supports standalone, legacy-hosted, Explorer-hosted,
website and published contexts. Differences belong in bootstrap values and host
adapters, not parallel application implementations.

Explorer hosts Data directly by default. Set `runtime.moduleModes.data` to
`"iframe"` to use the previous mode. A layout definition may override this with
its own `mode`. `runtime.moduleAssetUrls.data` may override the Data bundle base
used for localization and the Data manual; its default is
`hclient/bundles/heurist-data` below the configured Heurist base URL.
`runtime.moduleAssetUrls.reports` does the same for the reports manager
(default `hclient/bundles/heurist-reports`), which Explorer mounts directly in
its Report tool.

## Website pages (format v4, plan 27a)

A v4 website page is written by the server (`/{db}/site/{id}[/{page id}]`, heurist
`srv/Website/PageRenderer.php`) and loads `hclient/bundles/heurist-website/heurist-website.js`.
The runtime (`apps/website/src/siteRuntime.js`) reads the JSON block `#h-site-config`
(`runtime`, `site` with the menu tree and languages, `instances`) and mounts every host
(`data-h-instance`):

| Instance | Mounted by |
| --- | --- |
| `kind: widget`, `type: menu` | `shared/src/widgets/site/HMenu.js` |
| `kind: module` (`explorer`, `data`, `map`, `timeline`, `graph`, `recordview`) | the module's `src/direct.js`: `mount…({container, bootstrap, assetBaseUrl})` with `bootstrap = {runtime, settings, state}`, `runtime.runtimeMode = 'published'` |
| `"mount": "iframe"` | an iframe on `/{db}/site/{id}[/{page id}]/frame/{instance}`: the module's own page with `window.heuristModuleBootstrap` |

Instances on one page are independent until PageController (plan 27 phase 5). `data-h-control="tabs"`
and `"accordion"` containers become tabs and one-open accordions (`shared/src/widgets/layout/`).

## Publish and the Website manager (plan 27b)

*Publish* writes a standalone v4 page, not a JSON file (the former `PublicationController` /
`?pub_id=` publications are removed). A module is published from Explorer only, by Explorer's
publication form (plan 29, see *Module configuration forms*): the module has no `publish()`.
Explorer calls `POST /api/{db}/page/{0|id}/import` (plan 27d; `publishModuleTo` in `shared/src/site/modulePublisher.js`,
`shared/src/api/WebsiteClient.js`), which resolves with `{id, url, title, embed}`;
`PublishedDialog` shows the URL, the embed code and a *Website manager* button.
Explorer's *Publish this view* (options menu, Explorer itself) still asks with
`shared/src/ui/PublishPageDialog.js` (`publishModulePage`).

The Website manager is `apps/website/src/direct.js` → `mountWebsiteManager({container,
bootstrap, bridge, assetBaseUrl, onClose})`. Explorer mounts it over the whole screen (options menu
*Websites and published pages*); the bridge gives `editRecord`, `viewRecord`, `canEditRecords`,
`getDbDefs`. *Publish this view* (`ExplorerApplication.publishView()`, `captureView()`) writes Explorer as an `explorer` instance with `settings = {layout, ui, modules}` and
`state = {dataSource, selection}`). A published Explorer reads its configuration from
`settings.ui` and never writes it to the visitor's browser. Endpoints: the entities `/api/{db}/website/...` and `/page/...`
on the generic record controller (plan 27d; heurist `srv/Website/WebsiteEntityHandler.php`); builds (`POST /website/{id}/execute`) are background jobs of type
`website-build` (a ZIP downloaded with `GET /jobs/{id}/result`).
The CMS designer (plan 27c) opens from the manager (*Open editor*, `openDesigner(id, {page})` of the mount API)
over the whole screen, only inside Explorer: the bridge also gives `openConfiguration` (module forms in `website`
mode) and `configureExplorerInstance`, and since 2026-11-14 the same forms without a dialog for the inline form below the
page tree: `createConfigurationPanel({moduleType, mode: 'website', value})` → `{element, read(), issues(), reset(), isDirty(),
destroy()}` (`read`: the normalized settings, null while the form has errors; `issues`: those errors with field labels,
2026-12-02; the lists of the module form, e.g. the base maps and map documents of the map, come from `formLists` of its
configuration entry when the request has no `terms`) and `createExplorerInstancePanel({value})` →
`{element, read(): Promise<{settings, state}|null>, reset(), destroy()}` (filters, layout of the presentation modules,
`apps/explorer/src/ui/config/explorerWebsitePanel.js`), and since 2026-11-15 `websiteDefaults({moduleType})` →
`{settings, state}` (the website defaults of a module, or of an Explorer with all its presentation modules) for a module
added to a page; since 2026-11-27 `openPresentationEditor(kind, id)` → `Promise<{presetId}|null>` (the full screen editor of
a crosstab or a story map over the designer, 27q3 §13; without it the CMS opens Explorer in a new window). Since 2026-11-30 `manageQuerySources()` → `Promise<void>` (the Query Source manager of Explorer, plan 21a; the Filter element offers the button *Query Source manager* only when the bridge has it). Since 2026-12-20 `openWorkspaceEditor(id)` → `Promise<number|null>` (the editor of a workspace, plan 21b; id 0 = a new one; gives the record id, null when cancelled; the Filter element offers *Edit workspace* and *New workspace* only when the bridge has it). Explorer's public API has `setModuleSettings(type, settings)`: the designer preview gives new module
settings to a mounted Explorer or module (`setConfiguration`) instead of mounting it again (`applyInstanceSettings` of
`apps/website/src/siteRuntime.js`); since 2026-11-15 also `applySettings(settings)` → `Promise<boolean>`: the whole
settings of a published Explorer (filters, layout, modules) without mounting it again; another interface language
gives false (mounted again). Kept instances are moved in the preview with `moveBefore` (their iframes keep running). Its preview is the server page with `?design=1` (logged-in users); opened
outside the designer that page goes to `hclient/modules/explorer/explorerViewer.html?db=&mode=cms&site=&page=`,
which starts Explorer and opens the manager with the designer (`config.cms`).
`runtime.moduleAssetUrls.website` overrides the bundle base of the manager's localization
(default `hclient/bundles/heurist-website`).

**Saved filter links (plan 27j, 2026-11-15).** A website page URL may carry `?source=<query source id>&v.<NAME>=<value>`
(an array repeats the key; limits in `shared/src/site/cmsSavedFilter.js` = `srv/Website/SavedFilterLink.php`). The site
runtime (`pageFilterRequest`) reads it, loads the query source as the visitor, fills the values in and gives every record
module of the page its start state (`filterInstanceState`). Modules do not read the URL. Explorer's bootstrap
`state.pageRequest = {dataSource, raw, values, missing}` wins over the filter of the page; with missing values a published
Explorer opens the Filter Form filled in (`HFilter.showSource(source, values)`). The website summary
(`GET /website/{id}` → `meta.website`) has `modules` (module types) for the home and each page. Stored values may be
`{record: 'id'}` / `{field: '<concept code>'}` (phase B): the server fills them in for each record when it writes the
link. Phase C: Explorer's public API has `applyPageRequest(request)` (the same request as `state.pageRequest`) for a
Saved filter link to a page already shown (same page in reload mode, a page kept by swap / scroll); the other modules
get it through `setDataSource` / `setDynamicDataSources`. The website bridge of Explorer
has `selectExtent(current)` → `{west, south, east, north}|null` (the map extent of a Filter Form; only with a Map
module URL), and `HFilter` takes the option `selectExtent`.

## Module configuration forms (plan 29)

Every presentation module has a configuration form (HEditForm JSON) and a light entry
`src/configuration.js` (`{type, form, defaults, normalize, serialize}`).
- **In Explorer** the form opens in Explorer's window. The module calls the bridge method
  `openConfiguration({mode, title, value, simplified})`; `IframeModuleAdapter` adds the module
  type. Explorer opens `ModuleConfigurationDialog` through `apps/explorer/src/modules/moduleConfigurations.js`
  and gives back the normalized settings, or `null` when cancelled.
- **Configuration mode:** the module applies them (`setConfiguration`).
- **Publication mode:** Explorer does all of it.
  - The module sends `value` (its settings prepared for a page: active document, no editing) and
    `state`.
  - Explorer adds the section *Publish to* to the form:
    - *New page* | *Update the page*, with a select of the module's standalone pages
      (a record search `GET /records?q=t:<page type>` by `WebsiteClient.pages`); the page published last comes first;
    - the page title.
  - On *Publish* Explorer writes the page (`publishModuleTo` → `POST /page/{0|id}/import`), then shows
    `PublishedDialog` with the *Website manager* button.
  - *Cancel* asks "Cancel publish?" Yes | No.
  - The module gets back the publication, or `null`.
- **Without that bridge method** (standalone page, website), the module opens the configuration
  form in its own window. Publication is not possible there: the Publish icon is hidden.
- Map, Graph, Data and Record view do this through one factory,
  `shared/src/ui/config/moduleConfigurationDialogFactory.js`.
- A module with publication options has `preparePublication({settings, state, publish, publication})` in its
  `configuration.js`. Explorer runs it before writing the page: Map's *Show only active document* and the
  *Preserve current state* of Map, Graph and Data.
- Lists that only the module knows (the map documents and base maps of Map) come with the request as
  `terms: {source: [{id, label}]}`, for the `termsSource` fields of the form.

## Module configuration API (plan 29 §12)

The same configuration methods on every presentation module, for hosts, scripts and AI agents.
Two shared base classes are the written interface (their JSDoc):
- `shared/src/host/HeuristModuleConfigurationApi.js`: settings without a running module. It is the
  `Heurist<Module>ConfigurationApi` of each module, started with `runtime.viewerMode: 'configuration'`
  (`window.heurist<Module>` is that API then).
- `shared/src/host/HeuristModulePublicApi.js` extends it: the running module (`Heurist<Module>PublicApi`).

| Method | Running module only | Result |
| --- | --- | --- |
| `getConfigurationDefaults()` | | settings envelope `{format, version, options, config}` |
| `normalizeConfiguration(settings)`, `serializeConfiguration(settings)` | | settings / envelope |
| `validateConfiguration(settings)` | | `[{key, message, value?}]`: unknown keys, values not accepted (`value` = what is used); empty = valid |
| `describeConfiguration({mode, advanced, simplified})` | | `{module, mode, form, options}`: the form JSON and one row per option (key, caption, type, section, terms, termsSource, default, advanced, noUI, shown, forced, modes, help) |
| `configurationTerms()` | | lists of `termsSource` the module knows (Map: `mapDocuments`, `baseMaps`) |
| `openConfigurationDialog({mode, value, onSave, ...})` | | the form; handle `{result, close}` |
| `getConfiguration()` | yes | the settings in use (envelope) |
| `setConfiguration(settings, {save})` | yes | applied at once; `save: true` also stores the user's preferences |
| `patchConfiguration(partial, {save})` | yes | `partial` by dotted key (`{'config.defaults.pageSize': 500}`) or nested |
| `resetConfiguration({save})` | yes | the defaults |
| `getState()`, `setState(state)` | yes | Map keeps `captureState` / `restoreState`; Graph restores the query and selection, Data the DataSource (or query) and selection, Record view the record, Timeline and Map the whole state |

After `setConfiguration` / `patchConfiguration` / `resetConfiguration` the module dispatches
`heurist-module-configuration-changed` (`HEURIST_MODULE_EVENTS.CONFIGURATION_CHANGED`) with
`{module, settings, changedKeys}`. A module is not published through this API: an agent publishes
through Explorer with the module's `getConfiguration()` and `getState()`.

## Record editing

Modules ask their host to edit records through the bridge:

- `editRecord(id, {recordType, pageIds})` opens the record; `pageIds` (ordered ids of the list page)
  lets Explorer's editor step through the page.
- `addRecord(recordTypeId)` creates a new record.
- `canEditRecords()` says whether any record can be edited (the legacy host editor).
- `canEditRecordType(recordType)` says whether records of one type can be edited. `recordType`
  is an id or a code name such as `RT_MAP_LAYER`.
- `browseRecords({recordTypes, selectMode})` opens the record manager (plan 21) and resolves
  with the selected record ids, or null when cancelled (`HostAdapter.supportsBrowse()`).
- `saveSelectionAsSource(ids, {title})` (Explorer only, 2026-12-14) opens the Quick editor of a new
  Query Source (plan 21a) with the name and the query `[{"ids":"…"}]` filled in; it resolves with
  `{saved, recordId}`. The Data module offers it in its *Selected* menu (*Save selection / collection
  as Query Source*, HRecordList option `selectionSaveEnabled`); without the method the items are hidden.
  It only opens the editor: the user saves there (the datasource persistence methods stay off the bridge).
- `editSourceFields()` and `canEditSourceFields()` (Explorer only, 2026-12-17): the Map module opens the dialog
  *Geographic fields*, the Timeline module *Time fields* of the active DataSource (plan 21a §8). Explorer applies and
  saves the result; the module gets it through `setDynamicDataSources`. Capability `sourceFieldsEditing`.

`HostAdapter.supportsRefresh()` (plan 42): the Refresh buttons of the modules are shown in Explorer only (host context
`heurist-explorer`, not `published`), also for users who cannot edit.

Public API of the modules to show changed data without a new result (plan 42; page, view and selection stay):

- `refreshRecords(ids, {result})` (Data, Map, Timeline, Graph, Record view) loads again what shows one of the records and
  resolves with the shown ids; without a shown one nothing is requested. `result: false`: only what is not the current
  result (other layers and bands, a pinned graph).
- `refreshResult()` (Data, Map, Timeline, Graph) loads the records of the current DataSource again.
- `shownRecords(ids)` (all five) returns those the module shows now; Data: `{levels: false}` without expansion levels.
- `refresh()` (Data, Graph), `refreshLayer(id)` (Map), `reloadLayer(id)` (Timeline): the Refresh buttons. Data
  `refresh()` keeps the page since plan 42 (before: page 1).

`HostAdapter.supportsEditing(recordType)` uses `canEditRecordType` when the bridge has it, and
`canEditRecords` otherwise.

Explorer edits records of every type in its own record editor for a logged-in user, also
without the legacy host (plan 14; all types since plan 21 Phase 5, 2026-10-19 - until then only the
system types: query sources, map documents, layers and sources, reports and schedules, website home
and pages). Without a login the legacy host editor is used. Explorer's `canEditRecords()` is true
for a logged-in user. Older bridges without `canEditRecordType` keep the old behaviour, so the
legacy wrappers need no change.

## Record editor mode

Explorer can run as the record editor alone (plan 21 §2.4): same bundle and page
(`hclient/modules/explorer/explorerViewer.html`), without the workspace (no Query Source
editor, saved filters, layout or modules).

- **Start**: bootstrap `runtime.runtimeMode: 'editor'` with `state: {recordId}` (edit) or
  `{rectypeId, access}` (new record). A page opened by a link without a bootstrap or bridge
  may use the URL: `explorerViewer.html?db=NAME&mode=editor&recID=151` (or `&rty=12`).
- **Public API** (`window.heuristExplorer`): `ready()`, `open({recordId | rectypeId})`,
  `isDirty()`, `getRecord()`, `close({confirm})`; `mode` is `'editor'`.
- **Messages to the opener**: bridge callbacks `onRecordSaved({record, created})` and
  `onEditorClosed({saved, recordId, record})`, and `postMessage` to the parent frame or the
  opener window: `{source: 'heurist-record-editor', type: 'saved'|'closed', recordId,
  rectypeId, created, saved}` (target origin: the page's own). A window opened with
  `window.open` closes itself after the editor closes.
- **Legacy pages**: `hclient/modules/explorer/recordEditorDialog.js` -
  `HeuristRecordEditor.open({recordId | rectypeId}) → Promise<{saved, recordId, record}>` (a
  jQuery dialog with the iframe and the bridge). Legacy callers of the old editor are not
  switched to it yet.

## Distribution workflow

Build a single module with `npm run build:<target>` or all modules with
`npm run build:all`. Each target produces a self-contained directory under
`dist/`. There are no cross-target chunks.

Deploy with `npm run deploy:<target>`. `HEURIST_CLIENT_DIST_ROOT` may specify the
legacy Heurist bundle root; otherwise the existing Windows development default is
used. Deployment stages the new directory before replacing the prior bundle.

Expected destinations are:

```text
hclient/bundles/heurist-explorer/
hclient/bundles/heurist-data/
hclient/bundles/heurist-graph/
hclient/bundles/heurist-map/
hclient/bundles/heurist-timeline/
hclient/bundles/heurist-recordview/
hclient/bundles/heurist-reports/
```

## Change rules

When a bridge contract changes:

1. Update `shared/src/contracts` or `shared/src/host`.
2. Update the affected application's host adapter and public API.
3. Update the corresponding legacy wrapper separately.
4. Run the affected module tests, architecture tests and independent build.

Do not solve integration problems by importing one application from another,
reaching through an iframe, exposing native engine objects, or adding environment
branches throughout application code.
