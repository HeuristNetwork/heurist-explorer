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
