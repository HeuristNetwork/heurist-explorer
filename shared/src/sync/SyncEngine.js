/**
 * @file SyncEngine.js
 * @brief Synchronizes the active datasource, selection and map document between modules: inside Explorer, and
 *        between the modules of a website page (plan 27l, PageSync).
 *
 * A module is an EventTarget with `id`, `type` and the setters it supports (`setDataSource`, `setSelection`,
 * `setRules`, `setActiveMapDocument`, `setTimeRange`); it sends `selectionchange`, `datasourcechange`, `mapdocumentchange`,
 * `timerangechange` (the visible range of a timeline: the maps filter their features, plan 41 §4). Its
 * `syncMode` (plan 27l §2.4) says what it takes: `all` (default) results, selection and map document; `selection`
 * the selection only (it keeps its own records); `none` nothing, and its own events are not sent on.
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

import { normalizeIds, sameSelection } from './selection.js';
import { cloneDataSource, normalizeDataSource } from '../data/DataSource.js';

/** Values of the `syncMode` of a module. */
export const SYNC_MODES = Object.freeze(['all', 'selection', 'none']);

/**
 * @param {object} module A registered module.
 * @returns {'all'|'selection'|'none'} What it takes (`all` when not given).
 */
export function syncModeOf(module) {
  return SYNC_MODES.includes(module?.syncMode) ? module.syncMode : 'all';
}

/** Whether a module takes the results (DataSource, rules, map document). */
const takesResults = (module) => syncModeOf(module) === 'all';

/** Whether a module takes the selection. */
const takesSelection = (module) => syncModeOf(module) !== 'none';

/** Wait for all modules, then report the first failure: one module does not stop the others. */
async function settled(promises) {
  const results = await Promise.allSettled(promises);
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}

/** Synchronizes the active datasource, selection and map document between modules. */
export class SyncEngine {
  /**
   * @param {object} [options] Engine configuration.
   * @param {Function|null} [options.onDataSourceRequest] Intercepts datasource-change requests before they're applied; defaults to applying immediately.
   */
  constructor({ onDataSourceRequest = null } = {}) {
    this.modules = new Map();
    this.dataSource = null;
    this.selection = [];
    this.activeMapDocument = null;
    // visible range of a timeline {start, end} (ISO), the maps filter by it (plan 41 §4)
    this.timeRange = null;
    this._handlers = new Map();
    this.onDataSourceRequest = onDataSourceRequest;
  }

  /**
   * Register a module for synchronization, listening for its selection/datasource change events.
   *
   * @param {import('./ExplorerModule.js').ExplorerModule} module Module to register.
   * @returns {import('./ExplorerModule.js').ExplorerModule} The registered module.
   * @throws {Error} When `module` has no `id`.
   */
  register(module) {
    if (!module?.id) throw new Error('Explorer module requires an id');
    this.unregister(module.id);
    this.modules.set(module.id, module);

    const selectionHandler = (event) => {
      if (!takesSelection(module)) return;
      this.setSelection(event.detail?.selection || [], { origin: module.id });
    };
    const sourceHandler = (event) => {
      const dataSource = event.detail?.dataSource ?? event.detail;
      if (dataSource && takesResults(module)) {
        const options = {
          origin: module.id,
          preserveDataViews: module.type === 'data',
          dataModuleId: module.type === 'data' ? module.id : null
        };
        if (this.onDataSourceRequest) {
          void this.onDataSourceRequest(dataSource, options);
        } else {
          void this.setDataSource(dataSource, options);
        }
      }
    };
    module.addEventListener?.('selectionchange', selectionHandler);
    module.addEventListener?.('datasourcechange', sourceHandler);
    const documentHandler = (event) => {
      if (!takesResults(module)) return;
      void this.setActiveMapDocument(event.detail?.documentId, { origin: module.id })
        .catch((error) => module.dispatchEvent?.(new CustomEvent('error', { detail: { error } })));
    };
    module.addEventListener?.('mapdocumentchange', documentHandler);
    const rangeHandler = (event) => {
      if (!takesResults(module)) return;
      void this.setTimeRange(event.detail?.range ?? null, { origin: module.id });
    };
    module.addEventListener?.('timerangechange', rangeHandler);
    this._handlers.set(module.id, { selectionHandler, sourceHandler, documentHandler, rangeHandler });
    // a map registered later: the current range of the timeline
    if (this.timeRange && takesResults(module) && typeof module.setTimeRange === 'function') {
      void Promise.resolve(module.setTimeRange({ ...this.timeRange })).catch(() => {});
    }
    return module;
  }

  /**
   * Unregister a module and remove its event listeners.
   *
   * @param {string} id Module id.
   * @returns {void}
   */
  unregister(id) {
    const module = this.modules.get(id);
    const handlers = this._handlers.get(id);
    if (module && handlers) {
      module.removeEventListener?.('selectionchange', handlers.selectionHandler);
      module.removeEventListener?.('datasourcechange', handlers.sourceHandler);
      module.removeEventListener?.('mapdocumentchange', handlers.documentHandler);
      module.removeEventListener?.('timerangechange', handlers.rangeHandler);
    }
    this.modules.delete(id);
    this._handlers.delete(id);
  }

  /**
   * Set the active Explorer datasource.
   *
   * With preserveDataViews, only the selected data module plus all non-data
   * followers receive the source. Other data views retain their own sources.
   *
   * @param {object|null} source Datasource to activate, or `null` to clear it.
   * @param {object} [options] Synchronization options.
   * @param {string|null} [options.origin] Module id that triggered this change; excluded from the update.
   * @param {boolean} [options.preserveDataViews=false] Restrict data-module updates to `dataModuleId`.
   * @param {string|null} [options.dataModuleId] Data module id to update when `preserveDataViews` is set.
   * @returns {Promise<object|null>} Cloned, normalized active datasource.
   */
  async setDataSource(source, {
    origin = null,
    preserveDataViews = false,
    dataModuleId = null
  } = {}) {
    this.dataSource = source == null ? null : normalizeDataSource(source);
    const targets = [...this.modules.values()].filter((module) => {
      if (module.id === origin || !takesResults(module)) return false;
      if (!preserveDataViews) return true;
      if (module.type !== 'data') return true;
      return dataModuleId != null && module.id === dataModuleId;
    });
    await Promise.all(targets
      .filter((module) => typeof module.setDataSource === 'function')
      .map((module) => module.setDataSource(
      cloneDataSource(this.dataSource),
      { origin: 'sync' }
      )));
    return cloneDataSource(this.dataSource);
  }

  /**
   * Replace only the expansion rules of the active DataSource. Modules that use
   * rules (`setRules`) apply them without reloading; the others are not touched.
   *
   * @param {Array<object>} rules New expansion rules.
   * @returns {Promise<object|null>} Cloned active datasource, or `null` when there is none.
   */
  async setRules(rules) {
    if (!this.dataSource) return null;
    this.dataSource.request ||= {};
    this.dataSource.request.rules = structuredClone(Array.isArray(rules) ? rules : []);
    await Promise.all([...this.modules.values()]
      .filter((module) => takesResults(module) && typeof module.setRules === 'function')
      .map((module) => module.setRules(structuredClone(this.dataSource.request.rules))));
    return cloneDataSource(this.dataSource);
  }

  /**
   * The records of the active DataSource were changed, the DataSource is the same (plan 42): every module that takes the
   * results loads them again and keeps its page, view and selection. A module without `refreshResult` (the tools) gets
   * the DataSource again.
   *
   * @param {{meta?: object|null, dataModuleId?: string|null}} [options] `meta`: new metadata (the count);
   *        `dataModuleId`: the one data module that shows the active DataSource.
   * @returns {Promise<object|null>} Cloned active datasource, or `null` when there is none.
   */
  async refreshResult({ meta = null, dataModuleId = null } = {}) {
    if (!this.dataSource) return null;
    if (meta) this.dataSource.meta = { ...meta };
    await settled([...this.modules.values()]
      .filter((module) => takesResults(module) && (module.type !== 'data' || dataModuleId == null || module.id === dataModuleId))
      .map((module) => (typeof module.refreshResult === 'function'
        ? module.refreshResult(cloneDataSource(this.dataSource))
        : module.setDataSource?.(cloneDataSource(this.dataSource), { origin: 'sync' }))));
    return cloneDataSource(this.dataSource);
  }

  /**
   * Records were changed in an editor: the modules that show one of them load it again (plan 42). It is fresh data, not
   * a new result, so the `syncMode` does not matter.
   *
   * @param {Array<number>} ids Changed records.
   * @param {{result?: boolean}} [options] `result: false`: only what is not the current result (other layers and
   *        bands), the result itself is loaded apart.
   * @returns {Promise<void>}
   */
  async refreshRecords(ids, { result = true } = {}) {
    const records = normalizeIds(ids);
    if (!records.length) return;
    await settled([...this.modules.values()]
      .filter((module) => typeof module.refreshRecords === 'function')
      .map((module) => module.refreshRecords(records, { result })));
  }

  /**
   * Replace the Map, Timeline or Data settings of the active DataSource (geographic, time, column fields). Only the modules
   * that show them load again, and the Export tool gets them.
   *
   * @param {'map'|'timeline'|'data'} kind Presentation profile, and the type of the modules that get it.
   * @param {object} value New profile.
   * @param {{dataModuleId?: string|null}} [options] For `data`: the one data module that shows the active DataSource.
   * @returns {Promise<object|null>} Cloned active datasource, or `null` when there is none.
   */
  async setPresentation(kind, value, { dataModuleId = null } = {}) {
    if (!this.dataSource) return null;
    this.dataSource.presentation = { ...(this.dataSource.presentation || {}), [kind]: structuredClone(value ?? null) };
    await Promise.all([...this.modules.values()]
      .filter((module) => takesResults(module) && [kind, 'export'].includes(module.type)
        && (module.type !== 'data' || module.id === dataModuleId) && typeof module.setDataSource === 'function')
      .map((module) => module.setDataSource(cloneDataSource(this.dataSource), { origin: 'sync' })));
    return cloneDataSource(this.dataSource);
  }

  /** Synchronize document identity only; band visibility and viewport remain local. */
  async setActiveMapDocument(documentId, { origin = null } = {}) {
    if (documentId == null) return;
    const id = String(documentId);
    if (id === this.activeMapDocument) return;
    this.activeMapDocument = id;
    const results = await Promise.allSettled([...this.modules.values()]
      .filter((module) => module.id !== origin && takesResults(module) && ['map', 'timeline'].includes(module.type))
      .map((module) => module.setActiveMapDocument?.(id)));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
    return id;
  }

  /**
   * The visible range of a timeline (plan 41 §4): the other modules that take the results and have `setTimeRange`
   * (the maps) filter their features by it. Runtime only.
   *
   * @param {{start: string, end: string}|null} range ISO dates, null removes the filter.
   * @param {{origin?: string|null}} [options] `origin` excludes the triggering module.
   * @returns {Promise<void>}
   */
  async setTimeRange(range, { origin = null } = {}) {
    this.timeRange = range?.start && range?.end ? { start: range.start, end: range.end } : null;
    await Promise.allSettled([...this.modules.values()]
      .filter((module) => module.id !== origin && takesResults(module) && typeof module.setTimeRange === 'function')
      .map((module) => module.setTimeRange(this.timeRange ? { ...this.timeRange } : null)));
  }

  /**
   * Set the shared record selection and propagate it to every other registered module.
   *
   * @param {Array<number>} ids Selected record IDs.
   * @param {{origin?: string|null}} [options] `origin` excludes the triggering module from the update.
   * @returns {Promise<Array<number>>} The applied selection.
   */
  async setSelection(ids, { origin = null } = {}) {
    const nextSelection = normalizeIds(ids);

    // Selection is shared state, not a command. A module can legitimately
    // echo a programmatic setSelection() through its own public event API.
    // Do not start another synchronization pass when nothing changed.
    if (sameSelection(nextSelection, this.selection)) {
      return this.selection;
    }

    this.selection = nextSelection;
    await Promise.all([...this.modules.values()]
      .filter((module) => module.id !== origin && takesSelection(module) && typeof module.setSelection === 'function')
      .map((module) => module.setSelection(this.selection, { origin: 'sync' })));
    return this.selection;
  }

  /**
   * Unregister every module.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    [...this.modules.keys()].forEach((id) => this.unregister(id));
  }
}
