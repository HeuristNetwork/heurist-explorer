/**
 * @file refreshButton.test.js
 * @brief The Refresh button in the actions of the Data panel (plan 42): before Help, in Explorer only.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-data
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { DataControlPanel } = await import('../../src/ui/DataControlPanel.js');

async function mount(supportsRefresh) {
  const calls = [];
  const container = document.createElement('div');
  document.createElement('div').append(container);
  const panel = new DataControlPanel({
    tableContainer: container, options: { runtimeMode: 'main' },
    api: Object.assign(new EventTarget(), {
      application: { host: { supportsRefresh: () => supportsRefresh } }, refresh: async () => { calls.push('refresh'); throw new Error('reported'); },
      getState: () => ({}), getCapabilities: () => ({}), getExpansionState: () => null
    })
  });
  await panel.mount();
  return { panel, calls };
}

test('Refresh is the first action, before Help', async () => {
  const { panel, calls } = await mount(true);
  assert.deepEqual([...panel.actions.children].slice(0, 2).map((button) => button.title), ['Refresh', 'Help']);
  assert.equal(panel.refreshButton.hidden, false);
  panel.refreshButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, ['refresh']);
});

test('no Refresh outside Explorer', async () => {
  const { panel } = await mount(false);
  assert.equal(panel.refreshButton.hidden, true);
});
