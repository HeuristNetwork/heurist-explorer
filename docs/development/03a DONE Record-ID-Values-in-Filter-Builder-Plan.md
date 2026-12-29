# 03a. Record IDs in the Filter Builder (and the place of a new value)

**DONE 2026-12-29** (Artem): all phases and reviews committed (explorer `b731490`, heurist `2491dc543`) and checked by Artem in the browser. Status lines below that say *not committed*, *not deployed* or *no browser check* are older.

**Status:** agreed and implemented 2026-12-14 (§5, §6). Tests pass; Explorer deployed, not committed, no browser check.

Addition to plan 03 (Filter Builder) and plan 14a (edit form, item f only).

## 1. Request (Artem, 2026-12-14)

The Filter Builder can not define a list of record IDs (`rec_ID IN (123,321,…)`): the *Record ID* row takes one
number only, no several values (OR). A pointer branch already lets the user pick linked records:

```json
{ "lt:1087": [ { "t": "12" }, { "ids": "13705,13706,13707" } ] }
```

- a) Record ID with *is* / *is not*: the value picker (HValuePicker) instead of the number input. Search by ID in
  the filter input of the picker?
- b) Other operators (>, <, between, …): the number input as now.
- c) Browse icon next to the filter input (exists in HValuePicker), several records at once.
- d) The values joined by OR (`h-fbitem-conjlabel`).
- e) More than N records: only the first N and a link *Show all*.
- f) `+` puts the new value input **first** in the list (no scrolling to it). The same in the record edit form.

## 2. What is there now

| Part | Now |
|---|---|
| *Record ID* row (`dty: 'ids'`, kind `number`) | number operators; one `HInputNumeric`; no `+` (`number` is not in `MULTI_INPUTS`). A loaded `{ids:"1,2,3"}` becomes several values (`queryModel.js` line 474), compiled back as one comma list (`COMMA_LIST_KEYS`). |
| *&lt;type&gt; records is / is not* in a branch (kind `exists`, input `linkedrecord`) | one HValueCombo per value line (`RecordTitleSource`), `+` adds a line, fixed OR label, `−` per line. Compiled to `{ids:"…"}` in the branch. No Browse. Each line loads its title with its own request. |
| Browse | `HInputResource` gives HValuePicker an action `browse` (fa-table) → host `browseRecords` → HRecordManager `select_multi`; `HEditField._browsePointer` adds the other picked records as new values, skips ones already there. |
| Filter of the picker | `RecordTitleSource.load` searches titles only. The filter row shows above 30 items (`filterThreshold`), always when there are actions. |
| Edit form `+` | `HEditField._addRow` puts the new row at the end (before *Show all values*). |

## 3. Proposal

### 3.1 One record list input for both rows (a, b, d)

- *Record ID* with *is* / *is not* uses the input `linkedrecord`, the same as the branch row; all other operators keep
  the number input (b). Done in `HFilterBuilderItem._operators()`: for `dty: 'ids'` the two operators get
  `input: 'linkedrecord'`.
- Picker scope: the record type of the filter / branch (`scopeRtyId`), all types when none.
- Values always OR (d): the fixed `h-fbitem-conjlabel` as in the branch row, no AND/OR select (one record can not be
  two records). *is not* = `-123,321` as now.
- *Ask the user* stays for one value (Record ID is an askable kind).
- Query format unchanged: `{ids:"123,321"}`. No server change.

### 3.2 Search by ID in the filter input (a)

`RecordTitleSource.load`: when the filter text is a number, ask `{any:[{ids:N},{title:N}]}` - the record with that
ID comes first, titles with the number follow. The ID shown as a mark (`#123`) after each title in this input only.
Little risk of mess: only digits change the search.

Agreed (Q2): text like `12, 34, 56` (a pasted list) gives one item *Add 3 records: 12, 34, 56* at the top of the list;
picking it adds them all (IDs already in the list are skipped).

### 3.3 Browse (c)

HValuePicker action `browse` after the filter input, as in `HInputResource`: host `browseRecords` with
`selectMode: 'select_multi'` and the scope type. Picked records become values; records already in the list are
skipped (as `_browsePointer`). `browseRecords` is given to HFilterBuilder by the Explorer (EditorServices gets it from
the record editing host); without it (rule builder, no host) there is no Browse icon.

### 3.4 Long lists (e) - decided 2026-12-14

Lists can have hundreds of IDs (Habsburg family QS). First **10** values as lines, then *Show all (N)* and *Remove all*.
Titles of the shown lines with **one** request (`fetchLabels(ids)`), not one per line.

*Show all* opens **HRecordManager** (host `browseRecords`) with the **collection UI of the Data module** (Artem):
the record list of HRecordList with the collection checkbox (`collectionMode: 'permanent'`) and its menu (Add selected /
Add page / Remove selected / Clear / Show). Here the "collection" is the ID list of this filter row, **not** the
browser collection (`HCollection`, one per database, shared by all modules):

- new HRecordManager option `collection: {ids}`: the list starts with these records (`{ids}` added to the query); a
  checkbox in front of each record = in the list; clearing the filter / searching shows other records of the scope to
  tick; *Show the list (N)* goes back to the list.
- labels of the collection menu say "list" (HRecordList option `collectionLabels`), not "collection".
- two buttons above the list: *Add from my collection* (the IDs of `HCollection`) and *Copy to my collection*.
- dialog buttons *Apply* (the row gets the ticked IDs) and *Cancel*. No Add record in this dialog.

### 3.5 New value first (f)

- Filter Builder: `+` inserts the empty value at the top (`values.unshift('')`) - the `+` button stays on the first
  line, so the new input is next to the click; its picker opens at once. Order of OR values has no meaning, so no
  side effect.
- Edit form (`HEditField`): **not changed** (Artem 2026-12-14: to be discussed at the next meeting). There the order
  has meaning: a new value on top would be saved as the first value of the field.

## 4. Files

- `apps/explorer/src/widgets/filter-builder/HFilterBuilderItem.js` - operators of `ids`, value lines limit + *Show
  all* / *Remove all*, `+` first, Browse action, one label request.
- `apps/explorer/src/widgets/filter-builder/HFilterBuilder.js`, `apps/explorer/src/core/EditorServices.js`,
  `ExplorerApplication.js` - `browseRecords` to the items.
- `shared/src/data/valueSources/FieldValueSource.js` (`RecordTitleSource`) - search by ID, ID list item, `#id` mark.
- `shared/src/widgets/form/inputs/HInputEnum.js` - passes `actions` to its combo.
- `shared/src/widgets/record-manager/HRecordManager.js`, `openRecordManager.js` - option `collection`.
- `shared/src/widgets/record-list/HRecordList.js` - option `collectionLabels`.
- Localization eng / fre (explorer).

## 5. Decisions (Artem, 2026-12-14)

1. Search by ID: yes, as proposed.
2. Pasted list of IDs: yes.
3. N = 10; *Show all* in HRecordManager with the collection feature of the Data module (the filter's own list, plus
   *Add from my collection* / *Copy to my collection*).
4. Edit form: unchanged for now (next meeting).

## 6. Implementation (2026-12-14)

- Record ID keeps its operators *equals* / *not equals* (the model and the query are unchanged: `{ids:"1,2"}`,
  `{ids:"-1,2"}`); with an API client they get the input `linkedrecord` (`HFilterBuilderItem._operators`,
  `_inputOf`). Without one (rule builder) the number input stays. The branch row *&lt;type&gt; records is* has the same
  input, so it got search by ID, ID lists, Browse and *Show all* too.
- `RecordTitleSource` option `byId` (+ `idListLabel`), export `idList(text)`.
- `HInputEnum` passes `actions` to its combo.
- HRecordManager list mode = option `collection: {ids}`: `isListMode()`, `getCollection()`, top bar *The list (N)* /
  *All records* / *Add from my collection* / *Copy to my collection*; double-click puts a record in / out of the list;
  a filter of the filter form shows all records. `openRecordManager`: Apply / Cancel. HRecordList option
  `collectionLabels` (the texts say "list").
- `browseRecords`: ExplorerApplication → EditorServices → HFilterBuilder → items.
- Without `browseRecords` a long list shows *+ N more* and *Remove all* (no Show all).
- The list is sent as one `ids` value in the URL: a few thousand IDs may be too long for a GET request (not handled).
- Tests: `apps/explorer/test/filterBuilderRecordIds.test.js`, `shared/test/recordManager.test.js` (list mode),
  `shared/test/data/valueSources.test.js` (byId).

## 7. Change 2026-12-14: long lists in the query description (Artem)

The query description listed every value: "Find Persons where record ID is 2823 or 2832 or 2837 or …". Now a list of
more than 6 values shows the first 5 and "and N more" (`queryDescribe.js` `joinValues`, `DESCRIBED_VALUES = 5`; phrase
`phrase.more_values` = "{values} and {count} more"; never "and 1 more"). For all value lists (comma list, array,
`any` / `all`), not only record IDs. Test in `queryDescribe.test.js`.

## 8. Change 2026-12-14: no duplicates (Artem)

The picker of a line offered the records of the other lines, so one record could be added twice. Now each line has
its own view of the shared source (`_lineSource`): the records of the other lines (also those after the first 10)
are left out. A pick of a record already in the list (a list loaded before another line changed) is not taken: the
line keeps its value. Browse, ID lists and Show all skipped duplicates already. Test in `filterBuilderRecordIds.test.js`.

## 9. Change 2026-12-14: new record type, new picker list (Artem)

A change of the filter's record type (or a branch's target type) left the record pickers with the records of the old
type. `HFilterBuilderItem.setScope` now drops the row's record source and renders the record lines again when the type
changes; the picked IDs stay. Test in `filterBuilderRecordIds.test.js`.
