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

test('Hide in legend (2026-12-17): the radio button stays, the symbols are not shown while the map is active', () => {
  assert.deepEqual(offered([{ title: 'A', hideInLegend: true }, { title: 'B' }]), ['default', '0', '1']);
  const legend = (hideInLegend, active) => createLayerLegend({
    loadState: 'loaded', geometryTypes: { point: true },
    style: { symbol: {}, thematic: [{ title: 'A', active, hideInLegend, symbol: {}, fields: [{ title: 'F', ranges: [{ value: '1', symbol: {} }] }] }] }
  });
  assert.equal(legend(true, true), null);
  assert.ok(legend(false, true));
  assert.ok(legend(true, false), 'the default symbology is active: shown');
});

test('a field of a hidden thematic map in a joined one is not listed (story map, plan 44)', () => {
  const field = (title, hideInLegend) => ({ title, hideInLegend, ranges: [{ value: '1', symbol: {} }] });
  const legend = createLayerLegend({
    loadState: 'loaded', geometryTypes: { point: true },
    style: { symbol: {}, thematic: [{ title: 'Nation', active: true, symbol: {}, fields: [field('Movement', true), field('Nation')] }] }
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
