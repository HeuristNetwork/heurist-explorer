import test from 'node:test';
import assert from 'node:assert/strict';
import { MapApplication } from '../../src/core/MapApplication.js';

function createApplication() {
  const baseMapChanges = [];
  const mapEngine = {
    async setBaseMap(value) { baseMapChanges.push(value?.id ?? null); },
    async removeLayer() { return true; },
    async destroy() {},
    getCapabilities() { return {}; }
  };
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: {
      mapDocument: { id: null, title: 'Initial', layers: [], worldBaseMap: null },
      baseMaps: [
        { id: 'OpenStreetMap', title: 'OpenStreetMap', type: 'tile', url: 'osm' },
        { id: 'None', title: 'None', type: 'none' }
      ],
      readonly: true
    },
    mapEngine,
    host: { supportsEditing() { return false; } }
  });
  return { application, baseMapChanges };
}

test('MapDocument activation is mutually exclusive and unload restores default basemap', async () => {
  const { application, baseMapChanges } = createApplication();
  application.mapDocuments.set(1, { id: 1, title: 'One', loadState: 'available' });
  application.loadMapDocument = async () => ({ id: 1, title: 'One', layers: [], worldBaseMap: null });

  await application.activateMapDocument(1);
  assert.equal(application.getActiveMapDocument().id, 1);
  assert.equal(application.getActiveMapDocument().loadState, 'loaded');
  // A MapDocument without an explicit basemap now uses the configured initial/default basemap.
  assert.equal(baseMapChanges.at(-1), 'OpenStreetMap');

  await application.unloadMapDocument(1);
  assert.equal(application.getActiveMapDocument(), null);
  assert.equal(baseMapChanges.at(-1), 'OpenStreetMap');
});

test('stale MapDocument activation cannot become active', async () => {
  const { application } = createApplication();
  application.mapDocuments.set(1, { id: 1, title: 'One', loadState: 'available' });
  application.mapDocuments.set(2, { id: 2, title: 'Two', loadState: 'available' });
  const resolvers = new Map();
  application.loadMapDocument = (id) => new Promise((resolve) => resolvers.set(id, resolve));

  const first = application.activateMapDocument(1);
  const second = application.activateMapDocument(2);
  resolvers.get(2)({ id: 2, title: 'Two', layers: [], worldBaseMap: null });
  await second;
  resolvers.get(1)({ id: 1, title: 'One', layers: [], worldBaseMap: null });
  await assert.rejects(first, (error) => error.name === 'AbortError');
  assert.equal(application.getActiveMapDocument().id, 2);
});

test('stale deferred layer cannot attach after MapDocument switch cancellation', async () => {
  let resolveLayer;
  let addCount = 0;
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], readonly: true },
    mapEngine: {
      async addLayer() { addCount += 1; },
      async removeLayer() { return true; },
      getCapabilities() { return {}; }
    },
    host: { supportsEditing() { return false; } },
    layerLoaders: {
      load() {
        return new Promise((resolve) => { resolveLayer = resolve; });
      }
    }
  });

  const mapLayer = {
    id: 10,
    title: 'Slow layer',
    visible: false,
    source: { type: 'heurist-query' },
    style: {},
    options: {}
  };
  const reference = { id: 'map-layer-10', recordId: 10, order: 0 };
  application.registerDeferredLayer(mapLayer, reference);

  const pending = application.loadDeferredLayer(reference.id);
  application.cancelPendingLayerLoads('Document switched');
  resolveLayer({ id: reference.id, title: 'Slow layer', type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

  await assert.rejects(pending, (error) => error.name === 'AbortError');
  assert.equal(addCount, 0);
});

test('superseded MapDocument activation restores the previous radio state', async () => {
  const { application } = createApplication();
  application.mapDocuments.set(1, { id: 1, title: 'One', loadState: 'available', active: false, activating: false });
  application.mapDocuments.set(2, { id: 2, title: 'Two', loadState: 'available', active: false, activating: false });
  const resolvers = new Map();
  application.loadMapDocument = (id) => new Promise((resolve) => resolvers.set(id, resolve));

  const first = application.activateMapDocument(1);
  assert.equal(application.mapDocuments.get(1).loadState, 'loading');

  const second = application.activateMapDocument(2);
  assert.equal(application.mapDocuments.get(1).activating, false);
  assert.equal(application.mapDocuments.get(1).loadState, 'available');
  assert.equal(application.mapDocuments.get(2).loadState, 'loading');

  resolvers.get(2)({ id: 2, title: 'Two', layers: [], worldBaseMap: null });
  await second;
  resolvers.get(1)({ id: 1, title: 'One', layers: [], worldBaseMap: null });
  await assert.rejects(first, (error) => error.name === 'AbortError');
});

test('reload MapDocument enters loading state immediately', async () => {
  const { application } = createApplication();
  application.mapDocuments.set(1, { id: 1, title: 'One', loadState: 'loaded', active: true, activating: false });
  application.activeMapDocumentId = 1;
  application.config.mapDocument = { id: 1, title: 'One', layers: [], worldBaseMap: null };
  let resolveReload;
  application.loadMapDocument = () => new Promise((resolve) => { resolveReload = resolve; });

  const reload = application.reloadMapDocument(1);
  assert.equal(application.mapDocuments.get(1).activating, true);
  assert.equal(application.mapDocuments.get(1).loadState, 'loading');

  resolveReload({ id: 1, title: 'One', layers: [], worldBaseMap: null });
  await reload;
  assert.equal(application.mapDocuments.get(1).loadState, 'loaded');
});

test('MapDocument becomes active as soon as its environment is ready, before layers finish', async () => {
  const { application } = createApplication();
  application.mapDocuments.set(1, {
    id: 1, title: 'One', loadState: 'available', active: false, activating: false
  });

  let finishLayers;
  application.loadMapDocument = async (id, { onEnvironmentReady }) => {
    const document = { id, title: 'One', layers: [], worldBaseMap: null };
    await onEnvironmentReady(document, {});
    await new Promise((resolve) => { finishLayers = resolve; });
    return document;
  };

  const activation = application.activateMapDocument(1);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(application.getActiveMapDocument().id, 1);
  assert.equal(application.getActiveMapDocument().activating, true);
  assert.equal(application.getActiveMapDocument().loadState, 'loading');

  finishLayers();
  await activation;
  assert.equal(application.getActiveMapDocument().activating, false);
  assert.equal(application.getActiveMapDocument().loadState, 'loaded');
});

test('loadMapDocument applies the document environment before preparing layer data', async () => {
  const { application } = createApplication();
  application.config.apiBaseUrl = '/heurist/api';
  application.config.database = 'test_db';
  application.providers = {
    mapDocument: {
      async getById() {
        return {
          id: 1,
          title: 'One',
          layers: [{ id: 'layer-1', recordId: 10, order: 0 }],
          worldBaseMap: null,
          bounds: { west: 10, south: 20, east: 30, north: 40 }
        };
      }
    },
    mapLayer: {},
    queryGeoData: {}
  };
  application.mapDocuments.set(1, {
    id: 1, title: 'One', loadState: 'available', layerDefinitions: []
  });

  const order = [];
  application.beginMapEnvironment = async () => { order.push('environment'); };
  application.prepareReferencedLayers = async () => {
    order.push('layers');
    return [];
  };
  application.renderPreparedLayers = async () => { order.push('render'); };

  await application.loadMapDocument(1);
  assert.deepEqual(order, ['environment', 'layers', 'render']);
});

test('a new MapDocument environment keeps the drawing session (2026-12-08: the edited object was lost)', async () => {
  const calls = [];
  const snapshot = { options: { mode: 'full' }, geojson: { type: 'Point', coordinates: [1, 2] }, editing: true };
  const mapEngine = {
    saveDrawing() { calls.push('save'); return snapshot; },
    async restoreDrawing(value) { calls.push(['restore', value]); return true; },
    async destroy() { calls.push('destroy'); },
    getCapabilities() { return {}; }
  };
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], readonly: true },
    mapEngine,
    host: { supportsEditing() { return false; } }
  });
  application.initializeMapEngine = async () => { calls.push('init'); };
  application.applyInitialView = async () => {};
  application.applyDocumentZoomLimits = async () => {};
  await application.beginMapEnvironment({ id: 3, title: 'Three', layers: [] }, { initialView: {} });
  assert.deepEqual(calls, ['save', 'destroy', 'init', ['restore', snapshot]], 'saved before the old map goes, restored on the new one');

  // a failed restore does not fail the new map document
  calls.length = 0;
  mapEngine.restoreDrawing = async () => { throw new Error('no'); };
  const warn = console.warn;
  console.warn = () => {};
  await application.beginMapEnvironment({ id: 4, title: 'Four', layers: [] }, { initialView: {} });
  console.warn = warn;
  assert.equal(application.getActiveMapDocument?.()?.id ?? application.config.mapDocument.id, 4);
});

test('the clock button of the time filter is set again on the new map of another MapDocument (2026-12-16)', async () => {
  const calls = [];
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], readonly: true },
    mapEngine: {
      async initialize() { calls.push('initialize'); },
      async destroy() { calls.push('destroy'); },
      async addLayer() {},
      setTimeFilter(range) { return range ? 3 : 0; },
      setTimeFilterControl(state) { calls.push(state ? `clock ${state.active}` : 'no clock'); },
      getCapabilities() { return {}; }
    },
    host: { supportsEditing() { return false; } }
  });
  const environment = { initialView: { type: 'view', center: { latitude: 0, longitude: 0 }, zoom: 2 }, zoomLimits: {} };

  await application.initializeMapEngine(environment);
  assert.deepEqual(calls, ['initialize'], 'no range: no button');

  application.setTimeFilter({ start: '1900-01-01', end: '1999-12-31' });
  calls.length = 0;
  await application.beginMapEnvironment({ id: 2, title: 'Two', layers: [] }, environment);
  assert.deepEqual(calls, ['destroy', 'initialize', 'clock true']);
});

test('the filter by the timeline starts off and goes off with another MapDocument, not with a reload (2026-12-21)', async () => {
  let control = null;
  const application = new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], readonly: true },
    mapEngine: {
      async initialize() {},
      async destroy() {},
      setTimeFilter(range) { return range ? 3 : 0; },
      setTimeFilterControl(state) { control = state; },
      getCapabilities() { return {}; }
    },
    host: { supportsEditing() { return false; } }
  });
  const environment = { initialView: { type: 'view', center: { latitude: 0, longitude: 0 }, zoom: 2 }, zoomLimits: {} };
  const open = async (id) => {
    await application.beginMapEnvironment({ id, title: String(id), layers: [] }, environment);
    application.activeMapDocumentId = id;
  };
  const timeline = { source: 'timeline' };
  await open(1);

  assert.equal(application.setTimeFilter({ start: '1900-01-01', end: '1999-12-31' }, timeline), 0);
  assert.equal(control.active, false, 'the button is offered, not pressed');
  control.onToggle();
  assert.equal(control.active, true);
  assert.equal(application.setTimeFilter({ start: '1800-01-01', end: '1899-12-31' }, timeline), 3, 'follows the timeline');

  await open(1);
  assert.equal(control.active, true, 'a reload keeps it');
  await open(2);
  assert.equal(control.active, false);
  assert.equal(application.getTimeFilter().hidden, 0);

  // the filter of a story map applies at once and stays
  assert.equal(application.setTimeFilter({ start: '1700-01-01', end: '1799-12-31' }), 3);
  await open(3);
  assert.equal(control.active, true);
});

test('the filter by the timeline: permanent, off, and the own filter of a story map (plan 44)', async () => {
  let control = null;
  let applied = null;
  const create = (timeFilter) => new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], readonly: true, interaction: { timeFilter } },
    mapEngine: {
      async initialize() {},
      async destroy() {},
      setTimeFilter(range) { applied = range ? new Date(range.start).getUTCFullYear() : null; return range ? 3 : 0; },
      setTimeFilterControl(state) { control = state; },
      getCapabilities() { return {}; }
    },
    host: { supportsEditing() { return false; } }
  });
  const century = (year) => ({ start: `${year}-01-01`, end: `${year + 99}-12-31` });
  const timeline = { source: 'timeline' };

  const permanent = create('permanent');
  assert.equal(permanent.setTimeFilter(century(1900), timeline), 3, 'on from the start');
  permanent.switchOffTimeFilter();
  assert.equal(control.active, true, 'a new result does not switch it off');
  control.onToggle();
  permanent.setTimeFilter(century(1800), timeline);
  assert.equal(control.active, false, 'the visitor can');

  const off = create(false);
  assert.equal(off.setTimeFilter(century(1900), timeline), 0);
  assert.equal(control, null);

  // the story moves the timeline: its range does not replace the filter of the story element
  const story = create('reset');
  story.setTimeFilter(century(1900), timeline);
  assert.equal(applied, null);
  story.setTimeFilter(century(1700));
  assert.equal(applied, 1700);
  story.setTimeFilter(century(1600), timeline);
  assert.equal(applied, 1700, 'only remembered');
  assert.equal(control.active, true);
  story.setTimeFilter(null);
  assert.equal(control.active, false, 'the timeline is offered again, off as before');
  control.onToggle();
  assert.equal(applied, 1600);
  story.setTimeFilter(century(1700));
  story.setTimeFilter(null);
  assert.equal(applied, 1600, 'on as before the story');
  story.setTimeFilter(century(1700));
  story.switchOffTimeFilter();
  story.setTimeFilter(null);
  assert.equal(applied, null, 'a new search during the story');

  // the controls locked by a story map: no clock button, no filter by the timeline, only the one of the story
  control.onToggle();
  assert.equal(applied, 1600);
  assert.equal(story.setControlsLocked(true), true);
  assert.deepEqual([applied, control], [null, null]);
  story.setTimeFilter(century(1700));
  assert.deepEqual([applied, control], [1700, null]);
  story.setTimeFilter(null);
  story.setControlsLocked(false);
  assert.equal(applied, 1600);
  assert.equal(control.active, true);
});

test('refresh of the MapDocument list keeps the active document', async () => {
  const { application } = createApplication();
  let items = [{ id: 2, title: 'Two renamed' }, { id: 3, title: 'Three' }];
  application.providers = { mapDocumentList: { search: async () => ({ items }) } };
  application.loadMapDocument = async () => { throw new Error('must not be reloaded'); };
  application.mapDocuments.set(1, { id: 1, title: 'One', loadState: 'available', active: false });
  application.mapDocuments.set(2, { id: 2, title: 'Two', loadState: 'loaded', active: true });
  application.activeMapDocumentId = 2;

  await application.refreshMapDocuments();
  assert.deepEqual(application.getMapDocuments().filter((item) => item.persistent !== false).map((item) => item.id), [2, 3]);
  assert.equal(application.getActiveMapDocument().title, 'Two renamed');
  assert.equal(application.getActiveMapDocument().loadState, 'loaded');

  items = [{ id: 3, title: 'Three' }];
  await application.refreshMapDocuments();
  assert.equal(application.getActiveMapDocument().id, 2);
});

test('map editor: the active MapDocument is switched off and on without a reload', async () => {
  const { application } = createApplication();
  let loads = 0;
  application.loadMapDocument = async (id, { onEnvironmentReady } = {}) => {
    loads += 1;
    const document = { id, title: `Document ${id}`, layers: [], worldBaseMap: null };
    application.config.mapDocument = document;
    await onEnvironmentReady?.(document);
    return document;
  };
  for (const id of [1, 2]) application.mapDocuments.set(id, { id, title: String(id), loadState: 'available' });
  await application.activateMapDocument(1);
  application.mapDocuments.get(1).layerDefinitions = [
    { reference: { id: 'own' }, mapLayer: {} },
    { reference: { id: 'places' }, mapLayer: {}, runtimeAdded: true },
    { reference: { id: 'result' }, mapLayer: { options: { explorerWorkspace: true } }, runtimeAdded: true }
  ];

  await application.setMapDocumentHidden(true);
  assert.equal(application.isLayerSuppressed('own'), true);
  assert.equal(application.isLayerSuppressed('places'), false);
  assert.equal(application.isLayerSuppressed('result'), true, 'the Workspace is switched off with its layers');
  assert.equal(application.getActiveMapDocument().id, 1);

  await application.activateMapDocument(1);
  assert.equal(application.isMapDocumentHidden(), false);
  assert.equal(loads, 1);

  await application.setMapDocumentHidden(true);
  await application.activateMapDocument(2);
  assert.equal(application.isMapDocumentHidden(), false);
  assert.equal(loads, 2);

  // a document that does not open leaves the one before switched off
  await application.setMapDocumentHidden(true);
  application.loadMapDocument = async () => { throw new Error('failed'); };
  await assert.rejects(application.activateMapDocument(1));
  assert.equal(application.isMapDocumentHidden(), true);
});
