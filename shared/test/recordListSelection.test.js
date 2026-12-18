/**
 * @file recordListSelection.test.js
 * @brief HRecordList: "Show selected" with a new result and with a selection made outside (item 21, 2026-12-18).
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { HRecordList } from '../src/widgets/record-list/HRecordList.js';

/** A list without its DOM; `renders` counts the drawings. */
function create() {
  const list = Object.create(HRecordList.prototype);
  Object.assign(list, { options: {}, records: [], selected: new Set([1]), showSelectionOnly: true, renders: 0 });
  list._render = () => { list.renders += 1; };
  list._applySelection = () => {};
  list._scrollSelectedIntoView = () => {};
  list._isSingleSelection = () => false;
  return list;
}

test('a new result switches Show selected off', async () => {
  const list = create();
  await list.setData({ querySource: null, records: [{ rec_ID: 3 }] });
  assert.equal(list.showSelectionOnly, false);
});

test('a page or the search of the list keeps Show selected', async () => {
  const list = create();
  list._setLoading = () => {};
  list.onDataRequest = async () => ({ records: [{ rec_ID: 3 }], recordsTotal: 1, recordsFiltered: 1 });
  await list._requestPage();
  assert.equal(list.showSelectionOnly, true);
});

test('Show selected follows a selection from outside; without a selection all records are shown', async () => {
  const list = create();
  await list.setSelection([1]);
  assert.equal(list.renders, 0, 'the same selection');
  await list.setSelection([2]);
  assert.equal(list.renders, 1);
  assert.equal(list.showSelectionOnly, true);
  await list.setSelection([]);
  assert.equal(list.renders, 2);
  assert.equal(list.showSelectionOnly, false);
});
