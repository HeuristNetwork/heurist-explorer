/**
 * @file recordEditor.test.js
 * @brief HRecordEditor and HEditField with the fake DOM (plan 14 Phase 2).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from './helpers/fakeDom.js';

const document = installFakeDom();
// HCardinalLayout (Record summary pane, plan 18) uses Node
globalThis.Node ??= globalThis.HTMLElement;
const { HRecordEditor } = await import('../src/widgets/record-editor/HRecordEditor.js');
const { RecordEditError } = await import('../src/data/RecordEditClient.js');
const { createHInput } = await import('../src/widgets/form/inputs/createHInput.js');

const host = () => { const element = document.createElement('div'); document.body.append(element); return element; };

const STRUCTURE = {
  rty: 29,
  groups: [
    { id: 57, type: 'tabs', label: 'Description', help: '', children: [
      { dty: 1, type: 'freetext', label: 'Title', help: '', req: 'required', max: 1, default: '', multilang: true },
      { dty: 12, type: 'blocktext', label: 'Query', help: '', req: 'required', max: 1, default: '', height: 3 }
    ] },
    { id: 58, type: 'tabs', label: 'Map', help: '', children: [
      { dty: 1105, type: 'freetext', label: 'Date fields', help: '', req: 'optional', max: 0, default: '' },
      { dty: 32, type: 'integer', label: 'Min zoom', help: '', req: 'recommended', max: 1, default: '' }
    ] }
  ]
};

const RECORD = {
  rec_ID: '7', rec_RecTypeID: '29', rec_Title: 'Main', rec_OwnerUGrpID: '2', rec_NonOwnerVisibility: 'viewable',
  rec_NonOwnerVisibilityGroups: [], rec_EditGroups: ['4'], rec_Modified: '2026-10-12 10:00:00',
  details: { 1: ['Main', 'fre:Principal'], 12: ['t:10'], 1105: ['9', '10'] }
};

const dbdefs = {
  dbconst: (name) => ({ RT_QUERY_SOURCE: 29, DT_NAME: 1 })[name] ?? null,
  rectypeName: () => 'Query Data Source',
  groups: () => [{ id: 4, name: 'Editors', role: 'member' }],
  users: () => [{ id: 2, name: 'Owner' }],
  userGroupName: (id) => ({ 2: 'Owner', 4: 'Editors' })[id] || '',
  currentUserId: () => 2,
  languages: () => ['ENG', 'FRE']
};

/** Editor over a fake client and structure provider. */
async function openEditor({ record = RECORD, update = null, insert = null, recordId = 7, rectypeId = null, specialEditors = undefined, options = {} } = {}) {
  const calls = [];
  const client = {
    async load() { return { record: structuredClone(record), meta: {} }; },
    async update(body, options) { calls.push(['update', body, options]); return update ? update(body, options) : { record: { ...body, rec_Title: 'Main' }, issues: [] }; },
    async insert(body) { calls.push(['insert', body]); return insert ? insert(body) : { record: { ...body, rec_ID: '8', rec_Title: 'New' }, issues: [] }; }
  };
  const structureProvider = { async editStructure() { return STRUCTURE; } };
  const element = host();
  const editor = new HRecordEditor().attach(element, {
    apiClient: { get: async () => ({ records: [] }), request: async () => ({}) },
    dbdefs, client, structureProvider, recordId, rectypeId, specialEditors, ...options
  });
  await editor.open();
  return { editor, element, calls };
}

const parentDefs = {
  ...dbdefs,
  isChildRectype: () => true,
  parentLinks: () => [{ parentRectypeId: 10, fieldId: 20, childRectypeId: 29 }],
  dbconst: (name) => (name === 'DT_PARENT_ENTITY' ? 247 : dbdefs.dbconst(name))
};

test('a new record takes the first values given by the host', async () => {
  const { editor } = await openEditor({ recordId: 0, rectypeId: 29, options: { values: { 1: 'Given' } } });
  assert.deepEqual(editor.editForm.getValue('1'), ['Given']);
});

test('a host structure (the Quick editor) also takes the first values of a new record (2026-12-14)', async () => {
  const { editor } = await openEditor({ recordId: 0, rectypeId: 29, options: {
    structure: async () => STRUCTURE, values: { 1: '[{"ids":"5,6"}]' }
  } });
  assert.deepEqual(editor.editForm.getValue('1'), ['[{"ids":"5,6"}]']);
});

test('a saved record takes the changes given by the host; equal values change nothing (2026-12-14)', async () => {
  const { editor } = await openEditor({ options: { structure: async () => STRUCTURE, changes: { 12: '[{"t":"12"}]' } } });
  assert.equal(editor.editForm.getValue('12'), '[{"t":"12"}]');
  assert.equal(editor.isDirty(), true);
  assert.equal(editor.saveButton.disabled, false, 'the changes can be saved at once');
  await editor.destroy();
  const same = await openEditor({ options: { structure: async () => STRUCTURE, changes: { 12: 't:10', 32: '' } } });
  assert.equal(same.editor.editForm.getValue('12'), 't:10');
  assert.equal(same.editor.isDirty(), false);
  await same.editor.destroy();
});

test('focusField: the field is focused, its value selected with selectFocused (2026-12-14)', async () => {
  const { HEditField } = await import('../src/widgets/edit-form/HEditField.js');
  const focus = HEditField.prototype.focus;
  const calls = [];
  HEditField.prototype.focus = function (options) { calls.push([this.field?.name ?? this.options?.field?.name, options]); };
  try {
    const { editor } = await openEditor({ recordId: 0, rectypeId: 29, options: {
      structure: async () => STRUCTURE, values: { 1: 'Query Source' }, focusField: 1, selectFocused: true
    } });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0][1], { select: true });
    await editor.destroy();
  } finally {
    HEditField.prototype.focus = focus;
  }
});

test('virtual parent is the first field, read only, and absent from the save body', async () => {
  const { editor } = await openEditor({ options: {
    dbdefs: parentDefs,
    apiClient: { request: async () => ({}), get: async () => ({ records: [
      { rec_ID: '100', rec_RecTypeID: '10', rec_Title: 'Parent A' },
      { rec_ID: '101', rec_RecTypeID: '10', rec_Title: 'Parent B' }
    ] }) }
  } });
  const field = editor.editForm.getField('_parent');
  assert.equal(editor.structure.groups[0].children[0].name, '_parent');
  assert.equal(field.readOnly, true);
  assert.deepEqual(editor.editForm.getStates().get('_parent').values.map((entry) => entry.value), [100, 101]);
  assert.equal('_parent' in editor.getRecord().details, false);
  assert.equal(247 in editor.getRecord().details, false);
  assert.equal(editor.isDirty(), false);
  await editor.destroy();
});

test('missing parent is editable with a warning; failed lookup stays read only', async () => {
  for (const fail of [false, true]) {
    const { editor, element } = await openEditor({ options: {
      dbdefs: parentDefs,
      apiClient: { request: async () => ({}), get: async () => {
        if (fail) throw new Error('offline');
        return { records: [] };
      } }
    } });
    assert.equal(editor.editForm.getField('_parent').readOnly, fail);
    const note = element.querySelector('.h-record-editor-parent-warning');
    assert.ok(note);
    assert.ok(note.querySelector('.fa-triangle-exclamation'));
    assert.match(note.textContent, fail ? /could not be loaded/ : /define a parent/);
    await editor.destroy();
  }
});

test('the missing-parent warning goes when a parent is chosen; a defined parent can be edited', async () => {
  const { editor, element } = await openEditor({ options: {
    dbdefs: parentDefs, browseRecords: async () => [100], editRecord: async () => ({}),
    apiClient: { request: async () => ({}), get: async (path, { query }) => ({ records: query.q[0].ids
      ? [{ rec_ID: '100', rec_RecTypeID: '10', rec_Title: 'Parent' }] : [] }) }
  } });
  assert.ok(element.querySelector('.h-record-editor-parent-warning'));
  assert.equal(editor.editForm.getField('_parent').editReadOnly, true);
  await editor.editForm.setValue('_parent', 100);
  editor._onChange();
  assert.equal(element.querySelector('.h-record-editor-parent-warning'), null);
  await editor.destroy();
});

test('a failed parent write retains the saved child and selection for an idempotent retry', async () => {
  let fail = true;
  let linked = false;
  const parent = { rec_ID: '100', rec_RecTypeID: '10', rec_Title: 'Parent', rec_Modified: 'token', details: { 20: ['9'] } };
  const apiClient = {
    // the selected parent's header (q: ids), then the derived parents of the child (q: t, lt)
    get: async (path, { query }) => ({ records: query.q[0].ids || linked ? [parent] : [] }),
    request: async (path, request) => {
      if (request.method === 'PATCH') {
        if (fail) throw new Error('parent changed');
        linked = true;
        parent.details = request.body.details;
      }
      return { records: [parent] };
    }
  };
  const { editor, calls } = await openEditor({ options: {
    dbdefs: { ...parentDefs, field: () => ({ max: 0 }) }, apiClient, browseRecords: async () => [100]
  } });
  const ids = await editor._browseParent();
  await editor.editForm.setValue('_parent', ids[0]);
  let saved;
  editor.options.onSaved = (value) => { saved = value; };
  assert.equal(await editor.save(), false);
  assert.equal(saved.record.rec_ID, '7', 'host knows the child was saved');
  assert.match(saved.issues[0].message, /saved.*parent operation failed/);
  assert.equal(editor._pendingParent.parentId, 100);
  assert.equal(editor.isDirty(), true);
  fail = false;
  assert.equal(await editor.save(), true);
  assert.deepEqual(parent.details[20], ['9', '7']);
  assert.equal(editor._pendingParent, null);
  assert.equal(editor.editForm.getField('_parent').readOnly, true);
  assert.equal(calls.filter(([method]) => method === 'insert').length, 0);
  await editor.destroy();
});

test('a host error after a save is not reported as a parent failure; a cleared selection is not pending', async () => {
  let savedCalls = 0;
  const { editor, element } = await openEditor({ options: {
    dbdefs: parentDefs, browseRecords: async () => [100],
    apiClient: { request: async () => ({}), get: async (path, { query }) => ({ records: query.q[0].ids
      ? [{ rec_ID: '100', rec_RecTypeID: '10', rec_Title: 'Parent' }] : [] }) },
    onSaved: () => { savedCalls++; throw new Error('host failed'); }
  } });
  assert.equal(await editor.save(), false);
  assert.equal(savedCalls, 1, 'onSaved is not called again from the error handler');
  assert.doesNotMatch(element.textContent, /parent operation failed/);
  await editor._browseParent();
  assert.equal(editor.isDirty(), false, 'selection not shown in the field yet');
  await editor.destroy();
});

test('creation from a parent resource input uses context without prompting or assigning twice', async () => {
  const { editor } = await openEditor({ recordId: 0, rectypeId: 29, options: {
    dbdefs: parentDefs, parentContext: { recordId: 100, rectypeId: 10, fieldId: 20, title: 'Parent' }
  } });
  assert.equal(editor.editForm.getField('_parent').readOnly, true);
  assert.equal(editor.editForm.getStates().get('_parent').values[0].value, 100);
  assert.equal(editor._pendingParent, undefined);
  assert.equal('_parent' in editor.getRecord().details, false);
  await editor.destroy();
});

test('the editor shows the record in tab groups and gives it back unchanged', async () => {
  const { editor, element } = await openEditor();
  assert.equal(element.querySelectorAll('button.h-edit-form-tab').length, 2, 'two tabs');
  assert.equal(element.querySelector('.h-record-editor-record').textContent, 'Main');
  const body = editor.getRecord();
  assert.equal(body.rec_ID, '7');
  assert.equal(body.rec_Modified, '2026-10-12 10:00:00');
  assert.deepEqual(body.rec_EditGroups, ['4']);
  assert.deepEqual(body.details[1], ['Main', 'fre:Principal'], 'translation kept');
  assert.deepEqual(body.details[1105], ['9', '10'], 'repeatable values');
  assert.deepEqual(body.details[32], []);
  assert.equal(editor.isDirty(), false);
  const chips = element.querySelectorAll('.h-edit-field-translation');
  assert.equal(chips.length, 1, 'translation chip');
  await editor.destroy();
});

test('a repeatable field adds and removes values; the add button stops at max', async () => {
  const { editor, element } = await openEditor();
  // the second tab is not shown yet: its fields have no widgets until it is (plan 23)
  assert.equal(editor.editForm.getFieldWidget(1105), null);
  editor.editForm.revealField('1105');
  const field = editor.editForm.getFieldWidget(1105);
  assert.equal(field.isRepeatable, true);
  field.addButton.click();
  assert.equal(field._rows.length, 3);
  field._rows[2].input.setValue('11');
  assert.deepEqual(editor.getRecord().details[1105], ['9', '10', '11']);
  assert.equal(editor.isDirty(), true);
  field._rows[0].removeButton.click();
  assert.deepEqual(editor.getRecord().details[1105], ['10', '11']);
  const single = editor.editForm.getFieldWidget(32);
  assert.equal(single.isRepeatable, false);
  assert.equal(single.addButton ?? null, null, 'no add button for max 1');
  assert.ok(element.querySelector('.h-edit-field-translate'), 'multilingual field has Translate');
  await editor.destroy();
});

test('a value can be hidden from the public', async () => {
  const { editor } = await openEditor();
  const field = editor.editForm.getFieldWidget(12);
  field._rows[0].hiddenButton.click();
  assert.deepEqual(editor.getRecord().details[12], [{ value: 't:10', hidden: true }]);
  await editor.destroy();
});

test('save sends PUT, keeps the new rec_Modified and reports saved', async () => {
  const saved = [];
  const { editor, element, calls } = await openEditor({
    update: (body) => ({ record: { ...body, rec_Modified: '2026-10-12 11:00:00', rec_Title: 'Main' }, issues: [] })
  });
  element.addEventListener('h-record-editor-saved', (event) => saved.push(event.detail));
  editor.editForm.getFieldWidget(12)._rows[0].input.setValue('t:12');
  assert.equal(await editor.save(), true);
  assert.equal(calls[0][0], 'update');
  assert.deepEqual(calls[0][1].details[12], ['t:12']);
  assert.equal(saved.length, 1);
  assert.equal(editor.getRecord().rec_Modified, '2026-10-12 11:00:00');
  assert.equal(editor.isDirty(), false);
  await editor.destroy();
});

test('New asks the host for a new record; unsaved changes are saved first or the user cancels (2026-10-25)', async () => {
  const { HMsg } = await import('../src/ui/HMsg.js');
  const plain = await openEditor();
  assert.equal(plain.element.querySelector('.h-record-editor-new').hidden, true, 'no New without onNew');
  await plain.editor.destroy();

  const asked = [];
  const { editor, element, calls } = await openEditor({ options: { onNew: (state) => asked.push(state) } });
  const button = element.querySelector('.h-record-editor-new');
  assert.equal(button.hidden, false);
  assert.equal(await editor.newRecord(), true, 'nothing changed: no question');
  assert.deepEqual(asked, [{ rectypeId: 29, access: { owner: 2, visibility: 'viewable', viewGroups: [] }, saved: false }],
    'the type and the owner / visibility of this record: the host opens the new record without a dialog');

  const show = HMsg.showMsgDlg;
  const close = HMsg.closeMsgDlg;
  let answer = 2;
  HMsg.showMsgDlg = (_text, options) => { queueMicrotask(() => options.buttons[answer].onClick()); return null; };
  HMsg.closeMsgDlg = () => {};
  try {
    editor.editForm.getFieldWidget(12)._rows[0].input.setValue('t:12');
    assert.equal(await editor.newRecord(), false, 'Cancel');
    assert.equal(calls.length, 0);
    answer = 0;
    assert.equal(await editor.newRecord(), true, 'Save');
    assert.equal(calls[0][0], 'update');
    assert.deepEqual(asked.at(-1), { rectypeId: 29, access: { owner: 2, visibility: 'viewable', viewGroups: [] }, saved: true });
  } finally {
    HMsg.showMsgDlg = show;
    HMsg.closeMsgDlg = close;
  }
  await editor.destroy();
});

test('server issues are shown next to their fields', async () => {
  const issues = [{ field: '12', index: 0, code: 'required', severity: 'error', message: 'Field "Query" is required' }];
  const { editor } = await openEditor({
    update: () => { throw new RecordEditError('invalid', { status: 422, code: 'validation', issues }); }
  });
  assert.equal(await editor.save(), false);
  const field = editor.editForm.getFieldWidget(12);
  assert.equal(field.container.classList.contains('has-error'), true);
  assert.match(field.issuesHost.textContent, /required/);
  await editor.destroy();
});

test('missing required values are found before sending', async () => {
  const { editor, calls } = await openEditor();
  editor.editForm.getFieldWidget(12)._rows[0].input.setValue('');
  assert.equal(await editor.save(), false);
  assert.equal(calls.length, 0, 'nothing sent');
  assert.equal(editor.editForm.getFieldWidget(12).container.classList.contains('has-error'), true);
  await editor.destroy();
});

test('New: the owner of the record only when the user could choose it, else the current user', async () => {
  const { editor } = await openEditor({ options: { onNew: () => {} } });
  editor.accessValue = { owner: 4, visibility: 'hidden', viewGroups: [], editGroups: [] };
  assert.deepEqual(editor._newRecordAccess(), { owner: 4, visibility: 'hidden', viewGroups: [] }, 'a group of the user');
  editor.accessValue = { owner: 0, visibility: 'viewable', viewGroups: [], editGroups: [] };
  assert.equal(editor._newRecordAccess().owner, 0, 'Any logged-in user');
  editor.accessValue = { owner: 99, visibility: 'public', viewGroups: [], editGroups: [] };
  assert.deepEqual(editor._newRecordAccess(), { owner: 2, visibility: 'public', viewGroups: [] }, 'another owner: the current user');
  await editor.destroy();
});

test('a new record is inserted with the current user as owner', async () => {
  const { editor, calls } = await openEditor({ recordId: 0, rectypeId: 29 });
  assert.equal(editor.isNew, true);
  assert.match(editor.summary.textContent, /Save the record to tag it/);
  editor.editForm.getFieldWidget(1)._rows[0].input.setValue('New');
  editor.editForm.getFieldWidget(12)._rows[0].input.setValue('t:1');
  assert.equal(await editor.save(), true);
  assert.equal(calls[0][0], 'insert');
  assert.equal(calls[0][1].rec_ID, '0');
  assert.equal(calls[0][1].rec_RecTypeID, '29');
  assert.equal(calls[0][1].rec_OwnerUGrpID, '2');
  assert.equal(editor.isNew, false, 'saved record has its id');
  await flush();
  assert.doesNotMatch(editor.summary.textContent, /Save the record to/, 'the summary sections are built again after the first save');
  await editor.destroy();
});

test('boolean, resource and file inputs', () => {
  const bool = createHInput('boolean', host(), { value: 'yes', suppressLabel: true });
  assert.equal(bool.getValue(), 'true');
  bool.setValue(false);
  assert.equal(bool.getValue(), 'false');
  const source = { load: async () => ({ items: [], total: 0, complete: true }), labelFor: (value) => (Number(value) === 5 ? 'Five' : ''), rememberLabel() {} };
  const resource = createHInput('resource', host(), { value: '5', source, suppressLabel: true });
  assert.equal(resource.getValue(), 5);
  assert.equal(resource.combo.buttonText.textContent, 'Five');
  // without an API client: the file name only (no picker, no upload)
  const file = createHInput('file', host(), { value: 3, file: { ulf_OrigFileName: 'map.png' }, suppressLabel: true });
  assert.equal(file.getValue(), 3);
  assert.equal(file.nameText.textContent, 'map.png');
  assert.equal(file.uploadButton, undefined);
});

/** Fake picker source and uploader of HInputFile. */
function fileFakes({ duplicates = [] } = {}) {
  const calls = [];
  const labels = new Map([['7', 'old.png']]);
  const source = {
    load: async () => ({ items: [], total: 0, complete: true }),
    labelFor: (value) => labels.get(String(value)) || '',
    rememberLabel: (id, label) => labels.set(String(id), label),
    fetchLabels: async (ids) => { calls.push(['labels', ids]); ids.forEach((id) => labels.set(String(id), `file ${id}`)); },
    fileFor: () => null
  };
  const uploader = {
    async upload(file, { onProgress }) { calls.push(['upload', file.name]); onProgress(5, 10); return { token: 'tk', duplicates }; },
    async cancel(token) { calls.push(['cancel', token]); },
    async register(token) { calls.push(['register', token]); return { rec_ID: '12', rec_Title: 'new.png', rec_Hash: 'abc123abc1' }; },
    async registerUrl(url) { calls.push(['url', url]); return { rec_ID: '13', rec_Title: url, rec_URL: url }; }
  };
  return { calls, source, uploader };
}

test('file input: upload with progress, then registration; the new file is the value', async () => {
  const { calls, source, uploader } = fileFakes();
  const changes = [];
  const apiClient = { buildUrl: (path) => `http://h/api/db${path}` };
  const input = createHInput('file', host(), { value: 7, source, uploader, apiClient, suppressLabel: true,
    onChange: (value) => changes.push(value) });
  assert.ok(input.uploadButton && input.urlButton, 'Upload and URL buttons');
  assert.equal(input.cancelButton.hidden, true, 'Cancel only while uploading');
  const id = await input.uploadFile({ name: 'new.png', size: 10 });
  assert.equal(id, 12);
  assert.equal(input.getValue(), 12);
  assert.deepEqual(calls.map((call) => call[0]), ['upload', 'register']);
  assert.equal(input.container.querySelector('.h-input-file-name'), null, 'no open link (plan 21 review)');
  assert.equal(input.progress.hidden, true, 'progress hidden after the upload');
});

test('file input: the same content registered already - use it (upload cancelled) or upload anyway', async () => {
  let fakes = fileFakes({ duplicates: [9] });
  let input = createHInput('file', host(), { value: null, source: fakes.source, uploader: fakes.uploader, suppressLabel: true,
    confirmDuplicate: async (ids) => (ids[0] === 9 ? 'existing' : null) });
  assert.equal(await input.uploadFile({ name: 'a.png', size: 10 }), 9);
  assert.equal(input.getValue(), 9);
  assert.deepEqual(fakes.calls.slice(0, 2), [['upload', 'a.png'], ['cancel', 'tk']]);
  fakes = fileFakes({ duplicates: [9] });
  input = createHInput('file', host(), { value: null, source: fakes.source, uploader: fakes.uploader, suppressLabel: true,
    confirmDuplicate: async () => 'upload' });
  assert.equal(await input.uploadFile({ name: 'a.png', size: 10 }), 12);
  assert.ok(fakes.calls.some((call) => call[0] === 'register'));
});

test('file input: register a URL; read-only hides the buttons', async () => {
  const { calls, source, uploader } = fileFakes();
  const input = createHInput('file', host(), { value: null, source, uploader, suppressLabel: true,
    askUrl: async () => 'https://x.org/a.jpg', editFile: async () => ({ saved: false }) });
  await input._askUrl();
  assert.deepEqual(calls.at(-1), ['url', 'https://x.org/a.jpg']);
  assert.equal(input.getValue(), 13);
  assert.equal(input.editButton.hidden, false, 'Edit with a value');
  input.setReadOnly(true);
  assert.equal(input.uploadButton.hidden, true);
  assert.equal(input.editButton.hidden, true);
  assert.equal(await input.uploadFile({ name: 'x.png', size: 1 }), null, 'no upload when read-only');
});

test('file input: a click on the thumbnail shows the file below the input; Close hides it (plan 21)', () => {
  const { source, uploader } = fileFakes();
  const input = createHInput('file', host(), { value: 4, source, uploader, suppressLabel: true,
    file: { ulf_ID: 4, ulf_OrigFileName: 'plan.jpg', ulf_ObfuscatedFileID: 'abc' },
    apiClient: { buildUrl: (path) => `http://h/api/db${path}` },
    fileViewer: { baseUrl: 'http://h/heurist/', database: 'db' } });
  assert.equal(input.thumb.hidden, false, 'an image (by its name) has a thumbnail');
  assert.ok(input.thumb.classList.contains('is-zoomable'));
  assert.equal(input.preview.hidden, true);
  input.thumb.click();
  assert.equal(input.preview.hidden, false);
  const links = input.preview.querySelectorAll('a').map((a) => a.textContent);
  assert.deepEqual(links, ['Show in OSD', 'Show in Mirador', 'Download', 'Close']);
  input.preview.querySelectorAll('a')[3].click();
  assert.equal(input.preview.hidden, true, 'Close');
  input.thumb.click();
  input.setValue(null);
  assert.equal(input.preview.hidden, true, 'no file, no preview');
});

test('file input: Upload and URL only without a file (plan 21)', () => {
  const { source, uploader } = fileFakes();
  const input = createHInput('file', host(), { value: 7, source, uploader, suppressLabel: true });
  assert.equal(input.uploadButton.hidden, true, 'a file is chosen');
  assert.equal(input.urlButton.hidden, true);
  input.setValue(null);
  assert.equal(input.uploadButton.hidden, false, 'no file');
  assert.equal(input.urlButton.hidden, false);
});

test('file input: with the host record manager the file is chosen there, not in a picker (plan 21)', async () => {
  const { calls, source, uploader } = fileFakes();
  const asked = [];
  const changes = [];
  const input = createHInput('file', host(), { value: null, source, uploader, suppressLabel: true, fileRecordType: 126,
    browseRecords: async (options) => { asked.push(options); return [21]; }, onChange: (value) => changes.push(value) });
  assert.equal(input.combo, undefined, 'no value picker');
  assert.ok(input.browseButton);
  assert.equal(input.browseText.textContent, 'Select file…');
  input.browseButton.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(asked, [{ recordTypes: [126], selectMode: 'select', allowAddition: false }]);
  assert.equal(input.getValue(), 21);
  assert.ok(calls.some((call) => call[0] === 'labels'), 'the file name is fetched');
  assert.equal(input.browseText.textContent, 'file 21');
  assert.equal(input.uploadButton.hidden, true);
  // without the file record type (or the host function): the value picker
  const picker = createHInput('file', host(), { value: null, source, uploader, suppressLabel: true, browseRecords: async () => [] });
  assert.ok(picker.combo);
});

test('pointer input: Edit / View after the control box, before the value tools (plan 21)', () => {
  const source = { load: async () => ({ items: [], total: 0, complete: true }), labelFor: () => 'Record 5', fetchLabels: async () => {}, rememberLabel: () => {} };
  const input = createHInput('resource', host(), { value: 5, source, suppressLabel: true, valueTools: true,
    editRecord: async () => ({}), viewRecord: () => {} });
  const wrap = input.container.querySelector('.h-form-input-control-wrap');
  const actions = input.container.querySelector('.h-input-resource-actions');
  assert.equal(wrap.querySelector('.h-input-resource-actions'), null, 'not inside the control box');
  const row = wrap.parentElement.children;
  assert.equal(row.indexOf(actions), row.indexOf(wrap) + 1, 'right after it');
  assert.ok(row.indexOf(input.clearButton) > row.indexOf(actions), 'value tools after Edit / View');
});

test('a special field shows a readable value, the raw text on request and its editor', async () => {
  const { HEditField } = await import('../src/widgets/edit-form/HEditField.js');
  const values = { 1174: '{"groups":[]}' };
  const field = new HEditField().attach(host(), {
    field: { dty: 1172, type: 'freetext', label: 'Rules', help: '', req: 'optional', max: 1, default: '' },
    state: { values: [{ value: '[{"name":"People"}]', hidden: false }], translations: [] },
    special: {
      json: true,
      describe: (value) => JSON.parse(value).map((rule) => rule.name).join('; '),
      edit: async (value, context) => { context.setValue(1174, '{}'); return '[{"name":"Places"}]'; }
    },
    context: { getValue: (dty) => values[dty], setValue: (dty, value) => { values[dty] = value; } }
  }).render();
  const row = field._rows[0];
  assert.equal(row.summary.textContent, 'People');
  const input = field.container.querySelector('.h-edit-field-input');
  assert.equal(input.hidden, true, 'raw text hidden at first');
  // Edit, Show raw, clear, visibility (2026-10-18)
  const [edit, raw, clear, eye] = field.container.querySelector('.h-edit-field-special-buttons').children;
  assert.ok(edit.classList.contains('h-edit-field-special-edit'));
  assert.ok(clear.classList.contains('h-form-input-clear'));
  assert.ok(eye.classList.contains('h-form-input-visibility'));
  assert.equal(clear.hidden, false, 'clear shown for a value');
  assert.equal(eye.hidden, false, 'visibility shown for a value');
  raw.click();
  assert.equal(input.hidden, false, 'Show raw shows the text');
  edit.click();
  await flush();
  assert.equal(field.getValue(), '[{"name":"Places"}]');
  assert.equal(row.summary.textContent, 'Places');
  assert.equal(values[1174], '{}', 'the editor may change another field');
  eye.click();
  assert.equal(field.getState().values[0].hidden, true, 'the eye hides the value from the public');
  row.input.setValue('not json');
  assert.deepEqual(field.validate(), ['The raw value is not valid JSON']);
  clear.click();
  assert.equal(field.getValue(), null, 'clear empties the value');
  assert.equal(clear.hidden, true, 'no clear without a value');
  assert.equal(eye.hidden, true, 'no visibility without a value');
  await field.destroy();
});

test('Show raw also shows the stored value of another field, read only (rawExtra)', async () => {
  const { HEditField } = await import('../src/widgets/edit-form/HEditField.js');
  const values = { 1090: '{"connect":"arc"}' };
  const field = new HEditField().attach(host(), {
    field: { dty: 1161, type: 'freetext', label: 'Mapping', help: '', req: 'optional', max: 1, default: '' },
    state: { values: [], translations: [] },
    special: {
      describe: (value) => value,
      rawExtra: () => (values[1090] ? { label: 'Styles', value: values[1090] } : null),
      edit: async (value, context) => { context.setValue(1090, '{"connect":"path"}'); return '10:28'; }
    },
    context: { getValue: (dty) => values[dty], setValue: (dty, value) => { values[dty] = value; } }
  }).render();
  const extra = field._rows[0].rawExtra;
  const [edit, raw] = field.container.querySelector('.h-edit-field-special-buttons').children;
  assert.equal(extra.hidden, true, 'hidden at first');
  raw.click();
  assert.equal(extra.hidden, false, 'shown although the field itself is empty');
  assert.equal(extra.textContent, 'Styles: {"connect":"arc"}');
  assert.equal(field.getValue(), null, 'not a value of this field');
  edit.click();
  await flush();
  assert.equal(extra.textContent, 'Styles: {"connect":"path"}', 'refreshed after Edit');
  assert.equal(field.getValue(), '10:28');
  raw.click();
  assert.equal(extra.hidden, true, 'hidden by the same button');
  delete values[1090];
  raw.click();
  assert.equal(extra.hidden, true, 'nothing stored, nothing shown');
  await field.destroy();
});

test('a hidden special field (filter form of a query) is not shown but saved', async () => {
  const { editor } = await openEditor({ specialEditors: { 12: { json: false, hidden: true } } });
  assert.equal(editor.editForm.getFieldWidget(12).container.hidden, true);
  assert.deepEqual(editor.getRecord().details[12], ['t:10'], 'the value is in the record body');
  await editor.destroy();
});

test('the Structure pane lists the fields; a click shows the field in the form (plan 23)', async () => {
  const { editor, element } = await openEditor();
  // a small form: the pane starts collapsed, its tree is made when it is opened (lazy)
  assert.equal(editor.structureTree, null);
  assert.equal(element.querySelector('.h-structure-tree'), null);
  editor.structureToggle.click();
  assert.ok(element.querySelector('.h-structure-tree')?.closest('.h-record-editor-structure'), 'the tree in the west pane');
  const tree = editor.structureTree;
  assert.equal(tree.rows.get('1105').count.textContent, '(2)', 'two values');
  assert.equal(editor.editForm.getFieldWidget(1105), null, 'second tab not shown yet');
  tree.rows.get('1105').element.click();
  assert.ok(editor.editForm.getFieldWidget(1105), 'the click made the tab and its widgets');
  assert.equal(editor.isDirty(), false);
  await editor.destroy();
});


test('sanitized values returned by the server replace the editor inputs after save', async () => {
  const { editor } = await openEditor({ update: (body) => ({
    record: { ...body, details: { ...body.details, 12: ['<p>safe</p>'] } },
    issues: [{ field: '12', code: 'html_sanitized', severity: 'warning', message: 'Scripts removed' }]
  }) });
  await editor.editForm.setValue('12', '<p onclick="x()">safe</p>');
  assert.equal(await editor.save(), true);
  assert.deepEqual(editor.getRecord().details[12], ['<p>safe</p>']);
  assert.equal(editor.isDirty(), false);
});

test('footer: Save, Save and close, Drop changes need changes; Dupe and New are disabled with them (2026-10-27)', async () => {
  const { editor, element } = await openEditor({ options: { onNew: () => {}, duplicate: true } });
  const [save, saveClose, drop, dupe, add] = ['.h-btn-primary', null, '.h-record-editor-drop', '.h-record-editor-dupe', '.h-record-editor-new']
    .map((selector) => (selector ? element.querySelector(selector) : editor.saveCloseButton));
  assert.deepEqual([save, saveClose, drop].map((button) => button.disabled), [true, true, true]);
  assert.deepEqual([dupe, add].map((button) => [button.hidden, button.disabled]), [[false, false], [false, false]]);
  editor.editForm.getFieldWidget(12)._rows[0].input.setValue('t:12');
  editor._onChange();
  assert.deepEqual([save, saveClose, drop].map((button) => button.disabled), [false, false, false]);
  assert.deepEqual([dupe, add].map((button) => button.disabled), [true, true]);
  assert.equal(await editor.save(), true);
  assert.equal(editor.saveButton.disabled, true, 'saved: nothing to save');
  assert.equal(editor.dupeButton.disabled, false);
  await editor.destroy();
});

test('the editor steps through the records of the list page (2026-10-27)', async () => {
  const records = { 6: { ...RECORD, rec_ID: '6', rec_Title: 'Before' }, 7: RECORD, 8: { ...RECORD, rec_ID: '8', rec_Title: 'After' } };
  const loaded = [];
  const client = { async load(id) { loaded.push(Number(id)); return { record: structuredClone(records[id]), meta: {} }; } };
  const { editor, element } = await openEditor({ options: { client, pageIds: [6, 7, 8] } });
  assert.equal(element.querySelector('.h-record-editor-nav-position').textContent, '2/3');
  assert.equal(editor.navPrevButton.disabled, false);
  assert.equal(await editor.openRecord(8), true);
  assert.equal(editor.record.rec_Title, 'After');
  assert.equal(element.querySelector('.h-record-editor-nav-position').textContent, '3/3');
  assert.equal(editor.navNextButton.disabled, true, 'last record of the page');
  assert.deepEqual(loaded, [7, 8], 'loaded once, before the current record was removed');

  const single = await openEditor({ options: { pageIds: [7] } });
  assert.equal(single.element.querySelector('.h-record-editor-nav'), null, 'no navigation for one record');
  await single.editor.destroy();
  await editor.destroy();
});

test('Dupe copies the record and opens the copy (2026-10-27)', async () => {
  const { HMsg } = await import('../src/ui/HMsg.js');
  const copy = { ...RECORD, rec_ID: '9', rec_Title: 'Copy of Main' };
  const client = {
    async load(id) { return { record: structuredClone(Number(id) === 9 ? copy : RECORD), meta: {} }; },
    async duplicate(id) { assert.equal(Number(id), 7); return { record: copy, issues: [] }; }
  };
  const saved = [];
  const { editor, element } = await openEditor({ options: { client, duplicate: true } });
  element.addEventListener('h-record-editor-saved', (event) => saved.push(event.detail));
  const show = HMsg.showMsgDlg;
  const close = HMsg.closeMsgDlg;
  HMsg.showMsgDlg = (_text, options) => { queueMicrotask(() => options.buttons[0].onClick()); return null; };
  HMsg.closeMsgDlg = () => {};
  try {
    assert.equal(await editor.duplicateRecord(), true);
  } finally {
    HMsg.showMsgDlg = show;
    HMsg.closeMsgDlg = close;
  }
  assert.equal(editor.record.rec_ID, '9');
  assert.equal(saved[0].created, true);
  await editor.destroy();
});

test('a record the user may not change: warning at once, read-only fields, owner pen and Scratchpad (2026-10-27)', async () => {
  const { rec_EditGroups: _editGroups, rec_NonOwnerVisibilityGroups: _viewGroups, ...foreign } = RECORD;
  const { editor, element } = await openEditor({ record: foreign });
  assert.equal(editor.canEdit, false);
  assert.match(element.querySelector('.h-record-editor-norights').textContent, /You cannot change record 7; you must be the database administrator/);
  assert.equal(element.querySelector('.h-record-editor-access-edit'), null, 'no pen in Admin');
  assert.equal(editor.scratchpad.readOnly, true);
  assert.equal(editor.editForm.options.readOnly, true);
  assert.equal(await editor.save(), false);

  const own = await openEditor();
  assert.equal(own.element.querySelector('.h-record-editor-norights'), null);
  await own.editor.destroy();
  await editor.destroy();
});

test('messages lie on the footer; info and warnings go after a few seconds, errors stay (2026-10-27)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { editor, element } = await openEditor();
  assert.equal(editor.messages.parentElement, element.querySelector('.h-record-editor-footer'));
  editor._showMessages([{ severity: 'info', message: 'Saved' }]);
  assert.equal(editor.messages.children.length, 1);
  t.mock.timers.tick(4000);
  assert.equal(editor.messages.children.length, 0);
  editor._showMessages([{ severity: 'error', message: 'Not saved' }]);
  t.mock.timers.tick(10000);
  assert.equal(editor.messages.children.length, 1);
  await editor.destroy();
});

test('Private, Tags and Linked records load when the summary and the section are open (2026-10-27)', async (t) => {
  const { editor, element } = await openEditor();
  const [privateSection] = [...element.querySelectorAll('.h-record-editor-summary-section')]
    .filter((details) => details.querySelector('summary').textContent === 'Private');
  assert.ok(!editor.privatePanel, 'closed section: not loaded');
  assert.ok(editor.tagSelector, 'open section of an open pane: loaded');
  privateSection.open = true;
  privateSection.dispatchEvent(new Event('toggle'));
  assert.ok(editor.privatePanel, 'loaded when opened');
  await editor.destroy();

  // the collapsed summary is remembered in localStorage and read by the next render
  const storage = new Map();
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value))
  } });
  t.after(() => (saved ? Object.defineProperty(globalThis, 'localStorage', saved) : delete globalThis.localStorage));
  const collapsed = await openEditor();
  collapsed.editor.cardinal.collapse('east');
  await collapsed.editor.openRecord(7);
  assert.ok(!collapsed.editor.tagSelector, 'collapsed pane: nothing loaded');
  collapsed.editor.cardinal.expand('east');
  assert.ok(collapsed.editor.tagSelector, 'loaded when the pane is opened');
  await collapsed.editor.destroy();
});

test('valueInLanguage (2026-11-14): the translation of the language, else the original', async () => {
  const { valueInLanguage } = await import('../src/data/recordEditValues.js');
  const names = ['Places', 'fre:Lieux', { value: 'GER:Orte' }];
  assert.equal(valueInLanguage(names, 'fre'), 'Lieux');
  assert.equal(valueInLanguage(names, 'ger'), 'Orte', 'objects and upper case');
  assert.equal(valueInLanguage(names, 'por'), 'Places', 'no translation: the original');
  assert.equal(valueInLanguage(['fre:Lieux'], 'eng'), 'Lieux', 'no original: the first value');
  assert.equal(valueInLanguage([], 'fre'), '');
});

test('Browse / Add of a child field: the record manager request carries the parent context (2026-11-20)', async () => {
  const requests = [];
  const added = [];
  const childDefs = { ...dbdefs, field: (rty, dty) => (Number(dty) === 1105 ? { createChild: true } : {}) };
  const { editor } = await openEditor({ options: {
    dbdefs: childDefs,
    browseRecords: async (request) => { requests.push(request); return null; },
    addRecord: async (rectypeId, context) => { added.push([rectypeId, context]); return { saved: false }; }
  } });
  const options = editor.editForm.options;
  await options.browseRecords({ recordTypes: [5] }, { dty: 1105 });
  await options.browseRecords({ recordTypes: [5] }, { dty: 32 });
  assert.equal(typeof requests[0].parentContext, 'function');
  assert.deepEqual(requests[0].parentContext(), { recordId: 7, rectypeId: 29, fieldId: 1105, title: 'Main' });
  assert.equal('parentContext' in requests[1], false);
  await options.addRecord(5, { fieldId: 1105 });
  await options.addRecord(5, { fieldId: 32 });
  assert.deepEqual(added, [[5, { recordId: 7, rectypeId: 29, fieldId: 1105, title: 'Main' }], [5, null]]);
  await editor.destroy();
});

test('prepareStructure (2026-12-17): a text field as a choice keeps a stored text value', async () => {
  const prepareStructure = async (structure) => ({ ...structure, groups: structure.groups.map((group) => ({
    ...group,
    children: group.children.map((field) => (field.dty === 12
      ? { ...field, type: 'enum', mode: 'select', terms: [{ id: 'card.tpl', label: 'Record card' }, { id: '210056', label: 'Team' }] } : field))
  })) });
  const open = (value) => openEditor({ record: { ...RECORD, details: { ...RECORD.details, 12: [value] } }, options: { prepareStructure } });
  for (const value of ['card.tpl', '210056']) {
    const { editor } = await open(value);
    assert.deepEqual(editor.getRecord().details['12'], [value]);
    await editor.destroy();
  }
});
