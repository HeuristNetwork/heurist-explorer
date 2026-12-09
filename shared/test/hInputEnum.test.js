import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from './helpers/fakeDom.js';

const document = installFakeDom();
const { createHInput } = await import('../src/widgets/form/inputs/createHInput.js');
const { StaticSource } = await import('../src/data/valueSources/index.js');

const terms = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, label: `Term ${i + 1}`, depth: 1 }));
const host = () => { const element = document.createElement('div'); document.body.append(element); return element; };
const choiceLabels = (input) => input.listHost.querySelectorAll('label').map((label) => label.querySelector('span').textContent);

test('select presentation is a combobox over the terms', async () => {
  const changes = [];
  const element = host();
  element.addEventListener('h-input-change', (event) => changes.push(event.detail.value));
  const input = createHInput('enum', element, { terms: terms(3), value: 2, suppressLabel: true });
  assert.ok(input.combo, 'combobox rendered');
  assert.equal(input.combo.buttonText.textContent, 'Term 2');
  await input.combo.open();
  input.combo.picker.pick({ value: 3 });
  assert.equal(input.getValue(), 3);
  assert.deepEqual(changes, [3]);
  input.setValue(null);
  assert.equal(input.getValue(), null);
});

test('empty label: the first item of a single select, and it takes the value back', async () => {
  const changes = [];
  const element = host();
  element.addEventListener('h-input-change', (event) => changes.push(event.detail.value));
  const input = createHInput('enum', element, { terms: [{ id: 'a', label: 'Template A' }], value: 'a', emptyLabel: 'Built-in', suppressLabel: true });
  assert.equal(input.combo.buttonText.textContent, 'Template A');
  await input.combo.open();
  const items = input.combo.picker.items ?? input.combo.picker._items;
  assert.deepEqual(items.map((item) => item.label), ['Built-in', 'Template A']);
  input.combo.picker.pick(items[0]);
  assert.equal(input.getValue(), null);
  assert.deepEqual(changes, [null]);
  assert.equal(input.combo.buttonText.textContent, 'Built-in');
  await input.combo.open();
  input.combo.picker.pick(items[1]);
  assert.equal(input.getValue(), 'a');
});

test('empty label of a multiple select is only the text of the button', async () => {
  const input = createHInput('enum', host(), { terms: terms(2), multiple: true, emptyLabel: 'All' });
  await input.combo.open();
  const items = input.combo.picker.items ?? input.combo.picker._items;
  assert.equal(items.length, 2);
});

test('multiple select returns an array of numbers', () => {
  const input = createHInput('enum', host(), { terms: terms(3), multiple: true, value: ['1', 3] });
  assert.deepEqual(input.getValue(), [1, 3]);
});

test('checkbox list below the threshold is explicit, without a picker', async () => {
  const input = createHInput('enum', host(), { terms: terms(5), mode: 'checkbox', value: [2] });
  await flush();
  assert.deepEqual(choiceLabels(input), ['Term 1', 'Term 2', 'Term 3', 'Term 4', 'Term 5']);
  assert.equal(input.moreHost, undefined);
  input.choices[3].checked = true;
  input.choices[3].fire('change');
  assert.deepEqual(input.getValue(), [2, 4]);
});

test('a long radio list is truncated, with a picker for the rest', async () => {
  const changes = [];
  const element = host();
  element.addEventListener('h-input-change', (event) => changes.push(event.detail.value));
  const input = createHInput('enum', element, { terms: terms(8), mode: 'radio', listThreshold: 3 });
  await flush();
  assert.deepEqual(choiceLabels(input), ['Term 1', 'Term 2', 'Term 3']);
  assert.equal(input.moreHost.hidden, false);
  // picking from the picker adds the value to the list, selected
  input.moreCombo.picker.pick({ value: 7 });
  assert.equal(input.getValue(), 7);
  assert.deepEqual(choiceLabels(input), ['Term 1', 'Term 2', 'Term 3', 'Term 7']);
  assert.equal(input.choices[3].checked, true);
  assert.deepEqual(changes, [7]);
});

test('text values stay strings and show counts', async () => {
  const source = new StaticSource([{ value: 'France', label: 'France', count: 4 }, { value: '12', label: '12', count: 1 }]);
  const input = createHInput('enum', host(), { source, numeric: false, mode: 'checkbox', value: ['12'] });
  await flush();
  assert.deepEqual(input.getValue(), ['12']);
  assert.equal(input.listHost.querySelectorAll('.h-input-enum-count').length, 2);
});

test('a failing source switches to the fallback source', async () => {
  const failing = { load: async () => { throw new Error('offline'); } };
  const input = createHInput('enum', host(), {
    source: failing, fallbackSource: new StaticSource([[1, 'One']]), mode: 'checkbox'
  });
  await flush();
  assert.deepEqual(choiceLabels(input), ['One']);
});

test('list counts style and alignment are list classes (default: brackets beside the label)', async () => {
  const plain = createHInput('enum', host(), { terms: terms(2), mode: 'radio' });
  assert.ok(plain.listHost.classList.contains('h-input-enum-counts-brackets'));
  assert.ok(!plain.listHost.classList.contains('h-input-enum-counts-right'));
  const badge = createHInput('enum', host(), { terms: terms(2), mode: 'radio', countsMode: 'badge', countsAlign: 'right' });
  assert.ok(badge.listHost.classList.contains('h-input-enum-counts-badge'));
  assert.ok(badge.listHost.classList.contains('h-input-enum-counts-right'));
  const none = createHInput('enum', host(), { terms: terms(2), countsMode: 'none' });
  assert.equal(none.combo.options.showCounts, false);
});

test('a disabled term of a radio list is shown and can not be chosen (plan 27g §6)', async () => {
  const input = createHInput('enum', host(), { terms: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', disabled: true }], mode: 'radio' });
  await flush();
  const labels = input.listHost.querySelectorAll('label');
  assert.equal(labels[0].querySelector('input').disabled, false);
  assert.equal(labels[1].querySelector('input').disabled, true);
  assert.ok(labels[1].classList.contains('is-disabled'));
  input.setReadOnly(false);
  assert.equal(labels[1].querySelector('input').disabled, true, 'still disabled when the input is editable again');
});

test('hierarchy line sits above the label; a collapsible label toggles the control', () => {
  const element = host();
  const input = createHInput('enum', element, { terms: terms(2), label: 'Type', hierarchy: 'Event > Person', collapsible: true });
  assert.equal(element.children[0].className, 'h-form-input-hierarchy');
  assert.equal(element.children[0].textContent, 'Event > Person');
  assert.ok(element.classList.contains('is-collapsible'));
  assert.ok(!element.classList.contains('is-collapsed'));
  input.label.fire('click');
  assert.ok(element.classList.contains('is-collapsed'));
  assert.equal(input.label.getAttribute('aria-expanded'), 'false');
  input.label.fire('click');
  assert.ok(!element.classList.contains('is-collapsed'));
});

test('an empty list says so', async () => {
  const input = createHInput('enum', host(), { terms: [], mode: 'checkbox' });
  await flush();
  assert.equal(input.listHost.querySelector('.h-input-enum-empty')?.textContent, 'No values');
});

test('date bounds note: year alone on year boundaries, prehistoric years readable (widget needs a browser: flatpickr)', async () => {
  const { boundsNote } = await import('../src/widgets/form/inputs/HInputDate.js');
  assert.equal(boundsNote('-1000000000-01-01', '2026-09-18'), '-1000000000 – 2026-09-18');
  assert.equal(boundsNote('1850-01-01', '1850-12-31'), '1850');
  assert.equal(boundsNote(null, '2000-01-01'), '');
});

test('single-choice list: no radio circles; clicking the selected item clears it', async () => {
  const changes = [];
  const element = host();
  element.addEventListener('h-input-change', (event) => changes.push(event.detail.value));
  const input = createHInput('enum', element, { terms: terms(3), mode: 'radio', value: 2 });
  await flush();
  assert.ok(input.listHost.classList.contains('h-input-enum-single'));
  const selected = input.choices[1];
  assert.equal(selected.checked, true);
  selected.fire('click');
  assert.equal(input.getValue(), null);
  assert.equal(selected.checked, false);
  assert.deepEqual(changes, [null]);
  // clicking another item still selects it (change)
  input.choices[2].checked = true;
  input.choices[2].fire('click');
  input.choices[2].fire('change');
  assert.equal(input.getValue(), 3);
});

test('slider scale reads signed years: -0500-01-01 … 12000-06-01; deep time and partial dates are not on it', async () => {
  const { sliderDay, sliderDate } = await import('../src/widgets/form/inputs/HInputDate.js');
  for (const value of ['1850-07-15', '0000-12-31', '-0500-01-01', '-0001-12-31', '-12000-06-01', '12000-06-01']) {
    assert.equal(sliderDate(sliderDay(value)), value, `${value} round-trips`);
  }
  assert.ok(sliderDay('-0500-01-01') < sliderDay('-0100-01-01'), '500 BCE before 100 BCE');
  assert.ok(sliderDay('-0001-12-31') < sliderDay('0000-01-01'));
  assert.equal(sliderDay('0000-01-01') - sliderDay('-0001-12-31'), 1, 'consecutive days across year 0');
  for (const value of ['-1000000000-01-01', '1850', '1850-07', '2023-02-30', '', null]) {
    assert.equal(sliderDay(value), null, `${value} is not on the slider scale`);
  }
});

test('typed dates: years of 4 digits with the sign, month and day of 2 (2026-12-09)', async () => {
  const { normalizeDateText } = await import('../src/widgets/form/inputs/HInputDate.js');
  const cases = {
    480: '0480', '0480': '0480', '-375': '-0375', '-20000': '-20000', '1480-7': '1480-07', '1480-07': '1480-07',
    '480-7-15': '0480-07-15', '1624-05-03': '1624-05-03', '00480': '0480', ' circa 1500 ': 'circa 1500', '': ''
  };
  for (const [typed, stored] of Object.entries(cases)) assert.equal(normalizeDateText(typed), stored, typed);
});

test('typed years, months and BCE years stay in the input; full dates go to the calendar (2026-12-09)', async () => {
  const { keepTypedDates } = await import('../src/widgets/form/inputs/HInputDate.js');
  const calls = [];
  const input = { value: '' };
  const picker = {
    setDate: (date) => { calls.push(['setDate', date]); input.value = String(date ?? ''); },
    clear: () => { calls.push(['clear']); input.value = ''; }
  };
  keepTypedDates(picker, input);
  const typed = (text) => {
    calls.length = 0;
    input.value = text;
    // as flatpickr on blur, Enter and a click outside
    picker.setDate(input.value, true, 'Y-m-d');
    return input.value;
  };
  assert.equal(typed('480'), '0480');
  assert.deepEqual(calls, [['clear']], 'the calendar holds no date');
  assert.equal(typed('-10000'), '-10000');
  assert.equal(typed('1480-07'), '1480-07');
  assert.equal(typed('-375'), '-0375');
  assert.equal(typed('480-7-15'), '0480-07-15');
  assert.deepEqual(calls, [['setDate', '0480-07-15']], 'a full date goes to the calendar');
  assert.equal(typed('1624-05-03'), '1624-05-03');
  typed('');
  assert.deepEqual(calls, [['setDate', '']], 'empty: as flatpickr');
});
