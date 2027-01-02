# Current work

Status of the open development plans: what is done, committed, checked in a browser, and what comes next. Moved from
`CLAUDE.md` on 2026-11-18. The Status line at the top of each plan in this folder is the source; update both when a plan
changes. Newest first.

**2027-01-02: Stroke opacity and selection colour of icon markers** (Artem, item 12; plan 17, Change 2027-01-02): font,
record type and image markers follow *Stroke opacity* and *Select symbology*. Built, checked in headless Edge, not deployed, not committed.

**2027-01-02: The current workspace is not marked in the list of workspaces** (Artem, item 11; plan 21b, Change 2027-01-02).
Explorer built, not deployed, not committed, no browser check.

**2027-01-02: Show raw of Mapping location fields shows the field paths only** (Artem, item 10; `27q4` §24.4): no JSON of the
network. Tests pass; explorer and website built, not deployed, not committed, no browser check.

**2027-01-02: Common symbology, styles of geographic fields in the legend, Show in legend** (Artem, item 9; `27q4` §24.5,
plan 17 Change 2027-01-02): one *Common symbology* for all places and lines, *Individual symbology* on request; the Map
legend lists the styles of the Query Source; the ranges of thematic maps are listed only with *Show in legend* (off in
existing maps). Tests pass, checked in headless Edge; explorer, map, website built; not deployed, not committed. Deploy
needs the server file `srv/Presentations/StoryMapSettings.php` too.

**2026-12-31: Plan 44 Story map, Map and Timeline on website pages** (Artem's 13 tasks, graded): phases A-D implemented: story
navigation on a page, story band in every map document, controls locked during a story, *Filter by the timeline* off / reset /
permanent, map document options and sync of the timeline, current result over a map document, compact mode (*Merge close
items*); large timelines are much faster. Tests pass, checked in headless Edge with `demo_4`; built, not deployed, not
committed. Next: check by Artem. Deferred items 2.2, 2.3, 2.5 are in `ideas.md`.

**2026-12-29: stage A is finished except plan 41.** Plans 03a, 21a, 21b, 27n2, 27q4, 27q5, 42 and 43 are DONE: committed (explorer
`b731490`, heurist `2491dc543`), deployed locally, checked by Artem in the browser. **The notes *not committed*, *not deployed*
and *no browser check* in the entries of 2026-12-28 and earlier are out of date.** Open: the content of the demo website
in `demo_4` (Artem) and its upload to the server (plan `41` §15). Next: plan 35 srv bootstrap and authorisation (5 January).
Open items: `leftovers 24, 27-34.md`; ideas without a date: `ideas.md`; new dates: `roadmap.md`.

**2026-12-28: Story map, several begin polylines alone are separate lines** (Artem, record 13518; `27q4` §35). Tests pass;
not built, not committed, no browser check.

**2026-12-28: Story places editor, places dragged between Begin / Transition / End** (Artem; `27q5` §17). Tests pass; not
built, not committed, no browser check.

**2027-01-01: Query Sources of the page "Explore"** (Artem; plan `41` §19): 11 sources with Filter Forms in the workspace *Explore page*
(14245), written and checked in Edge. Fault corrected in `resolveQueryParameters`:
an empty list with several values of terms was sent as a condition. Open: deploy of the explorer and website builds.

**2027-01-01: page "Layout" of the demo website** (Artem; plan `41` §18): page 14233 written and checked in Edge; two program faults
(vertical tabs of Record cards, panel width on narrow screens) corrected, limit 7500 set on page 12854..

**2027-01-01: "What to look at" popup on the demo pages** (Artem; plan `41` §17, `27o` §10): popups can open at the first visit; pages written,
website build not deployed, nothing committed.

**2027-01-01: Charts page** (Artem; plan `41` §16): accordion by dataset, migration added, first crosstab with pages
(14232) in `demo_4`; checked in headless Edge.

**2026-12-24: Website page modules: Map, Timeline, Graph** (Artem; plan `41` §14, page *Life paths* 12852/12859):
the Map of a page takes the place fields and connections of the page search (it got only the query); the Timeline zooms to
every new result with *Zoom to extent*; Graph option *Expand to the deepest level* (website / publication, on by default).
Tests pass; map / timeline / graph / website deployed, checked in headless Edge; not committed.

**2026-12-24: Animation and styles dialog shows all fields** (Artem, item 6; `27q4` §34): no *Optional properties*
checkbox. Explorer deployed, not committed, no browser check.

**2026-12-24: Story map, Reload the story reads the map document again** (Artem, item 5; `27q4` §33). Tests pass;
explorer and website deployed, not committed, no browser check.

**2026-12-24: Story map editor, Save instead of Apply** (Artem, item 4; `27q4` §32): the button under the form saves
(highlighted with unsaved changes); the browser asks before a window with unsaved changes is closed or reloaded; no
auto-save. Tests pass; explorer deployed, not committed, no browser check.

**2026-12-24: Story map, polygons only on the current element** (Artem, item 4; `27q4` §31): the kept earlier places
leave out polygons (they came back after a morph and got opaque when one polygon begins several elements);
`keepLastPolygons` deferred. Tests pass; map, explorer and website deployed, not committed, no browser check.

**2026-12-24: Thematic map editor: full path heading, Copy / Paste of field ranges** (Artem; plan 17, Change
2026-12-24): the field heading shows the whole path with record types (code as tooltip); Copy / Paste icons next to
*Add field*, with *Replace or add new?* when a field with the same or a shorter path exists. Tests pass; map, explorer and
website deployed, not committed, no browser check.

**2026-12-22: Special field buttons as icons in a narrow form** (Artem; `leftovers 24, 27-34.md` §7): Select, Edit, Style,
Thematic maps… of all special fields show only their icon when the field is under 360px. Tests pass; explorer and website
deployed, not committed, no browser check.

**2026-12-22: Story places editor, review 5** (Artem, item 8 f-i; `27q5` §16): title *Find places from context*; *Draw the
path* / *Follow the path* work in the drawing-mode map (animation frames cancelled by Leaflet: a timer per frame, Map
module) and the playback no longer uses the background map document; icon column of the selects; *Animation duration*.
Tests pass; map, explorer and website deployed, not committed; the path animation checked in headless Edge.

**2026-12-22: Story map, polyline places and thematic colours per route** (Artem, item 9; `27q4` §30): a thematic map of
the line through a place pointer (e.g. Nation of the begin path) gives each route its own colour; begin and end polylines
are part of the line (smooth, *Follow the path* from the first point), drawn only as the line; points and polygons keep their
role symbology. Tests pass; map, explorer and website built and deployed, not committed, no browser check.

**2026-12-22: Story map, Prev / Next and places editor review 4** (Artem, items 7 and 8; `27q1` Change 2026-12-22,
`27q5` §15): the record editor of a story element steps through the elements of the story; places editor: thematic map
button, neighbour places by geometry type with refresh, double click centres, Connect / Animation below the context, ▶ plays
the animation of the element. Tests pass; explorer and website built and deployed, not committed, no browser check.

**2026-12-21: Story map, playback and editor** (Artem, item 25; `27q1`, last Change 2026-12-21): no own map in the Explorer pane;
any click stops *Play*; editor: pen of the story topic, trash on a story element, form can be collapsed, map and timeline in a
resizable east pane. Tests pass, editor and pane checked in a browser without a login; explorer and website built, not deployed, not
committed. Next: check saving the topic and removing an element with a login.

**2026-12-21: Record editor, owner and access** (Artem; plan `21`, Admin panel): changes count at once, without Apply; *Close* and
*Restore*. Small pen in the Quick editor of a Query Source. Not committed.

**2026-12-21: Workspaces, reviews 3 to 5** (Artem; plan `21b`, last sections): the list in Explorer by owner without other
users, the pen only with edit rights; editor (*+* folder before an item, scroll kept, question before *Clear all*), *Selected* with
the rows of the Query Sources list and at most 21, warning about the same name, *Everyone* in the owner filter, new Query Sources go to the
current workspace. Not committed;
check with logged-in users open.

**2026-12-21: Default geographic and time fields, review 2** (Artem; plan `43`, last section): own fields are always used
(checkbox removed), linked fields are added to them, *Use own fields* in the dialogs, expand / collapse of the field tree. Not
committed.

**2026-12-21: Map, Filter by the timeline** (Artem; plan `41` §4.3): off by default, primary colour while on, goes off with
another map document or a new search. Not committed, no browser check.

**2026-12-20: Query Source workspaces** (Artem, item 24; plan `21b`): phases A-D. A Presentation set of kind Workspace
(2-10648) keeps a chosen list of Query Sources, its order and presentation; list of workspaces, editor and manager in Explorer;
website Filter element by a workspace (also `srv/`, heurist repo). Tests pass; Explorer checked in a browser without a login with a
simulated workspace. Review 1 the same day (editor without the picker, hint of visibility, filter by kind, *Copy to Selected* as
hidden layers), review 2 (icons, *Add new Query Source* into the shown workspace) and phase E (folders: presentation *Tree*, *Add folder* and
drag in the editor). Explorer, website, map and data built and deployed, not committed. The term 2-10648 is in `demo_4`. Next:
check saving in the editor, the manager and a website page with a login. Editing in the docked list itself is deferred.

**2026-12-20: Default geographic and time fields, simpler field dialogs, relationship types** (Artem, item 23; plan `43`):
configuration section *Query Sources*; default fields used at run time and saved in new Query Sources; dialogs with hints,
default fields, List / Tree; *Show relation types* with fields of the relationship (also `srv/`, heurist repo). Tests pass,
checked in a browser without a login. Explorer, map, timeline and website built, not deployed, not committed. Next: check with a
login (save a new Query Source), Workspace and back, a website page.

**2026-12-19: Refresh data after editing** (Artem, item 22; plan `42`): phases A-D. Edited records are shown again when the last
editor closes, a hidden module does it when shown; popup only when the list of records changes; the same source run again
refreshes all modules; Refresh buttons in Data, Graph, Map layers and Timeline bands; *Reload map document* of Timeline
fixed. Tests pass, checked in a browser without a login (simulated changes), not yet with real edits. Explorer, data, map, timeline,
graph, recordview and website built, not deployed, not committed. Next: check with real edits (Verification in the plan).

**2026-12-19: Quick editor of a Query Source** (Artem; `21a` §8, Review 3): loading by extent and zoom limits are
not shown, their values are still saved. Tests pass; explorer built, not deployed, not committed.

**2026-12-19: Data module, page size and change to the Table view** (Artem): the page size of the options is the initial one;
the size chosen in a list or the Table stays for next results and other views, until the option itself is changed. From a
list to the Table the current page is loaded again with the column fields and their types (cells were empty, dates were JSON).
Tests pass, checked in a test page; data and explorer built, not deployed, not committed.

**2026-12-18: Data module, selection menu, collection and column fields** (Artem, item 21; `21a` §8): *Show selected* is off
for a new result and follows a selection made in another module; *Show collection* has a check mark and returns to the
dataset (also *Clear collection*); Table view: button *Column fields* with *Apply and Save*. Tests pass, checked in a test
page with made-up records; not checked in Explorer itself. Data, explorer and website built, not deployed, not committed.

**2026-12-18: Moving symbol of Follow the path** (Artem, item 20j; `27q4` §29): image, icon font, record type icon and the fill
of a circle are drawn. Tests pass, checked on a real map in a test page; explorer, map and website built, not deployed, not
committed.

**2026-12-18: Story map, fade in one by one, fade in and out** (Artem; `27q4` §28): new animation *Fly, fade in and out*; *Fly
and fade in* without a line shows the transition places one after another. Also `StoryMapSettings.php` (heurist repo). Tests
pass, checked on a real map in a test page; explorer, map and website built, not deployed, not committed.

**2026-12-18: Choice of the story topic** (Artem, items 20f-20h; `27q1`, last Change 2026-12-18): *Show for* = *Story topics* by
default with a query; no filter and *Browse* up to 10 topics; *Go to story element* with the name of the new story. Tests
pass, no browser check; explorer and website built, not deployed, not committed.

**2026-12-18: Morph through transition polygons, split and merge** (Artem, items 20d, 20e; `27q4` §26, §27): begin →
polygon transitions → end; several begin polygons merge, several end polygons split,
several into several change in pairs. Tests pass, checked on a real map in a
test page; explorer, map and website built, not deployed, not committed.

**2026-12-18: Connection points of polylines** (Artem, item 19c; `27q4` §25): polyline begin place by its last point, end place
by its first point; story elements and *Network on map*. Tests pass; explorer, map and website built, not deployed, not
committed, no browser check.

**2026-12-18: Story map, background map per topic** (Artem, item 19b; `27q1`, last Change 2026-12-18): checkbox *Use map
document linked to story topic record* in *Mapping* (`map.background.fromTopic`). No background map (not specified or not
found): all map documents off while a story is shown. A new story map is a *Single story*. Tests pass, checked on a real
map in a test page; explorer, map and website built, not deployed, not committed.

**2026-12-18: Story map, Single story** (Artem, item 20; `27q1`, Change 2026-12-18): checkbox after *Name*; the elements by a
query, no topic (`story.single`); no *Show for*, no topic fields in Publish and the website element. Tests pass; explorer
and website built, not deployed, not committed. To do by Artem: check in the editor and in the CMS.

**2026-12-18: Graph, control panel options** (Artem, item 18; plan 29 §20): *Expansion controls*, *Nodes and edges*,
*Layout selector* (several layouts: selector in the panel); no control panel: all nodes and edges to the deepest level; in
Explorer the panel is always on. Tests pass; graph, explorer and website built, not deployed, not committed.

**2026-12-30: Crosstabs, Cell click with a text query** (`27q2`, Change 2026-12-18): cells are clickable also when the query of
the crosstab is a plain text (`t:1114`); pointer cursor on charts. Tests pass; not committed.

**2026-12-18: Crosstabs, Cell click** (Artem, item 17; `27q2`, Change 2026-12-18): None / Selection / Show data — selector
on the toolbar of the Explorer pane, option of the website element (*Visitors*), off on published pages; no circular
reference. Tests pass; explorer and website built, not deployed, not committed, no browser check.

**2026-12-18: Map, zoom to result** (Artem, item 16; `map-popups-and-configuration.md`, *Zoom to result*): option *Zoom to
result* in Interaction (default off) for the current Query Source only; no *Zoom to map document extent* button for the
Workspace document of the Map. Tests pass; map, explorer and website built, not deployed, not committed, no browser check
in Explorer.

**2026-12-17: `21a` §8 Presentation settings from the modules** (Artem, item 15): pen on the current result row of Map
(*Geographic fields*) and Timeline (*Time fields*); *Apply and Save* in these dialogs and in *Expansion rules* of Data and
Graph. Tests pass; explorer, map and timeline built, not deployed, not committed, no browser check.

**2026-12-17: `27q4` §24 Network on map for any Query Source** (Artem, item 14): begin / transition / end places, connection
and symbology by role in the popup *Geographic fields* (2-1161 + 2-1090 of the Query Source), dropdown of geo fields, SVG
samples of the connections, section *Animation*. Tests pass; committed (`778d193`), no browser
check. To do by Artem: add 2-1090 to the record type Query Data Source (3-1021).

**2026-12-17: Layer behaviour fields** (Artem, item 12; plan 17, Change 2026-12-17): *Visibility in Legend* (disabled /
hidden out of the zoom range, always hidden; server + map), *Popup template* 2-922 as a template selector in the record
editor. Tests pass; committed (`c189f0e`), no browser check; term 2-10647 is not in the databases yet.

**2026-12-17: Thematic maps** (Artem, item 11; plan 17, Change 2026-12-17): *Hide in legend*; ranges by record for the
Record ID and pointer fields (picker of the records used, Browse, *Add records...*). Tests pass; committed (`9df92eb`),
no browser check.

**2026-12-15: `27q4` §20** (Artem): AbortError when a story map with a background is opened with the own map on —
the background is activated once (`StoryMapBinding.showBackground`). Explorer and website deployed, not committed,
no browser check.

**2026-12-15: `27q5` review 1** (§14, Artem): Story places editor — pen of a place (its Place record), the places of *The
whole story* selectable with the popup *Use as … place* (`element.placeRecords` of `StoryMapService`), *Neighbour places* a
checkbox with an `HValuePicker` list below (picked = selected on the map). Tests pass; deployed (explorer, website), not
committed, no browser check.

**2026-12-15: `27q4` §19** (Artem): one begin, several transitions that are all polylines and at least as many ends =
separate routes B → T[i] → E[i] (`placeLines`); point transitions stay one shared path. Help text and manuals corrected.
Tests pass; deployed (explorer, map, website), not committed, no browser check.

**2026-12-14: `27q5` Story places editor** (Artem, item 4 "Story Map - map editor"; agreed the same day: drag only
within a list, styles only of the element): *Edit places* on the story toolbar of the Story map editor opens a full
screen dialog — the element selector and pen, Begin / Transition / End lists (drag, + new Place record or location,
− , palette), Connect and Animation of the element (2-1090), The whole story, Neighbour places (≤ 500 points in the
extent), popup *Use as … place*; one Save writes new Places, moved Places, the element fields in list order and its
styles. Map: compact drawing panel collapsible to icons, drawing options `hostActions` / `editOnLoad`, popup actions
API. Tests pass; deployed (explorer, map, website), not committed, no browser check.

**2026-12-14: Query Source editor uses the Quick editor** (Artem, item 3; addition (2) to plan 21a): inline
presentation settings and More/Less hidden; a record type change detaches without the warning; Save / Update (caption
Update while attached) opens the Quick editor with the current filter (new HRecordEditor option `changes`); read-only
name of the attached Query Source above the query / buttons. Review 1: configuration *Inline Query Source editor*
(default off, Advanced UI only) brings the inline settings back; the Quick editor focuses the name (selected for a new
one); its Save is enabled when values were put in. Tests pass; Explorer deployed, not committed, no browser check.

**2026-12-14: Save selection / collection as Query Source** (Artem, item 2; addition to plan 21a): new items in the
Data module's *Selected* menu (list views and Table view) open the Query Source Quick editor with the name and
`[{"ids":"…"}]` filled in; new bridge method `saveSelectionAsSource` (Explorer only); hidden in the record manager and
the legacy wrapper. Tests pass; data and explorer deployed, not committed, no browser check.

**2026-12-14: `03a` Record IDs in the Filter Builder** (Artem): Record ID *equals* / *not equals* = a list of
picked records (as the branch row *<type> records is*): search by title or ID, a pasted ID list (*Add N records*),
Browse (record manager, several records), values joined by OR, `+` puts the new value first (Filter Builder only; edit
form unchanged, next meeting). More than 10: *Show all (N)* opens the record manager in list mode - the collection UI
of the Data module on the filter's own list, plus *Add from my collection* / *Copy to my collection*; *Remove all*.
Query description: a list of more than 6 values shows the first 5 and "and N more" (§7).
Tests pass; Explorer deployed, not committed, no browser check.

**2026-12-12: `27q4` §18** (Artem, review 9): start/end cards above/below at most 30 % and scrolled; Start as the
first element shows nothing (background map hidden), End keeps the last element (no animation); no Add story element
in the View pane; Play / Stop before Go to; *Clear previous stories on map* per element (2-1090 `clearPrevious`);
Help toggle in the element dialog (`HMsg` `headerButtons`). Tests pass; deployed (explorer, map, website), not
committed, no browser check.

**2026-12-10: Story map toolbar above the element list** (Artem, item 18; plan 27q1 "Change 2026-12-10"): Go to
(HValueCombo of the elements, one jump without the animations between: `HRecordList.setCurrentRecord(id, {instant})`)
and Add story element (HRecordEditor with a new record of the element type, linked by the rule: `lt:F` fills F of the
element, `lf:F` appends the new element to F of the topic with PATCH `detailsAdd`; other links disabled with a hint).
Explorer only (`toolbar` option of HStoryMap). Tests pass; not deployed, not committed, no browser check.

**2026-12-09: Date input keeps years, months and BCE years** (Artem, item 12): flatpickr read typed text again
with `Y-m-d` on blur, Enter and a click outside (`documentClick`, not covered before): `480` was cleared, `-10000`
became `1000-01-01`, `1480-07` became `1480-07-01`. Now `HInputDate.keepTypedDates` replaces the picker's
`setDate` (all three paths): a full date goes to the calendar, other text stays, normalised by `normalizeDateText`
(`480` → `0480`, `-375` → `-0375`, `1480-7` → `1480-07`). Edit form and Temporal object dialog (all date fields
with `allowLegacyText`). Tests in `hInputEnum.test.js`; not deployed, not committed, no browser check.

**2026-12-11: `27q4` §17** (Artem): route rules of the Slavs dataset — triplets B[i] → T[i] → E[i], branches from the
last transition, no line for unequal pairs without transitions (`placeLines`). New Slavs data in demo_4 (`DemoNations.php
--slavs`: 16 tribal territories, 68 route places, 27 story elements; old elements 13552–13557 deleted). Not committed,
no browser check.

**2026-12-09: SVG thumbnails** (Artem, item 11): GD (and legacy) can not draw an SVG, so no thumbnail was made
(legacy stored the label "***SVG file"). Now `FileContent` (srv) sends the SVG itself as `/files/{key}/thumbnail`
(local up to 2 MB, the old label PNG removed; remote: its URL); SVG is sent with a CSP `sandbox` and `nosniff`. No
client change. Tests in `heurist/tests/WebImageCacheTest.php`; not committed, no browser check.

**2026-12-09: `27q4` §16** (Artem, item 17): a polyline transition place is the path — begin place(s) connect to its
first point, the line follows it, its last point connects to the end place(s); arcs curve only the connectors
(`connectLines` with path nodes, `elementFeatures.pathOf`). Tests pass; not deployed, not committed, no browser check.

**2026-12-08: Reorder of values in the edit form** (Artem, roadmap item 9; plan 14a addition): drag icon on each
value of a repeatable field (2+ values, all with inputs), drag or Up / Down keys, *Cancel* under the label as legacy.
`HEditField`; localization explorer / website / data; tests in `hEditForm.test.js`. Explorer / website / data
deployed, not committed, no browser check.

**2026-12-08: Map edit (drawing a geometry)** (Artem, roadmap item 7): opening or refreshing a map document rebuilds
the Leaflet map (`MapApplication.beginMapEnvironment`) and lost the object being drawn / edited — now the engine
saves the drawing session before (`saveDrawing`: options, geometry, edit mode) and starts it again on the new map
(`restoreDrawing`, no change event, no zoom). 7a: the drawn shapes were in Leaflet's overlay pane, under the document
layers (their pane, also z 400, comes later in the DOM); the aligned image of image mode was in the tile pane. Now
panes `heurist-map-drawing` (450, shapes) and `heurist-map-drawing-image` (440), below the marker pane (600) so the
edit handles stay on top. Test `mapDocumentActivation.test.js`; the Leaflet part not unit tested. 7b: record 13701
(MULTIPOLYGON of 3 polygons) failed in the editor ("Cannot read properties of null (reading 'lat')") — Leaflet makes
one layer with nested coordinates of a multi geometry, which Leaflet.draw can not edit. Now `singleParts`
(DrawGeometryService) loads each polygon / line / point of a Multi* or GeometryCollection as its own shape; on save
the shapes are grouped by type as the legacy `stringifyMultiWKT` does (one type → MULTIPOLYGON etc., several types →
GEOMETRYCOLLECTION of the groups; before, several shapes were always a GEOMETRYCOLLECTION). Tests in
`drawController.test.js`. 8 (image extent): the extent of a map image layer (RT_IMAGE_SOURCE 3-1018) was drawn
without its image — the new edit form never gave the map the image (legacy `editing_input.js`: `tool_option: image`
+ `imageurl` of DT_FILE_RESOURCE). Now `HRecordEditor._geoDrawOptions` gives `{imageUrl}` (the file chosen in the form,
`fileUrl`) → HEditForm / HEditField `geoDrawOptions` → `HInputGeo` → `selectExtent(current, options)` /
`selectGeometry` → `EditorServices`: map mode `image` (the image half transparent in the rectangle). Test in
`hEditForm.test.js`. Map / explorer / website deployed, not committed, no browser check.

**2026-12-08: `27q4` §15** (Artem): *Keep on the map* = Only the current element / Up to the current element / The
whole story; *up to* keeps the earlier elements in their own styles (one layer per story, filtered by `animateLayer`
step `filter` on each change, also while scrolling). Explorer / map / website deployed, not committed, no browser check.

**2026-12-08: `17` change** (Artem, roadmap item 6): thematic maps on freetext fields (one exact text per range,
`text: true`), *Generate ranges* disabled over 100 distinct values (enum and freetext), *Individual colours* (25 muted
colours, fill and stroke, in a loop). Explorer / map / website deployed, not committed, no browser check.

**2026-12-08: `27q4` §14** (Artem, roadmap item 6): *Connect the places* = No line / Path / Arc / Path without arrows /
Arc without arrows; forks and pairs follow from the numbers of begin, transition and end places (`connectLines`, one
line feature per line with its `stage`); arrows only at final ends; Draw / Follow the path animate all forks in stages
(begin forks → path → end forks). Older values read as path / none. Explorer / map / website deployed, not committed,
no browser check.

**2026-12-05: `41` §13.3** (Artem): barbarian migrations 301–1000 in **demo_4** — 27 nations, 254 story elements, 203
places + 55 route waypoints (22 overland routes through passes / along the coast, `routes.json`, checked by
`prep/routes.py`), story map *Barbarian migrations* 13603. `DemoNations.php --dir`, crosswalk `keys_<db>.json`. No
browser check; waypoints to review.

**2026-12-07: `27q4` §13.5** (Artem): no flash of the path and places before the animation — the roles that appear
later are added hidden (`options.startHidden`, Map engine). Map / explorer / website deployed, not committed.

**2026-12-07: `41` §13.4** (Artem): background borders 375–1050 for the barbarian story maps from Cliopatria — 72
slices in 7 groups incl. the Buyids (Place type *Political border*), map document *Europe 400–1000: borders* 13778 in demo_4, background
of story map 13603 with the time filter; Start / End cards filter by the time of the whole story (`storyTimeSpan`).
`geoprep.py borders`, `DemoNations.php --borders`. Explorer / website deployed, not committed, story map not checked in
a browser.

**2026-12-07: `27q4` §13** (Artem): after a save of a story element the story is read again but its current element
stays current (was: the first again); all thematic maps of a role symbology (story map and element) are drawn together,
joined into one active map (none was active, and a role has no legend to switch one on); timeline *Earliest / Latest
year* widen to the loaded records (Habsburgs page 12853 has 1200-2050, a Magyars story there is 850-955: empty band,
no drag); a timeline filled in a hidden pane measures its items again when shown (band height, labels over the axis); arrows of path / arc in the colour of the line incl. its thematic colours.
Deployed (explorer, map, website, timeline), not committed, no browser check.

**2026-12-05: `27q4` §12** (Artem): *Thematic map* button for Begin / Transition / End / Line symbology (Story map
editor and the element's *Animation and Styles* dialog); story elements in ordinary map layers drawn with their 2-1090
(connection, styles, thematic maps) — `/map` flag `story=1`, Map `storyElementFeatures.js`; 2-1090 on Map layer =
defaults of its story elements. Deployed, not committed, no browser check; 2-1090 on Map layer still to add to
Heurist_Core_Definitions.

**2026-12-05: `41` §13** (Artem): barbarian migrations for the story map demo, test dataset *Magyars* in
`Demo_Presentation`: new type Nation (126) → story elements, fields Origin / Movement type / Outcome, 25 records,
animation per element by Movement type, story map *Barbarian migrations* (13110). Script `heurist/tests/DemoNations.php`.
No browser check; the full dataset (several nations, hundreds of elements) comes next.

**2026-12-05: `41` §11.8** (Artem, review items 3–4): option *Zoom to selection* (`interaction.zoomToSelection`) in
Graph, Map, Timeline for selections from another module; Graph *Zoom to selection* button (native `fit` on the selected
nodes). Deployed, not committed, no browser check.

**2026-12-05: `27l1` §12** (Artem, plan 41 review item 2): *Expansion rule* of *Selection in a module* optional —
without it the module shows the selected records (`{ids:"$SELECTED$"}`); a stored query action (Mammals map) is kept;
help texts corrected. Website deployed, not committed, no browser check.

**2026-12-05: `41` §11.6 review** (Artem): *Take card size from template* simplified — the first loaded template item
gives the size of all cards (Cards width + min-height, Rows width; Extended 100 % wide, at least 120px), the record
scrolled to stays in view while templates load. `HRecordList` only; tests pass. Not committed, no browser check.

**2026-12-04: `41` §12** (agreed with Artem): new database `demo_4` with current definitions; datasets corrected in
`Demo_Presentation` (event locations, species ranges from Zenodo MOL, 5 polities with finer borders, morph fix for
multi-polygons, Lewis and Clark fix (srv `/map` bug over 500 records), towns dropped, species ranges for 296 species),
then **ported** with the same record ids by `heurist/tests/DemoPort.php` (12,327 records, all counts equal, website
validates, pages render). Not committed, no browser check. Next: browser check in demo_4, then transfer (phase G).

**2026-12-01: `41 Demo-Database-and-Website-Plan.md`** (proposal; scope agreed with Artem 2026-12-01): database
`Demo_Presentation` with 9 open datasets (Wikidata Habsburgs, Princes and Towns, Years of the Plague, Lewis and Clark,
Cliopatria polygons, migration flows, MDD mammals + ranges, WikiLifeTrajectory), one website with a page per scenario;
first the map filter by the Timeline range and the Crosstabs heat map; definitions and data by temporary scripts in
`heurist/tests/`; table name case fixed at the transfer. **Phase A implemented 2026-12-01** (§4.2 heat map, §4.3 map
filter by the Timeline range incl. story map background), both repos, map / timeline / explorer / website deployed, not
committed, no browser check. **Phases B–E done 2026-12-01** (§10): `Demo_Presentation` with 12,788 records
(Habsburgs, towns + plague, Lewis and Clark, Cliopatria, migration, Carnivora, artists), first presentations by script
(5 story maps, 5 crosstabs, query sources); scripts in `heurist/tests/Demo*.php`. Next: browser check, map documents,
Lewis and Clark limit (§10.5), phase F website. **2026-12-01 later:** story map limit 1000, map documents by script
(§10.6), **website 12852 built by script** (`heurist/tests/DemoWebsite.php`, §11.1), validated on the server, no browser
check.

**2026-12-01: `27n2 DONE Preview-Actions-and-Page-Editing-Plan.md`** (agreed 2026-12-01, CMS editor review item 3): the
preview follows every link to a page of the website (record page, Saved filter, search box), Back and popup buttons;
other links: note "Action is blocked in CMS editor"; highlight 3px in `--h-color-attention-selected`, also on mouse over
in the preview; edit pen and Add record on website pages (designer editor in the preview, legacy recordEdit in a new
tab for a logged-in user on a published page); cosmetics (Overlays, Module links icon, sticky overlay caption, Map with
panels after Tabs). Implemented, website and explorer deployed, not committed, no browser check.

**2026-11-30: `21a DONE Query-Source-Manager-Plan.md`** (agreed 2026-11-30; roadmap stage A *Saved filters manager*):
Query Source manager on HRecordManager (filter form, Sort / Show owners, Filter Builder at once, full editor, delete),
Quick editor (short HRecordEditor) for Add / pen in the Explorer list, kind filter, header buttons. Tree presentation
deferred to 28b (plan 28 §11.1). Phases A-B implemented 2026-11-30 (§6), not committed, explorer, website and reports deployed, no browser check.

**2026-11-30: 27q4 review 3 — *Animation and styles* dialog** (roadmap stage A item 3; plan 27q4 §11): one form
(`storyMapStyles.js`) inline in the Story map editor and as the popup of field 2-1090 of a story element in the record
editor; symbology by role (begin, transition, end, moving symbol, line); element places / flight / symbology replace the
story map's; story elements edited from the View pane too. Not committed, deployed (explorer, map, website), no browser
check.

**2026-12-01: plans 27i1 and 27o are DONE** (committed; files renamed `27i1 DONE Blog-News-Template-Plan.md`,
`27o DONE Multilevel-Layout-Plan.md`).

**2026-11-29: plans 27n1, 27q1, 27q2, 27q3 and 27l1 are DONE** (all committed, explorer `3faca23`, heurist `8b675b53b`;
files renamed). Moved to `leftovers 24, 27-34.md`: Heat map chart (27q2), time filter of the background map (27q1
§15.8). Next: `27q4 DONE Story-Map-Patterns-and-Animation-Plan.md` (agreed 2026-11-29; phases A-E implemented 2026-11-29, §9, not committed, no browser check; test data: six "Story map test: …" story maps in osmak_mapping). The entries below keep their
older status lines.

**`docs/development/27l1 DONE Page-Module-Links-Plan.md`** (agreed 2026-11-28; **phases A-D implemented 2026-11-28 (§9),
both repos, not committed, not deployed, no browser check; review 1 2026-11-29 (§10): *Records and selection* with one
source — Own query only / Page search / Data of a module / Selection in a module (expansion rule only), Own query optional
as start records, help on every field, PageSync own-selection fix; §11 story map topic by the selection of one module (`topicFrom`, or any); not committed, no browser check**; phase D of 27l): links between single modules of a website
page, defined in the target. *Show data* (Map layer, Timeline band, Data main list, Graph levels 0..n) through the
existing origin `module:<id>` (page bridge `showDatasource` + `pageDataset` only for modules others take from);
*On selection*: shared selection, or a query with `$SELECTED$` / expansion rules (`select:<id>`, `records.select`,
empty selection keeps the records); *Module links* dialog in the page bar; rules edited through Explorer's website
bridge `editRules` (HRuleBuilder not moved); Explorer linkage not changed; another page later. Next: deploy, browser
check, manual.

**`docs/development/27q3 DONE Presentation-Workflow-Plan.md`** (agreed 2026-11-24; **review 9 implemented 2026-11-28 (§17: no Help / Options / Publish buttons for modules on published pages, page template Story map in Add page, Close and clear keeps the pane collapsed, one record type selector with grouped / hide without records, story elements start from the topic type, CMS editor toolbar in the common layout), not committed, no browser check**; **review 8 implemented 2026-11-27 (§16: page language DT_LANGUAGE on standalone pages from Publish and in the CMS, timeline French toolbar, one topic picker with Browse everywhere, panel titles Kind: Name, no Publish in editors from the CMS, story map 70vh and topic-only selection, CMS story layout), not committed, no browser check**; **review 7 implemented 2026-11-27 (§15: Publish writes separate Map / Timeline elements with the story map, the CMS offers them for a new Story map element, own map / timeline removed from the website element, editors above the CMS editor, Show for All <type>), not committed, no browser check**; **review 6 implemented 2026-11-27 (§14: List kept with its selection, CMS editor without the Website manager, Crosstabs form switches, story band in Explorer's timeline, timeline French, Website manager double click, topic picker by type, no vis-timeline warning, Close and clear, header without the control panel), not committed, no browser check**; **review 5 implemented 2026-11-27 (§13: own map / timeline without controls, form switches Optional properties / Help tips, no flight to the same place, Publish dialog Source / Map and timeline / Interface with topic selection, website topic list and page Map / Timeline elements, Close and clear, Interface in Crosstabs, Timeline *Show control panel*, label changes, editors over the CMS designer), not committed, no browser check**; **Story map review implemented 2026-11-25 (§12: editor form bug, Story topic record type, Show for + record picker, no selection sync, own map and timeline; review 2: List without the story, map beside vertical / under horizontal stories; review 3: editor HCardinalLayout with the form west, Publish with the chosen topic → website element with own map), not committed, explorer deployed**; **phases 1-7 implemented 2026-11-24**, §7,
not committed, no browser check; explorer, reports, website deployed): reports merged into Presentation Set (kinds Card
Report 2-10645 / List Report 2-10646, entity `report` gone, only `/presentation/{id}`), page back link 2-1204 set on page
saves; shared shell `shared/src/widgets/presentation/` (header, fixed toolbar, HPresentationList, pages panel);
Crosstabs / Story map: viewer pane + List + full screen editor; Reports: List + editor; Export: saved exports; Website
manager on the shell. **Review 1 (Crosstabs) implemented 2026-11-25** (§8): one button layout for View / List / Editor
(header right Publish | Help | List / View / Close), List rows with the hover pen (Properties) and trash, Published pages
with the website of a menu page (`meta.website.site`, /site/{website}/{page}, Edit opens the CMS editor), new crosstabs
public. **Review 3 implemented 2026-11-25** (§9): Story map and Reports in the same layout; Reports List + new View
mode (one toolbar, Show for = query-source picker for list reports, Test | Generate, Import | Export | Unregistered;
places kept), message row, generated reports of the template with Search / Sort, Generate popup (Name, Language, record
created in the background), JS/CSS note on the editor header; Test is the only throwaway output. **Review 4
implemented 2026-11-25** (§10): the groups after the first right aligned and wrapping (all presentation toolbars; no
fixed place), Generate primary in the pane / Test in the editor, no Test for card reports, Presentation sets and
Generated reports public by default (also server import), number of generated reports in selector and List, generated
reports columns hidden in a narrow pane and Name opens the file, New report = Name popup + kind; the one picker leaves
out parameterized choices and keeps its list 60 s. **Export review 2026-11-25** (§11): full width, Reset instead of
New, Name popup on Save / Save as (public, no record editor), Delete next to Save as. Open (§7.2, §8.3,
§9.3): export *Keep* output, story map Publish, CMS editor toolbar, manual Reports section, French manuals. Next:
browser check.

**`docs/development/27q2 DONE Crosstabs-Plan.md`** (agreed 2026-11-20; phases A-F implemented 2026-11-20; **review 1
implemented 2026-11-22** (§17), not committed, no browser check): general model in the new topic note
`presentation-sources.md` (configuration / instance, sources `current` / `own`, `$SELECTED$`, chooser by record type,
viewer pane + full screen designer, publication from Explorer; story map, report, export later). Crosstabs: viewer pane
`CrosstabsTool`, full screen `CrosstabsDesigner` (Save as, Test on, Delete by Help, Close), record type filter in
`HCrosstab`, Values by field type, field tree options, All values, Stop (server cancel in Explorer), Publish (server
`importModule` accepts the widget `crosstabs`), website own query from `settings.query` + URL parameters. Next: browser
check (§17.2); delete the stray test pages 209957, 209966 in `osmak_mapping`. **Fix 2026-11-23** (not committed): fewer
requests — no `op=count` before the crosstab with *Current result* (the count comes from the record type aggregate),
`recordTypeQuery` does not add `{t}` when the query has it, one count when a crosstab opens by itself; a hidden tool pane
(`ExplorerToolModule`) is created when first shown and gets the last DataSource / selection only when shown again.
Review 3 (§19): Save once with spinner, chooser headings, primary Edit / Save, Source select not compact.
Review 4 (§20, 2026-11-23, both repos, deployed, no browser check): crosstabs configuration entry (Test module
configuration, Publish dialog, CMS form inline), Refresh reloads the selector, Crosstabs pane in a website Explorer,
pivot second line, Filter Form of the own query in pane + website, Saved filter targets with crosstabs, no Generate
for standalone pages.
Review 5 (§21, 2026-11-23, explorer + website deployed, no browser check): Publish with Own query fixed (serialized
settings lost `records`), Publish / Help on the pane header, Show header / Language / Count automatically up to in the
configuration, Crosstab editor header with Close and Filter Form, field names in "needs a value", big spinner, ▾ of the
query offers the query sources with parameters again.
Review 6 (§22, 2026-11-23, explorer + website deployed, no browser check): configuration fields `recommended` (were
hidden without Advanced), auto count list Never/25K/50K/100K, a crosstab counts with some parameter values, vertical
Filter Form at the left, map extent for geo parameters in Explorer, searchable chooser in the CMS Saved filter, a Saved
filter link shows its own Filter Form on the crosstab.
Review 7 (§23, 2026-11-23, explorer + website + reports deployed, no browser check): website padding, Filter Form box,
French texts, language in Test module configuration; **one picker of query sources and saved filters** everywhere
(topic note `query-choice-picker.md`: `listQueryChoices`, HValuePicker with marks and disabled items, duplicated list
functions removed).

**Fix 2026-11-20: child record added from its parent** (plan 26 / plan 21; not committed, no browser check): the Add
record of the record manager opened from a child pointer field (Browse → Add) had no parent context, so the child showed
the orphan warning; choosing the same parent there wrote the parent on the server (`assignParent`) and the open parent
editor then got the 409 "changed by someone else". Now `HRecordEditor._childRequest` gives the manager request a
`parentContext` function and `RecordEditorHost._managerOptions` passes it to `addRecord`; the parent's own save links
the child.

**Explorer Base style settings** (agreed with Artem 2026-11-20, done 2026-11-20, not committed, no browser check; no plan
file): Options menu item *Base style settings* after Configuration = the Base settings tab of the CMS Styles popup (moved
to `shared/src/widgets/styles/baseSettingsForm.js`, the designer uses it), preview beside it. Stored in the browser per
database with the Explorer configuration (`ExplorerUiConfig.baseStyle`; may move to the server later with the other
Explorer settings). Keys: the CMS base settings without page width and logo height; font size scales the
`--h-font-size*` sizes, heading font / colour on h1-h6 (`shared/src/ui/baseStyle.js`). Passed to modules as
`runtime.baseStyle` (`docs/configuration.md`); Explorer reloads when it changes; not used by a published Explorer.
The right-rail Options button opens the same menu as the "In panes" gear (`ExplorerOptionsMenu.js`); the tool buttons
of the Configuration popup footer were removed (Cancel / Apply stay). Other `--h-*` variables (icon, danger, warning,
header colours, control height, gap) are not editable; some hard-coded colours may not follow a dark theme — to check
in the browser.

**`docs/development/27n1 DONE CMS-Editor-Simplification-Plan.md`** (agreed 2026-11-20; §1-7 done 2026-11-20, not committed, no
browser check): Source shown again in Media / Gallery / Record cards (no Media record), one Query with Edit + ▾ (copy a
query source, by value) in Record cards, Records and selection, record editor, Reports, Generate, Story map; card tabs
with orientation / style through the shared `createTabSet` (scrolling ‹ ›, `siteTabs.css`); Saved filter dialog rows;
collapsible page tree; top Advanced button hidden without advanced fields; Advanced styles always.

**`docs/development/27q1 DONE Story-Map-Plan.md`** (review 1 of Artem 2026-11-20 (§15) implemented 2026-11-20 (§16), not committed, no browser check: manager toolbar, HEditForm with existing special editors only, instant apply + Apply for query / rule / background map, Save / Discard / Cancel, stories in HRecordList (new view mode Full record view), places as geo field paths per role, background map document; time filter of the background map waits for a decision. Before: agreed 2026-11-18; phases A-E done 2026-11-18: entity `presentation`, srv/Presentations, HStoryMap + service + map binding, Explorer tool `storymap` (East), website element `storymap`, tabs in Record cards, map `flyTo`): story map as a stored *Presentation set*
record (also for crosstabs and export), designed in an Explorer tool pane, chosen in the CMS (Edit in new window +
Refresh); source query + expansion rule; layouts list / horizontal / tabs / carousel / slideshow (tabs also in Record
cards); map patterns per element, only points and path now. Entity name `presentation` agreed.

**Next plans, order and dates: `roadmap.md`** (agreed 2026-11-18, updated 2026-12-29): demo website (41); then 35 srv bootstrap
and authorisation, 36 login / logout, 28b database structure, 33a other actions, 27r AI agent API, 27p conversion of three
websites, 27s legacy website conversion.

**2026-11-18: plans 14a, 24, 27a-27n, 28a, 29, 30, 32, 33 and 34 are DONE** (all committed, explorer `e1d54de`, heurist
`97008004b`; files renamed). Their open items: `docs/development/leftovers 24, 27-34.md`. The entries below keep their
history; *not committed* in them is older than this line.

**`docs/development/27n DONE Page-Editor-Element-Panel-Plan.md`** (agreed 2026-11-17, from Artem's review; Phases A-D + reviews 1-9 (§14-23) done, not committed,
no browser check): one element panel with tabs Configuration | Own style (below the tree / beside Site-Page / popup with
Dock, Cancel, Apply), gear + trash on every tree row, sections Source / Presentation / Caption(s) / Behaviour /
Identification, element name `data-h-name`, action `toggle` (Show / hide element), reveal effects incl. `hidden`, item
colour schemes (Inverted), font-size variables, Add element regrouped. Phases A (font size, catalog, reveal) → B (format)
→ C (panel) → D (sections).

**`docs/development/27m DONE Website-SEO-Proposal.md`** (2026-11-16, agreed; Phases A-D done, not committed, no browser check,
not deployed, §8-9: canonical / x-default / description / noindex, sitemap as a guest, `layout.searchEngines`; job
`website-build` with options (body of execute, kept in `manifest.json`), `srv/Website/Build/GeneratedSites|GeneratedPages`,
record pages by query, `GET|DELETE /{entity}/{id}/asset`, `meta.generated`; own domain `"site"` mapping
(`routeOwnDomainSite`, `SiteUrls::domain`, files rewritten when sent); Website manager Generate dialog + *Generated site*):
website publication and SEO. One public URL `/{db}/site/{id}[/{page}[/{record}]]`: a generated file in `{db files}/generated-sites/{site id}/`
is served by default, else live; `?live=1` / `?design=1` = live + `noindex`; frames, filter parameters, API always
live. No previous build / Revert; `manifest.json`; Website manager card section *Generated site* (date, size, files,
Delete). Generate options (§2.1, kept in the website configuration `generate`): languages, target folder | zip | both
(ZIP = relative links, optional base URL), record pages by query (limit per build, guest visibility checked before a
record file is sent). `?lang=` stays, slugs postponed. Phases A (metadata, noindex, sitemap) → B (folder build +
serving + manager section) → C (own-domain v4 routing) → D (ZIP with base URL).

**`docs/development/27l DONE Page-Modules-Sync-and-Filter-Plan.md`** (2026-11-16, agreed; phase 5 of plan 27; Phases A-C done,
not committed, no browser check, §8-10: `DataSource.js` + `SyncEngine.js` moved to shared, `ModuleHandle`, `syncMode`;
`apps/website/src/PageSync.js` one per configuration block (`pageSyncOf`), instance key `sync`, designer *Page sync*;
widget `filter` (`siteFilter.js`, `cmsFilterWidget.js`), Stop in HFilter, Saved filter action with saved filters (`filter`
key, `?filter=`, link `f<id>`), legacy converter + saved filter reading moved to `shared/src/data/`; review round 1 §11:
fixes (Filter in Modules, Map page result via `setQuery`, Page sync with Apply, HFilter veil, preview keeps `h-` classes),
instance key `dataSource` (own records with sync selection | none, section *Page sync and Query source*), Record cards
`mode: 'source'` + `querySource`, page sync also in the design preview; review round 2 §12: *Records and selection*
replaces `sync` (`records.from` own | links | filter:<id> | module:<id>, `selection`, `shared/src/site/cmsRecords.js`,
PageSync by origin), phases E1 + E2 (Explorer: one fieldset, bridge `recordsSection` / `showFilters`) done; not committed;
Phase D later):
one page = one domain; `SyncEngine` + per-type `ModuleHandle` moved to `shared/src/sync/`, `apps/website/src/PageSync.js`,
instance setting `sync: all | selection | none`; widget `filter` (HFilter, no URL change); Stop in HFilter through a page
`RequestMonitor` (also the published Explorer). Later: bindings between modules (selection → search).

**`docs/development/34 DONE File-Endpoints-Transition-Plan.md`** (2026-11-16, agreed; phases 1-4 implemented in both repos, not
committed, no browser check, bundles not deployed): every file URL of heurist-explorer on the file endpoints
`/api/{db}/files/{key}/asset|web|thumbnail` (`content` renamed `asset`; `/web` = reduced copy, `srv/Files/WebImageCache`,
cache named by the file key). One URL rule `shared/src/data/fileUrls.js` = `srv/Files/FileUrls.php` (fixture
`shared/test/fixtures/file-urls.json`); stored form `./api/{db}/files/{key}/{kind}`, legacy `?file=` rewritten on output
(designer load, TinyMCE load, Record View, PageRenderer, StyleCompiler / compileCmsStyles, Smarty); server player
`srv/Files/FilePlayerHtml.php` (Smarty `mode="player"`), same choice as `buildCmsMedia` / `mediaTag` (fixture
`file-players.json`); exports and viewer pages stay legacy.

**`docs/development/27k DONE Website-Element-Options-Plan.md`** (2026-11-15, agreed; Phase A committed, §7: `menuLook()` in
`shared/src/site/cmsMenu.js` = `PageRenderer::menuLook`, classes `h-site-menu-style-*` / `-expanding`; designer code must not
import a site widget with CSS (§7.1); Phases B-E done, not committed, no browser check, §8: tabs `data-h-orientation` / `data-h-item-style`;
§9: `layout.header.onScroll` keep | shrink, `attachHeaderShrink`, website menu class `h-site-menu-main`; §10: menu `collapse:
fullscreen`, `animation` down | right | fade, `alwaysCollapsed`, `HMenu._showOverlay`; §11: `layout.backToTop`, accordion
`data-h-multiple` / `data-h-first-open`, `data-h-reveal`, menu `scope: section`, widget `breadcrumbs` (`siteBreadcrumbs.js`),
action menu item `search` (`PageRenderer::searchForm`); review 2026-11-16 §12, not committed, no browser check: own style of
header / footer = `styles.header|footer` (`partStyle`, `StyleCompiler::PARTS`; heights / own colours removed from Navigation and
layout), drop-down + icons behind a button = one presentation `expand` (`open` hover | click, `buttonText`), presentation `grow`,
`menuStyle()` = `PageRenderer::menuStyleAttr` (underline line, full-screen colours), Home caption, section menu fallback to the
first level, shrink in the designer, `fullres=1` background images; §13: links of menus / breadcrumbs / logo in the preview open
their page in the designer, `CmsPreview.previewPageOf` + `onNavigate` → `CmsDesigner._navigate`; §13.1 the language switch of
the page → `onLanguage` → `_previewLanguage` (stays in design mode); no swap / scroll in the designer): item `style` for menus
and tabs (`plain | links | underline | pills | buttons | outline`, apart from `presentation` `row | column | dropdown |
icons | expand`), action menu orientation + icons that expand on hover, vertical tabs, *Shrink on scroll* for a fixed
horizontal header (small logo + menu + languages), full-screen collapsed website menu (`collapse: fullscreen`, slide
down / right), extras: back to top, accordion one open, reveal on scroll, section menu (`scope: section`), breadcrumbs
(`path` server / `history` client trail of record pages), search box = action menu item with the 27j Saved filter
action (typed text = `v.<NAME>`). Phases A (§1-2) → B (§3) → C (§4) → D (§5) → E (§6).

**`docs/development/27j DONE Saved-Filter-Action-Plan.md`** (2026-11-15, agreed; Phases A-C implemented, A-B committed, C (client only) not committed,
no browser check, §7-9; values from the record `{record: 'id'}` / `{field}` filled in by the server; shared `shared/src/site/cmsSavedFilter.js` = `srv/Website/SavedFilterLink.php`, designer
`savedFilterField.js`, site runtime `pageFilterRequest` / `filterInstanceState`, Explorer `state.pageRequest`): CMS action *Saved filter* =
a public query source + target page + values (stored as a reference, not a query); URL `?source=<id>&v.<NAME>=` (limits:
8 values, 200 chars, arrays of 10); every record module of the target page takes the result, read by the site runtime
(`runtime.filter`), not by the modules; missing values: Explorer asks for them (its filter form, filled in), other
modules leave their predicates out (at least one value for a parametrized source). Phases
A (constants) / B (values from the record) / C (same page, swap / scroll).

**`docs/development/27i DONE Website-Page-Templates-Plan.md`** (2026-11-12; rework 2026-11-13, review 2026-11-14, implemented in
both repos, not committed, no browser check):
- §9 (phase D): page templates built from the Add page form (`shared/src/site/cmsPageTemplates.js`, every element with a
  first value, placeholders and banners of `apps/website/public/assets/cms`, media setting `placeholder`); groups are grids,
  the page is the root group (`styles.page`), background video of a group = `data-h-bg-video`.
- §11 (review 2026-11-14): Add page = one popup, the form of the chosen template beside the list
  (`templateForms.createTemplateForm`, hide flags for Cover only); the page popup (`openPageForm`, pen of the root); the
  inline form beside the tree keeps only Own style (+ caption of a group), every other edit is a popup (pen / gear);
  phase F dropped; menu rollover = page description. Open: where to keep the sample images (§11.3). Blog / starter pack =
  phase C, to discuss.

**`docs/development/27h DONE Email-Form-Widget-Plan.md`** (2026-11-12, agreed and implemented in both repos, not committed, no
browser check, no real message sent): widget `email` written by the server (`srv/Website/EmailFormHtml.php`, display
inline | button + dialog), `shared/src/widgets/site/HEmailForm.js` asks the captcha and sends; `GET` / `POST
/api/{db}/external/email` (guests, same site, captcha in the session as legacy, 5 per hour,
`srv/ExternalService/EmailForm/`), recipient DT_EMAIL of the website else the db owner (`srv/Website/WebsiteContact.php`),
mail through `$mailSmtp` SMTP relay or the legacy mailer (`srv/ExternalService/Mail/`). Test `heurist/tests/EmailFormTest.php`.

**`docs/development/27g DONE Record-Page-Plan.md`** (2026-11-11, agreed; Phase 1 server implemented, not committed, no browser check, §5):
record page = ordinary CMS page with a Record cards widget in `mode: 'url'` (`CmsValidator::recordCards`), URL
`/{db}/site/{site}/{page}/{record}` (`&rec=`), `record.` field source, title / meta / canonical from the record, 404 without a
visible record, left out of website menus, action menu actions `recordPage` (page + record) and `back`. Phase 2 (§6-7, done, not
committed): actions None / Open record URL / Open record page / Saved filter (disabled) on Record cards, Record field (`data-h-link`),
media and gallery (Any record), shared `apps/website/src/designer/recordPageField.js` (Define new record page popup), links written by
the server (`PageContent::recordLinks`, `.h-site-rec-link`). Phase 3 (§8, done, not committed): navigator views (`{page}/{record}`),
hidden / record pages shown alone in scroll mode, Back = history back from this website. Later: caching, sitemap, RecordView element.

**`docs/development/33 DONE Actions-Tool-and-Batch-Updates-Plan.md`** (2026-11-10, plan 32 Phase 2; Field values implemented in both
repos, not committed, no browser check, §6): Explorer Actions tool `apps/explorer/src/tools/actions/` (lazy chunk; list of actions
by group, only Field values Add / Replace / Delete enabled; inline united field list + HEditForm with the Filter Builder row
(`HFilterBuilderItem` `fixedField`) as condition), scope shared with Export (`tools/toolScope.js`). Server job `record-action`
(`srv/Records/Actions`, one transaction per record via PATCH, skipped records reported, `srv/Records/Query/RecordScope.php`);
a stopped / failed job keeps its report (`JobContext::setPartialResult`); one selected record = PATCH (`meta.values`).
Test `heurist/tests/RecordActionTest.php`.

**`docs/development/32 DONE Field-PATCH-and-Batch-Updates-Plan.md`** (2026-11-10; Phase 1 implemented in both repos, not committed,
no browser check, §9): PATCH writes only the given fields (`RecordSaveService::patchFields`): `details` replace / `[]` delete
(refused for required fields), `detailsAdd` (multi-value fields), `detailsMatch` (value condition of the query format,
`FieldPredicateCompiler::valueCondition`), `addIfNone`, `?fields=` short answer, `meta.changed`. Title, calculated fields
and child titles only when they depend on a changed field: `srv/Records/Edit/FieldDependencies.php`, cache
`def-snapshot-dependencies.json` in the `entity` folder (legacy `cleanDefCache` removes it; `cfn` added to
`DbEntityBase`). Designer saves ask for the header only. Test `heurist/tests/FieldPatchTest.php`. Phase 2 (batch updates)
= plan 33 (job `record-action`).

**`docs/development/27f DONE Website-Layout-and-Helper-Widgets-Plan.md`** (plan 27 Phase 4b; phases A-E implemented 2026-11-07 in both repos,
not committed, no browser check, §10): navigation modes `reload|swap|scroll` (`layout` in 2-1187, tab *Navigation and layout*;
swap/scroll fetch the full page, `<section data-h-page>` + page styles scoped, `apps/website/src/siteNavigator.js`), header/footer
position classes + page hide flags, header templates + footer composer, HMenu options (one class for `menu` and `actionmenu`),
HLangSwitch (`language`), action menu (`actionmenu`, social = preset, Add record via Explorer public API `addRecord`), badges
(`badges`; Hosted at = `source: host`, `srv/Website/HostInfo.php`). No per-page script/CSS in v4 (§9.3).
Review 2026-11-08 (§11, not committed, no browser check): Saving spinner in the designer, Check of all pages + non-public
records (`/website/{id}/validate` → `records`, `srv/Website/CmsRecordReferences.php`, widget `apps/website/src/manager/WebsiteCheck.js`,
Check button in the designer), only db admins create websites and change owners of websites/pages (`assertOwnerRule`, `HRecordAccess.ownerLocked`).
Review 2026-11-09 (§12, not committed, no browser check): only used types in the record type filter of unconstrained pickers,
Width / Height of a file Record field, header position Fixed by default, Delete back in the Website manager. Round 2 (§13,
not committed, no browser check): header positions `fixed|scroll|slide|none` (slide = expand / collapse button,
`attachHeaderToggle`; Shrink removed), element `headerSet` (header default set arranged by CSS, the five header templates
removed), `layout.header.rows`, header / footer `theme` + own `colors`, banner 99-951 (`PageRenderer::layoutCss`), website
fields form `apps/website/src/manager/websiteFields.js` (New website popup on HEditForm, Header block of Navigation and layout),
Layout button below the page tree, HMenu collapses when it does not fit. Round 4 (§13.3, 2026-11-10, not committed): layout
sizes `header.height|width`, `footer.height`, fixed footer at the bottom of the window, field names in the part tree.

**`docs/development/31 DONE Temporal-Text-Language-Plan.md`** (DONE 2026-11-07, committed, no browser check): date text by
language, words in `shared/src/utils/temporalLocale.js` + `srv/Utilities/TemporalLocale.php` (not the localization files; `eng`, `fre`), `temporalToHuman(value, { language })`,
last parameter `$language` of `Temporal::toHumanReadable`; titles and exports stay English; `lang` in `POST /time` for timeline labels; 30-day months fixed in srv and client, not in hserv.

**`docs/development/28 OpenAPI-Rules-and-Database-Structure-Plan.md`** (draft 2, 2026-11-06; §11 = tasks moved from plan 20, 2026-11-07): API rules above,
endpoint table §2.4, hserv / srv split §2.5, domain / entity table with legacy tables and classes, special endpoints,
current → target mapping, dispatch through an entity registry + hooks + action handlers, database structure (table pairs,
`MEDIUMTEXT` + `dtl_Lang`, global ids). §9.7 revised 2026-11-06: `/sys/{entity}` is an accepted alias, `/{entity}?q=` = search.
`image` → `asset`, `schedule` → `output`. Open: terms domain, QName. Not for immediate implementation.

**`docs/development/28a DONE Unify-System-Entities-Plan.md`** (DONE 2026-11-07, committed; routes as a logged-in user and browser not checked; §7): `/{entity}` for user,
group, bookmark, reminder, tag; legacy `/users`, `/groups`, `/tag`, `/rem`, `/reminders` removed (not used by any client);
`t` = name, id or concept code; `/sys` over website, page, report, output; client off `/records`.

**`docs/development/30 DONE Custom-Report-System-Plan.md`** (phases 0-5 + §12-13 committed, no browser check; one name rule in `ReportTemplateStore` done 2026-11-07 (§14.1, uncommitted); 2-62 guard + legacy read-only 2-62 done 2026-11-07 (uncommitted); DONE 2026-11-12: css mode = plain text; §11): `/reports` removed, API
by record id only, entity `output` (UI Generated report), `/report/{id}/asset|execute|export`, `/output/{id}/asset|execute`,
template files keep their names (set once), generated files `{outputId}.{ext}`, test and generate stay jobs, one dialog Generated reports, Generate looks for outputs with the same query first. Review round 2026-11-07 (§12, not committed): New mode of Generated reports replaces the Generate popups, `term` translated in srv, count of the current result from the server.
§15 (2026-11-11, not committed): install notice with Install button when 2-1104/2-1105 are missing (bridge `definitionsChanged`);
constants renamed `RT_REPORT_TEMPLATE` (2-1104) / `RT_REPORT_OUTPUT` (2-1105), no aliases.

**`docs/development/27d DONE Website-API-Plan.md`** (2026-10-30, agreed and implemented in both repos, not committed, not
checked in a browser): website / page = first record-based entities on the generic record controller
(`/website/{id}`, `/page/{id}`, `meta.canEdit` + `meta.website`), `srv/Records/Entity` registry + handler,
`srv/Website/WebsiteEntityHandler`, `assign` (menu add / move with index / remove), `page/{id}/import` (module
publish), `execute` (build job), setup returns local `codes`; `WebsiteController` keeps only pages; group-1 rule for
new pages removed. Client `WebsiteClient` on the entities (pages list = `/records` search). Tests: heurist
`tests/WebsiteEditTest.php` 54 pass, JS 1,521 pass. 27c can now be implemented on this API.

**`docs/development/09 Expansion-Levels-Graph-and-Data-Plan.md`**
- Phases 1–2 (rule builder, Graph levels, Explorer `editRules`/`updateRules`) are
  implemented and committed (`ec2aef1`).
- §11 (relationship predicates `rt`/`rf`/`related[:N]` and path notation `r<field>`) was
  agreed 2026-09-29 and is in commit `8aa2890` (client) / `9bca7dafe` (server).
- **Next: Phase 3 — Data module** (§7): shared `expansionLevelQuery()` in
  `shared/src/data/expansionRules.js`, level selector in `h-recordlist-toolbar`, second
  `HRecordList` filtered by the main list's selection.
- Phase 4 (Map, Timeline) is postponed.

**`docs/development/10 DONE Query-Trace-and-Termination-Plan.md`** (2026-10-01): `debug=1|2` section on
srv/ endpoints, query trace panel under `h-dsa`, Stop (rail, QSE veil, Graph), statement time
limit + `POST /records/cancel`, recLinks candidate pre-filter, Map/Graph guards. Implemented,
not committed, not yet checked in a browser.

**`06 Explorer-Authoring-Dock-and-Compact-Mode-Plan.md` Part C** (2026-10-03): compact QSE in
five panes, Vertical (west) / Horizontal (north) placement from the QSE Layout menu, More
remembered, query trace panel hidden. Implemented, not committed, not yet checked in a browser.

**`docs/development/11 Getting-Started-Plan.md`** (2026-10-03): Phases 1–2 done (last history
entry reopened at start, first-visit welcome popup, Getting started in Explorer configuration,
guided tour `ui/ExplorerTour.js` + `explorerTourSteps.js`, texts in
`user-manual/explorerGettingStartedEng.htm`), not committed. Next: Phase 3 content (recordings
from Artem).

**`docs/development/12 DONE Smarty-Reports-Plan.md`** (2026-10-04): Custom Report / Report Schedule
record types (edited via `editRecord`), `srv/Reports` API with a renderer interface implemented
in hserv, generic background jobs (`srv/Jobs`, JSON job files), new app `apps/reports` loaded
lazily in Explorer Tools mode, shared `HSmartyEditor` (CodeMirror 6) + `HFieldTree` moved to
shared, later port of the Smarty engine to `srv/`. Codes: RT 2-1104/2-1105, DT 2-1182..1184,
file name DT_FILE_NAME 2-62. Phase 1 (server: `/api/{db}/reports`, `POST /reports/setup`, `allowDynamicReports`)
done; Phase 2 (`/api/{db}/jobs`: background jobs in `srv/Jobs`, `report-preview` / `report-generate`,
cron `runReportSchedules.php`) done (heurist repo); Phases 3-5 (2026-10-05, this repo): shared
`JobClient`/`HJobMonitor`/`ReportTemplateProvider`, new app `apps/reports` (Report tool in Explorer,
lazy), `shared/src/smarty/` (`HSmartyEditor`, CodeMirror 6, tokenizer, snippet builder), `HFieldTree`
moved to `shared/src/widgets/field-tree/`. Four review rounds by Artem (2026-10-05); round 4: full-screen
template editor in three panes, `HCardinalLayout` moved to `shared/src/widgets/layout/`, multi-select
field tree with the legacy per-field insert dialog. Phase 6 (2026-10-05, heurist repo): srv Smarty engine
`srv/Reports/Smarty/`, jobs in `srv/Reports/Jobs/`, used by the new API (no switch),
`tests/ReportEngineCompareTest.php` shows the same output. Nothing committed; not yet checked by Artem.

**`docs/development/13 DONE Export-Plan.md`** (2026-10-06): port of record export to `srv/Records/Export`
as a background job type `export` (no HTTP streaming endpoint — reasons in the plan), formats
csv/tsv (one file per record type, zipped), json (`/records` envelope), geojson (`GeoJsonStreamWriter`),
kml, xml (importable HML core), gephi (GEXF); private result file via `GET /jobs/{id}/result`; Export
tool in Explorer (lazy chunk `apps/explorer/src/tools/export/`); enum outputs use the report names
`term|code|conceptid|desc|internalid`. Phases 2-5 implemented 2026-10-06 (both repos), not
committed, not yet checked in a browser; server test `tests/ExportWriterTest.php`.

**`docs/development/14 DONE Record-Editing-Plan.md`** (2026-10-12, DONE 2026-10-26): srv write API for system records
(POST insert / PUT / PATCH / DELETE on `/records/{id}`, format input = GET output), generic `RecordValidator`,
`RecordStore`, shared `HRecordEditor` used only for whitelisted system types (QS, reports, map docs/layers/sources,
CMS), Explorer `RecordEditorHost` with special fields, bridge `canEditRecordType`, QS save via PATCH. Phases 1-3
committed (heurist `81526abd7`, explorer `3423c49`). Title mask fill (`srv/Records/Edit/TitleMask`, port of legacy fill only) and calculated fields on save
(`CalculatedFields`, srv Smarty) done 2026-10-13, not committed; `tests/TitleMaskCompareTest.php` = legacy.
Phase 4 (Records manager) deferred.

**`docs/development/14a DONE Edit-Form-Plan.md`** (2026-10-17; committed, format agreed, documented in `docs/development/Edit-Form-Format.md`; openEditForm dropped; not DONE: consumers §19 item 3): generic `HEditForm` made from JSON
(`heurist-edit-form/1`, `shared/src/data/editFormSchema.js`, `shared/src/widgets/edit-form/`), `HRecordField`
moved to `edit-form/HEditField`, HRecordEditor uses HEditForm; `showWhen` in JSON, `onReady`/`onChange` hooks;
temporary left rail tool *Test edit form* (`apps/explorer/src/dev/`). Phases 1-2 done, three review rounds;
HSymbolEditor moved to HEditForm (`symbolEditorForms.js`, group `columns`). Not committed. Next: bridge
`openEditForm`, then report/config/crosstab forms.

**`docs/development/15 DONE Data-Access-Layer-Plan.md`** (2026-10-13): agreed. Phase 1 (DatabaseSettings, DefinitionLookup as the only definitions reader, one concept-code rule, ConceptCode.php removed, tests/DefinitionLookupTest.php) and Phase 2 (`Records/Store/`: RecordSchema, RecordRepository, RecordAccess, RecordStore moved there; FileRepository/UserGroupRepository started; all record reads outside the search compiler moved; tests/RecordRepositoryTest.php) and Phase 3 (FileRepository, UserGroupRepository complete, DefinitionLookup::groupName removed; tests/FileUserRepositoryTest.php) and Phase 4 (compiler writes table keys `{records}` etc. resolved by `Compiler/SqlTables`; one visibility rule `RecordRepository::accessSql`; facet SQL error for non-owners and `access:` list fixed; value visibility only on output via `RecordRepository::valueVisible`, search does not check it) and Phase 5 (tests/DataAccessBoundaryTest.php passes, empty exception list) done 2026-10-13, not committed. Phase 6 (plan 14 title mask + calculated fields) done too: plan 15 complete, not committed. srv code must not query
Records/recDetails/recLinks/files/users/def* tables directly; only `DefinitionLookup` (one concept-code rule,
lazy per item), `RecordRepository`/`RecordStore` + `RecordSchema`, `FileRepository`, `UserGroupRepository`,
`DatabaseSettings`; boundary test. Plan 14 title mask fill and calculated fields wait for its Phases 1-2.

**`docs/development/16 DONE Compact-Toolbar-Plan.md`** (2026-10-13): toolbar position *In panes* (config
`panes`, was *Compact* until 2026-10-14; not the narrow-screen compact mode): left rail as a small row
at the top of the West pane with a gear menu and `«`/`»`, Search hidden, no right rail, pane tabs
(`ui/ExplorerPaneTabs.js`), divider buttons and maximize in shared `HCardinalLayout`; all switching in
`ui/ExplorerPaneToolbar.js`. Part 1 committed (`bb44f67`). Part 2 (2026-10-14): tools (Report, Crosstabs,
Actions, Export, Publish) are pane modules (`tools/ExplorerToolModule.js`; Tools mode removed), *Unused*
bucket in the configuration (Result can not go there), pinned-button height fix. Parts 3-4 (2026-10-14):
simplified interface `isSimplifiedUI` (fixed layout, QSE in Result via heurist-data `setHeaderContent`,
Data module simplified settings and toolbar Sort / See-hide owners). Not committed, not yet
checked in a browser.

**`docs/development/17 DONE Symbology-and-Thematic-Map-Editors-Plan.md`** (2026-10-13): ports of the legacy
symbol editor, thematic map editor and image filter to `shared/src/widgets/symbology/`, shared
symbology core (`shared/src/symbology/`), range definitions (`shared/src/data/ranges/`, for crosstabs
later), DT_SYMBOLOGY in the record editor (Style / Thematic maps), Map module on the same editors with
PATCH save; legacy `editSymbology` bridge removed (both repos); 2026-10-14 a new `editSymbology` bridge (Explorer opens
the shared editors, Map saves) and `openHelp` (module manuals in Explorer, `useHostHelp`). Implemented, not committed, not checked in a browser.

**`docs/development/18 DONE Record-Edit-Form-Cosmetics-and-Summary-Plan.md`** (2026-10-14, DONE 2026-11-07; Phase 2 done by plan 20 4a/4b): record edit form
cosmetics (hover remove/clear and eye icons, Add/Translate after the label, label colours by requirement,
radios for ≤5 flat terms), shared form layout options `labelPos`/`inputPos` (`widgets/form/formLayout.js`,
also in HSymbolEditor), "Non-standard fields" group, Record summary pane (Admin, Linked records via
RecordView code, Scratchpad; Private/Tags = Phase 2, needs srv). Phase 1 implemented, not committed.

**`docs/development/19 DONE Temporal-Editor-Plan.md`** (2026-10-17): port of the legacy temporal editor:
`shared/src/widgets/temporal/` (popup `HTemporalEditor`, `temporalValues.js` JSON ↔ form values, four form
JSONs), date fields of edit forms = `HInputTemporal` (date input + Show raw + Edit; `temporal: false`
suppresses). Gregorian only; native calendars later. Implemented, not committed, not checked in Explorer.

**`docs/development/20 DONE System-Data-Transition-and-Files-Plan.md`** (DONE 2026-11-07; open tasks moved to plan 28 §11): all data
(not definitions) in the Records/recDetails format; files RT_REGISTERED_FILE 2-1106 on `/files` (read, chunked upload,
`LegacyFileStore` / `RecordFileStore`, `FileWriteService`), `/{domain}/aggregate`. **Phases 4-5 redesigned 2026-10-22
(§10):** `/sys` itself gets the record format (numeric `rec_RecTypeID`, details by field id, `fields=_all`) and CRUD,
no `/system`; tags stay in `usrTags` for good; editors = HEditForm on hard-coded `/rst`-format structures (also files);
order 4a tags (+ `srv/System/Entity` base classes, Files on them, HTagManager, Summary → Tags) → 4b bookmarks,
reminders → 4c saved filters → 4d users, groups (password write-only), entity-image mode of HInputFile.
**Phase 4a done 2026-10-22 (§10.8), not committed:** `srv/System/Entity` bases (Files on them), `srv/System/Tags`,
`srv/Records/UserData`, `SystemEditController` (`/sys/tag` writes, assign, merge), client `TagClient`, `HTagManager`,
`HTagSelector` (Summary → Tags), Explorer "Manage tags"; definitions imported (Tag 2-1109 = 137 ... Reminder 2-1111 = 136,
fields 2-1189..1193). **Phase 4b done 2026-10-22 (§10.10), not committed:** `srv/System/Bookmarks` (private note
AES-256-GCM `PrivateInfoCipher`, key `$privateInfo_Secret` per installation, owner only; legacy DbUsrBookmarks and
recordSearch decrypt), `srv/System/Reminders` (Send now = legacy mailer closure, `POST /sys/reminder/send`), shared
`System/Entity/EntityRecordOutput`; client `systemEntities.js` (hard-coded `/rst` structures), `UserDataClient.js`,
`widgets/user-data/HRecordPrivate` (Summary → Private, popup forms, sent at once); tests
`SystemBookmarkReminderTest.php`, `shared/test/userData.test.js`. **File editor (§10.11, 2026-10-23, not committed):**
hard-coded file structure by type (`fileEditStructure`), HRecordEditor `structure`/`structurePane`/`summarySections`/
`linkedRecords`, HInputFile `replace` mode, srv MIME rule + tiled replace fix; MIME vocabulary SQL
`docs/development/20-mime-vocabulary.sql` + `20-file-extensions.sql` for Artem to review. **4d users and groups (§10.13,
2026-10-23, not committed):** /sys/user, /sys/group in the record format + writes (fields by DT_* constants, codes in
`srv/System/Users/UserGroupCodes.php`; user codes 2-1194..1199, 2-9, 2-1189, 2-37, vocabulary 2-10566 given 2026-10-24; group membership = relmarker 2-1200, plan 24), members action, entity images
(`EntityImageStorage`, `/sys/{type}/{id}/image`), Explorer "Manage users" / "Manage groups". Next: 4c saved filters.
Open points §10.7. Each phase
needs its own planning session.

**`docs/development/21 DONE Record-Manager-and-Pointer-Modes-Plan.md`** (2026-10-22): DONE. HRecordManager, pointer
modes, HRecordAccess, every record type in HRecordEditor, Explorer editor mode, built-in filter forms. Leftovers moved
(§11): tags/bookmarks → plan 20; remote video/audio players → files task; rich blocktext editors → own task; srv save
gaps → a later plan; configuration → future.

**`docs/development/22 DONE Relationship-Marker-Input-Plan.md`** (2026-10-22, DONE): `HInputRelmarker` for relmarker fields
(relation type ▸ target, Edit / View of target and relationship record, delete after a warning, no visibility eye),
popup `shared/src/widgets/relationship/relationshipDialog.js` (HEditForm with source / type / target; Create Link,
Save and Edit Attributes), data `shared/src/data/relmarkerRelations.js`, reverse fields in the last group
"Relationships from other records" (`reverseRelmarkerGroup`), a new record is saved before its first relationship.
Committed (`b07bc66`, `3df305f`), checked by Artem.

**`docs/development/23 DONE Large-Records-Plan.md`** (2026-10-22): DONE, committed (`3df305f`). Configurable limits
(Explorer configuration *Record View and Edit limits*, `runtime.recordLimits`), Linked from groups with counts,
HEditForm `lazyGroups` / `setViewFilter`, automatic groups, HEditField `valueLimit`, lazy HValueCombo picker,
Structure west pane `HStructureTree`. Future tasks (§15): PATCH save of changed fields, batch update of records.

**`docs/development/24 DONE Relationship-Manager-Plan.md`** (2026-10-24, DONE): one-to-many relationships. HRecordManager mode
`relations` (`shared/src/data/relationStores.js`: relationship records or group memberships; toolset per list item via
HRecordList `recordTools`; "Find or Add" in `select_multi`; writes at once), repeatable relmarker fields get "Manage
relationships" (HEditField `isManagedRelmarker`), group / user forms edit memberships through relmarker 2-1200.
Checked by Artem; three review rounds (built-in Extended view in the manager, /sys thumbnails and title search, tabs).

**`docs/development/25 DONE Text-Editing-and-Translations-Plan.md`** (2026-10-24): translations as value rows with
the language code and *Insert translated value* (DeepL through the legacy `usr_info.php translate_string`,
`meta.translator`), blocktext `text · wysiwyg · codeeditor` (TinyMCE 8 / CodeMirror 6, one live editor,
`shared/src/widgets/rich-text/`), viewer blocktext HTML (`recordview/richTextHtml.js`), *Record editor* options in
the configuration, reverse group as closed accordion, `heurist/tests/StoredTextTest.php`. DONE, committed; round 2 browser check pending.

**`docs/development/26 DONE Virtual-Parent-Pointer-Plan.md`** (2026-10-24): DONE, committed; browser review pending. Snapshot format 8 adds structure `createChild`; HDbDefs parentLinks/isChildRectype; transient Parent record field and creation warning in HRecordEditor, context through RecordEditorHost, forward-only assignment via RecordEditClient; HFieldTree parent branches reuse incoming `lf` paths with linked-from off. Server RecordRepository.parentLinks derives parents through existing link reads; existing title aliases and Smarty fN/fNs use virtual values, affected child titles refresh on parent saves. 1,405 JS tests, 13 isolated PHP checks and all seven builds pass. Review fixes 2026-10-25 (§11): DT_PARENT_ENTITY constant instead of the concept code, `DefinitionLookup::childLinks/childFields`, faster parentLinks and child title refresh. Legacy schema edits retain the existing title-regeneration workflow. See plan for validation and compatibility boundaries.

**Reports in HRecordEditor (2026-11-05, both repos, not committed, not checked in a browser; note at the end of plan 12):** report and schedule
records in HRecordEditor, all writes through the common record workflow (entities `report`, `schedule`, `srv/Reports/ReportEntityHandler`), schedule query = 2-12 without parameters, language in the
schedules list and in the test run. `rst_EntryMask` is not supported in the new editor or srv (plan 21 §10). Artem: remove 3-1083 from 2-1105.

**Next tasks (Artem, 2026-10-22):** 1) plan 20 Phases 4-5 (tags, bookmarks, reminders; then saved filters, users,
groups); 2) files: file record structure, test of the file edit form and manager, players for external video and audio
services (thumbnail in Record View and editor, native player when expanded); 3) rich HTML and code editors for
blocktext (TinyMCE, CodeMirror).

**`docs/development/27 CMS-and-Web-Publishing-Plan.md`** (draft 3, 2026-10-26; plan 28 deferred, new phase 2 = Website manager `apps/website/` replacing PublicationService): general directions only, each
phase gets its own plan. Website format v4 (HTML = structure, styles and instance configuration apart, field 2-49 = 4,
not reachable from legacy UI), live and built publication, URL `/{db}/site/{site}/{page}`, PageController (sync) and
HFilter taken from the earlier publication plan (now replaced), legacy conversion in the designer. Depends on
**plan 28 "OpenAPI rules and Database structure"** §7 (`sysRecords`/`sysRecDetails` for system record types, `MEDIUMTEXT`
value + `dtl_Lang`), table conversion deferred 2026-10-26; its server side follows plan 27d. **Phase 1 plan: `27a DONE Website-Format-v4-Plan.md`** (implemented 2026-10-26, both repos, not committed, not yet checked by Artem): heurist `srv/Website/` + `WebsiteController` (`/{db}/site/{id}[/{page}]`, `/api/{db}/website/{id}/check|setup`), `StoredCss`, page translations 2-1202 (missing in reference db 2 - Artem creates it), legacy viewer refuses 2-49 >= 4; client `apps/website` (target port 5180: site runtime, tabs/accordions, `HMenu`), `direct.js` for map/timeline/graph/explorer with `page.css` split, `shared/src/site/cmsDocument.js` + shared fixtures `shared/test/fixtures/cms-v4` (also run by `tests/CmsFormatTest.php`). Test pages kept in osmak_mapping: site 207627, standalone 207628/207629. Phase 2 plan: **`27b DONE Website-Manager-Plan.md`** (implemented 2026-10-26, both repos, not committed, browser check
pending): Website manager `apps/website/src/direct.js` + `src/manager/` as Explorer tool `publish` (Websites),
`HostAdapter.publish` → `POST /api/{db}/website/publish` (server builds the standalone v4 page), PublicationService
removed, `srv/Website/WebsiteEditService`, job `website-build` (ZIP), endpoint `/website/{id}/validate` (was `check`),
`tests/WebsiteEditTest.php`. Open: owner group 1 of new CMS pages (§10). Review round 1 (2026-10-28, §11): Website
manager over the whole screen (not a pane module any more), opened from the Explorer options menu with *Publish this
view*. Item 10 (§11.3): publish form `ui/config/explorerPublication.js` (public filters only: saved filters of group 4 +
public query sources, by id), published Explorer without rails/QSE/lists/history (`core/publishedView.js`), shared
`widgets/filter/HFilter.js`; guests may GET `/sys` (heurist `api.php`; access rule gives them group-4 filters only).
All done, not committed, not checked in a browser; review rounds 2-3 (2026-10-29, §11.4-11.5) done, not committed.
**Phase 3 plan: `27c DONE CMS-Designer-Plan.md`** (DONE 2026-11-02, committed, checked by Artem; leftovers moved to
phase 4, §27): full-screen designer `apps/website/src/designer/` (`CmsDesigner`, `CmsPreview`,
`designerData`, `designerDialogs`) from the Website manager (*Open editor*) inside Explorer only; website tree (drag and
drop = `assign`, add page Title + Preset, delete with sub pages delete / move up, Styles saved at once), preview iframe
`?design=1` without reloads (draft into header/main/footer, mounted instances kept; outside the designer the page opens
`explorerViewer.html?mode=cms&site=&page=`), part tree + element picker + properties; draft per part, Save = PATCH of
changed fields + `rec_Modified` per record, undo/redo, 409 Reload/Overwrite; translations; shared
`shared/src/site/cmsEdit.js` (record document) and `shared/src/widgets/tree/HTree.js`; format: `styles.kinds` /
`styles.presets` / `data-h-style` / control `group` (JS + PHP + fixture), starter kinds and presets. Texts and
captions with translations in the shared popups `shared/src/widgets/translation/` (`HTextTranslationDialog`,
`HTranslationDialog`, also used by the record editor; translation service `POST /api/{db}/external/translate`).

**Phase 4a plan: `27e DONE Website-Templates-and-Content-Sources-Plan.md`** (draft 2, agreed 2026-11-04; phases 1-5 implemented
2026-11-04 in both repos, not committed, not checked in a browser, see §17):
static text; one field of a record in `data-h-text` (`data-h-field="207439.2-1"`, also `website.` / `page.`, snapshot in
the element); three widgets: Custom report (schedule output per language, schedule gets DT_LANGUAGE 2-967), Record cards
(manual ids or query + card template, hard limit 50), Media gallery; server generator by classes, HSlider and HMenu over
server-written elements, options in `h-site-config`. Server: `GET /records/{id}/{field}` and a language
option of the report renderer (both done). Templates: page Team, Website header. §28 (2026-11-07, not committed): Generated Report
falls back to another language, preview of the file, the Generated Reports panel of apps/reports in the form (bridge `createReportOutputsPanel`),
`display` full / cut (100 KB + Show more) / link. §29: cards grid in the designer, query as the special field with the Filter Builder, card template
picker, presentation List / Carousel / Slideshow, `<<` `>>` from 6 slides. **Next: browser check, localization texts.** Phase 4b (other helper widgets) later. 27c §28-§38 (designer cosmetics, grid,
media element `data-h-media`, strict custom CSS, IIIF, record manager kept per field) done 2026-11-03, partly committed.

**`docs/development/29 DONE Module-Configuration-and-Publish-Plan.md`** (draft 1, 2026-10-28): one agreed option table
per module (map, timeline, graph, data, recordview; columns incl. adv / configuration / website / publication / help),
HEditForm JSON forms that replace the hand-written configuration dialogs one by one (HEditForm gets `advanced`,
`modes`, `forced`, `termsSource: 'smartyTemplates'`), shared `ModuleConfigurationDialog` with Reset, common
configuration API (incl. `describeConfiguration` for AI agents, `publish({target})` without UI), test popup with
module and mode selectors, Publication section New page | Update the page (any standalone page of the module type,
since plan 27d a `/records` search by `WebsiteClient.pages`). `options.ui.language` for all modules; Data `nativeControls.sort` / `showOwner`.
Phase 1 agreed 2026-10-28. Phase 2 done 2026-10-28, not committed (§16): HEditForm rules (`req` optional/forbidden,
`modes`, `forced`, `simplified`, `keepHidden`, `emptyLabel`, `resolveTermsSources`), Timeline defaults/schema, new keys,
five form JSONs `apps/<m>/src/ui/config/<m>ConfigurationForm.json`, configuration entries `apps/<m>/src/configuration.js`
(allowed by the architecture test), `shared/src/ui/config/ModuleConfigurationDialog.js`, Explorer Options → *Test module
configuration*. Phase 2 committed. Phase 3 (§17) done: all five modules on the common form. The form opens in Explorer's
window (bridge `openConfiguration`), and Explorer publishes (Publish to section; page list by a `/records` search since 27d). Phases 3-4
committed (all modules on the common form, Explorer publishes; module language rule `moduleLanguage()`). Phase 5
(2026-10-28, §18, not committed): configuration API on all modules through shared base classes
`shared/src/host/HeuristModuleConfigurationApi.js` / `HeuristModulePublicApi.js` (get/set/patch/reset, validate,
describeConfiguration for AI agents, getState/setState, event `heurist-module-configuration-changed`); every module
has a `Heurist*ConfigurationApi` (`viewerMode: 'configuration'`); no `publish()` on modules (Explorer only).

Also still open: `06 Explorer-Authoring-Dock-and-Compact-Mode-Plan.md` (narrow-screen leftovers).
