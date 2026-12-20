/**
 * @file HFilter.js
 * @brief The filters of a published page (plan 27b §11.3): a list of saved filters and
 *        query sources shown as buttons, a list or a select; choosing one runs it, a
 *        parameterized one shows its Filter Form (HFilterForm, without Builder) above the list.
 *
 * The Filter Form has Close (back to the list only). One item only: no list. A
 * parameterized single item shows its Filter Form alone, without Close; the
 * host does not show the pane at all for a single item without parameters (`needsPane`).
 * The Filter widget of a website page calls `showSingle()`: the form, else one button.
 * Workspaces (plan 21b): `group` shows the items in sections by their owner, `search` has an input above the list; a host
 * that runs the items itself (Explorer) gives `onSelect` and its own rows (`renderItem`). The mode `tree` shows the folders
 * of a workspace (option `tree`, workspaceTree.js).
 *
 * The items are references: the host resolves each one when it is chosen (`resolve`), so
 * the latest version of the filter is used. Also the Filter widget of a website page (plan 27l §3).
 *
 * With a `requestMonitor` (plan 27l §4) a loading veil covers the whole widget while requests run, with a Stop button
 * above it, as the query panel of Explorer (after a short delay, so quick requests do not make it flicker; review
 * 2026-11-16); Stop ends them all (`abortAll`: fetches aborted, the server asked to stop the SQL).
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

import { HBaseWidget } from '../HBaseWidget.js';
import { HFilterForm } from './HFilterForm.js';
import { createHInput } from '../form/inputs/createHInput.js';
import { ownerSections } from '../../utils/ownerSections.js';
import { QUERY_SOURCE_KINDS, hasQuerySourceKinds } from '../../data/querySourceKinds.js';
import { hasQueryParameters, resolveQueryParameters } from '../../data/queryParameters.js';
import { $HR } from '../../ui/i18n/HResource.js';
import './HFilter.css';

/** Presentations of the list. */
const MODES = ['buttons', 'list', 'select', 'tree'];

/** Milliseconds before Stop is shown (as the rail of Explorer). */
export const STOP_DELAY = 300;

/** List of filters of a page and the Filter Form of the chosen one. */
export class HFilter extends HBaseWidget {
  /**
   * @param {HTMLElement} container Widget host.
   * @param {object} options
   * @param {Array<{key: string, title: string, parameterized?: boolean}>} options.items Filters in their order.
   * @param {'buttons'|'list'|'select'|'tree'} [options.mode='buttons'] Presentation of the list.
   * @param {Array<object>|null} [options.tree] Mode tree: folders `{key, folder, children}` and items by their `key`; an
   *        item that is not in `items` and a folder without items are not shown.
   * @param {(item: object) => Promise<object|null>} options.resolve The DataSource of an item
   *        (`{request: {q}, presentation: {filterForm}}`), null when it can not be read.
   * @param {(dataSource: object) => Promise<*>|*} options.onRun Run a DataSource (parameters resolved).
   * @param {boolean} [options.group=false] Sections by owner (items with `ownerGroupId`, `ownerName`; plan 21b); not
   *        in a tree.
   * @param {object|null} [options.owners] Users and groups (UserGroupManager data) for the captions of the sections; without
   *        them the `ownerName` of the items.
   * @param {boolean} [options.sort=false] The items of a section by title, not in the given order.
   * @param {Set<string>} [options.collapsed] Keys of the collapsed sections, kept by the host.
   * @param {boolean} [options.search=false] A search input above the list (not for a select).
   * @param {string} [options.searchText] Its text at first.
   * @param {string} [options.searchPlaceholder='Search'] Its placeholder.
   * @param {(text: string) => void} [options.onSearch] The text was changed.
   * @param {boolean} [options.kindFilter=false] With the search: a filter by the kinds of query sources (items with the
   *        flags of querySourceKinds.js).
   * @param {string[]} [options.kinds] Its kinds at first.
   * @param {(kinds: string[]) => void} [options.onKinds] The kinds were changed.
   * @param {boolean} [options.showAlways=false] The list also for one item or none.
   * @param {string} [options.emptyText='No filters'] Shown without items (found).
   * @param {(item: object) => *} [options.onSelect] Run an item; instead of `resolve`, the Filter Form and `onRun`.
   * @param {(item: object) => HTMLElement} [options.renderItem] The row of an item in the modes list and tree; it handles
   *        its click.
   * @param {object} [options.dbdefs] HDbDefs for the Filter Form.
   * @param {object} [options.apiClient] HeuristApiClient for the value lists and counts of the Filter Form.
   * @param {(error: Error) => void} [options.onError] An item could not be read or run.
   * @param {import('../../api/RequestMonitor.js').RequestMonitor|null} [options.requestMonitor] The requests of the
   *        page / Explorer: Stop while they run.
   * @returns {HFilter}
   */
  attach(container, options = {}) {
    super.attach(container, options);
    this.items = Array.isArray(options.items) ? options.items : [];
    this.mode = MODES.includes(options.mode) ? options.mode : 'buttons';
    this.grouped = options.group === true && this.mode !== 'tree';
    this.selectedKey = null;
    this.searchText = String(options.searchText || '');
    this.kinds = Array.isArray(options.kinds) ? options.kinds : [];
    this._collapsed = options.collapsed instanceof Set ? options.collapsed : new Set();
    this.form = null;
    this._run = 0;
    return this;
  }

  /**
   * @param {Array<object>} items Filter items.
   * @param {(key: string) => boolean} [isParameterized] Known parameterized items.
   * @returns {boolean} Whether a pane is needed: more than one item, or one parameterized item.
   */
  static needsPane(items, isParameterized = () => false) {
    if (!Array.isArray(items) || !items.length) return false;
    return items.length > 1 || isParameterized(items[0].key) === true;
  }

  /** @returns {HFilter} Render the form host and below it the list (one item: none). */
  render() {
    if (!this.container) throw new Error('HFilter must be attached before render');
    this.container.classList.add('h-widget', 'h-filter', `h-filter-${this.mode}`);
    this.container.replaceChildren();
    this._renderStop();
    this.formHost = document.createElement('div');
    this.formHost.className = 'h-filter-form-host';
    this.formHost.hidden = true;
    this.container.append(this.formHost);
    this.listElement = null;
    if (this.items.length > 1 || this.options.showAlways) this._appendList();
    this.state = 'rendered';
    return this;
  }

  /**
   * Other items (the workspace or its query sources were changed); the chosen one stays marked, an open Filter Form stays.
   *
   * @param {Array<object>} items
   * @returns {void}
   */
  setItems(items) {
    this.items = Array.isArray(items) ? items : [];
    if (!this.listElement) {
      if (this.items.length > 1 || this.options.showAlways) {
        this._appendList();
        this.listElement.hidden = Boolean(this.form);
      }
    } else if (this.itemsElement) {
      this._drawItems();
    } else {
      const list = this.mode === 'select' ? this._renderSelect() : this._renderList();
      list.hidden = this.listElement.hidden;
      this.listElement.replaceWith(list);
      this.listElement = list;
    }
    this._markSelected();
  }

  /**
   * Choose an item: run it, or show its Filter Form when it has parameters.
   *
   * @param {string} key Item key.
   * @returns {Promise<boolean>} False when the item is unknown or could not be read.
   */
  async select(key) {
    const item = this.items.find((entry) => entry.key === key);
    if (!item) return false;
    const run = ++this._run;
    this.selectedKey = key;
    this._markSelected();
    if (typeof this.options.onSelect === 'function') {
      await this.options.onSelect(item);
      return true;
    }
    let source;
    try {
      source = await this.options.resolve(item);
    } catch (error) {
      if (run === this._run) this.options.onError?.(error);
      return false;
    }
    if (run !== this._run) return false;
    if (!source?.request?.q) {
      this.options.onError?.(new Error(`${item.title}: ${$HR('this filter can not be read')}`));
      return false;
    }
    await this._closeForm();
    if (hasQueryParameters(source.request.q)) {
      this._showForm(source);
      return true;
    }
    await this.options.onRun(source);
    return true;
  }

  /**
   * The Filter Form of a source that is not one of the items, filled in with values (a Saved filter of a website page
   * with values still missing, plan 27j). A source without parameters runs at once.
   *
   * @param {object} source DataSource with `request.q` (with `$NAME$` parameters) and `presentation.filterForm`.
   * @param {object} [values] Values by parameter name.
   * @param {{key?: string|null}} [options] `key`: the item of this source, marked in the list.
   * @returns {Promise<boolean>}
   */
  async showSource(source, values = {}, { key = null } = {}) {
    if (!source?.request?.q) return false;
    ++this._run;
    // the item of the source, when it is one of the list (a Saved filter of the page URL, plan 27l §3)
    this.selectedKey = this.items.some((item) => item.key === key) ? key : null;
    this._markSelected();
    await this._closeForm();
    if (hasQueryParameters(source.request.q)) {
      this._showForm(source, values);
      return true;
    }
    await this.options.onRun(source);
    return true;
  }

  /**
   * One item only, on a website page (plan 21a review, Artem 2026-11-30: a single filter was not visible): a
   * parameterized item shows its Filter Form at once, without Close; any other item (also one that can not be read
   * now) is one button that runs it. The published Explorer leaves the pane out instead (`needsPane`).
   *
   * @param {{autoSearch?: boolean}} [options] `autoSearch` false: the form does not search when it opens (the page
   *        already asks for a search, e.g. a Saved filter of the URL).
   * @returns {Promise<boolean>} True when something is shown.
   */
  async showSingle({ autoSearch = true } = {}) {
    if (this.items.length !== 1 || this.listElement) return false;
    const item = this.items[0];
    const run = ++this._run;
    let source = null;
    try {
      source = await this.options.resolve(item);
    } catch (error) {
      this.options.onError?.(error);
    }
    if (run !== this._run || this.form) return false;
    if (source?.request?.q && hasQueryParameters(source.request.q)) {
      this._showForm(source, {}, { autoSearch });
      return true;
    }
    this._appendList();
    this._markSelected();
    return true;
  }

  /**
   * Mark an item of the list without running it (its records are shown already).
   *
   * @param {string|null} key
   */
  mark(key) {
    this.selectedKey = this.items.some((item) => item.key === key) ? key : null;
    this._markSelected();
  }

  /** @inheritdoc */
  async destroy() {
    clearTimeout(this._stopTimer);
    this._unwatch?.();
    await this._closeForm();
    await super.destroy();
  }

  /**
   * The Stop button (hidden) and its watch of the request monitor: shown after STOP_DELAY while requests run.
   *
   * @private
   */
  _renderStop() {
    const monitor = this.options.requestMonitor;
    this._unwatch?.();
    this._unwatch = null;
    this.stopButton = null;
    if (!monitor?.addEventListener) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'h-btn h-btn-small h-btn-danger h-filter-stop';
    button.hidden = true;
    button.title = $HR('Stop the running search');
    const icon = document.createElement('span');
    icon.className = 'fa-solid fa-circle-stop';
    icon.setAttribute('aria-hidden', 'true');
    const caption = document.createElement('span');
    caption.className = 'h-i18n';
    caption.textContent = $HR('Stop');
    button.append(icon, ' ', caption);
    this.listen(button, 'click', () => {
      monitor.abortAll();
      this._showStop(false);
    });
    this.stopButton = button;
    this.container.append(button);
    const update = () => {
      if (!monitor.inFlightCount) {
        clearTimeout(this._stopTimer);
        this._stopTimer = null;
        this._showStop(false);
        return;
      }
      if (!this.stopButton.hidden || this._stopTimer) return;
      this._stopTimer = setTimeout(() => {
        this._stopTimer = null;
        this._showStop(monitor.inFlightCount > 0);
      }, STOP_DELAY);
    };
    monitor.addEventListener('change', update);
    this._unwatch = () => monitor.removeEventListener('change', update);
    update();
  }

  /** The loading veil over the widget and its Stop button. @private */
  _showStop(on) {
    if (this.stopButton) this.stopButton.hidden = !on;
    this.container?.classList.toggle('is-loading', Boolean(on && this.stopButton));
  }

  /** The list at the end of the widget; with a search input both in one element. @private */
  _appendList() {
    this.itemsElement = null;
    if (this.mode === 'select' || !this.options.search) {
      this.listElement = this.mode === 'select' ? this._renderSelect() : this._renderList();
    } else {
      this.listElement = document.createElement('div');
      this.listElement.className = 'h-filter-panel';
      const controls = document.createElement('div');
      controls.className = 'h-filter-controls';
      controls.append(this._renderSearch());
      if (this.options.kindFilter === true) controls.append(this._renderKinds());
      this.itemsElement = this._renderList();
      this.listElement.append(controls, this.itemsElement);
    }
    this.container.append(this.listElement);
  }

  /** The search input above the list. @private */
  _renderSearch() {
    const search = document.createElement('input');
    search.type = 'search';
    search.className = 'h-input h-grow h-filter-search';
    search.placeholder = $HR(this.options.searchPlaceholder || 'Search');
    search.setAttribute('aria-label', search.placeholder);
    search.value = this.searchText;
    this.listen(search, 'input', () => {
      this.searchText = search.value;
      this.options.onSearch?.(search.value);
      this._drawItems();
      this._markSelected();
    });
    return search;
  }

  /** The filter by kind beside the search: nothing chosen = all, else the items with every chosen kind. @private */
  _renderKinds() {
    const host = document.createElement('div');
    host.className = 'h-filter-kinds';
    const input = createHInput('enum', host, {
      suppressLabel: true,
      multiple: true,
      numeric: false,
      // button text when nothing is chosen
      emptyLabel: $HR('All kinds'),
      terms: QUERY_SOURCE_KINDS.map(({ id, label }) => ({ id, label: $HR(label), depth: 1 })),
      value: this.kinds
    });
    this.listen(host, 'h-input-change', () => {
      this.kinds = [input.getValue()].flat().filter(Boolean).map(String);
      this.options.onKinds?.(this.kinds);
      this._drawItems();
      this._markSelected();
    });
    return host;
  }

  /** The list below the controls again. @private */
  _drawItems() {
    const list = this._renderList();
    this.itemsElement.replaceWith(list);
    this.itemsElement = list;
  }

  /** The items that match the search text and the kinds. @private */
  _foundItems() {
    if (!this.options.search || this.mode === 'select') return this.items;
    const text = this.searchText.trim().toLowerCase();
    const kinds = this.options.kindFilter === true ? this.kinds : [];
    return this.items.filter((item) => String(item.title).toLowerCase().includes(text) && hasQuerySourceKinds(item, kinds));
  }

  /** Sections of items by owner. @private */
  _sections(items) {
    const known = this.options.owners || {};
    const groups = [...(known.groups || [])];
    const ids = new Set([...groups, ...(known.users || [])].map((owner) => Number(owner.id)));
    for (const item of items) {
      if (item.ownerGroupId == null || !item.ownerName || ids.has(Number(item.ownerGroupId))) continue;
      ids.add(Number(item.ownerGroupId));
      groups.push({ id: item.ownerGroupId, name: item.ownerName });
    }
    return ownerSections(items, { ...known, groups }, { sort: this.options.sort === true });
  }

  _renderList() {
    const list = document.createElement('div');
    list.className = this.mode === 'buttons' ? 'h-filter-buttons' : 'h-filter-list';
    list.classList.toggle('h-filter-rows', this.mode !== 'buttons' && typeof this.options.renderItem === 'function');
    const items = this._foundItems();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'h-filter-empty h-muted';
      empty.textContent = $HR(this.options.emptyText || 'No filters');
      list.append(empty);
      return list;
    }
    // a search or a kind opens the sections
    const searching = Boolean(this.options.search && (this.searchText.trim() || (this.options.kindFilter === true && this.kinds.length)));
    if (this.mode === 'tree') {
      list.classList.add('is-tree');
      list.append(...this._renderNodes(this.options.tree || items, new Map(items.map((item) => [item.key, item])), searching));
      return list;
    }
    if (!this.grouped) {
      list.setAttribute('role', 'listbox');
      list.append(...items.map((item) => this._renderItem(item)));
      return list;
    }
    list.classList.add('is-grouped');
    for (const section of this._sections(items)) {
      list.append(this._renderSection(section, section.items.length, section.items.map((item) => this._renderItem(item)), searching));
    }
    return list;
  }

  /** A section that collapses: the items of an owner, or a folder. @private */
  _renderSection({ key, label }, number, content, searching) {
    const details = document.createElement('details');
    details.className = 'h-filter-section';
    details.open = searching || !this._collapsed.has(key);
    const summary = document.createElement('summary');
    summary.className = 'h-filter-section-title';
    const name = document.createElement('span');
    name.className = 'h-filter-section-name';
    name.textContent = label;
    const count = document.createElement('span');
    count.className = 'h-filter-section-count';
    count.textContent = String(number);
    summary.append(name, count);
    details.append(summary, ...content);
    this.listen(details, 'toggle', () => {
      // a search opens the sections; the ones collapsed by the user stay so after it
      if (searching) return;
      if (details.open) this._collapsed.delete(key);
      else this._collapsed.add(key);
    });
    return details;
  }

  /** The nodes of a tree: the items found, and the folders that have some. @private */
  _renderNodes(nodes, found, searching) {
    const count = (list) => list.reduce((sum, node) => sum + (node.children ? count(node.children) : Number(found.has(node.key))), 0);
    return nodes.flatMap((node) => {
      if (!node.children) return found.has(node.key) ? [this._renderItem(found.get(node.key))] : [];
      const number = count(node.children);
      if (!number) return [];
      const content = document.createElement('div');
      content.className = 'h-filter-folder-items';
      content.append(...this._renderNodes(node.children, found, searching));
      const section = this._renderSection({ key: node.key, label: node.folder }, number, [content], searching);
      section.classList.add('h-filter-folder');
      return [section];
    });
  }

  /** Whether the list has sections (it is no listbox then). @private */
  _isSectioned() {
    return this.grouped || this.mode === 'tree';
  }

  /** One item: the row of the host, or a button. @private */
  _renderItem(item) {
    if (this.mode !== 'buttons' && typeof this.options.renderItem === 'function') return this.options.renderItem(item);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = this.mode === 'buttons' ? 'h-btn h-filter-item' : 'h-filter-item';
    button.dataset.key = item.key;
    button.setAttribute('role', this._isSectioned() ? 'button' : 'option');
    button.textContent = item.title;
    button.title = item.title;
    this.listen(button, 'click', () => void this.select(item.key));
    return button;
  }

  _renderSelect() {
    const select = document.createElement('select');
    select.className = 'h-select h-filter-select';
    select.setAttribute('aria-label', $HR('Filter'));
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = $HR('Select a filter...');
    select.append(empty);
    const addOptions = (parent, items) => {
      for (const item of items) {
        const option = document.createElement('option');
        option.value = item.key;
        option.textContent = item.title;
        parent.append(option);
      }
    };
    if (this.grouped) {
      for (const section of this._sections(this.items)) {
        const group = document.createElement('optgroup');
        group.label = section.label;
        addOptions(group, section.items);
        select.append(group);
      }
    } else {
      addOptions(select, this.items);
    }
    this.listen(select, 'change', () => { if (select.value) void this.select(select.value); });
    return select;
  }

  _markSelected() {
    if (!this.listElement) return;
    if (this.mode === 'select') {
      this.listElement.value = this.selectedKey || '';
      return;
    }
    for (const button of this.listElement.querySelectorAll('.h-filter-item')) {
      const on = button.dataset.key === this.selectedKey;
      button.classList.toggle('is-selected', on);
      button.setAttribute(this._isSectioned() ? 'aria-pressed' : 'aria-selected', on ? 'true' : 'false');
    }
  }

  /**
   * The Filter Form of a parameterized source: no Builder (no `onOpenBuilder`); Close only
   * with a list. The list is hidden while the form is open, Close shows it again. The form searches on open and Reset
   * unless "Don't search when the form is empty" (`autoSearch`, 2026-12-01).
   */
  _showForm(source, values = {}, { autoSearch = true } = {}) {
    this.formHost.hidden = false;
    if (this.listElement) this.listElement.hidden = true;
    const host = document.createElement('div');
    this.formHost.replaceChildren(host);
    this.form = new HFilterForm().attach(host, {
      definition: { query: source.request.q, filterForm: source.presentation?.filterForm || null },
      values,
      dbdefs: this.options.dbdefs,
      apiClient: this.options.apiClient || null,
      composeQuery: (item, values) => resolveQueryParameters(item.query, values, item.filterForm),
      selectExtent: this.options.selectExtent || null,
      runtimeMode: 'published',
      autoSearch,
      onClose: this.listElement ? () => void this._closeForm() : null,
      onSubmit: ({ query }) => {
        const resolved = structuredClone(source);
        resolved.request.q = query.q;
        if (query.extent) resolved.request.extent = query.extent;
        return this.options.onRun(resolved);
      }
    }).render();
  }

  async _closeForm() {
    await this.form?.destroy();
    this.form = null;
    if (this.formHost) {
      this.formHost.replaceChildren();
      this.formHost.hidden = true;
    }
    if (this.listElement) this.listElement.hidden = false;
  }
}
