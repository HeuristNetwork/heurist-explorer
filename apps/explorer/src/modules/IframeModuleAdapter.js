/**
 * @file IframeModuleAdapter.js
 * @brief Same-origin child-module adapter used by Explorer.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { ExplorerModule, clone } from '../core/ExplorerModule.js';
import { watchSlot } from '../core/slotVisibility.js';
import { dataSourcePresentation, dataSourceRequest, isSameRun } from '#shared/data/DataSource.js';
import { withoutRuntimeDefaults } from '../core/sourceDefaults.js';
import { ModuleHandle } from '#shared/sync/ModuleHandle.js';

const TYPE_META = {
  data: { bridge: 'heuristDataHost', api: 'heuristData' },
  map: { bridge: 'heuristMapHost', api: 'heuristMap' },
  timeline: { bridge: 'heuristTimelineHost', api: 'heuristTimeline' },
  graph: { bridge: 'heuristGraphHost', api: 'heuristGraph' },
  recordview: { bridge: 'heuristRecordviewHost', api: 'heuristRecordview' }
};

/** Same-origin child-module adapter used by Explorer. */
export class IframeModuleAdapter extends ExplorerModule {
  /**
   * @param {object} options Adapter configuration.
   * @param {string} options.id Unique module instance id.
   * @param {'data'|'map'|'timeline'|'graph'|'recordview'} options.type Module type.
   * @param {HTMLElement} options.container Element the module's iframe will mount into.
   * @param {string} options.url Module document URL to load in the iframe.
   * @param {object} [options.runtime] Runtime bootstrap fields forwarded to the child module.
   * @param {object} [options.settings] Persisted settings forwarded to the child module.
   * @param {*} [options.state] Persisted state forwarded to the child module.
   * @param {object|null} [options.context] Module-specific context.
   * @param {object} [options.hostActions] Host action callbacks exposed to the child module.
   * @param {Function|null} [options.onSettingsChange] Called with the child module's updated settings.
   * @param {Function|null} [options.withDefaults] Map, Timeline: `async (source) => source` with the default
   *        geographic and time fields (plan 43). They go to the module only, not into `dataSource`.
   */
  constructor({ id, type, container, url, runtime, settings = {}, state = null, context = null, hostActions = {}, onSettingsChange = null,
    withDefaults = null }) {
    super({ id, type, container, context });
    this.url = url;
    this.runtime = runtime || {};
    this.settings = settings || {};
    this.state = state;
    this.hostActions = hostActions;
    this.onSettingsChange = typeof onSettingsChange === 'function' ? onSettingsChange : null;
    this.withDefaults = ['map', 'timeline'].includes(type) && typeof withDefaults === 'function' ? withDefaults : null;
    this.frame = null;
    // the per-type part (DataSource, selection, map documents, events) is shared with the website page (plan 27l)
    this.handle = new ModuleHandle({ type });
    this.readyPromise = null;
    this._slot = null;
    /** Refreshes not done while the module was hidden: the result, changed records, those of other layers only. */
    this._waiting = { result: false, ids: new Set(), others: new Set() };
  }

  /** @returns {object|null} The public API of the child module. */
  get api() {
    return this.handle.api;
  }

  /** @param {object|null} api The public API of the child module. */
  set api(api) {
    this.handle.api = api;
  }

  /**
   * Create the iframe, install the host bridge, load the module, and wait for its public API.
   *
   * @returns {Promise<IframeModuleAdapter>} This adapter, once the module is ready.
   * @throws {Error} When the module type is unsupported, no URL is configured, or loading times out.
   */
  async mount() {
    if (!TYPE_META[this.type]) throw new Error(`Unsupported Explorer module type: ${this.type}`);
    if (!this.url) throw new Error(`No URL configured for ${this.type}`);
    this.frame = document.createElement('iframe');
    this.frame.className = 'h-explorer-module-frame';
    this.frame.title = `Heurist ${this.type}`;
    this.frame.setAttribute('frameborder', '0');
    this.container.replaceChildren(this.frame);
    this._installBridge();
    this.readyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out loading ${this.type}`)), 20000);
      this.frame.addEventListener('load', () => {
        this._installBridge();
        this._waitForApi().then((api) => { clearTimeout(timer); resolve(api); }, reject);
      }, { once: true });
    });
    this.frame.src = this.url;
    await this.readyPromise;
    this._bindChildEvents();
    return this;
  }

  /**
   * Install (or reinstall) the same-origin host bridge on the iframe element.
   *
   * @private
   * @returns {void}
   */
  _installBridge() {
    if (!this.frame) return;
    const meta = TYPE_META[this.type];
    this.frame[meta.bridge] = this._createChildHostBridge();
  }

  /**
   * Build the host bridge object exposed to the child module via `window.frameElement`.
   *
   * @private
   * @returns {object} Host bridge with configuration, settings/state, and delegated host actions.
   */
  _createChildHostBridge() {
    const outer = this.hostActions;
    return {
      getConfiguration: () => this._bootstrap(),
      updateSettings: (settings) => {
        this.settings = clone(settings || {});
        this.onSettingsChange?.(clone(this.settings));
        return clone(this.settings);
      },
      updateState: (state) => { this.state = clone(state); },
      getHostContext: () => outer.getHostContext?.() || { name: 'heurist-explorer', runtimeMode: 'main' },
      editRecord: (id, options) => outer.editRecord?.(id, options),
      // editRecord above always exists; this says whether the outer host can really edit
      canEditRecords: () => outer.canEditRecords?.() === true,
      // system record types (query sources, map documents/layers...) open in Explorer's record editor (plan 14)
      canEditRecordType: (recordType) => outer.canEditRecordType?.(recordType) === true,
      viewRecord: (id) => outer.viewRecord?.(id),
      addRecord: (recordTypeId) => outer.addRecord?.(recordTypeId),
      browseRecords: (options) => outer.browseRecords?.(options),
      // Data module: Save selection / collection as Query Source (Explorer's Quick editor, 2026-12-14)
      ...(outer.saveSelectionAsSource
        ? { saveSelectionAsSource: (ids, options) => outer.saveSelectionAsSource(ids, options) } : {}),
      editExtent: (value, options) => outer.editExtent?.(value, options),
      editRules: (value, options) => outer.editRules?.(value, options),
      updateRules: (rules) => outer.updateRules?.(rules),
      canEditRules: () => outer.canEditRules?.() === true,
      // column fields (data), geographic fields (map) or time fields (timeline) of the active DataSource, in Explorer's dialog (plan 21a §8)
      editSourceFields: () => outer.editSourceFields?.(this.type),
      canEditSourceFields: () => outer.canEditSourceFields?.(this.type, this.id) === true,
      canExpandRules: () => outer.canExpandRules?.() === true,
      describeRules: (rules) => outer.describeRules?.(rules),
      editFieldset: (value, options) => outer.editFieldset?.(value, options),
      zoomToExtent: (wkt) => outer.zoomToExtent?.(wkt),
      // dialogs shown in Explorer's window instead of the iframe (2026-10-14); a method
      // is offered only when Explorer has it, so the module can fall back to its own
      ...(outer.editSymbology ? { editSymbology: (value, options) => outer.editSymbology(value, options) } : {}),
      ...(outer.openHelp ? { openHelp: (request) => outer.openHelp(request) } : {}),
      // the module's configuration form (plan 29): the module type is this adapter's
      ...(outer.openConfiguration
        ? { openConfiguration: (request) => outer.openConfiguration({ ...(request || {}), moduleType: this.type }) }
        : {}),
      // after Publish: the Website manager tool of Explorer (plan 27b)
      ...(outer.openWebsiteManager ? { openWebsiteManager: (options) => outer.openWebsiteManager(options) } : {}),
      registerRequestMonitor: (monitor) => {
        this._unregisterRequestMonitor?.();
        if (monitor && this.id) monitor.source = this.id;
        this._unregisterRequestMonitor = outer.registerRequestMonitor?.(monitor) || null;
      },
      showDatasource: (given) => {
        const source = withoutRuntimeDefaults(given);
        if (['map', 'timeline'].includes(this.type)) this.dataSource = clone(source);
        return outer.showDatasource?.(source, ['map', 'timeline'].includes(this.type) ? { origin: this.id } : {});
      }
    };
  }

  /**
   * Build the bootstrap envelope returned to the child module via `getConfiguration`.
   *
   * @private
   * @returns {object} Bootstrap envelope: runtime, settings, state, and the active source.
   */
  _bootstrap() {
    return {
      runtime: {
        ...this.runtime,
        runtimeMode: 'main',
        source: this.id
      },
      settings: clone(this.settings),
      state: clone(this.state),
      source: this._sourceBootstrap()
    };
  }

  /**
   * Build the active-source portion of the bootstrap envelope, shaped per module type.
   *
   * @private
   * @returns {object} Source bootstrap: a `contexts` list for timeline, or a query/request/presentation shape otherwise.
   */
  _sourceBootstrap() {
    const source = this.dataSource || {};
    const request = dataSourceRequest(source);
    const query = request?.q ?? null;
    const presentation = dataSourcePresentation(source, this.type);
    if (this.type === 'timeline') {
      return { contexts: query ? [{ id: 'current', title: source.title || 'Current result', query, request, presentation }] : [], selection: [...this.selection] };
    }
    return {
      query,
      request,
      presentation,
      dataSource: clone(this.dataSource),
      title: source.title || null,
      selection: [...this.selection]
    };
  }

  /**
   * Poll the iframe's `contentWindow` until the child module's public API appears.
   *
   * @private
   * @returns {Promise<object>} The child module's public API.
   * @throws {Error} When the public API is not exposed within the polling window.
   */
  async _waitForApi() {
    const meta = TYPE_META[this.type];
    for (let i = 0; i < 200; i += 1) {
      const api = this.frame?.contentWindow?.[meta.api];
      if (api) {
        this.api = api;
        if (typeof api.ready === 'function') await api.ready();
        return api;
      }
      await delay(50);
    }
    throw new Error(`${this.type} public API was not exposed`);
  }

  /**
   * Subscribe to the child module's public selection and map document events (ModuleHandle) and forward the changes
   * of the visitor to Explorer.
   *
   * @private
   * @returns {void}
   */
  _bindChildEvents() {
    if (!this._forwarding) {
      this._forwarding = true;
      this.handle.addEventListener('selectionchange', (event) => {
        this.selection = [...event.detail.selection];
        this.dispatchEvent(new CustomEvent('selectionchange', { detail: { selection: this.selection } }));
      });
      this.handle.addEventListener('mapdocumentchange', (event) => {
        this.dispatchEvent(new CustomEvent('mapdocumentchange', { detail: { documentId: event.detail.documentId } }));
      });
      this.handle.addEventListener('timerangechange', (event) => {
        this.dispatchEvent(new CustomEvent('timerangechange', { detail: { ...event.detail } }));
      });
    }
    this.handle.bind();
    this._slot?.disconnect();
    this._slot = watchSlot(this.container, () => void this._refreshShown());
  }

  /**
   * The time range of the timeline (plan 41 §4): the Map filters its features by it.
   *
   * @param {{start: string, end: string}|null} range
   * @returns {Promise<number|false>}
   */
  async setTimeRange(range) {
    if (this.type !== 'map') return false;
    await this._readyApi();
    return this.handle.setTimeRange(range);
  }

  async setActiveMapDocument(documentId) {
    if (!['map', 'timeline'].includes(this.type)) return false;
    await this._readyApi();
    return this.handle.setActiveMapDocument(documentId);
  }

  /**
   * Apply a new active datasource to the child module, using its module-specific API.
   *
   * @param {object} source Datasource to apply.
   * @returns {Promise<*>} Result of the child module's datasource/query call.
   */
  async setDataSource(source) {
    // another result is loaded now: what waits is only for the other layers
    if (!isSameRun(this.dataSource, source)) {
      const waiting = this._waiting;
      waiting.result = false;
      for (const id of waiting.ids) waiting.others.add(id);
      waiting.ids.clear();
    }
    await super.setDataSource(source);
    await this._readyApi();
    return this.handle.setDataSource(this.withDefaults ? await this.withDefaults(source) : source);
  }

  /**
   * Show or hide a loading indicator for the module's active DataSource,
   * using its module-specific API when available.
   *
   * @param {boolean} loading Whether a load is in progress.
   * @returns {Promise<*>} Result of the child module's call, or `undefined` when unsupported.
   */
  async setLoading(loading) {
    await this._readyApi();
    return this.handle.setLoading(loading);
  }

  /**
   * Push the current workspace datasource list to the map module.
   *
   * @param {Array<object>} [workspaceDataSources] Workspace datasources to forward.
   * @returns {Promise<*>} Result of the map module's call, or `false` for non-map modules or an unsupported API.
   */
  async setWorkspaceDataSources(workspaceDataSources = []) {
    if (!['map', 'timeline'].includes(this.type)) return false;
    const api = await this._readyApi();
    if (typeof api.setDynamicDataSources !== 'function') return false;
    const sources = this.withDefaults
      ? await Promise.all(workspaceDataSources.map((source) => this.withDefaults(source))) : workspaceDataSources;
    return api.setDynamicDataSources({
      workspaceDataSources: clone(sources)
    });
  }

  /**
   * Apply changed expansion rules of the active DataSource without reloading.
   * Graph and Data use rules so far.
   *
   * @param {Array<object>} rules Expansion rules.
   * @returns {Promise<*>} The child's result, or `null` when the module has no rules.
   */
  async setRules(rules) {
    if (!['graph', 'data'].includes(this.type)) return null;
    await this._readyApi();
    return this.handle.setRules(rules);
  }

  /**
   * The records of the active DataSource were changed: load them again (plan 42). A hidden module does it when it is
   * shown.
   *
   * @returns {Promise<*>} Result of the child module, or `null` when it waits.
   */
  async refreshResult() {
    if (this._slot?.shown() === false) {
      this._waiting.result = true;
      return null;
    }
    await this._readyApi();
    return this.handle.refreshResult();
  }

  /**
   * Records were changed: the child module loads those it shows again (plan 42). A hidden module does it when it is
   * shown, once for all changes.
   *
   * @param {Array<number>} ids Changed records.
   * @param {{result?: boolean}} [options] `result: false`: only what is not the current result.
   * @returns {Promise<Array<number>|null>} The shown ones, or `null` when the module waits.
   */
  async refreshRecords(ids, { result = true } = {}) {
    if (this._slot?.shown() === false) {
      const waiting = result ? this._waiting.ids : this._waiting.others;
      for (const id of ids) waiting.add(id);
      return null;
    }
    await this._readyApi();
    return this.handle.refreshRecords(ids, { result });
  }

  /**
   * Which of the records are in the shown result (Data: the shown page).
   *
   * @param {Array<number>} ids Record ids.
   * @returns {Array<number>}
   */
  resultRecords(ids) {
    return this.api?.shownRecords?.(ids, { levels: false }) || [];
  }

  /**
   * The module is shown again: the refreshes that waited (plan 42 §4a).
   *
   * @private
   * @returns {Promise<void>}
   */
  async _refreshShown() {
    const { result, ids, others } = this._waiting;
    if (!(result || ids.size || others.size) || !this._slot?.shown()) return;
    this._waiting = { result: false, ids: new Set(), others: new Set() };
    try {
      if (result) {
        await this.refreshResult();
        for (const id of ids) others.add(id);
      } else if (ids.size) {
        await this.refreshRecords([...ids]);
        for (const id of ids) others.delete(id);
      }
      if (others.size) await this.refreshRecords([...others], { result: false });
    } catch (error) {
      console.warn(`The ${this.type} module could not be refreshed`, error);
    }
  }

  /**
   * Apply a new record selection to the child module.
   *
   * @param {Array<number>} ids Selected record IDs.
   * @returns {Promise<Array<number>>} The applied selection.
   */
  async setSelection(ids) {
    await super.setSelection(ids);
    await this._readyApi();
    return this.handle.setSelection(this.selection);
  }

  /**
   * The public API of the child module (the story map drives the Map module through it, plan 27q1 §6).
   *
   * @returns {Promise<object>} The child module's public API once it is ready.
   */
  getPublicApi() { return this._readyApi(); }

  /**
   * Resize the child module.
   *
   * @returns {Promise<*>} Result of the child module's resize call.
   */
  async resize() { return (await this._readyApi()).resize?.() ?? true; }

  /**
   * Return this module's serialized state, including the child module's own state.
   *
   * @returns {Promise<object>} Current module state with an added `moduleState` field.
   */
  async getState() {
    const api = await this._readyApi();
    return { ...(await super.getState()), moduleState: clone(api.getState?.() || null) };
  }

  /**
   * Detach event listeners, destroy the child module, and remove the iframe.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    this._unregisterRequestMonitor?.();
    this._unregisterRequestMonitor = null;
    this._slot?.disconnect();
    this._slot = null;
    this.handle.unbind();
    await this.api?.destroy?.();
    this.frame?.remove();
    this.frame = null;
    this.api = null;
  }

  /**
   * Resolve once the child module's public API is available.
   *
   * @private
   * @returns {Promise<object>} The child module's public API.
   * @throws {Error} When the adapter has not been mounted yet.
   */
  async _readyApi() {
    if (this.api) return this.api;
    if (!this.readyPromise) throw new Error(`${this.type} module is not mounted`);
    return this.readyPromise;
  }
}

/** Resolve after `ms` milliseconds. */
function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
