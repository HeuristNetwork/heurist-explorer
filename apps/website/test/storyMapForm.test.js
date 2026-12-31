/**
 * @file storyMapForm.test.js
 * @brief The Story map element of the CMS designer: a single story has no fields of the topic (item 20, 2026-12-18).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();

const { openStoryMapForm } = await import('../src/designer/widgetForms.js');

test('a single story: the fields of the topic are hidden and not stored', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const results = [];
  const edit = openStoryMapForm({
    settings: { preset: 1, topic: 7, topicSelect: true, topicRange: 'any', topicFrom: 'm1', map: 'm1' },
    presets: [{ id: 1, title: 'Lives', topicType: 10 }, { id: 2, title: 'War', topicType: null, single: true }],
    maps: [{ id: 'm1', label: 'Map' }],
    modules: [{ id: 'm1', label: 'Map' }],
    apiClient: { get: async () => ({ records: [] }) },
    inline: { host, onResult: (value) => results.push(value) }
  });
  await flush();
  assert.equal('topicSelect' in edit.getValues(), true);
  await edit.setValue('preset', '2');
  await flush();
  const values = edit.getValues();
  for (const name of ['topicSelect', 'topicRange', 'topic', 'topicBySelection']) assert.equal(name in values, false, name);
  await new Promise((resolve) => setTimeout(resolve, 900));
  assert.deepEqual(results.at(-1), { preset: 2, map: 'm1' });
});

test('the story on the Timeline element: a band, the panel locked, a click selects the element (plan 44)', async () => {
  const { pageTimelineSync } = await import('../src/siteStoryMap.js');
  const calls = [];
  const events = new EventTarget();
  const api = {
    addEventListener: (...args) => events.addEventListener(...args),
    removeEventListener: (...args) => events.removeEventListener(...args),
    setControlsLocked: (value) => calls.push(['lock', value]),
    addLayer: async (layer) => calls.push(['add', layer.title, layer.fit]),
    removeLayer: async () => calls.push(['remove']),
    setSelection: async (ids) => calls.push(['select', ids])
  };
  const story = { source: { id: 1 }, elements: [{ id: 5 }, { id: 6 }] };
  const clicked = [];
  const click = () => events.dispatchEvent(new CustomEvent('heurist-timeline-selection-changed', { detail: { recordIds: [6] } }));
  const timeline = pageTimelineSync(async () => api, 't1', 'StoryMap: War', () => [story, { kind: 'element', element: { id: 5 } }],
    (ids) => clicked.push(ids));
  await flush();
  assert.deepEqual(calls, [['lock', true], ['add', 'StoryMap: War', true], ['select', [5]]]);
  click();
  assert.deepEqual(clicked, [[6]]);
  calls.length = 0;
  timeline.sync(null, null);
  await flush();
  assert.deepEqual(calls, [['lock', false], ['remove']]);
  timeline.destroy();
  click();
  assert.equal(clicked.length, 1);
});
