/**
 * @file crosstabsCellClick.test.js
 * @brief Crosstabs pane, Cell click (2026-12-18): a crosstab of the current result does not count its own cell.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { CrosstabsTool } = await import('../src/tools/crosstabs/CrosstabsTool.js');

/** A pane with an open crosstab; `counted` the queries it counts. */
function toolWith({ sourceMode, query = null } = {}) {
  const counted = [];
  const calls = [];
  const tool = new CrosstabsTool({
    runtime: { apiBaseUrl: '/api', database: 'db' },
    getDataSource: () => ({ request: { q: [{ t: '10' }] } }),
    getSelection: () => [1],
    selectRecords: async (ids, options) => calls.push(['select', ids, options]),
    showRecords: async (q, title, options) => calls.push(['show', q, options])
  });
  tool.sourceMode = sourceMode;
  tool.preset = { id: 5, title: 'Test', query, settings: { fields: {} } };
  tool.crosstab = {};
  tool._refreshRecordTypes = async () => {};
  tool._apply = async () => { counted.push(sourceMode === 'current' ? tool._currentQuery() : 'own'); };
  return { tool, counted, calls };
}

test('Show data with Current result: the pane keeps its records, also with Refresh; another result is counted', async () => {
  const { tool, counted, calls } = toolWith({ sourceMode: 'current' });
  const cell = [{ t: '10' }, { 'f:20': '=414' }];
  await tool._showCell(cell, 'City');
  assert.deepEqual(calls, [['show', cell, { keepOut: true }]]);
  await tool.setDataSource({ request: { q: cell } });
  assert.deepEqual(counted, []);
  await tool._refresh();
  assert.deepEqual(counted, [[{ t: '10' }]]);
  await tool.setDataSource({ request: { q: [{ t: '12' }] } });
  assert.deepEqual(counted.at(-1), [{ t: '12' }]);
});

test('own query: the result goes on to the pane; a query with $SELECTED$ is not counted with its own selection', async () => {
  const own = toolWith({ sourceMode: 'own', query: [{ t: '10' }] });
  await own.tool._showCell([{ t: '12' }], '');
  await own.tool._selectCell([4]);
  assert.deepEqual(own.calls.map((call) => call[2].keepOut), [false, false]);
  const selected = toolWith({ sourceMode: 'own', query: [{ ids: '$SELECTED$' }] });
  await selected.tool._selectCell([4]);
  assert.equal(selected.calls[0][2].keepOut, true);
  assert.deepEqual(selected.tool.selection, [1]);
});
