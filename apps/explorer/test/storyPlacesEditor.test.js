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
const { StoryPlacesEditor, storyPlaceFeatures } = await import('../src/tools/storymap/StoryPlacesEditor.js');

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

test('the whole story: places as features of their records, each once, large ones first; used as a place (review 1)', async () => {
  const point = { type: 'Point', coordinates: [1, 1] };
  const area = { type: 'Polygon', coordinates: [[[0, 0], [5, 0], [5, 5], [0, 0]]] };
  const rome = { id: 96, title: '<b>Rome</b>', rectype: 12 };
  const features = storyPlaceFeatures([
    { id: 1, title: 'One', rectype: 48, places: { begin: [point], end: [area] }, placeRecords: { begin: [rome], end: [{ id: 97, title: 'Gaul', rectype: 12 }] } },
    { id: 2, title: 'Two', rectype: 48, places: { begin: [point] }, placeRecords: { begin: [rome] } },
    { id: 3, title: 'Three', rectype: 48, places: {}, geo: [point] }
  ]);
  assert.deepEqual(features.map((item) => [item.properties.rec_ID, item.properties.rec_Title, item.properties.rec_RecTypeID]),
    [[97, 'Gaul', 12], [96, 'Rome', 12], [3, 'Three', 48]]);

  const { instance } = editor();
  instance.state = await instance._loadState(7);
  instance._renderLists = () => {};
  instance._selectItem = async () => {};
  instance._capture = async () => {};
  instance.layers.storyPlaces = { id: 'story' };
  instance.storyPlaces = new Map(features.map((item) => [item.id, item]));
  instance._clicked = { featureId: features[0].id };
  await instance._usePlace({ action: 'begin', recordId: 97, title: 'Gaul', layerId: 'story' });
  const added = instance.state.roles.begin.at(-1);
  assert.deepEqual([added.placeId, added.label, added.geometry.type], [97, 'Gaul', 'Polygon']);
});

test('the pen of a place: its record is edited, the title and the location are read again (review 1)', async () => {
  const { instance } = editor();
  const state = await instance._loadState(7);
  instance.state = state;
  instance.states.set(7, state);
  instance.host = {};
  instance._renderLists = () => {};
  instance._selectItem = async () => {};
  instance._capture = async () => {};
  const edited = [];
  instance.editRecord = async (id) => { edited.push(id); return { saved: true }; };
  instance.service.get = async () => ({ records: [{ rec_ID: '96', rec_Title: 'Bonn', details: { 28: [{ geo: { wkt: 'POINT(7 50)' } }] } }] });
  await instance._editPlace(state.roles.begin[0]);
  assert.deepEqual(edited, [96]);
  assert.deepEqual([state.roles.begin[0].label, state.roles.begin[0].wkt], ['Bonn', 'POINT(7 50)']);
  assert.equal(state.roles.begin[1].label, 'Paris', 'the other place as it was');
  assert.equal(state.dirty, false);
  assert.equal(instance.saved, true, 'the story is read again after the editor is closed');
});

test('neighbour places: read for the list by title, a picked one is selected on the map; the list follows the map (review 1)', async () => {
  const { instance } = editor();
  instance.state = await instance._loadState(7);
  const selected = [];
  instance._render();
  instance.map = {
    getViewState: () => ({ bounds: { west: 0, south: 0, east: 20, north: 60 } }),
    addLayer: async (definition) => { selected.push(['layer', definition.selectable, definition.options.aboveDrawing]); return { id: 'n1' }; },
    removeLayer: async () => {},
    selectRecord: async (layerId, id) => { selected.push([layerId, id]); }
  };
  const place = (id, title) => ({ geometry: { type: 'Point', coordinates: [id, id] }, properties: { rec_ID: String(id), rec_Title: title, rec_RecTypeID: '12' } });
  instance.service.get = async () => ({ features: [place(5, 'Trier'), place(6, 'Aachen')], meta: { totalRecords: 2 } });
  await instance._toggleNeighbours(true);
  assert.equal(instance.neighboursList.hidden, false);
  assert.deepEqual(instance.neighboursPicker.getItems().map((item) => item.label), ['Aachen', 'Trier']);
  instance.neighboursPicker.pick(instance.neighboursPicker.getItems()[0]);
  assert.deepEqual(selected, [['layer', true, true], ['n1', 6]]);
  instance._syncNeighbour({ layerId: 'n1', features: [{ featureId: '5', recordId: 5 }] });
  assert.equal(instance.neighboursPicker.getValue(), 5);
  instance._syncNeighbour(null);
  assert.equal(instance.neighboursPicker.getValue(), null);
  await instance._toggleNeighbours(false);
  assert.equal(instance.neighboursList.hidden, true);
  assert.equal(instance.layers.neighbours, null);
});
