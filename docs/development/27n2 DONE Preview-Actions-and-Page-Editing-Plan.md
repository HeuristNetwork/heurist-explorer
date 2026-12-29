# 27n2 Preview actions and record editing on website pages

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

**Status:** agreed with Artem 2026-12-01 (review item 3 of the CMS editor, answers below); implemented 2026-12-01 (§4),
tests pass, website and explorer deployed, not committed, no browser check.

Builds on `27n DONE` (page editor), `27k` (preview navigation §13), `27f` (action menu, Add record §9.4), `27g` (record
pages), `27j` / `27l` (Saved filter links), `27o` (overlays).

## 1. Context (Artem, 2026-12-01)

1. List what is blocked in the website preview; allow navigation between pages, including *Open record page* and
   *Saved filter*; for what stays blocked a message (not a popup) like Saving / Saved of HRecordEditor: "Action is blocked
   in CMS editor".
2. The highlight in the preview more visible: wider border, colour `--h-color-attention-selected`; the same colour in the
   page tree.
3. Elements highlighted on mouse over in the preview.
4. Data module with *Enable edit* on shows no pen in HRecordList.
5. Cosmetics: *Show all overlays* → *Overlays* (the long text as a tip); *Module links* button always collapsed; the
   caption of an overlay group stays on top (not scrolled); Add element: *Map with panels* after *Tabs*.

Answers (2026-12-01): record editing on the **preview and the published site**, and the action **Add record** without
Explorer on the page (as legacy); **Back and the popup buttons work** in the preview.

## 2. What was blocked in the preview (before this plan)

`CmsPreview._ready` cancelled every link click (`a[href]`). Exceptions: links of the menu / breadcrumbs / logo / site
title to a page of this website (27k §13) and the language switch. So nothing happened for: *Open record page* (cards,
record field, gallery), *Saved filter* links (action menu, record field, gallery, cards), the search box of the menu,
links in texts to own pages, external links / URL actions / new tab, report links.

`siteRuntime` with `runtime.design` does not attach: action menu actions (Back, popup toggle, Add record), the media
viewer, popup open / close buttons, the breadcrumb trail, navigation modes swap / scroll, the same-page Saved filter.
Not blocked: modules (Data, Map, Filter element searches, Explorer), sliders / carousels, header toggle / shrink, Back to
top.

## 3. Decisions

- **Navigation in the preview:** every link to a page of this website opens it in the editor, with the record of a
  record page link and the Saved filter of a filter link (preview URL `/{site}/{page}/{record}?design=1&source=..&v.X=..`;
  the server already renders a record with `design=1`, the page runtime reads the filter from the URL). Back of an
  action menu goes to the page / record / filter opened before in the preview (the editor keeps its own list; choosing
  a page in the tree starts it again). A popup button shows / hides its popup. The search box of the menu searches.
- **Blocked:** everything else (external links, new tab to other sites, report links); a short note over the preview
  "Action is blocked in CMS editor", no popup. The click still selects the element.
- **Highlight:** border 3px in `--h-color-attention-selected`, light background of that colour; the highlighted row of
  the page tree in that colour. Mouse over an element of the preview highlights it there too.
- **Record editing on website pages:** the modules of a page get `editRecord`, `addRecord`, `canEditRecords` in their
  bridge: in the preview through the editor (Explorer's record editor); on a published page for a logged-in user (one
  request `GET /sys?q={"t":"group"}` → `meta.currentUser`): the legacy record editor `hclient/framecontent/recordEdit.php` in a new
  tab (until the new editor edits all record types); the module reloads its records when the tab closes.
- **Add record** of an action menu: the Explorer of the page when there is one, else the same editing; a guest gets a
  note "Log in to add a record". The action form offers Add record also without Explorer (27f §9.4 changed).

## 4. Implementation notes (2026-12-01)

- **Preview** (`CmsPreview.js`): `previewPageOf` gives `search` (the Saved filter parameters); `_navigationTarget` takes
  any link with an `href` to a page of this website (`NAVIGATION_LINKS` removed); the click handler handles
  `data-h-action` back / toggle (`togglePopup`: class `h-site-design-open` of a popup; not a popup → the note) /
  addRecord; a `submit` of the menu search box (`searchFormHref`) navigates, any other form is not sent. Options
  `onBack`, `onAddRecord`, `onBlocked`, `editRecord`, `addRecord` (the last two go into `window.hCmsDesigner`).
- **Designer** (`CmsDesigner.js`): `_previewTarget {item, record, search}` and `_previewHistory`; `_navigate` keeps the
  page shown before for Back and loads the preview again on the same page when record / filter change; `_previewBack`
  (nothing before → note "No page before in the preview"); a page chosen in the website tree clears both
  (`_clearPreviewTarget`); `_loadPreview` adds the target only for its page; `previewUrl(…, {record, search})`
  (designerData.js). Note `.h-cms-preview-blocked` (2.5 s, `_showBlocked`), not HMsg.
- **Highlight:** the veil 3px `--h-color-attention-selected` of the designer document, background 15% of it
  (`color-mix`); mouse over in the preview highlights there and in the tree; `.h-cms-tree-host .h-tree-highlighted` in
  that colour (designer.css).
- **Editing** (`apps/website/src/siteEditing.js`, new): `pageEditing(config)` once per page (WeakMap by runtime):
  preview → `designerHost()` editRecord / addRecord (Explorer's editor through the designer bridge); published →
  `GET {api}/{db}/sys?q={"t":"group"}&limit=1&fields=role`, `meta.currentUser.id` > 0 (a guest gets id 0) →
  `recordEdit.php?db=&recID=` / `&rec_rectype=` in a new tab, the promise ends when the tab is closed (polled 1 s).
  `editingBridge` adds `canEditRecords`, `canEditRecordType` (false: no system types), `editRecord`, `addRecord` to the
  module bridge in `siteRuntime` mount (not Explorer); after a save the module's `refresh()`.
- **Add record** (`onAction`, env `config`): Explorer of the page, else `pageEditing`, a guest gets the flash "Log in to
  add a record". The action menu form offers Add record always (`canAddRecord: true`, `_hasExplorer` removed; 27f §9.4).
- **Cosmetics:** *Overlays* (tip "Show all overlays: …"); Module links icon only (name in the tip); the caption of an
  overlay (first child heading) `position: sticky; top: -10px` (style.css, CSS only); Add element: Map with panels
  after Tabs (designerCatalog.js).
- Tests: `apps/website/test/cmsDesigner.test.js` (previewPageOf, navigation target, previewUrl, Back and note, catalog
  order, language switch), `siteEditing.test.js` (new).
