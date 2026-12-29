# Plan 43: Query Source, default geographic and time fields, simpler field dialogs

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

*Status: agreed with Artem 2026-12-20 (item 23). Phases A-C implemented 2026-12-20 in both repositories, manuals updated. Unit
and server tests pass; dialogs, run-time defaults and relationship types checked in a browser without a login (English, French).
Not checked yet: saving a new Query Source (needs a login), Workspace and back, a website page. Built, not deployed, not
committed. Differences from the plan: last sections. Review 2 (2026-12-21) implemented, not committed.*

## Context

To see a result on Map or Timeline, the user often has to pick linked fields in a field tree (Person > Place > Location).
This is difficult for entry level users. Aim: useful defaults in the Explorer configuration, dialogs that explain
themselves, and later relationship types and relationship dates (item 23 of Artem).

Today: empty geo / time fields mean "all own geo / date fields" (`MapFieldSelector.php`, `TimeFieldSelector.php`). Linked
fields are used only when they are selected.

## Agreed rules (Artem, 2026-12-20)



1. **Configuration has record types only**, no particular fields, in **two separate lists: for geographic and for time
   fields**. Every geo field of the linked records of the first list and every date field of the second is used. It is stored in the browser, per database (`ExplorerUiConfig`).
2. **New Query Source**: the default fields are added and saved in the record, so they work on websites and for other users.
3. **Dialog**: the user selects something = it replaces the defaults. Nothing selected = the defaults are restored.
4. **Not saved query, or an old Query Source with empty fields**: Explorer uses the defaults at run time and does not change
   the record. Apply without any change keeps the stored value.
5. Saved defaults are ordinary field codes. A later change of the configuration does not change saved sources. A date field
   added later to the record type is not in them.

**Links between the selected types (agreed with the plan, 2026-12-20).** In `demo_4` *Life event* has no geo field: its location is a pointer to
Place. With direct links only, Person > Life event gives dates but nothing on the map. So links are followed directly to a
selected type, and from it to *another selected* type of the same list (Person > Life event > Place). Never through other types.

The geographic and the time list are followed independently. For Person > Life event > Place on the map, the geographic list
needs both Life event and Place. With only Life event in the time list, dates of places do not go to the Timeline.

## Phase A. Defaults

**Finder of paths**: new `shared/src/data/defaultSourceFields.js` (pure functions, used by the defaults and the List view)
- `findFieldPaths(dbdefs, rectypeId, { kind: 'geo'|'time', types, maxDepth })` returns field codes, shortest first.
- `defaultSourceFields(dbdefs, query, settings)` returns `{ geo, time }`.
- Links: pointers `lt`, relationship fields `r`, parents and incoming pointers `lf` (an event that points to the person). Reuse
  `HDbDefs.fields / fieldGlobal / linkedRectypes / pointerFieldsBetween / parentLinks`, `fieldPathCode`, `inferRecordTypeId`.
- Skipped: pointers without target types, the query's own type as a linked type, types already in the path.
- Linked on but no path found, or both checkboxes off: own fields, as today. No single record type in the query: own fields.

**Configuration**: `ExplorerUiConfig.js` key `sourceDefaults: { own: true, geo: { linked: false, types: [] },
time: { linked: false, types: [] } }` (so nothing changes until the user switches it on); `ExplorerConfigurationDialog.js` section **Query Sources** (collapsed):
- three rows: *Own fields* (for both); *Geographic fields from linked records*; *Time fields from linked records*. Each of the
  last two has its checkbox and its own record type picker, the existing one
  (`createHInput('enum', …, { source: new RectypeSource(dbdefs), multiple: true })`, as in `HRuleBuilder._picker`), disabled
  while its checkbox is off. First switch on with no types: geographic = Place (3-1009) and Life event (9-24), time = Life
  event.
- The dialog needs `dbdefs` from `ExplorerApplication`. Apply reloads Map and Timeline of the current result, not Explorer.

**Run time**: `IframeModuleAdapter` (`setDataSource`, `setWorkspaceDataSources`) adds `presentation.map.defaultGeoFields` /
`presentation.timeline.defaultFields` to the copy for the module. Map (`createExplorerDynamicLayers`) and Timeline
(`bandFromSource`) use them only when the own list is empty. A separate key, because modules send the DataSource back
(Workspace, Show data): defaults must not look like selected fields. Same for the Export tool (`exportParams.js`).
Not used with *Network on map*, where an empty begin already has its own meaning.

**Saving a new source**: `ExplorerApplication` (values for the Quick editor, `saveDatasourceAsSource`) fills empty geo / time lists.
*Add new Query Source* from the list: `RecordEditorHost` fills them when the query is chosen, and replaces them when the
record type changes, only if they are still the defaults.

## Phase B. Dialogs

**All four**: hint at the top, shown / hidden by the existing question-mark button (`headerButtons()` of the helper; now only in
`HGeoFieldSelector`). One remembered state for all.

**Default fields (c)**: yes, show them. Above the list, muted: *Default fields, used while nothing is selected: …*. Hidden when
something is selected, back when the list is empty. Button *Use these fields* copies them to the list, to remove or add one.
Stored fields equal to the defaults open in this state.

**Geographic fields** (`HGeoFieldSelector`, `geoFieldsSpecial`)
- The popup opens for a click on the button or on the input, next to the clicked element (today the input click works, but the
  popup is placed at the button): pass the clicked element from `HEditField._renderSpecial` to `run`.
- The help texts of *Individual Linked Map Features* and *Load dynamically by map extent* are shown with the hints.

**Field tree** (`HFieldTree`): new scope option `openDepth: 2` for geo and time: branches that lead to a selectable field are open
to 2 levels (instead of only the first, `_openFirstSelectable`); branches without one stay closed. From memory, no server calls.

**List / Tree switch (e)**: List is the start view, checkboxes with full paths up to 2 levels from `findFieldPaths` (all types),
search box over 15 lines. Own fields first, then by length. Tree for deeper paths and linked-from types. Both views share one
selection; a selected path that is not in the list is added at its top. No graph view: much work, little gain.

### Hint texts (English; French in `localization_fre.txt`)

| Place | Text |
|---|---|
| Configuration | A Query Source can give geographic and time data together with its records, so that they are shown on the Map and the Timeline. Many records have their own geographic and date fields: mark "Own fields" to use them. Other records get a place or a date only from linked records: mark "Geographic fields from linked records" or "Time fields from linked records" and select the record types, usually "Place" and "Life event" for geographic fields and "Life event" for time fields. These defaults are saved in each new Query Source. |
| Configuration, 2nd part | Select the fields in the Query Source itself when: only some of the fields are wanted (the birth place of a person, not the death place); dates come from relationships of one type (tertiary education, not school); the data is several links away (Person > Organisation > Place). |
| Individual Linked Map Features | Off: all places of a record are one object on the map. On: each linked place is a separate object, its popup shows how it is linked, and thematic maps can use the fields of the linked record. |
| Load dynamically by map extent | Only the records in the visible part of the map are loaded, again after each move or zoom. Use it for very large results. The zoom limits say at which zoom levels the layer is shown. |
| Time fields | The selected date fields are shown on the Timeline. A start and an end date of one record make one period. |
| Expansion rules (added to the present text) | Rules are used by Graph and by the expansion levels of Data. They do not add records to the Map or the Timeline: use Geographic fields and Time fields for that. |
| Column fields | The selected fields are the columns of the result list in Table view. If no fields are selected, only the default columns are shown. |

Expansion rules: the present text explains how, but not where the rules are used, so it is not enough alone. Column fields:
check the default columns in `DirectQueryLoader.js` before the text is final ("only record title" if that is so).

## Phase C. Relationships (d), both repositories

Today: relationship fields can be opened in the tree and fields of the related records selected (`10:r155:14:28`). Not possible:
a relationship type, fields of the relationship record, relationship fields of the other record type. This was not
decided against; the path code simply has no place for them.

- **Path code**, only for geo and time fields: types after the field with dots (commas separate codes in requests):
  `10:r155.3001.3002:14:28`; field of the relationship record as the last part: `10:r155.3001:14:rel11`.
- **Server**: `ExpansionRuleParser::pathToRules` gives the types as `r` in the parent query (the engine already reads it);
  `ExpansionEngine::appendPath` writes the same code back (the services compare them); `MapFieldSelector`, `TimeFieldSelector`
  accept both forms; `MapFeatureService`, `TimeDataService` take the relationship record (the one before the last in the
  chain) as owner for `rel`; export (`ExportRequest`, `KmlExportWriter`) accepts the codes. No new endpoint (plan 28).
- **Client**: `fieldPathCodes.js` (code, label, `relationLinkCode`), `HFieldTree` checkbox **Show relation types** for geo and time:
  relationship branches get *Relationship type* (existing `HValuePicker` + `TermSource`, default any) and *Relationship
  Fields* (RT_RELATION 2-1), and relationship fields of other types that point here are shown.

## Order of work

1. Write `docs/development/43 DONE Query-Source-Default-Fields-Plan.md` from this plan (with Artem's decisions), update
   `current-work.md` and `roadmap.md`. 2. Phase A. 3. Phase B. 4. Phase C. Manuals and localization with each phase.
Commit only when asked.

## Verification

- **Unit tests**: new `defaultSourceFields.test.js` (Person > Place; Person > Life event > Place only with both selected; incoming
  pointer; cycles; different geo and time lists; nothing found). Extend `explorerUiConfig`, `geoFieldSelector`, `querySourceRecord`, `recordEditorHost`, field tree
  tests. `npm test`, including `test/architecture`.
- **Server**: `heurist/tests` script for codes with types and `rel`, and that the old codes give the same result.
- **Browser**, `demo_4` and `osmak_mapping`, Person query with empty fields:
  1. defaults off: Map and Timeline as before; linked on (geographic: Place and Life event, time: Life event):
     places appear on the Map, event dates on the Timeline, no dates of places;
  2. new Query Source: the record has the codes, and a website page shows the same data;
  3. dialog: select one field, the defaults disappear; remove it, they return; old source opened and applied without changes
     is not modified;
  4. Workspace and back: defaults are not stored as selected fields;
  5. after phase C: dates of relationships of one type only.
- Compare the time of `/map` and time requests before and after with Person in `osmak_mapping`, as defaults add linked paths.

## Implementation notes and differences (2026-12-20)

- **Incoming links** (records that point to the record) are followed only from the record itself or after another incoming
  link. After a forward link they lead to records of others: Person > birth place < all events at that place.
- **Server time** with defaults (Place, Life event), 200 persons, one request: `demo_4` map 160-200 → 310-410 ms, time
  190-230 → 420-500 ms (194 persons with data); `osmak_mapping` map 160 → 230-250 ms, time 175-190 → 155-200 ms.
- **Hints** are shown at first; one state for all dialogs in the browser. The geographic fields dialog has its own hint too.
- Codes are added to a new Query Source only for a kind (geographic, time) with *linked records* switched on; otherwise the
  lists stay empty, as before.
- **Relationships**: one parser of the codes, `ExpansionRuleParser::parseFieldPath`, for `/map`, `/time`, export and the
  story map settings. `rel` fields use `ExpansionEngine::relationOccurrences`: the chain ends with the relationship record,
  and relationship records that the user may not see are left out. The codes also work in `/records?fields=`.
- *Relationship type* allows several types. Fields already marked in the branch get the new types at once. Relationship types
  are in the Tree view only; stored codes with them are at the top of the List.
- Thematic maps: `r155` and `r155.3001` count as the same link when values are matched to a place.
- Review 1 (Artem): the summary says *network: …* only when the network has transition or end places or its own symbology;
  the popup of geographic fields is wider (340 → 560 px).
- Test: `heurist/tests/RelationFieldPathTest.php` (digital_harlem, osmak_mapping, demo_4).

## Review 2 (Artem, 2026-12-21)

- **Own fields are always used by default**; the checkbox *Own fields* (key `own`) is removed, an old saved value is ignored.
  With it off and no linked fields the own fields were used all the same: an empty list means "all own fields" everywhere.
- **Linked fields are used in addition to the own fields**, not only when there are none: a person has a birth date and life
  events; and "none" would depend on the structure, so an own location that is mostly empty would hide the linked places.
- **Fields selected in the Query Source replace all defaults.**
- Dialogs: the button *Use own fields* at the left with the names of these fields; it adds them to the selected ones and stays
  visible. The default fields of linked records are a second line, shown while nothing is selected. *Auto select
  Place→Location* stays.
- Field tree: button *Expand tree* / *Collapse tree* next to *List | Tree* (Tree view): branches that lead to a selectable field
  within two links, also of the shown linked-from types.
- "Thumbnail" as a date field of Organisation in `osmak_mapping` is an error of the database: record type 4 has field 9 (*Date*,
  2-9) with this display name.
