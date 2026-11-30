# 21a Query Source manager and Quick editor

**Status: agreed with Artem 2026-11-30 (§2); phases A-B implemented 2026-11-30 (§6), not committed, explorer, website and reports deployed, no browser check; tree presentation deferred (§5).**
Roadmap stage A row *Saved filters manager*. Builds on `21 DONE Record-Manager-and-Pointer-Modes-Plan.md` (HRecordManager,
built-in filter forms) and `14 DONE Record-Editing-Plan.md` (Query Sources in HRecordEditor).

## 1. Context

Query Sources (records of RT_QUERY_SOURCE 3-1021) are listed in Explorer's *Query Sources* list (grouped by owner) and
edited one at a time: the pen opens the full HRecordEditor. There is no manager like the one of registered files, no
filter by kind of source and no quick way to add a source. Artem's item "4. QS manager" (2026-11-30):

- a) the same HRecordManager as for the other system record types (files);
- b) filter form: Name, Owner (group), Parameterized Y|N, Geo enabled Y|N, Time enabled Y|N, Expansion rules Y|N;
- c) HRecordList `nativeControls.showOwner` and `nativeControls.sort` on (as the file manager);
- d) action buttons on each item: open the Filter Builder at once (fa-sliders), full HRecordEditor (fa-pen), delete;
- e) Query Source list: i) no fa-database icon; ii) a kind filter beside the search input; iii) header buttons Add new
  Query Source (fa-circle-plus), Query Source manager, List / Tree toggle; iv) list and tree presentation; v) smaller pen;
- f) folder tree as the legacy saved filter tree (`sysUGrps.ugr_NavigationTree`).

## 2. Decisions (Artem, 2026-11-30)

1. **Main UI list: Add and pen open the Quick editor** = HRecordEditor in a popup with a short structure (only the
   essential fields: name, query, expansion rules, geo fields, time fields, column fields). No new widget; the special
   editors of RecordEditorHost do the work. Button *Full editor* opens the complete record.
2. **Query Source manager: fa-sliders = Filter Builder at once** (saves query + filter form), **fa-pen = full
   HRecordEditor**, trash = delete. *Add* in the manager = full editor.
3. **Only Query Source records.** Legacy saved filters (`/sys/filter`, read only) join after 28b (plan 28 §11.1).
4. **Tree presentation deferred** until all system record types are converted to their own pair `sysRecords` /
   `sysRecDetails` (plan 28). Folders are per user and per group and are kept with the user / group records (§5).

## 3. Phase A — Query Source list and Quick editor

`apps/explorer/src/ui/ExplorerControlPanel.js` (+ css):

1. No fa-database icon in the rows (`_querySourceRow`).
2. Smaller pen in Query Source rows (`--h-font-size-small`); the saved filter rows keep theirs.
3. Kind filter beside the search input: multiselect *Parameterized, Expansion rules, Geo, Time*; nothing checked = all,
   a source is shown when it has every checked kind. `QuerySourceManager` reads DT_GEO_FIELDS and DT_TIMELINE_FIELDS
   too (`hasGeo`, `hasTime`).
4. Header buttons before Close (docked and flyout header): *Add new Query Source* (fa-circle-plus, Quick editor) and
   *Query Source manager*.
5. Quick editor `RecordEditorHost.quickEditQuerySource(id | 0)`: saves only its fields (PATCH), so the other fields of
   the record are kept.

## 4. Phase B — Query Source manager

1. Built-in filter `querySourceFilter(dbdefs)` (`shared/src/data/recordManagerFilters.js`): Name `{title}`, Owner
   `{owner}`, Yes | No on `f:<field>` with `-NULL` (has a value) / `NULL` (none) for DT_FILTER_FORM (parameterized),
   DT_GEO_FIELDS, DT_TIMELINE_FIELDS, DT_EXPANSION_RULES.
2. `RecordEditorHost.manageQuerySources()` on `browseRecords` (as `manageFiles`): list controls Sort and Show owners,
   row tool fa-sliders, edit = full editor, delete.
3. Opened from the Options menu (*Manage query sources*) and the header button of the list.

## 5. Deferred — tree presentation (e-iv, f)

Waits for the conversion of all system record types to `sysRecords` / `sysRecDetails` (plan 28 §7, stage C 28b; task
in plan 28 §11). Notes from 2026-11-30:

- folders are per user and per group, kept with the user / group records;
- legacy `ugr_NavigationTree` (MEDIUMTEXT): a group row holds one Fancytree root object, a user row a fragment
  `"bookmark":{..},"all":{..}`; leaf keys are svs_IDs; legacy `svsSaveTreeData`
  (`hserv/structure/dbsSavedSearches.php`) overwrites the whole column;
- Everyone (owner 0) has no `sysUGrps` row: where its tree is kept is still to decide;
- the 28b saved filter conversion can carry the legacy trees over;
- client parts to reuse: `shared/src/widgets/tree/HTree.js` (drag and drop, tools), `shared/src/utils/ownerSections.js`.

No List / Tree toggle until then.

## 6. Implementation notes (2026-11-30)

**Phase A**
- `ExplorerControlPanel`: rows without the database icon; pen `--h-font-size-small` (Query Source rows only); kind filter =
  `createHInput('enum', {multiple: true})` (the shared picker, no new control) with *Parameterized, Expansion rules, Geo
  enabled, Time enabled*, button text *All kinds*; header buttons `_querySourceHeaderActions()` (Add `fa-circle-plus`,
  manager `fa-table-list`), only for users who can edit Query Sources; the flyout got a slot `flyoutExtra`
  (`_showToolPanel` option `headerActions`), a docked list an `actions()` in `DOCKED_LISTS`.
- `QuerySourceManager`: reads DT_GEO_FIELDS and DT_TIMELINE_FIELDS (`hasGeo`, `hasTime`), `list({kinds})`.
- Quick editor `RecordEditorHost.quickEditQuerySource(id)` (Explorer `quickEditQuerySource`): HRecordEditor option
  `structure` = `quickEditStructure` (`apps/explorer/src/core/querySourceRecord.js`): one group with name, query,
  filter form (hidden), expansion rules, geo fields, geo output mode (hidden), time fields, column fields, then the
  other required fields; `summary: false` (owner and visibility above the form), no Structure pane, no New / Dupe.
  **Deviation:** the save stays the editor's PUT — `buildRecordBody` already sends the stored values of the fields that
  are not in the structure, so nothing is lost; no PATCH needed. *Full editor*: new HRecordEditor option
  `footerActions` and method `confirmLeave` (save / don't save / cancel), then the full editor of the record (or a new
  record when the new one was not saved). `open()` of the host takes `editorOptions` and `title`.

**Phase B**
- `querySourceFilter(dbdefs)` (`shared/src/data/recordManagerFilters.js`): Name `{title}`, Owner `{owner}` (user / group
  list of the form), Yes / No = `-NULL` / `NULL` on `f:<field>`. The Yes / No lists are the filter's `choices`;
  HRecordManager gives them to HFilterForm through `valueSourceFactory` (StaticSource), so the stored filter form
  format is not changed.
- `RecordEditorHost.manageQuerySources()` (Explorer `manageQuerySources`, Options menu *Manage query sources* and the
  list header button): list controls Sort and Show owners; row tool fa-sliders = Filter Builder, saved by PATCH of
  query + filter form; pen = full editor; trash = delete with a question, and a second question when other records
  refer to the source (`force`); Add = full editor (the manager's Add bar).
- HRecordManager: `deleteRecord` returning `true` reloads the list; `recordTools(record, {reload})`.

**Tests:** `shared/test/recordManager.test.js` (Query Source filter), `apps/explorer/test/querySourceManager.test.js`
(kinds), `querySourceRecord.test.js` (Quick editor structure), Options menu list in `explorerPaneToolbar.test.js`;
`npm test` 2005 pass. Localization texts in eng + fre.

**Next:** browser check (§3, §4). Website and reports bundles deployed too (shared HRecordManager / HRecordEditor changed,
compatible).
