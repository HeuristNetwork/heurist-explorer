# Roadmap

*Status: agreed with Artem 2026-11-18; dates renewed 2026-12-29 (§5): stage A ends with the demo website, plan 35 starts
on 5 January 2027. This file is the single source for the order of the next plans and their
estimated dates. Each plan gets its own planning session and file in this folder; update this table when a plan
starts, moves or is done.*

Done plans and their history: `current-work.md`. Open items of done plans: `leftovers 24, 27-34.md`.
Ideas without a date: `ideas.md`.

## 1. Order and schedule

Estimates are working days, Monday to Friday.

| Stage | Plan | Content | Depends on | Estimate |
|---|---|---|---|---|
| **A. Finish CMS** | 27q1, 27q2, 27q3, 27l1, 27q4 | Story map, Crosstabs, Presentation workflow, page module links, story map patterns and animation | | done 18–29 Nov |
| | 27i1 Blog / news template | website page template: simple list, cards + blog record page, filter + list | 27i | done 30 Nov–1 Dec |
| | 27o Multilevel layout | Map or another module as the background of a page, content over it | 27l | done 30 Nov |
| | Story map *Animation and styles* dialog, routes, morph, places editor (27q5) | in the story map editor and in the record editor of a story element | 27q4 | done 1–28 Dec |
| | 21a Query Source manager | like the managers of the other system record types (files, users); Quick editor, kind filter in the list | 21, 20 | done 30 Nov, 17 Dec |
| | **41 Demo database and website** | database `demo_4` with open data and one website: the content of the pages (Artem, plan 41 §15), then the upload to the server | 27q1-27q4, 27l1 | **29 Dec – 4 Jan** |
| | 44 Story map, Map and Timeline on websites | story navigation, locked controls, map document options and sync, result over a map document, compact timeline | 27q3, 27l1 | done 31 Dec, check by Artem open |
| | 21b Query Source workspaces | a chosen list of Query Sources with its order and presentation, in Explorer and the website Filter element, also as a tree of folders | 21a | done 20–21 Dec |
| | 43 Query Source default fields | default geographic and time fields, simpler field dialogs, relationship types | 21a | done 20–21 Dec |
| | 42 Refresh after editing; 03a record IDs in the Filter Builder; 27n2 page editing in the preview | | | done 1–19 Dec |
| **B. Independent srv** | 35 srv bootstrap and authorisation | own front controller (no `hserv\System::init`), own configuration and settings, session and login check in srv; hserv and srv share only the database and the session cookie (`legacy_dependencies.md` S1–S3) | — | 5–11 Jan |
| | 36 Login / logout in Explorer | login, logout, current user, session expiry, links to register / reset password; module preferences on srv (C1, C8) | 35 | 12–13 Jan |
| **C. Storage** | 28b Database structure | plan 28 §7 decisions (global ids, `MEDIUMTEXT` + `dtl_Lang`, companion tables per pair), `sysRecords` / `fileRecords` pairs, migration scripts, switch per database, saved filters (§11.1) | 35 | 14–25 Jan; **to be revised** when the new structure is agreed (§4) |
| | 33a Other Actions | convert to record type, add / remove tags, rate, unbookmark, add link or relation (listed in the Actions tool, disabled now) | 33, 28b | 26–27 Jan |
| **D. Agent and conversion** | 27r API for an AI agent (plan 27 phase 7) | tools / MCP description of the common record API, the designer services (with revision checks) and the module settings (`describeConfiguration`, plan 29); for outside agents | 28b | 28 Jan – 3 Feb |
| | 27p Conversion of three websites | MapOfTheAbsentees, PFC, DigitalHarlem rebuilt by hand in the designer; every manual step written down as a rule for the converter (input for 27s) | 27o | 4–11 Feb |
| | 27s Legacy website conversion in the designer (plan 27 phase 8) | one converter per legacy widget, report per page; rules from 27p | 27p | 12–18 Feb |
| **Later** | 37 Database administration | create, clone, delete, upgrade databases; registration; statistics | 35, 36 | Mar |
| | 38 Database definitions | record types, fields, terms on `def` / `terms` (replaces the legacy editors); the agent defines a new record type | 28b, 27r | Mar |
| | 39 Import | CSV / XML / JSON import as srv jobs; the agent matches columns and values | 38, 27r | Mar–Apr |
| | 40 Assistant in Explorer | chat panel in Explorer and the designer on the 27r tools | 27r, 36 | later |

## 2. Why this order

- **35 before 36:** login needs the srv session.
- **35 before 28b:** the new tables are safe only when srv is their only reader and writer.
- **27r after 28b:** the agent API describes the common API, so that API must be stable first. Definitions (38) and
  import (39) reuse the agent tools.
- **27p just before 27s** (Artem, 2026-12-29): the manual conversion shows which rules a converter needs (plan 27
  decision 15: conversion last), so the converter follows it directly.

## 3. Decisions (Artem, 2026-11-18)

1. The three websites are converted by hand in the designer (first planned for stage A, moved to stage D 2026-12-29); each manual step is noted as a converter rule for
   27s.
2. Base work in the order 35 srv → 36 login → 28b storage.
3. Plan 28 tables: the switch is **per database**, and only when that database no longer uses the legacy interface.
   hserv never reads the new tables.
4. AI agent: both, **external first**. 27r = tools for outside agents; the built-in assistant (40) comes later on
   the same tools.

## 4. Open questions per stage

- **B (35):** how hserv and srv share a login during the transition (same session cookie, or a token).
- **C (28b):** the scope. The estimate (8 days) was made for system data and files only; definitions and terms in the same
  structure, views with the old table names and the conversion back to the legacy structure are more work. Also plan 28 §7.6: global id sequence or ranges per pair; one `recLinks` / `recDetailsDateIndex` /
  `usrRecPermissions` for all pairs or one per pair; order of the conversions; tags in `usrTags` or `sysRecords`.
- **D (27r):** MCP server or OpenAPI tool list; which actions need a confirmation by the user.

## 5. History

- 2026-11-18 — first version, agreed with Artem (decisions §3).
- 2026-11-30 — Story map, Crosstabs, Presentation workflow and page module links done (18–29 Nov), 27o / 27p / 33a not
  started. New stage A from Artem: Blog / news template, 27o, story map *Animation and styles* dialog, saved filters
  manager, demo database and website, then 27p. 33a moved to stage C (after 28b). Later stages moved by about 1.5
  weeks (agreed).
- 2026-12-01 — 27i1 Blog / news template and 27o Multilevel layout done (committed, files renamed DONE).
- 2026-12-01 — plan 41 Demo database and website proposed: larger than planned (time filter, heat map, 9 datasets), ~7 days.
- 2026-12-29 — stage A closed except plan 41: 21a, 21b, 27n2, 27q4, 27q5, 42, 43 and 03a are DONE. 27p moved from stage A to
  stage D, just before 27s. Plan 35 starts on 5 January instead of 15 December, the later stages move with it
  (agreed). December went into the demo database and the story map reviews.
