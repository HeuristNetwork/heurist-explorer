# 27i1 Blog / news page template

**DONE 2026-12-01** (Artem): all phases and reviews committed (explorer `1d7b285`, `98af762`, `965948f`; heurist `cd48276b5`, `c4cb9abd0`). Status lines below that say *not committed* are older.

**Status: agreed with Artem 2026-11-30 (§2); implemented 2026-11-30 (§3-§7), not committed, website and explorer deployed,
server test `tests/BlogTemplatesTest.php` passes (28 checks with `--write` in osmak_mapping), no browser check.
Review 1 (2026-12-01, §8-§9): layouts as Artem's sample pages, cards `limit`, page size 10; Filter Form searches on
open and Reset; implemented, deployed, not committed. Review 3 (2026-12-01, §11): empty result, no selection, feed
limit 20; done, deployed, not committed.**
Roadmap stage A row *Blog / news template*. Builds on `27i DONE Website-Page-Templates-Plan.md` (Add page templates,
the Blog entry was `pending`), `27g` record pages, `27l` Filter element, `27q3` Presentation sets (reports).

## 1. Context

*Add page → Blog* made a blank page. Artem's spec (2026-11-30), three versions over RT_BLOG_ENTRY (2-7):

1. **Dynamic** — Filter element (one parameterized Query Source) + Data module (HRecordList, extended view, no
   controls, view template *Blog post format*). Artem's sample in osmak_mapping: page #210263, Query Source #210276,
   report #210277.
2. **Cards** — *Featured* carousel (image, title, summary 2-3) and *News feed* column (image 2-39 about 400x200,
   title); a click opens a record page with the News feed on the left and the post (*Blog post format*) on the right.
3. **Simple list** — all posts one under another by *Blog post format* (most websites have few posts).

The legacy blog (`hclient/widgets/cms/templates/snippets/blog.js`) imported `Blog entry.gpl` for every new website as a
new numbered file without a record (`ReportTemplateMgr.php:630` `getUniqueFileName`): many duplicates. The legacy
template uses `{HEURIST_BASE_URL}` / `{HEURIST_DBNAME}` (an "unknown tag" error in the srv engine), a wrong legacy
`?template=` link and a 100px image.

## 2. Decisions (Artem, 2026-11-30)

- Blog entry type missing → **imported by the website setup** (`POST /website/setup`), from the Blog form.
- Query Source and templates are made **once per database, found by a fixed name**.
- The templates are kept as **`.tpl` in `admin/setup/dbcreate/smarty-templates`** (Artem asked whether `.gpl`): written
  like `Team member.tpl` with `$heurist->dty_id('2-39')`, so one file works in any database without conversion; new
  databases get them at creation (`DbUtils.php` copies the folder).
- The link of a post → **the record page of the site**.
- Image of *Blog post format*: **width 300, float left**.

## 3. Templates (server)

New samples in `heurist/admin/setup/dbcreate/smarty-templates` (Card kind = Single record, so guests may run them):

| File | Content |
|---|---|
| `Blog post format.tpl` | title (h2), date added, author 2-15, categories 2-942, image 2-39 width 300 float left, text 2-4 |
| `Blog news feed.tpl` | image 2-39 400x200 (`object-fit: cover`), title, date |
| `Blog featured.tpl` | image (full width, 320px high), title, date, summary 2-3 or the start of 2-4 (250 characters) |

A field the database does not have is left out. No `HEURIST_*` constants; the legacy "URL (new tab)" link is removed
(§6). The new name *Blog post format* (not "… - DO NOT DELETE") keeps an old legacy file with broken content from being
registered; old copies stay in *Template files without a record* (Reports) to be deleted.

**No copies:** `ReportTemplateStore::sample($file)` reads the sample of a file name; `ReportEntityHandler::afterSave`
writes it instead of an empty file when a new report gets a sample name (a file already in the database is kept). So
the client only creates the report (`POST /presentation/0`); no new endpoint.

## 4. Blog entry type

`WebsiteSetup::BLOG_TYPES = ['2-7']`: imported by `POST /website/setup` with the other types, but not needed for
"installed" (a database without blogs is not asked to set up). `GET /website/setup` answers `blog: true|false`. The Blog
form shows a note when the type is missing; database managers get *Install the Blog entry record type* (the setup, then
the definitions read again through the bridge `definitionsChanged` / `getDbDefs`). Add page refuses Blog until it is
installed.

## 5. Page versions

Blog form: **Show posts as** = *Simple list* (default) | *Cards: featured posts and a news feed* | *Dynamic: filter and
list*. `CmsDesigner._blogValues` makes what the version needs before the page is built (`buildTemplatePage` case `blog`,
`addBlog` in `shared/src/site/cmsPageTemplates.js`). The query of the posts: `[{t: <2-7>}, {sortby: '-a'}]` (newest
first; at most 50 cards, the limit of the cards element).

1. **Simple list:** one cards element, *Blog post format*, list, no action.
2. **Cards:** two columns 2fr / 1fr: *Blog featured* carousel and *Blog news feed* list, both with the action *Open
   record page* → the blog record page. The record page of the website with the report *Blog post format* is used when
   there is one, else made (hidden in the menu, `_createRecordPage` with `feed`): Back, then two columns 1fr / 3fr: the
   news feed (opening this page; written again with its id after the creation) and the record of the URL.
3. **Dynamic:** two columns 1fr / 3fr: Filter element with the Query Source "Blog posts" (one item: its Filter Form at
   once, 21a review) and the Data module = its website defaults, all native controls off, record list, extended view by
   *Blog post format*, 100 per page (as page #210263).

Query Source "Blog posts" (public, found by its name and its record type): `[{t:7}, {"lt:15":[{t:10},{title:"=$X1$"}]},
{"f:942":"$X2$"}, {title:"$X3$"}, {sortby:"-a"}]` in local ids, Filter Form Author (radio, exact), Category (radio),
Title of post; the author / category parts are left out when the database has no such field.

## 6. Link of a post

The template has no link of its own (it can not know the website). The link to the record page comes from the element:
cards with the action *Open record page* write a stretched link (27g §6). So Featured and News feed open the blog
record page; the Simple list and the Dynamic list show the whole post and need no link (the Data module has no record
page action; not added now).

## 7. Implementation notes (2026-11-30)

- Server: `srv/Reports/ReportTemplateStore.php` (`sample`, optional samples folder in the constructor),
  `srv/Reports/ReportEntityHandler.php` (`afterSave`), `srv/Website/WebsiteSetup.php` (`BLOG_TYPES`),
  `srv/Website/WebsiteEditService.php` (`blog` in the status), three samples + `_README.md`, test
  `tests/BlogTemplatesTest.php` (`--write`: each sample registered, its file = the sample, run on a Blog entry also as
  a guest, then deleted; `BLOG_TEST_SHOW=1` prints the HTML).
- Client: `shared/src/site/cmsPageTemplates.js` (`blog` template, `CMS_BLOG_TEMPLATES`, `cmsBlogQuery`, `addBlogFeed`,
  `sideColumns`), `shared/src/site/cmsEdit.js` (record page `feed`), `apps/website/src/designer/templateForms.js`
  (layout, type note), `designerCatalog.js` (Blog not pending), `CmsDesigner.js` (`_ensureCardReport` — Team uses it
  too —, `_blogServices`, `_blogValues`, `_blogRecordPage`, `_blogQuerySource`, `_blogDataSettings`), localization eng /
  fre, tests in `shared/test/cmsPageTemplates.test.js`, `apps/website/test/cmsDesigner.test.js`, `templateForms.test.js`.
- Not changed: Team keeps its own body (`teamReportBody`): its file is `Team_member.tpl`, the sample is `Team member.tpl`.
- The featured carousel shows all posts (up to 50): a query has no limit of its own.
- Browser check to do: each layout in osmak_mapping; a second Blog page makes no new report, file or Query Source;
  the published page as a guest; a database without 2-7 (install button).

## 8. Review 1 (Artem, 2026-12-01)

Artem made the three pages by hand in osmak_mapping as the pattern: #210297 (Cards), #210300 (Dynamic), #210296 (the
blog record page). The Simple list stays as it is. Changes:

- **Cards:** two columns 1fr / 2fr (was 2fr / 1fr): the *News feed* on the left, the *Featured* carousel on the right
  with **at most 5 posts** (`CMS_BLOG_FEATURED`). The feed is 300px wide (`CMS_BLOG_FEED_WIDTH`, max-width 100%; also
  on the record page). `sideColumns` aligns the columns at the top (`align-items: start`, as all three samples).
- **Record cards `limit`** (new setting, needed for the 5 featured): at most N cards of a query or query source;
  `PageContent::cards` uses `min(limit, CARD_LIMIT)`, none or 0 = CARD_LIMIT. Form of Record cards: *Max count*
  (integer, optional, Source section, for Query / Query source only); `cardsLimit` stores it only below 50.
- **Dynamic:** the Data module element has `height: 100%`; its page size is **10** (`CMS_BLOG_PAGE_SIZE`).
- **Page size 10** added to the choices of the Data module and HRecordList: `[10, 50, 100, 500, 1000, 5000]`
  (`HRecordList.js` / `.html`, `dataConfigurationSchema.js`, `dataConfigurationForm.json`, DataTables `lengthMenu`).
- **Blog record page:** no Back link above; columns 1fr / 3fr: the news feed on the left; on the right a group with
  the post (padding 20px) and below it **Back as a button** (action menu `presentation: row`, `style: buttons`). Other
  record pages are unchanged (Back link above the record).
- Tests: `shared/test/cmsPageTemplates.test.js` (blog), `apps/website/test/cmsDesigner.test.js` (page size),
  `apps/website/test/widgetForms.test.js` (`cardsLimit`), server `tests/WebsiteContentTest.php` (limit 5 / 500; that
  test stops earlier at line 107 in osmak_mapping now, because its test website #207627 is not public, so the limit was
  checked with a separate script: 5 → 5 asked, 500 → 50).
- Existing pages are not changed: a Cards Blog made before review 1 keeps its old layout.

## 9. Review 1, item 2: Filter Form search on open and Reset (Artem, 2026-12-01)

The Filter Form of a parameterized query ignored *Don't search when the form is empty* (`filterForm.settings.skipEmptySearch`,
legacy `search_on_reset` false): it never searched when it opened, and Reset only cleared the values. Now, when the option
is **off**, the form searches when it opens (with its values, also empty ones) and after Reset (with the reset values);
when it is on, nothing changes.

- `HFilterForm` option `autoSearch` (opt-in: only hosts that run the search). Not on open when an input is invalid (no
  error shown then); after Reset the facets recount when the search is done.
- On: `HFilter` (website Filter element, published Explorer filter list) and Explorer `QuerySourcePanel` (not on open
  with `keepResults`: the result is already the search of these values). Off: Filter Builder / designer previews,
  record manager, crosstab parameters, the Saved filter field of the CMS designer.
- Website: `HFilter.showSingle({autoSearch})`; `siteFilter.js` gives false when the page already asks for a search
  (a Saved filter of the URL, or a request of the page), so the URL filter is not replaced by an empty search.
- Test `shared/test/hfilter.test.js` (open, Reset, `autoSearch: false`, `skipEmptySearch`).

## 10. Review 2 (Artem, 2026-12-01): Cards and the record page exactly as the sample records

Review 1 left out the one-column group around the news feed of #210297; without it the feed made two columns and the
featured carousel went below. Now both pages are built node for node with the styles of the samples:

- **Cards (#210297):** group `columns2` (grid 1fr 2fr, gap 12px, align-items start, one column narrow) → a one-column
  group (gap 24px) with the news feed (width 300px), then the featured carousel (`limit` 5 as asked in review 1).
- **Blog record page (#210296):** group (grid 1fr 3fr, gap 24px, align-items start) → a one-column group (gap 12px) with
  the news feed (no width), then a group with the post (padding 20px) and Back (row, buttons).
- `oneColumn(gap)` in `cmsPageTemplates.js`; `addBlogFeed` sets no width any more (only the Cards page does).


## 11. Review 3 (Artem, 2026-12-01; done, not committed, website deployed, no browser check)

1. **Dynamic Blog, empty result:** the Data module says *No news or blog posts* (`config.defaults.emptyResultMessage`,
   `CMS_BLOG_EMPTY_MESSAGE`; the record list shows it, no change in the Data module).
2. **Dynamic Blog, Interaction:** *Enable selection* off (`options.interaction.selectionEnabled: false`).
   Both set by `CmsDesigner._blogDataSettings`.
3. **News feed limit 20** (`CMS_BLOG_FEED_LIMIT`, Record cards `limit`): the feed of the Cards Blog and of the blog
   record page (`addBlogFeed`); more posts: the Dynamic Blog.

Pages made before this review keep their settings. Tests: `shared/test/cmsPageTemplates.test.js`,
`apps/website/test/cmsDesigner.test.js`.
