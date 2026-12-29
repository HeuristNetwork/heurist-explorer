# Leftovers of plans 03a, 09, 11, 14a, 21a, 21b, 24, 27a-27q5, 29, 30, 32-34, 41-43

2026-12-29: plans 03a, 21a, 21b, 27n2, 27q4, 27q5, 42 and 43 are DONE (files renamed; committed, explorer `b731490`, heurist
`2491dc543`; checked by Artem in the browser). Their open items, and those of the open plans 09, 11 and 41, are in §9.
Ideas without a date moved to `ideas.md`. The order of the next plans is only in `roadmap.md`.

2026-11-29: plans 27n1, 27q1, 27q2, 27q3 and 27l1 are DONE (files renamed; committed, explorer `3faca23`, heurist
`8b675b53b`). Two items moved here (rows 27q1 §15.8 and 27q2 §16.4 below); story map animation and place patterns
(27q1 phase F) get their own plan.

Review 2026-11-18 (first issued 2026-11-12 as *leftovers 27-33*). The code of all these plans is committed (explorer
`e1d54de`, heurist `97008004b`). Plans 14a, 24, 27a-27n, 28a, 29, 30, 32, 33 and 34 are DONE (files renamed 2026-11-18);
plan 27 (general directions) and 28 (API rules) stay open. Many plans still say *not committed* or *no browser check*
in their old *Status* lines; the DONE line at the top of each plan replaces them.

**Browser checks.** 27a-27h, 30, 32, 33: done by Artem (2026-11-12). 27n: reviewed by Artem in the browser (nine
rounds). 27i-27m and 34: reviewed by Artem in rounds; a separate browser check is not recorded in the plans.

**No blockers** for the next steps.

## Closed

| Date | Item | Result |
|---|---|---|
| 11-12 | Browser checks of 27a-27h, 30, 32, 33 | Done (Artem). |
| 11-12 | 27h real message (PHP mail() / SMTP relay) | Done; Artem checks it on the server. |
| 11-12 | 27a field 2-1202 *Page translations* | Created in reference database 2 (heuristref.net), in CMS home and CMS page. |
| 11-12 | 27f header orientation shown after Save | Accepted: the General Website Styles popup saves anyway. |
| 11-12 | 32 §9.4 duplicate of a page with content in parts | Fixed (`RecordDuplicateService::cleanSplitField`). |
| 11-12 | 30 `css` Smarty mode | Done: plain text, like `txt`. Plan 30 DONE. |
| 11-12 | Add page → Record page gave a blank page | Fixed: opens *Define new record page*. |
| 11-14 | 27c §27 / 27e §12 page templates and starter pages | Done in 27i (templates Cover … Publications, starter pages of a new website, header set). |
| 11-14 | 27h *Contact* page preset | Done: template Contact (27i). |
| 11-14 | Next step 2: module configuration in the CMS editor | Done (inline module forms, Explorer configuration; 27l *Records and selection*). |
| 11-15 | 27f §13.6, 27g action *Saved filter* | Done (27j). |
| 11-15 | 27f §9.5 search box in the header | Done: action menu item *search* (27k). |
| 11-16 | Next step 3: HFilter / Start filter; 27 §9 phase 5 (sync groups, `filter` widget) | Done (27l: Records and selection, Filter widget, Stop). |
| 11-16 | 27 §9 phase 6 built publication; 27g phase 4 sitemap | Done (27m: generated site, sitemap, SEO). |
| 11-17 | 27c §27 inline style editor below the part tree | Done (27n element panel: Configuration / Own style, docked or popup). |
| 11-18 | 27a dialogs of a module take the font size of the site; test pages in `osmak_mapping` | Closed (Artem). |
| 11-18 | 27b §11.8 RecordView renderer in the Details pane | Closed (Artem). |
| 11-18 | 27c §27 inline TinyMCE in the preview | Closed (Artem). |
| 11-18 | 27n phase E (gap, orientation, grey for media; badges width) and the advanced module fields in Explorer | Closed (Artem). |
| 11-18 | User manual for websites (27f §10) | Started: *Website Editor Manual* (`user-manual/websiteEditorManualEng.htm` / `Fre`), opened by Help of the designer. To be completed. |
| 11-30 | 27c §27 Blog template | Done (27i1). |
| 11-30 | Next step 1: multilevel layout | Done (27o). |
| 12-01 | 27q1 §15.8 time filter of the background map; 27q2 §16.4 Heat map chart | Done (plan 41 §4.2, §4.3). |
| 12-29 | 21a §5 folder tree of Query Sources per user and group | Closed (Artem): workspaces show Query Sources as a tree (21b). |
| 12-29 | Browser checks of 03a, 21a, 21b, 27n2, 27q4, 27q5, 42, 43 | Done (Artem). |

## 1. Common to all plans

- **Localization.** Check the new texts of 27e-27n in `localization_eng.txt` / `_fre.txt`.
- **User manual.** The Website Editor Manual has the first sections only (site, page, panel).
- **OpenAPI.** `/website`: not written in 27a; 27d added the entity paths. `/external/email` and the file endpoints:
  written (heurist `6d046e956`).
- **Deploy.** The bundles are deployed locally (`heurist/hclient/bundles`, 2026-12-28); the server gets them with the demo
  website (plan 41, phase G).

## 2. CMS (27a-27n)

| Plan | Open item | Kind |
|---|---|---|
| 27c §27 | Module selector in *Add page*. | later |
| 27d | `RecordEditAllTypesTest`: 2 failures for CMS pages. The random test value for *Page translations* has no language code. | test bug |
| 27f §10 | Login / logout and admin actions in the action menu. | later |
| 27g Phase 4 | HTTP caching, RecordView element, field popup source *Record of the page URL*. | later |
| 27h | A built ZIP website hosted elsewhere can not send email (by design). | limit |
| 27i §11.3 | Where to keep the sample images: in the bundle now (about 0.6 MB); option 2 (banners on the reference server, copied as registered files) recommended. | to decide |
| 27l §2.7 | Phase D: bindings between modules (selection → search), Explorer selection on the page (§2.5), records from the selection of another module ("mixed", §12.1.4), a module that gives its own source to the page. | later; bindings, Show data and records from a selection: plan `27l1 DONE Page-Module-Links-Plan.md` (proposal 2026-11-28) |
| 27m §6 | Slugs with redirects, language in the path, browse pages with pagination, filter landing pages, crawler check, Open Graph, structured data, rebuild after save. | later |
| 27m §9 | The records of a record page are not rebuilt when a record changes (Generate again). Documentation of the `"site"` mapping for server admins. | later / docs |
| 27q3 §12.1 | ~~Story map element: a *Select* action (any record of the story topic record type)~~ — done 2026-11-27 as the topic list of the element (27q3 §13 items 4B, 8). Open: *Selection by Action* as a topic range. | later |
| 27q3 §13 | ~~Separate Map / Timeline elements written by Publish (4A)~~ — done 2026-11-27 (27q3 §15). Open: the Report editor opened from the CMS (10). | later |
| 27 §9 | Phase 7: API for an AI agent. Phase 8: legacy conversion of old websites (the last step). | later phases |

## 3. Reports (30)

- **2-62 file name.** The legacy save, batch update and import do not check read-only fields; the srv guard stops the
  damage.
- **Legacy templates.** Two legacy templates on this server have names with `&` / `'` and can not be reached through
  the new API. Their records need new file names.
- **Website install.** Install of 99-51 / 99-52 / 2-1106 has not been run on a database without them (`old_saratov`).
- **Test edit form.** The *Test edit form* tool stays in Options for a while (14a §19).

## 4. Module configuration (29)

- No open points (§15). The advanced fields of the five module forms were extended on 2026-11-18 (27n §21, §23).

## 5. Field PATCH (32) and Actions tool (33)

- **33 actions.** Only Field values, Ownership, Rebuild titles / calculated fields and Delete work. The other actions in
  the list are disabled: convert to record type, Add link / relation, Tags, Rate, Unbookmark, Verify values, ...
- **33 §6.2, lost jobs.** A job killed by PHP ("lost") has no report, because the partial result is written only at
  the end.
- **Speed (32 §9.3).** A commit is slow on this XAMPP. This is server settings, not code.

## 6. File endpoints (34)

- Browser check list of §7: designer (Add Media, Gallery, TinyMCE Media), an old page opened and saved, a published
  page as a guest, Record View, Map image layers, reports with players.
- Custom CSS of websites (`customCss`) is not rewritten (the author's own CSS). Exports and viewer pages stay legacy.

## 7. Edit form (14a)

- §19.3, consumers left: `apps/reports/src/ui/formDialog.js` (*Save as* in `ReportEditorPanel`), plain sections of the
  Explorer configuration dialog, crosstab settings (with the crosstabs port).
- The test tool *Test edit form* stays in the Options menu for a while.
- 2026-12-22: the buttons of special fields with an icon (Select, Edit, Style, Thematic maps…) show only the icon when
  the field box is under 360px (container query in `HEditField.css`, class `has-icon`, `aria-label` = title).

## 8. Relationship manager (24)

- A target with more relationships than `RELMARKER_LOAD_LIMIT` (500 per direction) is listed (server query), but its
  toolset is missing.
- *Find or Add* of a membership: no Add buttons, so new users can not be added there.
- Many new relationships are saved one by one with a progress dialog (≈ 0.1-0.3 s each); a batch insert endpoint for
  relationship records only if needed.

## 9. Plans closed 2026-12-29, and the open plans 09, 11, 41

| Plan | Open item | Kind |
|---|---|---|
| 21b | The term 2-10648 *Workspace* is in `osmak_mapping` and `demo_4`, not in `Demo_Presentation`. Other databases need it before they can use workspaces. | definitions |
| 17 | The term 2-10647 *Hide layer in legend - always* is only in `demo_4` (checked: `osmak_mapping`, `Demo_Presentation`). | definitions |
| 27q4 §24 | Field 2-1090 on Query Source (3-1021) is in `osmak_mapping` and `demo_4`; other databases need it for *Network on map*. | definitions |
| 21b | The French Explorer manual has no section *Workspace*. | docs |
| 27n2 | Editing on a published page opens the legacy record editor in a new tab, until the new editor is used there. | later |
| 42 | More than 200 changed records, or a filter in the old text format: only the new total is compared, not single records. | limit |
| 41 §12.6 | Title masks of the CMS types and of Presentation set to be corrected in Heurist_Core_Definitions. | definitions |
| 41 §13.3 | Review by Artem of the 55 route waypoints of the migrations dataset. | data |
| 41 | Content of the demo website and its transfer to the server (§15). | stage A |
| 09 §13 | Level and rules shared between Data and Graph (meaning to be agreed); several level panes at once; highlight instead of filter; localized text "Partial load" of the Timeline band; one missing test. | later |
| 11 | Phase 3: texts of *Tools* and *Publication*, recordings (Artem), French translations. | content |
