import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './helpers/fakeDom.js';

const document = installFakeDom();
const { HRecordManager, userDataRecordTypeIds } = await import('../src/widgets/record-manager/HRecordManager.js');

/** HDbDefs stand-in: types 10 Person, 11 Place, 60 file (RT_REGISTERED_FILE), 70 query source (system). */
const dbdefs = {
  dbconst: (code) => ({ RT_REGISTERED_FILE: 60, RT_QUERY_SOURCE: 70 })[code] || 0,
  rectypes: () => [{ id: 10, name: 'Person' }, { id: 11, name: 'Place' }, { id: 60, name: 'File' }, { id: 70, name: 'Query source' }],
  rectypeName: (id) => ({ 10: 'Person', 11: 'Place', 60: 'File', 70: 'Query source' })[id] || ''
};

/** A manager with a stand-in list (the fake DOM can not render the HRecordList template). */
function manager(options = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const events = [];
  for (const type of ['h-record-manager-finish', 'h-record-manager-selection']) {
    host.addEventListener(type, (event) => events.push({ type, ids: event.detail.ids }));
  }
  const widget = new HRecordManager().attach(host, { apiClient: {}, dbdefs, ...options });
  const calls = [];
  widget.list = {
    reload: async () => calls.push('reload'),
    setSelection: async (ids) => calls.push(['setSelection', ids]),
    destroy: async () => {}
  };
  widget.loader = { query: [], setQuery: () => calls.push('setQuery'), abort: () => {} };
  return { widget, events, calls };
}

test('unconstrained lists only user-data types on /records', () => {
  assert.deepEqual(userDataRecordTypeIds(dbdefs), [10, 11]);
});

test('query of the record types plus the browse filter conditions', () => {
  const { widget } = manager({ recordTypes: [10, 11], query: [{ f: 'x' }] });
  assert.deepEqual(widget._query([10, 11]), [{ t: '10,11' }, { f: 'x' }]);
});

test('list options: top bar, single selection in select mode, no engine switch or source actions', () => {
  const single = manager({ recordTypes: [10], selectMode: 'select' }).widget._listOptions();
  assert.equal(single.topBar, true);
  assert.equal(single.selectionMode, 'single');
  assert.equal(single.engineSwitch, false);
  assert.equal(single.sourceActionsEnabled, false);
  assert.equal(single.interaction.editEnabled, false);
  const multi = manager({ recordTypes: [10], selectMode: 'select_multi', editRecord: () => {} }).widget._listOptions();
  assert.equal(multi.selectionMode, 'multi');
  assert.equal(multi.interaction.editEnabled, true);
});

test('Add buttons: one per type the user can add; one Add record unconstrained; none without addRecord or allowAddition false', () => {
  const { widget } = manager({ recordTypes: [10, 11], addRecord: async () => ({}), canAddRecordType: (id) => id === 10 });
  const bar = widget._renderAddBar();
  const buttons = bar.querySelectorAll('button');
  assert.ok(buttons[0].classList.contains('h-btn-primary'));
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].dataset.rectypeId, '10');
  assert.equal(buttons[0].querySelector('span').textContent, 'Add new Person');
  // unconstrained: one "Add record" button, the host asks for the type (addRecord(null), Phase 4)
  const asked = [];
  const any = manager({ recordTypes: [], addRecord: async (id) => { asked.push(id); return {}; } }).widget._renderAddBar();
  const anyButton = any.querySelectorAll('button');
  assert.equal(anyButton.length, 1);
  assert.equal(anyButton[0].querySelector('span').textContent, 'Add record');
  anyButton[0].click();
  assert.deepEqual(asked, [null]);
  assert.equal(manager({ recordTypes: [], addRecord: async () => ({}), canAddRecordType: (id) => id !== null }).widget._renderAddBar(), null);
  assert.equal(manager({ recordTypes: [10] }).widget._renderAddBar(), null);
  assert.equal(manager({ recordTypes: [10], addRecord: async () => ({}), allowAddition: false }).widget._renderAddBar(), null);
});

test('select mode: a saved new record is the selection and the manager finishes', async () => {
  const { widget, events } = manager({ recordTypes: [10], addRecord: async () => ({ saved: true, recordId: 55 }) });
  await widget._add(10);
  assert.deepEqual(events.at(-1), { type: 'h-record-manager-finish', ids: [55] });
});

test('an add that was not saved changes nothing', async () => {
  const { widget, events } = manager({ recordTypes: [10], addRecord: async () => ({ saved: false }) });
  await widget._add(10);
  assert.equal(events.length, 0);
});

test('manager mode: after an add the list reloads and selects the new record; no finish', async () => {
  const { widget, events, calls } = manager({ recordTypes: [10], selectMode: 'manager', addRecord: async () => ({ saved: true, recordId: 56 }) });
  await widget._add(10);
  assert.ok(calls.includes('reload'));
  assert.deepEqual(calls.at(-1), ['setSelection', [56]]);
  assert.equal(events.some((event) => event.type === 'h-record-manager-finish'), false);
  assert.deepEqual(widget.getSelection(), [56]);
});

test('manager mode: a record added by a host action (file upload) is opened in the editor', async () => {
  const edited = [];
  const { widget } = manager({
    recordTypes: [60],
    selectMode: 'manager',
    addActions: [{ id: 'upload', label: 'Upload', run: async () => ({ saved: true, recordId: 91 }) }],
    editRecord: async (id) => { edited.push(id); return { saved: false }; }
  });
  await widget._add(null, widget.options.addActions[0].run);
  assert.deepEqual(edited, [91]);
  // addRecord opens its own editor: not again
  await widget._add(60);
  assert.deepEqual(edited, [91]);
});

test('Select: last selected in select mode, all in select_multi; nothing without a selection', () => {
  const one = manager({ recordTypes: [10], selectMode: 'select' });
  assert.deepEqual(one.widget.select(), []);
  assert.equal(one.events.length, 0);
  one.widget._selectionChanged([3, 4]);
  assert.deepEqual(one.widget.select(), [4]);
  assert.deepEqual(one.events.at(-1), { type: 'h-record-manager-finish', ids: [4] });
  const many = manager({ recordTypes: [10], selectMode: 'select_multi' });
  many.widget._selectionChanged([3, 4]);
  assert.deepEqual(many.events.at(-1), { type: 'h-record-manager-selection', ids: [3, 4] });
  assert.deepEqual(many.widget.select(), [3, 4]);
  assert.deepEqual(many.events.at(-1), { type: 'h-record-manager-finish', ids: [3, 4] });
});

test('manager mode needs record types', () => {
  assert.throws(() => new HRecordManager().attach(document.createElement('div'), { dbdefs, selectMode: 'manager' }), /needs record types/);
});

/** A RecordTitleSource stand-in. */
function titleSource() {
  return {
    labels: new Map(),
    types: new Map(),
    labelFor(id) { return this.labels.get(Number(id)); },
    rectypeFor(id) { return this.types.get(Number(id)) || null; },
    async fetchLabels(ids) { for (const id of ids) this.labels.set(Number(id), `Record ${id}`); },
    rememberLabel(id, title, rectype) {
      this.labels.set(Number(id), title);
      if (rectype) this.types.set(Number(id), Number(rectype));
    },
    async load() { return { items: [], total: 0, complete: true }; }
  };
}

/** An HInputResource rendered in the fake DOM. */
async function resourceInput(options) {
  const { HInputResource } = await import('../src/widgets/form/inputs/HInputResource.js');
  const host = document.createElement('div');
  document.body.append(host);
  const input = new HInputResource().attach(host, { source: titleSource(), dbdefs, ...options });
  input.render();
  return input;
}

/** Let pending promise callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('pointer mode: stored values kept; addorbrowse (the column default) on system targets = dropdown_add', async () => {
  const { resolvePointerMode } = await import('../src/data/recordEditStructure.js');
  assert.equal(resolvePointerMode('addorbrowse', [10], dbdefs), 'addorbrowse');
  assert.equal(resolvePointerMode('', [10], dbdefs), 'addorbrowse');
  assert.equal(resolvePointerMode('browseonly', [70], dbdefs), 'browseonly');
  assert.equal(resolvePointerMode('addorbrowse', [70], dbdefs), 'dropdown_add');
  assert.equal(resolvePointerMode(null, [70], dbdefs), 'dropdown_add');
  // files are user data here; mixed or unconstrained targets keep addorbrowse
  assert.equal(resolvePointerMode('addorbrowse', [60], dbdefs), 'addorbrowse');
  assert.equal(resolvePointerMode('addorbrowse', [70, 10], dbdefs), 'addorbrowse');
  assert.equal(resolvePointerMode('addorbrowse', [], dbdefs), 'addorbrowse');
  assert.equal(resolvePointerMode('nonsense', [10], dbdefs), 'addorbrowse');
});

test('edit structure: pointer types from the base field only; pointerMode and browseFilter', async () => {
  const { buildEditStructure, EDIT_STRUCTURE_DETAILS } = await import('../src/data/recordEditStructure.js');
  assert.match(EDIT_STRUCTURE_DETAILS, /rst_PointerMode/);
  assert.doesNotMatch(EDIT_STRUCTURE_DETAILS, /rst_PtrFilteredIDs|rst_FilteredJsonTermIDTree/);
  const structure = buildEditStructure([
    { rst_DetailTypeID: 5, dty_Type: 'resource', rst_DisplayName: 'Layer', rst_PtrFilteredIDs: '10', dty_PtrTargetRectypeIDs: '70',
      rst_PointerMode: 'addorbrowse', rst_PointerBrowseFilter: ' f:1:x ' },
    { rst_DetailTypeID: 6, dty_Type: 'enum', rst_DisplayName: 'Kind', rst_FilteredJsonTermIDTree: '99', dty_JsonTermIDTree: '42' }
  ], { rty: 24, dbdefs });
  const [layer, kind] = structure.groups[0].children;
  assert.deepEqual(layer.targetTypes, [70]);
  assert.equal(layer.pointerMode, 'dropdown_add');
  assert.equal(layer.browseFilter, 'f:1:x');
  assert.equal(kind.vocabulary, 42);
  assert.equal(kind.pointerMode, undefined);
});

test('browse filter: JSON conditions, a saved filter object, keyword text', async () => {
  const { browseFilterQuery } = await import('../src/widgets/record-manager/HRecordManager.js');
  assert.equal(browseFilterQuery(''), null);
  assert.equal(browseFilterQuery(null), null);
  assert.deepEqual(browseFilterQuery('[{"f:1":"x"}]'), [{ 'f:1': 'x' }]);
  assert.deepEqual(browseFilterQuery('{"q":[{"t":"5"}],"rules":[]}'), [{ t: '5' }]);
  assert.equal(browseFilterQuery('f:1:x sortby:t'), 'f:1:x sortby:t');
  const { widget } = manager({ recordTypes: [10, 11], query: 'f:1:x' });
  assert.equal(widget._query([10, 11]), 't:10,11 f:1:x');
});

test('HInputResource dropdown_add: value picker with Browse and Add after its filter input', async () => {
  const asked = [];
  const input = await resourceInput({
    pointerMode: 'dropdown_add', targetTypes: [10], showBrowse: true,
    browseRecords: async (options) => { asked.push(options); return [42]; },
    addRecord: async () => ({ saved: true, recordId: 43, record: { rec_Title: '<b>New</b> one' } })
  });
  assert.ok(input.combo, 'value picker');
  assert.deepEqual(input.combo.picker.actions.map((action) => action.id), ['browse', 'add']);
  await input.combo.picker.actions[0].run();
  assert.equal(input.getValue(), 42);
  assert.equal(asked[0].allowAddition, true);
  await input.combo.picker.actions[1].run();
  assert.equal(input.getValue(), 43);
  assert.equal(input.source.labelFor(43), 'New one');
});

test('HInputResource dropdown: Browse only; no Browse without showBrowse (filter forms) or browseRecords', async () => {
  const browse = async () => [1];
  const dropdown = await resourceInput({ pointerMode: 'dropdown', targetTypes: [10], showBrowse: true, browseRecords: browse, addRecord: async () => ({}) });
  assert.deepEqual(dropdown.combo.picker.actions.map((action) => action.id), ['browse']);
  const filterForm = await resourceInput({ pointerMode: 'dropdown_add', targetTypes: [10], browseRecords: browse });
  assert.deepEqual(filterForm.combo.picker.actions, []);
});

test('HInputResource addorbrowse / browseonly: no dropdown; a click on the input opens the manager', async () => {
  const asked = [];
  const browseRecords = async (options) => { asked.push(options); return [7]; };
  const input = await resourceInput({ pointerMode: 'addorbrowse', targetTypes: [10, 11], showBrowse: true, browseRecords,
    addRecord: async () => ({}), browseFilter: 'f:1:x' });
  assert.equal(input.combo, undefined);
  assert.ok(input.modeButton);
  assert.equal(input.modeButtonText.textContent, 'Select record…');
  input.modeButton.click();
  await tick();
  assert.deepEqual(asked[0], { recordTypes: [10, 11], selectMode: 'select', allowAddition: true, query: 'f:1:x' });
  assert.equal(input.getValue(), 7);
  assert.equal(input.modeButtonText.textContent, 'Record 7');
  const only = await resourceInput({ pointerMode: 'browseonly', targetTypes: [10], showBrowse: true, browseRecords, addRecord: async () => ({}) });
  await only._browse();
  assert.equal(asked[1].allowAddition, false);
  // without the record manager: the value picker
  const plain = await resourceInput({ pointerMode: 'addorbrowse', targetTypes: [10] });
  assert.ok(plain.combo);
});

test('HInputResource read only: no browse icon; Edit of the chosen record only with editReadOnly (plan 26)', async () => {
  const options = { pointerMode: 'browseonly', targetTypes: [10], showBrowse: true, browseRecords: async () => [7],
    editRecord: async () => ({}), value: 7, readOnly: true };
  const plain = await resourceInput(options);
  assert.equal(plain.browseIcon.hidden, true);
  assert.equal(plain.editButton.hidden, true);
  const parent = await resourceInput({ ...options, editReadOnly: true });
  assert.equal(parent.browseIcon.hidden, true);
  assert.equal(parent.editButton.hidden, false);
  parent.setReadOnly(false);
  assert.equal(parent.browseIcon.hidden, false);
});

test('HInputResource addonly: "Add <type>" button; a click on the empty input adds a record', async () => {
  let added = 0;
  const input = await resourceInput({ pointerMode: 'addonly', targetTypes: [10], addRecord: async (id) => { added = id; return { saved: true, recordId: 9 }; } });
  assert.equal(input.modeButtonText.textContent, 'Add Person');
  input.modeButton.click();
  await tick();
  await tick();
  assert.equal(added, 10);
  assert.equal(input.getValue(), 9);
  assert.equal(input.modeButtonText.textContent, 'Record 9');
  // several types: "Add record"; without addRecord: the value picker
  const several = await resourceInput({ pointerMode: 'addonly', targetTypes: [10, 11], addRecord: async () => ({}) });
  assert.equal(several.modeButtonText.textContent, 'Add record');
  const plain = await resourceInput({ pointerMode: 'addonly', targetTypes: [10] });
  assert.ok(plain.combo);
});

test('HValuePicker actions: the filter row is shown; a click tells the combo and runs the action', async () => {
  const { HValuePicker } = await import('../src/widgets/picker/HValuePicker.js');
  const host = document.createElement('div');
  document.body.append(host);
  let ran = 0;
  const events = [];
  host.addEventListener('h-value-picker-action', (event) => events.push(event.detail.id));
  const picker = new HValuePicker().attach(host, {
    source: titleSource(),
    actions: [{ id: 'browse', icon: 'fa-table', title: 'Browse', run: () => { ran++; } }]
  }).render();
  await picker.load();
  assert.equal(picker.filterRow.hidden, false);
  picker.filterRow.querySelector('.h-value-picker-action').click();
  assert.equal(ran, 1);
  assert.deepEqual(events, ['browse']);
});

test('HEditField: a repeatable pointer selects several records; new ones become values, known ones are skipped', async () => {
  const { HEditField } = await import('../src/widgets/edit-form/HEditField.js');
  const apiClient = { get: async () => ({ records: [] }), post: async () => ({ records: [] }) };
  const asked = [];
  const field = new HEditField().attach(document.createElement('div'), {
    field: { dty: 5, name: '5', type: 'resource', label: 'Persons', max: 0, targetTypes: [10], pointerMode: 'addorbrowse' },
    state: { values: [{ value: 3, hidden: false }, { value: 4, hidden: false }], translations: [] },
    dbdefs,
    apiClient,
    browseRecords: async (options) => { asked.push(options); return [4, 5, 6, 5]; }
  }).render();
  const ids = await field._browsePointer(field._rows[0].entry, { recordTypes: [10], selectMode: 'select' });
  assert.equal(asked[0].selectMode, 'select_multi');
  // 4 is the other value: skipped; 5 for this value, 6 a new value
  assert.deepEqual(ids, [5]);
  assert.equal(field._rows.length, 3);
  assert.equal(field._rows[2].input.getValue(), 6);
  // a field with one value at most selects one record
  const single = new HEditField().attach(document.createElement('div'), {
    field: { dty: 6, name: '6', type: 'resource', label: 'Layer', max: 1, targetTypes: [10], pointerMode: 'addorbrowse' },
    state: { values: [], translations: [] },
    dbdefs,
    apiClient,
    browseRecords: async (options) => { asked.push(options); return [8, 9]; }
  }).render();
  assert.deepEqual(await single._browsePointer(single._rows[0].entry, {}), [8]);
  assert.equal(asked[1].selectMode, 'select');
  assert.equal(single._rows.length, 1);
});

test('record manager kept per field (2026-11-03): one session per request, opened again, destroyed with the field / input', async () => {
  const { HEditField } = await import('../src/widgets/edit-form/HEditField.js');
  const { createHInput } = await import('../src/widgets/form/inputs/createHInput.js');
  const apiClient = { get: async () => ({ records: [] }), post: async () => ({ records: [] }) };
  const made = [];
  const createRecordBrowser = (request) => {
    const session = { request, opened: 0, destroyed: false, open: async () => { session.opened++; return [7]; }, destroy: async () => { session.destroyed = true; } };
    made.push(session);
    return session;
  };
  const field = new HEditField().attach(document.createElement('div'), {
    field: { dty: 6, name: '6', type: 'resource', label: 'Layer', max: 1, targetTypes: [10], pointerMode: 'addorbrowse' },
    state: { values: [], translations: [] },
    dbdefs,
    apiClient,
    browseRecords: async () => { throw new Error('not used with a session'); },
    createRecordBrowser
  }).render();
  await field._browsePointer(field._rows[0].entry, { recordTypes: [10] });
  await field._browsePointer(field._rows[0].entry, { recordTypes: [10] });
  assert.equal(made.length, 1, 'one manager for the same request');
  assert.equal(made[0].opened, 2, 'opened again');
  assert.equal(made[0].request.selectMode, 'select');
  await field.destroy();
  assert.equal(made[0].destroyed, true, 'released with the field');
  // a file input keeps its own
  const fileSource = { load: async () => ({ items: [], total: 0, complete: true }), labelFor: () => '', fetchLabels: async () => {}, rememberLabel: () => {}, fileFor: () => null };
  const input = createHInput('file', document.createElement('div'), { value: null, source: fileSource, suppressLabel: true, fileRecordType: 126,
    browseRecords: async () => [], createRecordBrowser });
  await input._browse();
  await input._browse();
  assert.equal(made.length, 2);
  assert.deepEqual(made[1].request, { recordTypes: [126], selectMode: 'select', allowAddition: false });
  assert.equal(made[1].opened, 2);
  await input.destroy();
  assert.equal(made[1].destroyed, true, 'released with the input');
});

test('built-in filters: files for RT_REGISTERED_FILE (fields by concept code), generic for other types', async () => {
  const { builtinRecordFilter, fileFilter } = await import('../src/data/recordManagerFilters.js');
  const { describeQueryParameters, resolveQueryParameters } = await import('../src/data/queryParameters.js');
  const concepts = { '2-1185': 201, '2-1': 1, '2-1186': 202, '2-29': 203, '2-67': 204 };
  const defs = { ...dbdefs, localId: (kind, code) => (kind === 'dty' ? concepts[code] || 0 : 0) };
  const files = builtinRecordFilter(defs, [60]);
  assert.equal(files.id, 'files');
  assert.deepEqual(files.query, [
    { 'f:201': '$FILENAME$' }, { url: '$URL$' }, { 'f:1': '$CAPTION$' },
    { 'f:202': '$SOURCE$' }, { 'f:203': '$FILETYPE$' }, { 'f:204': '$SIZE$<>$SIZE_TO$' }
  ]);
  assert.deepEqual(files.filterForm.groups[0].children.map((child) => child.input),
    ['FILENAME', 'URL', 'CAPTION', 'SOURCE', 'FILETYPE', 'SIZE']);
  // the size is one range input; the empty parameters are left out of the query
  assert.equal(describeQueryParameters(files.query, defs).SIZE.endInput, 'SIZE_TO');
  assert.deepEqual(resolveQueryParameters(files.query, { CAPTION: 'map', SIZE: '1000' }, files.filterForm).q,
    [{ 'f:1': 'map' }, { 'f:204': '>=1000' }]);
  // a field the database lacks is left out
  const fewer = fileFilter({ localId: (kind, code) => (code === '2-1' ? 1 : 0) });
  assert.deepEqual(fewer.query, [{ url: '$URL$' }, { 'f:1': '$CAPTION$' }]);
  // other types, several types: generic (title, tag)
  for (const types of [[10], [60, 10]]) {
    const generic = builtinRecordFilter(defs, types);
    assert.equal(generic.id, 'generic');
    assert.deepEqual(generic.query, [{ title: '$TITLE$' }, { tag: '$TAG$' }]);
  }
  // unconstrained: the record type first; left out when empty
  const any = builtinRecordFilter(defs, []);
  assert.equal(any.id, 'generic');
  assert.deepEqual(any.query, [{ t: '$RECTYPE$' }, { title: '$TITLE$' }, { tag: '$TAG$' }]);
  assert.deepEqual(any.filterForm.groups[0].children.map((child) => child.input), ['RECTYPE', 'TITLE', 'TAG']);
  assert.deepEqual(resolveQueryParameters(any.query, { TITLE: 'abc' }, any.filterForm).q, [{ title: 'abc' }]);
  assert.deepEqual(resolveQueryParameters(any.query, { RECTYPE: '10' }, any.filterForm).q, [{ t: '10' }]);
});

test('built-in filter of Query Sources: name, owner, Yes / No by field value (plan 21a)', async () => {
  const { builtinRecordFilter } = await import('../src/data/recordManagerFilters.js');
  const { resolveQueryParameters } = await import('../src/data/queryParameters.js');
  const ids = { DT_FILTER_FORM: 81, DT_GEO_FIELDS: 82, DT_TIMELINE_FIELDS: 83, DT_EXPANSION_RULES: 84 };
  const defs = { ...dbdefs, dbconst: (code) => ids[code] ?? dbdefs.dbconst(code) };
  const filter = builtinRecordFilter(defs, [70]);
  assert.equal(filter.id, 'querySources');
  assert.deepEqual(filter.query, [
    { title: '$NAME$' }, { owner: '$OWNER$' },
    { 'f:81': '$PARAMETERIZED$' }, { 'f:82': '$GEO$' }, { 'f:83': '$TIME$' }, { 'f:84': '$RULES$' }
  ]);
  assert.deepEqual(filter.filterForm.groups[0].children.map((child) => child.input),
    ['NAME', 'OWNER', 'PARAMETERIZED', 'GEO', 'TIME', 'RULES']);
  assert.deepEqual(filter.choices.GEO, [['-NULL', 'Yes'], ['NULL', 'No']]);
  // Yes = has a value, No = has none; empty ones are left out
  assert.deepEqual(resolveQueryParameters(filter.query, { NAME: 'map', GEO: '-NULL', TIME: 'NULL' }, filter.filterForm).q,
    [{ title: 'map' }, { 'f:82': '-NULL' }, { 'f:83': 'NULL' }]);
  // a field the database lacks is left out
  const fewer = builtinRecordFilter({ ...dbdefs, dbconst: (code) => (code === 'DT_GEO_FIELDS' ? 82 : dbdefs.dbconst(code)) }, [70]);
  assert.deepEqual(fewer.query.map((item) => Object.keys(item)[0]), ['title', 'owner', 'f:82']);
});

test('filter of the manager: the built-in one; none with a browse filter or filter: false', () => {
  assert.equal(manager({ recordTypes: [10] }).widget.filterDefinition().id, 'generic');
  assert.equal(manager({ recordTypes: [10] }).widget.filterDefinition().query.length, 2, 'constrained: no record type');
  assert.deepEqual(manager({ selectMode: 'select' }).widget.filterDefinition().query[0], { t: '$RECTYPE$' }, 'unconstrained: record type first');
  assert.equal(manager({ recordTypes: [10], query: 'f:1:x' }).widget.filterDefinition(), null);
  assert.equal(manager({ recordTypes: [10], filter: false }).widget.filterDefinition(), null);
  const own = { query: [{ title: '$X$' }], filterForm: null };
  assert.equal(manager({ recordTypes: [10], filter: own }).widget.filterDefinition(), own);
});

test('Filter adds its conditions to the record type query; Reset removes them', async () => {
  const { widget, calls } = manager({ recordTypes: [10, 11] });
  const queries = [];
  widget.loader.setQuery = (query) => queries.push(query);
  await widget.applyFilter([{ title: 'abc' }, null]);
  assert.deepEqual(queries.at(-1), [{ t: '10,11' }, { title: 'abc' }]);
  assert.ok(calls.includes('reload'));
  await widget.applyFilter([]);
  assert.deepEqual(queries.at(-1), [{ t: '10,11' }]);
});

test('the filter form pane: west for a vertical form, Filter and Reset reach the list', async () => {
  globalThis.Node ??= globalThis.HTMLElement;
  const { widget } = manager({ recordTypes: [10] });
  const applied = [];
  widget.applyFilter = async (conditions) => { applied.push(conditions); };
  const listHost = document.createElement('div');
  widget._renderFilter(listHost);
  assert.ok(widget.filterForm, 'filter form');
  assert.ok(widget.layout.getRegionElement('center').children.includes(listHost));
  assert.ok(widget.layout.getRegionElement('west').children[0].classList.contains('h-record-manager-filter'));
  widget.filterForm.inputs.get('TITLE').setValue('abc');
  widget.filterForm.container.querySelector('.h-btn-primary').click();
  assert.deepEqual(applied.at(-1), [{ title: 'abc' }]);
  widget.filterForm.reset();
  assert.deepEqual(applied.at(-1), []);
});

test('record list of the manager: Sort and Show owners; no selection menu for one record; no type sort for files', async () => {
  const single = manager({ recordTypes: [10], selectMode: 'select' }).widget._listOptions();
  assert.equal(single.listTools, true);
  assert.equal(single.controls.selectionActions, false);
  const multi = manager({ recordTypes: [10], selectMode: 'select_multi' }).widget._listOptions();
  assert.equal(multi.controls.selectionActions, undefined, 'the menu stays for several records');
  const { createSortSelect, createOwnersCheckbox } = await import('../src/widgets/record-list/ListToolControls.js');
  const sort = createSortSelect({ value: 'title', exclude: ['type'], onChange: () => {} });
  const tokens = sort.querySelector('select').children.map((option) => option.value);
  assert.equal(tokens.includes('type'), false);
  assert.ok(tokens.includes('-modified'));
  let shown = null;
  const owners = createOwnersCheckbox({ checked: false, onChange: (value) => { shown = value; } });
  owners.checkbox.checked = true;
  owners.checkbox.dispatchEvent(new Event('change'));
  assert.equal(shown, true);
});

test('pointer input: record type icon of the chosen record before the picker', async () => {
  const iconBase = { baseUrl: 'http://host/heurist/', database: 'db' };
  const input = await resourceInput({ value: 5, valueLabel: 'Five', valueRectype: 12, targetTypes: [10, 12], iconBase });
  const icon = input.container.querySelector('.h-input-resource-icon');
  assert.deepEqual([...icon.parentElement.children].map((node) => node.className.split(' ')[0]), ['h-input-resource-icon', 'h-input-resource-picker']);
  assert.equal(icon.hidden, false);
  assert.match(icon.getAttribute('src'), /\?db=db&icon=12&/);
  input.setValue(null);
  assert.equal(icon.hidden, true, 'no icon without a record');
  // type unknown: the only allowed type
  const one = await resourceInput({ value: 7, targetTypes: [10], iconBase, pointerMode: 'addorbrowse' });
  assert.match(one.container.querySelector('.h-input-resource-icon').getAttribute('src'), /icon=10&/);
});

test('host Add actions replace the type buttons; a run gives the new record (registered files, plan 20)', async () => {
  const { widget, events } = manager({
    recordTypes: [60],
    addActions: [
      { id: 'upload', icon: 'fa-upload', label: 'Upload and register a new file', run: async () => ({ saved: true, recordId: 91 }) },
      { id: 'url', icon: 'fa-link', label: 'Register an external resource (URL)', run: async () => ({ saved: false }) }
    ]
  });
  const buttons = widget._renderAddBar().querySelectorAll('button');
  assert.deepEqual(buttons.map((button) => button.dataset.action), ['upload', 'url']);
  assert.equal(buttons[0].querySelector('span').textContent, 'Upload and register a new file');
  buttons[0].click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(events.at(-1), { type: 'h-record-manager-finish', ids: [91] });
});

test('a filter form hides the search box of the list', () => {
  const filter = { query: [], filterForm: { settings: {}, items: [] } };
  assert.equal(manager({ recordTypes: [10], filter }).widget._listOptions().controls.search, false);
  assert.equal(manager({ recordTypes: [10], filter: false }).widget._listOptions().controls.search, undefined);
});

/** A relation store stand-in (relationStores.js interface) that records its calls. */
function fakeStore({ kind = 'records', relations = [] } = {}) {
  const calls = [];
  return {
    calls,
    kind,
    field: { dty: 235, vocabulary: 100, targetTypes: [10] },
    reverse: false,
    canEditRelationship: kind === 'records',
    otherTypes: [10],
    terms: () => [{ id: 101, label: 'parent of', depth: 0 }, { id: 102, label: 'child of', depth: 0 }],
    termLabel: (id) => ({ 101: 'parent of', 102: 'child of' })[id] || '',
    list: async () => { calls.push('list'); return relations; },
    targetQuery: () => [{ 'rf:235': [{ ids: '151' }] }],
    add: async (ids, term) => { calls.push(['add', ids, term]); return ids.length; },
    setType: async (relation, term) => { calls.push(['setType', relation.relId, term]); },
    remove: async (relation) => { calls.push(['remove', relation.relId]); }
  };
}

const RELATIONS = [
  { relId: 900, term: 101, termLabel: 'parent of', other: { id: 152, title: 'Anna', rty: 10 } },
  { relId: 901, term: 102, termLabel: 'child of', other: { id: 152, title: 'Anna', rty: 10 } },
  { relId: 902, term: 101, termLabel: 'parent of', other: { id: 153, title: 'Bob', rty: 10 } }
];

test('relations mode (plan 24): the types of the store, only the related records, no filter form, not a select mode', () => {
  const store = fakeStore({ relations: RELATIONS });
  const { widget } = manager({ selectMode: 'relations', relations: { store }, recordTypes: [99] });
  assert.deepEqual(widget.recordTypes, [10]);
  assert.equal(widget.isSelectMode(), false);
  assert.equal(widget.filterDefinition(), null);
  assert.equal(widget._listOptions().selectionMode, 'multi');
  assert.deepEqual(widget._listQuery([10]), [{ t: '10' }, { 'rf:235': [{ ids: '151' }] }]);
  assert.throws(() => new HRecordManager().attach(document.createElement('div'), { dbdefs, selectMode: 'relations' }), /relation store/);
});

test('relations mode: a toolset line per relationship (icon, type, pen, bin); a type change is written at once', async () => {
  const store = fakeStore({ relations: RELATIONS });
  const { widget, calls } = manager({
    selectMode: 'relations', relations: { store }, editRecord: async () => ({}), baseUrl: 'http://host/heurist/', database: 'db'
  });
  widget.relations = RELATIONS;
  const tools = widget._relationTools({ rec_ID: '152' });
  assert.equal(tools.children.length, 2, 'two relationships to Anna');
  const line = tools.children[0];
  assert.deepEqual(line.children.map((child) => child.tagName.toLowerCase()), ['img', 'select', 'button', 'button']);
  assert.equal(line.children[1].value, '101');
  assert.equal(widget._relationTools({ rec_ID: '160' }), null, 'no relationship: no tools');
  line.children[1].value = '102';
  line.children[1].fire('change');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(store.calls.slice(0, 2), [['setType', 900, 102], 'list']);
  assert.ok(calls.includes('setQuery') && calls.includes('reload'), 'the list again');
  assert.equal(widget.changed, true);
  // memberships: an icon, no pen
  const members = manager({ selectMode: 'relations', relations: { store: fakeStore({ kind: 'members' }) }, editRecord: async () => ({}) }).widget;
  members.relations = RELATIONS;
  const memberLine = members._relationTools({ rec_ID: '153' }).children[0];
  assert.deepEqual(memberLine.children.map((child) => child.tagName.toLowerCase()), ['i', 'select', 'button']);
});

test('relations mode: Find or Add picks records in select_multi; they get the relation type of the top bar', async () => {
  const store = fakeStore();
  const browsed = [];
  const { widget } = manager({
    selectMode: 'relations', relations: { store },
    browseRecords: async (options) => { browsed.push(options); return [12, 14]; }
  });
  const bar = widget._renderRelationsBar();
  const select = bar.querySelector('select');
  assert.equal(select.value, '101', 'the first relation type by default');
  select.value = '102';
  await widget._findOrAdd();
  assert.deepEqual(browsed[0].selectMode, 'select_multi');
  assert.deepEqual(browsed[0].recordTypes, [10]);
  assert.equal(browsed[0].title, 'Find or Add Person');
  assert.deepEqual(store.calls[0], ['add', [12, 14], 102]);
});

test('record list tools: first in a list item, after the admin info of the card top (extended), below it (card, row)', async () => {
  const { HRecordList } = await import('../src/widgets/record-list/HRecordList.js');
  const place = (viewMode) => {
    const list = Object.create(HRecordList.prototype);
    list.options = { viewMode };
    list.recordTools = () => document.createElement('div');
    const item = document.createElement('article');
    const top = document.createElement('div');
    top.className = 'h-recordlist-card-top';
    top.append(document.createElement('span'));
    const title = document.createElement('div');
    item.append(...(viewMode === 'list' ? [title] : [top, title]));
    list._placeRecordTools(item, { rec_ID: '1' });
    return { item, top };
  };
  const tools = (element) => element.classList.contains('h-recordlist-record-tools');
  assert.ok(tools(place('list').item.children[0]));
  const big = place('big');
  assert.ok(tools(big.top.children[1]));
  for (const mode of ['card', 'row']) {
    const { item } = place(mode);
    assert.ok(tools(item.children[1]), mode);
  }
});

test('unconstrained: record counts are loaded once for the Record type of the filter (review 2026-11-09)', async () => {
  let counts = null;
  const asked = [];
  const defs = {
    ...dbdefs,
    hasRectypeCounts: () => counts !== null,
    setRectypeCounts: (rows) => { counts = new Map(rows.map((row) => [row.id, row.count])); },
    isRectypeUsed: (id) => !counts || (counts.get(Number(id)) || 0) > 0
  };
  const apiClient = { get: async (path, { query }) => { asked.push([path, query.op]); return { rectypes: [{ rec_RecTypeID: '10', count: 3 }] }; } };
  const { widget } = manager({ selectMode: 'select', dbdefs: defs, apiClient });
  await widget._loadRectypeCounts();
  await widget._loadRectypeCounts();
  assert.deepEqual(asked, [['/records/aggregate', 'rectypes']]);
  assert.equal(defs.isRectypeUsed(10), true);
  assert.equal(defs.isRectypeUsed(11), false);
});

test('list mode (plan 03a): collection checkboxes edit the ID list; The list / All records; Apply gives the list', async () => {
  const { widget, calls } = manager({ selectMode: 'select_multi', recordTypes: [10], collection: { ids: [5, '6', 5, 0] } });
  const collected = [];
  widget.list.setCollection = async (ids) => collected.push(ids);
  assert.equal(widget.isListMode(), true);
  assert.deepEqual(widget.getCollection(), [5, 6]);
  assert.equal(widget.showingList, true, 'it opens with the records of the list');
  assert.deepEqual(widget._idListQuery(), [{ ids: '5,6' }]);
  const options = widget._listOptions();
  assert.equal(options.collectionMode, 'permanent');
  assert.equal(options.interaction.persistentSelectionEnabled, true);
  assert.equal(options.collectionLabels['Clear collection'], 'Clear the list');
  await widget._collectionAction('add', [7, 5]);
  await widget._collectionAction('remove', [6]);
  assert.deepEqual(widget.getCollection(), [5, 7]);
  assert.deepEqual(collected.at(-1), [5, 7]);
  // a filter shows the records it finds; Show the list goes back
  await widget.applyFilter([{ title: 'x' }]);
  assert.equal(widget.showingList, false);
  await widget._collectionAction('show');
  assert.equal(widget.showingList, true);
  assert.ok(calls.includes('setQuery'));
  await widget._collectionAction('clear');
  assert.deepEqual(widget.getCollection(), []);
  assert.deepEqual(widget._idListQuery(), [{ ids: '0' }], 'an empty list shows no records');
  // other modes: no list
  assert.equal(manager({ recordTypes: [10] }).widget.isListMode(), false);
});

test('list mode: top bar The list (N) / All records and the exchange with the browser collection', async () => {
  const store = new Map();
  const storage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
  const previous = globalThis.localStorage;
  globalThis.localStorage = storage;
  try {
    const { HCollection } = await import('../src/utils/HCollection.js');
    new HCollection({ database: 'db1', storage }).replace([8, 9]);
    const { widget } = manager({ selectMode: 'select_multi', recordTypes: [10], database: 'db1', collection: { ids: [5] } });
    widget.list.setCollection = async () => {};
    const bar = widget._renderListBar();
    const buttons = [...bar.querySelectorAll('button')];
    assert.deepEqual(buttons.map((button) => button.querySelector('span').textContent),
      ['The list', 'All records', 'Add from my collection', 'Copy to my collection']);
    assert.match(buttons[0].textContent, /\(1\)/);
    assert.equal(buttons[0].getAttribute('aria-pressed'), 'true');
    buttons[2].click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(widget.getCollection(), [5, 8, 9]);
    buttons[3].click();
    assert.deepEqual(new HCollection({ database: 'db1', storage }).get().map(Number), [8, 9, 5]);
    await widget.destroy();
  } finally {
    globalThis.localStorage = previous;
  }
});
