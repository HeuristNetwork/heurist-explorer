/**
 * @file VisTimelineEngine.js
 * @brief Wraps the vis-timeline library and maps the timeline API to the Heurist module lifecycle.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-timeline
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { Timeline } from "vis-timeline/standalone";
import { DataSet } from "vis-data";
import "vis-timeline/styles/vis-timeline-graph2d.min.css";
import { TIMELINE_ZOOM_UNITS } from "../../ui/config/timelineConfigurationDefaults.js";
import { isCentralDate } from "../../ui/timelineDates.js";
import { clusterDates, clusterItemIds, expandClusters } from "./mergedItems.js";

/** Locales of vis-timeline (and its moment.js) by the Heurist language code; others: English. */
const VIS_LOCALES = Object.freeze({
  eng: "en", fre: "fr", ger: "de", deu: "de", spa: "es", ita: "it", por: "pt", rus: "ru", ukr: "uk", pol: "pl",
  dut: "nl", nld: "nl", tur: "tr", jpn: "ja", swe: "sv", lit: "lt", nor: "nb"
});

/**
 * The vis-timeline locale of a Heurist language code.
 *
 * @param {string} [language] Three letter code ("fre").
 * @returns {string} Locale ("fr"), "en" when unknown.
 */
export function visLocale(language) {
  return VIS_LOCALES[String(language || "").toLowerCase().slice(0, 3)] || "en";
}

/**
 * Hosts the underlying vis-timeline instance and exposes the application-facing lifecycle methods.
 */
export class VisTimelineEngine {
  /**
   * Initializes the timeline canvas and event handlers.
   *
   * @param {object} options - Runtime settings and callback handlers.
   * @returns {Promise<void>}
   */
  async initialize({ container, settings = {}, onSelectionChange, onRangeChange, onRangeMove }) {
    this.container = container;
    this.settings = settings;
    this.onSelectionChange = onSelectionChange;
    this.onRangeChange = onRangeChange;
    this.onRangeMove = onRangeMove;
    this.groups = new DataSet();
    this.items = new DataSet();
    this.recordItemIds = new Map();
    // Hide band labels: the label column gets no width (style.css)
    container.classList.toggle("htl-hide-band-labels", settings.hideBandLabels === true);
    this._syncCenterLine();

    this.timeline = new Timeline(container, this.items, this.groups, {
      orientation: settings.orientation || "both",
      locale: visLocale(settings.language),
      // The item template returns an element (_itemElement): vis-timeline puts it
      // in as it is, so its js-xss filter (which would strip the class/style
      // attributes of the bars) stays on for the rest, and no console warning on
      // every timeline (27q3 review 6).
      // Pin range content to the bar's start so the overflowing marker+label
      // sizes .vis-item-content; vis then stacks the range by boxWidth + label
      // width and range labels stop colliding when zoomed in.
      align: "left",
      selectable: true,
      multiselect: true,
      verticalScroll: true,
      groupOrder: 'order',
      stack: settings.stack !== false,
      ...this._clusterOptions(),
      margin: 1,
      // scroll and zoom limits (2026-12-03); the start window = the years when given
      ...this._limitOptions(),
      ...this._yearWindow(),
      order: (a, b) => new Date(a.start) - new Date(b.start),
      template: (item) => this._itemElement(item),
    });

    this.timeline.on("select", (params) => this._onSelect(params.items || []));
    // zoomed, scrolled: other items are merged now
    this.timeline.on("changed", () => this._markMerged());
    this.timeline.on("rangechanged", (params) =>
      this.onRangeChange?.({
        start: params.start,
        end: params.end,
        byUser: params.byUser === true,
      }),
    );
    this.timeline.on("rangechange", (params) => this.onRangeMove?.({ start: params.start, end: params.end }));
    this._watchVisibility();
  }

  /**
   * The line in the centre of the timeline, for the central date beside the toolbar (no toolbar: no line). A line
   * of style.css and not a custom time of vis-timeline: that one can be dragged and has to follow every scroll.
   *
   * @private
   */
  _syncCenterLine() {
    this.container?.classList.toggle("htl-center-line", isCentralDate(this.settings));
  }

  /**
   * A timeline made or filled in a hidden pane (Explorer tab, collapsed panel) measures its labels and bands as 0:
   * shown later, the band does not grow and the labels lie over the axis (2026-12-07). When the container becomes
   * visible the items are measured again, and a fit asked for while hidden is done.
   *
   * @private
   */
  _watchVisibility() {
    this._shown = isShown(this.container);
    if (typeof ResizeObserver === "undefined") return;
    this._resizeObserver = new ResizeObserver(() => {
      const shown = isShown(this.container);
      if (shown && !this._shown) this.remeasure();
      this._shown = shown;
    });
    this._resizeObserver.observe(this.container);
  }

  /**
   * Measure every item again (the template runs again; vis keeps the measured widths on a bare redraw); the
   * selection stays. A fit asked for while hidden is done now.
   */
  remeasure() {
    if (!this.timeline) return;
    const selection = this.timeline.getSelection();
    this._fill(() => this.timeline.setItems(this.items));
    if (selection.length) this.timeline.setSelection(selection, { focus: false });
    this.timeline.redraw();
    if (this._fitWhenShown) {
      this._fitWhenShown = false;
      this._fit();
    }
  }

  /**
   * Gives vis-timeline new items. It draws and measures every item by itself as soon as it is added, each time with a
   * new layout of the page: 1000 items took 8 seconds, 5000 more than half a minute (2026-12-31). So it is hidden
   * while they are added, then all items are measured together.
   *
   * @private
   * @param {function(): void} change Adds the items.
   */
  _fill(change) {
    const root = this.timeline.dom?.root;
    const display = root?.style.display;
    if (root) root.style.display = "none";

    try {
      change();
    } finally {
      if (root) root.style.display = display;
      // remembered while hidden (width 0 = infinite): without a new zoom no item would be in the visible range
      if (this.timeline.range) this.timeline.range.millisecondsPerPixelCache = undefined;
      this.timeline.itemSet?.markDirty({ refreshItems: true, restackGroups: true });
      this.timeline.redraw();
    }
  }

  /**
   * Replaces the data sources used by the timeline.
   *
   * @param {{ groups?: Array<object>, items?: Array<object>, fit?: boolean, fitGroups?: Array<string>|null }} options -
   *        New groups and items; `fit`: zoom to the items, only to those of `fitGroups` when given and not empty.
   * @returns {Promise<void>}
   */
  async setData({ groups = [], items = [], fit = true, fitGroups = null }) {
    this.recordItemIds.clear();

    for (const item of items) {
      const id = Number(item.recID);
      if (!this.recordItemIds.has(id)) this.recordItemIds.set(id, []);
      this.recordItemIds.get(id).push(item.id);
    }

    this._fill(() => {
      this.groups.clear();
      this.items.clear();
      this.groups.add(groups);
      this.items.add(items);
      this.timeline.setGroups(this.groups);
      this.timeline.setItems(this.items);
      // the extent of the items changed: new scroll limits before the fit (the years widen to the items, 2026-12-07)
      this.timeline.setOptions({ ...this._limitOptions(), ...this._clusterOptions() });
    });
    if (fit) this._fitGroups = fitGroups;
    if (fit && items.length) this._fit();
    // hidden: no width to fit to, so again when shown
    this._fitWhenShown = fit && items.length > 0 && !isShown(this.container);
  }

  /**
   * Selects the supplied record IDs within the timeline.
   *
   * @param {Array<number>} recordIds - Record IDs to select.
   * @param {{ zoom?: boolean, scroll?: boolean }} [options={}] - Optional selection behavior: `zoom` fits the
   *        selection; `scroll` moves it to the centre and keeps the zoom, so its neighbours stay visible (story map,
   *        plan 27q4 §5.3).
   * @returns {Promise<void>}
   */
  async setSelection(recordIds, options = {}) {
    const itemIds = [
      ...new Set(
        (recordIds || []).flatMap((id) => this.recordItemIds.get(Number(id)) || []),
      ),
    ];

    this.timeline.setSelection(itemIds, { focus: false });
    this._markMerged();
    if (options.zoom && itemIds.length) this.zoomToSelection();
    else if (options.scroll && itemIds.length) this._scrollTo(itemIds);
  }

  /**
   * Moves items to the centre, the zoom stays. vis-timeline can not scroll to an item that is not drawn (outside the
   * visible years, or merged in compact mode): it has no height, the scroll position became invalid and all bands
   * stayed empty (2026-12-31). So first to its date, then to its row once it is drawn.
   *
   * @private
   * @param {Array<string>} itemIds
   */
  _scrollTo(itemIds) {
    const drawn = () => {
      const item = this.timeline?.itemSet?.items?.[itemIds[0]];
      return item?.displayed === true && Number.isFinite(item.top) && Number.isFinite(item.height);
    };
    const animation = { duration: 500 };

    if (drawn()) {
      this.timeline.focus(itemIds, { zoom: false, animation });
      return;
    }
    const ids = new Set(itemIds);
    const { first, last } = this._itemDates((item) => ids.has(item.id));
    if (!Number.isFinite(first) || !Number.isFinite(last)) return;
    this.timeline.moveTo(new Date((first + last) / 2), { animation }, () => {
      const selected = this.timeline?.getSelection().includes(itemIds[0]);
      if (selected && drawn()) this.timeline.focus(itemIds, { zoom: false, animation: false });
    });
  }

  getRange() {
    const range = this.timeline.getWindow();
    return { start: range.start.toISOString(), end: range.end.toISOString() };
  }
  setRange({ start, end }) { this.timeline.setWindow(start, end, { animation: false }); }

  /** Scroll the band label without changing the time window. */
  scrollToBand(id) {
    const label = [...this.container.querySelectorAll('.vis-label [data-timeline-band]')]
      .find((element) => element.getAttribute('data-timeline-band') === String(id));
    label?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  /**
   * Zooms in by a moderate step.
   */
  zoomIn() {
    this.timeline.zoomIn(0.25);
  }

  /**
   * Zooms out by a moderate step.
   */
  zoomOut() {
    this.timeline.zoomOut(0.5);
  }

  /**
   * The fit asked for by setData: to the items of some groups (the story of a story map), else to all.
   *
   * @private
   */
  _fit() {
    const groups = new Set((this._fitGroups || []).map(String));
    const extent = groups.size ? this._itemExtent((item) => groups.has(String(item.group))) : null;
    if (extent) this.timeline.setWindow(extent.min, extent.max, { animation: false });
    else this.zoomToAll();
  }

  /**
   * Fits the entire dataset into the current viewport.
   */
  zoomToAll() {
    if (this.items.length) this.timeline.fit({ animation: false });
  }

  /**
   * Focuses the current selection in the timeline viewport.
   */
  zoomToSelection() {
    const ids = this.timeline.getSelection();
    if (ids.length) this.timeline.focus(ids, { animation: false, zoom: true });
  }

  /**
   * Moves the viewport to the earliest item.
   */
  moveToStart() {
    const range = this.timeline.getItemRange();
    if (range?.min) this.timeline.moveTo(range.min, { animation: false });
  }

  /**
   * Moves the viewport to the latest item.
   */
  moveToEnd() {
    const range = this.timeline.getItemRange();
    if (range?.max) this.timeline.moveTo(range.max, { animation: false });
  }

  /**
   * Updates timeline display options in place.
   *
   * @param {object} [options={}] - Partial timeline options.
   */
  setOptions(options = {}) {
    this.settings = { ...this.settings, ...options };
    this.container?.classList.toggle("htl-hide-band-labels", this.settings.hideBandLabels === true);
    this._syncCenterLine();
    this.timeline.setOptions({
      stack: this.settings.stack !== false,
      orientation: this.settings.orientation || "both",
      template: (item) => this._itemElement(item),
      ...this._limitOptions(),
      ...this._clusterOptions(),
    });
    // Re-bind the items so vis-timeline re-runs the template and re-measures
    // every item width for stacking. A bare redraw() keeps the cached widths,
    // so switching e.g. hidden -> full leaves the items jammed together.
    this._fill(() => this.timeline.setItems(this.items));
  }

  /**
   * Compact mode (plan 44 D): vis-timeline merges the items of a band that are close at the current zoom. The option
   * goes with every setOptions call, without it vis-timeline switches the merging off.
   *
   * @private
   * @returns {{cluster?: object}}
   */
  _clusterOptions() {
    return this.settings?.compact === true ? { cluster: { maxItems: 1, showStipes: false, fitOnDoubleClick: true } } : {};
  }

  /**
   * The merged items shown now (vis-timeline has no public method for them).
   *
   * @private
   * @returns {Array<object>}
   */
  _clusters() {
    return this.settings?.compact === true ? this.timeline?.itemSet?.clusters || [] : [];
  }

  /**
   * A click: a merged item stands for all its records. Its items are selected instead of itself, so the selection
   * stays when they are split by a zoom.
   *
   * @private
   * @param {Array<string>} ids Ids of items and merged items.
   */
  _onSelect(ids) {
    const items = expandClusters(ids, this._clusters());

    if (this.settings?.compact === true) {
      this.timeline.setSelection(items, { focus: false });
      this._markMerged();
    }
    this.onSelectionChange?.(this._recordsForItems(items));
  }

  /**
   * Draws the merged items that contain a selected record as selected.
   *
   * @private
   */
  _markMerged() {
    const clusters = this._clusters();
    if (!clusters.length) return;
    const selection = new Set(this.timeline.getSelection());

    for (const cluster of clusters) {
      const selected = clusterItemIds(cluster).some((id) => selection.has(id));
      if (selected && !cluster.selected) cluster.select();
      else if (!selected && cluster.selected) cluster.unselect();
    }
  }

  /**
   * The scroll and zoom limits of the settings (vis-timeline options min, max, zoomMin, zoomMax).
   * Earliest/latest year win over the extent of the items (limitToExtent); a zoom out limit is ten units. Records
   * outside the years widen them (2026-12-07): e.g. years 1200-2050 and records of 850-955 — the records could not be
   * reached, the band stayed empty at 1200 and did not move.
   *
   * @returns {{min: Date|null, max: Date|null, zoomMin: number, zoomMax: number}}
   */
  _limitOptions() {
    const settings = this.settings || {};
    let min = settings.minYear != null ? yearStart(settings.minYear) : null;
    let max = settings.maxYear != null ? yearStart(settings.maxYear + 1) : null;
    const extent = (settings.limitToExtent || min || max) && this.items?.length ? this._itemExtent() : null;
    if (extent) {
      min = settings.limitToExtent && !min ? extent.min : (min && extent.min < min ? extent.min : min);
      max = settings.limitToExtent && !max ? extent.max : (max && extent.max > max ? extent.max : max);
    }
    if (min && max && min >= max) max = null;

    const zoomMin = TIMELINE_ZOOM_UNITS[settings.zoomInLimit] || 10;
    let zoomMax = TIMELINE_ZOOM_UNITS[settings.zoomOutLimit] ? TIMELINE_ZOOM_UNITS[settings.zoomOutLimit] * 10 : settings.zoomMax;
    if (!(zoomMax > zoomMin)) zoomMax = settings.zoomMax;

    // vis-timeline rejects null for min, max and zoomMax (console warning on every setOptions, 2026-12-13):
    // only set limits are passed, a limit no longer set is cleared in the range options directly
    const limits = { min, max, zoomMin, zoomMax: zoomMax ?? null };
    const options = {};
    for (const [key, value] of Object.entries(limits)) {
      if (value != null) options[key] = value;
      else if (this.timeline?.range?.options && this.timeline.range.options[key] != null) {
        this.timeline.range.options[key] = null;
      }
    }
    return options;
  }

  /**
   * The first and last date of the items with a margin of 5% (labels at the edges stay visible).
   *
   * @param {function(object): boolean} [taken] Which items, default all.
   * @returns {{min: Date, max: Date}|null}
   */
  _itemExtent(taken = () => true) {
    const { first, last } = this._itemDates(taken);
    if (!Number.isFinite(first) || !Number.isFinite(last)) return null;
    // a single date: one year around it
    const margin = Math.max((last - first) * 0.05, TIMELINE_ZOOM_UNITS.years / 2);
    return { min: new Date(first - margin), max: new Date(last + margin) };
  }

  /**
   * The first and last date of items, infinite when they have none.
   *
   * @private
   * @param {function(object): boolean} taken Which items.
   * @returns {{first: number, last: number}} Milliseconds.
   */
  _itemDates(taken) {
    let first = Infinity;
    let last = -Infinity;

    this.items.forEach((item) => {
      if (!taken(item)) return;
      const start = new Date(item.start).valueOf();
      const end = item.end != null ? new Date(item.end).valueOf() : start;
      if (Number.isFinite(start)) first = Math.min(first, start);
      if (Number.isFinite(end)) last = Math.max(last, end);
    });

    return { first, last };
  }

  /**
   * The start window from the earliest and latest years, when both are given.
   *
   * @returns {{start?: Date, end?: Date}}
   */
  _yearWindow() {
    const { minYear, maxYear } = this.settings || {};
    return minYear != null && maxYear != null && minYear <= maxYear
      ? { start: yearStart(minYear), end: yearStart(maxYear + 1) } : {};
  }

  /**
   * Shows the years of the settings (the start when the timeline does not zoom to its extent).
   */
  showYearWindow() {
    const window = this._yearWindow();
    if (window.start) this.timeline.setWindow(window.start, window.end, { animation: false });
  }

  /**
   * Redraws the timeline.
   */
  resize() {
    this.timeline?.redraw();
  }

  /**
   * Destroys the timeline instance.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this.timeline?.destroy();
    this.timeline = null;
  }

  /**
   * Maps item IDs back to their underlying record IDs.
   *
   * @param {Array<string>} itemIds - Timeline item identifiers.
   * @returns {Array<number>} Record IDs represented by the selected items.
   */
  _recordsForItems(itemIds) {
    return [
      ...new Set(
        itemIds
          .map((id) => Number(this.items.get(id)?.recID))
          .filter((id) => id > 0),
      ),
    ];
  }

  /**
   * Renders the custom timeline item: a record-type marker plus a label that
   * overflows to the right, layered over an uncertainty bar. Point kinds keep
   * the marker+label in flow so vis-timeline stacks items by label width;
   * range kinds size the bar to the time span and layer gradient caps behind
   * a label that also drives the stacking width.
   *
   * @param {object} item - vis-timeline item object.
   * @returns {Element} The content of the item.
   */
  _itemElement(item) {
    const box = (this.container?.ownerDocument || document).createElement("template");
    box.innerHTML = this._template(item);
    return box.content.firstElementChild;
  }

  /**
   * HTML of an item (every value escaped here).
   *
   * @param {object} item - vis-timeline item object.
   * @returns {string} HTML string for the item content.
   */
  _template(item) {
    if (item.isCluster) {
      return `<span class="htl-item htl-merged" title="${escapeHtml(clusterDates(item, this.settings.language))}">` +
               `${(item.uiItems || []).length}</span>`;
    }

    const kind = item.temporalKind || "exact";
    const scaled = kind === "range" || kind === "fuzzy-range";
    const labelMode = this.settings.labelMode || "full";
    const labelPos = this.settings.labelPosition || "bar";
    const labelText = escapeHtml(labelMode === "hidden" ? "" : item.content || "");
    const tooltip = escapeHtml(item.temporal?.label || item.title || item.content || "");

    // no icon at all (Show record type icon off)
    const iconUrl = this.settings.showRectypeIcon === false ? null : this._iconUrl(item.rectypeId);
    const marker = iconUrl === null ? "" : iconUrl
      ? `<img class="htl-marker" width="16" height="16" alt="" src="${escapeHtml(iconUrl)}" title="${tooltip}">`
      : `<span class="htl-marker htl-marker-blank"></span>`;
    const lead = `<span class="htl-lead">${marker}<span class="htl-label">${labelText}</span></span>`;
    const common = `htl-kind-${kind} heurist-label-${labelMode} heurist-label-pos-${labelPos}`;

    if (!scaled) {
      return `<span class="htl-item htl-point ${common}">` +
               `<span class="htl-fuzzy"></span>${lead}` +
             `</span>`;
    }

    const fuzzy = item.fuzzy || { headPct: 0, tailPct: 0 };
    const profileStart = Number(item.temporal?.profileStart) || 0;
    const profileEnd = Number(item.temporal?.profileEnd) || 0;
    const hasCaps = fuzzy.headPct > 0 || fuzzy.tailPct > 0;
    // No caps but a profile -> gradient the whole bar; caps -> solid middle.
    const bodyGrad = hasCaps ? 0 : profileStart || profileEnd;
    const head = fuzzy.headPct > 0
      ? `<span class="htl-cap htl-cap-start htl-grad-${profileStart}" style="width:${fuzzy.headPct}%"></span>`
      : "";
    const tail = fuzzy.tailPct > 0
      ? `<span class="htl-cap htl-cap-end htl-grad-${profileEnd}" style="width:${fuzzy.tailPct}%"></span>`
      : "";

    return `<span class="htl-item htl-range ${common}">` +
             `<span class="htl-bar htl-grad-${bodyGrad}"></span>${head}${tail}${lead}` +
           `</span>`;
  }

  /**
   * Builds the Heurist record-type icon URL, or an empty string when the icon
   * cannot be resolved (missing base URL, database, or record-type id).
   *
   * @param {number|string|null|undefined} rectypeId - Record type identifier.
   * @returns {string} Icon URL or an empty string.
   */
  _iconUrl(rectypeId) {
    const base = this.settings.iconBaseUrl;
    const db = this.settings.database;
    if (!base || !db || rectypeId == null || rectypeId === "") return "";
    return `${base}?db=${encodeURIComponent(db)}&icon=${encodeURIComponent(rectypeId)}`;
  }
}

/**
 * The first moment of a year (negative = BCE; years 0-99 are not taken as 1900-1999).
 *
 * @param {number} year Year.
 * @returns {Date}
 */
function yearStart(year) {
  const date = new Date(Date.UTC(2000, 0, 1));
  date.setUTCFullYear(year);
  return date;
}

/**
 * Whether an element is shown (has a size; a hidden pane or `display: none` has none).
 *
 * @param {Element|null} element
 * @returns {boolean}
 */
function isShown(element) {
  return Boolean(element && element.offsetWidth > 0 && element.offsetHeight > 0);
}

/**
 * Escapes HTML so content inserted in timeline labels stays safe.
 *
 * @param {string|number|undefined|null} value - Raw text.
 * @returns {string} Safe HTML string.
 */
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[character]));
}
