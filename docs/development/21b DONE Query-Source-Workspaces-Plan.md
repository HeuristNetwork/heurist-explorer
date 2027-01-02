# 21b Query Source workspaces (item 24)

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. *Edit order* in the docked list is in `ideas.md`. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

**Status: agreed with Artem 2026-12-20; phases A-D implemented 2026-12-20 (see *Implementation notes*), not committed, explorer and website deployed; Explorer checked in a browser without a login with a simulated workspace; editor, manager and website page not checked live, because the term 2-10648 was not in the test databases then; review 1 (2026-12-20, see below) done, explorer, website and map deployed; review 2 and phase E (tree) done 2026-12-20, explorer and website deployed; reviews 3 to 5 (2026-12-21, see the end) done.**

## Context

Users want to group and order Query Sources (QS) their own way. A folder tree per user group (21a §5) is deferred to 28b, because it needs the `sysUGrps` table. This plan uses ordinary records instead: a **Workspace** = a Presentation set (2-1112) of a new kind, with a chosen list of QS and how to show it. Explorer and website pages show it with the same widget, `HFilter`. No new table, endpoint or input control.

## Decisions (Artem, 2026-12-20)

1. **Map and Timeline** always use the per-browser set ("Selected"), as now. A saved workspace is only a list; action *Copy to Selected* puts its sources on the map.
2. A workspace contains **Query Sources only**. A website Filter element with its own list still accepts saved filters.
3. The toolbar button **Workspace stays as a shortcut**: it opens the Query Sources panel with *Selected* chosen. **Changed 2027-01-02 (Artem):** it opens the list of workspaces; a second click closes it. *Selected* is one click further.
4. **Active on start**: in Explorer it runs when the user chooses the workspace; at start of Explorer the last workspace is only shown and the last query is restored as now. On a website it runs when the page opens, as now.

From the request: tree view is a later phase; removed QS are ignored; *All Query Sources* is built in and always complete.

## Term (given by Artem, 2026-12-20)

**Workspace** = **2-10648**, a kind of Presentation Type (2-1203) → constant `TRM_PRESENTATION_WORKSPACE`. First check that the test database `osmak_mapping` has the term (definitions snapshot). Without the term in a database, Explorer shows only the two built-in workspaces and no Add button.

## Data format

Presentation set: Name = DT_NAME (with translations), kind = Workspace, owner and visibility of the record as usual. DT_CONFIGURATION (2-1187):

```json
{"items": [{"kind": "source", "id": 12, "title": "Towns"}], "mode": "list", "group": false,
 "search": true, "active": "source:12", "groups": {"5": "Historians"}}
```

- `items`, `active`, `mode`: the format of `cmsFilterWidget.js`, so one normalizer serves both. The order of `items` is the order shown.
- `mode`: `buttons | list | select`; `tree` (Phase E).
- `groups`: owner names, written at save. Website visitors cannot read user groups, so captions come from here.
- `title` is a fallback; the current name of the QS is shown.

| Workspace | Content | Remove items | Stored |
|---|---|---|---|
| All Query Sources | all QS the user can read, grouped by owner, search on top | no | built in |
| Selected | per-browser set (`ExplorerWorkspace`) | yes | browser, as now |
| ───── saved ones | `items` of the record | in the editor | 2-1112 record |

## Phase A — definitions, server, shared model

- `heurist/srv/Definitions/SystemConstants.php`: `'TRM_PRESENTATION_WORKSPACE' => array('trm', '2-10648')`.
- `heurist/srv/Presentations/PresentationEntityHandler.php`: kind `workspace`; check of its configuration in a small `WorkspaceSettings::problems()` (as `CrosstabSettings`); `configurationUses()` also checks elements of type `filter`. Delete of a workspace used by a page is then refused as for crosstabs.
- `shared/src/widgets/presentation/presentationKinds.js`: kind `workspace`, not in `PAGE_KINDS`.
- New `shared/src/data/workspaces.js`: `workspaceSettings()` (normalize; extends `cmsFilterWidgetSettings`), `storedWorkspace()`, `listWorkspaces({apiClient, dbdefs})`, `loadWorkspace(id)`.
- `shared/src/site/cmsFilterWidget.js`: `querySourceNames` also returns the owner and which ids were found. Missing or unreadable sources are left out; an `active` one that is missing becomes none.

## Phase B — HFilter

`shared/src/widgets/filter/HFilter.js` + css; all new options are off by default, so present pages do not change.

- `group`: sections by owner (`<details>`, accordion), for buttons and list; `<optgroup>` for select. Reuse `ownerSections()` with a new option to keep the given order inside a section (now it sorts by title).
- `search`: input above the list, filters by title, opens sections with matches. With select it is not offered.
- Hooks for Explorer: `onSelect(item)` (Explorer runs the source itself and shows its Filter Form in the dock), `renderItem(item)` (row with star, marks, pen), `collapsed` (remembered sections).
- `setItems()`, to refresh the list without building the widget again.

## Phase C — Explorer

**Panel Query Sources** (`apps/explorer/src/ui/ExplorerControlPanel.js`, both docked and popup)
- `_buildQuerySourcesPanel` uses `HFilter` for every workspace. *All Query Sources* keeps everything it has now: kind filter, stars, marks, pens, accordions.
- New header icon button **Workspaces** in `h-explorer-tool-panel-actions`. It replaces the list in the panel with the list of workspaces (chosen over a dropdown: it has room for pens and buttons, and works the same docked and as popup). A second click goes back.
- List of workspaces: *All Query Sources*, *Selected (n)*, separation line, saved ones by name. Saved rows have a pen (editor) and *Copy to Selected*. Toolbar: **Add new workspace**, **Workspace manager** (only for users who can edit).
- The panel title shows the name of the current workspace. It is remembered per database in the browser; if it was deleted, *All Query Sources* is shown.
- *Selected*: present rows with remove, plus header actions **Save as workspace** and **Clear**. `_buildWorkspacePanel` is removed; button, docked list and `openWorkspace()` open this panel with *Selected*.

**Convert**: *Save as workspace* opens the editor filled with the selected QS. After Save it asks whether to clear *Selected* (default No, because clearing also removes the layers from Map and Timeline).

**Workspace editor**: new `apps/explorer/src/workspaces/WorkspaceEditor.js` = `openEditFormDialog` with existing inputs:
1. Name; owner and visibility as in the other presentation editors.
2. Query Sources: the QS value picker (`listQueryChoices`, sources only), and buttons *Query Source manager* (`browseRecords`, `select_multi`) and *Add from Selected*. The chosen ones are in an `HTree`, flat: drag to order, trash to remove (as the manual order in `StoryMapTool`).
3. Show as (Buttons, List, Select), Group by user groups, Search above the list.
4. Active on start: one of the chosen QS.

With grouping on, the order applies inside each group. Save through `RecordEditClient` (POST / PATCH on `/presentation/{id}`). A message tells when the workspace is public but some of its QS are not.

**Workspace manager**: `RecordEditorHost.manageWorkspaces()`, a copy of the pattern of `manageQuerySources()` (HRecordManager, filter by name and owner, Sort, Show owners). Pen and Add open the Workspace editor, trash deletes. Also in the Options menu.

**Application** (`ExplorerApplication.js`): `workspaces` list, `chooseWorkspace(key)`, `saveWorkspace()`, `copyWorkspaceToSelected()`. `ExplorerWorkspace` keeps its storage format; the map sync is not changed.

## Phase D — website Filter element

- `openFilterWidgetForm` (`apps/website/src/designer/widgetForms.js`): first field **Source**: *Own list* (as now) or *Workspace* (list of public workspaces; not public ones disabled with the mark, as QS). Own list gets *Group by user groups* and *Search above the list* too. With a workspace the other fields are hidden, as the record defines them.
- Buttons **Edit workspace** and **Refresh** by the existing `fieldButtonRow`; website bridge method `openWorkspaceEditor(id)` beside `manageQuerySources`.
- Settings: `{"preset": <id>}`. The key `preset` is what the server already searches for "used by pages".
- `apps/website/src/siteFilter.js`: with `preset`, read the workspace when the page opens, so later changes of the workspace appear on the page. A workspace that cannot be read: empty for visitors, a note in the designer.
- Server: check that `CmsValidator.php` and `CmsRecordReferences.php` accept `preset` in a filter element, and extend them if not.

## Phase E — tree (done 2026-12-20, see *Phase E* at the end)

`mode: "tree"`: `items` may contain `{"folder": "Name", "children": [...]}`. The same `HTree` in the editor then allows drop *inside* and gets *Add folder*; HFilter shows it with `HTree` (collapsible). Tree and grouping by user groups exclude each other. 21a §5 gets a note that this replaces most of the need for per-group trees.

## Documentation

First step of the work: this plan as `docs/development/21b DONE Query-Source-Workspaces-Plan.md`. Then `roadmap.md`, `current-work.md`, `docs/integration.md` (bridge method), `heurist-openapi.yaml` (the new kind), user manuals of Explorer and website editor (eng, fre), localization eng + fre.

## Verification

- **Tests**: `shared/test/hfilter.test.js` (group, search, hooks, old defaults unchanged), new `workspaces.test.js` (normalize, missing source, missing active), `explorerDockedLists`, `explorerWorkspace`, new `workspaceEditor.test.js`, website `siteFilter` and `filterWidgetForm`; `npm test`. Server: `php tests/PresentationEntityTest.php` (kind, bad configuration, delete refused when a page uses it).
- **Browser, `osmak_mapping`, logged in**:
  1. *All Query Sources* looks and works as today, docked and popup.
  2. Add two QS to *Selected*, *Save as workspace*, reorder, set an active one, Save. Choose it: order is right and the active one runs; Map layers do not change.
  3. *Copy to Selected*: the sources appear as layers on Map and Timeline.
  4. Delete one of its QS: the workspace opens without it and without an error.
  5. Reload Explorer: same workspace shown, last query restored.
  6. Website page with a Filter element on this workspace, as a visitor: group names, search and Active on start work; non-public QS are not shown.
- Build and deploy explorer and website. Commit only when asked.

## Implementation notes (2026-12-20)

Differences from the plan:

- **No `groups` in the configuration.** `/records` gives `rec_OwnerName` to visitors too, so the group captions are always the
  current ones.
- **Owner and visibility** are changed with *Properties* in the Workspace manager, not in the editor. A new workspace is public,
  as the other Presentation sets.
- ***Selected* keeps its own panel** (`_buildWorkspacePanel`: rows with remove), it is not shown by HFilter.
- `HRecordManager` has a new option `baseQuery`: constant conditions, the filter form stays.
- The website form has also the button *New workspace*.
- The website Filter element with an own list now leaves out Query Sources that were deleted or that the visitor cannot read.

Server: `srv/Presentations/WorkspaceSettings.php` checks the configuration; a workspace used by a website page cannot be deleted
(`CmsRecordReferences` knows `settings.preset` of a filter element).

**Term 2-10648** is not in `osmak_mapping` nor in `Demo_Presentation` (2026-12-20). Without it Explorer shows only *All Query
Sources* and *Selected*.

## Review 1 (Artem, 2026-12-20)

The term 2-10648 is now in `demo_4`.

1. **Icons:** trash = a record is deleted without recovery, cross = an item is taken off a list (rule in `CLAUDE.md`). The list of
   the Workspace editor has crosses. Also changed to crosses in the website editor: *Remove* in the page tree, *Delete preset*
   and *Remove all* in the styles (only the draft changes until Save). *Remove the image* of a file input keeps the trash: the
   image is deleted on the server at once.
2. **Editor:** no value picker of Query Sources any more. Label *Query Sources*, buttons *Select Query Sources* (the record
   manager, before *Query Source manager*), *Clear all*, *Add from Selected*, then the list.
3. **Hint under the list:** "Query Sources will be visible for: everyone (3); logged-in users (1: ...); Historians (2: ...)". It
   replaces the message after saving (`visibilityHint`; *viewable* records limited to some groups are counted as logged-in users).
4. **Search and filter above the list:** the search and the filter by kind of *All Query Sources*, now part of HFilter
   (`kindFilter`; kinds in `shared/src/data/querySourceKinds.js`), also on website pages. An own list of a page with saved filters
   has only the search: the kind of a saved filter is not known.
5. **Copy to Selected adds hidden layers** to Map and Timeline. Nothing is loaded for them: only the definition of each Query
   Source is read, once. The layers are shown when the source is run the first time, or when the user switches one on.
   `ExplorerWorkspace`: `add(..., {hidden})`, `reveal()`, the visibility of the timeline band is kept too. Map does not send the
   opacity it got from Explorer back any more (it made one synchronisation per layer).

## Review 2 (Artem, 2026-12-20)

1. **Icons:** Query Sources have `fa-filter` everywhere (it was `fa-database`), the same icon as *Filters*. The switch in the
   panel header shows where it goes: `fa-object-group` *Workspace*, `fa-filter` *Query Sources*.
2. The list of workspaces has no icons. Each list (Filters, Entities, Sources, Favorites, History, Workspace) has the icon of
   its toolbar button before its title, docked and as a popup.
3. *Add / Remove* of the editor: hint 'Add/remove this saved Query Source to Workspace "Selected"'.
4. ***Add new Query Source*** also for *Selected* and saved workspaces: the new one is added at the end of that workspace
   (`quickEditQuerySource(0, {addTo})`).
5. Smaller cross in the list of *Selected* (and Favorites: the same class).
6. The title of the list of *Selected* is "Selected" (it was "Selected Query Sources", too long for the panel).

## Phase E: folders (2026-12-20)

- **Format:** `items` with `{"folder": "Name", "children": [...]}`, folders in folders allowed. `workspaceSettings()` gives `items`
  (all sources flat, in the order shown) and `tree` (with the folders), so everything that only needs the sources is unchanged.
  Folder functions: `shared/src/data/workspaceTree.js`. The server checks folders too (`WorkspaceSettings`).
- **Editor:** *Show as* has *Tree*; button *Add folder* (it switches to *Tree*). Drag before, after or into a folder. A folder has a
  pen (also double click) and a cross: the folder goes, its Query Sources stay in its place. New sources and folders go into the selected
  folder, else to the end. The folders are kept when another presentation is chosen. *Group by user groups* is not offered for a tree.
- **HFilter** mode `tree`: collapsible folders with the number of sources, in Explorer and on website pages. Drawn with the sections of the
  list (`<details>`), not with `HTree` as planned: the rows of Explorer (star, marks, pen) stay the same. Folders without
  sources that the user can see are left out. A search or a kind opens the folders.
- The own list of a website Filter element has no folders; use a workspace.
- Checked in a browser without a login with a simulated workspace (list, search, editor, drag, *Add folder*); saving and a website page not checked live.

**Editing in the docked list of Explorer itself** (deferred, Artem 2026-12-20; proposal: button *Edit order* in the panel header, with Save and Cancel): the list of the editor is a separate widget,
`WorkspaceTreeEditor`, which can be used there. Still needed: an edit mode of the panel, saving of each change, rights on the
record, and a check that nobody else changed the workspace meanwhile.

## Review 3 (2026-12-21): list by owner, edit rights

Agreed with Artem:

- **Owner and visibility stay as they are**: a new workspace belongs to the current user and is public; no ownership form in the
  Workspace editor (*Properties* in the Workspace manager). A workspace that is not public does not work in the website Filter
  for visitors: the page reads it as the visitor.
- **The list in Explorer** has all workspaces the user can read: sections Mine, the user's groups, Website filters, Everyone (as
  the Query Sources list), then one section *Other users* with the owner name in the row. A plain list for a guest, and when all
  are the user's own. `WorkspaceManager.sections`; `listWorkspaces` gives `ownerGroupId`, `ownerName`.
- **The pen** (and *Add new Query Source* above an open workspace) only with edit rights: `ExplorerApplication.canEditWorkspace`,
  by the owner as `editableIds` on the server. Extra edit groups of a record (hidden in our editor) are not considered.
  *Copy to Selected* is on every workspace. The Workspace manager and the website designer still show their pen on all; the
  editor then refuses at once with a message, not on Save.
- The French Explorer manual has no section *Workspace*, so only the English one is changed.

## Review 4 (2026-12-21, Artem)

- **Editor**: *Clear all* asks first. The folders are kept with every *Show as* (since phase E). Sources that were deleted or that
  the user cannot read are taken off the list when the editor opens, with a line that names them; stored with Save.
  A small *+* before each item adds a folder before it; *Add folder* adds it before the selected item, or on top
  (`insertNodes`). The list keeps its scroll position after a drop (`HTree._draw`).
- **Managers**: *Everyone* in the owner list of the filter form (`UserGroupSource`, option `everyone`), also in Filter Forms, the
  Filter Builder and the inline helper.
- **Query Sources list**: search and filter by kind in one line, also in a narrow pane.
- **Workspaces of other users are not listed** (replaces the section *Other users* of review 3): the list is a personal setting.
  Switched off by `SHOW_OTHER_USERS` in `WorkspaceManager.js`, the code stays. A guest sees those of Everyone and Website filters.
- **Same names**: a warning below the name input while typing (`sameNameWarning.js`), for Query Sources (quick and full editor)
  and workspaces. Chosen instead of a question on Save: it is seen in time and needs no extra click. Only the loaded list is
  checked; it does not prevent the save.
- ***Selected*** has the rows of *All Query Sources* (star, marks, pen) and a cross, without sections by owner. At most 21
  entries (`SELECTED_LIMIT`); *Copy to Selected* adds the first ones that fit and tells how many were not added.
- **Search and filter** of a workspace are shown only above more than 12 sources (`WORKSPACE_SEARCH_MIN`), in Explorer and on
  website pages; the same for *Selected*.

## Review 5 (2026-12-21, Artem)

- The *+* (folder before an item) is shown on mouse over and on the selected item, as the cross; hidden it keeps its place.
- **A new Query Source goes to the current workspace** (the one chosen in the Query Sources list): Save of the query editor, the
  inline editor, and Save selection / collection as Query Source, as *Add new Query Source* already did
  (`_addToCurrentWorkspace`). With *All Query Sources*, and after an update, nothing is added. If it cannot be added, it stays saved.
- *Add new Query Source* is always above a saved workspace; for a workspace that the user cannot change (Website filters without
  membership) the new one is only saved. *Add* in the Query Source manager does not add to a workspace.

## Change 2027-01-02 (Artem, item 11)

- The current workspace is no longer marked in the list of workspaces: the bold row with a background looked like a header or
  separator. Tests pass; built, not deployed, not committed, no browser check.
