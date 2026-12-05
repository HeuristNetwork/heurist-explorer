/**
 * @file zoomToSelectionOption.test.js
 * @brief Map option interaction.zoomToSelection: zoom to records selected in another module (2026-12-05).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { MapApplication } from '../../src/core/MapApplication.js';
import { normalizeMapConfigurationSettings } from '../../src/ui/config/mapConfigurationSchema.js';

/** A map with one loaded layer holding record 7; selectRecords records its zoom option. */
function mapWith(interaction) {
  const app = new MapApplication({
    container: { dispatchEvent() {} },
    config: { mapDocument: {}, baseMaps: [], dynamicDocument: { enabled: false }, interaction },
    mapEngine: { getFeatureIdsByRecord: (layerId, id) => (id === 7 ? ['f7'] : []) },
    host: {}
  });
  app.layers.set('a', { id: 'a', visible: true, selectable: true, loadState: 'loaded' });
  const zooms = [];
  app.selectRecords = async (layerId, ids, options) => { zooms.push(options.zoom); return null; };
  return { app, zooms };
}

test('an external selection zooms only with the option; the own zoom option stays separate', async () => {
  const on = mapWith({ zoomToSelection: true });
  await on.app.setSelection([7], { external: true });
  await on.app.setSelection([7]);
  assert.deepEqual(on.zooms, [true, false], 'external only');
  const off = mapWith({ zoomToSelection: false, zoomOnSelection: true });
  await off.app.setSelection([7], { external: true });
  assert.deepEqual(off.zooms, [false]);
});

test('the option is kept by the configuration schema (default off)', () => {
  assert.equal(normalizeMapConfigurationSettings({}).options.interaction.zoomToSelection, false);
  assert.equal(normalizeMapConfigurationSettings({ options: { interaction: { zoomToSelection: true } } }).options.interaction.zoomToSelection, true);
});
