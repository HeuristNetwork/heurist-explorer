# 27q4 Story map: place patterns, animation, test data

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. `keepLastPolygons` (§31) is in `ideas.md`. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

**Status: proposal 2026-11-29; open points answered by Artem the same day (§8); phases A-E implemented 2026-11-29 (§9) and committed; review 2 (§10) committed; review 3 *Animation and styles* dialog implemented 2026-11-30 (§11), both repos, not committed, deployed (explorer, map, website), no browser check. Review 4 (§12, 2026-12-05): Thematic map button per role, story elements drawn with their 2-1090 in ordinary map layers, 2-1090 on the Map layer — implemented, deployed, not committed, no browser check. Review 5 (§13, 2026-12-07): current element kept after an edit, role thematic maps all in force, timeline years widen to the records, no flash before the animation — deployed, not committed. Review 6 (§14, 2026-12-08): connection by the numbers of places, five options, forks animated in stages — deployed, not committed, no browser check. Review 7 (§15, 2026-12-08): keep the places up to the current element in their own styles — deployed, not committed, no browser check. Review 8 (§16, 2026-12-09): a polyline transition place is the path — implemented, not committed, not deployed, no browser check. §17 (2026-12-11): route rules of the Slavs dataset (triplets, branches, no line for unequal pairs) — implemented, not committed, no browser check. Review 9 (§18, 2026-12-12): start/end cards at most 30 %, Start shows nothing / End = last element, no Add in the View pane, Play / Stop, Clear previous stories on map, help toggle in the element dialog — implemented, deployed (explorer, map, website), not committed, no browser check. §19 (2026-12-15): one begin with several polyline transitions = separate routes — implemented, deployed (explorer, map, website), not committed, no browser check. §20 (2026-12-15): AbortError of two background activations at the same time — deployed, not committed, no browser check. §24 (2026-12-17): network on map for any Query Source — implemented, both repos, not committed, not deployed, no browser check. §30 (2026-12-22): polyline places are part of the line, thematic line colours per route — implemented, deployed (map, explorer, website), not committed, no browser check. §31 (2026-12-24): polygons only on the current element — implemented, deployed (map, explorer, website), not committed, no browser check. §32 (2026-12-24): Save instead of Apply under the form, question before leaving — implemented, deployed (explorer), not committed, no browser check. §33 (2026-12-24): Reload the story reads the map document again — implemented, deployed (explorer, website), not committed, no browser check. §34 (2026-12-24): no Optional properties in the Animation and styles dialog — deployed (explorer), not committed, no browser check.** Phase F of `27q1 DONE Story-Map-Plan.md`
(§6.1 place patterns, §15.7 animation).

## 1. Context

27q1 shows the places of a story element as markers and, with *Connect the places*, one line begin → transitions →
end. The kind of line is guessed from the number of places (`pathGeometry`, `shared/src/widgets/storymap/storyMapModel.js`):
one begin + one end = path, one begin + several ends = star, equal numbers without transitions = pairs. There is no
animation besides the flight to the element (`StoryMapBinding.showElement` → Map `flyTo`).

Phase F adds:

1. **Test data** for every pattern: points, path, arc, star, pairs, change.
2. **Patterns and animation**: `fly | fade_in | fade_out | style | draw_line | follow_path` and the morph of a begin
   polygon into an end polygon.
3. **Editing in the Story map editor**: the pen on the story elements of the preview list (HRecordList
   `interaction.editEnabled`).

## 2. What exists

| What | Where |
|---|---|
| Places by role `begin` / `transition` / `end` (geo field paths, `map.places`), `connect`, `keep`, `duration`, `elementSymbology`, `lineSymbology` | `storyMapModel.js` `normalizeStoryMapSettings`, `elementFeatures`, `pathGeometry` |
| Map side: one layer for the places, one for the line, flight to the bounds | `storyMapBinding.js` `showElement`, `showStory` (keep), `clear` |
| Map module | Leaflet 1.9 (`apps/map`), public API `addLayer`, `removeLayer`, `setLayerStyle`, `flyTo` |
| Story element list | `HStoryMap` over `HRecordList`, `interaction.editEnabled: false` (`HStoryMap.js` `_layout`) |
| Editor | `apps/explorer/src/tools/storymap/StoryMapTool.js` (`this.tool.editRecord` = Explorer's record editor) |
| Legacy animation | `heurist/hclient/widgets/viewers/app_storymap.js` ~2200: JSON in field 2-1090 of each element, `[{scope, range, actions: [{action, duration, steps, style}]}]`. Read for ideas only (27q1 §9) |
| Record types in `osmak_mapping` | **Story element** 100 (1414-100): Start place 1087 (1414-1092), Transition places 1088 (1414-1090), End place 864 (2-864), dates 10 / 11, *Animation and Styles* 1090 (2-1090) — **0 records**. **Life event** 48: places 134, 864, 1088 — 11 records (Person topics). **Place** 12: *Location* 28 (point or polygon) |

## 3. Test data (part 1)

One topic per pattern, so each can be opened with *Show for*. The topic type **Person** (10) and the existing element
type **Life event** (48), which already points to Persons (§8.4). Its places: *Place(s)* 134 = begin, *Transition
places* 1088, *End place (if different)* 864. Places are **Place** (12) records with *Location* 28: points for most,
polygons for *change*.

| Topic (Person) | Elements (Life event) | Places |
|---|---|---|
| Test story: points | 4 elements, one Start place each | 4 cities |
| Test story: path | 1 element: start, 3 transition places, end | a journey (e.g. Lisbon → Madrid → Lyon → Milan → Vienna) |
| Test story: arc | 2 elements, start and end far apart | Sydney → London; Paris → New York |
| Test story: star | 2 elements: one start + 4 ends; 4 starts + one end | a capital and provinces |
| Test story: pairs | 1 element: 3 starts, 3 ends, no transition | three advances |
| Test story: change | 2 elements: start place = small polygon, end place = larger polygon | a territory before / after |

Dates on every element (for the order and the timeline). Made by a script in the git-ignored `heurist/tests/` folder
over the srv write API (`POST /records/0`), so the data can be made again in another database; the records get the tag
*StoryMap test*. One Presentation set *Test patterns* (kind StoryMap) with the rule and the places of Story element.

## 4. Patterns (part 2a)

A pattern is drawn **per story element** (§8.1): each element has its own places and its own line, and `follow_path`
moves along the line of the current element. No line across the elements of a story (a whole journey) in this plan.

Replace the boolean `map.places.connect` with **`map.connect`** (one value for the story map, used for every element):

| Value | Line | Notes |
|---|---|---|
| `none` | no line | old `connect: false` |
| `auto` | as now (path / star / pairs by the numbers of places) | old `connect: true` |
| `path` | begin → transitions → end, one polyline | |
| `arc` | as `path`, each segment a light curve (a quadratic bezier, always; §8.5) | computed in the model (points along the curve), no library |
| `star` | one centre (the single begin or end) and spokes | |
| `pairs` | begin *i* → end *i*, with an arrow head | |
| `change` | no line: begin polygon → end polygon | needs polygons; points fall back to `path` |

Arrows: an arrow head at the end of each line for `path`, `arc` and `pairs` (an option of the line symbology,
`lineSymbology.arrow`). The model stays pure (`storyMapModel.js`): `connectGeometry(type, begin, transition, end)`
replaces `pathGeometry`; tests in `shared/test`.

## 5. Animation (part 2b)

### 5.1 Format

```json
"map": {
  "animation": {
    "preset": "fly_fade",
    "steps": [
      { "action": "fly", "duration": 1500 },
      { "action": "fade_in", "scope": "begin", "duration": 500 },
      { "action": "draw_line", "duration": 1500 },
      { "action": "fade_in", "scope": "end", "duration": 500 }
    ]
  }
}
```

- `action`: `fly` (to the bounds of the element; today's behaviour), `fade_in`, `fade_out`, `style` (a symbology
  for the scope, e.g. the begin red), `draw_line` (the line grows from begin to end), `follow_path` (a marker moves
  along the line), `morph` (begin polygon → end polygon).
- `scope`: `begin | transition | end | line | all` (default `all`).
- Steps run one after the other when the element becomes current; a new current element stops a running animation
  and shows the end state.
- **Presets only** in the form (§8.2; one select and the duration, no new input control): *None*, *Fly* (default, as
  now), *Fly and fade in*, *Draw the path*, *Follow the path*, *Change (morph)*. A preset writes its `steps`; the
  stored format allows own steps, so a step builder can come later without a format change.
- Not taken from legacy: `hide` / `show` (= fade with 0 ms), `blink` (buggy), `gradient`, `range` chunks, JSON per
  element record (2-1090).

### 5.2 Where it runs

The Map module owns the Leaflet layers, so the animation runs there: **one new Map public API method**
`animateLayer(layerId, steps, {signal})` (contract first in `shared/src/contracts/moduleContracts.js`, then the host
adapter and the public API; no legacy wrapper). The binding adds one layer per role (begin, transition, end, line)
instead of one for all places, so each scope is one layer, and calls `animateLayer` per step.

| Action | Leaflet |
|---|---|
| fade_in / fade_out | opacity / fillOpacity tween (requestAnimationFrame); markers: icon opacity |
| style | `setStyle` of the scope layer |
| draw_line | SVG `stroke-dasharray` / `stroke-dashoffset` of the polyline path |
| follow_path | a marker moved along the line by distance (pure function `pointAlong(line, t)` in the model) |
| morph | shape morph with **`flubber`** (MIT, ~20 KB, §8.3): `interpolate(beginRing, endRing)` gives the polygon at *t*; the begin polygon layer is reshaped frame by frame (`setLatLngs`), lazy chunk of the Map module. Multi-polygons: the largest rings are paired; points fall back to fade |

### 5.3 Other parts of phase F

- **Timeline scroll**: the timeline shows the current element with its neighbours (27q1 §6). Already partly done by
  `storyMapTimeline.js` (`sync`); check and finish.
- **Keep the current time** when the topic changes: later, only if Artem wants it.
- Website: the same animation (the binding is shared; the Map element has the new API).

## 6. Editing in the Story map editor (part 3)

- `HStoryMap` option `editRecord(id)`: with it, the list gets `interaction.editEnabled: true` and `onEditRecord`
  calls it — the standard HRecordList behaviour: the pen and a double click on the card (§8.6); without it (the View
  pane, websites) nothing changes.
- `StoryMapTool`: the **editor** (not the View pane) gives `editRecord: (id) => this.tool.editRecord(id)`; after a save
  the story is read again (`story.setSettings(settings, {reload: true})`). The start / end cards (ids −1 / −2) get no
  pen.

## 7. Phases

| Phase | Content |
|---|---|
| A | Edit in the editor (§6) — small, independent |
| B | Test data script and Presentation set (§3) |
| C | Patterns: `map.connect`, `connectGeometry`, arc, arrows, form; conversion of `connect: true/false`; server check `StoryMapSettings.php` |
| D | Map API `animateLayer`, layers per role, actions fly / fade / style / draw_line / follow_path, presets, stop on change |
| E | Morph with `flubber`, timeline scroll, manuals |

## 8. Open points — answered by Artem 2026-11-29

1. **Path per element only.** A story may be one journey or a path per element; this plan draws the pattern per
   element, and `follow_path` moves along the path of the element. One `map.connect` per story map.
2. **Presets only** (a ready-made list of step sequences); own steps / a step builder later if needed.
3. **Morph with `flubber`.**
4. **Test data: the existing Life event** (48) elements of Persons, not Story element (100).
5. **Arc: always a light curve.**
6. **Edit: the standard behaviour** of HRecordList (pen and double click).

Questions as they were asked:

1. **Patterns per story map or per element type?** Proposal: one `map.connect` per story map (simple). A story with
   mixed element types (journeys and battles) would need one per element type later.
2. **Own animation steps**: presets only, or presets + an *Advanced* JSON field for own steps?
3. **Morph**: cross fade (no library) or a real shape morph with `flubber`?
4. **Test data link**: which link from the topic (Person) to the Story elements — a new pointer field on Story element
   (e.g. *Story topic*), a relationship, or the existing Life event (48) instead of Story element (it already points to
   Persons, but has only one start place field 134)?
5. **Arc**: great circle only for long distances (> 1000 km) and a light curve otherwise — or always a light curve?
6. **Edit in the editor**: the pen only, or also a double click on the card (HRecordList does that when edit is on)?

## 9. Implementation (2026-11-29, phases A-E, both repos, not committed, no browser check)

**A — Edit in the editor.** `HStoryMap` option `editRecord(id)`: the list gets `interaction.editEnabled` (pen and double
click, the standard HRecordList behaviour) and `onEditRecord`; after a save the story is read again (`refresh()`). The
start / end cards (ids −1 / −2) have no pen (CSS in `HStoryMap.css`). `StoryMapTool` gives it only in the editor.

**B — Test data.** `heurist/tests/StoryMapTestData.php --db=… --user=… [--write | --delete]` (git-ignored folder):
definitions by concept code; Places (points, three Muscovy polygons), one Person *Test story, <pattern>* per pattern
with its Life events, and one Presentation set *Story map test: <pattern>* per pattern with its `connect` and
animation preset (points: none + fly_fade, path: follow_path, arc: draw_path, star: fly_fade, pairs: draw_path,
change: morph). All records public and marked `rec_ScratchPad = storymap-test-27q4`; `--write` deletes an earlier run
first. Made in `osmak_mapping` (story maps 210192, 210195, 210199, 210203, 210206, 210210). **Deviations:** the end
place 864 of Life event takes one value, so the several ends of *pairs* are points in *Geo End* 1201 (777-1201, as in
STORY MAP #1); the *star* topic has one element with four begins → one end and one with one begin and four transitions.
One story map per pattern instead of one *Test patterns* (the pattern is a setting of the story map).

**C — Patterns.** New pure module `shared/src/widgets/storymap/storyMapPatterns.js`: `STORY_CONNECTS`,
`normalizeConnect` (older `places.connect` true = auto), `connectGeometry` (path, arc, star, pairs, change, auto =
the 27q1 rule), `curvePoints` (quadratic Bézier, always a light curve), `arrowHeads`, `lineLength`, `pointAlong`.
Model: `map.connect` replaces `map.places.connect`; `elementFeatures` adds the line (`role: line`) and arrow heads
(`role: arrow`) for path, arc and pairs; `change` with polygons at both ends has no line. **Deviation:** arrows are
always drawn for path / arc / pairs (no `lineSymbology.arrow` option: the symbology editor has no such field). Explorer
form: *Connect the places* is a select (No line, Automatic, Path, Arc, Star, Pairs, Change (polygons)). Server
`StoryMapSettings.php`: `map.connect`, `map.animation` (`PresentationEntityTest` 59 checks).

**D — Animation.** `map.animation {preset}` (`normalizeAnimation`, `ANIMATION_PRESETS`, `animationSteps`,
`hiddenScopes`; own steps only with `preset: custom`, kept by the form but not offered). Explorer form: *Animation*
select. Binding: one layer per role (line + arrows, begin, transition, end, place), the scopes that appear later start
hidden, then the steps in order; the flight waits its duration when more steps follow; a new element or clear aborts
the running animation (`AbortController`). Map module: `animateLayer(layerId, step, {signal})` on
HeuristMapPublicApi → MapApplication → MapEngineAdapter (default: false) → LeafletMapAdapter →
`apps/map/src/engine/leaflet/LeafletLayerAnimation.js` (hide / show, fade in / out by opacity, style, draw_line by
SVG stroke dash — Canvas: a fade, follow_path by a circle marker added to the layer, morph). No contract change was
needed: the story map uses the public API object directly (`docs/integration.md` updated).

**E — Morph, timeline, manuals.** Morph with **flubber 0.4.2** (MIT, dependency added; a lazy chunk of ~53 KB in the
map, explorer and website bundles): the outer ring of the begin polygon is interpolated into the outer ring of the end
polygon (a multi-polygon: its largest part), then the end layer is shown and the begin layer hidden. Timeline:
`setSelection(ids, {scroll: true})` (VisTimelineEngine: `focus` without zoom, 500 ms) used by both story map timeline
syncs, so the current element is in the middle with its neighbours. Explorer manual (eng / fre): Connect the places,
Animation, editing in the editor. Localization explorer eng / fre.

**Tests:** `shared/test/storyMapPatterns.test.js` (new, 7: patterns, arc, arrows, pointAlong, presets, hidden scopes,
element features, binding steps and morph), `storyMapModel.test.js` updated (`map.connect`), heurist
`PresentationEntityTest.php` (+3). `npm test` 1,993 pass; `build:all` passes. The Leaflet part is not unit tested
(the map tests do not load Leaflet).

**Review 1 (Artem 2026-11-29):** the arc was filled (Leaflet fills a curved line with the fill of the style as a closed
shape). Fix in the Map module for every layer: a LineString / MultiLineString is never filled (`createPathStyle`, and
the selection style); polygons (the arrow heads) keep their fill.

**Next:** deploy, browser check with the six test story maps (each pattern and preset, a new element during an
animation, the website page with a Map element, Canvas renderer fallback).

## 10. Review 2 (Artem 2026-11-29): pattern and animation per element — implemented, not committed

Decision: the story map keeps its *Connect the places* and *Animation* as the default; **one element can have its own**
in its field **Animation and Styles (2-1090)** (way 2 of the discussion; the legacy story map stored its animation there
as JSON actions).

- Value of 2-1090: `connect: arc; animation: draw_path` (parts separated by `;`, `,` or new lines; `=` also works) or
  JSON `{"connect": "arc", "animation": "draw_path"}` (`animation` may be `{preset: "custom", steps}`). The names are
  those of the selects (`none auto path arc star pairs change`; `none fly fly_fade draw_path follow_path morph`).
  Unknown names and the legacy JSON (a list of actions) are ignored: the element uses the story map's settings.
- `storyMapPatterns.js` `elementMapSettings(value)`; `StoryMapService.loadStory` reads the field by concept code
  (`ELEMENT_MAP_FIELD`) into `element.map`; `HStoryMap.featuresOf` uses `element.map.connect`, and gives
  `element.map.animation` to `binding.showElement(features, {animation})`.
- Form help of *Animation* and the Explorer manual (eng / fre) explain the field.
- Test data: `StoryMapTestData.php` makes a story *mixed* (path / follow_path, arc / draw_path, change / morph, pairs /
  draw_path in one story) **only when Life event (48) has field 2-1090 in its structure** — it has not in
  `osmak_mapping` (only Story element 100 has it). To add by Artem, then run the script with `--write` again.
- Tests: `storyMapPatterns.test.js` +2 (the parser, the element animation in the binding). `npm test` 1,995 pass.

## 11. Review 3 (Artem 2026-11-30): *Animation and styles* dialog — implemented, not committed

Request (roadmap stage A item 3): one standard form *Animation and styles*, inline in the Mapping section of the Story
map editor and as a popup for one story element (a special editor of field 2-1090 in HRecordEditor, like Symbology or
the field pickers). Fields: begin / transition / end place fields (pickers), connection (select), animation (select),
flight (ms), symbology of begin / transition / end places, of the moving symbol (Follow the path) and of the line
(symbology editor). The values of an element replace those of the story map; an empty symbology = the default style
of the map. Also: story elements are edited from the View pane too.

**Implemented 2026-11-30:**

- **One form** `shared/src/widgets/storymap/storyMapStyles.js`: `storyStylesFields({inherit})` (the HEditForm fields;
  `inherit` = the element popup: selects with *(as the story map)*, empty flight), `stylesFormValues`,
  `stylesFromValues` (story map: every key; element: only what is set; own steps of `custom` kept),
  `elementStylesValue` (JSON of 2-1090, '' = none), `describeElementStyles`. `storyMapForm.js` uses these fields in
  the Mapping accordion (Background map, time filter and Keep stay before them).
- **Symbology by role**: `map.symbology = {begin, transition, end, mover, line}` (`storyMapPatterns.normalizeSymbology`);
  the older `elementSymbology` gives begin / transition / end and `lineSymbology` the line, read once (the model
  drops the older keys). Server `StoryMapSettings.php` checks `map.symbology` (roles, objects or null) and still accepts
  the older keys (`PresentationEntityTest` 61 checks).
- **Element values** (`storyMapPatterns.elementMapSettings`): JSON `{places, connect, animation, duration, symbology}`;
  the text form of §10 is still read. `effectiveMap(map, own)`: own places replace the three roles together, symbology
  per role. `isGeoPath` moved to storyMapPatterns.js (kept as an export of the model; no circular import).
- **Map**: `HStoryMap` gives the binding `showElement(features, {map: effectiveMap(...)})`; the binding styles each
  role layer by its symbology (the element's own geometry = begin), else `DEFAULT_ELEMENT_STYLE` /
  `DEFAULT_LINE_STYLE`; a `follow_path` step gets `style: symbology.mover`. Map module
  `LeafletLayerAnimation.followPath`: the circle marker from that symbology (`iconSize` → radius, colours, weight,
  opacities; a `{symbol}` wrapper is opened), else white with the colour of the line as before.
- **Element places**: `StoryMapService._loadPlaces` groups the elements by their place fields (own or the story map's):
  one `/map` call per role per group; without own places the calls are as before.
- **Explorer**: `apps/explorer/src/tools/storymap/storyStylesEditors.js` (+ `.css`): `storyStylesSpecials` (geo fields
  of the element type with HGeoFieldSelector, symbology editor; moved from StoryMapTool), `editStoryElementStyles`
  (the popup: HEditForm in its own dialog `h-storymap-styles-dialog`, note *Empty fields use the values of the story
  map*, Apply / Cancel), `storyStylesSpecial` (the special of 2-1090: wand icon, description e.g. "Arc, Draw the
  path, 1 style"). `RecordEditorHost.specialEditors` adds it by `dbdefs.localId('dty', '2-1090')`.
- **Edit in the View pane**: `StoryMapTool._mountStory` gives `editRecord` in both modes; a published Explorer gives
  none. Fix: a new element type set *Connect the places* to `true` / `false` (since §9) — now `auto` / `none`.
- Manual (eng / fre) and localization (eng / fre) updated.

**Deviation:** help texts in the popup are the same as in the editor (they are translated as whole strings); the
"empty = story map" note is one line above the form.

**Tests:** `shared/test/storyMapStyles.test.js` (new, 6). `npm test` 2,001 pass; build explorer, map, website pass;
deployed. **Next:** browser check — the six test story maps, an element popup with own places / symbology, the moving
symbol, an older story map with `elementSymbology`.

**Review 4 (Artem 2026-11-30), implemented, not committed, deployed, no browser check:**

1. The popup form was not full width: the dialog gets the class `h-storymap-styles-shell` (width min(640px, 100vw −
   32px)) and the form fills it (`storyStylesEditors.css`).
2. Arrows: the drawn triangles (`arrowHeads`) are replaced by the icon **`fa-location-arrow`** at the end of each line,
   in the colour of the line symbology, with the default icon size of the map (24 px). `storyMapPatterns.arrowPoints`
   gives the end point and the bearing of the last segment on the screen (Web Mercator); the model writes point
   features `role: arrow` with `bearing`. The binding puts them in their own layer (scope `line` = line + arrows) with
   `arrowStyle(line symbology)` and the feature properties `iconRotate` (bearing − 45°, the icon points north-east) and
   `iconTip` (45). Map module (`LeafletMapAdapter`): an icon-font marker is turned by `properties.iconRotate` (CSS
   rotate), and with `iconTip` its anchor is the tip (0.4 of the size from the centre) instead of the centre. Draw the
   path: the arrows appear when the line is drawn (`drawLine` on a layer of markers only).
   Tests: `arrowPoints` bearings, the arrow layer and its style; `npm test` 2,002 pass.

## 12. Review 4 (Artem 2026-12-05): thematic maps per role, story elements in ordinary layers — implemented, not committed

Asked for the barbarian migrations demo (plan 41 §13).

### 12.1 Decisions (Artem, 2026-12-05)

1. A **Thematic map** button beside the style editor button of Begin, Transition, End and Line symbology, in the
   Story map editor and in the *Animation and Styles* dialog of a story element.
2. The field 2-1090 of a story element is respected in an **ordinary map result set / layer** (not only in a story
   map): its *Connect the places* and its *Styles* (symbology and thematic map) draw the element there.
3. The **Map layer** record type gets field 2-1090 too: its value is the default for the story elements of the layer;
   an element's own 2-1090 wins. Without any value: the places only, no line.

### 12.2 Implementation

- **Buttons** (`apps/explorer/src/tools/storymap/storyStylesEditors.js`): the special `symbology` has the actions
  *Style* (`fa-palette`, the symbol editor) and *Thematic map* (`fa-chart-simple`, `editSymbology(value, {kind:
  'thematic', query: [{t: <element type>}]})` — the renderers use fields of the story element type, e.g. Movement type).
  The *Moving symbol* (one marker, no record values) has the new special `symbol` (style only; `storyMapStyles.js`).
  `describeSymbol` adds "N thematic maps". Help texts of the four rows mention the thematic map.
- **Map layer field**: `DemoNations.php --definitions` adds 2-1090 (*Story elements: connection and styles*) to Map
  layer (3-1020) in Demo_Presentation — **to add to Heurist_Core_Definitions**. The record editor gives it the same
  dialog (`storyStylesSpecial`): on a Map layer the element type is Story element (1414-100), the note and title say
  that the values are the defaults of the layer's story elements and that animation / flight are used only by story
  maps. `MapPresentationService::getLayer` gives `storyStyles` (the stored text or null); `MapLayer` keeps it.
- **Server** `/map` flag `story=1` (as `when=1`, no new endpoint; `MapFeatureService::storyDefinitions /
  storyProperties`): a top record of type Story element is **one feature** (both output modes) with
  `properties.story = {begin, transition, end, settings}` — the geometries of the places by role (the default places
  of the story map: 1414-1092 / 1414-1090 / 2-864 → Place 2-28, read with the expansion engine, so only visible
  places) and the 2-1090 text; the geometry is the collection of all places. Other records unchanged. Cost: 713
  story elements of Demo_Presentation 1.7 s (with 60 large polity polygons). Test `heurist/tests/MapStoryFeaturesTest.php`.
- **Map** (`apps/map/src/data/storyElementFeatures.js`, used by `GeoJsonLayerLoader` for query and record sources;
  `QueryGeoDataProvider` always sends `story: true`): each story feature becomes the features of the story map
  (`elementFeatures`: places by role, the line of the pattern, arrows turned as in the story map) with
  `effectiveMap(layer 2-1090, element 2-1090)`. A role with a symbology gets `properties._style` (normalised with the
  layer symbol as default, one object per symbology); `resolveFeatureSymbol` uses a feature's `_style` instead of the
  layer style. The thematic codes of these styles are loaded with those of the layer (`featureStyleThematicCodes`).
  All features keep the properties of the element (rec_ID, title, `when`): selection, popup and time filter act on the
  element.
- **Story map itself**: the role layers are inline GeoJSON; the thematic values are now loaded for an inline layer
  whose features have record ids (`GeoJsonLayerLoader`; the test *simple and inline layers…* changed accordingly), so a
  role thematic map works in the story map too.
- Tests: `apps/map/test/data/storyElementFeatures.test.js`, `apps/explorer/test/storyStylesEditors.test.js`;
  `npm test` 2066 pass. Localization explorer eng / fre. Explorer, map, website deployed.

### 12.3 Limits

- Own places of 2-1090 (`places`) are not used in ordinary layers: the server reads the default place fields.
- A layer loaded by the map extent (`dynamicRequests`) filters top records by their own geo, so story elements (no own
  geo) are not in it.
- The legend shows the layer style only, not the role styles (changed 2027-01-02, §24.5).

### 12.4 Browser check (open)

Explorer: result `t:Story element` of the Magyars (Demo_Presentation) on the map → arcs with arrows for raids /
invasions, path lines for migrations; an element dialog with a thematic map on *Line symbology* by Movement type; a Map
layer with 2-1090 (defaults) and elements without own values; the story map *Barbarian migrations* with a role
thematic map.

## 13. Review 5 (Artem 2026-12-07): edit keeps the current element, role thematic maps active — implemented, not committed

1. **Edit of a story element** (pen in the list): after the save the whole story was read again and the first element
   became current — bad for stories with dozens of elements. The story is still read again (dates and places may
   change the order), but `HStoryMap.refresh` → `showStory(id, {keepCurrent: true})` makes the same element (or
   start / end) current again and scrolls the list to it; when it is gone, the first. Also after a change of a template.
2. **Thematic maps of the role symbologies were not drawn**: the Map module draws only a thematic map with
   `active: true` (the legend of a Map layer switches one on); the thematic editor makes renderers inactive unless
   *Active by default* is ticked, and a role has no legend. Artem: **all** thematic maps of a role are in force (e.g.
   Line symbology: one map gives the dash array by Movement type, the other the colour by Nation).
   `combinedThematicSymbology` (`storyMapPatterns.js`) joins them into one active map: base symbols merged in order,
   fields one after another (the resolver applies one range per field); *Active by default* is ignored. Used by
   `StoryMapBinding.showElement` (story map and element symbology) and `storyElementFeatures.js` (story elements in
   ordinary layers).
3. **Timeline band jammed, no drag** (story map band and *Current result* of `t:100` Magyars, demo_4). Two causes:
   - The Habsburgs page *Royal family* (12853) has its own timeline with *Earliest year* 1200 / *Latest year* 2050,
     and its story map takes topics of any type; a Magyars story (850-955) there was outside the scroll limits — the
     band stayed at 1200 and did not move. These limits belong to that page only (no user preference in demo_4 has
     them). Now the years widen to the extent of the loaded records (`VisTimelineEngine._limitOptions`, limits set
     again on every `setData`); with the records inside, the years stay the start window and the limits.
   - A timeline made or filled in a hidden pane (Explorer) measured its labels and bands as 0: shown later, the band
     did not grow and the labels lay over the axis. `VisTimelineEngine` watches its container (`ResizeObserver`):
     hidden → visible measures the items again (`remeasure`, selection kept) and does a fit asked for while hidden.
   Test `apps/timeline/test/timelineLimits.test.js`; both checked in headless Edge.
4. **Arrow colour** (path, arc): the arrows had the own colour of the line symbology, else the default line colour —
   not a thematic colour, and not the map's colour of a line without its own colour. Now as the moving symbol of
   *Follow the path*: `arrowStyle(combinedThematicSymbology(line))` takes the line colour, without one (but with a
   line symbology) the colour the map gives the line, and the thematic maps of the line with their colours only (no
   dashes or weight on the icon). Story map and story elements in ordinary layers.
5. **Flash before the animation** (Artem): the role layers were added visible and hidden only after all of them were
   added, so the whole path and the begin places showed for a moment. Now `StoryMapBinding.showElement` knows the
   roles that appear later (`hiddenScopes`) before adding and adds them with `options.startHidden`; the Map engine
   (`LeafletMapAdapter.addGeoJsonLayer`) hides such a layer before it is on the map (`animateLeafletLayer` *hide*, the
   base opacity kept for *show* / *fade_in*). The hide after the adds stays for a Map module without the option.
   Test *binding: the roles that appear later are added hidden* (`shared/test/storyMapPatterns.test.js`); checked in
   headless Edge (a `startHidden` line never drawn with an opacity above 0 before *fade_in*). Map, explorer, website
   deployed.
6. Tests: `shared/test/hStoryMap.test.js`, `shared/test/storyMapPatterns.test.js`, `apps/map/test/data/storyElementFeatures.test.js`; `npm test` 2074 pass. Explorer,
   map, website, timeline deployed.

## 14. Review 6 (Artem 2026-12-08): connection by the numbers of places, forks animated — implemented, not committed

Request (roadmap item 6): the options Automatic / Star / Pairs / Change are not needed — the kind of line follows from
the number and presence of begin, transition and end places. The user chooses only straight lines or arcs, with or
without arrows. The animation draws / follows every fork and pair.

### 14.1 Decisions (Artem, 2026-12-08)

1. **Options**: *No line*, *Path*, *Arc*, *Path without arrows*, *Arc without arrows* (`map.connect`: `none`, `path`,
   `arc`, `path_noarrow`, `arc_noarrow`). Polygons are connected at their centres, as before.
2. **The rule**: begin and end places are on the main path (begin → transitions → end) only when there is a single
   one. Several begins: each to the first transition, else to the single end. Several ends: each from the last
   transition, else from the single begin. Several begins and ends without transitions: pairs; when the numbers
   differ, the rest go to the **last** place of the other side.
3. **Animation in stages**: begin forks together → main path (or pairs) → end forks together; the duration is shared by
   the length of the longest line of each stage. *Follow the path*: one marker per line of a stage.
4. **Arrows only at final ends**: where a line ends and no other line starts (not at the first transition where the
   begin forks meet; not at the end of the main path when end forks go on).
5. **Older values**: `auto`, `star`, `pairs` → `path`; `change` → `none` (the morph animation stays); `true` / `false`
   → `path` / `none`.

### 14.2 Implementation

- `storyMapPatterns.js`: `STORY_CONNECTS` (five values), `ARROW_CONNECTS` (`path`, `arc`), `connectValue` (older values),
  `LINE_STAGES`, `connectLines(type, begin, transition, end)` → `[{coordinates, stage}]` (arc curves each segment),
  `connectGeometry` (one geometry from it), `finalLines` (a round trip keeps its arrow). `autoLines`, `starLines` and the
  `change` option removed. `normalizeConnect`, `elementMapSettings` (field 2-1090) and `stylesFromValues` convert
  older values.
- `storyMapModel.elementFeatures`: **one `role: line` feature per line** (LineString) with `properties.stage`, so
  each line is its own SVG path; arrows from `finalLines`. `pathGeometry` = `connectGeometry('path', …)`.
- Map module `LeafletLayerAnimation.js`: `lineStages` groups the polylines by `feature.properties.stage`;
  `drawLine` draws stage after stage (all lines of a stage at once), `followPath` moves one marker per line of a stage
  (markers of the previous stage removed). An abort jumps every stage to its end.
- Form (`storyMapStyles.js`): the five options, help texts of *Connect the places* and *End*; a new element type
  sets `path` / `none` (`StoryMapTool`). Localization explorer eng / fre, Explorer manual eng / fre.
- Server `StoryMapSettings::CONNECTS`: the new values, the older ones still accepted (stored story maps);
  `PresentationEntityTest` +2 (63 checks; the stale `story.limit` 900 changed to 1001, the limit is 1000 since 27q1).
- Test data `StoryMapTestData.php`: star → path + follow_path, pairs → arc, change → none; mixed: change → none,
  pairs → path_noarrow. **Not run again**: the stored story maps in `osmak_mapping` keep their older values, which are
  read as the new ones.
- Tests: `storyMapPatterns.test.js` (rule cases, stages, unequal pairs, arrows at final ends, older values),
  `storyMapModel.test.js`, `storyMapStyles.test.js`. `npm test` 2075 pass. The Leaflet stages are not unit tested.

### 14.3 Browser check (open)

The *star* and *pairs* test story maps (forks / pairs drawn together, one marker per fork), a path with several begins
and ends (begin forks → path → end forks), arrows only at the final ends, an element popup with *Arc without arrows*,
the Magyars story map in Demo_Presentation.

## 15. Review 7 (Artem 2026-12-08): keep the places up to the current element — implemented, not committed

Request: *Keep the places of the whole story on the map* should keep the elements from the begin **up to the current
one** — to see a whole military campaign or the route so far. Scroll mode is no harder: the current element is known
there too, it only changes often, so the kept layer is made once per story and only filtered on each change.

### 15.1 Decisions (Artem, 2026-12-08)

1. `map.keep` is a select: *Only the current element* (`none`), *Up to the current element* (`past`), *The whole story*
   (`all`). The stored `true` is read as `past`.
2. Kept elements keep their own style — the role symbology, thematic maps and arrows they had when current. One layer
   with all elements; a change of the current element hides the current and the later ones.

### 15.2 Implementation

- Model `STORY_KEEPS`, `map.keep` normalised (`true` → `past`, else `none`). Explorer form: *Keep on the map* select.
  Server `StoryMapSettings::KEEPS` (boolean still accepted; `PresentationEntityTest` 65 checks).
- Binding: `roleStyle(role, symbology)` — the style of a role, shared by `showElement` and the kept layer.
  `showStory(features, {symbologyOf})`: mode `past` — one inline layer of all elements, each feature with
  `properties._symbology` = `roleStyle` of its element (HStoryMap gives `effectiveMap(...).symbology` per element), arrows
  turned, added hidden; mode `all` — as before (grey `STORY_STYLE`). `keepUpTo(ids)` → `animateLayer(story layer,
  {action: 'filter', ids})`.
- `HStoryMap._setCurrent`: `keepUpTo(ids of the elements before the current item)` — start card none, end card all.
- Map module: `storyElementFeatures.applyFeatureSymbologies` turns `_symbology` of inline features into the normalised
  `_style` (used by `GeoJsonLayerLoader` for inline GeoJSON; their thematic values load once with the layer).
  `LeafletLayerAnimation` step `filter`: features whose `story_ID` is not in `ids` are taken out of the layer group (not
  drawn, not clickable) and put back later; the hidden-added layer is shown. No new public method.
- Localization explorer (form) and website / explorer (layer title *earlier places*) eng / fre; Explorer manual eng /
  fre.
- Tests: model keep, `hStoryMap.test.js` (keepUpTo ids: start none, second element [first]), `storyMapPatterns.test.js`
  (one layer, own styles, filter steps, `all` unchanged), `storyElementFeatures.test.js` (`_symbology` → `_style`).
  `npm test` 2079 pass. Explorer, map, website deployed; no browser check.

### 15.3 Browser check (open)

*Barbarian migrations* / Magyars with *Up to the current element*: Carousel next / previous, Vertical list scrolled down
and up — earlier raids stay in their colours with arrows, later ones absent, the current element animates on top.

## 16. Review 8 (Artem 2026-12-09): a polyline transition is the path — implemented, not committed

Request: when a transition place is a polyline, use it as the path: connect the begin place(s) with its first point
and the end place(s) with its last point. Before, every place gave one point (a line or polygon: the centre of its
bounds), so the line jumped over the route.

### 16.1 Decisions

1. Only transition places: a `LineString` gives its points as part of the path, a `MultiLineString` its parts one
   after another. Begin and end places, and polygon transitions, give their centre as before.
2. The polyline is used in its stored direction (its first point follows the begin); it is not turned round.
3. Several begins fork into its first point, several ends fork from its last point; the polyline itself is drawn once,
   in the main path. Arcs curve only the connectors between places; the polyline keeps its points.
4. The transition place is still drawn in its role style; the line goes along it. `draw_line` / `follow_path` follow it.

### 16.2 Implementation

- `storyMapPatterns.connectLines`: a transition is a point `[lng, lat]` or a path `[[lng, lat], …]`. `placeLines`
  builds lines of nodes (forks meet the first / last point of a path); `nodeCoordinates` expands them — the points of a
  path as they are, a straight or curved connector between nodes, repeated points one after another dropped (so the
  last segment, and the arrow, is never zero-long).
- `storyMapModel.elementFeatures`: `pathOf(geometry)` for transition places, else `anchorOf`. Explorer, website and
  the Map module (`/map story=1`, `storyElementFeatures.js`) all use it; nothing on the server.
- Tests: `storyMapPatterns.test.js` (path, forks, order, ends on the polyline, arc, arrow; element features with
  LineString, MultiLineString, polygon, polyline begin), `storyElementFeatures.test.js` (polyline transition).
  `test:shared` 899, `test:map` 262 pass.

### 16.3 Browser check (open)

A story element with a polyline transition (a route): Path — begin → first point → along the route → last point →
end, arrow at the end; Arc — curved connectors, route unchanged; *Draw path* and *Follow path* go along the route.

## 17. Route rules of the Slavs dataset (Artem 2026-12-11) — implemented, not committed

Source: README of `heurist/tests/demo/raw/Slavs` ("Extended Story Element route construction rules"). B, T, E = the
begin, transition and end places in their order; a transition place counts as one, a polyline too (§16).

### 17.1 Rules (replace §14 where they differ)

- No transitions: B = E → pairs B[i] → E[i]; else B = 1 → to every end; else E = 1 → from every begin; else **no line**
  (§14 sent the rest to the last place).
- With transitions, in this order: (1) B = T = E → independent triplets B[i] → T[i] → E[i]; (2) B = T and E > T →
  triplets for the first T ends, the other ends branch from the last transition; (3) otherwise the shared path of §14
  (begins fork into T[0], transitions in order, the last one forks to every end).
- Changed by this: B = T = E ≥ 2 (was a shared path) are now separate triplets; B = T = 1 with several ends gives the
  same lines as before, only the first end is on the main path.
- Kept lenient for other story maps: without begins or ends the transitions alone are the path (README: reject).
- Arrows (`finalLines`), arcs, stages and animation unchanged: triplets are stage 1, branches stage 2.

### 17.2 Implementation and data

- `storyMapPatterns.placeLines`; tests in `storyMapPatterns.test.js` (triplets, branches, shared, polyline as one
  transition; §14 cases with 2-2-2 changed to a shared path). `test:shared` storyMapPatterns pass.
- Data: `php tests/DemoNations.php --db=demo_4 --slavs` — old Slavs elements 13552–13557 deleted (their places kept,
  shared with other nations); 16 tribal territories (place type 10693; A1 = 13802 got date and description only),
  68 route places (P059 a LineString), 27 story elements of nation 13290 in file order, region links skipped; the new
  territories in colour #4f9a96 in the thematic map of layer 13805. Keys `slavs:<Import ID>` in `keys_demo_4.json`.

### 17.3 Browser check (open)

Story map 13603, topic Slavs: M01 two triplets, M02 path + two branches with arrows, M03 four pairs, M16 one triplet
along the Vardar polyline; layer 13805 shows the new territories with the time filter.

## 18. Review 9 (Artem 2026-12-12) — implemented, not committed

### 18.1 Points and decisions

1. Start / End info *Above* / *Below the story*: at most 30 % of the height of the story map, its content scrolls.
2. Start / End info *As the first / last element* (they have no time): before, both showed and animated the whole story
   and left the background map unfiltered.
   - Start: nothing on the map — the background map document hidden, no story places (keep `past`: none kept; keep `all`:
     the grey layer hidden), no time filter.
   - End (Artem asked which is better; chosen: **keep the state of the last element**): the places of the last element
     with its own map settings, its time filter, the earlier places by the keep mode — without its animation (preset
     `none`, no flight when the map is there already). An empty map after the last element looks like an error; the
     end info usually sums up the result.
3. View pane (viewer mode of the Story map tool): no *Add story element*; it stays in the editor.
4. *Play / Stop* before *Go to*: from the next item (the first one again when it is current; from the start after the
   last one); each item with its animation, then 1 s; stops after the last item. Stop: the button, Go to, a new story.
   While Play runs the scroll of the list does not choose another item (the most visible card after a scroll may be
   another one).
5. *Clear previous stories on map* (checkbox in *Animation and styles of the story element*, not in the story map form
   nor in the Map layer dialog): field 2-1090 `clearPrevious: true`. The places kept before an element start at the last
   element with the checkbox (that element itself: none before it); End the same. Hidden, not removed: an earlier
   element shows them again. Keep `all` (the whole story in grey) is not changed.
6. *Animation and styles of the story element*: a Help toggle (?) in the header shows / hides the hints of the fields;
   hidden at first, kept for the page session; also in the Map layer variant of the dialog.

### 18.2 Implementation

- `HStoryMap.css`: header / footer `max-height: 30%; overflow: auto`.
- `HStoryMap`: `featuresOf` start → [], end → the last element; `_setCurrent` returns the promise of the animation,
  calls `binding.setStoryVisible(kind !== 'start')`, `keepUpTo(keptBefore(...))` (exported helper); `play()` / `stop()`,
  Play button in the toolbar (option `playPause` for tests).
- `StoryMapBinding.setStoryVisible(visible)`: hides the visible layers of map layer records (`getLayers`, `recordId`
  set; not the story's own or the result layers) with `setLayerVisibility` and shows only those again; `clear` /
  `clearStory` restore them. No new Map API.
- `elementMapSettings` / `storyStylesFields({element})` / `stylesFormValues` / `stylesFromValues` /
  `describeElementStyles`: `clearPrevious`.
- `HMsg.showMsgDlg` option `headerButtons` (icon buttons before Maximize / Close, `pressed` = toggle); used by
  `editStoryElementStyles` with `HEditForm.setFieldHelpVisible`.
- `StoryMapTool._mountStory`: `addElement` only in the editor.
- Localization eng/fre: Play the story, Clear previous stories on map (+ help), clears earlier places, Show or hide the
  hints.
- Tests: `hStoryMap.test.js` (start nothing, end = last element without animation, Play / Stop, keptBefore,
  setStoryVisible), `storyMapStyles.test.js` (clearPrevious). `npm test` 2100 pass.

### 18.3 Browser check (open)

Long start text above the story; Start / End inline with the background time filter on; Play through a story; an
element of the Franks story (Clovis) with *Clear previous stories on map*; the Help toggle of the element dialog.

## 19. Several polyline transitions from one begin (Artem 2026-12-15) — implemented, not committed

Request: B, T1 T2, E1 E2 gave B → T1 → T2, then T2 → E1 and T2 → E2. Right for points; when T1 and T2 are polylines the
lines must be B → T1 → E1 and B → T2 → E2, as the triplets of §17.

- Rule, before the shared path of §17: B = 1, T ≥ 2, **all** transitions polylines, E ≥ T → B → T[i] → E[i] (stage 1,
  animated together); the other ends branch from the last point of the last polyline.
- Not changed (shared path): a point or polygon among the transitions; fewer ends than transitions (B, T1 T2, E is one
  route); several begins with another number of transitions.
- `storyMapPatterns.placeLines`; test in `storyMapPatterns.test.js`. Help text of *Connect the places* and the Explorer
  manuals (eng / fre): this rule, and "the rest go to the last place" corrected (no line since §17).

Browser check (open): an element with one begin, two polylines, two ends — two routes, an arrow at each end, *Draw the
path* and *Follow the path* run both together; with point transitions as before.

## 20. AbortError when a story map is opened (Artem 2026-12-15) — implemented, not committed

"Uncaught (in promise) AbortError" in the editor with the own map on and a background map document. Not the animation:
`StoryMapTool._setOwnMap` and `HStoryMap._start` activated the same background at the same time; the second activation
aborted the first one. The error also stopped `_setOwnMap` before it filled the own timeline.

- `StoryMapBinding.showBackground`: the same document is activated once, the second call waits for it; a call replaced by
  another document waits for that one. An AbortError is not given to the caller, a real error is.
- `StoryMapTool._setOwnMap`: an error of the background is a console warning (as in `HStoryMap`), the rest goes on.
- Test in `hStoryMap.test.js`. The Map module is not changed.

Browser check (open): open a story map with a background in the editor, own map on — no error, background, story and
timeline shown.

## 21. One animation duration (Artem 2026-12-16) — implemented, not committed

*Flight (ms)* was the time of the move of the map only; draw the path (1500), follow the path (3000) and morph (2000)
had fixed times. Now *Animation duration (ms)*, the same key `map.duration` (story map, or one element in 2-1090):

- The flight takes it, but at most 1500 ms when a path / morph step follows (Artem 2026-12-16: a long duration delayed
  the start); then the path / morph step takes the whole of it. The short fades of the places (400 / 600) stay, but
  are not longer than it; 0 = no animation. Own steps (`custom`) keep their durations.
- Still one time for an element whatever the length of its path; lines of one stage run together, the stages share the
  time by length (§14). No own animation or time per path.
- Stored story maps have 1500 (the default): follow the path now takes 1.5 s instead of 3, morph 1.5 instead of 2.
- `animationSteps(animation, duration)`; help, localization and Explorer manuals (eng / fre); test in
  `storyMapPatterns.test.js`.

## 22. No flight only when the map is there now (Artem 2026-12-16) — implemented, not committed

The check of 27q3 §13 compared an element with the bounds of the last flight: after the user had moved the map, an
element at the same place was not flown to. Now the Map module compares with its view of now: `flyTo(bounds,
{skipSame: true})` resolves false without moving when the zoom would stay and the centre would move by at most 2 % of the
map size (`LeafletMapAdapter.showsBounds`); the binding does not wait then. A map moved or zoomed by the user goes back to
the element. A jump (duration 0) has the same padding as a flight, so End does not move the map. `boundsNearlyEqual`
removed. Map and the story map hosts (explorer, website) must be deployed together.

## 23. Smooth path (Artem 2026-12-16) — implemented, not committed

Curvy corners between the segments of a path. Two new values of *Connect the places*: `smooth` (*Smooth path*) and
`smooth_noarrow`; Path and Arc do not change.

- `storyMapPatterns.smoothPoints`: one centripetal Catmull-Rom curve exactly through every place; `connectLines` uses it
  after the rules of §17 / §19. A polyline transition is smoothed too (the drawing only),
  also where it is drawn as a place (`storyMapModel.smoothSection`): its corners were seen beside the line. 16 points per segment, fewer
  for a long digitised route (about 1000 in all; more than 500 segments stay as they are).
- Two places have no corner: a straight line. So forks are straight and join the path with a corner.
- Arrows, *Draw the path*, *Follow the path* and story elements in map layers need no change.
- Server `StoryMapSettings::CONNECTS` (repo heurist) must be deployed with the client, else the settings are rejected.

## 24. Network on map for any Query Source (Artem 2026-12-17, item 14) — implemented, not committed

The places by role, their connection and symbology work for the records of any Query Source, not only for story
elements. Animation stays a matter of story maps.

### 24.1 Decisions

- **Storage:** 2-1161 keeps the begin / main places, one path per value; the rest is JSON in **2-1090 of the Query
  Source**: `{places: {transition, end}, connect, symbology}`. `"network": false` = switched off, the values are kept.
  Old records and the old map viewer are not affected. The field must be added to the type Query Data Source (3-1021).
- One network per record of the result; no lines between records. Begin empty = the own geo fields of the record, without
  those used as transition or end.
- **Independent of *Individual Linked Map Features*.** Off: places, lines and arrows are all of the record. On: a linked
  place stays the feature of the linked record (link tree, its thematic values), and gets the symbology of its role; the
  lines are the same and belong to the record. As before, a record linked from two records gives two features.
- *Load dynamically by map extent* is not used with a network: a missing place would give a wrong path.
- Symbology and connection: own 2-1090 of a story element, Query Source, 2-1090 of the Map layer, layer symbology.
- The samples are under *Connect the places*, with the hints, drawn by `connectLines`.

### 24.2 Implementation

- Server: `/map` parameters `network`, `transitionfields`, `endfields` (`MapFeatureService::networkSelections`); records
  mode = one feature with `properties.story`, features mode = `_role` on each feature. `map.network` of a Query Source,
  `source.network` of a layer; constant `DT_ANIMATION_STYLES`. `QuerySourcePresentationService` reads all values of 2-1161
  and of the time fields (it took only the first).
- Form: `storyStylesFields` (8 fields, all but the begin optional) and `storyAnimationFields` (section *Animation*), used by
  the story map editor, the popup of 2-1090 (new header checkbox *Optional properties*) and *Geographic fields*
  (`HGeoFieldSelector`, header checkbox *Network on map*). `connectSamples.js`, `networkSettings.js`.
- *Select* of the geographic fields is a dropdown: `HFieldTree` with `marks` / `openCodes`, no popup over a popup.
- Generic additions: `HMsg` `headerButtons` item `{checkbox: true}`, field option `helpPicture`, special `hidden(context)`
  and `describeEmpty`.
- Map: `expandStoryFeatures(…, {network})`. Export: the places of all roles, no lines.
- Fixed on the way: *Moving symbol* of the story map editor had no Edit button (the editor `symbol` was not given).

### 24.3 Browser check (open)

Query source 34240 (persons): *Network on map*, transition = birth/event places, Arc; with *Individual Linked Map Features*
off and on: click a place and a line. The same source in a Map layer. The popup of 2-1090 and *Mapping* of the story map
editor: order of the fields, *Animation* section, dropdown, samples.

### 24.4 Arrows and marker clusters, Show raw (Artem 2027-01-02, items 6 and 8) — implemented, not committed

- With marker clustering the arrow of a path is no longer counted in a cluster: it is given to Leaflet.markercluster in a
  layer without a position, drawn like a line (`createUnclusteredLayer`; a feature group does not do, the plugin unpacks it).
  The layer opacity reaches the layers inside a group (`applyChildOpacity`). At a low zoom the end place may be in a cluster while its
  arrow stays at the end of the line.
- *Show raw* of *Mapping location fields* shows the field paths only, no styles or other JSON (Artem, item 10; first the
  stored text of 2-1090 was shown under it). With transition or end places (stored in 2-1090) the text has all paths, one per
  line, read only, so that they are not saved as begin places; with begin places only it is the input. Generic: special
  `rawText(value, context)` returns a text or null.

### 24.5 Common symbology, styles in the legend (Artem 2027-01-02, item 9) — implemented, built, not deployed, not committed

Decisions:

- The styles of the geographic fields win over the symbology and the thematic maps of the layer, as before. The layer style
  is used only for places and lines without one.
- **Common symbology** for all places and the line, then the checkbox **Individual symbology**: ticked, the Begin,
  Transition, End and Line symbology are shown. It is ticked on opening when one of the four is defined; unticked, the four
  are removed on save.
- The legend lists the styles by role (information only). The ranges of a thematic map are listed only with **Show in
  legend**, which replaces *Hide in legend* for all thematic maps, also of Map layers (plan 17, Change 2027-01-02).

Implementation:

- `symbology.common`; `effectiveMap` resolves it level by level: own role, own common, role of the story map (Query Source,
  layer), its common. The moving symbol does not use it. The three forms share `storyStylesFields`.
- Server `StoryMapSettings::SYMBOLOGY_ROLES` has `common`: **deploy with the client**, else saving a story map is rejected.
- `expandStoryFeatures` returns `roleStyles` `{items: [{roles, style, geometryTypes}], layerGeometryTypes}` for
  `LegendRenderer`. Roles with the same style are one section. Not listed: arrows, own styles of single story elements.
  `layerGeometryTypes` null = nothing uses the layer style: its symbol is not listed and its thematic map radio buttons are disabled.
- After *Edit layer symbology* a layer with `roleStyles` is read again: they inherit missing values from the layer symbol.

Checked in headless Edge with `demo_4` (responses changed in the browser, no record written): source 14011 (legend with and
without *Show in legend*, common only, disabled radio buttons, the dialog), story map 14013 with a common symbology.
Not checked: saving (needs a login), a Map layer with its own thematic maps.

## 25. Connection points of polyline begin and end places (Artem 2026-12-18) — implemented, not committed

Story elements and *Network on map*: a polyline **begin** place is connected at its last point, a polyline **end** place at
its first point (before: the centre of its bounds). A multi-line: the last point of its last part, the first point of its
first part. Unchanged: a polyline transition is followed along (§16), a polygon is connected at its centre (the centre of
its bounds), *No line* connects nothing. In the stored direction of the polyline. Changes §16.1 item 1.
`storyMapModel.anchorOf`; tests in `storyMapPatterns.test.js` and `storyElementFeatures.test.js`.

## 26. Morph through the transition polygons (Artem 2026-12-18, item 20d) — implemented, not committed

*Change (morph)*: begin polygon → every polygon transition in its order → the end polygon.

- A transition that is not a polygon is skipped by the morph and drawn as a place, as before. The polygon transitions are
  the shapes on the way: not drawn as places of their own (only with this animation and a begin polygon).
- Each change takes the *Animation duration*. Between two changes the polygon has the whole shape of the transition (all
  its parts and holes); as before, the largest part is morphed and the other parts fade out.
- No end polygon: the last transition shape stays and the end place fades in. No begin polygon: no morph.
- `storyMapBinding.morphTargets` / `_morph`, `LeafletLayerAnimation.morph`; test in `storyMapPatterns.test.js`.

## 27. Split and merge in the morph (Artem 2026-12-18, item 20e) — implemented, not committed

- **Split**: one polygon changes into all end polygons at the same time.
- **Merge**: all begin polygons change into one polygon at the same time.
- With polygon transitions the merge goes into the first one, the split starts from the last one.
- Several begin and several end polygons without polygon transitions: **in pairs**, as the connection of points (Artem
  2026-12-18, second version; before: all into the largest one). First begin → first end, second → second. More end
  polygons: the last begin changes into the largest of the end polygons left, the others appear at the end. More begin
  polygons: those left merge into the last end polygon (our choice, not discussed).
- The parts of a multi-polygon split and merge in the same way when the other side is one shape. Parts smaller than 10% of
  the largest one (small islands) do not take part: they fade out / appear at the end, as in §26. One multi-polygon into one
  multi-polygon: the largest part into the largest part, as before.
- While they move, the pieces have the style of their begin polygon; the style of the end polygons comes with the end.
- `animateLayer` step `morph`: `targets` (several geometries) beside `target`. A shape to be cut is thinned to 300 points
  on the way (the cut is slow for large polygons); the shape at the end is exact. A shape that can not be cut: each polygon
  changes as a whole.
- `polygonParts.planMorph` / `morphShapes` (flubber `separate`, `combine`), `LeafletLayerAnimation.morph`,
  `storyMapBinding.morphTargets`; tests `polygonParts.test.js`, `storyMapPatterns.test.js`.

## 28. Fade in one by one, fade in and out (Artem 2026-12-18, second item f) — implemented, not committed

- *Fly and fade in*, element **without a line** (*No line*): the begin places at once, the transition places **one after
  another** in their order, the end places at once. With a line as before.
- New preset **Fly, fade in and out** (`fade_in_out`): the begin places appear and disappear together, then each transition
  place, then the end places appear and stay. Each takes the *Animation duration* (30% in, 40% shown, 30% out). Without end
  places the last transition stays, without transitions the begin places. With *Animation duration* 0 all are shown at once.
  It is for *No line*; with a connection the line is visible all the time.
- `elementSteps` in `storyMapPatterns.js`; `animateLayer`: `fade_in` with `sequence`, new `fade_in_out` (`sequence`,
  `keepLast`). Server: the preset is allowed in `StoryMapSettings::ANIMATION_PRESETS` (heurist repo).

## 29. Moving symbol as any point symbol (Artem 2026-12-18, item 20j) — implemented, not committed

The moving symbol of *Follow the path* was always a circle, and a value equal to the default symbol (e.g. the fill color
`#ff0000`) was taken from the stroke color: the editor stores only the values that differ from the default symbol. Now
`MapApplication.animateLayer` completes the symbol (as the style of a layer) and the adapter draws it with the same code as
the points of a layer: image (file or URL), icon font, record type icon (of the story element) or circle with fill, stroke
and opacities. No moving symbol set: the white circle with the colour of the line, as before.

## 30. Polyline places on the line, thematic colours per route (Artem 2026-12-22, item 9) — implemented, not committed

Example: demo_4, story element 13366 *Battle of Tours (Poitiers)*: begin paths 14034 (Franks) and 14033 (Arabs), each a
Place with a pointer *Nation* 1216; *Connect the places* smooth, *Follow the path*; a thematic map of the Line symbology on
`100:lt1087:12:lt1216:1118:1` (Arabs green, Franks pink).

1. **Thematic map per route.** The lines are features of the element (rec_ID 13366), so both got both values (Franks,
   Arabs) and the first range won. Now `StoryMapService` keeps for each place the path it was read through (`_path` and
   `meta.paths` of `/map`: `{code: '100:lt1087:12', recordIDs: [13366, 14034]}`, `placeRecords[role][i].path`);
   `elementFeatures` gives each line and arrow the paths of the places on it, each place its own
   (`properties._placePaths`). The Map module (`thematicAttributes.matchPlacePaths`) keeps a value reached through a place
   field only for the features of that place (the record chain of `/records resolveDetails`); values of direct fields
   or through other fields apply to all. No new request, no server change.
2. **Begin and end polylines are part of the line** (replaces §25): the line goes along a polyline begin place from its
   first point and along a polyline end place to its last point, as along a polyline transition (§16). So *Smooth*
   smooths them too, and *Follow the path* starts at the first point of the begin polyline and ends at the last point of
   the end polyline. A fork still leaves a place at its last point and comes to a place at its first point; the whole
   place is on its own line (e.g. B = 2, T = 0, E = 1 polyline: two forks to its first point, then the end polyline as
   the main path). `storyMapPatterns.placeLines` works with references to the places (`connectLines` returns `places`).
3. **Symbology of the places when connected**: points and polygons use the symbology of their role (B / T / E); a
   polyline place on a line is drawn only as the line, in the line symbology (no patches in several styles; the smooth
   copy of a polyline transition of §23 is gone). Without a line (*No line*, unequal pairs) a polyline is drawn as a
   place in its role style, as before.
4. Route rules unchanged (§17). For 13366 Artem confirmed (2026-12-22) that B = T = E gives the triplets (each army its
   own way) and B = T = 2 with one end gives B1 → T1, B2 → T2, then T1 → T2 → E1, both correct.

Not changed: story elements in an ordinary map layer and *Network on map* (`/map story=1`, `storyElementFeatures`) have no
place records, so their lines still get the values of the whole record. Tests: `storyMapPatterns.test.js`,
`hStoryMap.test.js` (service paths), `apps/map/test/thematic/attributes.test.js`, `storyElementFeatures.test.js`.
Checked with the real `/map` and `/records` answers of 13366: Franks line `#e80294`, Arabs line `#6de708`. Browser check
open.

## 31. Polygons only on the current element (Artem 2026-12-24, item 4) — implemented, not committed

Problem: the kept places (*Keep on the map* = *Up to the current element* or *The whole story*, `showStory` + `keepUpTo`)
had all features of the elements, polygons too. After a morph the begin / transition / end polygons came back in the
next step; a polygon (e.g. nation borders) that is the begin place of several elements one after another was drawn once
per element, and its semi-transparent fill became opaque.

Agreed (option a, default behaviour): **polygons are visible only for the current element**. `StoryMapBinding.showStory`
leaves out `Polygon` / `MultiPolygon` features from the kept layer, in both keep modes (`isPolygon`); with no feature
left no kept layer is added. Lines, arrows and points are kept as before; *Clear previous stories on map*
(`clearPrevious`) is unchanged. The current element (`showElement`) draws and animates its polygons as before.

Deferred (option b): `keepLastPolygons` in *Animation and styles* of an element, next to `clearPrevious` — the last
visible polygons stay for the next element: the result of a morph, the last faded-in polygon, or the polygons of the
element (no animation).

Test: `storyMapPatterns.test.js` (keep past / all: no polygons kept; a story of polygons only adds no layer).

## 32. Save instead of Apply, question before leaving (Artem 2026-12-24, item 4) — implemented, not committed

Problem: complex thematic maps of a story map were lost several times — the story map was not saved. *Apply* under the
form did not save: most changes are applied to the story at once; Apply only applied a new query, rule, single story,
element type or background map (after a question). Close asks Save / Discard / Cancel, but closing or reloading the
browser window did not.

Agreed: (a) the button under the form is **Save** (`_saveForm`, the toolbar Save too): it saves the story map and opens it
again, so the waiting query, rule and map are applied; a new topics query is offered in Show for, as Apply did. Primary
while there are unsaved changes (`_syncApply`: `_dirty` or waiting values). `_apply` and its question are removed.
(b) no auto-save: the editor asks before the window is closed or reloaded with unsaved changes (`beforeunload`).
Test: `storyMapTool.test.js`.

## 33. Reload the story reads the map document again (Artem 2026-12-24, item 5) — implemented, not committed

Problem: *Reload the story* (toolbar Refresh, `_reloadStory`) read the story elements and cards again, but not the
background map document: `StoryMapBinding.showBackground` does nothing when the document is active already, so a changed
map document (layers, symbology) was shown only after the editor was opened again.

Change: `HStoryMap.refresh({reloadBackground: true})` and `HStoryMap.reloadBackground()`; the binding's
`showBackground(background, {reload: true})` activates the active document again with `force` (the Map module reads it
from the server, as `reloadMapDocument`). A fixed map document is read before the places go into it; the map document of
the topic (`fromTopic`) when the story of the topic is shown again. Without a topic in Show for only the map document is
read again. Other refreshes (save of an element, template change) keep the document as it is.
Tests: `hStoryMap.test.js`.

## 34. No Optional properties in the Animation and styles dialog (Artem 2026-12-24, item 6) — implemented, not committed

The *Animation and styles of the story element* dialog (and the same dialog of a Map layer, *Story elements of this
layer*) always shows all fields; the *Optional properties* checkbox in its header is removed (`editStoryElementStyles`,
`showOptional: true`). The Help button stays.

## 35. Several begin polylines without transitions and ends (Artem 2026-12-28) — implemented, not committed

Problem (record 13518 of demo_4, *Smooth path*): two begin polylines, no transition and no end place gave no line, so
they were drawn as stored, not smooth and without the *Draw the path* animation.

Rule (`placeLines`): only begins or only ends, several of them → each polyline is a line of its own (stage 1, animated
together), with its arrow for the options with arrows. Points and polygons there get no line, as before. Unchanged:
several transitions alone are one shared path (§17); unequal begins and ends without transitions give no line.
Test: `storyMapPatterns.test.js`. Browser check open.
