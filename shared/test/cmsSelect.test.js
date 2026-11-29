/**
 * On selection of website page modules (plan 27l1 §3.5-3.6): the stored action, the checks and the query it runs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cmsRecordsValid, cmsSelectAction } from '../src/site/cmsDocument.js';
import { cmsInstanceRecords, cmsSelectQuery } from '../src/site/cmsRecords.js';

const RULE = { query: { t: '5', 'lt:15': [] }, levels: [] };

test('cmsSelectAction: a query or rules with a level 1-4', () => {
  assert.deepEqual(cmsSelectAction({ query: [{ ids: '$SELECTED$' }] }), { query: [{ ids: '$SELECTED$' }] });
  assert.deepEqual(cmsSelectAction({ query: { ids: '$SELECTED$' } }), { query: [{ ids: '$SELECTED$' }] });
  assert.deepEqual(cmsSelectAction({ rules: [RULE] }), { rules: [RULE], level: 1 });
  assert.deepEqual(cmsSelectAction({ rules: [RULE], level: 4 }), { rules: [RULE], level: 4 });
  for (const bad of [null, [], {}, { query: [] }, { rules: [] }, { rules: [RULE], level: 5 }, { rules: [RULE], level: '2' }, { rules: ['x'] }]) {
    assert.equal(cmsSelectAction(bad), null, JSON.stringify(bad));
  }
});

test('cmsRecordsValid: every select:<id> needs its action', () => {
  assert.equal(cmsRecordsValid({ records: { from: ['select:a'], select: { a: { query: [{ ids: '$SELECTED$' }] } } } }), true);
  assert.equal(cmsRecordsValid({ records: { from: ['select:a'] } }), false);
  assert.equal(cmsRecordsValid({ records: { from: ['links'], select: { a: { rules: [] } } } }), false);
  assert.equal(cmsRecordsValid({ records: { from: ['links'], select: [] } }), false);
});

test('cmsInstanceRecords keeps only select tokens with an action; Explorer and crosstabs have none', () => {
  const instance = { type: 'data', records: { from: ['links', 'select:a', 'select:b'], select: { a: { rules: [RULE], level: 2 } } } };
  assert.deepEqual(cmsInstanceRecords(instance), { from: ['links', 'select:a'], selection: true, own: null, select: { a: { rules: [RULE], level: 2 } } });
  assert.deepEqual(cmsInstanceRecords({ type: 'explorer', records: instance.records }).select, {});
  assert.deepEqual(cmsInstanceRecords({ kind: 'widget', type: 'crosstabs', settings: { from: ['select:a', 'links'] } }).from, ['links']);
});

test('cmsSelectQuery: $SELECTED$ filled, rules from the selected ids; nothing without a selection', () => {
  assert.deepEqual(cmsSelectQuery({ query: [{ t: '10' }, { 'lf:15': { ids: '$SELECTED$' } }] }, [3, 4]), [{ t: '10' }, { 'lf:15': { ids: '3,4' } }]);
  assert.deepEqual(cmsSelectQuery({ rules: [RULE], level: 1 }, [3]), { t: '5', 'lt:15': [{ all: { ids: [3] } }] });
  assert.equal(cmsSelectQuery({ query: [{ ids: '$SELECTED$' }] }, []), null);
  assert.equal(cmsSelectQuery({ query: [{ ids: '$SELECTED$' }, { title: '$NAME$' }] }, [3]), null, 'another parameter has no value');
});
