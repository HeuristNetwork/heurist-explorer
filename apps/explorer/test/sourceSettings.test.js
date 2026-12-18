/**
 * Presentation settings of the current Query Source changed from the modules: Apply, Apply and Save (plan 21a §8).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { HMsg } = await import('#shared/ui');
const { normalizeDataSource } = await import('#shared/data/DataSource.js');
const { SyncEngine } = await import('#shared/sync/SyncEngine.js');
const { ExplorerApplication } = await import('../src/core/ExplorerApplication.js');
const { QuerySourceEditor } = await import('../src/widgets/query-source/QuerySourceEditor.js');
const { IframeModuleAdapter } = await import('../src/modules/IframeModuleAdapter.js');

const FIELDS = {
  DT_NAME: 1, DT_QUERY_STRING: 12, DT_EXPANSION_RULES: 1172, DT_FILTER_FORM: 1174, DT_GEO_FIELDS: 1169,
  DT_IS_LOADED_BY_EXTENT: 1164, DT_GEO_OUTPUTMODE: 1171, DT_MINIMUM_ZOOM_LEVEL: 32, DT_MAXIMUM_ZOOM_LEVEL: 33,
  DT_TIMELINE_FIELDS: 1105, DT_TABLE_FIELDS: 1170, TRM_YES: 5444, TRM_NO: 5442
};
const dbdefs = {
  fields: () => [], fieldGlobal: (id) => ({ name: `F${id}`, type: 'geo' }), dbconst: (name) => FIELDS[name] || 0,
  localId: () => 0, rectypeName: () => ''
};
const saved = (extra = {}) => normalizeDataSource({
  reference: { type: 'source', id: 7 }, title: 'People', request: { q: 't:10', rules: [] },
  presentation: { map: { geoFields: ['10:28'], geoOutputMode: 'records' }, timeline: { fields: ['10:9'] } }, ...extra
});

/** Explorer with a current source, its draft in the editor, and modules that record what they get. */
async function app(source, { canSave = true, patch = null } = {}) {
  const application = Object.create(ExplorerApplication.prototype);
  const calls = { modules: [], patch: [], history: [], errors: [] };
  application.config = {};
  application.sync = new SyncEngine();
  for (const type of ['data', 'graph', 'map', 'timeline']) {
    const module = new EventTarget();
    Object.assign(module, { id: type, type, setDataSource: async (value) => { calls.modules.push([type, value]); } });
    application.sync.register(module);
  }
  await application.sync.setDataSource(source);
  calls.modules.length = 0;
  const panel = new QuerySourceEditor({ dbdefs });
  panel.setDataSource(source);
  application.querySourcePanel = panel;
  application._ensureDbDefs = async () => dbdefs;
  application.canSaveSources = () => canSave;
  application.recordEditing = {
    symbology: {}, client: { patch: async (id, body) => { calls.patch.push([id, body.details]); return patch ? patch() : { record: { rec_ID: id } }; } }
  };
  application.history = { add: (value) => calls.history.push(value) };
  application.querySources = { load: async () => [] };
  HMsg.showMsgErr = (message) => calls.errors.push(message);
  HMsg.showMsgFlash = () => {};
  return { application, calls, panel };
}

/** Answer the next dialog: press a button by its label. */
function press(label, seen = []) {
  HMsg.closeMsgDlg = () => {};
  HMsg.showMsgDlg = (host, options) => {
    seen.push(...options.buttons);
    queueMicrotask(() => options.buttons.find((button) => button.label === label).onClick());
    return null;
  };
  return seen;
}

test('Apply: the draft and the module of that kind only', async () => {
  const { application, calls, panel } = await app(saved());
  await application.applySourceFields('map', { geoFields: ['10:lt134:12:28'], geoOutputMode: 'records' });
  assert.deepEqual(calls.modules.map(([type]) => type), ['map']);
  assert.deepEqual(calls.modules[0][1].presentation.map.geoFields, ['10:lt134:12:28']);
  assert.deepEqual(panel.getDraftDataSource().presentation.map.geoFields, ['10:lt134:12:28']);
  assert.equal(panel.isDirty(), true);
  assert.equal(calls.patch.length, 0);
});

test('Apply and Save: also the settings applied before, never the name, query or Filter Form', async () => {
  const { application, calls, panel } = await app(saved());
  await application.applySourceFields('map', { geoFields: ['a', 'b'], geoOutputMode: 'records' });
  const buttons = press('Apply and Save');
  assert.equal(await application.editSourceFields('timeline'), true);
  assert.deepEqual(buttons.map((button) => button.label), ['Apply', 'Apply and Save', 'Cancel']);
  assert.match(buttons[1].title, /^Update Source: Save query source with new presentation settings\. \(Query Source #7\)$/);
  assert.deepEqual(calls.patch, [[7, { 1105: ['10:9'], 1169: ['a', 'b'], 1164: ['5442'], 1171: ['5442'], 32: [], 33: [] }]]);
  assert.equal(panel.isDirty(), false);
  assert.deepEqual(calls.history[0].presentation.map.geoFields, ['a', 'b'], 'the next start opens the saved settings');
  assert.deepEqual(application._unsavedSettings(saved()), []);
});

test('a setting not changed here is not written: the copy from the history can be old', async () => {
  const { application, calls } = await app(saved());
  press('Apply and Save');
  await application.editSourceFields('timeline');
  assert.deepEqual(Object.keys(calls.patch[0][1]), ['1105']);
});

test('a query changed in the editor stays an unsaved change', async () => {
  const { application, panel } = await app(saved());
  panel.draft.request.q = 't:10 f:1:x';
  panel._markDirty();
  await application.applySourceFields('timeline', { fields: ['10:10'] });
  assert.equal(await application._saveSettings('timeline'), true);
  assert.equal(panel.isDirty(), true);
  assert.equal(panel.getDraftDataSource().request.q, 't:10 f:1:x');
});

test('a parameterized source: the draft keeps its query, the result too', async () => {
  const template = saved({ request: { q: 't:10 f:1:$X1$' } });
  const { application, calls, panel } = await app(saved());
  panel.setDataSource(template);
  await application.applySourceFields('map', { geoFields: ['a'] });
  assert.equal(panel.getDraftDataSource().request.q, 't:10 f:1:$X1$');
  assert.equal(calls.modules[0][1].request.q, 't:10');
});

test('no Apply and Save for a query that is not saved, or without the right to save', async () => {
  const query = normalizeDataSource({ reference: { type: 'query' }, request: { q: 't:10' } });
  for (const [source, canSave] of [[query, true], [saved(), false]]) {
    const { application, calls } = await app(source, { canSave });
    const buttons = press('Apply');
    assert.equal(await application.editSourceFields('timeline'), false, 'unchanged');
    assert.deepEqual(buttons.map((button) => button.label), ['Apply', 'Cancel']);
    assert.equal(calls.modules.length + calls.patch.length, 0);
  }
});

test('refused by the server: the message, the settings stay applied and unsaved', async () => {
  const { application, calls, panel } = await app(saved(), { patch: () => { throw new Error('No rights'); } });
  await application.applySourceFields('map', { geoFields: ['a'] });
  assert.equal(await application._saveSettings('map'), false);
  assert.deepEqual(calls.errors, ['No rights']);
  assert.equal(panel.isDirty(), true);
  assert.deepEqual(application._unsavedSettings(saved()), ['map']);
});

test('Show data with an older copy does not bring the old settings back', async () => {
  const { application } = await app(saved());
  await application.applySourceFields('map', { geoFields: ['a'] });
  const result = application._withCurrentSettings(saved({ presentation: { map: { geoFields: ['10:28'], network: {}, opacity: 0.5 } } }));
  assert.deepEqual(result.presentation.map, { geoFields: ['a'], opacity: 0.5 });
});

test('Update: the Quick editor gets the changed settings, all values of a list', async () => {
  const { application, panel } = await app(saved());
  const quick = [];
  application.recordEditing.quickEditQuerySource = async (id, options) => { quick.push([id, options.values]); return { saved: false }; };
  await application.applySourceFields('map', { geoFields: ['a', 'b'], minZoom: 3 });
  await application.editCurrentQuerySource(panel.getDraftDataSource());
  assert.deepEqual(quick, [[7, { 12: 't:10', 1174: '', 1169: ['a', 'b'], 1164: '5442', 1171: '5442', 32: '3', 33: '' }]]);
});

test('the rules dialog has Apply and Save too', async () => {
  const { application, calls } = await app(saved());
  const buttons = press('Apply and Save');
  await application.editDataSourceRules();
  assert.equal(buttons[1].label, 'Apply and Save');
  assert.deepEqual(calls.patch, [[7, { 1172: [] }]]);
});

test('column fields of the Table view: the main Data module only; Apply and Save writes them (2026-12-18)', async () => {
  const fields = [{ field: '10:1', title: 'Name' }];
  const { application, calls, panel } = await app(saved({ presentation: { data: { fields } } }));
  application.layout = { findCurrentResultDataModule: () => ({ id: 'data' }) };
  const other = Object.assign(new EventTarget(), { id: 'data2', type: 'data', setDataSource: async () => assert.fail('another Data module') });
  application.sync.register(other);

  press('Cancel');
  assert.equal(await application.editSourceFields('data'), false);
  press('Apply');
  assert.equal(await application.editSourceFields('data'), false, 'unchanged');
  assert.equal(calls.modules.length, 0);

  await application.applySourceFields('data', { fields: [{ field: '10:9' }] });
  assert.deepEqual(calls.modules.map(([type]) => type), ['data']);
  assert.deepEqual(calls.modules[0][1].presentation.data.fields, [{ field: '10:9' }]);
  assert.deepEqual(panel.getDraftDataSource().presentation.data.fields.map((item) => item.field), ['10:9']);
  assert.equal(calls.patch.length, 0);

  press('Apply and Save');
  assert.equal(await application.editSourceFields('data'), true);
  assert.deepEqual(Object.keys(calls.patch[0][1]), ['1170']);
  assert.equal(JSON.parse(calls.patch[0][1][1170][0])[0].field, '10:9');
  assert.equal(panel.isDirty(), false);

  application.canEditRules = () => true;
  assert.equal(application.canEditSourceFields('data', 'data'), true);
  assert.equal(application.canEditSourceFields('data', 'data2'), false);
  assert.equal(application.canEditSourceFields('map', 'map'), true);
});

test('the bridge of a module edits the settings of its own type', () => {
  const kinds = [];
  for (const type of ['map', 'timeline']) {
    const adapter = new IframeModuleAdapter({
      id: type, type, container: document.createElement('div'),
      hostActions: { editSourceFields: (kind) => kinds.push(kind), canEditSourceFields: () => true }
    });
    const bridge = adapter._createChildHostBridge();
    assert.equal(bridge.canEditSourceFields(), true);
    bridge.editSourceFields();
  }
  assert.deepEqual(kinds, ['map', 'timeline']);
});

test('saved in the Quick editor with the same query: the modules get the changed settings, no new search', async () => {
  const { application, calls, panel } = await app(saved());
  const record = saved({
    request: { q: 't:10', rules: [{ name: 'r', levels: [] }] },
    presentation: { map: { geoFields: ['new'], geoOutputMode: 'records' }, timeline: { fields: ['10:9'] }, data: { fields: ['1'] } }
  });
  const rules = [];
  application.sync.modules.get('graph').setRules = async (value) => rules.push(value);
  application.layout = { findCurrentResultDataModule: () => ({ id: 'data' }) };
  const searches = [];
  application.activateDataSource = async (source) => searches.push(source.request.q);
  application._querySourceSaved = async () => { panel.setDataSource(record); return record; };
  application.recordEditing.quickEditQuerySource = async () => ({ saved: true, recordId: 7 });

  await application.editCurrentQuerySource(panel.getDraftDataSource());
  assert.deepEqual(calls.modules.map(([type]) => type).sort(), ['data', 'map'], 'the time fields are the same');
  assert.deepEqual(rules, [[{ name: 'r', levels: [] }]]);
  assert.deepEqual(application.sync.dataSource.presentation.map.geoFields, ['new']);
  assert.deepEqual(application._unsavedSettings(saved()), []);
  assert.equal(searches.length, 0);

  // the pen of the list of Query Sources: the current one, another one
  calls.modules.length = 0;
  record.presentation.timeline = { fields: ['10:10'] };
  await application.quickEditQuerySource(8);
  assert.equal(calls.modules.length, 0);
  await application.quickEditQuerySource(7);
  assert.deepEqual(calls.modules.map(([type]) => type), ['timeline']);
  record.request.q = 't:12';
  application._querySourceSaved = async () => record;
  panel.setDataSource(saved());
  await application.quickEditQuerySource(7);
  assert.deepEqual(searches, ['t:12']);
});
