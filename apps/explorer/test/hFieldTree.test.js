import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal DOM stand-in: HFieldTree._renderBody only builds buttons/divs.
function fakeElement(tag) {
  return {
    tag, children: [], textContent: '', className: '', disabled: false, dataset: {},
    classList: { add() {} },
    append(...nodes) {
      for (const node of nodes) {
        if (typeof node === 'string') this.textContent += node;
        else this.children.push(node);
      }
    },
    replaceChildren() { this.children = []; },
    addEventListener() {}
  };
}
globalThis.document ??= { createElement: fakeElement };

const { fieldCodePath, fieldPathCode, fieldPathTitle } = await import('../../../shared/src/data/fieldPathCodes.js');
const { HFieldTree } = await import('../../../shared/src/widgets/field-tree/HFieldTree.js');

/** Top-level labels rendered for a scope (leaf text is set before its type badge is appended). */
function labelsFor(scope) {
  const tree = new HFieldTree({ dbdefs: { rectypeName: () => '' } });
  Object.assign(tree, {
    _body: fakeElement('div'),
    _rtyId: scope.rtyId,
    _builderMode: scope.builderMode === true,
    _includeHeaders: scope.includeHeaders !== false,
    _showMetadata: scope.showMetadata === true,
    _excludedFields: new Set()
  });
  tree._renderBody();
  return tree._body.children.map((node) => node.textContent);
}

test('no record type in the Filter Builder -> any field + title + metadata', () => {
  const labels = labelsFor({ rtyId: '', builderMode: true, showMetadata: true });
  assert.equal(labels[0], 'Any field');
  for (const label of ['Title', 'ID', 'Added', 'Modified', 'Creator', 'URL', 'Owner', 'Visibility']) {
    assert.ok(labels.includes(label), `missing ${label}`);
  }
});

test('no record type outside the Filter Builder still asks for one', () => {
  assert.deepEqual(labelsFor({ rtyId: '' }), ['Choose a record type first']);
});

// Relationship support: a relmarker is a `related` branch that starts with the
// Relationship record's own conditions.
const RELATION_DBDEFS = {
  rectypeName: (id) => ({ 10: 'Person', 1: 'Record relationship' }[id] || ''),
  dbconst: (name) => ({ RT_RELATION: 1, DT_PRIMARY_RESOURCE: 7, DT_TARGET_RESOURCE: 5, DT_RELATION_TYPE: 6 }[name] ?? null),
  fields: (rty) => (rty === 1
    ? [{ id: 7, name: 'Source record', type: 'resource' }, { id: 6, name: 'Relationship type', type: 'relationtype' },
      { id: 5, name: 'Target record', type: 'resource' }, { id: 10, name: 'Start date/time', type: 'date' },
      { id: 1, name: 'Title for relationship', type: 'freetext' }]
    : [{ id: 1, name: 'Name', type: 'freetext' }, { id: 235, name: 'Related Person(s)', type: 'relmarker' }]),
  fieldGlobal: (id) => (id === 235 ? { targetTypes: [10] } : {})
};

function relationTree() {
  const tree = new HFieldTree({ dbdefs: RELATION_DBDEFS });
  Object.assign(tree, {
    _body: fakeElement('div'), _rtyId: 10, _builderMode: true, _includeHeaders: true,
    _excludedFields: new Set(), _maxDepth: 3, _excludedLinks: new Set()
  });
  return tree;
}
// a leaf carries its label; a folder carries it on its head button
const text = (node) => (node.textContent || node.children[0]?.textContent || '').replace(/^[▾▸]\s*/, '');

test('a relmarker in the Filter Builder is a related branch: Relation type first, then Relationship Fields', () => {
  const tree = relationTree();
  const field = tree._fieldNodes(10, []).find((node) => text(node.children[0] || node) === 'Related Person(s)');
  assert.ok(field, 'relmarker folder rendered');
  const key = field.children[0].dataset.treeKey;
  assert.match(key, /related:235$/);

  tree._openKeys.add(key);
  const open = tree._linkFolder({
    label: 'Related Person(s)', key, via: { link: 'related', dty: 235, targetRty: 10 },
    childRtyId: 10, targets: [10], viaChain: []
  });
  const kids = open.children[1].children.map(text);
  assert.deepEqual(kids.slice(0, 3), ['Relation type', 'Relationship Fields', 'Person records']);

  // the Relationship Fields folder omits source, target and type (implied by the branch)
  tree._openKeys.add(tree._relationNodes([])[1].children[0].dataset.treeKey);
  const [, relFields] = tree._relationNodes([]);
  assert.deepEqual(relFields.children[1].children.map(text), ['Start date/time', 'Title for relationship']);
});

test('linked-from list: one entry per field, relmarkers as related (Filter Builder only), sorted alphanumerically', () => {
  const dbdefs = {
    ...RELATION_DBDEFS,
    rectypeName: (id) => ({ 10: 'Person', 48: 'Life event', 2: 'Type 2', 11: 'Type 10' }[id] || ''),
    linkedRectypes: (_rty, { relation }) => (relation ? [48] : [11, 2, 48]),
    pointerFieldsBetween: (from) => ({ 48: [134, 246], 11: [5], 2: [6] }[from] || []),
    fieldGlobal: (id) => ({ type: id === 246 ? 'relmarker' : 'resource', name: `field ${id}` }),
    fieldName: (_rty, id) => ({ 134: 'Place(s)', 246: 'Other persons involved', 5: 'Owner', 6: 'Owner' }[id])
  };
  const tree = new HFieldTree({ dbdefs });
  tree._builderMode = true;
  assert.deepEqual(tree._reverseLinks(10).map((x) => `${x.link} ${x.label}`), [
    'related « Life event · Other persons involved (relationship)',
    'lf « Life event · Place(s)',
    'lf « Type 2 · Owner',
    'lf « Type 10 · Owner'
  ]);
  // field-path editors (not the Filter Builder) get no relationship entries
  tree._builderMode = false;
  assert.ok(tree._reverseLinks(10).every((x) => x.link === 'lf'));
});

test('Escape and the host dialog closing both close the popover', () => {
  const listeners = [];
  globalThis.document.addEventListener ??= (...args) => listeners.push(args);
  globalThis.document.removeEventListener ??= () => {};
  const tree = new HFieldTree({ dbdefs: RELATION_DBDEFS });
  let closed = 0;
  tree.close = () => { closed++; };
  tree.element = {};
  let prevented = false;
  tree._onKeyDown({ key: 'Escape', preventDefault: () => { prevented = true; }, stopPropagation: () => {} });
  assert.equal(closed, 1);
  assert.ok(prevented, 'Escape is consumed so the dialog underneath stays open');
  tree._onKeyDown({ key: 'Enter', preventDefault: () => {}, stopPropagation: () => {} });
  assert.equal(closed, 1);
  tree._onHostClose();
  assert.equal(closed, 2);
});

// Linked-from branches whose source record type has no records are hidden
// (always in field-path editors; per the checkbox in the Filter Builder).
test('linked-from branches skip record types without records when requested', () => {
  const dbdefs = {
    rectypeName: (id) => ({ 10: 'Place', 20: 'Event', 30: 'Letter' }[id] || ''),
    linkedRectypes: () => [20, 30],
    pointerFieldsBetween: (from) => (from === 20 ? [4] : [5]),
    fieldGlobal: () => ({ type: 'resource', name: 'Where' }),
    isRectypeUsed: (id) => id !== 30
  };
  const tree = new HFieldTree({ dbdefs });
  tree._hideUnused = true;
  assert.deepEqual(tree._reverseLinks(10).map((item) => item.fromRty), [20]);
  tree._hideUnused = false;
  assert.deepEqual(tree._reverseLinks(10).map((item) => item.fromRty), [20, 30]);
});

/** All texts of a rendered tree, depth-first (folder heads and leaves). */
function texts(node) {
  return [node.textContent, ...node.children.flatMap((child) => texts(child))].filter(Boolean);
}

function recordTree({ typeFilter = 'all', showMetadata = true } = {}) {
  const fields = [
    { id: 1, name: 'Name', type: 'freetext' }, { id: 2, name: 'Notes', type: 'blocktext' },
    { id: 10, name: 'Start', type: 'date' }, { id: 26, name: 'Country', type: 'enum' },
    { id: 3, name: 'Size', type: 'float' }, { id: 5, name: 'Photo', type: 'file' },
    { id: 7, name: 'Place', type: 'resource' }
  ];
  const tree = new HFieldTree({ dbdefs: {
    rectypeName: () => 'Event', fields: () => fields.map((field) => ({ ...field })),
    fieldGlobal: (id) => ({ targetTypes: [12] })
  } });
  Object.assign(tree, {
    _body: fakeElement('div'), _rtyId: 10, _builderMode: true, _includeHeaders: true,
    _excludedFields: new Set(), _excludedLinks: new Set(), _maxDepth: 1,
    _typeFilter: typeFilter, _showMetadata: showMetadata
  });
  tree._openKeys.add('rty:10');
  tree._openKeys.add('root:fields:10');
  tree._openKeys.add('root:metadata:10');
  tree._renderBody();
  return texts(tree._body).map((text) => text.replace(/^[▾▸] /, ''));
}

test('metadata checkbox: off lists Title and the fields directly under the record type', () => {
  const shown = recordTree();
  assert.ok(shown.includes('metadata') && shown.includes('fields'));
  const hidden = recordTree({ showMetadata: false });
  assert.ok(!hidden.includes('metadata') && !hidden.includes('fields'), 'no metadata / fields folders');
  assert.ok(!hidden.includes('Added'));
  assert.deepEqual(hidden.filter((text) => ['Event', 'Title', 'Any field', 'Name'].includes(text)),
    ['Event', 'Title', 'Any field', 'Name']);
  assert.ok(!labelsFor({ rtyId: '', builderMode: true }).includes('Added'), 'no metadata without a record type either');
});

test('metadata is off by default', () => {
  assert.equal(new HFieldTree({ dbdefs: {} })._showMetadata, false);
});

test('type filter groups: text, date, numeric, enum; branches stay; file fields hidden', () => {
  const pick = (filter) => recordTree({ typeFilter: filter });
  assert.deepEqual(['Name', 'Notes', 'Title', 'Any field'].filter((label) => pick('text').includes(label)), ['Name', 'Notes', 'Title', 'Any field']);
  assert.ok(!pick('text').includes('Start'));
  const date = pick('date');
  assert.ok(date.includes('Start') && date.includes('Added') && date.includes('Modified'));
  assert.ok(!date.includes('Name') && !date.includes('Title') && !date.includes('Any field'));
  assert.ok(date.includes('Place'), 'pointer branch kept');
  assert.ok(pick('numeric').includes('Size') && pick('numeric').includes('ID'));
  assert.ok(pick('enum').includes('Country') && pick('enum').includes('Owner'));
  assert.ok(!pick('all').includes('Photo'), 'file fields stay hidden');
  assert.ok(!pick('geo').includes('metadata'), 'metadata folder without matches is dropped');
});

// Field-path editors (geo/time/columns): directed paths, trees limited to their types.
function pathTree(dbdefs, scope = {}) {
  const tree = new HFieldTree({ dbdefs });
  const selectable = scope.selectableTypes ? new Set(scope.selectableTypes) : null;
  Object.assign(tree, {
    _body: fakeElement('div'), _rtyId: 10, _builderMode: false, _includeHeaders: false,
    _excludedFields: new Set(), _excludedLinks: new Set(), _maxDepth: 3, _openKeys: new Set(),
    _selectableTypes: selectable, _hideUnselectable: Boolean(selectable),
    _fixedTypes: Boolean(selectable)
  });
  return tree;
}

test('parent branches are first with linked-from off, ignore empty-type counts, and lead to geo fields', () => {
  const parent = { parentRectypeId: 20, fieldId: 40, childRectypeId: 10 };
  const defs = {
    rectypeName: (id) => id === 20 ? 'Collection' : 'Item',
    fields: (id) => id === 20 ? [{ id: 50, name: 'Location', type: 'geo' }] : [{ id: 1, name: 'Name', type: 'freetext' }],
    parentLinks: (id) => id === 10 ? [parent] : [],
    fieldGlobal: () => ({}),
    isRectypeUsed: () => false
  };
  const tree = pathTree(defs, { selectableTypes: ['geo'] });
  tree._showReverse = false;
  tree._hideUnused = true;
  tree._openFirstSelectable(10);
  assert.ok(tree._openKeys.has('root:lf:40:20'));
  const nodes = tree._fieldNodes(10, []);
  const labels = texts(nodes[0]);
  assert.match(labels[0], /Parent: Collection/);
  assert.ok(labels.includes('Location'));
  assert.equal(nodes.length, 1, 'non-geo name omitted, parent branch retained');
});

test('field-path editors follow a relationship with r (either direction) and a pointer with lt', () => {
  const dbdefs = {
    rectypeName: () => '',
    fields: () => [{ id: 155, name: 'Located at', type: 'relmarker' }, { id: 134, name: 'Place', type: 'resource' }],
    fieldGlobal: (id) => ({ targetTypes: [14] })
  };
  const tree = pathTree(dbdefs, { selectableTypes: ['geo'] });
  const links = [];
  tree._linkFolder = (options) => { links.push(options.via.link + options.via.dty); return fakeElement('div'); };
  tree._fieldNodes(10, []);
  assert.deepEqual(links, ['r155', 'lt134']);
});

test('a tree limited to its types has no Any field, "<type> records" or type filter', () => {
  const dbdefs = {
    rectypeName: (id) => ({ 14: 'Place' }[id] || ''),
    fields: () => [{ id: 28, name: 'Location', type: 'geo' }, { id: 1, name: 'Name', type: 'freetext' }],
    fieldGlobal: () => ({})
  };
  const tree = pathTree(dbdefs, { selectableTypes: ['geo'] });
  const via = [{ via: { link: 'r', dty: 155, targetRty: 14 } }];
  // no title/metadata: the fields are listed directly, without a "fields" folder
  const labels = tree._scopeNodes(14, via, true).map((node) => node.textContent);
  assert.deepEqual(labels, ['Location'], 'no "Place records" leaf, no "fields" folder');
  assert.equal(tree._typeShown('freetext'), false);
});

// Person -> Life event (lt240) -> Place (lt134) -> Location (geo); a direct Notes field
const CHAIN_DBDEFS = {
  rectypeName: (id) => ({ 10: 'Person', 48: 'Life event', 12: 'Place' }[id] || ''),
  fields: (rty) => ({
    10: [{ id: 3, name: 'Notes', type: 'blocktext' }, { id: 240, name: 'Life events', type: 'resource' }],
    48: [{ id: 9, name: 'Date', type: 'date' }, { id: 134, name: 'Location (place)', type: 'resource' }],
    12: [{ id: 1, name: 'Name', type: 'freetext' }, { id: 28, name: 'Mappable location', type: 'geo' }]
  }[rty] || []),
  fieldGlobal: (id) => ({ 240: { targetTypes: [48] }, 134: { targetTypes: [12] } }[id] || {})
};

test('a geo field tree opens the branches leading to the nearest geo field', () => {
  const tree = pathTree(CHAIN_DBDEFS, { selectableTypes: ['geo'] });
  tree._openFirstSelectable(10);
  assert.deepEqual([...tree._openKeys], ['root:lt:240', 'lt:240:48:lt:134']);
  tree._renderBody = HFieldTree.prototype._renderBody;
  tree._openKeys.add('rty:10');
  tree._renderBody();
  const texts = [];
  const walk = (node) => { if (node.textContent) texts.push(node.textContent); (node.children || []).forEach(walk); };
  walk(tree._body);
  assert.ok(texts.includes('Mappable location'), 'first geo field visible');
});

test('a time field tree stops at the nearest record type with a date field', () => {
  const tree = pathTree(CHAIN_DBDEFS, { selectableTypes: ['date', 'year'] });
  tree._openFirstSelectable(10);
  assert.deepEqual([...tree._openKeys], ['root:lt:240']);
  const direct = pathTree(CHAIN_DBDEFS, { selectableTypes: ['blocktext'] });
  direct._openFirstSelectable(10);
  assert.deepEqual([...direct._openKeys], [], 'a direct field needs no branch opened');
});

test('recordLeaves (thematic maps, 2026-12-17): Record ID and the pointer fields themselves; off by default', () => {
  const scope = { selectableTypes: ['date', 'resource'] };
  const render = (recordLeaves) => {
    const tree = pathTree(CHAIN_DBDEFS, scope);
    tree._recordLeaves = recordLeaves;
    tree._openKeys.add('rty:10');
    tree._openKeys.add('root:lt:240');
    tree._renderBody();
    const found = [];
    const walk = (node) => { if (node.textContent) found.push(node.textContent); (node.children || []).forEach(walk); };
    walk(tree._body);
    return found;
  };
  const labels = render(true);
  assert.ok(labels.includes('Record ID'));
  assert.ok(labels.includes('Record: Life events'));
  assert.equal(labels.filter((label) => label === 'Record ID').length, 1, 'only for the main record type');
  assert.equal(render(false).some((label) => label.startsWith('Record')), false);
});

// Show relation types (plan 43, phase C): geographic and time fields only
const TYPED_DBDEFS = {
  ...RELATION_DBDEFS,
  rectypeName: (id) => ({ 10: 'Person', 14: 'Event', 1: 'Record relationship' }[id] || ''),
  fields: (rty) => (rty === 1 ? RELATION_DBDEFS.fields(1)
    : rty === 14 ? [{ id: 9, name: 'Date', type: 'date' }] : [{ id: 155, name: 'Events', type: 'relmarker' }]),
  field: (rty, dty) => (Number(rty) === 10 && Number(dty) === 155 ? { id: 155 } : null),
  fieldGlobal: (id) => (id === 155 ? { name: 'Events', type: 'relmarker', targetTypes: [14] } : {}),
  linkedRectypes: (_rty, { relation }) => (relation ? [10] : []),
  pointerFieldsBetween: () => [155]
};

test('Show relation types: the fields of the relationship above those of the related records; off by default', () => {
  const tree = pathTree(TYPED_DBDEFS, { selectableTypes: ['date'] });
  tree._relationOptions = true;
  tree._openKeys.add('root:r:155');
  const [off] = tree._fieldNodes(10, []);
  assert.deepEqual(texts(off).map((label) => label.replace(/^[▾▸] /, '')), ['Events', 'Date', 'date']);
  tree._showRelations = true;
  tree._relationTypes.set('root:r:155', [3001, 3002]);
  const branch = tree._fieldNodes(10, [])[0].children[1];
  const labels = branch.children.map((node) => node.textContent);
  assert.deepEqual(labels, ['Relationship Fields', 'Start date/time', 'Event', 'Date']);
  const codes = branch.children.filter((node) => node._fbPath).map((node) => fieldPathCode(node._fbPath, 10));
  assert.deepEqual(codes, ['10:r155.3001.3002:14:rel10', '10:r155.3001.3002:14:9']);
});

test('Show relation types lists relationship fields of other types, not the own ones', () => {
  const tree = pathTree(TYPED_DBDEFS, { selectableTypes: ['date'] });
  Object.assign(tree, { _relationOptions: true, _showRelations: true });
  assert.deepEqual(tree._reverseLinks(14).map((item) => `${item.link}${item.dty}:${item.fromRty}`), ['r155:10']);
  assert.deepEqual(tree._reverseLinks(10), []);
  tree._showRelations = false;
  assert.deepEqual(tree._reverseLinks(14), []);
});

test('a changed relationship type moves the marks of the branch to the new codes', () => {
  const tree = pathTree(TYPED_DBDEFS, { selectableTypes: ['date'] });
  const via = { link: 'r', dty: 155, targetRty: 14 };
  let codes = ['10:r155:14:9'];
  const codeOf = (path) => fieldPathCode(path, 10);
  tree._marks = {
    has: (path) => codes.includes(codeOf(path)),
    toggle: (path) => { const code = codeOf(path); codes = codes.includes(code) ? codes.filter((item) => item !== code) : [...codes, code]; }
  };
  tree._markRow = () => {};
  const rows = [{ _fbPath: [{ via }, { dty: 9 }] }, { _fbPath: [{ via }, { dty: 10, rel: true }] }];
  tree._setRelationTypes('root:r:155', via, [3002, 3001], { querySelectorAll: () => rows });
  assert.deepEqual(codes, ['10:r155.3001.3002:14:9']);
  tree._setRelationTypes('root:r:155', via, [], { querySelectorAll: () => rows });
  assert.deepEqual(codes, ['10:r155:14:9']);
});

test('a stored code with relationship types opens its branch with them', () => {
  const tree = pathTree(TYPED_DBDEFS, { selectableTypes: ['date'] });
  tree._openCode('10:r155.3001:14:rel10');
  assert.equal(tree._showRelations, true);
  assert.deepEqual(tree._relationTypes.get('root:r:155'), [3001]);
  assert.ok(tree._openKeys.has('root:r:155'));
  const plain = pathTree(TYPED_DBDEFS, { selectableTypes: ['date'] });
  plain._openCode('10:r155:14:9');
  assert.equal(plain._showRelations, false);
});

test('codes with relationship types in words, read back to the same code', () => {
  const dbdefs = { ...TYPED_DBDEFS, dbconst: () => 1, termLabel: (id) => ({ 3001: 'Student' }[id] || ''),
    fieldName: (rty, dty) => TYPED_DBDEFS.fields(rty).find((field) => field.id === dty)?.name || '' };
  assert.equal(fieldPathTitle('10:r155.3001:14:rel10', dbdefs), 'Events [Student] > Start date/time');
  assert.equal(fieldPathTitle('14:r155:10:9', dbdefs), '« Person · Events > 9');
  for (const code of ['10:r155.3001.3002:14:9', '10:r155:14:rel10']) assert.equal(fieldPathCode(fieldCodePath(code, dbdefs), 10), code);
  assert.equal(fieldCodePath('10:lt134:12:rel10', dbdefs), null, 'a pointer has no relationship record');
});
