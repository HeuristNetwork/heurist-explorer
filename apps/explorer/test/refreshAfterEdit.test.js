/**
 * @file refreshAfterEdit.test.js
 * @brief Refresh after editing (plan 42): hidden modules, the same source run again, the notice.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { normalizeDataSource } = await import('#shared/data/DataSource.js');
const { RecordChanges } = await import('#shared/sync/RecordChanges.js');
const { SyncEngine } = await import('#shared/sync/SyncEngine.js');
const { ExplorerApplication } = await import('../src/core/ExplorerApplication.js');
const { RecordEditorHost } = await import('../src/core/RecordEditorHost.js');
const { IframeModuleAdapter } = await import('../src/modules/IframeModuleAdapter.js');
const { ExplorerRefreshNotice, refreshNoticeText } = await import('../src/ui/ExplorerRefreshNotice.js');

const source = (q, count = 10) => normalizeDataSource({ reference: { type: 'source', id: 7 }, title: 'People', request: { q }, meta: { count } });

/** A module adapter in a slot that can be hidden. */
function adapter(calls, type = 'map') {
  const slot = document.createElement('section');
  const state = { shown: true, collapsed: false };
  Object.defineProperty(slot, 'isConnected', { get: () => true });
  slot.getClientRects = () => (state.shown ? [{}] : []);
  slot.closest = () => (state.collapsed ? {} : null);
  const module = new IframeModuleAdapter({ id: type, type, container: slot, url: '' });
  module.api = {
    setDynamicDataSources: async () => { calls.push(['source']); },
    refreshResult: async () => { calls.push(['result']); },
    refreshRecords: async (ids, { result }) => { calls.push(['records', ids, result]); return ids; }
  };
  return { module, state };
}

async function withObserver(run) {
  const previous = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  try { await run(); } finally { globalThis.ResizeObserver = previous; }
}

test('a hidden module waits and refreshes once when it is shown', () => withObserver(async () => {
  const calls = [];
  const { module, state } = adapter(calls);
  module._bindChildEvents();
  await module.refreshRecords([1]);
  assert.deepEqual(calls, [['records', [1], true]]);
  calls.length = 0;

  state.shown = false;
  await module.refreshRecords([1]);
  await module.refreshRecords([1, 2]);
  await module._refreshShown();
  assert.deepEqual(calls, [], 'still hidden');
  state.shown = true;
  state.collapsed = true;
  await module._refreshShown();
  assert.deepEqual(calls, [], 'in a collapsed pane');
  state.collapsed = false;
  await module._refreshShown();
  await module._refreshShown();
  assert.deepEqual(calls, [['records', [1, 2], true]]);
  calls.length = 0;

  // the whole result waits: the records only for the other layers
  state.shown = false;
  await module.refreshRecords([3]);
  await module.refreshResult();
  state.shown = true;
  await module._refreshShown();
  assert.deepEqual(calls, [['result'], ['records', [3], false]]);
  await module.destroy();
}));

test('another DataSource removes a waiting refresh of the result', () => withObserver(async () => {
  const calls = [];
  const { module, state } = adapter(calls);
  module._bindChildEvents();
  await module.setDataSource(source('t:10'));
  state.shown = false;
  await module.refreshResult();
  await module.refreshRecords([4]);
  await module.setDataSource(source('t:12'));
  calls.length = 0;
  state.shown = true;
  await module._refreshShown();
  assert.deepEqual(calls, [['records', [4], false]]);
  await module.destroy();
}));

/** Explorer with fake modules; `server` answers the count and the look-up of records. */
async function explorer({ count = 10, matching = [], shown = [] } = {}) {
  const calls = [];
  const server = { count, matching, shown, requests: [] };
  const application = Object.create(ExplorerApplication.prototype);
  Object.assign(application, {
    config: {}, container: document.createElement('div'), resolvedRequests: new Map(), _dbDefs: {}, sync: new SyncEngine(),
    history: { add: () => {} },
    apiClient: {
      get: async (path, { query }) => {
        server.requests.push([path, query]);
        return path.endsWith('aggregate') ? { count: server.count } : { records: server.matching.map((id) => ({ rec_ID: String(id) })) };
      }
    }
  });
  const modules = ['data', 'map', 'graph'].map((type) => Object.assign(new EventTarget(), {
    id: type, type,
    setDataSource: async () => { calls.push([type, 'source']); },
    setSelection: async (ids) => { calls.push([type, 'selection', ids]); },
    refreshResult: async () => { calls.push([type, 'result']); },
    refreshRecords: async (ids, { result }) => { calls.push([type, ids, result]); },
    resultRecords: (ids) => ids.filter((id) => server.shown.includes(id))
  }));
  modules.forEach((module) => application.sync.register(module));
  application.layout = { findCurrentResultDataModule: () => modules[0], activateModule: () => {} };
  application._watchRecordChanges();
  application.recordChanges.delay = 0;
  await application.activateDataSource(source('t:10'));
  calls.length = 0;
  server.requests.length = 0;
  return { application, calls, server };
}

test('the same source run again refreshes every module; another one, or Show data of a module, is loaded as before', async () => {
  const { application, calls, server } = await explorer();
  server.count = 11;
  await application.activateDataSource(source('t:10'), { origin: 'query-source-editor' });
  assert.deepEqual(calls, [['data', 'result'], ['map', 'result'], ['graph', 'result']]);
  assert.equal(application.sync.dataSource.meta.count, 11, 'counted again');
  calls.length = 0;
  await application.activateDataSource(source('t:10'), { origin: 'map' });
  assert.deepEqual(calls, [['data', 'source'], ['graph', 'source']]);
  calls.length = 0;
  await application.activateDataSource(source('t:12'));
  assert.deepEqual(calls, [['data', 'source'], ['map', 'source'], ['graph', 'source']]);
});

test('edited records are refreshed without a question when the list is the same', async () => {
  const { application, calls } = await explorer({ matching: [5], shown: [5] });
  await application._recordsChanged({ changed: [5], added: [], deleted: [] });
  assert.deepEqual(calls, [['data', [5], true], ['map', [5], true], ['graph', [5], true]]);
  assert.equal(application.refreshNotice.element, null);
});

test('added, changed and deleted records: one notice with the numbers since the result was loaded', async () => {
  const { application, calls, server } = await explorer({ matching: [20], shown: [5, 6], count: 10 });
  await application.sync.setSelection([6, 7]);
  calls.length = 0;
  // 20 and 21 (another type) added, 5 left the query
  await application._recordsChanged({ changed: [5], added: [20, 21], deleted: [] });
  assert.equal(application.refreshNotice.text.textContent, '1 record added, 1 no longer in the result');
  const lookup = server.requests.find(([path]) => path === '/records')[1];
  assert.deepEqual([lookup.q, lookup.filter], ['t:10', { ids: '5,20,21' }]);

  calls.length = 0;
  server.count = 9;
  await application._recordsChanged({ changed: [], added: [], deleted: [6] });
  assert.equal(application.refreshNotice.text.textContent, '1 record added, 2 no longer in the result');
  assert.deepEqual(application.sync.selection, [7], 'a deleted record leaves the selection');
  assert.deepEqual(calls.filter(([, what]) => what !== 'selection'), [['data', [6], false], ['map', [6], false], ['graph', [6], false]]);

  calls.length = 0;
  await application.refreshResult();
  assert.deepEqual(calls, [['data', 'result'], ['map', 'result'], ['graph', 'result']]);
  assert.equal(application.refreshNotice.element, null);
  assert.equal(application.sync.dataSource.meta.count, 9);
  // the earlier changes are in the result now
  server.matching = [8];
  server.shown = [8];
  await application._recordsChanged({ changed: [8], added: [], deleted: [] });
  assert.equal(application.refreshNotice.element, null);
});

test('an old count of the record types list or the history is not compared with: one added record is one (B8)', async () => {
  const { application, server } = await explorer({ count: 16 });
  await application.activateDataSource(source('t:12', 10));
  assert.equal(application.sync.dataSource.meta.count, 16, 'counted when it is opened');
  server.count = 17;
  server.matching = [20];
  // one new record, saved three times
  const { recordChanges } = application;
  recordChanges.begin();
  recordChanges.note('added', [20]);
  recordChanges.note('changed', [20]);
  recordChanges.note('changed', [20]);
  await application._recordsChanged(recordChanges.take());
  assert.equal(application.refreshNotice.text.textContent, '1 record added');
});

test('Apply of the Query Source editor: the count of the shown result, or of the changed query (B8)', async () => {
  const { application, server } = await explorer({ count: 16 });
  application._noteChangedSettings = () => {};
  server.count = 20;
  await application._applyQuerySourceDraft(source('t:10', 10));
  assert.equal(application.sync.dataSource.meta.count, 16, 'the same query');
  await application._applyQuerySourceDraft(source('t:12', 10));
  assert.equal(application.sync.dataSource.meta.count, 20, 'another query');
});

test('a filter of the source is kept in the look-up; one in the old text format is not looked up', async () => {
  const { application, server } = await explorer();
  await application._matchingRecords({ q: 't:10', filter: { title: 'a' } }, [1]);
  assert.deepEqual(server.requests.at(-1)[1].filter, [{ title: 'a' }, { ids: '1' }]);
  assert.equal(await application._matchingRecords({ q: 't:10', filter: 'title:a' }, [1]), null);
  assert.deepEqual(await application._matchingRecords({ q: 't:10' }, []), []);
});

test('a published page collects nothing', () => {
  const application = Object.create(ExplorerApplication.prototype);
  Object.assign(application, { config: { published: true }, apiClient: {} });
  application._watchRecordChanges();
  assert.equal(application.recordChanges, undefined);
  assert.equal(application.apiClient.onRecordsWritten, undefined);
});

test('the legacy host editor reports the saved record', async () => {
  const changes = new RecordChanges();
  const bridge = { canEditRecords: () => true, editRecord: async (id) => ({ saved: id === 5, recordId: id }), addRecord: async () => ({ saved: true, recordId: 9 }) };
  const host = new RecordEditorHost({
    apiClient: { request: async () => ({}), get: async () => ({}) }, changes, getBridge: () => bridge, isLoggedIn: () => false,
    getDbDefs: () => null, ensureDbDefs: async () => null
  });
  await host.editRecord(5);
  await host.editRecord(6);
  await host.addRecord(10);
  assert.deepEqual(changes.take(), { changed: [5], added: [9], deleted: [] });
});

test('an editor that cannot be opened does not hold the refresh back', async () => {
  const changes = new RecordChanges();
  const host = new RecordEditorHost({
    apiClient: { request: async () => ({}), get: async () => ({}) }, changes, getBridge: () => null, isLoggedIn: () => true, getDbDefs: () => null
  });
  host._openDialog = async () => { throw new Error('no'); };
  await assert.rejects(() => host.open({ recordId: 1 }));
  assert.equal(changes._open, 0);
});

test('text and buttons of the notice', () => {
  assert.equal(refreshNoticeText({ added: 2 }), '2 records added');
  assert.equal(refreshNoticeText({ removed: 1 }), '1 record is no longer in the result');
  assert.equal(refreshNoticeText({ added: 0, removed: 0 }), '');
  const container = document.createElement('div');
  let refreshed = 0;
  const notice = new ExplorerRefreshNotice({ container, onRefresh: () => { refreshed += 1; } });
  notice.show({ added: 1, removed: 0 });
  notice.show({ added: 2, removed: 0 });
  assert.equal(container.children.length, 1, 'the same box');
  container.querySelector('.h-explorer-refresh-notice-refresh').dispatchEvent(new Event('click'));
  assert.equal(refreshed, 1);
  assert.equal(container.children.length, 0);
});
