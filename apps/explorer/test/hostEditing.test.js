import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from '../../../shared/test/helpers/fakeDom.js';

const document = installFakeDom();
const { IframeModuleAdapter } = await import('../src/modules/IframeModuleAdapter.js');
const { DataSourceActions } = await import('../src/widgets/query-source/DataSourceActions.js');

test('the child bridge of an embedded module forwards canEditRecords (editRecord always exists)', () => {
  const bridge = (hostActions) => new IframeModuleAdapter({
    id: 'data-1', type: 'data', container: document.createElement('div'), url: 'x', hostActions
  })._createChildHostBridge();
  assert.equal(typeof bridge({}).editRecord, 'function');
  assert.equal(bridge({}).canEditRecords(), false, 'no outer check: cannot edit');
  assert.equal(bridge({ canEditRecords: () => false }).canEditRecords(), false);
  assert.equal(bridge({ canEditRecords: () => true }).canEditRecords(), true);
});

test('QSE actions: Save as Filter / Save as Source are hidden when the host cannot save', async () => {
  const render = (options) => {
    const actions = new DataSourceActions(options).attach(document.createElement('div')).render();
    actions.setDataSource({ request: { q: [{ t: '10' }] } });
    return actions;
  };
  const guest = render({ canSaveFilter: () => false, canSaveSource: () => false });
  await flush();
  assert.equal(guest._filter.hidden, true);
  assert.equal(guest._source.hidden, true);
  assert.equal(guest._workspace.hidden, false, 'workspace stays');
  const user = render({ canSaveFilter: () => true, canSaveSource: () => true });
  await flush();
  assert.equal(user._filter.hidden, false);
  assert.equal(user._source.hidden, false);
  const legacy = render({});
  await flush();
  assert.equal(legacy._source.hidden, false, 'without checks: shown as before');
});

test('Save selection as Query Source (2026-12-14): the bridge method only with the host action; the Quick editor gets the query', async () => {
  const bridge = (hostActions) => new IframeModuleAdapter({
    id: 'data-1', type: 'data', container: document.createElement('div'), url: 'x', hostActions
  })._createChildHostBridge();
  assert.equal('saveSelectionAsSource' in bridge({}), false);
  const calls = [];
  await bridge({ saveSelectionAsSource: (ids, options) => calls.push([ids, options]) }).saveSelectionAsSource([1, 2], { title: 'T' });
  assert.deepEqual(calls, [[[1, 2], { title: 'T' }]]);

  const { ExplorerApplication } = await import('../src/core/ExplorerApplication.js');
  const app = Object.create(ExplorerApplication.prototype);
  const quick = [];
  let refreshed = 0;
  app.canSaveSources = () => true;
  app._ensureDbDefs = async () => ({ dbconst: (code) => ({ DT_NAME: 1, DT_QUERY_STRING: 2 })[code] || 0 });
  app.recordEditing = { quickEditQuerySource: async (id, options) => { quick.push([id, options]); return { saved: true, recordId: 77 }; } };
  app._querySourcesChanged = async () => { refreshed += 1; };
  assert.deepEqual(await app.saveSelectionAsSource([5, '6', 5, 0], { title: 'Selected records (2)' }), { saved: true, recordId: 77 });
  assert.deepEqual(quick, [[0, { values: { 2: '[{"ids":"5,6"}]', 1: 'Selected records (2)' } }]]);
  assert.equal(refreshed, 1);
  // nothing to save, or no right to save: a message, no editor
  const { HMsg } = await import('#shared/ui');
  const showMsgErr = HMsg.showMsgErr;
  const messages = [];
  HMsg.showMsgErr = (text) => messages.push(text);
  try {
    assert.deepEqual(await app.saveSelectionAsSource([]), { saved: false, recordId: null });
    app.canSaveSources = () => false;
    assert.deepEqual(await app.saveSelectionAsSource([5]), { saved: false, recordId: null });
  } finally {
    HMsg.showMsgErr = showMsgErr;
  }
  assert.equal(quick.length, 1);
  assert.equal(messages.length, 2);
});
