/**
 * @file HFieldTree.js
 * @brief Framework-free hierarchical field picker (Filter Builder, field-path editors,
 *        Smarty template editor).
 *
 * Replaces the legacy jQuery/Fancytree field tree in
 * `hclient/widgets/search/searchBuilder.js`. Shows the fields of a record type;
 * a resource / relmarker field expands one level into the linked record type's
 * fields (D3 - single linked level). A "show linked-from types" toggle adds
 * reverse-pointer branches. Emits a `path` describing the chosen leaf.
 *
 * path shape:
 *   [{ dty, fieldType }]                         flat field on the scope rectype
 *   [{ via:{ link:'lt'|'lf', dty, targetRty } }, // one pointer hop
 *    { dty, fieldType }]
 *   [{ dty, fieldType, term:'term'|'code'|'conceptid'|'desc'|'internalid' }]  enum output (scope.enumOutputs);
 *                                                 with "enum fields" unchecked an enum field is one leaf, term:'term'
 *   [{ dty, fieldType, relationship:true }]      relationship of the record (scope.relationships):
 *                                                 dty is a property (recRelationType, ...) or a field id
 *
 * Header checkboxes (off by default): "metadata" - without it Title and the fields are
 * listed directly under the record type (no metadata / fields folders); "enum fields"
 * (only with `scope.enumOutputs`, type filter all or enum) - an enum field becomes a
 * folder with its outputs.
 *
 * Shown as a popover under a button (open) or inline in a panel that stays
 * open after a pick (mount: the Smarty template editor). With `scope.multiSelect`
 * a click marks a leaf instead of picking it; the host reads `getSelectedPaths()`,
 * or, in a popover with `scope.onAddSelected`, gets them from the "Add selected fields" button.
 * With `scope.relationTypes` (geographic and time fields, plan 43) the checkbox "Show relation types" adds to the
 * relationship branches their relationship types (`via.types`) and the fields of the relationship record (`rel: true`
 * in the leaf), and lists relationship fields of other record types that point to this one.
 * With `scope.marks` the host keeps the marks itself (a multiselection dropdown, plan 27q4 §24).
 *
 * Moved from the Explorer filter builder to shared on 2026-10-05 (plan 12, Phase 5).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { $HR } from '../../ui/i18n/HResource.js';
import { FIELD_TYPE_FILTERS, fieldTypeOptions } from '../../data/fieldTypeFilters.js';
import { TermSource } from '../../data/valueSources/localSources.js';
import { createHInput } from '../form/inputs/createHInput.js';
import './HFieldTree.css';

const LINKABLE = new Set(['resource', 'relmarker']);
const HEADER_FIELDS = [
  { dty: 'ids', label: 'ID', fieldType: 'integer' },
  { dty: 'added', label: 'Added', fieldType: 'date' },
  { dty: 'modified', label: 'Modified', fieldType: 'date' },
  { dty: 'addedby', label: 'Creator', fieldType: 'enum' },
  { dty: 'url', label: 'URL', fieldType: 'freetext' },
  // query-only header conditions (not output fields for column/map/timeline editors)
  { dty: 'notes', label: 'Notes', fieldType: 'freetext', builderOnly: true },
  { dty: 'tag', label: 'Tags', fieldType: 'tag', builderOnly: true },
  { dty: 'user', label: 'Bookmarked by', fieldType: 'user', builderOnly: true },
  { dty: 'owner', label: 'Owner', fieldType: 'enum' },
  { dty: 'access', label: 'Visibility', fieldType: 'enum' }
];

/** Outputs of an enum field offered with `scope.enumOutputs`: Smarty subfield → label. */
const ENUM_OUTPUTS = [
  { term: 'term', label: 'Term' },
  { term: 'code', label: 'Code' },
  { term: 'conceptid', label: 'Concept ID' },
  { term: 'desc', label: 'Description' },
  { term: 'internalid', label: 'Internal ID' }
];

/** Properties of a relationship (`scope.relationships`), as in the legacy report editor. */
const RELATIONSHIP_PROPS = [
  { dty: 'recRelationType', label: 'Relation Type' },
  { dty: 'recRelationNotes', label: 'Relation Notes' },
  { dty: 'recRelationStartDate', label: 'Relation StartDate' },
  { dty: 'recRelationEndDate', label: 'Relation EndDate' }
];

/** Relationship record fields already given by the properties above (or by the branch). */
const RELATIONSHIP_SKIPPED = ['DT_PRIMARY_RESOURCE', 'DT_TARGET_RESOURCE', 'DT_RELATION_TYPE',
  'DT_SHORT_SUMMARY', 'DT_START_DATE', 'DT_END_DATE'];

/**
 * Type filter of the tree header: option → field types it shows (`all`: no filter); the
 * shared list (fieldTypeFilters.js) without pointer and file: pointer fields are folders
 * here, file fields stay hidden until there is a proper way to select them.
 */
const TYPE_FILTERS = Object.fromEntries(['all', 'text', 'enum', 'date', 'numeric', 'geo']
  .map((option) => [option, FIELD_TYPE_FILTERS[option]]));

/** From this number of fields the List view has a search box. */
const LIST_SEARCH_FROM = 16;

/** List (the start view) or Tree, where both are offered; kept for the page session. */
let listShown = true;

/** Framework-free hierarchical field picker popover for the Filter Builder. */
export class HFieldTree {
  /**
   * @param {{dbdefs:import('#shared/data/HDbDefs.js').HDbDefs}} deps
   */
  constructor({ dbdefs }) {
    this.dbdefs = dbdefs;
    this.element = null;
    this._onPick = null;
    this._rtyId = null;
    this._showReverse = false;
    this._alpha = false;
    // header: metadata sections shown, type filter (kept between openings)
    this._showMetadata = false;
    this._showEnumOutputs = false;
    this._typeFilter = 'all';
    this._openKeys = new Set();
    // multiSelect: marked leaves (path key -> path, in marking order) and inserted ones
    this._selected = new Map();
    this._done = new Set();
    // "Show relation types": relationship types chosen in a branch (branch key -> term ids) and their pickers
    this._showRelations = false;
    this._relationTypes = new Map();
    this._typePickers = [];
    this._onDocClick = (event) => {
      // the list of a relationship type picker is outside of the tree element
      if (event.composedPath?.().some((node) => node.classList?.contains('h-value-combo-popover'))) return;
      if (this.element && !this.element.contains(event.target)) this.close();
    };
    // Escape closes the popover only (not the dialog under it)
    this._onKeyDown = (event) => {
      if (event.key !== 'Escape' || !this.element || event.target?.closest?.('.h-value-combo-popover')) return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    };
    // the host dialog closed by any route (Esc, button, code): never leave the popover behind
    this._onHostClose = () => this.close();
    this._host = null;
  }

  /**
   * Open the popover anchored under a button, scoped to a record type.
   *
   * @param {HTMLElement} anchor Button the popover attaches under.
   * @param {{rtyId:(number|string), hideUnusedRectypes?:boolean}} scope `hideUnusedRectypes`
   *        drops linked-from branches of record types without records (default: on
   *        unless `builderMode`).
   * @param {(path:Array)=>void} onPick
   * @returns {HFieldTree} This instance, for chaining.
   */
  open(anchor, scope, onPick) {
    this.close();
    this._inline = false;
    const el = this._build(scope, onPick);
    el.classList.toggle('h-fbtree-tall', this._tall);
    // the list shows full paths
    el.classList.toggle('h-fbtree-wide', Boolean(this._listItems));
    // Append inside the modal <dialog> when there is one - a modal dialog makes
    // everything outside its subtree inert, so a popover on document.body would
    // render behind the backdrop and be unclickable.
    this._host = anchor.closest('dialog');
    (this._host || document.body).append(el);
    this._host?.addEventListener('close', this._onHostClose);
    document.addEventListener('keydown', this._onKeyDown, true);
    this._renderBody();
    positionNear(el, anchor, { viewport: this._tall });

    // defer so the click that opened us does not immediately close it
    setTimeout(() => document.addEventListener('click', this._onDocClick), 0);
    return this;
  }

  /**
   * Show the tree inline in a container; it stays open after a pick.
   *
   * @param {HTMLElement} container Panel the tree fills.
   * @param {object} scope Same options as `open`, plus `typeFilter` (the type filter also for fixed
   *        `selectableTypes` + `hideUnselectable`), `enumOutputs` (enum fields
   *        expand to Term / Code / Internal ID ...; true or a list of outputs) and
   *        `includeFiles` (file fields), `openDepth` (open every branch that leads to a selectable field up to this
   *        number of links), `listItems` (`[{path, label}]`: a List / Tree switch, the list has these fields).
   * @param {(path:Array)=>void} onPick Called with the path of each picked leaf.
   * @returns {HFieldTree} This instance, for chaining.
   */
  mount(container, scope, onPick) {
    this.close();
    this._inline = true;
    const el = this._build(scope, onPick);
    el.classList.add('h-fbtree-inline');
    container.replaceChildren(el);
    this._renderBody();
    return this;
  }

  /**
   * Show another record type (inline tree).
   *
   * @param {number|string} rtyId Record type.
   * @returns {void}
   */
  setRecordType(rtyId) {
    this._rtyId = rtyId ?? '';
    this._closeBranches();
    this._expanded = false;
    this._syncExpand();
    this._renderBody();
  }

  /** Only the fields of the record type itself are open. */
  _closeBranches() {
    this._openKeys.clear();
    this._openKeys.add(`rty:${this._rtyId}`);
    this._openKeys.add(`root:fields:${this._rtyId}`);
  }

  /**
   * *Expand tree* / *Collapse tree*: every branch that leads to a selectable field within `openDepth` links, also of the
   * shown linked-from types; or only the fields of the record type itself.
   *
   * @private
   * @param {boolean} on Expand.
   * @returns {void}
   */
  _setExpanded(on) {
    this._expanded = on;
    this._closeBranches();
    const rty = Number(this._rtyId);
    if (on && rty > 0) {
      this._openSelectable(rty, this._openDepth);
      const links = this._showReverse || this._relationsShown() ? this._reverseLinks(rty) : [];
      for (const { link, dty, fromRty } of links) {
        const via = { link, dty, targetRty: fromRty };
        if (this._openSelectable(fromRty, this._openDepth - 1, [{ via }], [rty, fromRty])) this._openKeys.add(`${link}:${dty}:${fromRty}`);
      }
    }
    this._syncExpand();
    this._renderBody();
  }

  /** The icon and the title of the button *Expand tree* / *Collapse tree*. */
  _syncExpand() {
    if (!this._expandButton) return;
    const title = $HR(this._expanded ? 'Collapse tree' : 'Expand tree');
    this._expandButton.title = title;
    this._expandButton.setAttribute('aria-label', title);
    this._expandIcon.className = `fa-solid ${this._expanded ? 'fa-angles-up' : 'fa-angles-down'}`;
  }

  /**
   * Read the scope options and build the tree element with its toolbar.
   *
   * @private
   * @param {object} scope See `open` and `mount`.
   * @param {(path:Array)=>void} onPick
   * @returns {HTMLElement}
   */
  _build(scope, onPick) {
    this._rtyId = scope?.rtyId ?? '';
    // true: every output; a list: only these outputs (column fields: no description)
    this._enumOutputs = scope?.enumOutputs === true
      ? ENUM_OUTPUTS
      : (Array.isArray(scope?.enumOutputs) ? ENUM_OUTPUTS.filter((output) => scope.enumOutputs.includes(output.term)) : null);
    this._includeFiles = scope?.includeFiles === true;
    this._flatOnly = scope?.flatOnly === true;
    this._maxDepth = Number.isInteger(Number(scope?.maxDepth)) ? Math.max(0, Number(scope.maxDepth)) : 1;
    this._selectableTypes = Array.isArray(scope?.selectableTypes) && scope.selectableTypes.length
      ? new Set(scope.selectableTypes.map((value) => String(value).toLowerCase())) : null;
    this._hideUnselectable = scope?.hideUnselectable === true;
    // a tree limited to its selectable types (geo, date fields): no type filter and
    // no leaves of other types (Any field, "<type> records", title, metadata)
    this._fixedTypes = Boolean(this._selectableTypes && this._hideUnselectable);
    // `typeFilter`: the type filter also for fixed types, with the options of those types (crosstabs, 2026-11-22)
    this._fixedTypeFilter = this._fixedTypes && scope?.typeFilter === true;
    if (this._fixedTypeFilter && !this._typeFilterOptions().includes(this._typeFilter)) this._typeFilter = 'all';
    // field-path editors: a taller popover, bounded by the window rather than the dialog
    this._tall = scope?.tall === true;
    this._includeHeaders = scope?.includeHeaders !== false;
    this._linkedContext = scope?.linkedContext === true;
    this._builderMode = scope?.builderMode === true;
    // linked-from branches whose source record type has no records are hidden;
    // always for field-path editors, on request in the Filter Builder
    this._hideUnused = scope?.hideUnusedRectypes ?? !this._builderMode;
    this._disableLinks = scope?.disableLinks === true;
    this._excludedLinks = new Set((scope?.excludedLinks || []).map(String));
    this._excludedFields = new Set((scope?.excludedFields || []).map(String));
    this._showSort = scope?.showSort !== false;
    // opened inside a `related` sub-query: offer the Relationship record's own
    // conditions (relation type, relationship fields) above the endpoint's fields
    this._relationContext = scope?.relationContext === true;
    // report editor: a click marks leaves; a "Relationship" folder with the relationships of the record
    this._multiSelect = scope?.multiSelect === true;
    this._onSelectionChange = typeof scope?.onSelectionChange === 'function' ? scope.onSelectionChange : null;
    // popover (column fields): an "Add selected fields" button hands the marked leaves over
    this._onAddSelected = this._multiSelect && typeof scope?.onAddSelected === 'function' ? scope.onAddSelected : null;
    // dropdown of a list of fields: the host keeps the marks, `{has(path), toggle(path)}`; they change at each click
    this._marks = this._multiSelect && scope?.marks ? scope.marks : null;
    this._selected.clear();
    this._done.clear();
    this._relationships = scope?.relationships === true;
    // valuesOnly (report editor): no query-only leaves - "Any field" and "<type> records" (exists)
    this._valuesOnly = scope?.valuesOnly === true;
    // recordLeaves (thematic maps, 2026-12-17): "Record ID" of the record type, and the pointer fields themselves
    this._recordLeaves = scope?.recordLeaves === true;
    this._relationOptions = scope?.relationTypes === true && !this._builderMode;
    this._relationTypes.clear();
    this._onPick = onPick;
    this._closeBranches();
    const openCodes = Array.isArray(scope?.openCodes) ? scope.openCodes.filter((code) => String(code).split(':').length > 2) : [];
    const openDepth = Math.min(Number(scope?.openDepth) || 0, this._maxDepth);
    const opened = openDepth > 0 && this._fixedTypes && Number(this._rtyId) > 0 && this._openSelectable(Number(this._rtyId), openDepth);
    if (openCodes.length) openCodes.forEach((code) => this._openCode(code));
    else if (!opened && this._fixedTypes && Number(this._rtyId) > 0) this._openFirstSelectable(this._rtyId);
    this._openDepth = openDepth;
    this._expanded = opened && !openCodes.length;
    this._expandButton = null;

    const el = document.createElement('div');
    el.className = 'h-fbtree';
    this.element = el;
    // Toggling a folder rebuilds the body, so the clicked node is gone by the
    // time the document click handler runs and `element.contains(target)` would
    // be false - swallow every click inside the popover so it never reaches it.
    el.addEventListener('click', (event) => event.stopPropagation());

    // header: ordering and linked-from types | metadata and the type filter
    const toolbar = document.createElement('div');
    toolbar.className = 'h-fbtree-toolbar';
    const first = document.createElement('div');
    first.className = 'h-fbtree-toolbar-column';
    const second = document.createElement('div');
    second.className = 'h-fbtree-toolbar-column';
    if (this._showSort) {
      first.append(this._toggle($HR('Alphabetic'), this._alpha, (on) => {
        this._alpha = on;
        this._renderBody();
      }));
    }
    first.append(this._toggle($HR('Show linked-from types'), this._showReverse, (on) => {
      this._showReverse = on;
      this._renderBody();
    }));
    if (this._relationOptions) {
      const relations = this._toggle($HR('Show relation types'), this._showRelations, (on) => {
        this._showRelations = on;
        this._renderBody();
      });
      relations.title = $HR('Select relationships of some types only, and fields of the relationships themselves');
      first.append(relations);
    }
    if (this._includeHeaders) {
      second.append(this._toggle($HR('metadata'), this._showMetadata, (on) => {
        this._showMetadata = on;
        this._renderBody();
      }));
    }
    if (!this._fixedTypes || this._fixedTypeFilter) second.append(this._typeFilterSelect());
    // enum outputs as a sub-level: only where several outputs are offered
    this._enumToggle = null;
    if (this._enumOutputs?.length && !this._fixedTypes) {
      this._enumToggle = this._toggle($HR('enum fields'), this._showEnumOutputs, (on) => {
        this._showEnumOutputs = on;
        this._renderBody();
      });
      second.append(this._enumToggle);
      this._updateEnumToggle();
    }
    this._listItems = Array.isArray(scope?.listItems) && scope.listItems.length ? scope.listItems : null;
    this._treeTools = [first, second];
    if (this._listItems) toolbar.append(this._viewSwitch());
    toolbar.append(first, second);
    if (this._multiSelect && !this._marks) {
      const all = this._toggle($HR('Select all visible options'), false, (on) => this.selectVisible(on));
      all.classList.add('h-fbtree-select-all');
      this._selectAllBox = all.querySelector('input');
      // "enum fields" on the same line (2026-10-18)
      const row = document.createElement('div');
      row.className = 'h-fbtree-toolbar-row';
      row.append(all);
      if (this._enumToggle) row.append(this._enumToggle);
      toolbar.append(row);
    }

    this._body = document.createElement('div');
    this._body.className = 'h-fbtree-body';
    this._syncView();

    el.append(toolbar, this._body);
    if (this._onAddSelected) el.append(this._addSelectedFooter());
    return el;
  }

  /** @returns {HTMLElement} The List / Tree switch, the expand button of the tree and the search box of the list. */
  _viewSwitch() {
    const row = document.createElement('div');
    row.className = 'h-fbtree-toolbar-row h-fbtree-views';
    this._viewButtons = [[true, 'List', 'Fields up to two links away, with their full paths'],
      [false, 'Tree', 'All fields by their links, also of records that point to this one']].map(([list, label, title]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'h-btn h-btn-small h-fbtree-view';
      button.textContent = $HR(label);
      button.title = $HR(title);
      button.addEventListener('click', () => {
        listShown = list;
        this._syncView();
        this._renderBody();
      });
      row.append(button);
      return [list, button];
    });
    if (this._openDepth > 0 && this._fixedTypes) {
      this._expandButton = document.createElement('button');
      this._expandButton.type = 'button';
      this._expandButton.className = 'h-btn h-btn-small h-fbtree-expand';
      this._expandIcon = document.createElement('i');
      this._expandIcon.setAttribute('aria-hidden', 'true');
      this._expandButton.append(this._expandIcon);
      this._expandButton.addEventListener('click', () => this._setExpanded(!this._expanded));
      this._syncExpand();
      row.append(this._expandButton);
    }
    this._search = null;
    if (this._listItems.length >= LIST_SEARCH_FROM) {
      this._search = document.createElement('input');
      this._search.type = 'search';
      this._search.className = 'h-input h-fbtree-search';
      this._search.placeholder = $HR('Search');
      this._search.setAttribute('aria-label', $HR('Search'));
      this._search.addEventListener('input', () => this._renderBody());
      row.append(this._search);
    }
    return row;
  }

  /** The controls of the shown view. */
  _syncView() {
    const list = Boolean(this._listItems) && listShown;
    for (const part of this._treeTools) part.hidden = list;
    if (!this._listItems) return;
    for (const [value, button] of this._viewButtons) button.setAttribute('aria-pressed', value === list ? 'true' : 'false');
    if (this._search) this._search.hidden = !list;
    if (this._expandButton) this._expandButton.hidden = list;
  }

  /** @returns {HTMLElement[]} The fields of the List view; every word of the search has to be in the path. */
  _listRows() {
    const words = String(this._search?.value || '').toLowerCase().split(/\s+/).filter(Boolean);
    const rows = this._listItems.filter(({ label }) => words.every((word) => label.toLowerCase().includes(word)))
      .map(({ path, label }) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'h-menu-item h-fbtree-leaf h-fbtree-list-leaf';
        row.textContent = label;
        this._setupLeaf(row, path);
        row.addEventListener('click', () => this._choose(row, path));
        return row;
      });
    if (rows.length) return rows;
    const hint = document.createElement('div');
    hint.className = 'h-fbtree-hint';
    hint.textContent = $HR('Nothing found');
    return [hint];
  }

  /** Show the marks of the host again (`scope.marks`), after it changed them itself. */
  refreshMarks() {
    for (const row of this._body?.querySelectorAll('.h-fbtree-leaf') || []) if (row._fbPath) this._markRow(row, row._fbPath);
  }

  /** @returns {HTMLElement} Footer with the "Add selected fields" button (popover multiSelect). */
  _addSelectedFooter() {
    const footer = document.createElement('div');
    footer.className = 'h-fbtree-footer';
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'h-btn h-btn-small h-btn-primary';
    add.textContent = $HR('Add selected fields');
    add.disabled = true;
    add.addEventListener('click', () => {
      const paths = this.getSelectedPaths();
      if (!paths.length) return;
      const onAdd = this._onAddSelected;
      this.clearSelection();
      onAdd(paths);
      if (!this._inline) this.close();
    });
    this._addSelectedButton = add;
    footer.append(add);
    return footer;
  }

  /** Report a changed selection to the host and update the "Add selected fields" button. */
  _selectionChanged() {
    if (this._addSelectedButton) this._addSelectedButton.disabled = !this._selected.size;
    this._onSelectionChange?.(this._selected.size);
  }

  /** @returns {HTMLSelectElement} The "show fields of this type" filter. */
  _typeFilterSelect() {
    const typeFilter = document.createElement('select');
    typeFilter.className = 'h-select h-fbtree-type-filter';
    typeFilter.setAttribute('aria-label', $HR('Field type'));
    typeFilter.title = $HR('Show fields of this type');
    for (const value of this._typeFilterOptions()) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = $HR(value);
      typeFilter.append(option);
    }
    typeFilter.value = this._typeFilter;
    typeFilter.addEventListener('change', () => {
      this._typeFilter = typeFilter.value;
      this._updateEnumToggle();
      this._renderBody();
    });
    return typeFilter;
  }

  /** @returns {string[]} Options of the type filter: all of them, or those of the fixed types (`typeFilter`). */
  _typeFilterOptions() {
    const options = Object.keys(TYPE_FILTERS);
    return this._fixedTypeFilter ? fieldTypeOptions(this._selectableTypes, options) : options;
  }

  /** The "enum fields" checkbox is shown for the type filters all and enum only. */
  _updateEnumToggle() {
    if (this._enumToggle) this._enumToggle.hidden = !['all', 'enum'].includes(this._typeFilter);
  }

  /**
   * Marked leaves of a multiSelect tree, in the order they were marked.
   *
   * @returns {Array<Array<object>>} Paths.
   */
  getSelectedPaths() {
    return [...this._selected.values()];
  }

  /**
   * Unmark leaves; with `inserted` they are shown as already inserted.
   *
   * @param {Array<Array<object>>|null} [paths] Paths to unmark (all when null).
   * @param {{inserted?: boolean}} [options]
   * @returns {void}
   */
  clearSelection(paths = null, { inserted = false } = {}) {
    const keys = paths ? paths.map(selectionKey) : [...this._selected.keys()];
    for (const key of keys) {
      this._selected.delete(key);
      if (inserted) this._done.add(key);
    }
    if (this._selectAllBox) this._selectAllBox.checked = false;
    this._renderBody();
    this._selectionChanged();
  }

  /**
   * Mark or unmark every leaf that is shown now (in open folders), as the legacy
   * "Select All Visible Options".
   *
   * @param {boolean} on Mark (true) or unmark.
   * @returns {void}
   */
  selectVisible(on) {
    if (!this._body) return;
    for (const row of this._body.querySelectorAll('.h-fbtree-leaf')) {
      if (row.disabled || !row._fbPath) continue;
      const key = selectionKey(row._fbPath);
      if (on) this._selected.set(key, row._fbPath);
      else this._selected.delete(key);
    }
    this._renderBody();
    this._selectionChanged();
  }

  /**
   * Pick a leaf (single mode) or switch its mark (multiSelect).
   *
   * @private
   * @param {HTMLElement} row Leaf row.
   * @param {Array<object>} path Leaf path.
   * @returns {void}
   */
  _choose(row, path) {
    if (!this._multiSelect) {
      this._onPick?.(path);
      if (!this._inline) this.close();
      return;
    }
    if (this._marks) {
      this._marks.toggle(path);
      this._markRow(row, path);
      return;
    }
    const key = selectionKey(path);
    if (this._selected.has(key)) this._selected.delete(key);
    else this._selected.set(key, path);
    this._markRow(row, path);
    this._selectionChanged();
  }

  /**
   * Prepare a leaf row: its path and, in multiSelect, the mark icon and state.
   *
   * @private
   * @param {HTMLElement} row Leaf row.
   * @param {Array<object>} path Leaf path.
   * @returns {void}
   */
  _setupLeaf(row, path) {
    row._fbPath = path;
    if (!this._multiSelect) return;
    const mark = document.createElement('i');
    mark.className = 'h-fbtree-mark';
    mark.setAttribute('aria-hidden', 'true');
    row.prepend(mark);
    this._markRow(row, path);
  }

  /** Show the marked / inserted state of a multiSelect leaf. */
  _markRow(row, path) {
    const key = selectionKey(path);
    const on = this._marks ? this._marks.has(path) === true : this._selected.has(key);
    row.setAttribute('aria-pressed', on ? 'true' : 'false');
    row.classList.toggle('is-selected', on);
    row.classList.toggle('is-inserted', this._done.has(key));
    const mark = row.querySelector('.h-fbtree-mark');
    if (mark) mark.className = `h-fbtree-mark ${on ? 'fa-solid fa-square-check' : 'fa-regular fa-square'}`;
  }

  /**
   * Close the popover and remove its outside-click listener.
   *
   * @returns {void}
   */
  close() {
    this._destroyTypePickers();
    document.removeEventListener('click', this._onDocClick);
    document.removeEventListener('keydown', this._onKeyDown, true);
    this._host?.removeEventListener('close', this._onHostClose);
    this._host = null;
    this.element?.remove();
    this.element = null;
    this._body = null;
    this._selectAllBox = null;
    this._addSelectedButton = null;
    this._enumToggle = null;
    this._onPick = null;
  }

  /**
   * Close the popover. Alias kept for widget-lifecycle symmetry.
   *
   * @returns {void}
   */
  destroy() {
    this.close();
  }

  // ------------------------------------------------------------------ render ---

  /**
   * Render the popover body: the scope rectype's fields, plus reverse-pointer folders when enabled.
   *
   * @private
   * @returns {void}
   */
  _renderBody() {
    if (!this._body) return;
    this._destroyTypePickers();
    this._body.replaceChildren();
    if (this._listItems && listShown) {
      this._body.append(...this._listRows());
      return;
    }

    const rtyId = Number(this._rtyId) > 0 ? Number(this._rtyId) : null;
    if (this._relationContext && this._builderMode) {
      this._body.append(...this._relationNodes([]));
    }
    if (!rtyId && this._builderMode) {
      this._body.append(...this._anyRecordNodes([]));
      return;
    }
    if (!rtyId) {
      const hint = document.createElement('div');
      hint.className = 'h-fbtree-hint h-i18n';
      hint.textContent = 'Choose a record type first';
      this._body.append(hint);
      return;
    }

    this._body.append(this._sectionFolder(this.dbdefs.rectypeName(rtyId), `rty:${rtyId}`, () =>
      this._scopeNodes(rtyId, [], this._linkedContext)));
    if (this._relationships) {
      this._body.append(this._sectionFolder($HR('Relationship'), 'relationship', () => this._relationshipLeaves()));
    }

    if ((this._showReverse || this._relationsShown()) && !this._flatOnly) {
      for (const folder of this._reverseLinks(rtyId)) {
        this._body.append(this._linkFolder({
          label: folder.label,
          key: `${folder.link}:${folder.dty}:${folder.fromRty}`,
          via: { link: folder.link, dty: folder.dty, targetRty: folder.fromRty },
          childRtyId: folder.fromRty,
          viaChain: []
        }));
      }
    }
  }

  /**
   * Record types that point at `rtyId`, one entry per field, sorted by label:
   * resource fields (`lf`), in the Filter Builder relmarker fields as
   * bidirectional `related` branches, and with "Show relation types" as `r`
   * branches (`r` is followed in either direction).
   *
   * @private
   * @param {number} rtyId Scope record type.
   * @returns {{label:string, link:'lf'|'related'|'r', dty:number, fromRty:number}[]}
   */
  _reverseLinks(rtyId) {
    const out = [];
    const collect = (relation) => {
      const wanted = relation ? 'relmarker' : 'resource';
      for (const fromRty of this.dbdefs.linkedRectypes(rtyId, { direction: 'from', relation })) {
        if (this._hideUnused && this.dbdefs.isRectypeUsed?.(fromRty) === false) continue;
        for (const dty of this.dbdefs.pointerFieldsBetween(fromRty, rtyId)) {
          if (this.dbdefs.fieldGlobal(dty)?.type !== wanted) continue;
          // this type has the same relationship field: it is listed with its fields
          if (relation && !this._builderMode && this.dbdefs.field?.(rtyId, dty)) continue;
          if (!relation && this.dbdefs.parentLinks?.(rtyId)?.some((link) => link.parentRectypeId === Number(fromRty) && link.fieldId === Number(dty))) continue;
          const field = this.dbdefs.fieldName?.(fromRty, dty) || this.dbdefs.fieldGlobal(dty)?.name || `field ${dty}`;
          out.push({
            label: `« ${this.dbdefs.rectypeName(fromRty)} · ${field}${relation ? ` (${$HR('relationship')})` : ''}`,
            link: relation ? (this._builderMode ? 'related' : 'r') : 'lf',
            dty: Number(dty),
            fromRty: Number(fromRty)
          });
        }
      }
    };
    if (this._showReverse || !this._relationsShown()) collect(false);
    if (this._builderMode || this._relationsShown()) collect(true);
    return out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
  }

  /** Record header fields offered here; query-only ones appear in the Filter Builder only. */
  _headerFields() {
    return HEADER_FIELDS.filter((field) => this._builderMode || !field.builderOnly);
  }

  /** @returns {boolean} Whether a field type passes the header's type filter. */
  _typeShown(type) {
    const value = String(type || '').toLowerCase();
    if (this._fixedTypes && !this._selectableTypes.has(value)) return false;
    if (this._fixedTypes && !this._fixedTypeFilter) return true;
    const types = TYPE_FILTERS[this._typeFilter];
    return !types || types.includes(value);
  }

  /** @returns {HTMLElement[]} Metadata leaves passing the type filter (none when metadata is hidden). */
  _metadataLeaves(viaChain) {
    if (!this._showMetadata) return [];
    return this._headerFields().filter((field) => this._typeShown(field.fieldType))
      .map((field) => this._headerLeaf(field, viaChain));
  }

  /** Leaves every record has, for a scope without a record type: any field, title, metadata. */
  _anyRecordNodes(viaChain) {
    const nodes = [];
    if (!this._valuesOnly && this._typeShown('freetext')) nodes.push(this._headerLeaf({ dty: 'anyfield', label: 'Any field', fieldType: 'freetext' }, viaChain));
    if (this._includeHeaders) {
      if (this._typeShown('freetext')) nodes.push(this._headerLeaf({ dty: 'title', label: 'Title', fieldType: 'freetext' }, viaChain));
      nodes.push(...this._metadataLeaves(viaChain));
    }
    return nodes;
  }

  /** @returns {boolean} Whether relationship types and fields are shown (geographic and time fields). */
  _relationsShown() {
    return this._relationOptions === true && this._showRelations;
  }

  /** @returns {object[]} Fields of the Relationship record type; source, target and type are implied by the branch. */
  _relationFields() {
    const implied = new Set(['DT_PRIMARY_RESOURCE', 'DT_TARGET_RESOURCE', 'DT_RELATION_TYPE']
      .map((name) => this.dbdefs.dbconst?.(name)).filter((id) => id != null).map(Number));
    return (this.dbdefs.fields(this.dbdefs.dbconst?.('RT_RELATION') ?? 1) || [])
      .filter((field) => !implied.has(Number(field.id)) && field.type !== 'file' && this._typeShown(field.type));
  }

  /**
   * "Relationship type" and the fields of the relationship record, above the fields of the related records.
   *
   * @private
   * @param {string} key Key of the branch.
   * @param {Array<object>} viaChain Path to the related records; its last step gets the chosen types.
   * @param {HTMLElement} branch Element with the leaves of the branch.
   * @returns {HTMLElement[]}
   */
  _relationTypeNodes(key, viaChain, branch) {
    const nodes = [];
    const { via } = viaChain.at(-1);
    const vocabulary = Number(this.dbdefs.fieldGlobal(via.dty)?.vocabulary) || 0;
    if (vocabulary) {
      const row = document.createElement('div');
      row.className = 'h-fbtree-relation-type';
      const label = document.createElement('span');
      label.textContent = $HR('Relationship type');
      const host = document.createElement('div');
      row.append(label, host);
      const picker = createHInput('enum', host, {
        suppressLabel: true, source: new TermSource(this.dbdefs, vocabulary), value: via.types || null, multiple: true,
        emptyLabel: $HR('Any relationship type')
      });
      this._typePickers.push(picker);
      host.addEventListener('h-input-change', () => {
        this._setRelationTypes(key, via, [picker.getValue() ?? []].flat().map(Number).filter((id) => id > 0), branch);
      });
      nodes.push(row);
    }
    const fields = this._relationFields();
    if (fields.length) {
      const section = document.createElement('div');
      section.className = 'h-fbtree-section';
      section.textContent = $HR('Relationship Fields');
      nodes.push(section, ...fields.map((field) => this._headerLeaf(
        { dty: field.id, label: field.name, fieldType: field.type, rel: true, translate: false }, viaChain)));
      const related = document.createElement('div');
      related.className = 'h-fbtree-section';
      related.textContent = this.dbdefs.rectypeName(via.targetRty);
      nodes.push(related);
    }
    return nodes;
  }

  /**
   * Change the relationship types of a branch. The list of the picker stays open, so nothing is drawn again: the paths
   * of the leaves share the changed step. Marked fields of the branch are marked with the new types.
   *
   * @private
   * @param {string} key Key of the branch.
   * @param {object} via Link of the branch.
   * @param {number[]} types Term ids; empty = any type.
   * @param {HTMLElement} branch Element with the leaves of the branch.
   * @returns {void}
   */
  _setRelationTypes(key, via, types, branch) {
    const rows = [...branch.querySelectorAll('.h-fbtree-leaf')].filter((row) => row._fbPath);
    const marked = this._marks ? rows.filter((row) => this._marks.has(row._fbPath) === true) : [];
    for (const row of marked) this._marks.toggle(row._fbPath);
    if (types.length) via.types = [...types].sort((a, b) => a - b);
    else delete via.types;
    this._relationTypes.set(key, via.types || []);
    for (const row of marked) if (this._marks.has(row._fbPath) !== true) this._marks.toggle(row._fbPath);
    for (const row of rows) this._markRow(row, row._fbPath);
  }

  /** @private */
  _destroyTypePickers() {
    for (const picker of this._typePickers.splice(0)) void picker?.destroy?.();
  }

  /**
   * Relationship-record conditions of a `related` branch: "Relation type" (the most
   * used, so at the top) and a "Relationship Fields" folder with the Relationship
   * record type's other fields (source, target and type are implied by the branch).
   */
  _relationNodes(viaChain) {
    return [
      ...(this._typeShown('relationtype')
        ? [this._headerLeaf({ dty: 'reltype', label: 'Relation type', fieldType: 'relationtype', rel: true }, viaChain)] : []),
      this._sectionFolder($HR('Relationship Fields'), `${pathKey(viaChain)}:relfields`, () =>
        this._relationFields()
          .map((field) => this._headerLeaf(
            { dty: field.id, label: field.name, fieldType: field.type, rel: true, translate: false }, viaChain)))
    ];
  }

  /**
   * Leaves of the "Relationship" folder: the properties of a relationship and the
   * other fields of the Relationship record type (legacy report editor, mode 7).
   *
   * @private
   * @returns {HTMLElement[]}
   */
  _relationshipLeaves() {
    const relRty = this.dbdefs.dbconst?.('RT_RELATION') ?? 1;
    const skipped = new Set(RELATIONSHIP_SKIPPED.map((name) => this.dbdefs.dbconst?.(name))
      .filter((id) => id != null).map(Number));
    const items = RELATIONSHIP_PROPS.map((prop) => ({ ...prop, fieldType: 'relationship', relationship: true }));
    for (const field of this.dbdefs.fields(relRty) || []) {
      if (skipped.has(Number(field.id)) || field.type === 'file' || !this._typeShown(field.type)) continue;
      items.push({ dty: field.id, label: `${$HR('Relation')} ${field.name}`, fieldType: field.type, relationship: true, translate: false });
    }
    return items.map((item) => this._headerLeaf(item, []));
  }

  /** Build the record's Title, metadata and field sections. */
  _scopeNodes(rtyId, viaChain, linkedContext) {
    const nodes = [];
    if (linkedContext && this._typeFilter === 'all' && !this._fixedTypes && !this._valuesOnly) {
      nodes.push(this._headerLeaf({ dty: 'exists', label: `${this.dbdefs.rectypeName(rtyId)} records`, fieldType: 'exists' }, viaChain));
    }
    if (this._includeHeaders) {
      if (this._typeShown('freetext')) nodes.push(this._headerLeaf({ dty: 'title', label: 'Title', fieldType: 'freetext' }, viaChain));
      // without metadata: Title and the fields directly under the record type
      if (!this._showMetadata) return [...nodes, ...this._fieldsWithAny(rtyId, viaChain)];
      // no metadata field has the chosen type
      if (this._metadataLeaves(viaChain).length) {
        nodes.push(this._sectionFolder($HR('metadata'), `${pathKey(viaChain)}:metadata:${rtyId}`, () =>
          this._metadataLeaves(viaChain)));
      }
    }
    const fieldNodes = () => this._fieldsWithAny(rtyId, viaChain);
    // without title/metadata (geo and time field editors) a "fields" folder
    // would be the only section: list the fields directly
    if (!nodes.length) {
      return [
        ...(this._recordLeaves && !viaChain.length ? [this._headerLeaf({ dty: 'ids', label: 'Record ID', fieldType: 'record' }, [])] : []),
        ...fieldNodes()
      ];
    }
    nodes.push(this._sectionFolder($HR('fields'), `${pathKey(viaChain)}:fields:${rtyId}`, fieldNodes));
    return nodes;
  }

  /** "Any field" (query trees) and the field rows of a record type. */
  _fieldsWithAny(rtyId, viaChain) {
    return [
      ...(!this._valuesOnly && this._typeShown('freetext') ? [this._headerLeaf({ dty: 'anyfield', label: 'Any field', fieldType: 'freetext' }, viaChain)] : []),
      ...this._fieldNodes(rtyId, viaChain)
    ];
  }

  /**
   * Open the folders leading to the nearest selectable field (fewest link hops),
   * so a tree limited to its types (geo, date fields) shows one at once.
   * Follows the same forward links as `_fieldNodes`.
   *
   * @private
   * @param {number} rtyId Scope record type.
   * @returns {void}
   */
  _openFirstSelectable(rtyId) {
    const queue = [{ rty: Number(rtyId), viaChain: [], keys: [] }];
    const visited = new Set();
    while (queue.length) {
      const { rty, viaChain, keys } = queue.shift();
      if (visited.has(rty)) continue;
      visited.add(rty);
      const fields = this.dbdefs.fields(rty) || [];
      if (fields.some((field) => field.type !== 'file' && !(this._recordLeaves && field.type === 'resource') && this._selectableTypes?.has(String(field.type || '').toLowerCase()))) {
        for (const key of keys) this._openKeys.add(key);
        return;
      }
      if (viaChain.length >= this._maxDepth || this._flatOnly) continue;
      for (const parent of this._parentFolders(rty, viaChain)) {
        queue.push({ rty: parent.childRtyId, viaChain: [...viaChain, { via: parent.via }], keys: [...keys, parent.key] });
      }
      for (const field of fields) {
        if (!LINKABLE.has(field.type)) continue;
        const targets = (this.dbdefs.fieldGlobal(field.id)?.targetTypes || []).map(Number).filter((id) => id > 0);
        const link = field.type === 'relmarker' ? (this._builderMode ? 'related' : 'r') : 'lt';
        const key = `${pathKey(viaChain)}:${link}:${field.id}`;
        for (const target of targets) {
          queue.push({
            rty: target,
            viaChain: [...viaChain, { via: { link, dty: field.id, targetRty: target } }],
            // an ambiguous pointer has one sub-folder per target record type
            keys: [...keys, key, ...(targets.length > 1 ? [`${key}>${target}`] : [])]
          });
        }
      }
    }
  }

  /**
   * Open every branch that leads to a selectable field within some links (`scope.openDepth`); the others stay closed.
   *
   * @private
   * @param {number} rty Record type.
   * @param {number} depth Links left.
   * @param {Array<object>} [viaChain] Path to it.
   * @param {number[]} [seen] Record types in the path.
   * @returns {boolean} Whether it has or leads to a selectable field.
   */
  _openSelectable(rty, depth, viaChain = [], seen = [rty]) {
    const fields = this.dbdefs.fields(rty) || [];
    let found = fields.some((field) => this._selectableTypes.has(String(field.type || '').toLowerCase()));
    if (depth <= 0 || this._flatOnly) return found;
    const follow = (via, keys) => {
      const target = Number(via.targetRty);
      if (!(target > 0) || seen.includes(target)) return;
      if (!this._openSelectable(target, depth - 1, [...viaChain, { via }], [...seen, target])) return;
      for (const key of keys) this._openKeys.add(key);
      found = true;
    };

    for (const parent of this._parentFolders(rty, viaChain)) follow(parent.via, [parent.key]);
    for (const field of fields) {
      if (!LINKABLE.has(field.type)) continue;
      const targets = (this.dbdefs.fieldGlobal(field.id)?.targetTypes || []).map(Number);
      const link = field.type === 'relmarker' ? (this._builderMode ? 'related' : 'r') : 'lt';
      const key = `${pathKey(viaChain)}:${link}:${field.id}`;
      for (const target of targets) {
        follow({ link, dty: field.id, targetRty: target }, [key, ...(targets.length > 1 ? [`${key}>${target}`] : [])]);
      }
    }

    return found;
  }

  /**
   * Open the folders that lead to a field code (`10:lt134:12:28`, `scope.openCodes`).
   *
   * @private
   * @param {string} code Field path code.
   * @returns {void}
   */
  _openCode(code) {
    const tokens = String(code).split(':');
    const viaChain = [];
    for (let index = 1; index + 2 < tokens.length; index += 2) {
      const match = /^([a-z]+)(\d+)((?:\.\d+)*)$/i.exec(tokens[index]);
      const target = Number(tokens[index + 1]);
      if (!match || !(target > 0)) return;
      const link = match[1].toLowerCase();
      const dty = Number(match[2]);
      const key = `${pathKey(viaChain)}:${link}:${dty}`;
      // a pointer, its record type when it has several, a linked-from type; a key that is not in the tree does no harm
      const types = match[3].split('.').filter(Boolean).map(Number);
      for (const item of [key, `${key}>${target}`, `${key}:${target}`, `${link}:${dty}:${target}`]) {
        this._openKeys.add(item);
        if (types.length) this._relationTypes.set(item, types);
      }
      // a code with relationship types, a relationship field, or a relationship field of another type
      if (types.length || /^rel\d+$/.test(tokens.at(-1))
        || (index === 1 && link === 'r' && this.dbdefs.field && !this.dbdefs.field(Number(tokens[0]), dty))) {
        this._showRelations = true;
      }
      if (index === 1 && link === 'lf' && !(this.dbdefs.parentLinks?.(Number(tokens[0])) || [])
        .some((parent) => Number(parent.fieldId) === dty)) this._showReverse = true;
      viaChain.push({ via: { link, dty, targetRty: target } });
    }
  }

  /** Render one expandable section, preserving its open state. */
  _sectionFolder(label, key, children) {
    const wrap = document.createElement('div');
    wrap.className = 'h-fbtree-folder';
    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'h-menu-item h-fbtree-folder-head h-i18n';
    head.textContent = `${this._openKeys.has(key) ? '▾' : '▸'} ${label}`;
    head.dataset.treeKey = key;
    head.addEventListener('click', () => this._toggleFolder(key, head));
    wrap.append(head);
    if (this._openKeys.has(key)) {
      const body = document.createElement('div');
      body.className = 'h-fbtree-children';
      body.append(...children());
      wrap.append(body);
    }
    return wrap;
  }

  /**
   * Virtual parent branches of a child record type (plan 26): incoming `lf` links of the
   * flagged forward fields, labelled "Parent: <type>" (with the field when a type has several).
   *
   * @private
   * @param {number} rtyId Child record type.
   * @param {Array<object>} viaChain Path to this level.
   * @returns {Array<{label:string, key:string, via:object, childRtyId:number, viaChain:Array<object>}>} `_linkFolder` options.
   */
  _parentFolders(rtyId, viaChain) {
    const parents = this.dbdefs.parentLinks?.(rtyId) || [];
    return parents.map((parent) => {
      const duplicateType = parents.filter((link) => link.parentRectypeId === parent.parentRectypeId).length > 1;
      return {
        label: `${$HR('Parent')}: ${this.dbdefs.rectypeName(parent.parentRectypeId)}`
          + (duplicateType ? ` · ${this.dbdefs.fieldName(parent.parentRectypeId, parent.fieldId)}` : ''),
        key: `${pathKey(viaChain)}:lf:${parent.fieldId}:${parent.parentRectypeId}`,
        via: { link: 'lf', dty: parent.fieldId, targetRty: parent.parentRectypeId },
        childRtyId: parent.parentRectypeId,
        viaChain
      };
    });
  }

  /** @returns {HTMLElement[]} field rows + expandable pointer folders */
  _fieldNodes(rtyId, viaChain) {
    const parents = this._parentFolders(rtyId, viaChain);
    const parentField = parents.length ? this.dbdefs.dbconst?.('DT_PARENT_ENTITY') : 0;
    const fields = this.dbdefs.fields(rtyId).filter((field) => field.id !== parentField);
    if (this._alpha) {
      fields.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }

    const out = [];
    if (!this._flatOnly && viaChain.length < this._maxDepth && !(this._builderMode && !viaChain.length && this._disableLinks)) {
      for (const parent of parents) out.push(this._linkFolder(parent));
    }
    for (const field of fields) {
      const linkable = LINKABLE.has(field.type);
      const branchBlocked = linkable && this._builderMode && viaChain.length === 0
        && (this._disableLinks || this._excludedLinks.has(String(field.id)));
      if (branchBlocked) {
        const disabled = document.createElement('button');
        disabled.type = 'button';
        disabled.className = 'h-menu-item h-fbtree-leaf h-fbtree-leaf-disabled';
        disabled.textContent = field.name;
        disabled.title = $HR('This linked branch is already present. Add more conditions inside its table.');
        disabled.disabled = true;
        out.push(disabled);
        continue;
      }
      if (linkable && this._builderMode && viaChain.length >= this._maxDepth) continue;
      const selectable = !this._selectableTypes || this._selectableTypes.has(String(field.type || '').toLowerCase());
      // file fields are not offered (no proper way to select them yet); a type filter
      // keeps the pointer branches, so fields of that type in linked records stay reachable
      if (field.type === 'file' && !this._includeFiles) continue;
      if (this._hideUnselectable && !selectable && !linkable) continue;
      if (!linkable && !this._typeShown(field.type)) continue;
      if (linkable && viaChain.length < this._maxDepth && !this._flatOnly) {
        const targets = this.dbdefs.fieldGlobal(field.id)?.targetTypes || [];
        // in the Filter Builder a relmarker is a bidirectional `related` branch;
        // field-path editors write lt for a pointer and r (related, either direction) for a relationship
        const link = field.type === 'relmarker' ? (this._builderMode ? 'related' : 'r') : 'lt';
        out.push(this._linkFolder({
          label: field.name,
          key: `${pathKey(viaChain)}:${link}:${field.id}`,
          via: { link, dty: field.id, targetRty: targets.length === 1 ? targets[0] : '' },
          childRtyId: targets.length === 1 ? targets[0] : null,
          targets,
          viaChain,
          recordField: this._recordLeaves && field.type === 'resource' ? field : null
        }));
      } else if (this._enumOutputs?.length && ['enum', 'relationtype'].includes(field.type)) {
        // one leaf standing for the term label unless "enum fields" is checked
        out.push(this._showEnumOutputs ? this._enumFolder(field, viaChain) : this._leaf(field, viaChain, 'term'));
      } else if (!this._hideUnselectable || selectable) {
        out.push(this._leaf(field, viaChain));
      }
    }
    return out;
  }

  _headerLeaf(item, viaChain = []) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'h-menu-item h-fbtree-leaf h-fbtree-header-leaf';
    // field names come from the database; only built-in labels are translated
    row.textContent = item.translate === false ? item.label : $HR(item.label);
    const type = document.createElement('span');
    type.className = 'h-fbtree-type';
    type.textContent = item.fieldType;
    row.append(type);
    // a relationship field and an endpoint field may share an id
    const excludedKey = item.rel ? `rel:${item.dty}` : String(item.dty);
    if (!viaChain.length && this._excludedFields.has(excludedKey)) {
      row.disabled = true;
      row.classList.add('h-fbtree-leaf-disabled');
    }
    const pick = { dty: item.dty, fieldType: item.fieldType };
    if (item.rel) pick.rel = true;
    if (item.relationship) pick.relationship = true;
    const path = [...viaChain, pick];
    this._setupLeaf(row, path);
    row.addEventListener('click', () => this._choose(row, path));
    return row;
  }

  /**
   * Build a leaf row for one flat field, wired to call `onPick` with its full path.
   *
   * @private
   * @param {object} field Field descriptor; see `HDbDefs#fields`.
   * @param {Array} viaChain Pointer-hop prefix leading to this field's scope rectype.
   * @param {string} [term] Enum output the leaf stands for.
   * @returns {HTMLButtonElement}
   */
  _leaf(field, viaChain, term = null) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'h-menu-item h-fbtree-leaf';
    const selectable = !this._selectableTypes || this._selectableTypes.has(String(field.type || '').toLowerCase());
    const available = selectable && (viaChain.length || !this._excludedFields.has(String(field.id)));
    if (!available) row.classList.add('h-fbtree-leaf-disabled');
    row.disabled = !available;
    row.textContent = `${field.name}`;
    const type = document.createElement('span');
    type.className = 'h-fbtree-type';
    type.textContent = field.type;
    row.append(type);
    const path = [...viaChain, { dty: field.id, fieldType: field.type, ...(term ? { term } : {}) }];
    this._setupLeaf(row, path);
    row.addEventListener('click', () => this._choose(row, path));
    return row;
  }

  /**
   * Folder of an enum field with one leaf per output (label, code, internal id).
   *
   * @private
   * @param {object} field Field descriptor; see `HDbDefs#fields`.
   * @param {Array} viaChain Pointer-hop prefix leading to this field's scope rectype.
   * @returns {HTMLElement}
   */
  _enumFolder(field, viaChain) {
    return this._sectionFolder(field.name, `${pathKey(viaChain)}:enum:${field.id}`, () => this._enumOutputs.map((output) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'h-menu-item h-fbtree-leaf h-fbtree-term-leaf';
      row.textContent = $HR(output.label);
      const type = document.createElement('span');
      type.className = 'h-fbtree-type';
      type.textContent = output.term;
      row.append(type);
      const path = [...viaChain, { dty: field.id, fieldType: field.type, term: output.term }];
      this._setupLeaf(row, path);
      row.addEventListener('click', () => this._choose(row, path));
      return row;
    }));
  }

  /**
   * Build an expandable pointer-field folder, recursing into its target rectype's fields when open.
   *
   * @private
   * @param {object} options Folder definition.
   * @param {string} options.label Folder label.
   * @param {string} options.key Unique open/closed state key.
   * @param {{link: string, dty: number, targetRty: number|string}} options.via Pointer hop this folder represents.
   * @param {number|string|null} options.childRtyId Target rectype to expand into, when unambiguous.
   * @param {Array<number>} [options.targets] Candidate target rectypes, when ambiguous.
   * @returns {HTMLElement}
   */
  _linkFolder({ label, key, via, childRtyId, targets = [], viaChain = [], recordField = null }) {
    const wrap = document.createElement('div');
    wrap.className = 'h-fbtree-folder';

    const head = document.createElement('button');
    head.type = 'button';
    head.className = 'h-menu-item h-fbtree-folder-head';
    head.textContent = (this._openKeys.has(key) ? '▾ ' : '▸ ') + label;
    head.dataset.treeKey = key;
    head.addEventListener('click', () => this._toggleFolder(key, head));
    wrap.append(head);

    if (!this._openKeys.has(key)) return wrap;

    const kids = document.createElement('div');
    kids.className = 'h-fbtree-children';

    // the pointer field itself (its records as values), above the fields of the linked records
    if (recordField) kids.append(this._leaf({ ...recordField, name: `${$HR('Record')}: ${recordField.name}` }, viaChain));

    // a relationship branch starts with the Relationship record's own conditions
    const relation = via.link === 'related';
    const rty = Number(childRtyId) > 0 ? Number(childRtyId) : null;
    const ambiguous = !childRtyId && targets.length > 1;   // each target sub-folder lists them
    if (relation && !ambiguous) {
      kids.append(...this._relationNodes([...viaChain, { via: { ...via, targetRty: rty || '' } }]));
    }

    // ambiguous target: let the user pick which linked rectype to descend into
    if (ambiguous) {
      for (const target of targets) {
        kids.append(this._linkFolder({
          label: this.dbdefs.rectypeName(target),
          key: `${key}>${target}`,
          via: { ...via, targetRty: target },
          childRtyId: target,
          viaChain
        }));
      }
      wrap.append(kids);
      return wrap;
    }

    if (rty) {
      const relationTypes = via.link === 'r' && this._relationsShown();
      const types = relationTypes ? this._relationTypes.get(key) : null;
      const nextChain = [...viaChain, { via: { ...via, targetRty: rty, ...(types?.length ? { types } : {}) } }];
      if (relationTypes) kids.append(...this._relationTypeNodes(key, nextChain, kids));
      for (const node of this._scopeNodes(rty, nextChain, true)) {
        kids.append(node);
      }
    } else if (relation) {
      // relationship to any record type
      kids.append(...this._anyRecordNodes([...viaChain, { via: { ...via, targetRty: '' } }]));
    }
    wrap.append(kids);
    return wrap;
  }


  /** Toggle a lazy folder without moving the clicked row in the scroll viewport. */
  _toggleFolder(key, head) {
    const previousTop = head.getBoundingClientRect().top;
    if (this._openKeys.has(key)) this._openKeys.delete(key);
    else this._openKeys.add(key);
    this._renderBody();
    const replacement = [...this._body.querySelectorAll('[data-tree-key]')]
      .find((node) => node.dataset.treeKey === key);
    if (replacement) this._body.scrollTop += replacement.getBoundingClientRect().top - previousTop;
  }

  /**
   * Build a labeled checkbox toolbar toggle.
   *
   * @private
   * @param {string} label Toggle label.
   * @param {boolean} checked Initial checked state.
   * @param {function(boolean): void} onChange Called with the new checked state.
   * @returns {HTMLElement}
   */
  _toggle(label, checked, onChange) {
    const wrap = document.createElement('label');
    wrap.className = 'h-fbtree-toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'h-checkbox';
    input.checked = !!checked;
    input.addEventListener('change', () => onChange(input.checked));
    wrap.append(input, document.createTextNode(' ' + label));
    return wrap;
  }
}


/** Identity of a leaf path (marked leaves). */
function selectionKey(path) {
  return JSON.stringify(path);
}

/** Return a stable branch identifier for a linked path. */
function pathKey(viaChain) {
  return (viaChain || []).map(({ via }) =>
    (via?.link || 'lt') + ':' + (via?.dty ?? '') + ':' + (via?.targetRty ?? '')).join('>') || 'root';
}

/**
 * Place the field tree below its anchor, or above when more room is available there.
 * Bounded by the enclosing dialog, or by the window with `viewport`.
 */
function positionNear(el, anchor, { viewport = false } = {}) {
  const rect = anchor.getBoundingClientRect();
  const dialogRect = viewport ? null : anchor.closest('dialog')?.getBoundingClientRect();
  const topLimit = Math.max(8, dialogRect?.top ?? 8);
  const bottomLimit = Math.min(window.innerHeight - 8, dialogRect?.bottom ?? window.innerHeight - 8);
  const below = bottomLimit - rect.bottom - 4;
  const above = rect.top - topLimit - 4;
  const openBelow = below >= el.offsetHeight || below >= above;
  // The limit is the room on the chosen side (and the CSS cap: 60vh, 85vh when tall), not
  // the height at opening - that is only the collapsed folders, and expanded ones must fit.
  const cap = window.innerHeight * (viewport ? 0.85 : 0.6);
  el.style.maxHeight = `${Math.max(80, Math.min(cap, openBelow ? below : above))}px`;
  el.style.position = 'fixed';
  if (openBelow) {
    el.style.top = `${rect.bottom + 2}px`;
    el.style.bottom = '';
  } else {
    // anchored by its bottom edge, so it grows upwards as folders open
    el.style.top = '';
    el.style.bottom = `${window.innerHeight - rect.top + 2}px`;
  }
  el.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - el.offsetWidth - 8))}px`;
}
