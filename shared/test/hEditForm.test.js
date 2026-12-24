/**
 * @file hEditForm.test.js
 * @brief HEditForm with the fake DOM (plan 14a): every field type, checks,
 *        showWhen, behaviour by code, events and issues.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from './helpers/fakeDom.js';

const document = installFakeDom();
// the value pickers use Node
globalThis.Node ??= globalThis.HTMLElement;
const { HEditForm } = await import('../src/widgets/edit-form/HEditForm.js');

const host = () => { const element = document.createElement('div'); document.body.append(element); return element; };
const apiClient = { get: async () => ({ records: [] }), request: async () => ({}) };

// every type except date: its calendar picker needs a real DOM (checked with the Test edit form tool)
const ALL_TYPES = ['freetext', 'blocktext', 'url', 'integer', 'float', 'year', 'boolean', 'enum',
  'resource', 'file', 'geo', 'color', 'json', 'special'];

const FORM = {
  groups: [
    { id: 'all', type: 'tabs', label: 'All', children: ALL_TYPES.map((type) => ({
      name: type, type, max: 0, ...(type === 'enum' ? { terms: ['a', 'b', 'c'] } : {})
    })) },
    { id: 'rules', type: 'accordion', label: 'Rules', children: [
      { name: 'mode', type: 'enum', terms: ['icon', 'image'], default: 'icon', req: 'required' },
      { name: 'image.url', type: 'url', req: 'required', showWhen: { mode: 'image' } },
      { name: 'code', type: 'freetext', pattern: '[a-z]*', patternMessage: 'Small letters only', maxLength: 5 },
      { name: 'size', type: 'integer', minValue: 1, maxValue: 10 },
      { name: 'title', type: 'freetext', req: 'required' }
    ] },
    { id: 'extra', type: 'group', label: 'Extra', slot: 'note', children: [{ name: 'extra', type: 'freetext' }] }
  ]
};

/** A rendered form. */
function makeForm(options = {}) {
  const element = host();
  const events = [];
  element.addEventListener('h-edit-form-ready', () => events.push('ready'));
  element.addEventListener('h-edit-form-change', (event) => events.push(`change:${event.detail.name}`));
  const form = new HEditForm().attach(element, { form: FORM, apiClient, ...options }).render();
  return { form, element, events };
}

test('every field type is rendered as a repeatable field', async () => {
  const { form, element, events } = makeForm();
  assert.deepEqual(form.warnings, []);
  for (const type of ALL_TYPES) {
    const widget = form.getFieldWidget(type);
    assert.ok(widget, type);
    assert.equal(widget.isRepeatable, true, `${type} repeatable`);
  }
  assert.equal(element.querySelectorAll('button.h-edit-form-tab').length, 1);
  assert.ok(element.querySelector('.h-edit-form-accordion'));
  assert.deepEqual(events, ['ready']);
  assert.equal(form.isDirty(), false);
  await form.destroy();
});

test('values: defaults out, given values in, change event and dirty', async () => {
  const { form, events } = makeForm({ values: { freetext: ['one', 'two'], integer: [3], extra: 'x' } });
  const values = form.getValues();
  assert.deepEqual(values.freetext, ['one', 'two']);
  assert.deepEqual(values.integer, [3]);
  assert.equal(values.mode, 'icon', 'default value');
  assert.equal('image' in values, false, 'field hidden by showWhen is left out');
  form.getFieldWidget('extra')._rows[0].input.setValue('y');
  form.getFieldWidget('extra')._rows[0].input.notifyChange();
  assert.equal(form.isDirty(), true);
  assert.ok(events.includes('change:extra'));
  await form.setValue('freetext', ['three']);
  assert.deepEqual(form.getValue('freetext'), ['three']);
  await form.destroy();
});

test('showWhen follows the values; hidden fields are not checked', async () => {
  const { form } = makeForm({ values: { title: 'T' } });
  const url = form.getFieldWidget('image.url');
  assert.equal(url.container.hidden, true);
  assert.deepEqual(form.validate(), [], 'hidden required field is not checked');
  await form.setValue('mode', 'image');
  assert.equal(url.container.hidden, false);
  const problems = form.validate();
  assert.deepEqual(problems.map((problem) => problem.field), ['image.url']);
  assert.ok(url.container.classList.contains('has-error'));
  await form.destroy();
});

test('field checks: required, pattern, length, number range, JSON, cross-field validate', async () => {
  const { form } = makeForm({
    values: { code: 'ABCDEFG', size: 20, json: ['{bad'] },
    validate: (values) => (values.extra ? null : [{ field: 'extra', message: 'Extra is needed' }])
  });
  const byField = Object.fromEntries(form.validate().map((problem) => [problem.field, problem.message]));
  assert.ok(byField.title, 'required');
  assert.ok(byField.code, 'pattern or length');
  assert.ok(byField.size, 'number range');
  assert.ok(byField.json, 'JSON');
  assert.equal(byField.extra, 'Extra is needed');
  await form.destroy();
});

test('behaviour by code: showGroup, showField, updateField, slot', async () => {
  const { form, element } = makeForm({
    onReady: (ready) => ready.showGroup('extra', false)
  });
  const extra = element.querySelector('.h-edit-form-group');
  assert.equal(extra.hidden, true, 'hidden in onReady');
  assert.equal('extra' in form.getValues(), false);
  form.showGroup('extra', true);
  assert.equal(extra.hidden, false);
  assert.ok(form.getSlot('note'), 'slot element');
  form.showField('title', false);
  assert.equal(form.validate().some((problem) => problem.field === 'title'), false);
  form.showField('title', true);
  await form.updateField('title', { required: false, label: 'Caption' });
  assert.equal(form.getFieldWidget('title').labelElement.textContent, 'Caption');
  assert.equal(form.validate().some((problem) => problem.field === 'title'), false);
  await form.destroy();
});

test('issues beside fields; unknown fields come back', async () => {
  const { form } = makeForm();
  const other = form.setIssues([
    { field: 'title', severity: 'warning', message: 'Short' },
    { field: 'nope', message: 'Elsewhere' }
  ]);
  assert.deepEqual(other.map((issue) => issue.message), ['Elsewhere']);
  assert.ok(form.getFieldWidget('title').container.classList.contains('has-warning'));
  await flush?.();
  await form.destroy();
});

test('radios of text ids are one group; showWhen shows and hides again (2026-10-17)', async () => {
  const { form } = makeForm({ form: {
    groups: [{ children: [
      { name: 'mode', type: 'enum', mode: 'radio', default: 'icon', terms: [{ id: 'icon', label: 'Icon' }, { id: 'circle', label: 'Circle' }] },
      { name: 'font', type: 'freetext', showWhen: { mode: 'icon' } },
      { name: 'radius', type: 'integer', showWhen: { mode: 'circle' } }
    ] }]
  } });
  await flush();
  const radios = form.getFieldWidget('mode')._rows[0].input.choices;
  assert.deepEqual(radios.map((radio) => radio.value), ['icon', 'circle'], 'text ids, not NaN');
  assert.equal(new Set(radios.map((radio) => radio.name)).size, 1, 'one radio group');
  const font = form.getFieldWidget('font').container;
  const radius = form.getFieldWidget('radius').container;
  assert.deepEqual([font.hidden, radius.hidden], [false, true]);
  const pick = (index) => { radios[index].checked = true; radios[index].dispatchEvent(new Event('change')); };
  pick(1);
  assert.equal(form.getValue('mode'), 'circle');
  assert.deepEqual([font.hidden, radius.hidden], [true, false], 'circle shown');
  pick(0);
  assert.deepEqual([font.hidden, radius.hidden], [false, true], 'icon shown again');
  await form.destroy();
});

test('number limits on the spinner; Add in front of the first value; extent and feature values', async () => {
  const { form } = makeForm({ form: {
    groups: [{ children: [
      { name: 'size', type: 'integer', max: 0, minValue: 1, maxValue: 10 },
      { name: 'box', type: 'geo', geoKind: 'extent', default: { west: 1, south: 2, east: 3, north: 4 } },
      { name: 'shape', type: 'geo', default: 'POINT(1 2)' }
    ] }]
  } });
  const size = form.getFieldWidget('size');
  const control = size._rows[0].input.control;
  assert.deepEqual([control.min, control.max], ['1', '10']);
  assert.equal(control.parentElement.parentElement.children[0], size._rows[0].input.actionsHost, 'actions before the control');
  assert.deepEqual(form.getValues(), { size: [], box: { west: 1, south: 2, east: 3, north: 4 }, shape: 'POINT(1 2)' },
    'empty fields are in the values');
  await form.destroy();
});

test('geo feature: the map button draws a geometry; extent keeps the extent picker', async () => {
  const calls = [];
  const { form } = makeForm({
    form: { groups: [{ children: [
      { name: 'shape', type: 'geo', default: 'POINT(1 2)' },
      { name: 'box', type: 'geo', geoKind: 'extent' }
    ] }] },
    selectGeometry: async (current) => { calls.push(['draw', current]); return { type: 'pl', wkt: 'POLYGON((0 0,1 0,1 1,0 0))' }; },
    selectExtent: async () => { calls.push(['extent']); return { west: 1, south: 2, east: 3, north: 4 }; }
  });
  const shape = form.getFieldWidget('shape');
  shape._rows[0].input.mapButton.click();
  await flush();
  form.getFieldWidget('box')._rows[0].input.mapButton.click();
  await flush();
  assert.deepEqual(calls, [['draw', 'POINT(1 2)'], ['extent']]);
  assert.equal(form.getValue('shape'), 'POLYGON((0 0,1 0,1 1,0 0))');
  assert.equal(shape.getState().values[0].geoType, 'pl', 'the drawn type for the record value');
  assert.deepEqual(form.getValue('box'), { west: 1, south: 2, east: 3, north: 4 });
  await form.destroy();
});

test('geo: the options of the map from the form go to the picker (image of a map image layer)', async () => {
  const calls = [];
  const { form } = makeForm({
    form: { groups: [{ children: [{ name: 'box', type: 'geo', geoKind: 'extent' }] }] },
    geoDrawOptions: (field) => ({ imageUrl: `img-of-${field.name}` }),
    selectExtent: async (current, options) => { calls.push(options); return null; }
  });
  form.getFieldWidget('box')._rows[0].input.mapButton.click();
  await flush();
  assert.deepEqual(calls, [{ imageUrl: 'img-of-box' }]);
  await form.destroy();
});

test('width on any input type: radios 400px, text 20 characters', async () => {
  const { form } = makeForm({ form: { groups: [{ children: [
    { name: 'mode', type: 'enum', mode: 'radio', width: '400px', terms: ['a', 'b'] },
    { name: 'text', type: 'freetext', width: 20 },
    { name: 'plain', type: 'freetext' }
  ] }] } });
  const host = (name) => form.getFieldWidget(name)._rows[0].element.children[0];
  assert.ok(host('mode').classList.contains('has-display-width'));
  assert.equal(host('mode').style['--h-field-width'], '400px');
  assert.ok(form.getFieldWidget('text').container.classList.contains('has-display-width'));
  assert.equal(host('plain').classList.contains('has-display-width'), false);
  await form.destroy();
});

test('pointer field: Edit and View buttons for the chosen record', async () => {
  const calls = [];
  const { form } = makeForm({
    form: { groups: [{ children: [{ name: 'ref', type: 'resource' }, { name: 'other', type: 'resource' }] }] },
    values: { ref: 12 },
    editRecord: async (id) => { calls.push(['edit', id]); return { saved: true, record: { rec_ID: id, rec_Title: '<b>New title</b>' } }; },
    viewRecord: (id) => calls.push(['view', id])
  });
  const input = form.getFieldWidget('ref')._rows[0].input;
  assert.equal(input.editButton.hidden, false);
  assert.equal(input.viewButton.hidden, false);
  assert.equal(form.getFieldWidget('other')._rows[0].input.editButton.hidden, true, 'no record: no buttons');
  input.viewButton.click();
  input.editButton.click();
  await flush();
  assert.deepEqual(calls, [['view', 12], ['edit', 12]]);
  assert.equal(input.source.labelFor(12), 'New title', 'the saved title is shown');
  assert.ok(input.container.classList.contains('h-form-input-compact'));
  await form.destroy();
});

test('a hidden special field: not shown, not checked, kept in the values; hasField', async () => {
  let context = null;
  const { form } = makeForm({
    form: { groups: [{ children: [
      { name: 'query', type: 'blocktext', special: 'query' },
      { name: 'filterForm', type: 'blocktext', special: 'form', req: 'required' }
    ] }] },
    values: { query: 't:10', filterForm: '{"groups":[]}' },
    specialEditors: {
      query: { describe: (value, ctx) => { context = ctx; return `q ${value}`; } },
      form: { json: true, hidden: true }
    }
  });
  const hidden = form.getFieldWidget('filterForm');
  assert.equal(hidden.container.hidden, true);
  await form.setValue('filterForm', '');
  assert.deepEqual(form.validate(), [], 'a hidden required field is not checked');
  await form.setValue('filterForm', '{"groups":[1]}');
  assert.equal(form.getValues().filterForm, '{"groups":[1]}', 'kept in the values');
  assert.equal(context.hasField('filterForm'), true);
  assert.equal(context.hasField('nope'), false);
  await form.destroy();
});

test('a field marked `managed`: not shown, kept in the values, known to the special editors (2026-12-19)', async () => {
  let context = null;
  const { form } = makeForm({
    form: { groups: [{ children: [{ name: 'geo', type: 'freetext', special: 'geo' }, { name: 'zoom', type: 'float', managed: true }] }] },
    values: { geo: '10:28', zoom: '3' },
    specialEditors: { geo: { describe: (value, ctx) => { context = ctx; return value; } } }
  });
  assert.equal(form.getFieldWidget('zoom').container.hidden, true);
  assert.equal(form.getFieldWidget('geo').container.hidden, false);
  assert.equal(String(form.getValues().zoom), '3');
  await form.setValue('zoom', '5');
  assert.equal(String(form.getValues().zoom), '5');
  assert.deepEqual([context.isManaged('zoom'), context.isManaged('geo')], [true, false]);
  await form.destroy();
});

test('special buttons with an icon: marked for the narrow field, named by their title (2026-12-22)', async () => {
  const { form } = makeForm({
    form: { groups: [{ children: [{ name: 'sym', type: 'freetext', special: 'sym' }] }] },
    values: { sym: '' },
    specialEditors: { sym: { describe: () => '', actions: [
      { label: 'Style', icon: 'fa-palette', title: 'Open symbology editor', run: async () => undefined },
      { label: 'Plain', run: async () => undefined }
    ] } }
  });
  const [style, plain] = form.getFieldWidget('sym').container.querySelectorAll('.h-edit-field-special-edit');
  assert.equal(style.classList.contains('has-icon'), true);
  assert.equal(style.getAttribute('aria-label'), 'Open symbology editor');
  assert.equal(style.querySelector('.h-edit-field-special-caption').textContent, 'Style');
  assert.equal(plain.classList.contains('has-icon'), false, 'without an icon the caption stays');
  await form.destroy();
});

test('a list special field: one box, one value per line, arrays in and out', async () => {
  const { form } = makeForm({
    form: { groups: [{ children: [{ name: 'geo', type: 'freetext', max: 0, special: 'codes', req: 'required' }] }] },
    values: { geo: ['10:28', '10:lt4:12:28'] },
    specialEditors: { codes: { list: true, describe: (text) => text.split('\n').join(' + '), edit: async () => ['1', '2', '3'] } }
  });
  const field = form.getFieldWidget('geo');
  assert.equal(field.isRepeatable, false, 'no Add button');
  assert.equal(field._rows.length, 1, 'one box');
  assert.equal(field._rows[0].summary.textContent, '10:28 + 10:lt4:12:28');
  assert.deepEqual(form.getValue('geo'), ['10:28', '10:lt4:12:28']);
  field.container.querySelector('.h-edit-field-special-edit').click();
  await flush();
  assert.deepEqual(form.getValue('geo'), ['1', '2', '3'], 'the editor result (an array) becomes the values');
  field.setValue([]);
  assert.equal(form.validate().length, 1, 'required');
  await form.destroy();
});

test('inner groups are rendered inside their outer group; newTabs starts another tab set', () => {
  const element = host();
  const form = new HEditForm().attach(element, {
    apiClient,
    form: { groups: [
      { id: 'a', type: 'tabs', label: 'A', children: [{ name: 'a1' }] },
      { id: 'a-sub', type: 'group', inner: true, label: 'Sub', children: [{ name: 'a2' }] },
      { id: 'a-acc', type: 'accordion', inner: true, label: 'More', children: [{ name: 'a3' }] },
      { id: 'b', type: 'tabs', label: 'B', children: [{ name: 'b1' }] },
      { id: 'c', type: 'tabs', label: 'C', newTabs: true, children: [{ name: 'c1' }] }
    ] }
  }).render();
  assert.deepEqual(form.warnings, []);
  assert.equal(element.querySelectorAll('.h-edit-form-tabs').length, 2, 'two tab sets');
  const panel = element.querySelector('.h-edit-form-tab-panel');
  const sub = panel.querySelector('.h-edit-form-subgroup');
  assert.equal(sub.querySelector('.h-edit-form-subgroup-heading').textContent, 'Sub');
  assert.ok(sub.contains(form.getFieldWidget('a2').container));
  const inner = panel.querySelector('.h-edit-form-accordion.is-inner');
  assert.equal(inner.open, false);
  assert.ok(inner.contains(form.getFieldWidget('a3').container));

  form.showGroup('a', false);
  assert.equal('a2' in form.getValues(), false, 'an inner group is hidden with its outer group');
  form.showGroup('a', true);
  form.showGroup('a-sub', false);
  assert.equal(sub.hidden, true);
  assert.equal('a1' in form.getValues(), true);
});

test('an inner group without an outer group before it is an outer group', () => {
  const form = new HEditForm().attach(host(), {
    apiClient,
    form: { groups: [{ id: 'x', type: 'group', inner: true, children: [{ name: 'x1' }] }] }
  }).render();
  assert.equal(form.form.groups[0].inner, false);
  assert.equal(form.warnings.length, 1);
});

test('reorder (2026-12-08): drag icon with 2+ values; Down key and drop move a value; Cancel restores', async () => {
  const { form } = makeForm({
    form: { groups: [{ children: [
      { name: 'list', type: 'freetext', max: 0 },
      { name: 'one', type: 'freetext', max: 0 },
      { name: 'single', type: 'freetext', max: 1 }
    ] }] },
    values: { list: ['a', 'b', 'c'], one: ['x'], single: 's' }
  });
  const field = form.getFieldWidget('list');
  const handles = () => field._rows.map((row) => row.moveHandle);
  assert.ok(handles().every((handle) => handle && !handle.hidden), 'a drag icon on every value');
  assert.equal(form.getFieldWidget('one')._rows[0].moveHandle.hidden, true, 'one value: no drag icon');
  assert.equal(form.getFieldWidget('single')._rows[0].moveHandle, undefined, 'not repeatable: none');
  assert.equal(field.reorderCancel.hidden, true);

  const key = Object.assign(new Event('keydown'), { key: 'ArrowDown' });
  handles()[0].dispatchEvent(key);
  assert.deepEqual(form.getValues().list, ['b', 'a', 'c']);
  assert.equal(form.isDirty(), true);
  assert.equal(field.reorderCancel.hidden, false);

  // drag the last value onto the lower half of the first one: it goes second
  const [first, , last] = field._rows;
  last.moveHandle.dispatchEvent(new Event('pointerdown'));
  last.element.dispatchEvent(new Event('dragstart'));
  first.element.dispatchEvent(Object.assign(new Event('drop'), { clientY: 15 }));
  last.element.dispatchEvent(new Event('dragend'));
  assert.deepEqual(form.getValues().list, ['b', 'c', 'a']);

  field.reorderCancel.click();
  assert.deepEqual(form.getValues().list, ['a', 'b', 'c']);
  assert.equal(field.reorderCancel.hidden, true);
  assert.equal(form.isDirty(), false);
  await form.destroy();
});

test('reorder: no drag icons when read only or while values wait for "Show all values"', async () => {
  const { form } = makeForm({
    form: { groups: [{ children: [{ name: 'list', type: 'freetext', max: 0 }] }] },
    values: { list: ['a', 'b'] }, readOnly: true
  });
  assert.equal(form.getFieldWidget('list')._rows[0].moveHandle, undefined);
  await form.destroy();
  const { form: limited } = makeForm({
    form: { groups: [{ children: [{ name: 'list', type: 'freetext', max: 0 }] }] },
    values: { list: ['a', 'b', 'c'] }, valueLimit: 2
  });
  const field = limited.getFieldWidget('list');
  assert.ok(field._rows.every((row) => row.moveHandle.hidden), 'hidden while one value has no input');
  field._showPending();
  assert.ok(field._rows.every((row) => !row.moveHandle.hidden), 'shown after Show all values');
  await limited.destroy();
});
