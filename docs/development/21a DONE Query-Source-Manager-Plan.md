# 21a Query Source manager and Quick editor

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. The folder tree (§5) is closed: workspaces (plan 21b) show Query Sources as a tree. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

**Status: agreed with Artem 2026-11-30 (§2); phases A-B implemented 2026-11-30 (§6), not committed, explorer, website and reports deployed, no browser check; review 1 (§7, website Filter element) done 2026-11-30, explorer and website deployed; tree presentation deferred (§5); §8 (presentation settings from the modules) implemented 2026-12-17, not committed, no browser check.**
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

**Closed 2026-12-29 (Artem):** workspaces (plan `21b`) show Query Sources as a tree; the notes above only matter for the
conversion of the legacy trees (plan 28 §11.1).

No List / Tree toggle until then.

2026-12-20: shared workspaces (plan `21b`) give an own order and grouping without `sysUGrps`; with its phase E (tree) most of
this section is no longer needed.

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

## 7. Review 1 (Artem, 2026-11-30): Filter element of a website page

1. **One filter only was not visible** (HFilter shows no list for one item; the published Explorer leaves the pane
   out). Now `HFilter.showSingle()`, called by `apps/website/src/siteFilter.js` after render: a parameterized filter shows
   its Filter Form at once (no Close), any other one button that runs it.
2. **Button *Query Source manager* in the Source section** of the Filter element (after *Available filters*,
   `manageSourcesButton` in `apps/website/src/designer/widgetForms.js`): opens the manager of Explorer through the new
   website bridge method `manageQuerySources()` (`ExplorerApplication._websiteBridge`, `docs/integration.md`); when it is
   closed the filters are read again (`clearQueryChoiceCache`) and the lists *Available filters* / *Active on start*
   are updated. Without the bridge method (the designer outside Explorer) there is no button.

Test: `shared/test/hfilter.test.js` (showSingle). Explorer and website deployed, no browser check.

**Fix 2026-11-30 (Artem: the button was not shown):** the button was looked up with `HEditForm.getField` (the field
definition); now `getFieldWidget(...).container`. Also (reports, not this plan): the toolbar button *Template files
without a record* did nothing — `HPresentationList.select` keeps an item already shown (27q3 review 6), so
`ReportManager.toggleUnregistered` (and the redraws after Close of the editor and after a generation) now select with
`force: true`. Explorer, website and reports deployed, no browser check.

**Review 2 (Artem, 2026-11-30): refresh of *Available filters* / *Active on start*.** The refresh after the manager
worked (test `apps/website/test/filterWidgetForm.test.js`), but the website lists show only public Query Sources, and a
new one is not public. Decision: show the non-public ones too, after the others, disabled, mark *not public*, tooltip
"make it public in the Query Source manager" (`CmsDesigner._filterWidgetChoices`: readable sources of scope `user` that
are not in the website list; `openFilterWidgetForm` option `privateChoices`); a stored one stays choosable (to be
removed) with the mark. `HEditForm.updateField` keeps `marks`, `disabled` and `title` of terms (they were lost: the
[filter] marks after a refresh).

**Button rows (Artem, 2026-11-30):** the buttons under the inputs of the element forms are one form-layout row with an
empty label (`fieldButtonRow` in `apps/website/src/designer/widgetForms.js`, class `h-cms-form-buttons`, buttons
`margin-left: 20px`): *Query Source manager* after *Available filters*, *Edit story map / Edit crosstab* and *Refresh*
after the presentation field (`preset`; before they were at the end of the form). Website deployed, no browser check.

## Addition 2026-12-14: Save selection / collection as Query Source (Artem, item 2)

The Data module's *Selected* menu (list views and Table view) has *Save selection as Query Source* and, with the
collection items, *Save collection as Query Source*. They open the Quick editor of a new Query Source with the name
("Selected records (N)" / "My collection (N)") and the query `[{"ids":"…"}]` filled in
(`RecordEditorHost.quickEditQuerySource(0, {values})`, `ExplorerApplication.saveSelectionAsSource`); after Save the
Query Source lists are loaded again. Bridge method `saveSelectionAsSource` (IframeModuleAdapter, only when Explorer has
the host action); Data module: `HeuristDataHostAdapter.supportsSaveSelection()`, engine option `selectionSaveEnabled`
(a host that can edit and has the method). The items are hidden in the record manager and in the legacy wrapper (no
option / no method). An empty selection or collection: the item is disabled.

Fix 2026-12-14: the IDs did not reach the Quick editor - `HRecordEditor.open()` returned before the first values with
a host structure (`options.structure`, the Quick editor). Now `_setFirstValues()` runs in both paths. Test in
`shared/test/recordEditor.test.js`.

## Addition 2026-12-14 (2): the Query Source editor uses the Quick editor (Artem, item 3)

- **No inline settings.** The presentation settings of the Query Source editor (`.h-qse-advanced`: Expansion rules,
  Geographic, Time, Column fields, Title) and the More/Less button are hidden: they confused users. The code is kept
  behind the editor option `advanced` (default false; Explorer does not set it).
- **Record type change without warning.** A query of another record type detaches from the Query Source at once
  (reference `query:draft`; title, rules and presentation cleared; a Filter Form that came with the new query kept);
  the dialog "Changing the record type will clear…" is removed.
- **Save / Update opens the Quick editor** (decided at review of the plan: no separate pen button). The inline Save
  button keeps its icon and hint (*Update Source* / *Save as Source*); caption **Update** while attached, **Save**
  when detached. `DataSourceActions` option `onEditSource` → `ExplorerApplication.editCurrentQuerySource(draft)`:
  attached - the Quick editor of that record with the current filter put in (`DT_QUERY_STRING`, `DT_FILTER_FORM`;
  new HRecordEditor option `changes`, only values that differ from the stored ones, so an unchanged filter leaves the
  record unchanged); detached - a new Query Source with name, filter, Filter Form and expansion rules filled in. After
  Save the editor is attached to the record (`_querySourceSaved`, shared with `_saveQuerySourceDraft`), the lists load
  again; a filter changed in the Quick editor runs. The unsaved-changes dialog still saves directly.
- **Read-only Query Source name** (`.h-qse-source-title`, bookmark icon): shown while the editor is attached to a saved
  Query Source (chosen in a list or a module, or just saved), hidden after Clear and a record type change. Vertical
  layout: a full-width line above the query (p2 is a narrow column beside the query in a wide pane); horizontal: the
  first line of p2, above the buttons (`_fitHorizontal` counts its height).
- Tour: steps *Geographic, time and column fields* and *Expansion rules* removed; getting started and the user manual
  (eng) describe Save / Update and the name.

Tests: `apps/explorer/test/querySourceUpdate.test.js` (new), `querySourceEditorApply.test.js`,
`querySourcePanel.test.js`, `shared/test/recordEditor.test.js`. Explorer deployed, not committed, no browser check.

**Review 1 (Artem, 2026-12-14):**
- Explorer configuration, Interface, after *Advanced UI*: **Inline Query Source editor** (default off; hidden while
  Advanced UI is off, and the simplified interface never has it). On: the inline presentation settings and More/Less
  come back, the read-only name is hidden (the Title input has it) and Save / Update saves the inline values directly
  as before. Applied at once (`QuerySourcePanel.setAdvanced`), no reload. UI config key `inlineSourceEditor`;
  `ExplorerApplication.isInlineSourceEditor()`; `DataSourceActions` option `canEditSource`.
- The Quick editor focuses the name field ("Title for query data source"); for a new Query Source its suggested name is
  selected, so typing replaces it (HRecordEditor options `focusField`, `selectFocused`; `HEditField.focus({select})`).
- Save of the Quick editor was disabled after Update put the current filter in: values set by `setValue` do not send
  `h-input-change`. `_setFirstValues()` now syncs the footer buttons, so changed values (or a new record's values)
  can be saved at once.
Tests pass; Explorer deployed, not committed, no browser check.

**Review 2 (Artem, 2026-12-16):** without *Inline Query Source editor* another source replaces the changed draft without
the question "This Query Source has unsaved changes": the changes are dropped (`ExplorerApplication.activateDataSource`).
With the inline editor it still asks. Not committed.

## 8. Presentation settings of the current Query Source from the modules (Artem, item 15, 2026-12-17)

The inline Query Source editor is off by default, so the settings are edited where they are used.

- **Buttons.** Data and Graph: the present pen *Edit expansion rules*. Map and Timeline, Workspace document: a new pen on
  the row of the **current** Query Source (also when it is a Workspace row; also empty or with an error) opens
  *Geographic fields* / *Time fields*. No pen on a published page.
- **Apply** changes the active DataSource and the draft of the Query Source editor; only the module of that kind (and
  Export) gets it: `ExplorerApplication.editSourceFields(kind)`, `applySourceFields`, `SyncEngine.setPresentation`.
- **Apply and Save** (a saved Query Source, a user who can save; only in the dialogs opened from the modules): PATCH of
  the record with all settings changed and not saved yet (rules, geographic fields with network, time fields), never
  name, query or Filter Form (`settingsDetails`, `_saveSettings`). A query changed in the editor stays an unsaved change.
- **Difference from the plan:** a setting that was not changed since the source was opened is not written. A source
  opened from the history (also at start) has the settings of that time, which can be older than the record.
- Rules added by Quick / Smart expansion are changed rules too, so *Apply and Save* writes them.
- **Save / Update** of the Query Source editor: the Quick editor gets the changed settings (a new source: all settings);
  it has new fields *loading by extent* and the zoom limits.
- Corrections: Map takes changed geographic fields of a Workspace source; *Show data* of a module does not bring older
  settings back; a Filter Form that is open uses the changed settings at its next search.

**Review 1 (Artem, 2026-12-17):** after Save in the Quick editor only a changed query or Filter Form was shown; changed
expansion rules, geographic, time and column fields were saved but not given to the modules. Now the modules get them
without a new search (`_adoptSavedSettings`). The pen in the list of Query Sources does the same for the current source (also
a new search when its query changed), except when the editor has unsaved changes.

**Review 3 (Artem, 2026-12-19):** the Quick editor does not show *Load by map extent* and the zoom
limits. They were shown since 2026-12-17 only because a setting given by the Query Source editor needs its field
in the form. They are in the form still, but hidden (field `managed`); the dialog *Geographic fields* of the Quick editor has
loading by extent and the zoom limits. *Date fields for timeline* stays (decision 1 of §2).

**Review 2 (Artem, item 21e, 2026-12-18):** the Table view of the Data module has the button *Column fields* after the View
selector: the same dialog as in the Query Source editor, *Apply* and *Apply and Save* as above
(`editSourceFields('data')`). `data` is now one of `SETTING_KINDS`, so changed columns not saved yet are also written by
*Apply and Save* of the other dialogs and given to the Quick editor. Of several Data modules only the one that shows the
active DataSource has the button (`canEditSourceFields(kind, moduleId)`).

Tests: `apps/explorer/test/sourceSettings.test.js`, `sourceFieldsButton.test.js` (map, timeline), `dynamicDocument.test.js`.
