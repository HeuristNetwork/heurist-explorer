import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { normalizeMapLayer } = await import('../../src/core/MapLayer.js');
const { MapApplication } = await import('../../src/core/MapApplication.js');
const { LayerPanel, isLayerLeftOut } = await import('../../src/ui/LayerPanel.js');
const { LayerPanelItem } = await import('../../src/ui/LayerPanelItem.js');

/** Map application with a settable zoom; `events` gets the dispatched layer state changes. */
function makeApp() {
  const view = { zoom: 5, center: { latitude: 0, longitude: 0 } };
  const app = new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], dynamicDocument: { enabled: false } },
    mapEngine: { getViewState: () => view, distanceKmToZoom: (km) => (km === 1000 ? 4 : 8) },
    host: {}
  });
  const events = [];
  app.dispatch = (name, detail) => { if (name === 'heurist-map-layer-state-changed') events.push(detail.layer.id); };
  return { app, view, events };
}

const mapLayer = (legendVisibility) => normalizeMapLayer({
  id: 7, title: 'A', source: { type: 'heurist-query', query: 't:10' },
  options: { minimumZoomKm: 50, maximumZoomKm: 1000, legendVisibility }
});

test('legendVisibility keeps its three values only', () => {
  for (const value of ['disabled', 'hidden', 'never']) assert.equal(mapLayer(value).options.legendVisibility, value);
  assert.equal(mapLayer('other').options.legendVisibility, null);
  assert.equal(mapLayer(undefined).options.legendVisibility, null);
});

test('a layer not loaded yet knows that it is out of its zoom range; the legend is told only on a change', () => {
  const { app, view, events } = makeApp();
  app.registerDeferredLayer(mapLayer('disabled'), { id: 'a' });
  app.registerDeferredLayer(mapLayer(null), { id: 'b' });
  assert.equal(app.getLayer('a').outOfZoomRange, false);
  app.updateLegendZoomState();
  events.length = 0;

  view.zoom = 6;
  app.updateLegendZoomState();
  assert.deepEqual(events, [], 'still in range');
  view.zoom = 3;
  app.updateLegendZoomState();
  assert.deepEqual(events, ['a'], 'only the layer with Visibility in Legend');
  assert.deepEqual(app.getLayers().map((layer) => layer.outOfZoomRange), [true, true]);
  view.zoom = 2;
  app.updateLegendZoomState();
  assert.deepEqual(events, ['a']);
  view.zoom = 8;
  app.updateLegendZoomState();
  assert.deepEqual(events, ['a', 'a']);
  view.zoom = 9;
  assert.equal(app.getLayer('a').outOfZoomRange, true, 'zoomed in too far');
});

test('never and hidden out of range have no row', () => {
  const layer = (legendVisibility, outOfZoomRange) => ({ options: { legendVisibility }, outOfZoomRange });
  assert.equal(isLayerLeftOut(layer('never', false)), true);
  assert.equal(isLayerLeftOut(layer('hidden', true)), true);
  assert.equal(isLayerLeftOut(layer('hidden', false)), false);
  assert.equal(isLayerLeftOut(layer('disabled', true)), false);
  assert.equal(isLayerLeftOut(layer(null, true)), false);

  const container = document.createElement('div');
  new LayerPanel({ api: {}, container }).render([layer('never', false)]);
  assert.equal(container.children.length, 0, 'no "No layers" either');
});

test('disabled out of range: an icon instead of the checkbox, no thematic maps and no symbology buttons', () => {
  const row = (outOfZoomRange, loadState = 'loaded') => {
    const item = Object.create(LayerPanelItem.prototype);
    item.layer = {
      id: 'a', recordId: 7, title: 'A', loadState, visible: true, outOfZoomRange, options: { legendVisibility: 'disabled' },
      source: { type: 'heurist-query' }, style: { thematic: [{ title: 'T' }] }
    };
    item.api = {};
    item.symbologyEditingEnabled = true;
    return item;
  };
  const out = row(true);
  assert.equal(out.createStateControl().className, 'heurist-map-layer-status');
  assert.match(out.createStateControl().innerHTML, /fa-picture-in-picture/);
  assert.equal(out.createThematicSelector(), null);
  assert.equal(out.createSymbologyActions(), null);
  assert.match(row(true, 'loading').createStateControl().innerHTML, /spinner/);
  const inside = row(false);
  assert.equal(inside.createStateControl().type, 'checkbox');
  assert.ok(inside.createThematicSelector());
  assert.ok(inside.createSymbologyActions());
});

test('the popup template of a layer wins over the map settings; an empty one uses them', () => {
  const { app } = makeApp();
  const template = (popupTemplate) => {
    const layer = normalizeMapLayer({ id: 7, source: { type: 'heurist-query', query: 't:10' }, options: { popupTemplate } },
      { defaults: { popupTemplate: 'builtin' } });
    app.mapDocuments.set('d', { id: 'd', layerDefinitions: [{ reference: { id: 'a' }, mapLayer: layer }] });
    app.activeMapDocumentId = 'd';
    app.getLayerDefaults = () => ({ popupTemplate: 'builtin' });
    return app.currentPopupTemplate('a', null);
  };
  assert.equal(template('210054'), '210054');
  assert.equal(template('none'), 'none');
  assert.equal(template(null), 'builtin');
  assert.equal(template(''), 'builtin');
});
