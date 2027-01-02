# Plan 44: Story map, Map and Timeline together on website pages

**Status: agreed with Artem 2026-12-31; phases A-D implemented the same day. All tests pass; map, timeline, website and
explorer built. Checked in headless Edge on the pages of `demo_4` with the new builds, nothing saved there. Not deployed, not
committed, not yet checked by Artem. What differs from the plan and what is not checked: *Implementation notes*.**

## Context

On a website page a Story map, a Map and a Timeline do not work together well yet. With a background map document the
timeline loses the list of story elements. Visitors can switch off layers the story needs. A page search always replaces
the map document. Artem gave 13 tasks; they are graded here, and the useful ones are implemented in four phases.

Plan 35 is planned to start on 5 January: Artem decides whether 44 goes before it.

## Grading

Size: S = a few places, M = one module with tests, L = several modules.

| Item | Size | Decision | Remark from the code |
|---|---|---|---|
| 1.1 Navigation and playback on a website | S | **Phase A** | `HStoryMap` already has this toolbar (`options.toolbar`); the website does not switch it on |
| 1.3 Renderers of story layers | S | **Phase A** | Artem: the drawing is right, only the legend must respect *Hide in legend* |
| 1.5 Click on the timeline selects the story element | S | **Phase A** | Artem: yes, timeline only. `HStoryMap.goTo` exists |
| 2.4 Date in a box, bold | S | **Phase A** | CSS and one wrapper element |
| 3.2 *Filter by the timeline*: off / reset / permanent | S | **Phase A** | Artem: permanent = on from the start |
| 1.2 Lock map and timeline controls during a story | M | **Phase B** | Also fixes a conflict, see B1 |
| 1.4 Story elements on the timeline with a map document | M | **Phase B** | Same mechanism as 3.1 for the timeline |
| 2.1 Map document options of the timeline, sync with the map | M | **Phase C** | Partly redundant: the sync exists already, but can not be configured |
| 3.1 Current result over a map document | L | **Phase C** | Per module, not per map document |
| 2.6 Compact mode | M | **Phase D** | vis-timeline 8.5.4 has built-in clustering |
| 2.2 Pair several maps and timelines | M | Deferred | Rare; to `ideas.md` |
| 2.3 Popup template of the timeline | M | Deferred | To `ideas.md`; shared `RecordPopupContent` can be used |
| 2.5 Thematic map colours on the timeline | L | Deferred | To `ideas.md`; thematic code must move from `apps/map` to `shared`; bar colour now means the certainty of the date |

## Phase A: small items

**A1 (1.1).** New setting `navigation` (default off) of the Story map element, section *Behaviour*: *Story navigation and
playback*.
- `shared/src/widgets/storymap/storyMapConfiguration.js`: normalize and serialize it (unknown settings are dropped now).
- `apps/website/src/designer/widgetForms.js` `openStoryMapForm`: field, listed in `sections.behaviour`.
- `apps/website/src/siteStoryMap.js`: pass `toolbar: settings.navigation`. No Add / Edit places buttons, they need their own
  options. Check the toolbar styles on a page.

**A2 (1.3).** `combinedThematicSymbology` (`storyMapPatterns.js`) joins the renderers and loses `hideInLegend`.
- Mark the fields of a hidden renderer; the title is made of the visible renderers only; all hidden = the joined one is
  hidden.
- Keep the mark in `apps/map/src/utils/normalizeLayerStyle.js` (`normalizeThematicFields`), skip these fields in
  `apps/map/src/ui/legend/LegendRenderer.js`. The drawing does not change.

**A3 (1.5).** `siteStoryMap.js`: listen to `heurist-timeline-selection-changed` of the linked timeline; when the record is an
element of the story and not the current one, call `widget.goTo(id)`. Remove the listener on destroy. `goTo` stops Play.

**A4 (2.4).** `TimelineToolbar.js` and `style.css`: the date button and `.htl-date` in one box with a border, the date bold. **2027-01-02 (Artem):** one button with the icon and the date, a click anywhere in it changes the mode.
Colours from the `--h-color-*` variables.

**A5 (3.2).** `options.interaction.timeFilter` of the Map becomes `off | reset | permanent`; stored `true` is read as `reset`,
`false` as `off`.
- *reset*: as now. *permanent*: on from the start, stays on after a new result or another map document; the clock button
  still switches it off.
- `mapConfigurationDefaults.js`, `mapConfigurationSchema.js`, `mapConfigurationForm.json`; in `MapApplication.js`
  `setTimeFilter`, `switchOffTimeFilter`, `applyTimeFilter`.
- The same field is used in Explorer and on websites, because it is one stored setting.

## Phase B: story map with map and timeline

**B1 (1.2).** New method `setControlsLocked(locked)` in the public APIs of Map and Timeline.
- `DocumentControlPanel`, `LayerPanelItem`, `TimelineLayerPanel`: the choice of map document, layer visibility and thematic
  map are shown but disabled, with the tooltip *Controlled by the story map*. Legend, opacity, base maps and zoom still work.
- Map: no clock button while locked.
- `StoryMapBinding` locks the map when a story is shown and unlocks it in `clear` / `clearStory`; `siteStoryMap.js` does the
  same for the timeline. **Website only**: in Explorer the author needs the controls.
- **Conflict to fix, also in Explorer** (found by reading the code, to be confirmed by a test): when the story moves the
  timeline, the timeline sends its new range to the map. `MapApplication.setTimeFilter` then replaces and pauses the time
  filter of the story element. While a story filter is set, a timeline range is only remembered and offered again afterwards.

**B2 (1.4).** The story as a separate timeline band in every map document.
- `TimelineDocumentApplication`: `hostLayers` (`addLayer`) belong to the Workspace document only. They become bands added to
  whichever document is active, first in the list, and stay when the document changes.
- `siteStoryMap.js`: use `storyTimelineLayer` (as Explorer) instead of `storyTimelineSync`, which replaces the bands of the
  active document. A new story is zoomed to its extent (new `fit` option of `addLayer`).
- The current element is selected and moved to the centre, zoom kept, as now. Remove `storyTimelineSync` if nothing uses it.

## Phase C: map documents on a page

**C1 (2.1).** Timeline options:
- `ui.showCurrentDocument`, `ui.showMapDocuments` (default on): `DocumentControlPanel` supports both already.
- Section *Map documents*: *Allowed map documents*, *Default document*. Both work already but are hidden in the form. The list
  of documents moves from `apps/map/src/ui/config/mapFormLists.js` to `shared`, for both apps.
- `mapDocuments.syncWithMap`, website form only: *Show the same map document as the map*. **Default on, because pages do this
  already** when both modules share the selection. When on, the two *Map documents* fields are hidden.
- `apps/website/src/PageSync.js`: document sync no longer depends on the shared selection; off = the timeline neither takes nor
  sends the document; a module mounted later gets the document shown now (only changes are sent today). At the start the map
  decides.

**C2 (3.1).** Option *Show the current result over the map document* (`mapDocuments.resultOverlay`), website form of Map and
Timeline, default off.
- **Per module**: a map document is a shared record, also used in Explorer and on other pages.
- `ModuleHandle.setDataSource`: with the option and an active map document it does not switch to the Workspace document.
- Map: the result is one run-time layer on top of the active document. It moves with a change of document, uses the default
  symbology, follows the time filter and *Zoom to result*.
- Timeline: the band *Current result* is added to the active document by the mechanism of B2.
- The layer or band can be switched on and off in the panel; during a story it is locked as the others.

## Phase D: compact mode (2.6)

- Already possible today: *Labels: hidden* and *Stack overlapping items: off* draw all items over each other in one row. It
  does not show how many there are.
- New option `timeline.compact` (*Merge close items*, default off): the `cluster` option of vis-timeline in
  `VisTimelineEngine.js`. Items close in time **at the current zoom** become one item with their number, per band; zooming in
  splits them, as marker clustering on the map.
- Own template for a merged item (number, dates in the tooltip). A click selects all its records (`_recordsForItems` must know
  merged items); a selection from another module marks the merged item that contains the record.
- **Try first** with the plague outbreaks: our items overflow their box and have an own template, so stacking may not fit. If
  it does not work well, stop and use only the overlapping drawing with half-transparent items. No own clustering code.

## For every phase

- Texts in `localization_eng.txt` and `_fre.txt` of map, timeline and website; user manuals of Map, Timeline and website editor.
- Existing input types only. No new endpoints and no server changes expected.
- Update the Status line of the plan and `current-work.md`. Commit only when asked. The open Crosstabs changes in the working
  tree are not touched.

## Verification

- Extend `storyMapConfiguration`, `storyMapPatterns`, `hStoryMap`, `storyMapBindingRace`, `timeFilter`, `moduleHandle`
  (`shared/test`), `pageSync`, `storyMapForm` (`apps/website/test`), `documents`, `configurationForm` (`apps/timeline/test`) and
  the Map configuration, legend and document tests. Then `npm test` and the builds of map, timeline, website and explorer.
- Browser checks with `demo_4`. The website 12852 is edited by hand by Artem: read it only, use a separate test page.
  1. Story map + Map + Timeline, story **with** and **without** a background map document: story band visible, current element
     selected, click on the timeline changes the element, Play and *Go to* work, controls locked and unlocked again.
  2. A story with *Apply time filter on the background map* and a linked timeline: the filter stays while the story moves.
  3. *Cities and the plague* as a copy: a Filter search shows outbreaks over the map document, on map and timeline.
  4. Filter by the timeline: off, reset and permanent with a new search and another map document.
  5. Compact mode with the plague outbreaks: zoom in and out, selection to and from the map.
  6. Explorer: Map, Timeline and Story map tool work as before.

## Implementation notes (2026-12-31)

**Differences from the plan**
- **Story band first also in Explorer.** Bands of the host (`addLayer`) are the first bands of every map document; in Explorer
  the story was after the Workspace bands before. Explorer keeps `storyTimelineSync` for a story map's own timeline.
- **Start of a page** (`PageSync`): the map decides the map document, but a timeline that shows a result of its own keeps it
  (unless it has *Show the current result over the map document*). Two maps share the document only when they share the
  selection.
- The document sync of map and timeline works now also **without a shared selection** (option on by default).
- `mapDocuments.initiallyActive` of the timeline: default empty instead of `dynamic`; the old value is read as empty.
- The list of map documents is in `shared/src/data/mapDocumentFormLists.js`, used by `mapFormLists.js` and
  `timelineFormLists.js`.

**Phase D.** `engine/vis/mergedItems.js`. vis-timeline draws the merged items; the fallback (half-transparent items) was not needed.
A click selects the items of the merged item, not the merged item itself, so the selection stays when a zoom splits it.
A double click zooms to it. vis-timeline has no public list of merged items: the engine reads `timeline.itemSet.clusters`.

**Found and corrected during the browser checks**
- **Large results on the timeline**: vis-timeline measured every item separately when it was added. 1000 items took 8 seconds, 5000
  outbreaks more than 30 (also before this plan, without compact mode). The timeline is hidden while items are added and
  measured once (`VisTimelineEngine._fill`): 5000 outbreaks take 3 seconds.
- A search given to map **and** timeline: each one changed the document of the other at the same moment and the map stayed
  empty. Now each changes only its own.
- **Empty bands** (old error, seen in Explorer with the story *Empires*): the move to a story element that was not drawn yet gave
  vis-timeline an invalid scroll position, then no item was shown. `VisTimelineEngine._scrollTo` goes to its date first.
- The map layer of the current result kept the title of the first result.
- The panels of a map and a timeline on one page used the same radio group: only one of them showed its active document.

**Checked in headless Edge** (page settings changed only in the browser): *Age of Migration* (story with a background map document:
band, click on the timeline, Play, locked panels, time filter of the story stays when the timeline is moved), *Empires* and *Royal
family* (stories without one; unlocked after the story is cleared), *Plague outbreaks* (heat map cells with and without the
overlay; *off*, *reset*, *permanent*; compact mode with 5000 records), *Life paths* (clock button, *reset* with another
document), Explorer with a search, Map, Timeline and the Story map tool (*Empires*).

**Not checked in a browser**: the new fields in the forms of the website designer and Explorer (they need a login), French texts,
*Hide in legend* on a real story, a published module.

The Map and Timeline user manuals are still empty (*under construction*); the new options are described in the website editor
manual.

**Review 1 (2027-01-01).** A page opened with a Saved filter in its URL (*Life paths*, `?source=14225&v.X1=2533`): the map stayed
empty until the action was clicked. It started with the query only, without the place fields and connections of the query source.
Now it gets the whole DataSource (`currentDataSource` in its start state, `restoreMapState`), as the timeline does. The same for a
map with its own query source.

**Review 2 (2027-01-01).** A timeline band of a map document showed the items of every date field, not those chosen in its Query
Source (layer 14229, source 14228). `/map/layer/{id}` gives `timeline.fields` of the layer, without them those of its source
(`MapPresentationService` in the server repository), and `dataSourceFromLayerDefinition` passes them on. Test:
`heurist/tests/MapLayerTimeFieldsTest.php` (local).

**Review 3 (2027-01-01).** *Refresh* of a layer in the timeline and on the map used the query remembered when the map document was
opened; a Query Source changed elsewhere was seen only after *Reload map document*. Now the button reads the map layer with its
Query Source again, then its data (`reloadLayer` of the timeline, `refreshLayer` with `definition` of the map). On the map style,
opacity, selection and view stay. Also fixed: after *Edit layer* on the map a later refresh could bring the old query back.

**Review 4 (2027-01-01).**
- A Map or Timeline of a page with a *Default document* and *Workspace/Filtered Result* off stays on its map document: a search or a
  Saved filter of the URL is not shown there (`keepsMapDocument` in `PageSync.js`). With *Workspace/Filtered Result* on, or without
  a default document, a search replaces the map document as before; *Show the current result over the map document* shows both. A
  timeline that follows the map takes the document of the map.
- The section *Map documents* of the timeline is only in the website form: in Explorer the timeline follows the map.
- The timeline did not store its options at all. Now they are user preferences (`heurist-timeline`), saved by the form and read at the
  start, as in the other modules. A guest gets a message that they are not saved.

**Review 5 (2027-01-01).**
- *Selection in a module* (27l1): a selection made in another module of the shared group counts only with the records the source
  module has (`PageSync._ownRecords`). An event selected in the graph takes the selection off the list of persons, but the events
  of the last person stay, as with an empty selection. A Data list knows only its page, so for other records it asks
  `/records` with its query and the ids (`shared/src/data/matchingRecords.js`, moved from Explorer, plan 42).

**Review 6 (2027-01-01).**
- With *Individual Linked Map Features* an event or a place selected in another module selects its own places on the map, also when
  they belong to the life path of a person (`getFeatureIdsByLinkedRecord`, from `_path` and `_geoRecordID`). The lines go with the
  person only. A layer with the record itself goes first. A click on the map still selects the person with the whole path.
