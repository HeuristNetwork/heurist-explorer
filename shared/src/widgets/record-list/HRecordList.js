/**
 * @file HRecordList.js
 * @brief Framework-independent reusable Heurist record-list widget.
 *
 * Search ownership and server pagination remain with the host (DataApplication,
 * or RecordListLoader for other hosts such as the record manager, plan 21). This
 * class only renders pages and reports interaction through adapter callbacks.
 *
 * Options added for other hosts (plan 21): `topBar` (a row above the toolbar,
 * filled with `setTopBarContent`), `selectionMode: 'multi'|'single'`, `listTools`
 * (Sort and Show owners after the search; `sortExclude`), and the `onRecordActivate`
 * callback that replaces "double-click = edit". The search box filters by the title
 * (`{title: text}`); `searchAnyField: true` searches every field value (`{f: text}`). The `recordTools` callback (plan 24)
 * gives an element per record that the list places, always visible: first in the item
 * (list), after the admin info in the card top (extended), below the card top (card, row).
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
import { $HR } from '../../ui/i18n/HResource.js';
import { dataPopupMode, extendedViewTemplate } from "./recordTemplates.js";
import { createOwnersCheckbox, createOwnersToggle, createSortSelect } from "./ListToolControls.js";
import { pageEntries } from "./pageEntries.js";
import { createTabSet } from "../layout/tabs.js";
import { adminInfoHtml, recordTypeIconUrl } from "./recordAdminInfo.js";
import template from "./HRecordList.html?raw";
import "./HRecordList.css";
import "../site/siteTabs.css";

const PAGE_SIZES = [10, 50, 100, 500, 1000, 5000];
// "full": Full record view - one record with the Extended template, prev / next or tabs instead of the
// pagination (the story map, plan 27q1 §15)
const VIEW_MODES = ["list", "card", "row", "big", "full"];

/** Renders records using native DOM/CSS without a UI framework. */
export class HRecordList extends HBaseWidget {
  /**
   * Attach to a container, build the widget shell, and wire up interaction callbacks.
   *
   * @param {object} context Widget context; see `DataApplication#_engineContext`.
   * @param {HTMLElement} context.container Element to render the record list into.
   * @param {object} [context.options] Engine options (columns, controls, interaction flags, view mode, …).
   * @param {Function} context.onSelectionChange Called with selected record IDs.
   * @param {Function} context.onEditRecord Called with a record ID to edit and `{pageIds}` (the ids of the page).
   * @param {Function} context.onCollectionToggle Called with `(recordId, collected)` to toggle persistent collection membership.
   * @param {Function} context.onCollectionAction Called with `(action, recordIds)` for bulk collection actions.
   *        Option `collectionLabels`: other English texts of the collection labels, by the default text (`{"Clear
   *        collection": "Clear the list"}`; the ID list of the Filter Builder, plan 03a).
   * @param {Function} [context.onSaveSelection] Called with `('selection'|'collection', recordIds)` by *Save selection
   *        / collection as Query Source* of the selection menu, shown only with the option `selectionSaveEnabled`
   *        (the Data module in Explorer, 2026-12-14; not in the record manager).
   * @param {Function} context.onDataRequest Called with `{offset, limit, sort, filter}` to request a page of data.
   * @param {Function} context.onRecordContentRequest Called to lazily load a record's presentation HTML.
   * @param {Function} context.onViewRecord Called with a record ID to view.
   * @param {Function} [context.onDeleteRecord] Called with a record ID to delete (the trash beside the pen, with
   *        `interaction.deleteEnabled`; 27q3 review 1).
   * @param {Function} context.onViewModeChange Called with the new view mode.
   * @param {Function} context.onDataSourceAction Called with a datasource action id (workspace/save-filter/save-source).
   * @param {Function} [context.onRecordActivate] Called with a record ID on double-click; when given,
   *        double-click no longer edits (the record manager selects with it, plan 21).
   * @param {(record: object) => HTMLElement|null} [context.recordTools] The tools of a record (the
   *        relations mode of the record manager, plan 24); the owner wires them.
   * @param {(id: number, index: number) => void} [context.onCurrentRecordChange] The current record changed: the
   *        shown one (Full record view) or, with the option `trackCurrent`, the most visible one / the clicked one.
   * @returns {Promise<void>}
   */
  async initialize({
    container,
    options = {},
    onSelectionChange,
    onEditRecord,
    onCollectionToggle,
    onCollectionAction,
    onSaveSelection,
    onDataRequest,
    onRecordContentRequest,
    onViewRecord,
    onDeleteRecord,
    onViewModeChange,
    onDataSourceAction,
    getListSort,
    onListSortChange,
    onOwnersToggle,
    onRecordActivate,
    recordTools,
    onCurrentRecordChange,
  }) {
    // set before attach: the simplified toolbar is built while rendering
    Object.assign(this, { getListSort, onListSortChange, onOwnersToggle });
    this.attach(container, normalizeOptions(options));
    Object.assign(this, {
      onSelectionChange,
      onEditRecord,
      onCollectionToggle,
      onCollectionAction,
      onSaveSelection,
      onDataRequest,
      onRecordContentRequest,
      onViewRecord,
      onDeleteRecord,
      onViewModeChange,
      onDataSourceAction,
      onRecordActivate,
      recordTools,
      onCurrentRecordChange,
    });
    this.currentIndex = 0;
    this.currentId = null;
    this.selected = new Set();
    this.collected = new Set();
    this.records = [];
    this.total = 0;
    this.filteredTotal = 0;
    this.offset = Math.max(0, Number(this.options.initialOffset) || 0);
    this.filter = "";
    this.showSelectionOnly = false;
    this.lastSelectedIndex = -1;
    this.container.classList.add("h-recordlist-host", "h-widget");
    this.container.style.setProperty(
      "--h-recordlist-font-size",
      `${this.options.fontSize}px`,
    );
    this.container.innerHTML = template;
    this.content = this.$('[data-role="content"]');
    this.topBar = this.$('[data-role="topbar"]');
    // the user scrolls or clicks: the list no longer keeps the record scrolled to in view (_keepScrollTarget)
    for (const type of ["wheel", "pointerdown", "keydown", "touchstart"]) {
      this.content?.addEventListener(type, () => { this._scrollTargetUntil = 0; }, { passive: true });
    }
    this._initializeControls();
    this._createObserver();
    this.state = "rendered";
  }

  /** Localize static labels and wire up toolbar/list interaction listeners. */
  _initializeControls() {
    this.$$("[data-label]").forEach((el) => {
      el.textContent = this._collectionLabel(el.dataset.label);
    });
    const search = this.$('[data-role="search"]');
    search.placeholder = $HR("Search");
    search.setAttribute("aria-label", $HR("Search"));
    search.title = $HR(this.options.searchAnyField ? "Search in all fields" : "Search in the title");
    this.$('[data-role="page-size-label"]').textContent = $HR("Show");
    this.$('[data-role="view-label"]').textContent = $HR("View");
    this.$$('[data-role="view-mode"] option').forEach((el) => {
      el.textContent = $HR(el.dataset.label);
    });
    this.pageSizeSelect = this.$('[data-role="page-size"]');
    this.viewModeSelect = this.$('[data-role="view-mode"]');
    this.pageSizeSelect.value = String(this.options.pageLength);
    this.viewModeSelect.value = this.options.viewMode;
    this._applyControlVisibility();
    this._createDataSourceActions();
    if (this.options.simplified === true) this._buildSimplifiedToolbar();
    else if (this.options.listTools === true) this._buildListTools();
    else if (typeof this.options.controls.sort === "boolean" || typeof this.options.controls.showOwner === "boolean") {
      this._buildSortOwners();
    }
    // the Sort and See/hide owners controls follow `controls.sort` / `controls.showOwner`
    this._applyControlVisibility();
    this._updateSelectionButton();
    let searchTimer;
    this.listen(search, "input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(
        () => {
          this.filter = search.value.trim();
          this.offset = 0;
          void this._requestPage();
        },
        Number(this.options.searchDelay) || 400,
      );
    });
    this.listen(this.pageSizeSelect, "change", () => {
      this.options.pageLength = Number(this.pageSizeSelect.value);
      this.offset = 0;
      void this._requestPage();
    });
    this.listen(this.viewModeSelect, "change", () => {
      const mode = this.viewModeSelect.value;
      if (mode === "datatable") {
        // The Table choice belongs to the DataTables engine. Keep the current
        // RecordList mode visible until DataApplication replaces this engine.
        this.viewModeSelect.value = this.options.viewMode;
        void this.onViewModeChange?.("datatable");
        return;
      }
      this.options.viewMode = normalizeViewMode(mode);
      this._render();
      void this.onViewModeChange?.(this.options.viewMode);
    });
    this.delegate(this.container, "click", "[data-page]", (event, target) => {
      event.preventDefault();
      const page = Number(target.dataset.page);
      if (Number.isInteger(page)) {
        this.offset = page * this.options.pageLength;
        void this._requestPage();
      }
    });
    this.delegate(
      this.container,
      "click",
      "[data-selection-action]",
      (event, target) => {
        event.preventDefault();
        this._closeDropdown(target);
        this._selectionAction(target.dataset.selectionAction);
      },
    );
    this.delegate(
      this.container,
      "click",
      "[data-collection-action-name]",
      (event, target) => {
        event.preventDefault();
        this._closeDropdown(target);
        void this._collectionAction(target.dataset.collectionActionName);
      },
    );
    // Save selection / collection as Query Source (selectionSaveEnabled, 2026-12-14)
    this.delegate(
      this.container,
      "click",
      "[data-save-selection]",
      (event, target) => {
        event.preventDefault();
        this._closeDropdown(target);
        const kind = target.dataset.saveSelection;
        const ids = [...(kind === "collection" ? this.collected : this.selected)];
        if (ids.length) Promise.resolve(this.onSaveSelection?.(kind, ids)).catch(() => {});
      },
    );
    this.delegate(
      this.content,
      "click",
      "[data-record-action]",
      (event, target) => {
        event.stopPropagation();
        this._recordAction(target);
      },
    );
    this.delegate(
      this.content,
      "change",
      ".h-recordlist-collection",
      (event, target) => this._collectionChanged(target),
    );
    this.delegate(
      this.content,
      "click",
      ".h-recordlist-item",
      (event, target) => this._recordClicked(event, target),
    );
    // Full record view: the previous / next record (buttons, arrow keys)
    this.delegate(this.content, "click", "[data-full-step]", (event, target) => {
      event.preventDefault();
      this.showRecordAt(this.currentIndex + Number(target.dataset.fullStep));
    });
    this.listen(this.content, "keydown", (event) => {
      if (this.options.viewMode !== "full" || event.target.closest?.("input,select,textarea")) return;
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      this.showRecordAt(this.currentIndex + step);
    });
    // double-click = the pen button, when editing is allowed
    this.delegate(
      this.content,
      "dblclick",
      ".h-recordlist-item",
      (event, target) => this._recordDoubleClicked(event, target),
    );
  }

  /** Close the `<details>` dropdown containing `target`, if any. */
  _closeDropdown(target) {
    target?.closest("details.h-dropdown")?.removeAttribute("open");
  }

  /** Build the workspace/save-filter/save-source toolbar buttons. */
  _createDataSourceActions() {
    const host = document.createElement("span");
    host.className = "h-recordlist-source-actions";
    const definitions = [
      ["workspace", "fa-regular fa-object-group", "Add to workspace"],
      ["save-filter", "fa-regular fa-floppy-disk", "Save as Filter"],
      ["save-source", "fa-solid fa-database", "Save as Source"],
    ];
    for (const [action, icon, title] of definitions) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "h-recordlist-source-action";
      button.dataset.sourceAction = action;
      button.title = $HR(title);
      button.setAttribute("aria-label", button.title);
      button.innerHTML = `<i class="${icon}" aria-hidden="true"></i>`;
      host.append(button);
    }
    host.hidden = this.options.sourceActionsEnabled !== true;
    this.sourceActionsHost = host;
    this._syncSourceSaveButtons();
    const selection = this.$('[data-control="selectionActions"]');
    selection?.after(host);
    this.listen(host, "click", (event) => {
      const button = event.target.closest("[data-source-action]");
      if (!button) return;
      Promise.resolve(this.onDataSourceAction?.(button.dataset.sourceAction))
        .catch(() => {});
    });
    this.sourceActions = host;
    this.workspaceButton = host.querySelector('[data-source-action="workspace"]');
  }

  /**
   * Show/hide the source-actions toolbar group and reflect workspace membership on its button.
   *
   * @param {{enabled?: boolean, inWorkspace?: boolean}} [options] Visibility and workspace-membership state.
   * @returns {Promise<void>}
   */
  async setDataSourceActions({ enabled = false, inWorkspace = false } = {}) {
    if (this.sourceActions) this.sourceActions.hidden = !enabled;
    this._syncBars();
    if (this.workspaceButton) {
      this.workspaceButton.classList.toggle("active", inWorkspace);
      const icon = this.workspaceButton.querySelector("i");
      icon?.classList.toggle("fa-regular", !inWorkspace);
      icon?.classList.toggle("fa-solid", inWorkspace);
      const title = $HR(inWorkspace ? "Remove from workspace" : "Add to workspace");
      this.workspaceButton.title = title;
      this.workspaceButton.setAttribute("aria-label", title);
    }
  }

  /**
   * Render a new page of data.
   *
   * @param {{querySource: object|null, records?: Array<object>, meta?: object, pagination?: object}} data Data to render.
   * @returns {Promise<void>}
   */
  async setData({ querySource, records = [], meta = {}, pagination = {} }) {
    this.querySource = querySource;
    this.records = records;
    this.meta = meta;
    this.offset = Number(pagination.offset) || 0;
    this.total = Number(pagination.total) || records.length;
    this.filteredTotal = this.total;
    // a new result: all its records are shown (2026-12-18)
    this.showSelectionOnly = false;
    // new data: the first record is the current one
    this.currentIndex = 0;
    this.currentId = null;
    this._render();
  }

  /**
   * Show or hide the loading indicator for an externally-triggered load
   * (e.g. the host applying a new DataSource), sharing the same indicator
   * `_requestPage()` toggles for its own internal page/filter requests.
   *
   * @param {boolean} loading Whether a load is in progress.
   * @returns {void}
   */
  setLoading(loading) {
    this._setLoading(Boolean(loading));
  }

  /** Increment/decrement the shared loading count and toggle the indicator at the 0<->1+ edge. */
  _setLoading(loading) {
    this._loadingCount = Math.max(0, (this._loadingCount || 0) + (loading ? 1 : -1));
    this.container.classList.toggle("h-recordlist-loading", this._loadingCount > 0);
  }

  /**
   * Request the first page again through `onDataRequest` (the source changed outside the widget).
   *
   * @returns {Promise<void>}
   */
  reload() {
    this.offset = 0;
    return this._requestPage();
  }

  /**
   * Request the shown page again (plan 42). Page, filter, selection, current record and scroll position stay; when the
   * page has no records any more, the last one is shown.
   *
   * @returns {Promise<void>}
   */
  async refresh() {
    const { scrollTop, scrollLeft } = this.content || {};
    const current = this.currentId;
    await this._requestPage();
    if (!this.records.length && this.offset > 0 && this.filteredTotal > 0) {
      this.offset = Math.floor((this.filteredTotal - 1) / this.options.pageLength) * this.options.pageLength;
      await this._requestPage();
      return;
    }
    this._restorePosition(current, scrollTop, scrollLeft);
  }

  /**
   * Show changed records of this page again (plan 42): only their items are drawn, nothing is moved.
   *
   * @param {Array<object>} records Records with their new values.
   * @returns {void}
   */
  updateRecords(records) {
    const fresh = new Map((records || []).map((record) => [recordId(record), record]));
    this.records = this.records.map((record) => fresh.get(recordId(record)) || record);
    if (this.options.viewMode === "full") {
      const current = this.currentId;
      const { scrollTop, scrollLeft } = this.content;
      this._render();
      this._restorePosition(current, scrollTop, scrollLeft);
      return;
    }
    this.$$(".h-recordlist-item").forEach((item) => {
      const record = fresh.get(Number(item.dataset.recordId));
      if (!record) return;
      this.observer?.unobserve(item);
      this.currentObserver?.unobserve(item);
      const next = this._renderRecord(record, Number(item.dataset.recordIndex));
      next.classList.toggle("h-recordlist-current", item.classList.contains("h-recordlist-current"));
      item.replaceWith(next);
      this.currentObserver?.observe(next);
    });
    this._applyCollection();
    this._applySelection();
  }

  /** @private The current record and the scroll position again, after the page was drawn again. */
  _restorePosition(current, scrollTop, scrollLeft) {
    if (this.options.viewMode === "full" && current != null) this.setCurrentRecord(current);
    if (!this.content) return;
    this.content.scrollTop = scrollTop || 0;
    this.content.scrollLeft = scrollLeft || 0;
  }

  /** Request the current offset/page-length/filter page of data and re-render, tolerating supersession/abort. */
  async _requestPage() {
    if (!this.onDataRequest) return;
    this._setLoading(true);
    try {
      const result = await this.onDataRequest({
        offset: this.offset,
        limit: this.options.pageLength,
        // the title (fast); `searchAnyField`: any field value (f, slow on large lists; review 2026-10-24)
        filter: this.filter ? { [this.options.searchAnyField ? "f" : "title"]: this.filter } : null,
      });
      this.records = result?.records || [];
      this.meta = result?.meta || this.meta;
      this.total = Number(result?.recordsTotal) || 0;
      this.filteredTotal = Number(result?.recordsFiltered) || 0;
      this._render();
    } catch (error) {
      if (
        error?.name !== "AbortError" &&
        error?.message !== "Superseded data request"
      ) {
        this.container.dispatchEvent(
          new CustomEvent("heurist-data-recordlist-error", {
            detail: { error },
          }),
        );
      }
    } finally {
      this._setLoading(false);
    }
  }

  /** Re-render the visible record list, pagination, counter, and selection classes. */
  _render() {
    if (!this.content) return;
    this.observer?.disconnect();
    this.currentObserver?.disconnect();
    this.fullTabs?.destroy();
    this.fullTabs = null;
    this.contentAbort?.abort();
    this.contentAbort = new AbortController();
    this.renderGeneration = (this.renderGeneration || 0) + 1;
    this.content.replaceChildren();
    this.content.dataset.viewMode = this.options.viewMode;
    // report-template cards (2026-12-03): the size from the template (row: width; card, extended: height), no record
    // info above the template (record type icon, owner)
    this.content.classList.toggle("h-recordlist-fit-template", this.options.fitTemplate === true);
    this.content.classList.toggle("h-recordlist-hide-info", this.options.hideRecordInfo === true);
    this._applyFitSize(this.fitSizes?.get(this._fitKey()));
    const visible = this.showSelectionOnly
      ? this.records.filter((record) => this.selected.has(recordId(record)))
      : this.records;
    if (!visible.length) {
      const message = document.createElement("div");
      message.className = "h-recordlist-message";
      message.textContent = $HR(
        this.options.emptyResultMessage || "No records",
      );
      this.content.append(message);
    } else if (this.options.viewMode === "full") {
      this._renderFull(visible);
    } else {
      visible.forEach((record, index) =>
        this.content.append(this._renderRecord(record, index)),
      );
      this._observeCurrent();
    }
    this._renderPagination();
    this._updateCounter();
    this._applyCollection();
    this._applySelection();
  }

  /** Build one record's list item, choosing markup by the active view mode (list/card/row/big). */
  _renderRecord(record, index) {
    const id = recordId(record);
    const item = document.createElement("article");
    item.className = `h-recordlist-item h-recordlist-${this.options.viewMode}`;
    item.dataset.recordId = String(id);
    item.dataset.recordIndex = String(index);
    item.tabIndex = 0;
    if (this.options.viewMode === "list") {
      item.innerHTML = this._tableHtml(record);
    } else if (
      this.options.viewMode === "card" ||
      this.options.viewMode === "row"
    ) {
      const templateName = this._templateForMode();
      if (templateName) {
        item.innerHTML = this._templateShellHtml(record);
        item._record = record;
        item.classList.add("h-recordlist-template-item");
        this.observer?.observe(item);
      } else {
        item.innerHTML =
          this.options.viewMode === "card"
            ? this._cardHtml(record)
            : this._rowHtml(record);
      }
    } else if ((this.options.viewMode === "big" || this.options.viewMode === "full") && this.onRecordContentRequest) {
      item.classList.add("h-recordlist-template-item");
      item.innerHTML = this._templateShellHtml(record);
      item._record = record;
      this.observer?.observe(item);
    } else {
      item.innerHTML = this._fallbackExtendedHtml(record);
    }
    this._placeRecordTools(item, record);
    return item;
  }

  /**
   * Full record view: the navigation (prev / "n of N" / next, or a tab per record with `fullNav: "tabs"`) and the
   * current record.
   *
   * @private
   * @param {Array<object>} visible Records shown.
   * @returns {void}
   */
  _renderFull(visible) {
    this.fullRecords = visible;
    this.currentIndex = Math.min(Math.max(0, this.currentIndex), visible.length - 1);
    const nav = document.createElement("div");
    nav.className = "h-recordlist-full-nav";
    if (this.options.fullNav === "tabs") {
      this.fullTabs = createTabSet({
        prefix: "h-site",
        scroll: true,
        onSelect: (index) => {
          if (!this._selectingTab) this.showRecordAt(index);
        },
      });
      for (const record of visible) {
        const panel = document.createElement("div");
        panel.hidden = true;
        this.fullTabs.add(String(record.rec_Title ?? `#${recordId(record)}`), panel);
      }
      nav.classList.add("is-tabs");
      nav.append(this.fullTabs.element);
    } else {
      const button = (step, icon, title) =>
        `<button type="button" class="h-btn h-btn-small" data-full-step="${step}" title="${escapeAttr($HR(title))}"` +
        ` aria-label="${escapeAttr($HR(title))}"><i class="fa-solid ${icon}" aria-hidden="true"></i></button>`;
      nav.innerHTML = `${button(-1, "fa-chevron-left", "Previous")}<span class="h-recordlist-full-status"></span>${button(1, "fa-chevron-right", "Next")}`;
    }
    this.fullBody = document.createElement("div");
    this.fullBody.className = "h-recordlist-full-body";
    this.fullBody.tabIndex = -1;
    this.content.append(nav, this.fullBody);
    this.fullNav = nav;
    this._showFullRecord();
  }

  /** @private The current record of the Full record view into its body; the navigation follows. */
  _showFullRecord() {
    const records = this.fullRecords || [];
    const record = records[this.currentIndex];
    if (!record || !this.fullBody) return;
    this.fullBody.replaceChildren(this._renderRecord(record, this.currentIndex));
    const status = this.fullNav?.querySelector(".h-recordlist-full-status");
    if (status) status.textContent = `${this.currentIndex + 1} ${$HR("of")} ${records.length}`;
    this.fullNav?.querySelectorAll("[data-full-step]").forEach((button) => {
      const step = Number(button.dataset.fullStep);
      button.disabled = this.currentIndex + step < 0 || this.currentIndex + step >= records.length;
    });
    if (this.fullTabs) {
      this._selectingTab = true;
      this.fullTabs.select(this.currentIndex);
      this._selectingTab = false;
    }
    this._applyCollection();
    this._applySelection();
    this._notifyCurrent(record, this.currentIndex);
  }

  /**
   * Show a record of the Full record view by its position (the navigation, the arrow keys, the host).
   *
   * @param {number} index Position in the shown records.
   * @returns {void}
   */
  showRecordAt(index) {
    const records = this.fullRecords || [];
    if (this.options.viewMode !== "full" || !records.length) return;
    const next = Math.min(Math.max(0, Number(index) || 0), records.length - 1);
    if (next === this.currentIndex && this.fullBody?.childElementCount) return;
    this.currentIndex = next;
    this._showFullRecord();
  }

  /**
   * Make a record the current one: shown (Full record view) or marked and scrolled into view (`trackCurrent`).
   *
   * @param {number} id Record id.
   * @param {{scroll?: boolean, instant?: boolean}} [options] `instant`: scroll in one jump, not smoothly (the records
   *        between are not passed, e.g. Go to of a story map, 2026-12-10).
   * @returns {void}
   */
  setCurrentRecord(id, { scroll = true, instant = false } = {}) {
    if (this.options.viewMode === "full") {
      const index = (this.fullRecords || []).findIndex((record) => recordId(record) === Number(id));
      if (index >= 0) this.showRecordAt(index);
      return;
    }
    const item = this.$(`.h-recordlist-item[data-record-id="${Number(id)}"]`);
    if (item) this._markCurrent(Number(item.dataset.recordIndex), { scroll, instant });
  }

  /** @returns {number|null} Id of the current record. */
  getCurrentRecord() {
    return this.currentId;
  }

  /**
   * `trackCurrent` (Extended, Row, Cards, List): the most visible record is the current one while the list scrolls.
   *
   * @private
   * @returns {void}
   */
  _observeCurrent() {
    if (this.options.trackCurrent !== true || typeof IntersectionObserver === "undefined") return;
    const ratios = new Map();
    let timer = null;
    this.currentObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        ratios.set(Number(entry.target.dataset.recordIndex), entry.isIntersecting ? entry.intersectionRatio : 0);
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (this._scrollLock && Date.now() < this._scrollLock) return;
        let best = -1;
        let ratio = 0;
        for (const [index, value] of ratios) {
          if (value > ratio + 0.01 || (value === ratio && index < best)) [best, ratio] = [index, value];
        }
        if (best >= 0 && ratio > 0) this._markCurrent(best);
      }, 150);
    }, { root: this.content, threshold: [0, 0.25, 0.5, 0.75, 1] });
    this.$$(".h-recordlist-item").forEach((item) => this.currentObserver.observe(item));
  }

  /** @private Mark the current record (class `h-recordlist-current`), scroll to it on request, tell the host. */
  _markCurrent(index, { scroll = false, instant = false } = {}) {
    // $$ gives a NodeList
    const items = [...this.$$(".h-recordlist-item")];
    const item = items.find((element) => Number(element.dataset.recordIndex) === index);
    if (!item) return;
    items.forEach((element) => element.classList.toggle("h-recordlist-current", element === item));
    this.currentIndex = index;
    if (scroll) {
      // the scroll does not choose another record meanwhile
      this._scrollLock = Date.now() + 800;
      item.scrollIntoView?.({ behavior: instant ? "auto" : "smooth", block: instant ? "start" : "nearest", inline: "nearest" });
      this._setScrollTarget(item);
    }
    this._notifyCurrent(this.records.find((record) => recordId(record) === Number(item.dataset.recordId)), index);
  }

  /** @private Tell the host about a new current record. */
  _notifyCurrent(record, index) {
    const id = recordId(record);
    if (!Number.isFinite(id) || id === this.currentId) return;
    this.currentId = id;
    this.onCurrentRecordChange?.(id, index);
  }

  /**
   * The owner's tools of a record (`recordTools`): first in a list item, after the admin
   * info of the card top in the Extended view, a row below the card top in card / row.
   */
  _placeRecordTools(item, record) {
    const tools = typeof this.recordTools === "function" ? this.recordTools(record) : null;
    if (!(tools instanceof Node)) return;
    tools.classList?.add("h-recordlist-record-tools");
    const top = [...item.children].find((child) => child.classList?.contains("h-recordlist-card-top"));
    if (this.options.viewMode === "list" || !top) item.prepend(tools);
    else if (this.options.viewMode === "big" || this.options.viewMode === "full") top.append(tools);
    else top.after(tools);
  }

  /** Build "list" view-mode markup: collection/type/admin markers, title, and row actions. */
  _tableHtml(record) {
    return (
      `${this._collectionHtml(record)}${this._typeIconHtml(record)}${this._adminHtml(record)}` +
      `<span class="h-recordlist-title">${sanitizeTextHtml(record.rec_Title)}</span>` +
      this._actionsHtml(record)
    );
  }

  /** Build "card" view-mode markup: thumbnail, title, and actions. */
  _cardHtml(record) {
    const ownThumbnail = String(record.rec_ThumbnailURL || "");
    const thumbnail =
      ownThumbnail ||
      record.rec_RecTypeIconURL ||
      this._recordTypeThumbnail(record);
    const fallbackClass = ownThumbnail
      ? ""
      : " h-recordlist-thumbnail-fallback";
    const content = `${thumbnail ? `<img class="h-recordlist-thumbnail${fallbackClass}" loading="lazy" src="${escapeAttr(thumbnail)}" alt="">` : "<div></div>"}<div class="h-recordlist-title">${sanitizeTextHtml(record.rec_Title)}</div>`;
    return `<div class="h-recordlist-card-top">${this._collectionHtml(record)}${this._typeIconHtml(record)}${this._adminHtml(record)}</div>${content}${this._actionsHtml(record)}`;
  }

  /** Build "row" view-mode markup: thumbnail, title, and actions in a horizontal layout. */
  _rowHtml(record) {
    const ownThumbnail = String(record.rec_ThumbnailURL || "");
    const thumbnail =
      ownThumbnail ||
      record.rec_RecTypeIconURL ||
      this._recordTypeThumbnail(record);
    const fallbackClass = ownThumbnail
      ? ""
      : " h-recordlist-thumbnail-fallback";
    const image = thumbnail
      ? `<img class="h-recordlist-thumbnail${fallbackClass}" loading="lazy" src="${escapeAttr(thumbnail)}" alt="">`
      : "";
    return (
      `<div class="h-recordlist-card-top">${this._collectionHtml(record)}${this._typeIconHtml(record)}${this._adminHtml(record)}</div>` +
      image +
      `<div class="h-recordlist-title">${sanitizeTextHtml(record.rec_Title)}</div>` +
      this._actionsHtml(record)
    );
  }

  /** Build placeholder markup shown while a record's template content loads lazily. */
  _templateShellHtml(record) {
    const loader =
      '<div class="h-recordlist-template-content h-recordlist-placeholder">' +
      '<span class="h-spinner" aria-hidden="true"></span></div>';
    // Suppress record info: only the collection checkbox stays (when there is one), the template takes the card
    const top = this.options.hideRecordInfo === true
      ? this._collectionHtml(record)
      : `${this._collectionHtml(record)}${this._typeIconHtml(record)}${this._adminHtml(record)}`;
    return `${top ? `<div class="h-recordlist-card-top">${top}</div>` : ""}${loader}${this._actionsHtml(record)}`;
  }

  /**
   * Template of the active view mode: a report-template name, or `null` for the
   * card/row built-in markup. The Extended view always has one: `'builtin'` (the
   * shared record renderer, also for an empty value), `'standard'` (the legacy
   * record view) or a report-template name.
   */
  _templateForMode() {
    if (this.options.viewMode === "card" || this.options.viewMode === "row") {
      return nullableTemplate(this.options.cardTemplate);
    }
    if (this.options.viewMode === "big" || this.options.viewMode === "full")
      return extendedViewTemplate(this.options.viewTemplate);
    return null;
  }
  /** Build the record-type icon URL used as a card/row thumbnail fallback. */
  _recordTypeThumbnail(record) {
    return recordTypeIconUrl(record, this.options);
  }
  /** Build fallback "big" view-mode markup used when no report template or content is available. */
  _fallbackExtendedHtml(record) {
    return (
      `<strong class="h-recordlist-title">${sanitizeTextHtml(record.rec_Title)}</strong>` +
      this._typeIconHtml(record) +
      this._adminHtml(record) +
      this._actionsHtml(record)
    );
  }
  /**
   * Build the persistent-collection checkbox markup, when that interaction is enabled
   * and `collectionMode` is "permanent" (with "mouseover" the +/- button in the row
   * actions adds and removes, see `_actionsHtml`).
   */
  _collectionHtml(record) {
    if (!this.options.interaction.persistentSelectionEnabled) return "";
    if (this.options.collectionMode !== "permanent") return "";
    return (
      `<input type="checkbox" class="h-checkbox h-recordlist-collection"` +
      ` data-record-id="${recordId(record)}" aria-label="${escapeAttr(this._collectionLabel("In collection"))}">`
    );
  }

  /** @returns {string} Localized label; a collection label as the host renamed it (`collectionLabels`). */
  _collectionLabel(text) {
    return $HR(this.options.collectionLabels?.[text] || text);
  }

  /** Build the record-type icon markup shown on each list item. */
  _typeIconHtml(record) {
    const typeIcon = recordTypeIconUrl(record, this.options);
    return typeIcon
      ? `<img class="h-recordlist-rectype-icon" src="${escapeAttr(typeIcon)}" width="18" height="18" alt="">`
      : '<span class="h-recordlist-rectype-icon"></span>';
  }

  /** Build the owner/visibility/bookmark admin-info markup (shared with the Table view), when enabled. */
  _adminHtml(record) {
    if (!this.options.interaction.adminInfoEnabled) return "";
    return adminInfoHtml(record, "h-recordlist");
  }

  /** Build the edit/delete/view row-action buttons markup, per enabled interactions. */
  _actionsHtml(record) {
    const id = recordId(record);
    const edit =
      this.options.interaction.editEnabled === false
        ? ""
        : `<button class="h-recordlist-icon-button" data-record-action="edit" data-record-id="${id}" title="${escapeAttr($HR("Edit"))}"><i class="fa-solid fa-pen"></i></button>`;
    // the trash beside the pen (a host that deletes, e.g. the List of the presentations)
    const remove =
      this.options.interaction.deleteEnabled === true
        ? `<button class="h-recordlist-icon-button" data-record-action="delete" data-record-id="${id}" title="${escapeAttr($HR("Delete"))}"><i class="fa-solid fa-trash-can"></i></button>`
        : "";
    // no "i" without popups: switched off, or Popup template "None"
    const view =
      this.options.interaction.popupEnabled === false || dataPopupMode(this.options.popupTemplate) === "none"
        ? ""
        : `<button class="h-recordlist-icon-button" data-record-action="view" data-record-id="${id}" title="${escapeAttr($HR("View"))}"><i class="fa-solid fa-circle-info"></i></button>`;
    // collectionMode "mouseover": +/- shown with the other actions, after View (_applyCollection sets it)
    const collect =
      this.options.interaction.persistentSelectionEnabled && this.options.collectionMode !== "permanent"
        ? `<button class="h-recordlist-icon-button h-recordlist-collect" data-record-action="collect" data-record-id="${id}"><i class="fa-solid fa-plus"></i></button>`
        : "";
    return `<span class="h-recordlist-actions">${edit}${remove}${view}${collect}</span>`;
  }

  /** Create the IntersectionObserver that lazily loads template content for scrolled-into-view items. */
  _createObserver() {
    if (typeof IntersectionObserver === "undefined") return;
    this.observer = new IntersectionObserver(
      (entries) => {
        const items = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target);
        items.forEach((item) => this.observer.unobserve(item));
        if (items.length) void this._loadVisibleContent(items);
      },
      { root: this.content, rootMargin: "300px 0px", threshold: 0 },
    );
  }

  /** Load and inject template presentation HTML for newly visible record items. */
  async _loadVisibleContent(items) {
    const records = items.map((item) => item._record).filter(Boolean);
    const generation = this.renderGeneration;
    const signal = this.contentAbort?.signal;
    try {
      const result = await this.onRecordContentRequest?.({
        records,
        viewMode: this.options.viewMode,
        template: this._templateForMode(),
        signal,
      });
      if (signal?.aborted || generation !== this.renderGeneration) return;
      const content =
        result instanceof Map ? result : new Map(Object.entries(result || {}));
      items.forEach((item) => {
        const id = recordId(item._record);
        const html = content.get(id) ?? content.get(String(id));
        const target = item.querySelector(".h-recordlist-template-content");
        const replacement =
          html == null
            ? this._fallbackExtendedHtml(item._record)
            : html;
        // a rendered element (Built-in Extended view) or server HTML
        const place = (element) => {
          if (replacement instanceof Node) element.replaceChildren(replacement);
          else element.innerHTML = String(replacement);
        };
        if (target) {
          target.classList.remove("h-recordlist-placeholder");
          place(target);
        } else {
          item.classList.remove("h-recordlist-placeholder");
          place(item);
        }
      });
      this._fitFirstItem(items[0]);
      this._applyCollection();
      this._applySelection();
      this._keepScrollTarget();
    } catch {
      if (signal?.aborted || generation !== this.renderGeneration) return;
      items.forEach((item) => {
        const target = item.querySelector(".h-recordlist-template-content");
        if (target) {
          target.classList.remove("h-recordlist-placeholder");
          target.innerHTML = this._fallbackExtendedHtml(item._record);
        } else {
          item.classList.remove("h-recordlist-placeholder");
          item.innerHTML = this._fallbackExtendedHtml(item._record);
        }
      });
    }
  }

  /** @private Key of the measured card size: the view mode and its template. */
  _fitKey() {
    return `${this.options.viewMode}|${this._templateForMode() ?? ""}`;
  }

  /**
   * @private Set (or clear) the card size variables on the content (Take card size from template).
   *
   * @param {{width?: number, height?: number}|undefined} size Measured size in px.
   * @returns {void}
   */
  _applyFitSize(size) {
    const style = this.content?.style;
    if (!style) return;
    const fit = this.options.fitTemplate === true;
    if (fit && size?.width) style.setProperty("--h-recordlist-fit-width", `${size.width}px`);
    else style.removeProperty("--h-recordlist-fit-width");
    if (fit && size?.height) style.setProperty("--h-recordlist-fit-height", `${size.height}px`);
    else style.removeProperty("--h-recordlist-fit-height");
  }

  /**
   * Take card size from template (2026-12-05): the first loaded template item gives the size of all cards — Cards
   * its width and height (minimum), Rows its width. Measured once per view mode and template.
   *
   * @private
   * @param {HTMLElement|undefined} item Item whose template content was just placed.
   * @returns {void}
   */
  _fitFirstItem(item) {
    const mode = this.options.viewMode;
    if (!item || this.options.fitTemplate !== true || (mode !== "card" && mode !== "row")) return;
    this.fitSizes ??= new Map();
    const key = this._fitKey();
    if (this.fitSizes.has(key)) return;
    const style = item.style;
    // the natural width of the template (at most the pane); a row is a flex item: its flex-basis wins over the width
    style.flex = "0 0 auto";
    style.width = "max-content";
    style.minHeight = "0";
    style.alignSelf = "start";
    const limit = this.content.clientWidth || Infinity;
    const width = Math.ceil(Math.min(item.getBoundingClientRect().width, limit));
    style.width = "";
    style.flex = "";
    const size = { width };
    if (mode === "card") {
      // the height at that width (the variable sets the column width)
      this._applyFitSize(size);
      size.height = Math.ceil(item.getBoundingClientRect().height);
    }
    style.minHeight = "";
    style.alignSelf = "";
    if (!(width > 0)) return;
    this.fitSizes.set(key, size);
    this._applyFitSize(size);
    // the cards have their final size: the record scrolled to stays in view
    this._keepScrollTarget();
  }

  /**
   * @private Scroll again to the record scrolled to last (current or selected record) while templates load and
   * change the size of the cards before it.
   *
   * @returns {void}
   */
  _keepScrollTarget() {
    const target = this._scrollTarget;
    if (!target?.isConnected || !(Date.now() < (this._scrollTargetUntil || 0))) return;
    target.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  /** @private Remember the record scrolled to, kept in view for a few seconds while templates load. */
  _setScrollTarget(item) {
    this._scrollTarget = item;
    this._scrollTargetUntil = Date.now() + 3000;
  }

  /** Apply click/ctrl-click/shift-click selection semantics to a clicked record item. */
  _recordClicked(event, item) {
    if (this.options.trackCurrent === true && this.options.viewMode !== "full" && !event.target.closest("button,input,a,select")) {
      this._markCurrent(Number(item.dataset.recordIndex), { scroll: true });
    }
    if (
      this.options.interaction.selectionEnabled === false ||
      event.target.closest("button,input,a,select")
    )
      return;
    const id = Number(item.dataset.recordId);
    const index = Number(item.dataset.recordIndex);
    if (this._isSingleSelection()) {
      this.selected = new Set([id]);
    } else if (event.shiftKey && this.lastSelectedIndex >= 0) {
      const [from, to] = [this.lastSelectedIndex, index].sort((a, b) => a - b);
      this.records
        .slice(from, to + 1)
        .forEach((record) => this.selected.add(recordId(record)));
    } else if (event.ctrlKey || event.metaKey) {
      this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
    } else {
      this.selected = new Set([id]);
    }
    this.lastSelectedIndex = index;
    this._applySelection();
    this.onSelectionChange?.([...this.selected]);
  }

  /** Dispatch a row-action button click (collect, edit, delete or view) for its record. */
  _recordAction(target) {
    const id = Number(target.dataset.recordId);
    const action = target.dataset.recordAction;
    if (action === "collect") this._collectToggled(id);
    else if (action === "edit") this._editRecord(id);
    else if (action === "delete") this.onDeleteRecord?.(id);
    else this.onViewRecord?.(id, target);
  }

  /** Edit a record; the editor steps through the records of the page. */
  _editRecord(id) {
    this.onEditRecord?.(id, { pageIds: this.records.map(recordId) });
  }

  /** The +/- button (collectionMode "mouseover"): add the record to the collection or remove it. */
  _collectToggled(id) {
    const collected = !this.collected.has(id);
    Promise.resolve(this.onCollectionToggle?.(id, collected)).catch(() => {});
  }

  /**
   * Double-click: the host's `onRecordActivate` when given (the record manager selects
   * with it), else edit the record as its pen button does (only when the pen is offered).
   */
  _recordDoubleClicked(event, item) {
    if (event.target.closest("button,input,a,select,textarea")) return;
    const id = Number(item.dataset.recordId);
    if (!(Number.isInteger(id) && id > 0)) return;
    if (typeof this.onRecordActivate === "function") {
      this.onRecordActivate(id);
      return;
    }
    if (this.options.interaction.editEnabled === false) return;
    this._editRecord(id);
  }

  /** Toggle persistent collection membership for the record whose checkbox changed. */
  _collectionChanged(target) {
    const id = Number(target.dataset.recordId);
    const checked = target.checked;
    Promise.resolve(this.onCollectionToggle?.(id, checked)).catch(() => {
      target.checked = !checked;
    });
  }

  /**
   * Apply a toolbar selection shortcut: 'page' selects the loaded page, 'none'
   * clears the selection (and "Show selected"), 'show' toggles showing only the
   * selected records - nothing to show without a selection.
   */
  _selectionAction(action) {
    if (action === "page") {
      if (this._isSingleSelection()) return;
      this.records.forEach((record) => this.selected.add(recordId(record)));
    } else if (action === "none") {
      this.selected.clear();
      this.showSelectionOnly = false;
    } else if (action === "show") {
      if (!this.showSelectionOnly && !this.selected.size) return;
      this.showSelectionOnly = !this.showSelectionOnly;
    }
    this._render();
    this.onSelectionChange?.([...this.selected]);
  }

  /** Dispatch a toolbar persistent-collection shortcut to the host-level collection action handler. */
  async _collectionAction(action) {
    const selected = [...this.selected];
    const page = this.records.map(recordId);
    if (action === "add-selected")
      await this.onCollectionAction?.("add", selected);
    else if (action === "add-page")
      await this.onCollectionAction?.("add", page);
    else if (action === "remove-selected")
      await this.onCollectionAction?.("remove", selected);
    else if (action === "clear") await this.onCollectionAction?.("clear", []);
    // nothing to show in an empty collection
    else if (action === "show" && (this.collected.size || this.collectionShown)) await this.onCollectionAction?.("show", []);
  }
  /**
   * Apply the current record selection to the rendered items and scroll the first into view.
   *
   * @param {Array<number>} ids Selected record IDs.
   * @returns {Promise<void>}
   */
  async setSelection(ids) {
    const list = (ids || []).map(Number);
    // single selection keeps the last id
    const before = this.selected;
    this.selected = new Set(this._isSingleSelection() ? list.slice(-1) : list);
    // "Show selected" follows a selection made outside the list; nothing selected: all records again (2026-12-18)
    const changed = before?.size !== this.selected.size || [...this.selected].some((id) => !before.has(id));
    if (this.showSelectionOnly && changed) {
      if (!this.selected.size) this.showSelectionOnly = false;
      this._render();
    } else this._applySelection();
    this._scrollSelectedIntoView();
  }

  /** Scroll the first selected record's item into view, if rendered. */
  _scrollSelectedIntoView() {
    const [firstId] = this.selected;
    if (firstId == null) return;
    const item = this.$(`.h-recordlist-item[data-record-id="${firstId}"]`);
    if (!item) return;
    item.scrollIntoView({ block: "nearest", inline: "nearest" });
    this._setScrollTarget(item);
  }

  /**
   * Check mark of "Show collection": the host shows the collection instead of its dataset.
   *
   * @param {boolean} shown Whether the collection is shown.
   * @returns {void}
   */
  setCollectionShown(shown) {
    this.collectionShown = shown === true;
    this._updateSelectionButton();
  }

  /**
   * Apply the current persistent-collection membership to the rendered items.
   *
   * @param {Array<number>} ids Collected record IDs.
   * @returns {Promise<void>}
   */
  async setCollection(ids) {
    this.collected = new Set((ids || []).map(Number));
    this._applyCollection();
    this._updateSelectionButton();
  }

  /** Sync the selection toolbar button and each rendered item's selected-item class. */
  _applySelection() {
    this.$$(".h-recordlist-item").forEach((item) => {
      item.classList.toggle(
        "h-recordlist-selected",
        this.selected.has(Number(item.dataset.recordId)),
      );
    });
    this._updateSelectionButton();
  }

  /**
   * Sync each rendered item with `this.collected`: its `h-recordlist-collected` class,
   * its checkbox (collectionMode "permanent") or its +/- button ("mouseover").
   */
  _applyCollection() {
    this.$$(".h-recordlist-item").forEach((item) => {
      item.classList.toggle("h-recordlist-collected", this.collected.has(Number(item.dataset.recordId)));
    });
    this.$$(".h-recordlist-collection").forEach((input) => {
      input.checked = this.collected.has(Number(input.dataset.recordId));
    });
    this.$$(".h-recordlist-collect").forEach((button) => {
      const collected = this.collected.has(Number(button.dataset.recordId));
      button.title = this._collectionLabel(collected ? "Remove from collection" : "Add to collection");
      button.setAttribute("aria-label", button.title);
      button.setAttribute("aria-pressed", String(collected));
      const icon = button.querySelector("i");
      if (icon) icon.className = `fa-solid ${collected ? "fa-minus" : "fa-plus"}`;
    });
  }

  /** Refresh the selection-count button's label, the "Show selected" check and the collection count. */
  _updateSelectionButton() {
    const button = this.$('[data-role="selection-button"]');
    if (button)
      button.textContent = `${$HR("Selected")}: ${this.selected?.size || 0}`;
    const show = this.$('[data-selection-action="show"]');
    if (show) {
      show.classList.toggle("is-checked", this.showSelectionOnly === true);
      show.setAttribute("aria-pressed", String(this.showSelectionOnly === true));
    }
    const collection = this.$('[data-collection-action-name="show"]');
    if (collection) {
      collection.classList.toggle("is-checked", this.collectionShown === true);
      collection.setAttribute("aria-pressed", String(this.collectionShown === true));
    }
    const count = this.$('[data-role="collection-count"]');
    if (count) count.textContent = `(${this.collected?.size || 0})`;
    // Save selection / collection as Query Source: nothing to save, nothing to click
    this.$$("[data-save-selection]").forEach((item) => {
      item.disabled = !(item.dataset.saveSelection === "collection" ? this.collected : this.selected)?.size;
    });
  }

  /** Rebuild the pagination control from the current offset, page length, and filtered total. */
  _renderPagination() {
    const host = this.$('[data-role="pagination"]');
    if (!host) return;
    host.replaceChildren();
    const pages = Math.max(
      1,
      Math.ceil(this.filteredTotal / this.options.pageLength),
    );
    const current = Math.min(
      pages - 1,
      Math.floor(this.offset / this.options.pageLength),
    );
    // one page: no pagination (2026-10-14)
    const nav = host.closest(".h-recordlist-pagination");
    if (nav) nav.hidden = pages <= 1;
    this._syncBars();
    const entries = pageEntries(current, pages);
    this._renderPageSelect(nav, entries, current);
    entries.forEach((page) => {
      const li = document.createElement("li");
      li.className = "h-page-item";
      const button = document.createElement("button");
      button.className = `h-page-button${page === current ? " is-active" : ""}`;
      button.disabled = page === null;
      button.textContent = page === null ? "…" : String(page + 1);
      if (page !== null) button.dataset.page = String(page);
      li.append(button);
      host.append(li);
    });
  }

  /**
   * The pagination as a select, shown instead of the page buttons in a narrow pane
   * (container query in HRecordList.css); the same entries, gaps as disabled "…".
   *
   * @private
   * @param {HTMLElement|null} nav The pagination element.
   * @param {Array<number|null>} entries Page indices, `null` for a gap.
   * @param {number} current Current page index.
   * @returns {void}
   */
  _renderPageSelect(nav, entries, current) {
    if (!nav) return;
    if (!this._pageSelect) {
      this._pageSelect = document.createElement("select");
      this._pageSelect.className = "h-select h-recordlist-page-select";
      this._pageSelect.setAttribute("aria-label", $HR("Page"));
      this.listen(this._pageSelect, "change", () => {
        const page = Number(this._pageSelect.value);
        if (!Number.isInteger(page)) return;
        this.offset = page * this.options.pageLength;
        void this._requestPage();
      });
    }
    if (this._pageSelect.parentElement !== nav) nav.append(this._pageSelect);
    this._pageSelect.replaceChildren(...entries.map((page) => {
      const option = document.createElement("option");
      option.value = page === null ? "" : String(page);
      option.textContent = page === null ? "…" : String(page + 1);
      option.disabled = page === null;
      return option;
    }));
    this._pageSelect.value = String(current);
  }

  /** Refresh the "start–end / total" record counter, including a filtered-count suffix when filtered. */
  _updateCounter() {
    const start = this.filteredTotal ? this.offset + 1 : 0;
    const end = Math.min(this.offset + this.records.length, this.filteredTotal);
    const suffix =
      this.filteredTotal !== this.total
        ? ` (${$HR("filtered from")} ${this.total})`
        : "";
    this.$('[data-role="counter"]').textContent =
      `${start}–${end} / ${this.filteredTotal}${suffix}`;
  }

  /**
   * Simplified interface (heurist-explorer "Interface for dummies"): one toolbar row
   * Counter, Pagination (moved from the footer, which is hidden), View, Selected,
   * Sort and See/hide owners.
   *
   * @private
   * @returns {void}
   */
  _buildSimplifiedToolbar() {
    const toolbar = this.$('[data-role="toolbar"]');
    this.$(".h-recordlist")?.classList.add("is-simplified");
    this._sortControl = createSortSelect({
      value: this.getListSort?.() ?? null,
      onChange: (value) => {
        this.onListSortChange?.(value);
        this.offset = 0;
        void this._requestPage();
      },
    });
    this._ownersToggle = createOwnersToggle({
      shown: this.options.interaction.adminInfoEnabled === true,
      onToggle: () => this.onOwnersToggle?.(),
    });
    this._sortControl.dataset.control = "sort";
    this._ownersToggle.dataset.control = "showOwner";
    toolbar.prepend(
      ...[
        this.$('[data-role="counter"]'),
        this.$(".h-recordlist-pagination"),
        this.$('[data-control="viewMode"]'),
        this.$('[data-control="selectionActions"]'),
        this._sortControl,
        this._ownersToggle,
      ].filter(Boolean),
    );
  }

  /**
   * Sort and See/hide owners in the normal toolbar, after the view mode (heurist-data
   * `nativeControls.sort` / `showOwner`, plan 29): made when the host gives either option,
   * shown by its value.
   *
   * @private
   * @returns {void}
   */
  _buildSortOwners() {
    this._sortControl = createSortSelect({
      value: this.getListSort?.() ?? null,
      onChange: (value) => {
        this.onListSortChange?.(value);
        this.offset = 0;
        void this._requestPage();
      },
    });
    this._ownersToggle = createOwnersToggle({
      shown: this.options.interaction.adminInfoEnabled === true,
      onToggle: () => this.onOwnersToggle?.(),
    });
    this._sortControl.dataset.control = "sort";
    this._ownersToggle.dataset.control = "showOwner";
    const viewMode = this.$('[data-control="viewMode"]');
    if (viewMode) viewMode.after(this._sortControl, this._ownersToggle);
    else this.$('[data-role="toolbar"]')?.append(this._sortControl, this._ownersToggle);
  }

  /**
   * Sort and "Show owners" after the search box (option `listTools`, the record manager,
   * plan 21): the sort through `getListSort` / `onListSortChange` (the host loads with it),
   * the owners checkbox switches the Admin info of this list.
   */
  _buildListTools() {
    this._sortControl = createSortSelect({
      value: this.getListSort?.() ?? null,
      exclude: this.options.sortExclude || [],
      onChange: (value) => {
        this.onListSortChange?.(value);
        this.offset = 0;
        void this._requestPage();
      },
    });
    this._ownersCheck = createOwnersCheckbox({
      checked: this.options.interaction.adminInfoEnabled === true,
      onChange: (checked) => {
        this.options.interaction.adminInfoEnabled = checked;
        this._render();
        this.onOwnersToggle?.(checked);
      },
    });
    // hidden by `controls.showOwner: false` (users and groups have no owners)
    this._ownersCheck.dataset.control = "showOwner";
    const search = this.$('[data-control="search"]');
    if (search) search.after(this._sortControl, this._ownersCheck);
    else this.$('[data-role="toolbar"]')?.prepend(this._sortControl, this._ownersCheck);
  }

  /** Show/hide toolbar controls per the configured `controls`/`interaction` options. */
  _applyControlVisibility() {
    const controls = this.options.controls;
    const datatableOption = this.viewModeSelect?.querySelector('option[value="datatable"]');
    if (datatableOption) datatableOption.hidden = this.options.engineSwitch !== true;
    this.$$("[data-control]").forEach((el) => {
      const name = el.dataset.control;
      el.classList.toggle(
        "h-recordlist-hidden",
        Boolean(name && controls[name] === false),
      );
    });
    this.$('[data-control="selectionActions"]')?.classList.toggle(
      "h-recordlist-hidden",
      this.options.interaction.selectionEnabled === false ||
        controls.selectionActions === false,
    );
    this.$$("[data-collection-action]").forEach((el) => {
      el.hidden = this.options.interaction.persistentSelectionEnabled !== true;
    });
    // Save selection / collection as Query Source: only with a host that offers it (not the record manager)
    this.$$("[data-selection-save]").forEach((el) => {
      el.hidden = this.options.selectionSaveEnabled !== true
        || (el.hasAttribute("data-collection-action") && this.options.interaction.persistentSelectionEnabled !== true);
    });
    const pageAction = this.$('[data-selection-action="page"]')?.closest("li");
    if (pageAction) pageAction.hidden = this._isSingleSelection();
    if (this.topBar) this.topBar.hidden = this.options.topBar !== true || !this.topBar.childElementCount;
    this._syncBars();
  }

  /**
   * Hide the toolbar (header) and the footer when none of their controls is shown
   * (2026-10-31); a control is hidden by its `hidden` attribute or `h-recordlist-hidden`.
   *
   * @private
   * @returns {void}
   */
  _syncBars() {
    const shown = (element) => !element.hidden && !element.classList.contains("h-recordlist-hidden");
    for (const bar of [this.$('[data-role="toolbar"]'), this.$(".h-recordlist-footer")]) {
      if (bar) bar.classList.toggle("is-empty", ![...bar.children].some(shown));
    }
  }

  /** @returns {boolean} Whether only one record can be selected (`selectionMode: 'single'`). */
  _isSingleSelection() {
    return this.options.selectionMode === "single";
  }

  /**
   * Put host content (the record manager's Add buttons, plan 21) into the row above
   * the toolbar; the row is shown with the `topBar` option and some content.
   *
   * @param {HTMLElement|null} element Content, or null to empty the row.
   * @returns {HTMLElement|null} The top bar row.
   */
  setTopBarContent(element) {
    if (!this.topBar) return null;
    this.topBar.replaceChildren(...(element ? [element] : []));
    this.topBar.hidden = this.options.topBar !== true || !element;
    return this.topBar;
  }

  /**
   * Apply updated engine options: merges into the current options, refreshes toolbar controls, and re-renders.
   *
   * @param {object} [options] Updated engine options, merged into `this.options`.
   * @returns {Promise<void>}
   */
  async applyConfiguration(options = {}) {
    this.options = normalizeOptions({
      ...this.options,
      ...options,
      controls: { ...this.options.controls, ...options.controls },
      interaction: { ...this.options.interaction, ...options.interaction },
    });
    this.container?.style.setProperty(
      "--h-recordlist-font-size",
      `${this.options.fontSize}px`,
    );
    if (this.pageSizeSelect) this.pageSizeSelect.value = String(this.options.pageLength);
    if (this.viewModeSelect) this.viewModeSelect.value = this.options.viewMode;
    this._applyControlVisibility();
    this._ownersToggle?.syncShown(this.options.interaction.adminInfoEnabled === true);
    if (this.sourceActions)
      this.sourceActions.hidden = this.options.sourceActionsEnabled !== true;
    this._syncSourceSaveButtons();
    this._render();
  }

  /** Save as Filter / Save as Source only when the host can save (`sourceSaveEnabled`). */
  _syncSourceSaveButtons() {
    const hidden = this.options.sourceSaveEnabled === false;
    for (const button of this.sourceActionsHost?.querySelectorAll?.("[data-source-action]") || []) {
      if (button.dataset.sourceAction !== "workspace") button.hidden = hidden;
    }
    this._syncBars();
  }

  /**
   * Return the current engine-neutral rendering state.
   *
   * @returns {{viewMode: string, pagination: {offset: number, limit: number}}} Current view mode and pagination.
   */
  getState() {
    return {
      viewMode: this.options.viewMode,
      pagination: { offset: this.offset, limit: this.options.pageLength },
    };
  }

  /**
   * No-op: HRecordList's layout reflows automatically with its container.
   *
   * @returns {Promise<void>}
   */
  async resize() {}

  /**
   * Disconnect the intersection observer, abort in-flight content loads, and tear down the widget.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    this.observer?.disconnect();
    this.currentObserver?.disconnect();
    this.currentObserver = null;
    this.fullTabs?.destroy();
    this.contentAbort?.abort();
    this.observer = null;
    this.contentAbort = null;
    this.container?.classList.remove("h-recordlist-host", "h-widget");
    await super.destroy();
  }
}

/** Normalize widget options, filling in page-size/font-size/view-mode/controls/interaction defaults. */
function normalizeOptions(options) {
  return {
    ...options,
    pageLength: PAGE_SIZES.includes(Number(options.pageLength))
      ? Number(options.pageLength)
      : 100,
    fontSize: Number(options.fontSize) || 14,
    viewMode: normalizeViewMode(options.viewMode),
    // plan 21: one selected record at a time (record manager, select mode)
    selectionMode: options.selectionMode === "single" ? "single" : "multi",
    topBar: options.topBar === true,
    // the search box: the title, or any field value (`f`)
    searchAnyField: options.searchAnyField === true,
    // how a record is added to / removed from the collection: "permanent" checkbox, or
    // "mouseover" +/- button with the row actions (internal, not in the settings; 2026-10-15)
    collectionMode: options.collectionMode === "permanent" ? "permanent" : "mouseover",
    controls: {
      pageSize: true,
      search: true,
      counter: true,
      pagination: true,
      viewMode: true,
      selectionActions: true,
      ...(options.controls || {}),
    },
    interaction: {
      editEnabled: true,
      deleteEnabled: false,
      selectionEnabled: true,
      persistentSelectionEnabled: false,
      popupEnabled: true,
      adminInfoEnabled: false,
      ...(options.interaction || {}),
    },
  };
}

/** Normalize a view mode to one of `VIEW_MODES`, defaulting to `'card'`. */
function normalizeViewMode(value) {
  return VIEW_MODES.includes(value) ? value : "card";
}

/** Normalize a template value, treating the legacy `'standard'` sentinel as unset. */
function nullableTemplate(value) {
  const text = String(value || "").trim();
  return text && text !== "standard" ? text : null;
}

/** Extract a record's numeric id. */
function recordId(record) {
  return Number(record?.rec_ID);
}

/** Strip HTML down to a small allowlist of inline formatting tags (`u`, `i`, `b`, `strong`, `em`). */
function sanitizeTextHtml(value) {
  const allowed = new Set(["u", "i", "b", "strong", "em"]);
  return String(value ?? "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (tag, name) => {
      const normalized = name.toLowerCase();
      if (!allowed.has(normalized)) return "";
      return tag.startsWith("</") ? `</${normalized}>` : `<${normalized}>`;
    });
}

/** Escape HTML-significant characters in a string via the DOM, for safe interpolation into markup. */
function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = String(value ?? "");
  return div.innerHTML;
}

/** Escape a value for safe interpolation into an HTML attribute delimited by backticks. */
function escapeAttr(value) {
  return escapeHtml(value).replaceAll("`", "&#96;");
}
