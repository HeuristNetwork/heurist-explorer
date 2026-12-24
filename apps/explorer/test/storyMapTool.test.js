import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from '../../../shared/test/helpers/fakeDom.js';

const document = installFakeDom();
// HCardinalLayout of the editor
globalThis.Node ??= globalThis.HTMLElement;
const { StoryMapTool, withType, RANGE_LIMIT } = await import('../src/tools/storymap/StoryMapTool.js');
const { formValues, storyMapForm, valuesSettings } = await import('../src/tools/storymap/storyMapForm.js');
const { SINGLE_STORY_ID, normalizeStoryMapSettings } = await import('#shared/widgets/storymap/storyMapModel.js');

const CONSTS = {
  RT_PRESENTATION_SET: 50, DT_NAME: 1, DT_QUERY_STRING: 2, DT_EXPANSION_RULES: 3, DT_CONFIGURATION: 4,
  DT_PRESENTATION_TYPE: 5, TRM_PRESENTATION_STORYMAP: 6, RT_MAP_DOCUMENT: 7
};

const dbdefs = {
  dbconst: (code) => CONSTS[code] || 0,
  rectypes: () => [{ id: 10, name: 'Person' }, { id: 12, name: 'Place' }],
  rectypeName: (id) => ({ 10: 'Person', 12: 'Place' }[id] || `#${id}`),
  fields: () => [],
  field: () => null,
  fieldGlobal: () => null,
  localId: () => 0
};

const PRESETS = {
  1: { id: 1, title: 'Lives', query: 't:10', configuration: { story: { topicType: 10 } } },
  2: { id: 2, title: 'No query', query: null, configuration: { story: { topicType: 10 } } }
};

/** A story map tool with stubbed services; `calls` records the range queries and the stories shown. */
async function mountTool({ mode = 'viewer', source = null, ownMap = false, editRecord = undefined } = {}) {
  globalThis.sessionStorage?.clear?.();
  const calls = { queries: [], stories: [], mounted: [], published: [] };
  const host = document.createElement('div');
  document.body.append(host);
  const ownApi = { id: 'own-map', destroy: async () => { calls.mounted.push('map-destroyed'); } };
  const tool = new StoryMapTool({
    mode,
    apiClient: {
      get: async (path) => (path === '/records'
        ? { records: [{ rec_ID: 1, rec_Title: 'Lives', details: { 5: [6] } }, { rec_ID: 2, rec_Title: 'No query', details: { 5: [6] } }] }
        : { meta: { items: {} } })
    },
    getDbDefs: async () => dbdefs,
    getDataSource: () => source,
    getSelection: () => [77],
    getMap: async () => ({ id: 'explorer-map' }),
    openDesigner: async () => null,
    editRecord,
    publish: async (options) => { calls.published.push(options); },
    mountOwnMap: ownMap ? async (container) => { calls.mounted.push('map'); return ownApi; } : undefined,
    mountOwnTimeline: ownMap ? async () => { calls.mounted.push('timeline'); return { setQuery: async () => {}, setSelection: async () => {}, clearSelection: async () => {} }; } : undefined,
    runtime: { apiBaseUrl: '/api', database: 'test' }
  });
  tool.service.loadPreset = async (id) => structuredClone(PRESETS[id] || null);
  tool.service.queryIds = async (query, limit) => {
    calls.queries.push({ query, limit });
    return [101, 102];
  };
  tool.service.loadStory = async (settings, id) => {
    calls.stories.push(id);
    return { source: { id, title: `#${id}` }, elements: [] };
  };
  tool.attach(host);
  await tool.render();
  return { tool, host, calls, ownApi };
}

test('withType: the range of Show for has the topic type only', () => {
  assert.equal(withType('f:1:"x"', 10), 'f:1:"x" t:10');
  assert.deepEqual(withType([{ t: '10,12' }], 10), [{ t: '10,12' }, { t: '10' }]);
  assert.deepEqual(withType({ title: 'a' }, 10), [{ title: 'a' }, { t: '10' }]);
  assert.equal(withType('t:5', null), 't:5');
});

test('Show for: Story topics only for a story map with a query; Current result takes the result of Explorer', async () => {
  const { tool, host, calls } = await mountTool({ source: { request: { q: 't:10,12' } } });
  await tool.openPreset(1);
  await flush();
  const values = () => [...(host.querySelector('.h-presentation-scope-select')?.children || [])].map((option) => option.value);
  assert.deepEqual(values(), ['current', 'own', 'any']);
  // Story topics by default when there is a query (item 20f)
  assert.equal(tool.scope, 'own');
  assert.deepEqual(tool.rangeIds, [101, 102]);
  tool.scope = 'current';
  await tool._refreshRange();
  assert.deepEqual(calls.queries.at(-1), { query: 't:10,12 t:10', limit: RANGE_LIMIT });
  assert.deepEqual(tool.rangeIds, [101, 102]);
  await tool.openPreset(2);
  await flush();
  assert.deepEqual(values(), ['current', 'any']);
  assert.equal(tool.scope, 'any');
  await tool.destroy();
});

test('Show for = Any: no range query, all records of the type', async () => {
  const { tool, calls } = await mountTool();
  await tool.openPreset(1);
  const before = calls.queries.length;
  tool.scope = 'any';
  await tool._refreshRange();
  assert.equal(calls.queries.length, before);
  assert.equal(tool.rangeIds, null);
  await tool.destroy();
});

test('the story does not follow the selection of Explorer; a chosen topic is shown', async () => {
  const { tool, calls } = await mountTool();
  await tool.openPreset(1);
  await tool.setSelection([55]);
  await flush();
  assert.equal(calls.stories.includes(55), false);
  assert.equal(calls.stories.includes(77), false, 'the selection at start is not used');
  await tool._showTopic(101);
  await flush();
  assert.equal(calls.stories.at(-1), 101);
  assert.equal(tool.story.story.source.id, 101);
  await tool.destroy();
});

test('opened from the CMS designer: Show for = Story topics and the first topic is shown', async () => {
  const { tool, calls } = await mountTool();
  await tool.openPreset(1, { showSource: true });
  await flush();
  assert.equal(tool.scope, 'own');
  assert.deepEqual(calls.queries.at(-1).query, 't:10 t:10');
  assert.equal(tool.topicId, 101);
  await tool.destroy();
});

test('the editor opens the form of an existing story map', async () => {
  const { tool, host } = await mountTool({ mode: 'editor', ownMap: true });
  await tool.openPreset(1);
  await flush();
  assert.equal(tool.formPane.hidden, false);
  assert.ok(tool.form, 'the configuration form is shown');
  assert.equal(host.querySelector('.h-storymap-tool-form').hidden, false);
  await tool.destroy();
});

test('the editor has its own map and timeline; the story is drawn on it', async () => {
  const { tool, calls, ownApi } = await mountTool({ mode: 'editor', ownMap: true });
  await flush();
  await tool._ownMapReady;
  assert.deepEqual(calls.mounted.slice(0, 2), ['map', 'timeline']);
  assert.equal(await tool._mapApi(), ownApi);
  await tool.destroy();
  assert.ok(calls.mounted.includes('map-destroyed'));
});

test('View: Explorer\'s Map module only, no own map (item 25)', async () => {
  globalThis.sessionStorage?.setItem?.('h-storymap-own-map', 'true');
  const { tool, host, calls } = await mountTool({ ownMap: true });
  await tool.openPreset(1);
  assert.equal(tool.ownMapOn, false);
  assert.equal((await tool._mapApi()).id, 'explorer-map');
  assert.deepEqual(calls.mounted, []);
  assert.equal([...host.querySelectorAll('.h-presentation-btn')].some((item) => item.getAttribute('aria-label') === 'Own map'), false);
  await tool.destroy();
});

test('form: the story topic record type is required, the query is not; the type is kept', () => {
  const ids = { query: 2, rules: 3, mapDocument: 7 };
  const form = storyMapForm({ ids });
  const fields = form.groups[0].children;
  const type = fields.find((field) => field.name === 'topicType');
  const query = fields.find((field) => field.name === '2');
  assert.equal(type.req, 'required');
  // the shared record type picker (27q3 §17.4)
  assert.equal(type.source, 'rectypes');
  assert.equal(query.req, undefined);
  const settings = normalizeStoryMapSettings({ story: { topicType: 10 } });
  const values = formValues({ title: 'A', query: '', settings }, ids);
  assert.equal(values.topicType, '10');
  assert.equal(valuesSettings(values, ids).settings.story.topicType, 10);
});

test('editor: the own map and timeline are on the east for vertical and horizontal stories (item 25)', async () => {
  const { tool } = await mountTool({ mode: 'editor', ownMap: true });
  await tool.openPreset(1);
  await tool._ownMapReady;
  for (const layout of ['list', 'horizontal']) {
    tool.applied.presentation.layout = layout;
    tool._layout();
    assert.equal(tool.geo.parentElement, tool.layout.getRegionElement('east'));
    assert.equal(tool.layout.state.east.visible, true);
  }
  await tool.destroy();
});

test('editor: the form is collapsed and opened by its button; a missing required field opens it (item 25)', async () => {
  const { tool, host } = await mountTool({ mode: 'editor', ownMap: true });
  await tool.openPreset(1);
  const toggle = host.querySelector('.h-storymap-tool-form-toggle');
  assert.ok(toggle.querySelector('.fa-angles-left'));
  toggle.click();
  assert.equal(tool.layout.state.west.collapsed, true);
  assert.ok(toggle.querySelector('.fa-angles-right'));
  tool.form.validate = () => [{ field: 'name' }];
  const { HMsg } = await import('#shared/ui/HMsg.js');
  const flash = HMsg.showMsgFlash;
  HMsg.showMsgFlash = () => {};
  assert.equal(await tool._checkForm(), false);
  HMsg.showMsgFlash = flash;
  assert.equal(tool.layout.state.west.collapsed, false);
  await tool.destroy();
});

test('editor: the pen opens the record of the chosen story topic (item 25)', async () => {
  const edited = [];
  const { tool, calls } = await mountTool({ mode: 'editor', editRecord: async (id) => { edited.push(id); return { saved: true }; } });
  await tool.openPreset(1);
  assert.equal(tool.topicButton.disabled, true, 'no topic yet');
  await tool._showTopic(101);
  assert.equal(tool.topicButton.disabled, false);
  const before = calls.stories.length;
  await tool._editTopic();
  assert.deepEqual(edited, [101]);
  assert.equal(calls.stories.length, before + 1, 'the story is read again once');
  await tool.destroy();
  const view = await mountTool({ editRecord: async () => null });
  await view.tool.openPreset(1);
  assert.equal(view.tool.topicButton, null, 'not in the pane');
  assert.equal(view.tool.story.options.removeElement, undefined, 'no trash in the pane');
  await view.tool.destroy();
});

test('remove a story element: the link only, or the record (item 25)', async () => {
  const { HMsg } = await import('#shared/ui/HMsg.js');
  const original = { dlg: HMsg.showMsgDlg, close: HMsg.closeMsgDlg, err: HMsg.showMsgErr };
  const asked = [];
  const answers = [];
  const errors = [];
  HMsg.showMsgErr = (text) => { errors.push(text); };
  HMsg.closeMsgDlg = () => {};
  HMsg.showMsgDlg = (text, { buttons }) => {
    asked.push(buttons.map((button) => button.label));
    const index = answers.shift();
    setTimeout(() => buttons.at(index).onClick(), 0);
    return null;
  };
  const requests = [];
  let refuse = null;
  let changed = 1;
  const tool = new StoryMapTool({
    apiClient: { request: async (path, options) => {
      requests.push([options.method, path, options.method === 'DELETE' ? options.query : options.body]);
      if (options.method === 'DELETE' && refuse && !options.query?.force) {
        throw Object.assign(new Error('references'), { status: 409, details: { error: 'references', references: refuse } });
      }
      return { records: [{ rec_ID: '9' }], meta: { changed: { 1176: changed, 1089: changed } } };
    } },
    runtime: {}
  });
  tool.story = { story: { source: { id: 9 } } };
  const rule = (link) => normalizeStoryMapSettings({ story: { rule: { query: { t: 100, [link]: [{ t: 10 }] } } } });
  try {
    tool.applied = rule('lt:1176');
    answers.push(0);
    assert.deepEqual(await tool._removeElement(500), { removed: true });
    assert.deepEqual(asked[0], ['Yes', 'Yes and delete record', 'Cancel']);
    assert.deepEqual(requests.pop(), ['PATCH', '/records/500', { details: { 1176: [] }, detailsMatch: { 1176: '=9' } }]);

    tool.applied = rule('lf:1089');
    answers.push(0);
    await tool._removeElement(500);
    assert.deepEqual(requests.pop(), ['PATCH', '/records/9', { details: { 1089: [] }, detailsMatch: { 1089: '=500' } }]);
    changed = 0;
    answers.push(0);
    assert.deepEqual(await tool._removeElement(500), { removed: false }, 'nothing was taken away');
    assert.equal(errors.length, 1);

    requests.length = 0;
    answers.push(-1);
    assert.deepEqual(await tool._removeElement(500), { removed: false }, 'Cancel');
    assert.equal(requests.length, 0);

    // only the topic refers to the element: no second question
    refuse = { pointers: [{ rec_ID: '9', dty_ID: '1089' }], relationships: [] };
    asked.length = 0;
    answers.push(1);
    assert.deepEqual(await tool._removeElement(500), { removed: true });
    assert.equal(asked.length, 1);
    assert.deepEqual(requests.at(-1), ['DELETE', '/records/500', { force: 1 }]);

    // another record too: asked, Cancel keeps the record
    refuse.pointers.push({ rec_ID: '77', dty_ID: '5' });
    requests.length = 0;
    asked.length = 0;
    answers.push(1, -1);
    assert.deepEqual(await tool._removeElement(500), { removed: false });
    assert.equal(asked.length, 2);
    assert.equal(requests.some(([, , query]) => query?.force), false);

    // a complex rule and a single story: the record only
    refuse = null;
    for (const settings of [rule('rt:5'), normalizeStoryMapSettings({ story: { single: true } })]) {
      tool.applied = settings;
      asked.length = 0;
      answers.push(0);
      assert.deepEqual(await tool._removeElement(500), { removed: true });
      assert.deepEqual(asked, [['Delete record', 'Cancel']]);
      assert.equal(requests.at(-1)[0], 'DELETE');
    }
  } finally {
    Object.assign(HMsg, { showMsgDlg: original.dlg, closeMsgDlg: original.close, showMsgErr: original.err });
  }
});

test('List: the story is hidden, the List is shown', async () => {
  const { tool, host } = await mountTool();
  await tool.openPreset(1);
  // HPresentationList itself does not run in the fake DOM; the tool hides its parts before it renders
  await tool.toggleList(true).catch(() => null);
  assert.equal(tool.content.hidden, true);
  assert.equal(tool.toolbar.hidden, true);
  assert.ok(host.querySelector('.h-storymap-tool-list-mode'));
  await tool.toggleList(false);
  assert.equal(tool.content.hidden, false);
  await tool.destroy();
});

test('editor: the form is on the west of HCardinalLayout, the story in the center', async () => {
  const { tool } = await mountTool({ mode: 'editor', ownMap: true });
  await tool.openPreset(1);
  await flush();
  assert.ok(tool.layout, 'HCardinalLayout');
  assert.equal(tool.formPane.parentElement, tool.layout.getRegionElement('west'));
  assert.equal(tool.content.parentElement, tool.layout.getRegionElement('center'));
  assert.notEqual(tool.formPane.parentElement, tool.main);
  // horizontal stories: the form stays on the west
  tool.applied.presentation.layout = 'horizontal';
  tool._layout();
  assert.equal(tool.formPane.parentElement, tool.layout.getRegionElement('west'));
  assert.equal(tool.view.hidden, false);
  await tool.destroy();
});

test('Publish: a message without a story topic, else the story map with the chosen topic', async () => {
  const { tool, calls } = await mountTool();
  await tool.openPreset(1);
  const shown = [];
  const { HMsg } = await import('#shared/ui');
  const original = HMsg.showMsgDlg;
  HMsg.showMsgDlg = (text) => { shown.push(text); return null; };
  try {
    tool.topicId = 0;
    await tool._publish();
    assert.equal(calls.published.length, 0);
    assert.equal(shown.length, 1);
    await tool._showTopic(101);
    await tool._publish();
    assert.deepEqual(calls.published.map(({ presetId, topic }) => ({ presetId, topic })), [{ presetId: 1, topic: 101 }]);
  } finally {
    HMsg.showMsgDlg = original;
  }
  await tool.destroy();
});

test('Close and clear: no story map, the pane minimised (27q3 §13)', async () => {
  const { tool, host } = await mountTool();
  let minimised = 0;
  tool.tool.minimizePane = () => { minimised += 1; return true; };
  await tool.openPreset(1);
  await tool._showTopic(101);
  await tool.closeAndClear();
  assert.equal(tool.preset, null);
  assert.equal(tool.topicId, 0);
  assert.equal(minimised, 1);
  assert.equal(host.querySelector('.h-storymap-tool-picker-input'), null);
  await tool.destroy();
});

test('form switches: optional properties and help tips above the form, kept in the browser', async () => {
  globalThis.localStorage?.clear?.();
  const { tool, host } = await mountTool();
  const switches = [...(tool.formPane.querySelector('.h-presentation-form-switches')?.querySelectorAll('input') || [])];
  assert.equal(switches.length, 2);
  assert.equal(switches[0].checked, false, 'optional properties hidden by default');
  assert.equal(switches[1].checked, true, 'help tips shown by default');
  await tool.destroy();
});

test('Add story element: lt fills the field of the element, lf appends the element to the topic (2026-12-10)', async () => {
  const requests = [];
  const added = [];
  const tool = new StoryMapTool({
    apiClient: { request: async (path, options) => { requests.push([options.method, path, options.body]); return { records: [{ rec_ID: '9' }] }; } },
    addRecord: async (type, options) => { added.push([type, options]); return { saved: true, recordId: 500 }; },
    runtime: {}
  });
  tool.applied = normalizeStoryMapSettings({ story: { rule: { query: { t: 100, 'lt:1176': [{ t: 10 }] } } } });
  assert.equal(tool._addElementReason(), '');
  assert.deepEqual(await tool._addElement(9), { saved: true, recordId: 500 });
  assert.deepEqual(added[0], [100, { values: { 1176: ['9'] } }]);
  assert.equal(requests.length, 0, 'the topic is not changed');
  tool.applied = normalizeStoryMapSettings({ story: { rule: { query: { t: 100, 'lf:1089': [{ t: 1118 }] } } } });
  await tool._addElement(9);
  assert.deepEqual(added[1], [100, {}]);
  assert.deepEqual(requests[0].slice(0, 1).concat(requests[0][2]), ['PATCH', { detailsAdd: { 1089: ['500'] } }]);
  assert.match(requests[0][1], /\/9$/);
  tool.applied = normalizeStoryMapSettings({ story: { rule: { query: { t: 100, 'rt:5': [] } } } });
  assert.match(tool._addElementReason(), /complex/);
  assert.deepEqual(await tool._addElement(9), { saved: false });
});

test('single story (item 20): the form hides what belongs to a topic; the query is the one of the elements', () => {
  const ids = { query: 2, rules: 3, mapDocument: 7 };
  const fields = storyMapForm({ ids }).groups.flatMap((group) => group.children);
  const hidden = fields.filter((field) => field.showWhen?.single === false).map((field) => field.name);
  assert.deepEqual(hidden, ['topicType', '2', '3', 'startTemplate', 'endTemplate', 'intro', 'topicBackground']);
  assert.deepEqual(fields.find((field) => field.name === 'elementsQuery').showWhen, { single: true });
  assert.equal(fields[1].name, 'single');
  assert.equal(fields[1].req, 'recommended', 'shown without Optional properties');
  const settings = normalizeStoryMapSettings({ story: { single: true } });
  const values = formValues({ title: 'A', query: 't:48', settings }, ids);
  assert.equal(values.elementsQuery, 't:48');
  assert.equal(values['2'], '');
  const read = valuesSettings({ ...values, 2: 't:10', topicType: '10' }, ids);
  assert.equal(read.query, 't:48');
  assert.equal(read.settings.story.topicType, null);
  assert.equal(valuesSettings({ ...values, 2: 't:10', single: false }, ids).query, 't:10');
});

test('single story: shown at once without Show for, published without a topic', async () => {
  PRESETS[3] = { id: 3, title: 'War', query: [{ t: '48' }], configuration: { story: { single: true } } };
  const { tool, host, calls } = await mountTool();
  await tool.openPreset(3);
  await flush();
  assert.deepEqual(calls.stories, [SINGLE_STORY_ID]);
  assert.equal(host.querySelector('.h-presentation-scope-select'), null);
  assert.equal(tool._elementType(), 48);
  await tool._publish();
  assert.equal(calls.published[0].single, true);
  await tool.openPreset(1);
  await flush();
  assert.ok(host.querySelector('.h-presentation-scope-select'));
  assert.equal(tool.story.story, null, 'the single story is gone');
  await tool.destroy();
});

test('single story: the editor of the elements query works on its own field and accepts one record type', async () => {
  const { tool } = await mountTool();
  const seen = [];
  let result = '[{"t":"48"}]';
  const editor = tool._elementsEditor({
    json: false,
    edit: async (value, context) => { seen.push(context.getValue(2)); context.setValue(2, 'x'); return result; },
    actionsFor: () => [{ label: '', run: async () => result }]
  }, { query: 2 });
  const written = [];
  const context = { getValue: () => 'topics', setValue: (name) => written.push(name) };
  assert.equal(await editor.edit('t:48', context), result);
  assert.deepEqual(seen, ['t:48']);
  assert.deepEqual(written, []);
  const { HMsg } = await import('#shared/ui/HMsg.js');
  const shown = HMsg.showMsgErr;
  let errors = 0;
  HMsg.showMsgErr = () => { errors += 1; };
  result = '[{"t":"48,12"}]';
  assert.equal(await editor.edit('t:48', context), undefined);
  assert.equal(await editor.actionsFor(context)[0].run('t:48', context, null), undefined);
  HMsg.showMsgErr = shown;
  assert.equal(errors, 2);
  await tool.destroy();
});

test('background map per topic (item 19b): a checkbox below Background map, not for a single story', () => {
  const ids = { query: 2, rules: 3, mapDocument: 7 };
  const fields = storyMapForm({ ids }).groups.find((group) => group.id === 'mapping').children;
  assert.deepEqual(fields.slice(0, 2).map((field) => field.name), ['background', 'topicBackground']);
  assert.deepEqual(fields[1].showWhen, { single: false });
  const settings = normalizeStoryMapSettings({ map: { background: { fromTopic: true } } });
  const values = formValues({ title: 'A', query: '', settings }, ids);
  assert.equal(values.topicBackground, true);
  assert.deepEqual(valuesSettings(values, ids).settings.map.background, { mapDocument: null, timeFilter: false, fromTopic: true });
  assert.equal(valuesSettings({ ...values, topicBackground: false }, ids).settings.map.background, null);
});

test('a new story map is a single story; an opened one is not changed', async () => {
  const { tool, host } = await mountTool({ mode: 'editor' });
  await tool.newStoryMap();
  assert.equal(tool.form.getValue('single'), true);
  assert.equal(host.querySelector('.h-presentation-scope-select'), null);
  assert.equal(tool.hasUnsavedChanges(), false);
  await tool.openPreset(1);
  assert.equal(tool.values.settings.story.single, undefined);
  await tool.destroy();
});

test('editor: Save under the form, primary with changes; the browser asks before leaving (2026-12-24)', async (t) => {
  const fakeWindow = globalThis.window;
  globalThis.window = new EventTarget();
  t.after(() => { globalThis.window = fakeWindow; });
  const { tool, host } = await mountTool({ mode: 'editor' });
  await tool.openPreset(1);
  const button = host.querySelector('.h-storymap-tool-apply');
  assert.equal(button.textContent, 'Save');
  assert.equal(button.classList.contains('h-btn-primary'), false);
  const leave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    globalThis.window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.equal(leave(), false, 'no question without changes');
  tool._changed('title');
  assert.equal(button.classList.contains('h-btn-primary'), true);
  assert.equal(leave(), true, 'unsaved changes: the browser asks');
  await tool.destroy();
  assert.equal(leave(), false, 'no listener after destroy');
});
