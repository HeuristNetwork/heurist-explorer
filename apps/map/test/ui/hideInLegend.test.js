import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { createLayerLegend } = await import('../../src/ui/legend/LegendRenderer.js');
const { LayerPanelItem } = await import('../../src/ui/LayerPanelItem.js');

/** Values of the radio buttons of a layer with these thematic maps. */
function offered(thematic) {
  const item = Object.create(LayerPanelItem.prototype);
  item.layer = { id: 'a', title: 'A', type: 'geojson', loadState: 'loaded', source: { type: 'heurist-query' }, style: { thematic } };
  item.api = {};
  const list = item.createThematicSelector();
  return list ? list.querySelectorAll('input').map((input) => input.value) : null;
}

test('Show in legend (2027-01-02): without it only the radio button, the ranges are not shown while the map is active', () => {
  assert.deepEqual(offered([{ title: 'A', showInLegend: true }, { title: 'B' }]), ['default', '0', '1']);
  const legend = (showInLegend, active) => createLayerLegend({
    loadState: 'loaded', geometryTypes: { point: true },
    style: { symbol: {}, thematic: [{ title: 'A', active, showInLegend, symbol: {}, fields: [{ title: 'F', ranges: [{ value: '1', symbol: {} }] }] }] }
  });
  assert.equal(legend(undefined, true), null);
  assert.ok(legend(true, true));
  assert.ok(legend(undefined, false), 'the default symbology is active: shown');
});

test('a field of a hidden thematic map in a joined one is not listed (story map, plan 44)', () => {
  const field = (title, hideInLegend) => ({ title, hideInLegend, ranges: [{ value: '1', symbol: {} }] });
  const legend = createLayerLegend({
    loadState: 'loaded', geometryTypes: { point: true },
    style: { symbol: {}, thematic: [{ title: 'Nation', active: true, showInLegend: true, symbol: {}, fields: [field('Movement', true), field('Nation')] }] }
  });
  assert.deepEqual(legend.querySelectorAll('.heurist-map-legend-field-title').map((node) => node.textContent), ['Nation']);
});

test('controls locked by a story map: visibility and thematic map disabled (plan 44)', () => {
  const layer = { id: 'a', title: 'A', type: 'geojson', loadState: 'loaded', visible: true, source: { type: 'heurist-query' },
    geometryTypes: { point: true }, style: { symbol: {}, thematic: [{ title: 'T', fields: [] }] } };
  const inputs = (locked) => new LayerPanelItem({ layer, api: { areControlsLocked: () => locked } }).element
    .querySelectorAll('input').map((input) => input.disabled === true);
  assert.deepEqual(inputs(false), [false, false, false]);
  assert.deepEqual(inputs(true), [true, true, true]);
});

/** A loaded layer with styles by role. */
const withRoles = (roleStyles, style = { symbol: {}, thematic: [] }) => ({
  id: 'a', title: 'A', type: 'geojson', loadState: 'loaded', visible: true, source: { type: 'heurist-query' },
  geometryTypes: { point: true, line: true }, style, roleStyles
});
const texts = (node, name) => node.querySelectorAll(`.${name}`).map((item) => item.textContent);

test('styles by role: a section each, the ranges only with Show in legend (27q4 §24.5)', () => {
  const theme = (showInLegend) => ({ symbol: {}, thematic: [{ active: true, showInLegend, symbol: {}, fields: [
    { title: 'Nation', ranges: [{ value: '1', symbol: { legendLabel: 'Franks' } }] }] }] });
  const items = (showInLegend) => [
    { roles: ['begin', 'end'], style: { symbol: { color: '#ff0000' }, thematic: [] }, geometryTypes: { point: true } },
    { roles: ['line'], style: theme(showInLegend), geometryTypes: { line: true } }
  ];
  const shown = createLayerLegend(withRoles({ items: items(true), layerGeometryTypes: { point: true } }));
  assert.deepEqual(texts(shown, 'heurist-map-legend-role-title'), ['Begin, End', 'Line']);
  assert.deepEqual(texts(shown, 'heurist-map-legend-field-title'), ['Nation']);
  assert.deepEqual(texts(shown, 'heurist-map-legend-label'), ['Franks']);
  assert.equal(shown.querySelectorAll('.heurist-map-legend-row').length, 3, 'the layer, begin / end, one range');

  const without = createLayerLegend(withRoles({ items: items(undefined), layerGeometryTypes: null }));
  assert.deepEqual(texts(without, 'heurist-map-legend-role-title'), ['Begin, End']);
  assert.equal(without.querySelectorAll('.heurist-map-legend-row').length, 1, 'the layer symbol is not on the map');
});

test('one style for all places and lines has no heading', () => {
  const legend = createLayerLegend(withRoles({ layerGeometryTypes: null, items: [
    { roles: ['begin', 'line'], style: { symbol: {}, thematic: [] }, geometryTypes: { point: true, line: true } }] }));
  assert.deepEqual(texts(legend, 'heurist-map-legend-role-title'), []);
  assert.equal(legend.querySelectorAll('.heurist-map-legend-row').length, 1);
});

test('thematic maps of the layer are disabled when nothing on the map uses its style', () => {
  const style = { symbol: {}, thematic: [{ title: 'T', fields: [] }] };
  const radios = (layerGeometryTypes) => new LayerPanelItem({ layer: withRoles({ items: [], layerGeometryTypes }, style), api: {} }).element
    .querySelectorAll('input').filter((input) => input.type === 'radio').map((input) => input.disabled === true);
  assert.deepEqual(radios(null), [true, true]);
  assert.deepEqual(radios({ point: true }), [false, false]);
});
