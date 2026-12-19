/**
 * @file recordChanges.test.js
 * @brief Records changed in editors (plan 42): one list, its writers, the refresh calls of the modules.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { noteChanges, RecordChanges, resultDifference } from '../src/sync/RecordChanges.js';
import { RecordEditClient } from '../src/data/RecordEditClient.js';
import { RecordRelationStore } from '../src/data/relationStores.js';
import { isSameRun } from '../src/data/DataSource.js';
import { ModuleHandle } from '../src/sync/ModuleHandle.js';
import { SyncEngine } from '../src/sync/SyncEngine.js';
import { HostAdapter } from '../src/host/HostAdapter.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const list = (entries) => new Map(Object.entries(entries).map(([id, kind]) => [Number(id), kind]));

test('one entry per record', () => {
  const changes = new Map();
  noteChanges(changes, 'added', [1, 2]);
  noteChanges(changes, 'changed', [1, 3, 'x', 0]);
  noteChanges(changes, 'deleted', [2, 3]);
  assert.deepEqual([...changes], [[1, 'added'], [3, 'deleted']]);
});

test('one event after the last editor closes; without an editor after a short wait', async () => {
  const changes = new RecordChanges({ delay: 5 });
  const events = [];
  changes.addEventListener('recordschange', (event) => events.push(event.detail));
  changes.begin();
  changes.note('changed', [1]);
  changes.begin();
  changes.note('added', [2]);
  changes.end();
  await wait(20);
  assert.equal(events.length, 0, 'the first editor is still open');
  changes.end();
  await wait(20);
  assert.deepEqual(events, [{ changed: [1], added: [2], deleted: [] }]);

  changes.note('changed', [4]);
  changes.note('changed', [5]);
  await wait(20);
  assert.deepEqual(events.slice(1), [{ changed: [4, 5], added: [], deleted: [] }]);
  changes.begin();
  changes.end();
  await wait(20);
  assert.equal(events.length, 2, 'nothing was saved: no event');
  changes.note('changed', [6]);
  assert.deepEqual(changes.take().changed, [6]);
  await wait(20);
  assert.equal(events.length, 2, 'taken: not sent');
});

test('what changed in the list of records', () => {
  const difference = (options) => resultDifference({ shown: [], ...options });
  // 1 new record of the query, 1 of another type; record 5 edited out of the query
  assert.deepEqual(difference({ changes: list({ 1: 'added', 2: 'added', 5: 'changed' }), matching: [1], shown: [5], before: 10, total: 10 }),
    { added: 1, removed: 1 });
  assert.deepEqual(difference({ changes: list({ 5: 'changed' }), matching: [5], shown: [5], before: 10, total: 10 }), { added: 0, removed: 0 });
  assert.deepEqual(difference({ changes: list({ 5: 'changed' }), matching: [5], before: 10, total: 11 }), { added: 1, removed: 0 }, 'matches only now');
  assert.deepEqual(difference({ changes: list({ 5: 'deleted' }), matching: [], before: 10, total: 9 }), { added: 0, removed: 1 }, 'deleted on another page');
  assert.deepEqual(difference({ changes: list({ 5: 'deleted' }), matching: [], shown: [5], before: 10, total: 9 }), { added: 0, removed: 1 }, 'counted once');
  assert.deepEqual(difference({ changes: list({ 1: 'added' }), matching: [1] }), { added: 1, removed: 0 }, 'no totals');
  assert.deepEqual(difference({ changes: list({ 1: 'added' }), matching: null, before: 10, total: 11 }), { added: 1, removed: 0 }, 'ids not looked up');
});

test('RecordEditClient reports the written records, not files, system records and errors', async () => {
  const written = [];
  let fail = false;
  const apiClient = {
    onRecordsWritten: ({ kind, ids }) => written.push([kind, ids]),
    request: async (path, { method }) => {
      if (fail) throw new Error('refused');
      return method === 'DELETE' ? { deleted: ['7', '8'] } : { records: [{ rec_ID: path.endsWith('/0') || path.endsWith('duplicate') ? '99' : '7' }] };
    }
  };
  const client = new RecordEditClient({ apiClient });
  await client.insert({ rec_RecTypeID: 10 });
  await client.update({ rec_ID: 7 });
  await client.patch(7, {});
  await client.duplicate(7);
  await client.remove(7);
  await client.validate({ rec_ID: 7 });
  await client.load(7);
  assert.deepEqual(written, [['added', [99]], ['changed', [7]], ['changed', [7]], ['added', [99]], ['deleted', [7, 7, 8]]]);
  written.length = 0;
  await new RecordEditClient({ apiClient, domain: 'files' }).patch(7, {});
  await new RecordEditClient({ apiClient, domain: 'sys', type: 'tag' }).patch(7, {});
  fail = true;
  await assert.rejects(() => client.patch(7, {}));
  assert.deepEqual(written, []);
});

test('a relationship changes the records at both ends', async () => {
  const written = [];
  const store = new RecordRelationStore({
    apiClient: { onRecordsWritten: ({ kind, ids }) => written.push([kind, ids]) },
    dbdefs: {}, client: { remove: async () => {} }, field: {}, record: { id: 151 }
  });
  await store.remove({ relId: 900, other: { id: 152 } });
  assert.deepEqual(written, [['changed', [151, 152]]]);
});

test('the same source run again: reference, request and settings', () => {
  const source = (request, extra = {}) => ({ reference: { type: 'source', id: 7 }, title: 'A', request, ...extra });
  const base = source({ q: 't:10', rules: [] }, { presentation: { map: { geoFields: ['10:28'], other: null } }, meta: { count: 3 } });
  assert.equal(isSameRun(base, { ...source({ q: 't:10' }, { presentation: { map: { geoFields: ['10:28'] } } }), title: 'B' }), true);
  assert.equal(isSameRun(base, source({ q: 't:12' })), false);
  assert.equal(isSameRun(base, source({ q: 't:10', filter: { ids: '1' } }, { presentation: base.presentation })), false);
  assert.equal(isSameRun(base, source({ q: 't:10', rules: [{ query: 'linkedto' }] })), false);
  assert.equal(isSameRun(base, source({ q: 't:10' })), false, 'other geographic fields');
  assert.equal(isSameRun(null, base), false);
});

test('SyncEngine: the result goes to the modules that take it, changed records to all', async () => {
  const sync = new SyncEngine();
  const calls = [];
  const add = (id, extra) => sync.register(Object.assign(new EventTarget(), { id, type: id, setDataSource: async () => { calls.push([id, 'source']); }, ...extra }));
  const refresh = (id) => ({
    refreshResult: async () => { calls.push([id, 'result']); },
    refreshRecords: async (ids, options) => { calls.push([id, ids, options.result]); }
  });
  add('data', refresh('data'));
  add('map', refresh('map'));
  add('graph', { ...refresh('graph'), syncMode: 'none' });
  add('export', {});
  assert.equal(await sync.refreshResult(), null);
  await sync.setDataSource({ type: 'query', query: { q: 't:1' } });
  calls.length = 0;
  const source = await sync.refreshResult({ meta: { count: 4 }, dataModuleId: 'data' });
  assert.deepEqual(calls, [['data', 'result'], ['map', 'result'], ['export', 'source']]);
  assert.equal(source.meta.count, 4);
  assert.equal(sync.dataSource.meta.count, 4);
  calls.length = 0;
  await sync.refreshRecords([3, 3], { result: false });
  await sync.refreshRecords([]);
  assert.deepEqual(calls, [['data', [3], false], ['map', [3], false], ['graph', [3], false]]);
});

test('ModuleHandle: a module without the methods, and a replaced request', async () => {
  const handle = new ModuleHandle({ type: 'recordview', api: {} });
  assert.equal(await handle.refreshResult(), false);
  assert.deepEqual(await handle.refreshRecords([1]), []);
  handle.api = { refreshResult: async () => { throw new DOMException('newer', 'AbortError'); }, refreshRecords: async () => { throw new Error('failed'); } };
  assert.equal(await handle.refreshResult(), null);
  await assert.rejects(() => handle.refreshRecords([1]), /failed/);
});

test('the Refresh buttons: in Explorer, not on a published page or standalone', () => {
  const refreshes = (context) => HostAdapter.prototype.supportsRefresh.call({ bridge: context && { getHostContext: () => context } });
  assert.equal(refreshes({ name: 'heurist-explorer' }), true);
  assert.equal(refreshes({ name: 'heurist-explorer', published: true }), false);
  assert.equal(refreshes({ name: 'website' }), false);
  assert.equal(refreshes(null), false);
});
