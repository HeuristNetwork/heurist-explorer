/**
 * Tests of the record editing on website pages (plan 27n2): the provider of a page, the bridge methods of a module and
 * Add record of an action menu without Explorer.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { editingBridge, editorUrl, openEditor, pageEditing } = await import('../src/siteEditing.js');
const { onAction } = await import('../src/siteRuntime.js');

test('page editing (plan 27n2): the designer in the preview, a logged-in user on a published page, none for a guest', async () => {
  const edits = [];
  const designer = { editRecord: (id) => { edits.push(['edit', id]); return { saved: true }; }, addRecord: (type) => edits.push(['add', type]) };
  const preview = await pageEditing({ runtime: { design: true } }, { designer });
  await preview.editRecord('12');
  await preview.addRecord(10);
  assert.deepEqual(edits, [['edit', 12], ['add', 10]]);
  assert.equal(await pageEditing({ runtime: { design: true } }, {}), null, 'a preview without the designer hook');
  // published: one check of the user per page
  let asked = 0;
  const runtime = { database: 'db', baseUrl: 'http://h/heurist/' };
  const opened = [];
  const win = { open: (url) => { opened.push(url); return { closed: true }; } };
  const config = { runtime };
  const user = await pageEditing(config, { win, currentUser: async () => { asked += 1; return 2; } });
  assert.ok(user);
  assert.equal(await pageEditing(config, { currentUser: async () => { asked += 1; return 2; } }), user, 'once per page');
  assert.equal(asked, 1);
  assert.deepEqual(await user.editRecord(151), { saved: true }, 'ends when the editor tab is closed');
  assert.equal(opened[0], 'http://h/heurist/hclient/framecontent/recordEdit.php?db=db&recID=151');
  assert.equal(await pageEditing({ runtime: { ...runtime } }, { currentUser: async () => 0 }), null, 'a guest');
  assert.equal(editorUrl(runtime, { rec_rectype: '10' }), 'http://h/heurist/hclient/framecontent/recordEdit.php?db=db&rec_rectype=10');
  assert.deepEqual(await openEditor({ open: () => null }, 'x'), { saved: false }, 'a blocked new tab');
});

test('editing bridge (plan 27n2): the pen of a module, the records loaded again after an edit', async () => {
  assert.deepEqual(editingBridge(null, () => null), {});
  let refreshed = 0;
  const bridge = editingBridge({ editRecord: async () => ({ saved: true }), addRecord: async () => ({ saved: false }) },
    () => ({ refresh: () => { refreshed += 1; } }));
  assert.equal(bridge.canEditRecords(), true);
  assert.equal(bridge.canEditRecordType('RT_MAP_DOCUMENT'), false, 'not the system record types');
  await bridge.editRecord(5);
  assert.equal(refreshed, 1);
  await bridge.addRecord(10);
  assert.equal(refreshed, 1, 'not saved: no reload');
});

test('Add record of an action menu without Explorer (plan 27n2): the record editor, a note for a guest', async () => {
  const link = document.createElement('a');
  link.setAttribute('data-h-action', 'addRecord');
  link.setAttribute('data-h-target', '10');
  const event = { target: { closest: () => link }, preventDefault: () => {} };
  const added = [];
  onAction(event, { config: {}, pageEditing: async () => ({ addRecord: (type) => added.push(type) }) });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(added, [10]);
  const { HMsg } = await import('#shared/ui');
  const flashes = [];
  const flash = HMsg.showMsgFlash;
  HMsg.showMsgFlash = (text) => flashes.push(text);
  onAction(event, { config: {}, pageEditing: async () => null });
  await new Promise((resolve) => setTimeout(resolve, 0));
  HMsg.showMsgFlash = flash;
  assert.deepEqual(flashes, ['Log in to add a record']);
});
