/**
 * @file refreshLayer.test.js
 * @brief Map: load one layer again, the layers of changed records, the result (plan 42).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { MapApplication } from '../../src/core/MapApplication.js';

/** A map with the Workspace document; `loads`: the query of each request. `records`: the records of each query. */
function mapWith() {
  const loads = [];
  const calls = [];
  const records = { 't:1': [1, 2], 't:2': [2, 3] };
  const drawn = new Map();
  const state = { fail: false };
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: {
      mapDocument: {}, documents: { initiallyActive: 'dynamic' }, defaults: {}, interaction: { zoomToResult: true },
      dynamicDocument: { enabled: true, id: 'dynamic', layers: [] }, baseMaps: []
    },
    mapEngine: {
      async initialize() {}, setInteractionHandlers() {}, async destroy() {},
      async addLayer(definition) { drawn.set(definition.id, definition.data.ids); return { id: definition.id }; },
      async removeLayer(id) { calls.push(['remove', id]); drawn.delete(id); return true; },
      async setLayerVisibility() {}, async setBaseMap() {}, async setZoomLimits() {}, async setView() {},
      async setLayerOpacity(id, opacity) { calls.push(['opacity', opacity]); },
      async getLayerBounds() { return { west: 10, south: 10, east: 20, north: 20 }; },
      async fitBounds() { calls.push(['zoom']); },
      getFeatureIdsByRecord(id, recordId) { return drawn.get(id)?.includes(recordId) ? [`f${recordId}`] : []; },
      async setFeatureSelection(id, features) { calls.push(['select', features]); },
      getViewState() { return { zoom: 5, center: { latitude: 0, longitude: 0 }, bounds: { west: 0, south: 0, east: 1, north: 1 } }; }
    },
    host: { async initialize() {}, async destroy() {}, getHostContext() { return { name: 'heurist-explorer' }; } },
    providers: {},
    layerLoaders: {
      async load(mapLayer, { reference }) {
        loads.push(mapLayer.source.query);
        if (state.fail) throw new Error('server');
        return {
          id: reference.id, title: mapLayer.title, type: 'geojson', visible: true, selectable: true,
          data: { type: 'FeatureCollection', features: [], ids: [...records[mapLayer.source.query]] }, source: mapLayer.source, style: {},
          options: mapLayer.options, order: reference.order
        };
      }
    }
  });
  return { application, loads, calls, records, state };
}

const dataSource = (id, count = 1) => ({
  reference: { type: 'source', id, key: `source:${id}` }, title: `S${id}`, request: { q: `t:${id}` }, presentation: { map: {} }, meta: { count }
});

async function shownMap() {
  const map = mapWith();
  await map.application.setDynamicDataSources({ workspaceDataSources: [dataSource(2)] });
  await map.application.setDynamicDataSources({ currentDataSource: dataSource(1) });
  map.other = map.application.getLayers().find((layer) => layer.id !== 'current-results').id;
  map.loads.length = 0;
  map.calls.length = 0;
  return map;
}

test('the result with the same query is loaded again; opacity and selection stay, no zoom, other layers untouched', async () => {
  const { application, loads, calls } = await shownMap();
  await application.setLayerOpacity('current-results', 0.5);
  application.selectedFeatures.set('f2', 2);
  application.selectionLayerId = 'current-results';
  calls.length = 0;
  await application.refreshResult();
  assert.deepEqual(loads, ['t:1']);
  assert.deepEqual(calls, [['remove', 'current-results'], ['opacity', 0.5], ['select', ['f2']]]);
  assert.equal(application.getLayer('current-results').loadState, 'loaded');
});

test('a selected place of a life path stays selected after Refresh', async () => {
  const { application, calls } = await shownMap();
  application.mapEngine.getFeatureIdsByLinkedRecord = (id, recordId) => (id === 'current-results' && recordId === 900 ? ['f2'] : []);
  await application.setSelection([900]);
  calls.length = 0;
  await application.refreshResult();
  assert.deepEqual(calls.filter(([kind]) => kind === 'select'), [['select', ['f2']]]);
  assert.deepEqual(application.getSelection().features, [{ featureId: 'f2', recordId: 900 }]);
});

test('changed records: only the layers with a feature of them', async () => {
  const { application, loads } = await shownMap();
  assert.deepEqual(await application.refreshRecords([77]), []);
  assert.deepEqual(loads, []);
  await application.refreshRecords([3]);
  assert.deepEqual(loads, ['t:2']);
  loads.length = 0;
  await application.refreshRecords([2]);
  assert.deepEqual(loads.sort(), ['t:1', 't:2']);
  loads.length = 0;
  await application.refreshRecords([2], { result: false });
  assert.deepEqual(loads, ['t:2'], 'the result is loaded apart');
});

test('a hidden layer loads when it is switched on', async () => {
  const { application, loads, records, other } = await shownMap();
  await application.setLayerVisibility(other, false);
  await application.refreshRecords([3]);
  assert.deepEqual(loads, []);
  records['t:2'] = [2, 3, 4];
  await application.setLayerVisibility(other, true);
  assert.deepEqual(loads, ['t:2']);
  assert.deepEqual(application.shownRecords([4]), [4]);
});

test('a failed refresh: the old layer stays, its row shows the error, Retry loads it', async () => {
  const { application, calls, state } = await shownMap();
  state.fail = true;
  await assert.rejects(() => application.refreshLayer('current-results'));
  assert.deepEqual(calls, []);
  assert.equal(application.getLayer('current-results').loadState, 'error');
  assert.deepEqual(application.shownRecords([1]), [1]);
  state.fail = false;
  await application.refreshLayer('current-results');
  assert.equal(application.getLayer('current-results').loadState, 'loaded');
});

test('Refresh of a layer of a map document reads its record and Query Source again (2027-01-01)', async () => {
  const { application, loads } = mapWith();
  const definition = (query) => ({ id: 10, title: `Layer ${query}`, visible: true, selectable: true, source: { type: 'heurist-query', query },
    style: {}, timeline: { enabled: false, fields: [] }, options: {} });
  let query = 't:1';
  Object.assign(application.providers, { mapDocument: {}, queryGeoData: {} });
  Object.assign(application.config, { apiBaseUrl: '/api', database: 'test' });
  application.providers.mapLayer = { getById: async () => definition(query) };
  application.mapDocuments.set(5, { id: 5, kind: 'record', layerDefinitions: [] });
  application.activeMapDocumentId = 5;
  const reference = { id: 10, recordId: 10, order: 1, visible: true };
  const mapLayer = definition(query);
  application.mapDocuments.get(5).layerDefinitions.push({ mapLayer, reference });
  await application.renderRuntimeLayer({ ...(await application.createRuntimeLayer(mapLayer, reference)), recordId: 10 });
  loads.length = 0;

  query = 't:2';
  await application.refreshLayer(10);
  assert.deepEqual(loads, ['t:1'], 'changed records: only the data');
  application.layers.get(10).recordId = 10;
  await application.refreshLayer(10, { definition: true });
  assert.deepEqual(loads, ['t:1', 't:2']);

  // after an edit of the layer a refresh of the data keeps the new query
  query = 't:1';
  application.layers.get(10).recordId = 10;
  await application.reloadLayer(10);
  await application.refreshLayer(10);
  assert.deepEqual(loads.slice(2), ['t:1', 't:1']);
});
