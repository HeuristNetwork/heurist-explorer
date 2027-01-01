/**
 * @file TimelineDocumentApplication.js
 * @brief Extends TimelineApplication with Heurist MapDocument-based document/layer
 *        organization shared with the map application.
 * @todo merge with TimelineApplication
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

import { TimelineApplication } from './TimelineApplication.js';
import { TemporalAdapter } from './TemporalAdapter.js';
import { loadMapRecord } from '#shared/data/MapRecordProvider.js';
import { MapDocumentListProvider } from '#shared/data/MapDocumentListProvider.js';
import { RecordTypeProvider } from '#shared/data/RecordTypeProvider.js';
import { normalizeRuntimeDataSource, uniqueDataSources, stableHash, dataSourceFromLayerDefinition } from '#shared/data/DocumentDataSources.js';
import { hasQueryParameters } from '#shared/data/queryParameters.js';

/** Document organization shared with map, with temporal loading and local band visibility. */
export class TimelineDocumentApplication extends TimelineApplication {
  /**
   * @param {object} options Application dependencies, forwarded to {@link TimelineApplication}.
   * @param {object} options.apiClient Heurist API client used to load MapDocuments/MapLayers.
   */
  constructor(options) {
    super(options);
    this.apiClient = options.apiClient;
    this.documents = new Map([['dynamic', { id: 'dynamic', title: 'Workspace', persistent: false, loadState: 'loaded' }]]);
    this.activeDocumentId = 'dynamic';
    this.currentDataSource = null;
    this.workspaceDataSources = [];
    // bands of the host by id, first in whichever document is shown (the story of a Story map, 27q3 review 6, plan 44)
    this.hostLayers = new Map();
    // a story map leads the timeline: its panel is disabled (plan 44)
    this.controlsLocked = false;
    this.activeDataSourceKey = null;
    this.activeLayerId = null;
    this.documentBands = new Map();
    this.activationSerial = 0;
    this.listProvider = new MapDocumentListProvider({ apiClient: this.apiClient, recordTypes: new RecordTypeProvider({ apiClient: this.apiClient }) });
  }

  /**
   * Keep the legacy context API usable in standalone timelines.
   *
   * @param {Array<object>} contexts Raw context definitions.
   * @param {{preserveSelection?: boolean}} [options] Set `preserveSelection` to keep the current selection instead of clearing it.
   * @returns {Promise<object>} Updated application state.
   */
  async setContexts(contexts, { preserveSelection = false } = {}) {
    this.cancelBandLoads();
    this.contexts = (contexts || []).filter((context) => (context.query || context.ids?.length) && !context.hostLayer).map((context, index) => ({
      ...context, id: String(context.id ?? `context-${index + 1}`), title: context.title || `Band ${index + 1}`,
      visible: context.visible !== false, options: context.options || {}, items: [], loadState: 'deferred'
    }));
    this.documentBands.set(this.activeDocumentId, this.contexts);
    this.placeHostBands();
    if (!preserveSelection) this.selection = [];
    await this.loadVisibleBands({ fit: true });
    return this.getState();
  }

  /**
   * Initialize the timeline engine/host, then activate the startup MapDocument or a
   * restored state instead of the base class's plain context list.
   *
   * @returns {Promise<TimelineDocumentApplication>} This application instance, once ready.
   */
  async initialize() {
    const source = this.config.source || {};
    // The document controller owns startup loading; retain legacy standalone contexts.
    this.config.source = { ...source, contexts: [] };
    await super.initialize();
    this.config.source = source;
    const legacy = (source.contexts || []).map((context) => ({ ...context, loadState: 'deferred', items: [] }));
    this.documentBands.set('dynamic', legacy);
    if (this.config.explorerHost || !legacy.length) this.rebuildDynamicBands();
    if (this.apiClient.isConfigured?.()) {
      try { await this.loadMapDocuments(this.config.documents?.query); }
      catch (error) { this.dispatch('heurist-timeline-error', { error }); }
    }
    if (this.config.explorerHost) {
      this.workspaceDataSources = uniqueDataSources(await this.host.bridge?.getWorkspaceDataSources?.() || []);
      this.rebuildDynamicBands();
    }
    const state = this.config.initialState;
    // Zoom to extent on init off: the first load keeps the start window (the years of the settings)
    this.starting = true;
    try {
      if (state?.activeDocumentId != null || state?.currentDataSource || state?.workspaceDataSources) await this.restoreState(state);
      else await this.activateMapDocument(this.config.documents?.initiallyActive || 'dynamic', { force: true });
    } finally {
      this.starting = false;
    }
    return this;
  }

  /**
   * Return lightweight available MapDocument entries, including the predefined dynamic document.
   *
   * @returns {Array<object>} Available MapDocument entries, each flagged with `active`.
   */
  getMapDocuments() {
    return [...this.documents.values()].map((document) => ({ ...document, active: String(document.id) === this.activeDocumentId }));
  }

  /**
   * Return the active lightweight MapDocument entry.
   *
   * @returns {object|undefined} The active MapDocument entry.
   */
  getActiveMapDocument() { return this.getMapDocuments().find((document) => document.active); }

  /**
   * Return the predefined dynamic ("Workspace") MapDocument entry.
   *
   * @returns {object|undefined} The dynamic MapDocument entry.
   */
  getDynamicDocument() { return this.getMapDocuments().find((document) => document.id === 'dynamic'); }

  /**
   * Load a lightweight list of available MapDocuments and replace the tracked document map.
   *
   * @param {*} [query] Optional MapDocument query filter.
   * @returns {Promise<Array<object>>} Available MapDocument entries after reloading.
   */
  async loadMapDocuments(query = null) {
    const result = await this.listProvider.search(query);
    const dynamic = this.documents.get('dynamic');
    this.documents = new Map([['dynamic', dynamic], ...result.items.map((item) => [String(item.id), { ...item, persistent: true, loadState: 'available' }])]);
    this.dispatch('heurist-timeline-documents-changed', {});
    return this.getMapDocuments();
  }

  /**
   * Activate one mutually exclusive MapDocument, loading its layers as temporal bands when needed.
   *
   * @param {*} documentId MapDocument id to activate (or `'dynamic'` for the Workspace document).
   * @param {{force?: boolean}} [options] Set `force` to reload the document even when it is already active.
   * @returns {Promise<object|null>} The activated MapDocument entry, or `null` when superseded by a later activation.
   * @throws {*} Rethrows the load error after recording it on the document entry, unless the activation was superseded/aborted.
   */
  async activateMapDocument(documentId, { force = false } = {}) {
    const id = String(documentId);
    if (!force && id === this.activeDocumentId && this.contexts === this.documentBands.get(id)) return this.getActiveMapDocument();
    const serial = ++this.activationSerial;
    this.activationController?.abort();
    const controller = new AbortController();
    this.activationController = controller;
    let entry = this.documents.get(id);
    if (!entry) {
      entry = { id: Number(id), title: `Map document ${id}`, persistent: true };
      this.documents.set(id, entry);
    }
    for (const document of this.documents.values()) document.activating = false;
    entry.activating = true;
    entry.error = null;
    this.dispatch('heurist-timeline-document-activating', { document: entry });
    try {
      if (id === 'dynamic') {
        if (this.config.explorerHost || !this.documentBands.has(id)) this.rebuildDynamicBands();
        // Reload map document: the bands kept by the rebuild too (plan 42)
        if (force) for (const band of this.documentBands.get(id) || []) if (band.loadState !== 'loading') band.loadState = 'deferred';
      } else if (force || !this.documentBands.has(id)) {
        const document = await loadMapRecord(this.apiClient, 'document', id, { signal: controller.signal });
        const references = [...(document.layers || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
        const bands = await Promise.all(references.map(async (reference, index) => {
          const recordId = Number(reference.recordId ?? reference.id ?? reference);
          const layer = await loadMapRecord(this.apiClient, 'layer', recordId, { signal: controller.signal });
          // Raster and external geographic layers cannot supply temporal records.
          const source = layer.options?.dataSource || dataSourceFromLayerDefinition(layer);
          if (!source) return null;
          return this.bandFromSource(source, `map-layer-${recordId}-${index}`, {
            recordId, title: reference.title || layer.title || source.title,
            visible: reference.visible !== false && layer.visible !== false
          });
        }));
        if (serial !== this.activationSerial) return null;
        entry.title = document.title;
        this.documentBands.set(id, bands.filter(Boolean));
      }
      if (serial !== this.activationSerial) return null;
      this.cancelBandLoads();
      this.activeDocumentId = id;
      this.contexts = this.documentBands.get(id) || [];
      this.placeHostBands();
      entry.activating = false;
      entry.loadState = 'loaded';
      this.dispatch('heurist-timeline-document-activated', { document: this.getActiveMapDocument() });
      await this.renderBands();
      this.applySavedVisibility();
      // the story of a story map keeps the view
      await this.loadVisibleBands({ fit: true, fitBands: this.fittedHostBands() });
      return this.getActiveMapDocument();
    } catch (error) {
      if (serial !== this.activationSerial || controller.signal.aborted) return null;
      entry.activating = false;
      entry.loadState = 'error';
      entry.error = { message: error.message };
      this.dispatch('heurist-timeline-error', { error });
      throw error;
    }
  }

  /**
   * Build a temporal band descriptor from a DataSource snapshot.
   *
   * @param {object} source DataSource snapshot (query/request, timeline presentation profile).
   * @param {string} id Band id.
   * @param {object} [overrides] Fields merged over the derived band (e.g. `recordId`, `title`, `visible`).
   * @returns {object} The band descriptor.
   */
  bandFromSource(source, id, overrides = {}) {
    const profile = source?.presentation?.timeline || {};
    const selected = profile.timefields ?? profile.timeFields ?? profile.fields ?? null;
    return {
      id, title: source?.title || 'Current result', query: source?.request?.q ?? null,
      request: structuredClone(source?.request || {}),
      // nothing selected: the default fields of Explorer's configuration (plan 43), if any
      timefields: selected?.length ? selected : profile.defaultFields ?? selected,
      fields: profile.fields || [], visible: profile.visible !== false, options: { ...profile, dataSource: source },
      loadState: 'deferred', items: [], ...overrides,
      // a Workspace query with $X$ values not yet searched with its Filter Form is not loaded
      parametersRequired: overrides.workspaceEntry === true && hasQueryParameters(source?.request?.q)
    };
  }

  /**
   * Rebuild the dynamic ("Workspace") document's bands from the current/workspace DataSources,
   * reusing existing band state (visibility, loaded items) when a band's request is unchanged.
   *
   * @returns {void}
   */
  rebuildDynamicBands() {
    const previous = this.documentBands.get('dynamic') || [];
    const current = previous.find((band) => band.id === 'current-results');
    const desired = [this.bandFromSource(this.currentDataSource, 'current-results', {
      visible: current?.visible ?? true, emptyStub: !this.currentDataSource
    }), ...this.workspaceDataSources.map((source) => this.bandFromSource(source, `workspace-${stableHash(source.reference.key)}`, { workspaceEntry: true }))];
    const bands = desired.map((band) => {
      const old = previous.find((item) => item.id === band.id);
      if (old && JSON.stringify([old.request, old.timefields, old.fields]) === JSON.stringify([band.request, band.timefields, band.fields])) {
        return Object.assign(old, { title: band.title, options: band.options, workspaceEntry: band.workspaceEntry,
          parametersRequired: band.parametersRequired });
      }
      if (old) band.visible = band.workspaceEntry
        ? (band.options.visible ?? old.visible) : old.visible;
      return band;
    });
    this.documentBands.set('dynamic', bands);
    if (this.activeDocumentId === 'dynamic') this.contexts = bands;
    this.placeHostBands();
  }

  /**
   * Put the bands of the host first in the active document and take them out of the others (plan 44): they stay, loaded,
   * when another map document is shown. With `mapDocuments.resultOverlay` (a website page) the band of the current
   * result follows them.
   *
   * @returns {void}
   * @private
   */
  placeHostBands() {
    const result = this.config.documents?.resultOverlay === true && this.activeDocumentId !== 'dynamic' && this.currentDataSource
      ? (this.documentBands.get('dynamic') || []).find((band) => band.id === 'current-results') : null;
    for (const [id, bands] of this.documentBands) {
      const own = bands.filter((band) => !band.hostLayer && (id === 'dynamic' || band.id !== 'current-results'));
      this.documentBands.set(id, id === this.activeDocumentId ? [...this.hostLayers.values(), ...(result ? [result] : []), ...own] : own);
    }
    this.contexts = this.documentBands.get(this.activeDocumentId) || this.contexts;
  }

  /** @private @returns {Array<string>} Ids of the bands of the host the timeline zooms to (`fit` of addLayer). */
  fittedHostBands() {
    return [...this.hostLayers.values()].filter((band) => band.fit).map((band) => band.id);
  }

  /**
   * Add a band of the host, the first one of whichever document is shown (27q3 review 6, plan 44: the story of a Story
   * map). Not a DataSource: no Show data, no Workspace action. The same id replaces the band.
   *
   * @param {{id?: string, title?: string, query: *, fit?: boolean}} layer `fit`: zoom to the items of the band, now and
   *        when another document is shown.
   * @returns {Promise<string>} Id of the band.
   */
  async addLayer({ id = null, title = '', query, fit = false } = {}) {
    const key = String(id || `host-layer-${this.hostLayers.size + 1}`);
    const old = this.hostLayers.get(key);
    const name = String(title || 'Layer');
    if (old && JSON.stringify(old.query) === JSON.stringify(query)) Object.assign(old, { title: name, fit: fit === true });
    else {
      this.abortControllers.get(key)?.abort();
      this.hostLayers.set(key, {
        id: key, title: name, query, request: { q: query }, timefields: null, fields: [], visible: old?.visible ?? true,
        options: {}, loadState: 'deferred', items: [], hostLayer: true, fit: fit === true
      });
    }
    await this.refreshHostBands({ fit: fit === true });
    return key;
  }

  /**
   * Remove a band of the host (addLayer).
   *
   * @param {string} id
   * @returns {Promise<boolean>} False when there was none.
   */
  async removeLayer(id) {
    if (!this.hostLayers.delete(String(id))) return false;
    this.abortControllers.get(String(id))?.abort();
    await this.refreshHostBands();
    return true;
  }

  /** @private The bands of the host changed: drawn and loaded in the active document. */
  async refreshHostBands({ fit = false } = {}) {
    this.placeHostBands();
    this.dispatch('heurist-timeline-documents-changed', {});
    await this.renderBands();
    await this.loadVisibleBands({ fit, fitBands: this.fittedHostBands() });
  }

  /**
   * Disable the choice of the map document and of the bands in the panel, while a story map leads the timeline (plan 44).
   *
   * @param {boolean} locked
   * @returns {boolean} Whether it changed.
   */
  setControlsLocked(locked) {
    if (this.controlsLocked === Boolean(locked)) return false;
    this.controlsLocked = Boolean(locked);
    this.dispatch('heurist-timeline-documents-changed', {});
    return true;
  }

  /**
   * Replace the current/Workspace DataSource snapshot without activating another document.
   *
   * @param {{currentDataSource?: object, workspaceDataSources?: Array<object>}} [value] Partial DataSource snapshot update.
   * @returns {Promise<object|undefined>} The dynamic MapDocument entry.
   */
  async setDynamicDataSources(value = {}) {
    if (Object.hasOwn(value, 'workspaceDataSources')) this.workspaceDataSources = uniqueDataSources(value.workspaceDataSources);
    // a new current result (a search of Explorer or of the website page) is zoomed to, with *Zoom to extent*
    let newResult = false;
    if (Object.hasOwn(value, 'currentDataSource')) {
      const source = normalizeRuntimeDataSource(value.currentDataSource);
      const key = source?.reference.key || null;
      const request = source ? JSON.stringify({ key, request: source.request }) : null;
      newResult = Boolean(source) && request !== this.currentResultRequest;
      this.currentResultRequest = request;
      const matching = key && this.contexts.find((band) => band.id !== 'current-results' && band.options?.dataSource?.reference.key === key);
      const workspaceIndex = key ? this.workspaceDataSources.findIndex((item) => item.reference.key === key) : -1;
      const workspace = workspaceIndex >= 0;
      this.activeDataSourceKey = key;
      this.activeLayerId = matching?.id || null;
      if (workspace && source) {
        // QuerySourceEditor Test may push a draft with the same stable identity
        // as an existing Workspace source, and a parameterized one comes resolved
        // by its Filter Form. Use it as the runtime band snapshot (kept when another
        // source becomes current) without mutating Explorer's persisted Workspace entry.
        if (hasQueryParameters(source.request?.q)) source.request = this.workspaceDataSources[workspaceIndex].request;
        const previous = this.workspaceDataSources[workspaceIndex];
        this.workspaceDataSources[workspaceIndex] = {
          ...previous,
          request: source.request || previous.request,
          meta: { ...(previous.meta || {}), ...(source.meta || {}) },
          presentation: {
            ...(previous.presentation || {}),
            ...(source.presentation || {}),
            timeline: {
              ...(previous.presentation?.timeline || {}),
              ...(source.presentation?.timeline || {}),
              // the defaults of the previous query do not stay (plan 43)
              defaultFields: source.presentation?.timeline?.defaultFields
            }
          }
        };
      } else if (!matching) this.currentDataSource = source;
    }
    if (this.activeDocumentId === 'dynamic') this.cancelBandLoads();
    this.rebuildDynamicBands();
    this.dispatch('heurist-timeline-documents-changed', {});
    if (this.activeDocumentId === 'dynamic') {
      await this.renderBands();
      await this.loadVisibleBands({ fit: newResult && this.config.behaviour?.zoomToExtent !== false });
    } else if (this.contexts.some((band) => band.id === 'current-results')) {
      // the current result over a map document (plan 44)
      await this.renderBands();
      await this.loadVisibleBands({ fit: newResult && this.config.behaviour?.zoomToExtent !== false, fitBands: ['current-results'] });
    }
    return this.getDynamicDocument();
  }

  /**
   * Abort every in-flight band request and reset any `loading` band back to `deferred`.
   *
   * @returns {void}
   */
  cancelBandLoads() {
    ++this.generation;
    for (const controller of this.abortControllers.values()) controller.abort();
    this.abortControllers.clear();
    for (const bands of this.documentBands.values()) for (const band of bands) if (band.loadState === 'loading') band.loadState = 'deferred';
  }

  /**
   * Load every visible, not-yet-loaded band of the active document, then re-render.
   *
   * @param {{fit?: boolean, fitBands?: Array<string>|null}} [options] Set `fit` to zoom the viewport to the newly
   *        rendered items; `fitBands`: only to the items of these bands, when they have some.
   * @returns {Promise<void>} Resolves once loading and rendering complete.
   */
  async loadVisibleBands({ fit = false, fitBands = null } = {}) {
    const generation = this.generation;
    await Promise.all(this.contexts.filter((band) => band.visible && !band.emptyStub && band.loadState === 'deferred').map((band) => this.loadBand(band)));
    if (this.starting && this.config.behaviour?.zoomToExtent === false) fit = false;
    if (generation === this.generation) await this.renderBands({ fit, fitBands });
  }

  /**
   * Load every band of the active document again (the record limit changed).
   *
   * @returns {Promise<void>} Resolves once loading and rendering complete.
   */
  async reloadAllBands() {
    this.cancelBandLoads();
    for (const band of this.contexts) if (band.loadState !== 'loading') band.loadState = 'deferred';
    for (const bands of this.documentBands.values()) {
      for (const band of bands) if (!this.contexts.includes(band) && band.loadState === 'loaded') band.loadState = 'deferred';
    }
    await this.loadVisibleBands();
  }

  /**
   * Load one band's temporal records and convert them into timeline items.
   *
   * @param {object} band Band descriptor (mutated in place with its load state/items/error).
   * @returns {Promise<void>} Resolves once the load attempt completes.
   */
  async loadBand(band) {
    if (band.parametersRequired) return;
    const controller = new AbortController();
    this.abortControllers.get(band.id)?.abort();
    this.abortControllers.set(band.id, controller);
    band.loadState = 'loading';
    this.dispatch('heurist-timeline-layer-state-changed', {});
    try {
      // records per band: Maximum allowed features of the settings, unless the band has its own limit
      const limit = Number(band.limit ?? band.request?.limit) || this.config.settings?.maxAllowedFeatures;
      const response = await this.provider.load({ ...band.request, ...band, limit, signal: controller.signal });
      if (controller.signal.aborted || !this.contexts.includes(band)) return;
      band.response = response;
      band.items = TemporalAdapter.convertContext(band, response);
      band.loadState = 'loaded';
      band.error = null;
    } catch (error) {
      if (controller.signal.aborted) return;
      band.loadState = 'error';
      band.error = { message: error.message };
    } finally {
      if (this.abortControllers.get(band.id) === controller) this.abortControllers.delete(band.id);
      this.dispatch('heurist-timeline-layer-state-changed', {});
    }
  }

  /**
   * Push the active document's visible, loaded bands and their items into the rendering engine.
   *
   * @param {{fit?: boolean, fitBands?: Array<string>|null}} [options] As loadVisibleBands.
   * @returns {Promise<void>} Resolves once the engine has rendered the update.
   */
  async renderBands({ fit = false, fitBands = null } = {}) {
    const visible = this.contexts.filter((band) => band.visible && band.items?.length);
    await this.engine.setData({
      groups: visible.map((band, order) => ({ id: band.id,
        content: `<span data-timeline-band="${escapeHtml(band.id)}">${escapeHtml(band.title)}</span>`, order })),
      items: visible.flatMap((band) => band.items), fit, ...(fit && fitBands?.length ? { fitGroups: fitBands } : {})
    });
    await this.engine.setSelection(this.selection, { zoom: false });
    this.dispatch('heurist-timeline-layer-state-changed', {});
  }

  /**
   * Return all bands of the active document in the layer-panel shape, including load state
   * and which one (if any) is the active DataSource's "showing" layer.
   *
   * @returns {Array<object>} Layer-panel-shaped band descriptions.
   */
  getLayers() {
    const preferred = this.contexts.find((band) => band.id === this.activeLayerId && band.options?.dataSource?.reference.key === this.activeDataSourceKey)
      || this.contexts.find((band) => band.id !== 'current-results' && band.options?.dataSource?.reference.key === this.activeDataSourceKey);
    return this.contexts.map((band) => ({
      id: band.id, title: band.title, recordId: band.recordId, visible: band.visible, loadState: band.loadState,
      error: band.error, count: band.items?.length || 0, emptyStub: band.emptyStub, hostLayer: band.hostLayer === true,
      partial: band.response?.pagination?.hasMore === true || band.response?.pagination?.isPartial === true
        || Number(band.response?.pagination?.total) > Number(band.response?.records?.length),
      options: band.options, workspaceEntry: band.workspaceEntry, parametersRequired: band.parametersRequired === true,
      activeDataSource: Boolean(this.activeDataSourceKey && band.options?.dataSource?.reference.key === this.activeDataSourceKey && (!preferred || preferred.id === band.id))
    }));
  }

  /**
   * Show or hide one band, persisting the change for workspace-linked bands and (re)loading as needed.
   *
   * @param {*} id Band id.
   * @param {boolean} visible Whether the band should be visible.
   * @returns {Promise<void>} Resolves once the visibility change has been applied.
   */
  async setLayerVisibility(id, visible) {
    const band = this.contexts.find((item) => item.id === id);
    if (!band) return;
    band.visible = Boolean(visible);
    if (band.workspaceEntry && band.options?.dataSource) {
      const source = structuredClone(band.options.dataSource);
      source.presentation ||= {};
      source.presentation.timeline = { ...(source.presentation.timeline || {}), visible: band.visible };
      await this.host.bridge?.updateDataSourceInWorkspace?.(source);
    }
    if (!visible && band.loadState === 'loading') {
      this.abortControllers.get(id)?.abort();
      band.loadState = 'deferred';
    }
    await this.renderBands();
    if (visible) await this.loadVisibleBands();
  }

  /**
   * Mark a band's DataSource as the active one and ask the host to show its underlying data.
   *
   * @param {*} id Band id.
   * @returns {Promise<boolean|*>} `false` when the band has no DataSource; otherwise the host's result.
   */
  async showLayerDataSource(id) {
    const band = this.contexts.find((item) => item.id === id);
    const source = band?.options?.dataSource;
    if (!source) return false;
    this.activeDataSourceKey = source.reference.key;
    this.activeLayerId = id;
    this.dispatch('heurist-timeline-documents-changed', {});
    if (band.visible) this.engine.scrollToBand?.(id);
    return this.host.bridge?.showDatasource?.(source);
  }

  /**
   * Reload one band's temporal records and re-render. The band of a map layer: its record and Query Source are read
   * again first, they may be changed elsewhere (2027-01-01).
   *
   * @param {*} id Band id.
   * @returns {Promise<void>} Resolves once the band has reloaded.
   */
  async reloadLayer(id) {
    const band = this.contexts.find((item) => item.id === id);
    if (!band) return;
    if (band.recordId && !(await this.reloadBandDefinition(band))) return;
    band.loadState = 'deferred';
    await this.loadBand(band);
    await this.renderBands();
  }

  /**
   * Read the map layer of a band again: query, date fields and title; its visibility stays.
   *
   * @param {object} band Band of a map layer (changed in place).
   * @returns {Promise<boolean>} False when it failed (the band shows the error) or the band is not shown any more.
   * @private
   */
  async reloadBandDefinition(band) {
    this.abortControllers.get(band.id)?.abort();
    const controller = new AbortController();
    this.abortControllers.set(band.id, controller);
    band.loadState = 'loading';
    this.dispatch('heurist-timeline-layer-state-changed', {});
    try {
      const layer = await loadMapRecord(this.apiClient, 'layer', band.recordId, { signal: controller.signal });
      if (controller.signal.aborted) return false;
      const source = layer.options?.dataSource || dataSourceFromLayerDefinition(layer);
      if (!source) throw new Error('This map layer has no query');
      const { title, query, request, timefields, fields, options } = this.bandFromSource(source, band.id, { title: layer.title || source.title });
      Object.assign(band, { title, query, request, timefields, fields, options });
      return this.contexts.includes(band);
    } catch (error) {
      if (controller.signal.aborted) return false;
      band.loadState = 'error';
      band.error = { message: error.message };
      this.dispatch('heurist-timeline-layer-state-changed', {});
      return false;
    } finally {
      if (this.abortControllers.get(band.id) === controller) this.abortControllers.delete(band.id);
    }
  }

  /**
   * Reload every band of the active document from its source payload.
   *
   * @returns {Promise<void>} Resolves once all visible bands have reloaded.
   */
  async refresh() { for (const band of this.contexts) band.loadState = 'deferred'; await this.loadVisibleBands(); }

  /**
   * Load the bands of the current DataSource again, without zoom (plan 42); in a document not shown now they load when
   * it is opened.
   *
   * @returns {Promise<void>}
   */
  async refreshResult() {
    await this.refreshBands((band) => this.isResultBand(band));
  }

  /** @returns {boolean} Whether a band shows the current DataSource. */
  isResultBand(band) {
    const key = this.activeDataSourceKey;
    return key ? band.options?.dataSource?.reference?.key === key : band.id === 'current-results';
  }

  /**
   * Records were changed in an editor: load the bands with an item of them again (plan 42).
   *
   * @param {Array<number>} recordIds Changed records.
   * @param {{result?: boolean}} [options] `result: false`: not the bands of the current DataSource, they are loaded apart.
   * @returns {Promise<Array<number>>} Those shown in the active document.
   */
  async refreshRecords(recordIds, { result = true } = {}) {
    const ids = new Set((recordIds || []).map(Number));
    const shown = this.shownRecords(recordIds);
    await this.refreshBands((band) => (result || !this.isResultBand(band)) && band.items?.some((item) => ids.has(item.recID)));
    return shown;
  }

  /**
   * @param {Array<number>} recordIds Record ids.
   * @returns {Array<number>} Those with an item in a band of the active document.
   */
  shownRecords(recordIds) {
    const items = new Set(this.contexts.flatMap((band) => (band.items || []).map((item) => item.recID)));
    return (recordIds || []).map(Number).filter((id) => items.has(id));
  }

  /**
   * Load some bands of all opened documents again: the visible ones of the active document now, the others when they
   * are shown.
   *
   * @param {function(object): boolean} affected Which bands.
   * @returns {Promise<void>}
   */
  async refreshBands(affected) {
    const reload = [];
    for (const bands of this.documentBands.values()) {
      for (const band of bands) {
        if (band.emptyStub || band.parametersRequired || !affected(band)) continue;
        if (bands === this.contexts && band.visible) reload.push(band);
        else band.loadState = 'deferred';
      }
    }
    if (!reload.length) return;
    const generation = this.generation;
    await Promise.all(reload.map((band) => this.loadBand(band)));
    if (generation === this.generation) await this.renderBands();
  }

  /**
   * Request host editing of a persisted MapDocument record, then reactivate it.
   *
   * @param {*} id MapDocument id.
   * @returns {Promise<object|null>} The reactivated MapDocument entry.
   */
  async requestEditMapDocument(id) {
    await this.host.editRecord(id, { recordType: 'RT_MAP_DOCUMENT' });
    return this.activateMapDocument(id, { force: true });
  }

  /**
   * Request host editing of a persisted MapLayer record, then reactivate the owning document.
   *
   * @param {*} id Band id.
   * @returns {Promise<void>} Resolves once editing and reactivation complete.
   */
  async requestEditLayer(id) {
    const band = this.contexts.find((item) => item.id === id);
    if (band?.recordId) {
      await this.host.editRecord(band.recordId, { recordType: 'RT_MAP_LAYER' });
      await this.activateMapDocument(this.activeDocumentId, { force: true });
    }
  }

  /**
   * Return the current serialized application state, including document/DataSource selection
   * and per-document band visibility.
   *
   * @returns {object} Current application state.
   */
  getState() {
    const state = super.getState();
    // the bands of the host are not a part of the timeline (a published page has its own story map)
    return { ...state, contexts: state.contexts.filter((context) => !this.hostLayers.has(context.id)), activeDocumentId: this.activeDocumentId, currentDataSource: this.currentDataSource,
      workspaceDataSources: this.workspaceDataSources, activeDataSourceKey: this.activeDataSourceKey,
      bandVisibility: { ...this.savedBandVisibility, ...Object.fromEntries([...this.documentBands].map(([id, bands]) => [id, Object.fromEntries(bands.map((band) => [band.id, band.visible]))])) },
      range: this.engine.getRange?.() };
  }

  /**
   * Restore a previously captured application state (DataSources, active document, band
   * visibility, selection, and viewport range).
   *
   * @param {object} state Previously captured state.
   * @returns {Promise<void>} Resolves once the state has been restored.
   */
  async restoreState(state) {
    this.currentDataSource = state.currentDataSource || null;
    this.workspaceDataSources = uniqueDataSources(state.workspaceDataSources || this.workspaceDataSources);
    this.activeDataSourceKey = state.activeDataSourceKey || null;
    this.savedBandVisibility = structuredClone(state.bandVisibility || {});
    this.rebuildDynamicBands();
    await this.activateMapDocument(state.activeDocumentId || 'dynamic', { force: true });
    for (const band of this.contexts) {
      const visible = state.bandVisibility?.[this.activeDocumentId]?.[band.id];
      if (typeof visible === 'boolean') band.visible = visible;
    }
    this.selection = state.selection || [];
    await this.loadVisibleBands();
    if (state.range) this.engine.setRange?.(state.range);
  }
  /**
   * Apply and consume the saved band visibility for the active document, if any was restored.
   *
   * @returns {void}
   */
  applySavedVisibility() {
    const saved = this.savedBandVisibility?.[this.activeDocumentId];
    if (!saved) return;
    for (const band of this.contexts) if (typeof saved[band.id] === 'boolean') band.visible = saved[band.id];
    delete this.savedBandVisibility[this.activeDocumentId];
  }

  /**
   * Abort any in-flight activation/band loads and tear down the base application.
   *
   * @returns {Promise<void>} Resolves once teardown completes.
   */
  async destroy() { this.activationController?.abort(); this.cancelBandLoads(); await super.destroy(); }
}

/**
 * Escape HTML so content inserted in band group labels stays safe.
 *
 * @param {string} value Raw text.
 * @returns {string} Safe HTML string.
 */
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
