/**
 * @file zoomToResult.test.js
 * @brief Map option interaction.zoomToResult: zoom to the result of the current Query Source (2026-12-18).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { MapApplication } from '../../src/core/MapApplication.js';
import { normalizeMapConfigurationSettings } from '../../src/ui/config/mapConfigurationSchema.js';

const VIEW = { zoom: 5, center: { latitude: 0, longitude: 0 }, bounds: { west: 0, south: 0, east: 1, north: 1 } };

/** A map with the Workspace document; `zooms` the layers zoomed to, `loads` the query and extent of each request. */
function mapWith({ zoomToResult = true, host = 'heurist-explorer', partial = false } = {}) {
  const loads = [];
  const zooms = [];
  const views = [];
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: {
      mapDocument: {}, documents: { initiallyActive: 'dynamic' }, defaults: {}, interaction: { zoomToResult },
      dynamicDocument: { enabled: true, id: 'dynamic', layers: [] }, baseMaps: []
    },
    mapEngine: {
      async initialize() {}, setInteractionHandlers() {}, async destroy() {},
      async addLayer(definition) { return { id: definition.id }; },
      async removeLayer() { return true; },
      async setLayerVisibility() {}, async setLayerOpacity() {}, async setBaseMap() {}, async setZoomLimits() {},
      async setView() {},
      async getLayerBounds(id) { zooms.push(id); return { west: 10, south: 10, east: 20, north: 20 }; },
      async fitBounds(bounds) { views.push(bounds); },
      getViewState() { return VIEW; }
    },
    host: { async initialize() {}, async destroy() {}, getHostContext() { return { name: host }; } },
    providers: {},
    layerLoaders: {
      async load(mapLayer, { reference, viewport }) {
        loads.push([mapLayer.source.query, viewport]);
        return {
          id: reference.id, title: mapLayer.title, type: 'geojson', visible: true, selectable: true,
          data: { type: 'FeatureCollection', features: [] }, source: mapLayer.source, style: {},
          options: mapLayer.options, order: reference.order, resultMeta: { isPartial: partial }
        };
      }
    }
  });
  return { application, loads, zooms, views };
}

function dataSource(key, q, map = {}) {
  const [type, id] = key.split(':');
  return { reference: { type, id: Number(id), key }, title: key, request: { q }, presentation: { map }, meta: { count: 1 } };
}

test('a new or repeated result is zoomed to; without the option the view stays', async () => {
  const on = mapWith();
  await on.application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1') });
  await on.application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1') });
  assert.deepEqual(on.zooms, ['current-results', 'current-results']);
  assert.equal(on.views.length, 2);

  const off = mapWith({ zoomToResult: false });
  await off.application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1') });
  assert.equal(off.views.length, 0);
});

test('only the current Query Source: its Workspace layer, never the other layers', async () => {
  const { application, zooms } = mapWith();
  const workspace = dataSource('source:2', 't:2');
  await application.setDynamicDataSources({ workspaceDataSources: [workspace, dataSource('source:3', 't:3')] });
  assert.deepEqual(zooms, [], 'a change of the Workspace does not zoom');
  await application.setDynamicDataSources({ currentDataSource: workspace });
  const layer = application.getLayers().find((item) => item.options.dataSource?.reference.key === 'source:2');
  assert.deepEqual(zooms, [layer.id]);
});

test('a hidden layer and another map document are not zoomed to; opening the Workspace document is', async () => {
  const { application, zooms } = mapWith();
  await application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1') });
  await application.setLayerVisibility('current-results', false);
  await application.setDynamicDataSources({ currentDataSource: dataSource('query:2', 't:2') });
  assert.equal(zooms.length, 1);

  await application.setLayerVisibility('current-results', true);
  application.mapDocuments.set(42, { id: 42, layerDefinitions: [], active: true });
  application.activeMapDocumentId = 42;
  await application.setDynamicDataSources({ currentDataSource: dataSource('query:3', 't:3') });
  assert.equal(zooms.length, 1);
  await application.activateMapDocument('dynamic');
  assert.equal(zooms.length, 2);
});

test('a layer loaded by map extent is loaded once without the extent', async () => {
  const { application, loads, views } = mapWith();
  await application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1', { dynamicRequests: true }) });
  assert.deepEqual(loads, [['t:1', VIEW.bounds], ['t:1', null]]);
  assert.equal(views.length, 1);
  await application.refreshDynamicLayer();
  assert.equal(loads.length, 2, 'all features are loaded: no request for the new view');

  const part = mapWith({ partial: true });
  await part.application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1', { dynamicRequests: true }) });
  assert.equal(part.application.dynamicRequestKeys.has('current-results'), false);
  clearTimeout(part.application.dynamicRefreshTimer);
});

test('a website page (setQuery); the restored view is kept for its own result only', async () => {
  const { application, zooms } = mapWith({ host: 'website' });
  await application.setQuery('t:1');
  await application.setQuery('t:2');
  assert.equal(zooms.length, 2);

  const restored = mapWith();
  await restored.application.restoreMapState({ query: 't:1', extent: VIEW.bounds });
  await restored.application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1') });
  assert.deepEqual(restored.zooms, []);
  await restored.application.setDynamicDataSources({ currentDataSource: dataSource('query:1', 't:1') });
  assert.equal(restored.zooms.length, 1);
});

test('the option is kept by the configuration schema (default off)', () => {
  assert.equal(normalizeMapConfigurationSettings({}).options.interaction.zoomToResult, false);
  assert.equal(normalizeMapConfigurationSettings({ options: { interaction: { zoomToResult: true } } }).options.interaction.zoomToResult, true);
});
