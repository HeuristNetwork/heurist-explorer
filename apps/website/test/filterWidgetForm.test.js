/**
 * @file filterWidgetForm.test.js
 * @brief The Filter element of the CMS designer (plan 27l §3, 21a review): the button *Query Source manager* reads the
 *        filters again for *Available filters* and *Active on start*.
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

const { openFilterWidgetForm } = await import('../src/designer/widgetForms.js');

test('Query Source manager: both lists get the filters read again; not public ones disabled', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const first = [{ kind: 'source', id: 1, label: 'One', value: 'source:1' }];
  const fresh = [...first, { kind: 'source', id: 2, label: 'Two', value: 'source:2' }];
  let asked = 0;
  const edit = openFilterWidgetForm({
    settings: { items: [{ kind: 'source', id: 1, title: 'One' }] },
    choices: first,
    privateChoices: [{ kind: 'source', id: 3, label: 'Three', value: 'source:3' }],
    onManageSources: async () => { asked += 1; return { choices: fresh, privateChoices: [{ kind: 'source', id: 4, label: 'Four' }] }; },
    inline: { host, onResult: () => {} }
  });
  // a query source that is not public: listed, disabled, marked
  const three = edit.getField('items').terms.find((term) => term.id === 'source:3');
  assert.equal(three.disabled, true);
  assert.deepEqual(three.marks, ['not public']);
  const button = host.querySelector('.h-cms-manage-sources')?.querySelector('button');
  assert.ok(button, 'the button under Available filters');
  button.click();
  for (let i = 0; i < 5; i += 1) await flush();
  assert.equal(asked, 1);
  const ids = (name) => edit.getField(name).terms.map((term) => term.id);
  assert.deepEqual(ids('items'), ['source:1', 'source:2', 'source:4']);
  assert.deepEqual(ids('active'), ['source:1', 'source:2', 'source:4']);
  // the marks and disabled stay after updateField
  const four = edit.getField('active').terms.find((term) => term.id === 'source:4');
  assert.equal(four.disabled, true);
  assert.deepEqual(four.marks, ['not public']);
});

test('a workspace instead of the own list (plan 21b)', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const results = [];
  const edit = openFilterWidgetForm({
    settings: { preset: 8 },
    workspaces: [{ id: 8, title: 'Towns', public: true }, { id: 9, title: 'Mine', public: false }],
    onManageSources: async () => null,
    onEditWorkspace: async () => 10,
    readWorkspaces: async () => [{ id: 8, title: 'Towns', public: true }, { id: 10, title: 'New', public: true }],
    inline: { host, onResult: (result) => results.push(result) }
  });
  assert.equal(edit.getValues().from, 'workspace');
  assert.equal(edit.validate().length, 0, 'the own list is not asked for');
  assert.deepEqual(edit.getField('preset').terms.map((term) => [term.id, term.disabled === true]), [['8', false], ['9', true]]);
  assert.equal(host.querySelector('.h-cms-manage-sources').hidden, true);
  const buttons = host.querySelector('.h-cms-workspace-buttons');
  assert.equal(buttons.hidden, false);
  [...buttons.querySelectorAll('button')].find((button) => button.textContent.includes('New workspace')).click();
  for (let i = 0; i < 5; i += 1) await flush();
  assert.equal(edit.getValues().preset, '10');
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.deepEqual(results.at(-1), { preset: 10 });
});
