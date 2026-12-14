import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { QuerySourceEditor } = await import('../src/widgets/query-source/QuerySourceEditor.js');

function editor(onApply) {
  const qse = new QuerySourceEditor({ dbdefs: {}, onApply });
  qse.setDataSource({ reference: { type: 'query', key: 'q1' }, title: '', request: { q: 't:10' }, presentation: {} });
  return qse;
}

test('applying a presentation dialog applies the draft to the modules at once (no Test button)', async () => {
  const applied = [];
  const qse = editor((source) => applied.push(source));
  qse.draft.presentation.map = { geoFields: ['10:28'] };
  qse._settingsChanged();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(applied.length, 1);
  assert.deepEqual(applied[0].presentation.map.geoFields, ['10:28']);
  assert.equal(qse.isDirty(), true, 'still to be saved as a Query Source');
});

test('a cancelled dialog applies nothing', async () => {
  const applied = [];
  const qse = editor((source) => applied.push(source));
  qse._showEditorDialog = async () => null;
  await qse._openFieldEditor('Time fields', { setRecordType() { return this; }, setValue() { return this; } }, [], () => {});
  assert.equal(applied.length, 0);
});

test('closing the Expansion rules dialog with Cancel (or an unchanged Apply) does not update the DataSource', async () => {
  const { HRuleBuilder } = await import('../src/widgets/query-source/helpers/HRuleBuilder.js');
  const open = HRuleBuilder.prototype.open;
  const applied = [];
  const qse = editor((source) => applied.push(source));
  qse.draft.request.rules = [{ query: { lt: [] }, levels: [] }];
  qse._ensureRecordTypeConsistency = async () => true;
  try {
    HRuleBuilder.prototype.open = async () => null; // Cancel
    await qse.openRuleBuilder();
    HRuleBuilder.prototype.open = async () => [{ query: { lt: [] }, levels: [] }]; // Apply, nothing changed
    await qse.openRuleBuilder();
    assert.equal(applied.length, 0);
    HRuleBuilder.prototype.open = async () => [{ query: { lf: [] }, levels: [] }]; // Apply, changed
    await qse.openRuleBuilder();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(applied.length, 1);
    assert.deepEqual(applied[0].request.rules, [{ query: { lf: [] }, levels: [] }]);
  } finally {
    HRuleBuilder.prototype.open = open;
  }
});

test('changing the record type detaches without asking; the Query Source name goes (2026-12-14)', async () => {
  const { HMsg } = await import('#shared/ui');
  const show = HMsg.showMsgDlg;
  const asked = [];
  HMsg.showMsgDlg = (message) => { asked.push(message); };
  const qse = new QuerySourceEditor({ dbdefs: {} });
  qse.attach(document.createElement('div')).render();
  qse.setDataSource({ reference: { type: 'source', id: 7, key: 'source:7' }, title: 'People', request: { q: 't:10', rules: [{ levels: [] }] }, presentation: {} });
  const label = qse.container.querySelector('.h-qse-source-title');
  assert.equal(label.hidden, false);
  assert.match(label.innerHTML, /People/);
  try {
    qse.draft.request.q = 't:12';
    assert.equal(await qse._ensureRecordTypeConsistency(), true);
    assert.equal(asked.length, 0, 'no dialog');
    assert.equal(qse.draft.request.q, 't:12');
    assert.equal(qse.draft.reference.type, 'query');
    assert.deepEqual(qse.draft.request.rules, []);
    assert.equal(label.hidden, true);
  } finally {
    HMsg.showMsgDlg = show;
    await qse.destroy();
  }
});

test('the Query Source name: shown while attached, hidden after Clear, above the query or the buttons', async () => {
  const qse = new QuerySourceEditor({ dbdefs: {} });
  qse.attach(document.createElement('div')).render();
  const root = qse.container;
  const label = root.querySelector('.h-qse-source-title');
  assert.equal(label.hidden, true, 'a blank draft has no name');
  qse.setDataSource({ reference: { type: 'query', id: null, key: 'query:draft' }, title: 'Draft', request: { q: 't:10' }, presentation: {} });
  assert.equal(label.hidden, true, 'not attached');
  qse.setDataSource({ reference: { type: 'source', id: 7, key: 'source:7' }, title: 'People <b>', request: { q: 't:10' }, presentation: {} });
  assert.equal(label.hidden, false);
  assert.match(label.innerHTML, /People &lt;b&gt;/);
  assert.equal(label.parentElement, qse._row, 'vertical: above the query');
  qse.setOrientation('horizontal');
  assert.equal(label.parentElement, qse._p2, 'horizontal: above the buttons');
  qse.clearSettings();
  assert.equal(label.hidden, true);
  await qse.destroy();
});

test('the inline presentation settings and More/Less are off by default (2026-12-14)', async () => {
  const qse = new QuerySourceEditor({ dbdefs: {}, expanded: true });
  qse.attach(document.createElement('div')).render();
  const root = qse.container;
  assert.equal(root.querySelector('.h-qse-advanced').hidden, true);
  assert.equal(root.querySelector('.h-qse-toggle-advanced').hidden, true);
  qse.setExpanded(true);
  assert.equal(root.querySelector('.h-qse-advanced').hidden, true);
  await qse.destroy();
});

test('render: five panes, the sentence in p3, Layout and More/Less buttons in p5', async () => {
  const changes = [];
  const qse = new QuerySourceEditor({ dbdefs: {}, advanced: true, onExpandedChange: (value) => changes.push(value), onHelp: () => {} });
  qse.attach(document.createElement('div')).render();
  const root = qse.container;
  for (const pane of ['h-qse-p1', 'h-qse-p2', 'h-qse-p3', 'h-qse-advanced', 'h-qse-p5']) {
    assert.ok(root.querySelector(`.${pane}`), pane);
  }
  assert.ok(root.classList.contains('is-vertical'));
  assert.ok(root.querySelector('.h-qse-p3').querySelector('.h-fih-sentence'), 'sentence placed in p3');
  assert.equal(qse.actionsSlot.parentElement, root.querySelector('.h-qse-p2'));
  assert.equal(root.querySelector('.h-qse-advanced').hidden, true);
  assert.equal(root.querySelector('.h-qse-sentence-show').parentElement, root.querySelector('.h-qse-p0'));
  const icon = (selector) => root.querySelector(selector).innerHTML;
  const more = root.querySelector('.h-qse-toggle-advanced');
  assert.equal(more.parentElement, root.querySelector('.h-qse-p5'));
  assert.match(icon('.h-qse-toggle-advanced'), /fa-angles-down/);
  assert.match(icon('.h-qse-layout'), /fa-ellipsis-vertical/);
  more.click();
  assert.equal(root.querySelector('.h-qse-advanced').hidden, false);
  assert.deepEqual(changes, [true]);
  assert.match(icon('.h-qse-toggle-advanced'), /fa-angles-up/);
  root.querySelector('.h-qse-layout').click();
  assert.ok(root.classList.contains('is-horizontal'));
  assert.ok(!root.classList.contains('is-vertical'));
  assert.match(icon('.h-qse-layout'), /fa-ellipsis"/);
  assert.match(icon('.h-qse-toggle-advanced'), /fa-angles-left/);
  more.click();
  assert.match(icon('.h-qse-toggle-advanced'), /fa-angles-right/);
  await qse.destroy();
});

test('render: the query sentence is hidden by default; glasses show it, × hides it', async () => {
  const qse = new QuerySourceEditor({ dbdefs: {} });
  qse.attach(document.createElement('div')).render();
  const root = qse.container;
  const p3 = root.querySelector('.h-qse-p3');
  const show = qse._sentenceShow;
  const hide = qse._sentenceHide;
  assert.equal(show.parentElement, root.querySelector('.h-qse-p0'), 'glasses: third button in p0');
  assert.equal(hide.parentElement, p3, '× in the sentence pane');
  assert.ok(p3.classList.contains('is-off'));
  assert.equal(show.hidden, false);
  show.click();
  assert.ok(!p3.classList.contains('is-off'));
  assert.equal(show.hidden, true);
  hide.click();
  assert.ok(p3.classList.contains('is-off'));
  assert.equal(show.hidden, false);
  await qse.destroy();
});

test('horizontal fit: wrap when the height allows, otherwise drop captions, then shrink the query', async () => {
  const qse = new QuerySourceEditor({ dbdefs: {}, orientation: 'horizontal', expanded: true, advanced: true });
  qse.attach(document.createElement('div')).render();
  const root = qse.container;
  qse._p5.offsetWidth = 22;
  const fit = (width, height) => { qse._row.clientWidth = width; qse._row.clientHeight = height; qse._fitHorizontal(); };
  // 2 buttons in p2 (no Save/Add attached here), 4 config buttons + Title in p4
  fit(1400, 30);
  assert.equal(root.classList.contains('is-collapsed'), false, 'captions fit in one row');
  assert.equal(root.style['--qse-btn-w'], '90px');
  fit(1150, 30);
  assert.equal(root.classList.contains('is-collapsed'), true, 'one row only: captions dropped');
  assert.equal(root.classList.contains('is-wrapped'), false);
  fit(1150, 64);
  assert.equal(root.classList.contains('is-collapsed'), false, 'two rows allowed: wrapped with captions');
  assert.equal(root.classList.contains('is-wrapped'), true);
  qse.setOrientation('vertical');
  assert.equal(root.classList.contains('is-wrapped'), false, 'vertical clears the horizontal fit');
  await qse.destroy();
});

test('horizontal: the query fills the pane height; the vertical resize height comes back', async () => {
  const qse = new QuerySourceEditor({ dbdefs: {} });
  qse.attach(document.createElement('div')).render();
  const query = qse.container.querySelector('.h-qse-query');
  query.style.height = '180px';
  qse.setOrientation('horizontal');
  assert.equal(query.style.height, '', 'no fixed height in the north pane');
  qse.setOrientation('vertical');
  assert.equal(query.style.height, '180px');
  await qse.destroy();
});

test('Inline Query Source editor (configuration): settings and More/Less offered, the read-only name hidden', async () => {
  const qse = new QuerySourceEditor({ dbdefs: {}, expanded: true });
  qse.attach(document.createElement('div')).render();
  const root = qse.container;
  qse.setDataSource({ reference: { type: 'source', id: 7, key: 'source:7' }, title: 'People', request: { q: 't:10' }, presentation: {} });
  const label = root.querySelector('.h-qse-source-title');
  assert.equal(label.hidden, false);
  qse.setAdvanced(true);
  assert.equal(root.querySelector('.h-qse-advanced').hidden, false);
  assert.equal(root.querySelector('.h-qse-toggle-advanced').hidden, false);
  assert.equal(label.hidden, true);
  qse.setAdvanced(false);
  assert.equal(root.querySelector('.h-qse-advanced').hidden, true);
  assert.equal(label.hidden, false);
  await qse.destroy();
});
