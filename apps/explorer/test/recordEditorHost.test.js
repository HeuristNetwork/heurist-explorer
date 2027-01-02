/**
 * @file recordEditorHost.test.js
 * @brief Explorer as record editor host (plan 14 Phase 3): which editor opens,
 *        edit pens of system record types, readable values of special fields.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const {
  RecordEditorHost, describeColumns, describeFilterForm, describeRules, describeSymbology, parseJson
} = await import('../src/core/RecordEditorHost.js');

const DBCONST = {
  RT_QUERY_SOURCE: 29, RT_MAP_DOCUMENT: 24, RT_MAP_LAYER: 25,
  DT_QUERY_STRING: 12, DT_FILTER_FORM: 1174, DT_EXPANSION_RULES: 1172, DT_TABLE_FIELDS: 1173, DT_SYMBOLOGY: 177
};
const dbdefs = { dbconst: (name) => DBCONST[name] ?? null, rectypeName: (id) => `Type ${id}` };

/** Host with stubbed dialog and services. */
function makeHost({ loggedIn = true, bridge = null, rectypeOf = 29 } = {}) {
  const opened = [];
  const host = new RecordEditorHost({
    apiClient: {
      get: async () => ({ records: [{ rec_ID: '5', rec_RecTypeID: String(rectypeOf) }] }),
      request: async () => ({})
    },
    getDbDefs: () => dbdefs,
    ensureDbDefs: async () => dbdefs,
    getBridge: () => bridge,
    isLoggedIn: () => loggedIn,
    editQuery: async (query, filterForm) => ({ query: [...query, { f: 1 }], filterForm: filterForm ? { ...filterForm, edited: true } : null }),
    describeQuery: (q) => `query of ${Array.isArray(q) ? q.length : 0} parts`
  });
  host.open = async ({ onShown, ...target }) => {
    opened.push(target);
    onShown?.();
    return { saved: true, recordId: target.recordId || 9 };
  };
  return { host, opened };
}

test('every record type is editable for a logged-in user without the legacy editor (plan 21)', () => {
  const { host } = makeHost();
  assert.equal(host.canEditRecordType('RT_QUERY_SOURCE'), true);
  assert.equal(host.canEditRecordType(24), true, 'by id');
  assert.equal(host.canEditRecordType('RT_PERSON'), true);
  assert.equal(host.canEditRecordType(10), true);
  assert.equal(host.canEditRecordType(0), false, 'no type');
  assert.equal(host.canEditRecords(), true);
  const guest = makeHost({ loggedIn: false }).host;
  assert.equal(guest.canEditRecordType('RT_QUERY_SOURCE'), false, 'guest');
  assert.equal(guest.canEditRecords(), false);
  const legacy = { editRecord() {}, canEditRecords: () => true };
  assert.equal(makeHost({ loggedIn: false, bridge: legacy }).host.canEditRecordType(10), true, 'legacy editor edits any type');
});

test('editRecord opens every record in the new editor; the legacy editor only without a login', async () => {
  const legacyCalls = [];
  const bridge = { editRecord: (id) => { legacyCalls.push(id); return { saved: false }; }, canEditRecords: () => true };
  const { host, opened } = makeHost({ bridge, rectypeOf: 29 });
  await host.editRecord(5, { recordType: 'RT_QUERY_SOURCE' });
  assert.deepEqual(opened, [{ recordId: 5, relation: null, pageIds: null }]);
  await host.editRecord(6); // type read from the server: 29
  assert.deepEqual(opened.at(-1), { recordId: 6, relation: null, pageIds: null });
  const person = makeHost({ bridge, rectypeOf: 10 });
  await person.host.editRecord(7);
  assert.deepEqual(person.opened, [{ recordId: 7, relation: null, pageIds: null }]);
  // a relationship record from a relmarker field: its constraints go to the editor
  await person.host.editRecord(9, { relation: { vocabulary: 100, targetTypes: [10], reverse: false } });
  assert.deepEqual(person.opened.at(-1), { recordId: 9, relation: { vocabulary: 100, targetTypes: [10], reverse: false }, pageIds: null });
  assert.deepEqual(legacyCalls, []);
  const guest = makeHost({ bridge, rectypeOf: 10, loggedIn: false });
  await guest.host.editRecord(8);
  assert.deepEqual(legacyCalls, [8]);
  await assert.rejects(() => makeHost({ rectypeOf: 10, loggedIn: false }).host.editRecord(7), /not available/);
});

test('addRecord creates records of any type in the new editor', async () => {
  const { host, opened } = makeHost();
  await host.addRecord('RT_MAP_DOCUMENT');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].rectypeId, 24);
  // the remembered owner / visibility of new records; first time: viewable (plan 21)
  assert.equal(opened[0].access.visibility, 'viewable');
  await host.addRecord(10);
  assert.equal(opened.at(-1).rectypeId, 10);
});

test('special fields: query and filter form are edited together', async () => {
  const { host } = makeHost();
  const specials = host.specialEditors(dbdefs);
  assert.deepEqual(Object.keys(specials).map(Number).sort((a, b) => a - b), [12, 177, 1172, 1173, 1174]);
  const values = { 12: '[{"t":"10"}]', 1174: '{"groups":[]}' };
  const context = { getValue: (dty) => values[dty] ?? null, setValue: (dty, value) => { values[dty] = value; }, record: null };
  assert.equal(specials[12].describe(values[12]), 'query of 1 parts');
  const query = await specials[12].edit(values[12], context);
  assert.equal(query, '[{"t":"10"},{"f":1}]');
  assert.deepEqual(JSON.parse(values[1174]), { groups: [], edited: true }, 'filter form set too');
  assert.equal(specials[1174].json, true);
  assert.equal(specials[1174].hidden, true, 'filter form hidden: set by the Edit of the query');
  assert.equal(specials[1174].edit, undefined);
  assert.equal(specials[12].json, false, 'legacy query text is allowed');
  assert.equal(specials[177].edit, undefined, 'no symbology editor without the legacy host');
});

test('a record type without a DT_FILTER_FORM field: the builder offers no parameters', async () => {
  const asked = [];
  const host = new RecordEditorHost({
    apiClient: { get: async () => ({}), request: async () => ({}) },
    getDbDefs: () => dbdefs,
    ensureDbDefs: async () => dbdefs,
    getBridge: () => null,
    isLoggedIn: () => true,
    editQuery: async (query, filterForm, options) => {
      asked.push([filterForm, options]);
      return { query: [{ t: '11' }], filterForm: null };
    }
  });
  const specials = host.specialEditors(dbdefs);
  const values = { 12: '[{"t":"10"}]' };
  const context = {
    getValue: (dty) => values[dty] ?? null,
    setValue: (dty, value) => { values[dty] = value; },
    hasField: (dty) => Number(dty) !== 1174
  };
  await specials[12].edit(values[12], context);
  assert.deepEqual(asked, [[null, { allowParameters: false }]]);
  assert.deepEqual(values, { 12: '[{"t":"11"}]' });
  await specials[12].edit(values[12], { ...context, hasField: () => true });
  assert.deepEqual(asked[1][1], { allowParameters: true }, 'with the field: parameters');
});

test('readable values of special fields', () => {
  assert.equal(describeFilterForm({ groups: [{ children: [{ label: 'Name' }, { label: 'Year' }] }] }), '2 inputs: Name, Year');
  assert.equal(describeRules([{ name: 'People' }, { name: 'Places' }], dbdefs), 'People; Places');
  assert.equal(describeColumns([{}, {}, {}]), '3 columns');
  assert.equal(describeSymbology({ color: '#f00', fillColor: '#0f0' }), 'line #f00, fill #0f0');
  assert.equal(describeSymbology({ symbol: { color: '#f00' }, thematic: [{}, {}] }), 'line #f00, 2 thematic maps');
  assert.equal(parseJson('not json'), null);
  assert.deepEqual(parseJson('[1]'), [1]);
});

test('geo, time and column fields: Edit opens the Query Source helpers; geo sets the output mode', async () => {
  const consts = { ...DBCONST, DT_GEO_FIELDS: 1161, DT_GEO_OUTPUTMODE: 1162, DT_TIMELINE_FIELDS: 1105, TRM_YES: 532, TRM_NO: 533 };
  const defs = { ...dbdefs, dbconst: (name) => consts[name] ?? null };
  const { host } = makeHost();
  const opened = [];
  host._openHelper = async (title, editor, getResult) => {
    opened.push([title, editor.constructor.name, editor.viewportOptions]);
    if (title === 'Geographic fields') return { ...getResult(), geoFields: ['10:28', '10:lt4:12:28'], geoOutputMode: 'features' };
    if (title === 'Time fields') return [{ field: '10:9' }];
    return [{ field: '10:1' }];
  };
  const specials = host.specialEditors(defs);
  assert.equal(specials[1161].list, true);
  assert.equal(specials[1105].list, true);
  assert.equal(specials[1162].hidden, true, 'output mode hidden: set by the Geo dialog');
  const values = { 12: 't:10', 1162: '533' };
  const context = { getValue: (dty) => values[dty] ?? null, setValue: (dty, value) => { values[dty] = value; }, hasField: () => true };
  assert.deepEqual(await specials[1161].edit('10:28', context), ['10:28', '10:lt4:12:28']);
  assert.equal(values[1162], '532', 'individual features: Yes');
  assert.deepEqual(await specials[1105].edit('', context), ['10:9']);
  assert.equal(await specials[1173].edit('', context), '[{"field":"10:1"}]');
  assert.deepEqual(opened.map((item) => item[0]), ['Geographic fields', 'Time fields', 'Column fields']);
  assert.equal(opened[0][2], false, 'geo dialog without extent and zoom options');
});

test('Quick editor: the geo dialog sets loading by extent and the zoom limits, not shown in the form (2026-12-19)', async () => {
  const consts = {
    ...DBCONST, DT_GEO_FIELDS: 1161, DT_GEO_OUTPUTMODE: 1162, DT_IS_LOADED_BY_EXTENT: 1164, DT_MINIMUM_ZOOM_LEVEL: 32,
    DT_MAXIMUM_ZOOM_LEVEL: 33, TRM_YES: 532, TRM_NO: 533
  };
  const { host } = makeHost();
  let next = {};
  const seen = [];
  host._openHelper = async (title, editor, getResult) => { seen.push([editor.viewportOptions, getResult()]); return { ...getResult(), ...next }; };
  const specials = host.specialEditors({ ...dbdefs, dbconst: (name) => consts[name] ?? null });
  const values = { 12: 't:10', 33: '9' };
  const context = {
    getValue: (dty) => values[dty] ?? null, setValue: (dty, value) => { values[dty] = value; }, hasField: () => true, isManaged: () => true
  };
  await specials[1161].edit('10:28', context);
  assert.equal(seen[0][0], true);
  assert.equal(seen[0][1].maxZoom, 9);
  assert.equal(1164 in values, false, 'nothing chosen, nothing stored');
  next = { dynamicRequests: true, minZoom: 3, maxZoom: null };
  await specials[1161].edit('10:28', context);
  assert.deepEqual([values[1164], values[32], values[33]], ['532', '3', '']);
  next = { dynamicRequests: false };
  await specials[1161].edit('10:28', context);
  assert.equal(values[1164], '533');
});

test('geo fields: the dialog also sets the network (2-1090), hidden in a Query Source (27q4 §24)', async () => {
  const consts = { ...DBCONST, DT_GEO_FIELDS: 1161, DT_GEO_OUTPUTMODE: 1162, TRM_YES: 532, TRM_NO: 533, RT_QUERY_SOURCE: 29 };
  const defs = { ...dbdefs, dbconst: (name) => consts[name] ?? null, localId: (table, code) => (code === '2-1090' ? 1090 : 0) };
  const { host } = makeHost();
  const network = { places: { transition: [], end: ['10:lt4:12:28'] }, connect: 'arc', symbology: {} };
  host._openHelper = async (title, editor, getResult) => ({ ...getResult(), network: editor.networkAvailable ? network : null });
  const specials = host.specialEditors(defs);
  assert.equal(specials[1090].hidden({ rectypeId: 29 }), true);
  assert.equal(specials[1090].hidden({ rectypeId: 100 }), false, 'a story element has its own popup');
  const values = { 12: 't:10' };
  const context = { getValue: (dty) => values[dty] ?? null, setValue: (dty, value) => { values[dty] = value; }, hasField: () => true };
  await specials[1161].edit('10:28', context);
  assert.deepEqual(JSON.parse(values[1090]), network);
  assert.match(specials[1161].describe('10:28', context), /network: Arc/);
  assert.equal(specials[1161].describeEmpty(context), 'network: Arc');
  assert.equal(specials[1161].rawText('10:28', context), '10:28\n10:lt4:12:28', 'Show raw: the paths only, no styles');
  assert.equal(specials[1161].rawText(null, context), '10:lt4:12:28');
  assert.equal(specials[1161].rawText('10:28', { ...context, getValue: () => null }), null, 'begin places only: the input itself');
  delete values[1090];
  await specials[1161].edit('10:28', { ...context, hasField: (dty) => dty !== 1090 });
  assert.equal(1090 in values, false, 'the record type has no field for it');
});

/** Host whose editor stays open until `close()`; `flashes`: the messages shown. */
function openEditors(host) {
  const opened = [];
  const closers = [];
  host.open = ({ onShown, ...target }) => new Promise((resolve) => {
    opened.push(target);
    onShown?.();
    closers.push(() => resolve({ saved: false, recordId: target.recordId || 0 }));
  });
  return { opened, closeAll: () => closers.forEach((close) => close()) };
}

/** The promises of the queue so far are done. */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

test('repeated clicks on Edit open one editor, for one record (2026-11-06)', async () => {
  const { host } = makeHost();
  const { opened, closeAll } = openEditors(host);
  const clicks = [host.editRecord(5), host.editRecord(5), host.editRecord(5), host.editRecord(6)];
  await settle();
  assert.deepEqual(opened.map((target) => target.recordId), [5, 6], 'one per record');
  closeAll();
  await Promise.all(clicks);
});

test('a record is free again after its editor closes (2026-11-06)', async () => {
  const { host } = makeHost();
  const { opened, closeAll } = openEditors(host);
  const first = host.editRecord(5);
  await settle();
  closeAll();
  await first;
  const second = host.editRecord(5);
  await settle();
  assert.equal(opened.length, 2);
  closeAll();
  await second;
});

test('repeated clicks on Add open one editor; after it is shown the type can be added again from it (2026-11-06)', async () => {
  const { host } = makeHost();
  const { opened, closeAll } = openEditors(host);
  host._who = async () => ({ id: 2 });
  const clicks = [host.addRecord(10), host.addRecord(10)];
  await settle();
  assert.equal(opened.length, 1, 'the repeated click');
  const nested = host.addRecord(10);
  await settle();
  assert.equal(opened.length, 2, 'a pointer field of the open editor adds a record of the same type');
  closeAll();
  await Promise.all([...clicks, nested]);
});

test('a failed open frees the record (2026-11-06)', async () => {
  const { host } = makeHost();
  let fail = true;
  host.open = async ({ recordId }) => {
    if (fail) throw new Error('no');
    return { saved: false, recordId };
  };
  await assert.rejects(host.editRecord(5), /no/);
  fail = false;
  assert.equal((await host.editRecord(5)).recordId, 5);
});

test('record manager of a child field: its Add record makes a child of the record (2026-11-20)', async () => {
  const host = new RecordEditorHost({
    apiClient: { get: async () => ({}), request: async () => ({}) },
    getDbDefs: () => dbdefs,
    ensureDbDefs: async () => dbdefs,
    getBridge: () => null,
    isLoggedIn: () => true
  });
  const calls = [];
  host.addRecord = async (rectypeId, options) => { calls.push([rectypeId, options]); return { saved: false }; };
  let recordId = 0;
  const options = await host._managerOptions({ recordTypes: [5], parentContext: () => ({ recordId, rectypeId: 10, fieldId: 20 }) });
  assert.equal('parentContext' in options, false);
  // the parent was saved after the manager was made: the context is read when a record is added
  recordId = 100;
  await options.addRecord(5);
  const plain = await host._managerOptions({ recordTypes: [5] });
  await plain.addRecord(5);
  assert.deepEqual(calls, [[5, { parentContext: { recordId: 100, rectypeId: 10, fieldId: 20 } }], [5, { parentContext: null }]]);
});

test('a new Query Source gets the default fields with its query; another record type replaces them (plan 43)', async () => {
  const consts = { ...DBCONST, DT_GEO_FIELDS: 1161, DT_TIMELINE_FIELDS: 1105 };
  const structures = { 10: [[134, 'resource'], [28, 'geo']], 11: [[135, 'resource']], 12: [[28, 'geo'], [9, 'date']] };
  const defs = {
    ...dbdefs, dbconst: (name) => consts[name] ?? null, localId: () => 0,
    fields: (rty) => (structures[rty] || []).map(([id, type]) => ({ id, type })),
    fieldGlobal: (id) => ([134, 135].includes(id) ? { targetTypes: [12] } : {})
  };
  const { host } = makeHost();
  host.options.sourceDefaults = () => ({ geo: { linked: true, types: [12] }, time: { linked: false, types: [] } });
  let query = [{ t: '10' }];
  host.options.editQuery = async () => ({ query, filterForm: null });
  const specials = host.specialEditors(defs);
  const values = {};
  const context = {
    rectypeId: 29, record: null, hasField: () => true,
    getValue: (dty) => ([values[dty]].flat().join('\n') || null), setValue: (dty, value) => { values[dty] = value; }
  };
  const edit = async () => { values[12] = await specials[12].edit(values[12] ?? '', context); };
  await edit();
  assert.deepEqual(values[1161], ['10:28', '10:lt134:12:28']);
  assert.equal(1105 in values, false, 'time fields are off');
  query = [{ t: '11' }];
  await edit();
  assert.deepEqual(values[1161], ['11:lt135:12:28']);
  values[1161] = ['11:5'];
  query = [{ t: '10' }];
  await edit();
  assert.deepEqual(values[1161], ['11:5'], 'selected by the user: kept');
  values[1161] = '';
  context.record = { rec_ID: '7' };
  await edit();
  assert.equal(values[1161], '', 'a saved source is not changed');
});
