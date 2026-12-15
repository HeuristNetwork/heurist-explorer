/**
 * @file storyPlacesEditor.test.js
 * @brief Story places editor (plan 27q5): the places of an element read by role, and what Save writes — new Place
 *        records, changed locations, the fields of the element in the order of the lists, its own styles.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { StoryPlacesEditor } = await import('../src/tools/storymap/StoryPlacesEditor.js');

/** Element 7 (type 48): begin = pointer 134 to Place 12 (geo 28), transition = its own geo field 1201. */
const ELEMENT = {
  rec_ID: '7', rec_RecTypeID: '48', rec_Title: 'Campaign',
  details: {
    134: ['96', '97'],
    1201: [{ geo: { type: 'p', wkt: 'POINT(1 2)' } }],
    1090: ['{"connect":"arc"}']
  }
};

const PLACES = [
  { rec_ID: '96', rec_Title: 'Berlin', details: { 28: [{ geo: { wkt: 'POINT(13 52)' } }, { geo: { wkt: 'POINT(0 0)' } }] } },
  { rec_ID: '97', rec_Title: 'Paris', details: { 28: [{ geo: { wkt: 'POINT(2 48)' } }] } }
];

/** An editor without its dialog: fake reads and writes. */
function editor() {
  const writes = [];
  const service = {
    async get(path, query) {
      if (String(query.q) === 'ids:7') return { records: [ELEMENT] };
      if (String(query.q).startsWith('ids:96')) return { records: PLACES };
      return { records: [] };
    }
  };
  const dbdefs = {
    localId: (kind, code) => (code === '2-1090' ? 1090 : 0),
    field: (rty, dty) => (Number(rty) === 48 && Number(dty) === 1090 ? { id: 1090 } : null),
    dbconst: (name) => (name === 'DT_NAME' ? 1 : 0)
  };
  const settings = { map: { places: { begin: ['48:lt134:12:28'], transition: ['48:1201'], end: ['48:lt20:12:lt5:13:28'] } } };
  const instance = new StoryPlacesEditor({ apiClient: { request() {} }, dbdefs, service, settings, story: { elements: [] }, mountMap: async () => ({}) });
  instance.client = {
    async insert(record) { writes.push(['insert', record]); return { record: { rec_ID: '500' } }; },
    async patch(id, changes) { writes.push(['patch', id, changes]); return {}; }
  };
  return { instance, writes };
}

test('the places of an element by role: Place titles and locations, own geo values numbered, complex roles', async () => {
  const { instance } = editor();
  const state = await instance._loadState(7);
  assert.equal(state.ownField, 1090);
  assert.equal(state.own.connect, 'arc');
  assert.deepEqual(state.roles.begin.map((item) => [item.kind, item.placeId, item.label, item.wkt]),
    [['pointer', 96, 'Berlin', 'POINT(13 52)'], ['pointer', 97, 'Paris', 'POINT(2 48)']]);
  assert.deepEqual(state.roles.transition.map((item) => [item.kind, item.label, item.geometry.type]), [['geo', 'Place 1', 'Point']]);
  assert.equal(state.fields.end.complex, true);
});

test('Save: a new Place first, a moved Place keeps its other values, the fields in the order of the lists, own styles', async () => {
  const { instance, writes } = editor();
  const state = await instance._loadState(7);
  instance.state = state;
  // reorder: Paris before Berlin; Berlin moved; a new end-less begin place with a location; one without
  const [berlin, paris] = state.roles.begin;
  state.roles.begin = [paris, berlin];
  berlin.wkt = 'POINT(14 53)';
  berlin.changed = true;
  const field = state.fields.begin.fields[0];
  const added = instance._newItem('begin', field);
  added.wkt = 'POINT(5 5)';
  const empty = instance._newItem('begin', field);
  state.roles.begin.push(added, empty);
  state.dirtyFields.add(134);
  state.own.connect = 'path';
  state.ownChanged = true;
  state.dirty = true;

  const skipped = await instance._saveState(state);
  assert.equal(skipped, 1, 'the new place without a location is left out');
  assert.deepEqual(writes[0], ['patch', 96, { details: { 28: [{ geo: { wkt: 'POINT(14 53)' } }, { geo: { wkt: 'POINT(0 0)' } }] } }]);
  assert.equal(writes[1][0], 'insert');
  assert.equal(writes[1][1].rec_RecTypeID, 12);
  assert.match(writes[1][1].details[1][0], /^Begin for story Campaign$/);
  assert.deepEqual(writes[1][1].details[28], [{ geo: { wkt: 'POINT(5 5)' } }]);
  assert.deepEqual(writes[2], ['patch', 7, { details: { 134: ['97', '96', '500'], 1090: ['{"connect":"path"}'] } }]);
  assert.equal(state.dirty, false);
});
