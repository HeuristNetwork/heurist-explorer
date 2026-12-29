# 27q5 Story map: places editor (map editor mode "story element")

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

**Status: proposal 2026-12-14 (Artem, item 4 "Story Map - map editor"); agreed the same day with the answers of §12;
phases A-E implemented 2026-12-14 (§13), committed, no browser check. Review 1 (§14, 2026-12-15): pen of a place, places of the whole story selectable, neighbour places as a checkbox with a list — implemented, tests pass, deployed (explorer, website), not committed, no browser check. Review 4 (§15, 2026-12-22): thematic map button, neighbour places by geometry type, double click centres, Connect / Animation below the context, playback — implemented, tests pass, deployed (explorer, website), not committed, no browser check. Review 5 (§16, 2026-12-22): context title, path animations in drawing mode, icon column, Animation duration — implemented, deployed (map, explorer, website), not committed; the path animation checked in headless Edge. Change §17 (2026-12-28): places dragged between the lists — implemented, tests pass, not built, not committed, no browser check.**
Follows `27q4 DONE Story-Map-Patterns-and-Animation-Plan.md`.

## 1. Context

Today the begin / transition / end places of a story element are set like this: open the story element record, then
its Place record, then the Map editor of the geo field of the Place — one place at a time, and the map does not show
the other places of this element or of the story.

The new places editor shows the places of one story element in three lists (Begin, Transition, End), the map editor
for the selected place, and the story around it. The drawing panel of the Map gets smaller and can be collapsed to
icons.

## 2. What exists

| What | Where |
|---|---|
| Modes of the map editor: `full` (a geo value: points, lines, polygons, paste WKT / GeoJSON), `image` (extent of a map image layer, the image in the rectangle), `rectangle` (extent of a map document), `filter` (extent of a spatial filter). No other mode. | `apps/map/src/draw/DrawController.js` `normalizeOptions` |
| Drawing panel (Allow multiple objects, Set style, Add / Get Geometry, Zoom, Clear all, Cancel, Save) | `apps/map/src/ui/DrawPanel.js`, `apps/map/src/style.css` |
| Map editor dialog of Explorer: a Map instance in a full-screen dialog, `beginDrawing` / `heurist-map-drawing-finished` | `apps/explorer/src/core/EditorServices.js` `drawOnMap` |
| Places of a story: geo field paths by role, the story map's or the element's own (field Animation and Styles 2-1090) | `storyMapModel.js` `normalizeStoryMapSettings`, `storyMapPatterns.js` `elementMapSettings`, `effectiveMap` |
| Go to selector, Add story element (one level link or "too complex") | `shared/src/widgets/storymap/HStoryMap.js` `_renderToolbar`; `storyMapModel.js` `storyElementLink` |
| The whole story in grey | `storyMapBinding.js` `STORY_STYLE`, `showStory` |
| Connect / Animation choices, symbology per role | `storyMapStyles.js` `CONNECT_TERMS`, `ANIMATION_TERMS`, `storyStylesFields` |
| Records in an extent | query `{"geo":{west,south,east,north}}` (`shared/src/utils/geoExtent.js`), server `geo:within` (`srv/Records/Query/Parser/RecordQueryParser.php`) |
| Map popup: id and title of a record, no buttons | `apps/map/src/ui/popup/MapPopupController.js` |

## 3. Decisions (proposed — to agree)

1. **A separate full-screen dialog**, not a mode switch of the Story map editor. The editor's own map shows the story
   with animations and Play; a drawing session on the same map would mix the two. The dialog is opened by a new button
   **Edit places** (`fa-map-location-dot`) on the toolbar of the story, beside *Add story element*, for the current
   element (in the editor only, as Add story element). After Save the story is read again and the element stays
   current.
2. **The panel of the story element is on the left** (about 260 px): three lists need height.
3. **The panel is in Explorer** (`StoryPlacesEditor`), the Map module is driven through its public API only
   (architecture rule). The Map module gets two generic additions: the compact panel (§4) and popup actions (§8).
4. **Save at the end, as Artem suggests.** All changes stay in memory: new Place records, changed geometries, order,
   removed values, styles, connect, animation. **Save** writes all of them, then the story is read again; the dialog
   stays open. **Close** asks Save / Discard / Cancel when something is not saved. A Place added and removed again is
   never created; one Discard undoes everything. Another story element can be chosen without saving: its changes stay
   in memory (a dot in the selector).
5. **Styles, Connect and Animation of the dialog are the element's own** (field Animation and Styles 2-1090, empty =
   as the story map). Without that field in the element type they are disabled, with a title that says why.

## 4. Compact drawing panel (all modes)

- Narrower buttons, smaller vertical gap (`h-compact`, font primitives only).
- A toggle collapses / expands the panel (kept in localStorage). Collapsed: icon buttons with titles —
  `fa-palette` Set style, `fa-upload` Add geometry, `fa-download` Get geometry, `fa-magnifying-glass` Zoom to,
  `fa-eraser` Clear all, `fa-xmark` Cancel, `fa-check` Save; *Allow multiple objects* as an icon toggle (`fa-clone`).
- New drawing option `hostActions: true`: Cancel and Save of the panel are hidden (the places editor has its own).

## 5. Fields of the lists

- The places of the element: `effectiveMap(settings.map, element.map).places`.
- Editable paths: `rty:dty` (a geo field of the element) and `rty:lt<ptr>:<place type>:<geo>` (a pointer to a Place
  with a geo field). A deeper path or a relationship: the list shows *Too complex - edit in the record editor*
  (as Add story element).
- A role without fields: no list. A role with several fields: **+** opens a menu of the fields.
- "Place record" = a record of the type of the path (the target of the pointer field).
- New pure function `storyPlaceFields(paths)` in `storyMapModel.js` → `[{role, kind: 'geo'|'pointer', field,
  placeType, geoField}]` or `{reason: 'complex'}` (with tests).

## 6. The dialog

Left panel, top to bottom:

- **Story element** selector (as Go to, without the start / end info) and a pen: the record editor of the element.
- **Begin**, **Transition**, **End** lists (not input fields). An item: a pointer shows the truncated title of the
  Place; a geo value shows *Place N* (numbered when opened, not renamed after a reorder). Items are dragged to
  reorder within their list, or to another list (§17). Each item has **−** (remove the pointer from the element / clear the geo value; the
  Place record stays). Each list has **+** and **palette** (symbology of the role).
- One selection over the three lists; the first begin place is selected when opened.
- **Connect the places** and **Animation** selects.
- **The whole story** checkbox: the places of all elements in grey (`STORY_STYLE`), from the story already read.
- **Neighbour places** button (§7).
- **Save**, **Close**.

Centre: a Map instance in drawing mode `full`.

- Selecting an item: the drawing of the item before is kept in memory (`getDrawing`), the new one is drawn
  (`setDrawing`).
- The other places of the element and its line are a layer with their role styles, redrawn after each change
  (`elementFeatures`), so the element is always seen whole.
- A Place: the first value of its geo field. A Place pointed to by other records is changed for them too: the list
  shows *Used by N other records* under the selected item when N > 0 (dropped if it costs too much).

**+** on a pointer list: a new Place record of the place type named `Begin|Path|End for story <element title>`; it is
created on Save (POST `/records/0`) and its id added to the pointer field of the element. **+** on a geo list: a new
empty value, drawn at once. When the Place type has other required fields the error of the server is shown and the
element is not written.

## 7. Neighbour places

The button toggles: show → hide → show again (read again in the current extent). Query
`[{"t":"<place types>"},{"geo":{west,south,east,north}}]` on `/map`, limit 500, points only, the default style. No new
endpoint.

## 8. Use a place of the map

Map public API: new `setPopupActions([{id, label, icon}])`; the popup shows the buttons under the id and title and
sends `heurist-map-popup-action` `{action, recordId, layerId}`. Bridge change in the order of CLAUDE.md
(`shared/src/contracts` / `shared/src/host`, Map public API, `docs/integration.md`); no legacy wrapper (Explorer only).

The places editor gives three actions: *Use as begin / transition / end place* — only for roles with a pointer field;
a role with only a geo field gets a copy of the point.

## 9. Save

For each changed element: (1) POST the new Places; (2) PATCH the changed geo values of Places; (3) PATCH the element:
the whole value lists of the changed pointer and geo fields (their order is the order of the places) and 2-1090
(`RecordEditClient.patch`, plan 32). Then `HStoryMap.refresh()` and `goTo(element)`.

## 10. Phases

- **A** Compact, collapsible drawing panel; `hostActions` (Map).
- **B** `storyPlaceFields` + tests; the dialog: selector, three lists, drag, select → draw, layer of the other
  places, + / −, Save / Close; Edit places button.
- **C** Palette, Connect, Animation (2-1090).
- **D** The whole story, Neighbour places.
- **E** Popup actions (bridge) and *Use as … place*.
- Localization (explorer, map: `_eng`, `_fre`), user manual (story map).

## 11. Checks

- `npm test`; builds of explorer and map, deploy.
- In the browser (osmak_mapping, Demo_Presentation: Slavs, Magyars): Edit places; select begin / transition / end
  items, move vertices, reorder, add a Place (its name), remove one, Save → the story shows the new path; The whole
  story; Neighbour places (at most 500, points, toggle); popup *Use as end place*; the collapsed panel; the geo field
  editor and the extent editors still work with the compact panel.
- Popups of other layers while a drawing session is active (Leaflet.draw may catch the clicks: then popups only when
  no vertex is being edited).

## 12. Open questions — answered (Artem, 2026-12-14)

1. Drag between the lists? **Only within a list.** Changed 2026-12-28: also between the lists (§17).
2. Connect / Animation / palette change the story map too? **Only the element** (its field 2-1090).

Artem: implement all phases at once.

## 13. Implementation (2026-12-14)

| Part | Where |
|---|---|
| Drawing options `hostActions` (panel without Save / Cancel) and `editOnLoad` (vertex edit after every `setDrawing`); `stopDrawingEdit` before the drawing is replaced or cleared | `apps/map/src/draw/DrawController.js`, `apps/map/src/engine/LeafletMapAdapter.js` |
| Compact panel: icon + label buttons, 140 px, gap 3 px; toggle (`fa-angles-right/left`) to a column of icons, kept in localStorage `heurist-map-draw-panel-collapsed`; *Allow multiple objects* is an icon toggle (`fa-clone`) | `apps/map/src/ui/DrawPanel.js`, `apps/map/src/style.css` |
| `setPopupActions` and `heurist-map-popup-action`; the buttons below the popup content (wrapper, the content renders itself again on Back) | `MapApplication.setPopupActions`, `handleFeatureClick`, `MapPopupController.buildActions`, `HeuristMapPublicApi`, `docs/integration.md` |
| `storyPlaceFields(places, rectype)` | `shared/src/widgets/storymap/storyMapModel.js` |
| *Edit places* button (option `editPlaces`) for the current element (End info: the last element) | `HStoryMap._renderToolbar`, `_editPlaces` |
| The dialog | `apps/explorer/src/tools/storymap/StoryPlacesEditor.js` + `.css`; `StoryMapTool._editPlaces`; Explorer option `mountPlacesMap` (direct Map, `viewerMode: 'draw'`, map documents can be chosen as background) |
| Tests | `shared/test/storyMapModel.test.js`, `shared/test/hStoryMap.test.js`, `apps/map/test/draw/drawController.test.js`, `apps/map/test/ui/mapPopupController.test.js`, `apps/explorer/test/storyPlacesEditor.test.js` |
| Localization, manual | explorer and map `_eng` / `_fre`; Explorer manual, Story map section |

Details and deviations:

- The places are read with `/records` (the element, then its Place records in one call); WKT ↔ GeoJSON with
  `wellknown` (already a dependency of the Map).
- The selected place is the drawing; the other places of the element and its line are one inline layer (popup off; a
  click on one of them selects it in its list). The line is redrawn when the selection changes or a shape is drawn /
  saved in the edit toolbar, not while a vertex is dragged.
- The map moves only when the selected place is out of view; on opening an element it shows all its places.
- A new Place record without a location is not created on Save (message "N new places without a location were not
  added").
- A Place chosen in the popup (*Use as … place*) is pointed to as it is; its other geo values are read only when its
  location is changed. A record type that no pointer field of the role accepts: a message.
- *The whole story* uses the story already read by the story map (its places as when the editor was opened).
- After Save the saved elements are read again (the new Place records have ids); the story of the story map editor is
  read again when the editor is closed.
- Element Animation and Styles: written as `elementStylesValue(own)` (the whole own JSON of the element, other keys
  kept).

## 14. Review 1 (Artem, 2026-12-15) — implemented, not committed

1. **Pen of a place** in the lists (pointer fields only; disabled for a new place not saved yet): the record editor of
   its Place record. A changed location of this place is saved or discarded first; after a save the title and location
   are read again in every list, in the drawing and in the neighbour places.
2. **The places of *The whole story* are selectable**, with the same popup as the neighbour places (the Place record,
   *Use as … place*). `StoryMapService` keeps the record holding each geometry: `element.placeRecords[role]`
   (`{id, title, rectype}` from `_geoRecordID` and `meta.records` of `/map`, no new request). Two layers: the lines (no
   popup) and above them the places (`storyPlaceFeatures`: each place once, large ones first). An own location of an
   element has the popup of the element; *Use as* copies it when the role has a geo field.
3. **Neighbour places** is a checkbox beside *The whole story* (it was a button). On = read in the current extent; off
   and on again reads the new extent, as before.
4. **The neighbour places as a list** (`HValuePicker`, filter from 10 places, by title) below the checkboxes: a picked
   one is selected on the map, which moves only when it is out of view. The list follows the selection of the map.

No change in the Map module. Browser check (open): the pen; a click on a grey place and *Use as end place*; the list ↔ the
map; large grey territories do not cover the neighbour places.

Review 2 (Artem 2026-12-15): the list of the neighbour places is lower (120px, was 220px); Save / Close stay visible at the
bottom of the panel, the panel scrolls behind them. CSS only.

Review 3 (Artem 2026-12-17), not committed: the layer *Neighbour places* is always on top. It was below the polygons of the
element (other places and the selected one, which is the drawing), so its places could not be clicked. New layer option
`aboveDrawing` of the Map: pane `heurist-map-top-layers` (460), above the drawing (450), below the edit handles (600).

## 15. Review 4 (Artem, 2026-12-22) — implemented, not committed

Answers of the same day: Connect and Animation go **below** the context; the neighbour selector shows **only** the places
of the chosen geometry type.

1. **Thematic map** (`fa-chart-simple`) beside the palette of each list: the symbology editor of thematic maps
   (`kind: 'thematic'`, query = all records of the element type, as `storyStylesSpecials`), stored in the element's
   symbology of the role (2-1090). The places of this editor keep the basic style (its features have no record fields);
   the story map draws the thematic maps.
2. **Neighbour places**: a select (createHInput enum) *None / Points / Polylines / Polygons* and a refresh icon
   (`fa-arrows-rotate`: read again in the current extent; disabled with None). `/map` as before (limit 500), then only the
   geometries of the type (Multi… included); the note says *Of the first N places of T* when the read was cut. Points and
   lines are above the drawing (`aboveDrawing`), polygons below it, so they do not cover the element.
3. **Double click** in the list of the neighbour places: the place in the centre of the map at the zoom of now (a place
   larger than the view: the map shows it whole). New generic option `onActivate(item)` of `HValuePicker` (dblclick of a
   row).
4. **Order of the panel**: element, lists, context (the whole story, neighbour places and their list), Connect and
   Animation, Save / Close.
5. **Playback**: ▶ after *Animation* plays the animation of the element shown (■ stops it) with a `StoryMapBinding` over
   the editor's map (`showElement` with the element's effective map settings, changes not saved yet included). While it
   plays the drawing and the layer of the element are hidden; at the end (after 1 s), on ■, a click on the map or on a
   place, another element, the palette, Save or Close, its layers go and the drawing comes back. No change of a place
   is recorded by the playback.
6. **Pen of the element** (item 7, 27q1 Change 2026-12-22): Prev / Next over the elements of the story. Since any element
   can be edited there, the changes of all elements are saved (or discarded) first, and all are read again after a save.

Browser check (open): thematic map saved with Save; the selector and refresh after a pan; double click (Chrome / Firefox:
the click renders the rows again before the double click); playback of a *Draw the line* and a *Morph* element; the
editor ◀ ▶.

## 16. Review 5 (Artem, 2026-12-22) — implemented, not committed

1. **Title of the context section**: *Find places from context* (as the titles of the lists).
2. **Path animations did not run** (*Draw the path*, *Follow the path*; *Fly* and *Fly and fade in* did). Two causes:
   - The Map in drawing mode: Leaflet cancels its animation frames by their number, which hit the next frame of the
     step; the step stopped after one frame and never ended (reproduced in headless Edge with the map bundle:
     `viewerMode: 'draw'`, `beginDrawing`, an inline line, `animateLayer draw_line`). Each frame of a step now also has
     a timer (50 ms): `apps/map/src/engine/leaflet/tween.js` (moved out of `LeafletLayerAnimation.js`), test
     `apps/map/test/engine/tween.test.js`. After the fix *Draw the path* and *Follow the path* end in their time in the
     drawing mode. This also covers any other page where something cancels animation frames.
   - The playback used the settings of the story map with its background map document: the layers went into that
     document, which this editor does not show. Now the playback layers go into the map document shown, as the other
     layers of the editor.
3. **Icon column**: the rows of the selects are a grid (label, input, a 24 px column for the icon): the refresh of the
   neighbour places and ▶ no longer touch the clear cross of their select; *Connect the places* has the width of the
   others.
4. **Animation duration (ms)** below *Animation* (createHInput integer, 0–20000, empty = as the story map): the element's
   own `duration` in 2-1090; the playback uses it.

## 17. Change 2026-12-28 (Artem): drag places between Begin, Transition and End — implemented, not committed

- A place dragged to another list: dropped on a place = before it; elsewhere in the list (title, empty list) = at the end.
  Reordering within a list is as before.
- The list needs a field of the same kind: a pointer to the same place type and geo field, or an own geo field of the
  element. Else a message; a place is not converted (a Place record to an own location or back).
- Save writes both fields of the element; the Place record itself does not change. A new place not saved yet gets the
  default name of its new list (*End for story …*); an own location gets the next number of the list.
