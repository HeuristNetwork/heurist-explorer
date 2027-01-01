# 27o Multilevel layout: a module as the background, content over it

**DONE 2026-12-01** (Artem): all phases and reviews committed (explorer `e31ca15`, heurist `64301c104`). Status lines below that say *not committed* are older.

**Status: agreed 2026-11-30 (§3, §3.2a; open points §8 answered); phases A-D implemented 2026-11-30 (§9), both repos,
not committed, website / explorer / reports deployed, test page 210301 in website 210003 of osmak_mapping, no browser
check.**
Roadmap stage A row *27o Multilevel layout*. Builds on `27n DONE Page-Editor-Element-Panel-Plan.md` (element name
`data-h-name` §9, action *Show / hide* `toggle` §10, *Initially hidden* and reveal effects §8 / §18.2b),
`27k DONE Website-Element-Options-Plan.md` (reveal on scroll), `27l1 DONE Page-Module-Links-Plan.md` (modules of a page
linked to each other: unchanged here).

## 1. Context

Websites need a map (or a timeline, graph, image) as the background of a page or of a section, with content over it.
Use cases (Artem, 2026-11-30):

- **a)** one or several result lists (or a legend, a text) over the map, always visible;
- **b)** a group with any content, shown and hidden by a button;
- **c)** such a group either stays open until closed, or is ephemeral: a click outside or Esc hides it.

Legacy websites of 27p (MapOfTheAbsentees, PFC, DigitalHarlem) use this layout, so 27o comes before 27p.

## 2. What exists and is reused

- **Groups** (`[data-h-control="group"]`) with an Own style (display block / flex / grid, width, height, max-height,
  overflow, colours, shadow). `position`, `margin`, `z-index` are **not** in the CSS whitelist (`PROPERTIES` in
  `cmsDocument.js` = `StyleCompiler::PROPERTIES`) and stay out: layers are set only through this plan's settings.
- **Element name** `data-h-name` (27n §9) and the action **Show / hide** `toggle` (27n §10): target = a named element;
  `siteRuntime.toggleElement` shows / hides it, marks the links `is-active` / `aria-expanded` and fires window `resize`
  (maps and timelines redraw).
- **Initially hidden** `data-h-hidden` and the reveal effects `CMS_REVEALS` (fade, up, down, left, right, zoom) played
  when an element is shown.
- **Screen sizes** `SCREENS` (medium 1024, narrow 640, small 375).
- **Modules inside groups** work as now (sync, page module links 27l1).

## 3. Decisions

Answers of Artem to the first proposal (2026-11-30):

1. Position: **on the stage** (§3.2), not next to any other element of the page. Correction the same day: a popup
   **next to its toggle button** is needed as well (the usual dropdown look) — §3.2a.
2. **No drag and no resize** of panels by visitors.
3. Remembering a collapsed panel between pages: it is a question about visitors, not the designer. **Not remembered**
   (simpler, every page looks as designed); the designer sets the start state (*Start collapsed*, §3.3). In navigation
   mode swap a cached page keeps its state anyway, because the page is not rebuilt.
4. Narrow screens: **panels stack below the base** (§3.5).

### 3.1 Two roles

- **Stage** — a group with the layout *Layers*. Its first child that is not an overlay is the **base** (a map,
  timeline, graph, image, any element); it fills the stage. The other children are **overlays**.
- **Overlay** — a group inside a stage, one of three kinds:

| Kind | Visible at start | Closed by | Typical use |
|---|---|---|---|
| **Panel** | yes | not closed; collapsed to its title bar when it has a title | result list, legend, text |
| **Popup** | no | × button, the same Show / hide button again | filter form, information box |
| **Popup, close on click outside** | no | as Popup, plus a click outside it and Esc | short help, details |

A popup can also be shown **next to the button that opened it** (§3.2a), inside or outside a stage. A popup
**outside a stage** with the anchor *centre* is shown in the centre of the window, as a dialog.

"Map as the page background" = a stage with the option *Fill the window below the header*. The same works for one
section of a long page.

### 3.2 Position on the stage

- **Anchor**: one of 9 points — top-left, top, top-right, left, centre, right, bottom-left, bottom, bottom-right.
  Default top-right for panels, centre for popups.
- **Gap** from the edge of the stage: one website setting, base setting `site-overlay-gap` (default 12px) in
  *General Website Styles → Base settings*.
- **Size**: width, max-width, height, max-height of the overlay's Own style (already allowed); content scrolls inside
  (`overflow: auto` by default, max-height = the stage height minus the gaps).
- **One overlay per anchor.** Several panels in one corner = one group with the panels inside it (a column). The check
  warns about two overlays on one anchor (`overlay_anchor`); popups at the anchor *button* (§3.2a) are not counted.
- **Order**: panels in tree order; popups above panels.

Technique: the stage is a CSS grid with one cell; base and overlays all take `grid-area: 1 / 1`, the base stretched,
each overlay placed by `justify-self` / `align-self` of its anchor. Overlays take only their own size, so the empty
area is the base itself — the map can be dragged everywhere outside the panels, with no `pointer-events` tricks and no
absolute positioning.

### 3.2a Popup next to its button (added 2026-11-30)

- Anchor value **`button`**, for popups only (inside or outside a stage). **Default anchor of every popup**; the
  9 points of §3.2 and *centre of the window* remain choices.
- The popup is placed under the button that was clicked (a popup opened by two buttons follows the one clicked:
  `onAction` passes the link to `toggleElement`). Left edges aligned; moved left when it would leave the window; shown
  above the button when there is not enough room below; max-height = the free height, content scrolls.
- The popup **stays in its place in the page** (not moved to `<body>`): moving a module (map iframe, timeline) would
  load it again and break its links. It gets `position: fixed` with the computed coordinates.
- Placed again on window `resize` and `scroll` while it is open (one listener, one `requestAnimationFrame`); closing
  removes the listeners. When the button scrolls out of the window, a *close on click outside* popup closes; a kept-open
  popup stays at the window edge.
- **Reuse**: the placement of `shared/src/widgets/popover/popover.js` (`place`, today only below and inside the window)
  moves to a module without CSS, `shared/src/widgets/popover/placement.js` (`placeNear(element, anchor, {align})`, plus
  *above when no room*); `popover.js` and the website runtime both use it. Rule of 27k §7: the website must not import a
  widget that imports CSS, so the runtime does not import `popover.js` itself.
- Caution: `position: fixed` is relative to the nearest ancestor with a `transform` / `filter`. The reveal effects
  (`h-site-toggle-in`, `data-h-reveal`) must leave no transform after the animation (`animation-fill-mode` none);
  test with a popup inside a group with a reveal effect.
- Narrow screens: ignored, the popup is a bottom sheet as every popup (§3.5).

### 3.3 Title bar, close and collapse

- **Title** = an optional caption of the overlay group (translatable, the same caption form as tabs and accordion
  panels). No title → no bar.
- **Popups always get a × button** (top right, in the title bar or alone), also popups that close on a click outside:
  a click outside is not obvious on touch screens and for screen readers. `aria-label` *Close*, localized.
- **Panels** with a title get a collapse chevron in the bar (option *Can collapse*, default on) and the option
  *Start collapsed*. Collapsed = only the title bar is visible. Without a title a panel cannot collapse.
- Opening a popup that closes on a click outside closes the other popups of that kind (one at a time). Kept-open popups
  stay open together.
- The reveal effect of the overlay (if set) is played when it is shown; window `resize` is fired after showing and
  after expanding a panel, as `toggleElement` does now.

### 3.4 Format

Attributes on the groups, in the style of `data-h-reveal` / `data-h-hidden`; JS (`cmsDocument.js`, `cmsEdit.js`) and
PHP (`CmsValidator`, `StoredText`) allow the same values.

| Attribute | On | Values |
|---|---|---|
| `data-h-layers` | stage | `section` (height from the Own style, default 70vh) / `window` (fills the window below the header) |
| `data-h-overlay` | overlay | `panel` / `popup` / `popup-auto` (closes on a click outside) |
| `data-h-anchor` | overlay | `top-left` `top` `top-right` `left` `center` `right` `bottom-left` `bottom` `bottom-right`; popups also `button` (default for popups) |
| `data-h-collapse` | panel | `open` / `closed` (start state); missing = cannot collapse |

- A popup is hidden at the start without `data-h-hidden` (the kind says it); `toggleElement` treats `popup` /
  `popup-auto` as initially hidden.
- A popup must have a name (to be the target of Show / hide); the check `overlay_name` warns about a popup that no
  action opens.
- Checks (JS + PHP, fixture `shared/test/fixtures/cms-v4/overlays.json`): `layers_base` (a stage without a base),
  `overlay_parent` (a panel not directly in a stage; a popup may be anywhere), `overlay_anchor` (two overlays on one
  anchor; `button` on a panel), `overlay_name`.

### 3.5 Narrow screens (≤ 640px)

- The stage becomes a normal column: the base first (height 60vh, also for `window`), then the panels below it in
  tree order, full width, without the collapse (always open). This is the simplest rule and keeps every panel usable.
- Popups: full width at the bottom of the window (a bottom sheet), max-height 70vh, content scrolls.

### 3.6 Designer

- **Group inline form**, a section *Layers*: for a group — *Layout: normal / Layers (stage)* with *Fill the window
  below the header*; for a child of a stage or any named group — *Overlay: none / Panel / Popup / Popup, close on click
  outside*, *Anchor* (§6.1), *Start collapsed*. Each with
  its help.
- **Tree**: an icon for stage, panel and popup nodes. Selecting a popup node shows it in the preview; selecting
  something else hides it again.
- **Preview toolbar**: toggle *Show all overlays* (popups shown at their anchors, to check the layout).
- **Catalog** (Add element): *Map with panels* = a stage (`window`) with a Map element as the base and one panel
  (top-right, with a title and a text). The Show / hide action form lists popups first.
- Show / hide action: the default label of a target popup is its title.

## 4. Rejected approaches

- **Popover API** (`popover="auto|manual"`): gives click outside and Esc for free, but an element in the top layer is
  placed in the window, not on its stage, so the anchors of §3.2 would need JS positioning. A small own handler
  (pointerdown outside the popup and its opener, Esc; as in `popover.js`) is simpler. (CSS anchor positioning for
  §3.2a: not in every browser we support; the JS placement already exists.)
- **Position next to any element of the page** (not the button that opened the popup): a hidden or removed target,
  more choices in the designer; not needed (Artem, §3). Next to the button: §3.2a.
- **Moving the popup to `<body>`** as the shared `popover.js` does: modules inside it would be loaded again (§3.2a).
- **A page-level background setting** (`layout.background = node`): covers only the whole page; the stage group covers
  the page and a section with one rule.
- **Free CSS** (`position`, `z-index`, `margin` in the whitelist): users could break the layers; the anchors cover the
  cases.
- **Drag / resize, remembering collapsed panels**: not needed (Artem, §3).

## 5. Phases

| Phase | Items | Scope |
|---|---|---|
| A | §3.4 format, checks, §3.2 stage + panels (server render + CSS), §3.3 title bar and collapse, §3.5 narrow | both repos |
| B | popups: §3.3 × button, close on click outside / Esc, one at a time, §3.2a next to the button (`placement.js`), centre of the window, bottom sheet | website runtime + CSS, shared popover |
| C | §3.6 designer: Layers section, anchor input, tree icons, *Show all overlays*, catalog entry | website designer |
| D | localization (eng / fre), user manual (CMS designer chapter), test page in osmak_mapping | both |

## 6. Files (expected)

- `shared/src/site/cmsDocument.js` — `CMS_LAYERS`, `CMS_OVERLAYS`, `CMS_ANCHORS`, `CMS_COLLAPSE`, checks; base setting
  `site-overlay-gap` in `BASE_SETTINGS`.
- `shared/src/site/cmsEdit.js` — `layers / setLayers`, `overlay / setOverlay`, `anchor / setAnchor`,
  `collapse / setCollapse` (one undo step each).
- `apps/website/src/siteRuntime.js` — `toggleElement(target, doc, link)` for popups, close on click outside / Esc,
  placement next to the button, collapse of panels, `resize`.
- `shared/src/widgets/popover/placement.js` (new, no CSS) — `placeNear`; `popover.js` uses it.
- `apps/website/src/style.css` — stage grid, anchors, title bar, popups, narrow rules.
- `apps/website/src/designer/` — `CmsDesigner.js` (tree icons, preview toggle), the group inline form,
  `designerCatalog.js`, `actionForms` (popups first).
- `heurist/srv/Website/CmsValidator.php`, `PageRenderer.php` (title bar, × button, collapse button, classes),
  `StyleCompiler.php` (base setting), `srv/Utilities/StoredText.php` (allowed attributes).
- Tests: `shared/test` (cmsDocument, cmsEdit), `apps/website/test` (siteRuntime, cmsDesigner), fixture
  `overlays.json`; heurist `tests/CmsFormatTest.php`, `StoredTextTest.php`.

### 6.1 Anchor input

Rule *no new input controls*: the anchor is first offered as a select (9 values) in the inline form. A 3×3 button grid
would be clearer — only with Artem's agreement (open point §8.1).

## 7. Verification

- Page with a stage `window`: Map base, a result list panel top-left, a legend panel bottom-right, a Show / hide button
  in the header opening a popup (centre of the window), a button on the stage opening a `popup-auto` (top-right), and
  an action menu item opening a `popup-auto` next to it (anchor `button`).
- Popup next to its button: below it, above it near the bottom of the window, moved left at the right edge; follows the
  button on scroll; inside a group with a reveal effect still placed right (§3.2a caution); the Reports / Export
  popovers of Explorer unchanged after the move of `place`.
- The map can be dragged and zoomed everywhere outside the panels; the map's own controls (zoom, layers) are not
  covered by a panel at the same corner (choose the anchor; note in the manual).
- Collapse / expand redraws the map; popups close by ×, by the button, and (`popup-auto`) by a click outside and Esc.
- Narrow window: base then panels below; popups as bottom sheets.
- Module links (27l1) between the result list in a panel and the base map still work.
- Navigation mode swap: back to a cached page keeps the panel state.

## 8. Open points (answered 2026-11-30)

1. Anchor input: **a select** (Artem: "select is fine").
2. A popup on a stage that is taller than the stage: **limited to the stage** (max-height of the stage minus the gaps,
   content scrolls; the proposal, not answered separately).
3. A side panel of the full height: **not added**; a panel at *left* with an own height is enough (the proposal).

## 9. Implementation (2026-11-30, phases A-D, both repos, not committed, no browser check)

**Format and edit model**
- `shared/src/site/cmsLayers.js` (new, no CSS): `CMS_LAYERS`, `CMS_OVERLAYS`, `CMS_ANCHORS`, `CMS_BUTTON_ANCHOR`,
  `CMS_COLLAPSE`, `isCmsPopup`, `cmsAnchorsOf` (the default anchor of a kind first: panel `top-right`, popup `button`),
  `cmsOverlayAnchor`.
- `cmsEdit.js`: `layers / setLayers` (a normal group again: its panels lose the overlay, popups stay), `inStage`,
  `overlay / setOverlay` (a panel only directly in a stage; the default anchor and no collapse are not stored; a popup
  drops `data-h-hidden`), stage and overlay only on groups (not on texts, modules, panels of tabs / accordions); tree
  items get `layers` and `overlay`; `names()` gets `popup`. New element **`mapPanels`** (*Map with panels*, catalog
  group Layout): a stage `window`, a Map module (the website defaults of the map, as for a new Map) and a panel with
  the caption *Panel*, a text, `data-h-collapse="open"`, own width 20em.
- Server: `StoredText` allows `data-h-layers` / `-overlay` / `-anchor` / `-collapse` as enums (unknown values are
  dropped, as `data-h-reveal`). Base setting `site-overlay-gap` (JS `BASE_SETTINGS`, PHP `StyleCompiler::BASE`, label
  *Gap of overlays*, not in the base settings of the applications).

**Site runtime and CSS**
- `style.css`: the stage a one-cell grid (its caption in a row above); base stretched, overlays at their anchor
  (`justify-self` / `align-self`); a popup outside a stage `position: fixed` at a point of the window (the centre by
  default); `.h-site-overlay-placed` = placed at its button; popups hidden until `h-site-shown`; the look (border,
  background, shadow, padding, max sizes, stage height 70vh / window minus `--h-site-header-size`) in `:where()` so an
  own style wins; the layout rules with strong selectors (an own style or the group kind can not change the grid).
  Narrow screens: the stage a column, base 60vh, panels full width and open, popups a bottom sheet (`!important`
  before the anchors and the inline placement).
- `siteRuntime.js`: `toggleElement(id, doc, link)` treats popups as initially hidden; `popupShown` closes the other
  `popup-auto`, places a popup at `button` with `placeNear` and follows its link on resize / scroll (one rAF), a
  `popup-auto` whose link left the window closes, a kept popup stays at the edge; `closePopup` (focus back to the link
  for Esc and ×); `enhanceOverlays` (from `enhanceControls`): × button appended to each popup, collapse button in the
  caption of a panel with `data-h-collapse` (the caption toggles it, `resize` after expanding), one `pointerdown`
  (click outside) and one `keydown` (Esc) listener per document, `--h-site-header-size` measured for a stage of the
  window (0 for a vertical header). Nothing but the header size in the designer preview.
- `shared/src/widgets/popover/placement.js` (new, no CSS): `placeNear(element, anchor, {align, flip, minHeight, win})`
  (above the anchor when there is no room below); `popover.js` uses it with `flip: false` (Explorer / Reports popovers
  unchanged).

**Designer**
- Group panel: section **Layers** (after Caption, not for panels of tabs / accordions): *Layout* (content only),
  *Overlay* (Panel only directly in a stage), *Place* (9 points, popups also *Next to its button*; outside a stage the
  labels say *(window)*), *Collapse* for panels; notes with the help tips; warnings always shown: a stage without a
  base, more than one base, a panel that collapses without a caption, a popup without a name, two overlays at one
  place of a stage. Built again after each change.
- Tree icons: stage `fa-object-group`, panel `fa-window-maximize`, popup `fa-window-restore`. A popup (or an element in
  it) selected in the tree is shown in the preview (`CmsPreview.showOverlay`); view bar checkbox **Show all overlays**
  (`setShowOverlays`, class `h-site-design-overlays` on the html element, kept after a reload). Show / hide action:
  popups first, labelled *Popup*.
- Localization (eng / fre) of all new labels, notes and the runtime buttons (Close, Collapse, Expand); user manual
  chapter *Layers: a map with content over it* (eng / fre).

**Differences from the plan**
- **No validator checks** (`layers_base`, `overlay_parent`, `overlay_anchor`, `overlay_name`, fixture `overlays.json`):
  the values are enforced by the StoredText enums and the edit model; a panel outside a stage is a normal group by the
  CSS (its rules need the stage parent); the structure problems are warnings of the Layers section, where they can be
  fixed. The website Check does not list them.
- Close and collapse buttons are added by the **site runtime**, not written by PageRenderer (no PageRenderer change).
- *Can collapse* + *Start collapsed*: **one select** *Collapse* (can not / open at start / collapsed at start).
- A popup outside a stage may have **all nine places of the window**, not only the centre.
- The caption of a stage is shown above the base (a grid row).
- The own style `display` of a stage is not used (always the grid).
- Not done: the default label of a Show / hide action whose target is a popup (its title).

**Tests**: JS 2,021 + new (`shared/test/cmsLayers.test.js` 6, `apps/website/test/multilevelLayout.test.js` 5, a
designer test in `cmsDesigner.test.js`), all pass; heurist `StoredTextTest` 126, `CmsFormatTest` 21; new
`tests/MultilevelLayoutTest.php` (8 checks; `--write [--site] [--page]` writes the test page *Layers test*: a map of
the window, a collapsible panel top left, an action menu panel bottom right opening a popup next to its button and a
popup in the centre; page 210301 in website 210003). The rendered page has the attributes and the two Show / hide
links (checked with curl). **Next: browser check** (map dragged outside the panels, collapse redraws the map, popups
at the button / centre, narrow screens, the designer preview).

## 10. A popup that opens by itself (2027-01-01, for the demo website, plan 41 §17)

- New attribute of a popup `data-h-open`: `first` (at the first visit of the page) or `always`; none = only by its button. Designer: *Open at
  start* in the Layers section of a popup. StoredText keeps these two values only.
- "First visit" is kept in localStorage per database, page (header and footer: website) and popup; without localStorage such a popup does
  not open by itself. Never in the designer. Only one popup opens: the first of the page.
- Navigation modes: swap = when the page is shown; scroll = once, when the page becomes the current one.
- Outside a stage a popup does not use *width* of its Own style (it fits its content); *max-width* works.
