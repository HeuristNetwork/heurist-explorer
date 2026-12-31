# Ideas

Ideas for later, without a date and not agreed for implementation. Started 2026-12-29 (Artem). When an idea is taken up, it
gets a plan and a row in `roadmap.md` and is removed here. Open items of finished plans are in `leftovers 24, 27-34.md`.

| # | Idea | Module | Source |
|---|---|---|---|
| 1 | Timeline filter for Graph and Data | Timeline, Graph, Data | `41 Demo-Database-and-Website-Plan.md` §4.4 |
| 2 | Keep the last polygons of a story map | Story map | `27q4 DONE Story-Map-Patterns-and-Animation-Plan.md` §31 |
| 3 | An expansion level as a Map layer or Timeline group | Map, Timeline | `09 Expansion-Levels-Graph-and-Data-Plan.md` §8 |
| 4 | *Edit order* of a workspace in the docked Explorer list | Explorer | `21b DONE Query-Source-Workspaces-Plan.md`, *Implementation notes* |
| 5 | Pairs of maps and timelines on one page | Website | `44 Story-Map-and-Timeline-on-Websites-Plan.md`, item 2.2 |
| 6 | Popup template of the timeline | Timeline | plan 44, item 2.3 |
| 7 | Thematic colours of the map on the timeline | Map, Timeline | plan 44, item 2.5 |

## 1. Timeline filter for Graph and Data

The visible range of the timeline already filters the Map. The same could hide records in the Graph (Explorer and websites)
and in Data (websites only). It works with record ids from the timeline, not with dates, because the shown records may have no
date fields. In the Graph a linked record is hidden when no visible record leads to it.

Recommended order: the common part and the Graph first (about 190 lines); Data (about 150 lines, touches paging, counts and
export) only when a real website needs it. Discussed 2026-12-16; the details and open questions are in the source.

## 2. Keep the last polygons of a story map (`keepLastPolygons`)

Now polygons are shown only for the current story element. With this option in *Animation and styles* of an element, the
last visible polygons (the result of a morph, or the polygons of the element) stay on the map for the next element.

## 3. An expansion level as a Map layer or Timeline group

The Graph and Data show linked records level by level. The same level query could give a separate Map layer or Timeline
group with its own style. It was phase 4 of plan 09, postponed.

## 4. *Edit order* of a workspace in the docked Explorer list

The *Query Sources* list in Explorer shows a workspace but does not change it; order and folders are changed in the workspace
editor. A button *Edit order* in the panel header would allow dragging in the list itself, with Save and Cancel.

The widget of the editor (`WorkspaceTreeEditor`) can be used. Still needed: an edit mode of the panel, a check of the rights
on the record, and a check that nobody else changed the workspace meanwhile.

## 5. Pairs of maps and timelines on one page

A timeline works with every map of the page. With several maps and timelines an author could choose which map a timeline
filters and shares its map document with. Rare, so deferred (plan 44).

## 6. Popup template of the timeline

The Map can show a popup with an own template; the timeline has only the tooltip. The shared `RecordPopupContent` can be used.

## 7. Thematic colours of the map on the timeline

The items of a timeline band could have the colours of the thematic map of the same layer. The thematic code must move from
`apps/map` to `shared`, and the colour of a bar now means the certainty of its date: that needs another sign first.
