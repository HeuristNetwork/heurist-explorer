/**
 * @file refresh.test.js
 * @brief Refresh of the shown page and of changed records (plan 42).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-data
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DataApplication } from '../../src/core/DataApplication.js';
import { normalizeDataConfigurationSettings } from '../../src/ui/config/dataConfigurationSchema.js';

/** Application with a fake engine that requests pages as the list does. */
async function create() {
  const loads = [];
  const calls = [];
  const state = { fail: false };
  const persistedSettings = normalizeDataConfigurationSettings({ config: { defaults: { viewMode: 'list' } } });
  const engine = {
    initialize: async () => {}, destroy: async () => {}, setSelection: async () => {}, setCollection: async () => {},
    setData: async () => { calls.push('data'); },
    refresh: async () => { calls.push('refresh'); await app._loadPage({ offset: 20, limit: 10 }); },
    updateRecords: (records) => calls.push(['update', records.map((record) => record.rec_Title)])
  };
  const app = new DataApplication({
    container: {}, engine, engineFactory: async () => engine,
    host: { initialize: async () => {}, supportsCollection: () => false },
    config: { engine: 'recordlist', persistedSettings, engineOptions: { pageLength: 10, interaction: {} }, source: { selection: [] } },
    loaders: {
      load: async (type, request) => {
        loads.push(request);
        if (state.fail) throw new Error('server');
        const only = request.query?.[0]?.ids;
        const ids = only ? only.split(',').map(Number) : [1, 2];
        return {
          querySource: { fields: request.fields || [], source: { query: request.query }, toJSON: () => ({}) },
          response: { records: ids.map((id) => ({ rec_ID: String(id), rec_Title: only ? `new ${id}` : `old ${id}` })), meta: {}, pagination: { total: 50 } }
        };
      }
    }
  });
  app.engineName = 'recordlist';
  await app.initialize();
  return { app, loads, calls, state };
}

test('Refresh: the engine requests its page again, counted again', async () => {
  const { app, loads, calls } = await create();
  await app.setQuery('t:10');
  await app._loadPage({ offset: 20, limit: 10 });
  assert.equal(loads.at(-1).countTotal, false, 'paging skips the count');
  calls.length = 0;
  await app.refresh();
  assert.deepEqual(calls, ['refresh'], 'no new result');
  assert.equal(loads.at(-1).offset, 20);
  assert.notEqual(loads.at(-1).countTotal, false);
});

test('Refresh after a failed load runs the query again', async () => {
  const { app, loads, calls, state } = await create();
  state.fail = true;
  await assert.rejects(() => app.setQuery('t:10'));
  state.fail = false;
  calls.length = 0;
  await app.refresh();
  assert.deepEqual(calls, ['data']);
  assert.equal(loads.at(-1).query, 't:10');
});

test('changed records: only the shown ones are read, in their place', async () => {
  const { app, loads, calls } = await create();
  await app.setQuery('t:10');
  const before = loads.length;
  assert.deepEqual(await app.refreshRecords([77]), []);
  assert.equal(loads.length, before, 'not shown: no request');
  calls.length = 0;
  assert.deepEqual(await app.refreshRecords([2, 77]), [2]);
  assert.deepEqual(loads.at(-1).query, [{ ids: '2' }]);
  assert.deepEqual(calls, [['update', ['new 2']]]);
  assert.deepEqual(app.response.records.map((record) => record.rec_Title), ['old 1', 'new 2']);
  assert.deepEqual(await app.refreshRecords([2], { result: false }), [], 'the result is loaded apart');
});

test('while the collection is shown: not the records of the result; the source run again shows the result', async () => {
  const { app, loads } = await create();
  await app.setQuery('t:10');
  app._setCollectionView({ load: app.activeLoad, dataSource: null, title: 'All' });
  assert.deepEqual(app.shownRecords([1]), [1]);
  assert.deepEqual(app.shownRecords([1], { levels: false }), []);
  await app.refreshResult();
  assert.equal(app.collectionView, null);
  assert.equal(loads.at(-1).query, 't:10');
});
