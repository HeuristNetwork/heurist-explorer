# Symbology and thematic map editors — development plan

Status: **DONE 2026-10-18.** All phases committed (explorer `9cc140c`, `a1f7037`; heurist `d569e5674`). Leftovers: §Leftovers (@todo) at the end. Change 2026-12-08 (freetext fields, value limit, Individual colours): implemented, deployed, not committed, no browser check. Change 2026-12-10 (image icon from registered files): implemented, not committed, no browser check. Change 2026-12-17 (Hide in legend, ranges by record): committed (`9df92eb`), no browser check. Change 2026-12-17 (layer behaviour fields): implemented, not committed, no browser check.

Earlier status: **agreed and implemented 2026-10-13 (all phases), not committed, not yet checked in a browser.**
Tests: `shared/test/symbology.test.js`, `shared/test/symbologyEditors.test.js`, `apps/map/test/host/editIntegration.test.js`.

## Context

Plan 14 left the symbology field (DT_SYMBOLOGY) of the record editor on the legacy host's
`editSymbology` bridge ("a native editor is the next plan"). Without the legacy host the field is
raw JSON only. This plan ports the three legacy editors to the new client and removes the bridge:

| Legacy (heurist/hclient) | Lines | New |
|---|---|---|
| `widgets/editing/mapSymbolEditor.js` (`editSymbology`, modes 1–7) | 1036 | `HSymbolEditor` |
| `widgets/editing/mapSymbolPreview.js` (`renderMapSymbolPreview`) | 262 | `symbolPreview` |
| `widgets/editing/mapThemesEditor.js` + `.html` | 1881 | `HThematicMapEditor` |
| `widgets/editing/imgFilter.js` + `.html` | 250 | `HImageFilterEditor` |
| `core/utils_map.js` (`splitSymbology`, `buildSymbology`, `normalizeOpacity`, `DEFAULT_MAP_SYMBOL`, gradients) | part | `shared/src/symbology/symbology.js` |

## Agreed decisions (2026-10-13)

1. **Image layers:** the image filter editor (imgFilter.js) is ported too. A Map Layer whose
   data source is RT_IMAGE_SOURCE / RT_TILED_IMAGE_SOURCE opens it instead of the symbol editor.
2. **Field buttons as legacy:** the DT_SYMBOLOGY field shows the readable summary with
   **Style** (symbol editor, or image filter for image layers), **Thematic maps** (Map Layer only;
   checked on click: the data source must be a Query Source with a query, otherwise
   "Not supported for current data source") and **Show raw**.
3. **Thematic map editor layout as legacy:** one large dialog — renderers list and renderer settings
   at the top; fields list and field tree on the left; ranges/categories of the selected field on the
   right (Add range, Generate ranges…, Remove all ranges, Symbol gradient…).
4. **Range definitions are a common class** (`shared/src/data/ranges/`), not part of the editor:
   crosstabs will use it later.
5. **Native editors always; the bridge is removed** — from Explorer and from the Map module (see
   §6: the Map module was a caller too), and from the legacy wrapper.
6. (2026-10-13) The Map module uses the new symbol and thematic map editors and saves a layer's
   symbology with the new API.
7. (2026-10-13) RT_CMS_HOME: DT_SYMBOLOGY stays raw JSON; the website colour theme will be a
   different field.

## 1. Shared symbology core — `shared/src/symbology/`

- `symbology.js`: the persisted format, one place:
  - `splitSymbology(value) → {symbol, thematic}` — reads the canonical `{symbol, thematic}`, the
    legacy array (`[symbol, {fields:...}, ...]`) and a plain symbol;
  - `buildSymbology(symbol, thematic)` — a plain symbol without renderers, `{symbol, thematic}` with;
  - `canonicalizeSymbol`, `normalizeOpacity` (0–100 → 0–1), `DEFAULT_MAP_SYMBOL`,
    `normalizeMapSymbol(symbol, parent)` (inheritance: built-in → default → layer → renderer → range).
  - The Map module's `apps/map/src/utils/normalizeMapSymbol.js` moves here (the Map module imports
    it from shared; shared never imports apps). Its tests move with it.
- `colourGradient(from, to, count)` (legacy `getColourGradient`).
- `symbolPreview.js`: SVG samples of a symbol for point / line / polygon (legacy
  `renderMapSymbolPreview`), used by all three editors and later by the Map legend if wanted.

## 2. Range definitions — `shared/src/data/ranges/`

Independent of maps (crosstabs later):

- `RangeDefinition`: one range or category — `{value, title, symbol?}` with the legacy value syntax
  `"40"` (exact), `"40<>50"` (interval), `"69,71,75"` (list); `parse`, `format`, `matches(value)`.
- `generateRanges({type, min, max, count, rounding, mode: 'equal'|'log'})` for numbers and dates
  (legacy "Generate ranges…": count, min/max, rounding).
- `categoriesFromValues(values)` for enum / text fields.
- Value input from the server through the existing sources: **min/max and range counts with
  `detail=ranges`** (`FieldRangeSource`), **categories with counts with `detail=values`**
  (`FieldValueSource`), over the layer query — including fields of linked records (the field paths
  of plan 09 §11), which replaces the legacy `$IDS` substitution and `get_facets` call.
- The Map module's `thematicSymbolResolver` uses `RangeDefinition.matches`, so the map shows exactly
  what the editor defines.

## 3. `HSymbolEditor` — `shared/src/widgets/symbology/`

A dialog with a form built from local field definitions with the shared HInputs (no record
structure), in the legacy groups:

- **Symbols:** icon source (image / icon font / circle / record type icon), icon URL, icon, icon size;
- **Outline:** stroke yes/no, colour, width, dash array, opacity;
- **Area fill:** fill yes/no, colour, opacity;
- live previews (point, line, polygon) before the groups, inheriting from the parent symbol.

Modes (legacy numbers in brackets):

| Mode | Use |
|---|---|
| `symbol` (1/3) | layer symbol, Map configuration default/selection symbology |
| `range` (4) | the symbol of one range: blank = inherit (stroke/fill get an empty choice), plus **Legend caption** |
| `gradient` (5) | from/to of stroke colour, stroke opacity, fill colour, fill opacity, icon size |
| `draw` (2) | Map drawing style: stroke colour/width/opacity, fill colour/opacity |

Graph node/edge modes (6/7) are not ported (they have their own editor in the Graph module).
Saved values are sparse: only properties that differ from the parent symbol are kept (as legacy).
New input: `HInputColor` (type `color`) in `createHInput` — a colour field with a swatch and the
native picker, empty allowed.

## 4. `HImageFilterEditor`

Port of imgFilter: CSS filter sliders (blur, brightness, contrast, grayscale, hue-rotate, invert,
opacity, saturate, sepia) with a live preview image and Reset; value `{filter: value+unit}` as now.

## 5. `HThematicMapEditor`

Layout of decision 3, built with `HCardinalLayout`, `HFieldTree` (fields of the layer's record types
and of linked records), the shared inputs and `HSymbolEditor` for every symbol.

- Renderers: add, rename, delete, select; **Active by default** (one at most); base symbol.
- Record types of the layer: from the layer query (`detail=values&field=rectype`, as the legacy
  `count_by_rty`);
  one type → shown, several → a selector (legacy `sel_record_scope`).
- Fields of a renderer: add from the tree, remove, label; type from `HDbDefs`.
- Ranges of a field: list of `RangeDefinition` rows — enum: a term picker; others: from/to —
  each with its symbol preview (click = `HSymbolEditor` in `range` mode, inheriting layer → base
  symbol), delete; **Generate ranges…** (§2), **Symbol gradient…** (`HSymbolEditor` `gradient` mode,
  spread over the ranges with `colourGradient`), **Remove all ranges**.
- Result: the renderers array, written with `buildSymbology(symbol, thematic)` into DT_SYMBOLOGY.

The editors are one lazy chunk (loaded when first opened), in Explorer and in the Map module.

## 6. Integration and bridge removal

**Record editor (Explorer `RecordEditorHost`).**
- `HRecordField` special definitions get several actions (`actions: [{id, label, run}]`) instead of
  the one `edit`, so DT_SYMBOLOGY can show Style / Thematic maps / Show raw.
- The Map Layer's data source is read on every click from the form's DT_DATA_SOURCE value (it may
  change while the form is open): the source record's type and its DT_QUERY_STRING (one
  `GET /records/{id}`). Image source → `HImageFilterEditor`; Query Source with a query → the symbol
  editor with the layer query (record types for previews) and Thematic maps enabled; no source →
  the symbol editor alone.
- Other record types with DT_SYMBOLOGY: symbol editor, no Thematic maps. **RT_CMS_HOME** uses
  DT_SYMBOLOGY for the website colour scheme (legacy `editTheme.js`), not a map symbol: it stays raw
  JSON here (the website theme editor belongs to the CMS work).

**Map module.** It called `host.editSymbology` for: the layer panel's style and thematic edits
(saving the Map Layer record when `persist`), the Filtered Result style (saved as Map configuration
default), Map configuration default/selection symbology (`onEditSymbology`), and the drawing style
(`editorMode: 2`). These open the shared editors directly; `persist` saves DT_SYMBOLOGY of the layer
record with the srv write API (`PATCH /records/{id}`, plan 14) through `RecordEditClient`, instead
of the legacy `batch_details`. `supportsSymbologyEditing()` becomes "the editor is available"
(always) and "can save" (a logged-in user who may edit the record).

**Bridge removed:** `editSymbology` from `shared/src/contracts`/`shared/src/host`, Explorer
(`ExplorerApplication`, `IframeModuleAdapter`), the Map module (`HeuristHostAdapter`,
`HeuristMapPublicApi`, `HeuristMapConfigurationApi`, `initHeuristMap`), and the legacy wrapper
(`heurist/hclient/modules`: `HeuristModuleViewer._editSymbology`, `_saveLayerSymbology`, the
`editSymbology` entries of `HeuristModuleExplorer` and `HeuristModuleMap`). The legacy dialogs in
`hclient/core/utils_map.js` stay: the legacy record editor (`editing_input.js`) still uses them.

## Phases

1. Shared core (§1) and range definitions (§2), with tests; Map module moved onto them.
2. `HInputColor`, `symbolPreview`, `HSymbolEditor` (§3).
3. `HImageFilterEditor` (§4).
4. `HThematicMapEditor` (§5).
5. Record editor integration (§6), Explorer.
6. Map module on the shared editors; bridge removal in both repos.

## Verification

- Unit tests: `symbology.js` (split/build/normalize, legacy array input, opacity), `RangeDefinition`
  (parse/format/match, equal/log generation, dates), `colourGradient`, editor value round trips
  (a value opened and saved unchanged stays the same JSON).
- Browser: Map Layer record (Query Source, image source, none), thematic map with an enum field, a
  numeric field (generated ranges + gradient) and a linked-record field; the Map module shows it the
  same; Map configuration default symbology; drawing style; layer style edit saved from the map.

## Implementation notes (2026-10-13)

Files (heurist-explorer):
- `shared/src/symbology/`: `normalizeMapSymbol.js` and `hexToCssFilter.js` (moved from heurist-map;
  the Map files re-export them), `symbology.js` (format, `effectiveSymbol`, `sparseSymbol`,
  `vectorSymbol`, `colourGradient`, `numberGradient`), `symbolPreview.js`, `thematicFields.js`
  (field codes, the query of the records holding a field's values, record types / values / bounds
  of a layer), `SymbologyService.js` (opens the editors, lazy; `saveLayerSymbology` = PATCH).
- `shared/src/data/ranges/rangeDefinitions.js`: `parseRange`, `formatRange`, `rangeMatches`,
  `findRange`, `generateRanges`, `categoryRanges`, roundings. The Map's `thematicRangeMatches`
  calls `rangeMatches`.
- `shared/src/data/fieldPathCodes.js`: moved from Explorer `query-source/helpers/fieldPathUtils.js`
  (re-exported there).
- `shared/src/widgets/form/inputs/HInputColor.js` (`color` in `createHInput`).
- `shared/src/widgets/symbology/`: `HSymbolEditor`, `HImageFilterEditor`, `HThematicMapEditor`,
  `HRangeGenerator` (Generate ranges dialog), `symbologyEditors.js` (the lazy chunk).
- `HRecordField`: special fields may have several actions (`actions`, or `actionsFor(context)`).
- Explorer `RecordEditorHost`: DT_SYMBOLOGY with Style / Thematic maps (Map Layer), Style
  (other types), raw only (RT_CMS_HOME); `rectypeIconUrl` option for previews.
- Map: `host/createSymbologyService.js` (definitions loaded on first use for the field tree and the
  DT_SYMBOLOGY id), `providers.symbology`; `MapApplication.canEditSymbology()` / `editSymbology()`;
  a persisted layer is saved with `saveLayerSymbology` when the value changed;
  `HeuristMapPublicApi.editSymbology` / `editDrawingStyle` and `HeuristMapConfigurationApi` use it.
- Bridge removed: Explorer `ExplorerApplication`, `IframeModuleAdapter`; Map `HeuristHostAdapter`
  (`supportsSymbologyEditing`, `editSymbology`); heurist `hclient/modules` (`HeuristModuleViewer`
  `_editSymbology`, `_saveLayerSymbology`, `_normalizeSymbologyValue`, `_getSymbologyFieldId`; the
  entries of `HeuristModuleExplorer` and `HeuristModuleMap`).

Deviations from the plan / legacy:
- Layout of the thematic editor: a CSS grid (top / fields / ranges) instead of `HCardinalLayout`
  (no resizable panes needed in a dialog); it stacks on narrow screens.
- A renderer's title is edited in its settings (no prompt dialog); titles must differ on Save.
- Field tree: `HFieldTree` with two link levels; codes as before (`10:lt240:48:237`). Values of a
  field of linked records come from a query of the linked records (`lf:240` around the layer
  query), so the layer query must be JSON for such fields (legacy message kept).
- Generated date ranges are whole years; a range ends on 31 December of the year before the next
  starts (dates are compared as text), the last on 31 December of its year.
- Symbol gradient values are spread evenly from the first to the last range.
- The parent of a Map Layer symbol in the record editor is the built-in symbol (legacy: the
  user's `map_default_style` preference); the Map module passes its configured default.
- Map configuration: the symbol editor opens above the configuration dialog (no `withHostEditor`).
- The Map module opens the editors in its own document (in Explorer: inside the module's iframe),
  no longer in the top window.
- In the Map module the image filter editor is not offered: its layer panel edits vector layers
  only (as before); image layers are edited in the record editor.

## Open points

- Check in a browser, especially the thematic editor inside a small Map pane of Explorer.

## Change 2026-10-14: editors in Explorer's window again

Request (Artem): like `editRecord` and the expansion rules, the symbol and thematic map editors of
the Map module open as Explorer popups, not inside the module's iframe. This brings back a bridge
method `editSymbology(value, options)` — but not the legacy one: the options are those of
`SymbologyService#edit` (`kind`, `mode`, `parentSymbol`, `query`, `complete`, `rectypeId`), Explorer
opens the shared editors with the record editor's `SymbologyService`, and returns the value (or
null). Saving (the Map Layer's DT_SYMBOLOGY, Map configuration) stays in the Map module.
- Explorer: host action `editSymbology`; `IframeModuleAdapter` offers it to the child only when
  Explorer has it.
- Map: `createSymbologyService({ hostBridge })` replaces `edit` with `hostBridge.editSymbology` when
  present (main map and configuration-only mode); otherwise the editors open in the module.
- The legacy wrapper (`heurist/hclient`) does not offer it, so there the editors stay in the module.
Not checked in a browser. Same day: module help manuals open in Explorer's window too
(`useHostHelp` in `shared/src/ui/InlineHelp.js`, bridge `openHelp`); Configuration and Publish
dialogs of the modules stay in their iframes for now (decided with Artem).

## Change 2026-10-17: HSymbolEditor on HEditForm (plan 14a)

- The fields of the four modes are HEditForm JSON in `shared/src/widgets/symbology/symbolEditorForms.js`
  (`symbolEditorForm(mode)`); the `show` functions are `showWhen` (`iconType`), Yes/No are radios with the ids
  `true` / `false` (stored 1/0 or "true" are read as booleans), number inputs have `width: "7em"`.
- The previews are drawn in the group slots (`preview-point`, `-line`, `-polygon`, `-gradient`, `-shapes`) and
  redrawn on every change. The gradient pairs use the new group property `columns: 2`.
- `open()`, the inheritance from the parent symbol and the sparse value are unchanged; the thematic map editor
  and the callers need no change.

## Thematic map cosmetics (Artem, 2026-10-17)

| Point | Change |
|---|---|
| Actual values from the database show term ids | `/records?detail=values&field=<dty>` returns only `{value, count}` (checked on osmak_mapping), so the range generator takes the labels from HDbDefs (`termLabel`). The list is a table: Term ID, Label, Records. |
| Does Thematic use `/records?detail=values&field=xxx`? | Yes: `thematicFields.fieldValues` (enum and text fields, `limit 1000, sort value`); numbers and dates use `detail=minmax` (`fieldBounds`). |
| "Remove all ranges" question stays open after the deletion | `HMsg.showMsgDlg` with a function as `buttons`: Yes ran the action but did not close the dialog. Yes now closes, then runs the action (as legacy). Same fix for "Delete thematic renderer". |
| Define ranges: the settings in the header are jammed | The dialog had no CSS. The settings are now an HEditForm (labels beside, one per line; count, rounding and the values choice have no clear button: new field property `clearable: false`, plan 14a); new `HRangeGenerator.css`. |
| Ranges as a table with From / To | Preview table: From, To for intervals; Term ID, Label, Records (or Value, Records) for categories. |
| Remove range icon | `fa-circle-minus`. |
| "Add" buttons of the renderer and field lists small | Normal size (no `h-btn-small`). |
| Enum field ranges: a clear button beside the term list | Removed (`clearButton: false`); the row has its remove action. |

Checked in headless Edge with a stubbed API (number and enum fields).

## Change 2026-12-08: freetext fields, value limit, Individual colours (Artem, roadmap item 6)

Agreed: a freetext field may be a thematic field; its range is **one exact text** (no From <> To, no list), like an
enum category; not blocktext, not the record title. *Individual colours* sets fill and stroke.

- The field tree of a renderer is `valuesOnly` (HFieldTree): no *Any field* (and no "<type> records" leaves) now that
  freetext is selectable.
- `thematicFields.THEMATIC_FIELD_TYPES` + `freetext`; `fieldValues(…, {limit})`; `MAX_CATEGORY_VALUES = 100`.
- `rangeDefinitions.js`: a range `{value, text: true}` is one exact value (`parseRange` does not split it at `,` or
  `<>`, so "Paris, France" matches); the map matches it the same way (shared `rangeMatches`). `isTextType`,
  `categoryRanges(values, {text})`. Ranges without the flag unchanged.
- `HRangeGenerator`: a freetext field gives its actual values with counts (Value, Records), ranges with `text: true`.
- `HRangeList` option `textField`: one text box per range. `HThematicMapEditor` passes it, keeps the flag in
  `_finalRanges` and after *Generate ranges*.
- **Value limit**: on selecting an enum / relation type / freetext field the editor reads up to 101 values once per
  field (`_checkValueCount`); with more than 100, *Generate ranges...* is disabled with the title *Too many values (more
  than 100) to generate ranges*. Before this there was no check (enum read up to 1000 values).
- **Individual colours** button after *Symbol gradient...*: `symbology.INDIVIDUAL_COLOURS` (25 muted colours) /
  `individualColours(count)` in a loop; each range gets `fillColor` and `color`, its other symbol keys kept.
- Localization explorer and map eng / fre. Tests: `symbology.test.js` (text ranges, colours),
  `symbologyEditors.test.js` (freetext field, colours, button disabled over 100); `npm test` 2077 pass. Explorer, map,
  website deployed, not committed, no browser check. The user manuals do not describe the thematic editor.

## Change 2026-12-10: image icon from registered files (Artem)

- Icon source *Image*: a picker of registered image files (HInputFile of the edit form: the record manager of files
  in Explorer, the value picker in the Map module; Upload, drag and drop), then *or external URL* (the text field as
  before). The picker is there only when the host gives `files` (SymbologyService option; Explorer
  `RecordEditorHost`, Map `createSymbologyService`).
- **Stored: the key of the file** (`iconFile`, `ulf_ObfuscatedFileID`), not a URL and not the id (Artem: a URL holds
  the database name and server; the key still finds the file when the database is renamed, archived or moved).
  The URL is built when drawn: `symbolImageUrl(symbol, {baseUrl, database})` (`shared/src/symbology/symbology.js`)
  = `{base}api/{db}/files/{key}/web` of the current database; used by the map markers, the legend and the previews.
- Kind `web`: the server sends the file itself under 200 KB (icons, SVG, with transparency), a copy of at most
  400 px (JPEG) of a larger image (`WebImageCache`). A large transparent PNG loses its transparency; the help
  text says *Use a small PNG or an SVG file*.
- `iconFile` and `iconUrl` replace each other: in the editor (a chosen file clears the URL, a typed URL clears
  the file) and in inheritance (`mergeSymbolImage`: a local image of one kind replaces the inherited image of the
  other kind; in `effectiveSymbol`, `normalizeMapSymbol`, `mergeThematicSymbol`).
- The picker's value is the file id: the key is read by `GET /files/{id}`, the stored key is shown by
  `GET /files/{key}`. Without `files` the stored key is kept.
- The legacy map of hclient does not know `iconFile` (its default marker is shown).
- Tests: `symbologyEditors.test.js`. Not checked in a browser.

## Change 2026-12-16: order of the ranges, wider text values (Artem)

- `HRangeList` option `sortable` (thematic editor and crosstabs): a drag handle per row, also the Up / Down
  keys on it (`moveRange`). The order is stored as the order of `ranges`; the legend shows them in this order.
- The map takes the **first** range that matches a value, so with ranges that share a bound (1<>10, 10<>20) the order
  also decides the symbol of that bound (as before).
- The value box of a freetext field is 240 px wide (was 110); From / To boxes unchanged.

## Change 2026-12-17: Hide in legend, ranges by record (Artem, item 11)

Agreed: the list of a range shows the records used in the layer; Browse works both ways; thematic maps only (not
crosstabs). No server change. Implemented, committed (`9df92eb`), no browser check.

- **Hide in legend** (renderer `hideInLegend: true`; meaning changed by Artem the same day): the symbols of the ranges
  are not shown in the legend. The radio button stays, so the thematic map can be selected. Independent of
  *Active by default*.
- **Fields with records as categories** (`isRecordType`): `rec_ID` (the records of the layer; read from the feature, not
  requested) and pointer fields (type `resource`). In the field tree (`recordLeaves`): *Record ID*, and *Record: <field>*
  as the first item of a pointer folder (one field for all its target types). Relationship fields are not included.
- A range has a list of record ids, `"12,15"`, as a range of terms. Picker: `recordRangeField.js`. *Browse* (record
  manager, `select_multi`) adds the selected records to the range; *Add records...* makes one range per record and skips
  the records already used. *Generate ranges* gives one range per record used (limit 100). *Browse* and *Add records...*
  need the host's record manager (Explorer).
- With a text (not JSON) layer query the list of *Record ID* has all records of the types of the layer.
- The legend caption is made of the titles on Save. When other terms / records are chosen, a caption made
  automatically is made again (before, the old one stayed, also for enum ranges); an own caption is kept.

## Change 2026-12-17: layer behaviour fields (Artem, item 12)

Implemented (client and `heurist/srv`), not committed, no browser check.

- **Visibility in Legend** (3-1087) of a Map Layer: `/map/layer/{id}` gives the option `legendVisibility`. It changes the
  legend only, not the layer on the map:
  - 3-5082 `disabled`: out of the zoom range the row has the icon `fa-picture-in-picture` instead of the checkbox, and
    no thematic maps, symbology or opacity;
  - 3-5081 `hidden`: no row while out of the zoom range;
  - 2-10647 `never` (`TRM_LEGEND_ALWAYS_HIDDEN`, only in srv): no row at all. @todo add the term to the databases.
- The range is checked in `MapApplication` (`isLayerOutOfZoomRange`), because the map engine does not have the layers
  that are not loaded yet. The legend is refreshed only when a layer crosses its limit (`updateLegendZoomState`).
- **Popup template** (2-922): the value of a layer wins over the map settings (it did already, test added). In the record
  editor the field is a selector of the card reports in any record type (`templateField.js`, HRecordEditor option
  `prepareStructure`); a Map Layer also has the popup modes. Stored: the record id of the report; CMS Home: the file name
  (`x.tpl`), because the legacy website reads it. A stored name keeps its form until another template is chosen.

## Change 2026-12-24: full path heading, Copy / Paste of field ranges (Artem)

- The heading of the selected field shows the whole path: the root record type, then `fieldPathTitle`
  (`100:lf1089:1118:1213` → `Nation > « Story element · Story element list > Origin`); the raw code is the tooltip.
  `fieldHeading()` in `HThematicMapEditor.js`.
- Copy and Paste icons next to *Add field*: Copy keeps `{code, title, ranges}` of the selected field (the ranges as
  stored) in `localStorage` `heurist.thematicFieldClipboard` (so it works between the dialogs of different layers and
  between frames; a module variable without storage). Paste is enabled once something was copied. A field of the renderer
  matches when its code is the same or one code ends with the other (`100:lf1089:1118:1213` and `1118:1213`;
  `matchClipboardField()`): the same code → *Replace* / *Cancel*; a suffix → *Replace* / *Add new* / *Cancel*; no match →
  added as a new field. Replace keeps the code and label of the field and takes a copy of the ranges.
  Reason: Begin, Transition, End and Line thematic maps of a story map often have the same ranges.

## Change 2027-01-02: Show in legend instead of Hide in legend (Artem, item 9)

Implemented, built, not deployed, not committed. The ranges of a thematic map are **not** in the legend unless *Show in
legend* is ticked (renderer `showInLegend: true`), else the legend becomes an endless list. Applies to all thematic maps:
existing maps show only the radio buttons until it is ticked. The older `hideInLegend` is ignored and dropped at the next
save. Styles of a Query Source in the legend: `27q4` §24.5.

## Change 2027-01-02: Stroke opacity and selection colour of icon markers (Artem, item 12)

Implemented, built, not deployed, not committed.

- *Stroke opacity* is the opacity of the whole icon for font icons, record type icons and images (only circles had it).
  *Fill opacity* has no meaning for icons. Existing maps with an opacity below 1 for icons now show it. The same in the
  legend, in the samples of the editors and after the fades of a story map.
- A selected icon takes the colour, size and opacity of *Select symbology* (only those that are set there) and has a halo
  in that colour; without a colour it keeps its own one and the halo is red. Its icon does not change. An image is tinted
  only if it is tinted normally. `apps/map/src/engine/leaflet/markerSelection.js`.
- Circles in a clustered layer: the same selection as other circles; stroke opacity is for the border only. The halo of
  circles, lines and polygons also has the selection colour (it was always red). The halo is kept when a marker comes out of a cluster.

## Leftovers (@todo)

Collected 2026-10-18.

- @todo Browser check, especially the thematic map editor inside a small Map pane of Explorer.
- @todo Configuration and Publish dialogs of the modules still open inside their iframes (decided 2026-10-14); later through the bridge (plan 14a `openEditForm`).
- @todo Range definitions (`shared/src/data/ranges/`) are ready for crosstabs, not used there yet.
