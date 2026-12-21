/**
 * @file DataApplication.js
 * @brief Heurist Data application controller.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-data
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import {
  normalizeDataConfigurationSettings,
  serializeDataConfigurationSettings,
} from "../ui/config/dataConfigurationSchema.js";
import { applySimplifiedDataSettings, hasAdminInfoSetting } from "../ui/config/simplifiedDataSettings.js";
import { appendQuickStep, quickStepReachQuery } from "#shared/data/expansionRules.js";
import { inferRecordTypeId } from "#shared/data/queryRecordType.js";
import { RecordViewRenderer } from "#shared/recordview/RecordViewRenderer.js";
import { $HR } from "#shared/ui";
import { ExpansionLevelView } from "./ExpansionLevelView.js";
import { DataRecordPopup } from "../ui/DataRecordPopup.js";

/** Coordinates host integration, data loading, engine rendering, and state. */
export class DataApplication extends EventTarget {
  /**
   * @param {object} options Application dependencies.
   * @param {HTMLElement} options.container Element the rendering engine mounts into.
   * @param {HTMLElement|null} [options.frame] Module frame around `container`; the expansion-level pane is added to it.
   * @param {object} options.config Runtime configuration produced by `getHeuristDataConfig`.
   * @param {object} options.engine Rendering engine adapter (e.g. HRecordList or DataTablesAdapter).
   * @param {Function|null} [options.engineFactory] Factory used to swap engines when the configured engine changes.
   * @param {object} options.host Host adapter used for lifecycle and preference delegation.
   * @param {object} options.loaders Loader registry used to load persisted Query Sources and direct queries.
   * @param {object} [options.providers] Supporting providers (record content, field values, etc.;
   *        `recordView`: shared `RecordViewLoader` for the Built-in renderer, `heuristBaseUrl`).
   */
  constructor({
    container,
    frame = null,
    config,
    engine,
    engineFactory = null,
    host,
    loaders,
    providers = {},
  }) {
    super();
    this.container = container;
    this.expansion = frame ? new ExpansionLevelView({ application: this, frame }) : null;
    this.config = config;
    this.engine = engine;
    this.engineFactory = engineFactory;
    this.engineName = config.engine;
    this.host = host;
    this.loaders = loaders;
    this.providers = providers;
    this.querySource = null;
    this.response = null;
    this.selection = [];
    this.abortController = null;
    this.requestGeneration = 0;
    this.activeLoad = null;
    // Sort of the list (`/records` sort token), this module only: the DataSource is not changed
    this.listSort = null;
    this.dataSource = cloneValue(config.source?.dataSource);
    this.sourceTitle = text(config.source?.title ?? this.dataSource?.title);
    this.hostContext = null;
    this.recordsTotal = null;
    this.collection = [];
    this.unsubscribeCollection = null;
    // "Show collection": the dataset to return to ({load, dataSource, title, currentResultsSource, fields, key})
    this.collectionView = null;
    this.currentResultsSource = config.source?.query
      ? { query: config.source.query, fields: config.source.fields || [] }
      : null;
  }

  /** Initialize the host, engine, collection bridge, and initial data source. */
  async initialize() {
    await this.host.initialize({ config: this.config });
    this.hostContext = await Promise.resolve(this.host.getHostContext?.()) || {};
    this.config.engineOptions.sourceActionsEnabled = this._isExplorerMain();
    await this._loadInitialPreferences();
    if (
      this.config.engine !== this.engineName &&
      typeof this.engineFactory === "function"
    ) {
      this.engine = await this.engineFactory(this.config.engine);
      this.engineName = this.config.engine;
    }
    await this.engine.initialize(this._engineContext());
    await this._configureCollection();
    await this.expansion?.setRules(this.dataSource?.request?.rules, { reset: true, reload: false });
    if (this.config.source.querySourceId) {
      await this.setQuerySource(
        this.config.source.querySourceId,
        {
          ...initialPageOptions(this.config.source.pagination),
          dataSource: this.config.source.dataSource,
          title: this.config.source.title,
        },
      );
    } else if (this.config.source.query) {
      await this.setQuery(this.config.source.query, {
        fields: this.config.source.fields,
        dataSource: this.config.source.dataSource,
        title: this.config.source.title,
        ...initialPageOptions(this.config.source.pagination),
      });
    } else {
      await this.engine.setData({
        querySource: null,
        records: [],
        meta: {},
        pagination: {},
      });
    }
    if (this.config.source.selection.length) {
      await this.setSelection(this.config.source.selection);
    }
    await this._syncDataSourceActions();
    this.dispatch("heurist-data-ready", {});
    return this;
  }

  /**
   * Engine options with the host's abilities applied: record editing (the row
   * pen) and saving a filter/source need a host that can really edit
   * (`host.supportsEditing()`: a logged-in user with the record editor); the
   * configured "Enable edit" setting is kept as it is.
   *
   * @returns {object} Options for the rendering engine.
   */
  _engineOptions() {
    const options = this.config.engineOptions || {};
    const canEdit = this.host.supportsEditing?.() === true;
    return {
      ...options,
      interaction: { ...options.interaction, editEnabled: options.interaction?.editEnabled !== false && canEdit },
      sourceSaveEnabled: canEdit,
      // Save selection / collection as Query Source: only with a host that has the Quick editor (Explorer)
      selectionSaveEnabled: canEdit && this.host.supportsSaveSelection?.() === true,
    };
  }

  /** Build the callback/options context passed to the rendering engine's `initialize`. */
  _engineContext() {
    return {
      container: this.container,
      options: this._engineOptions(),
      onSelectionChange: (ids) => this._selectionFromEngine(ids),
      onEditRecord: (id, edit) => this.requestEditRecord(id, edit),
      onViewRecord: (id, anchor) => this.requestViewRecord(id, anchor),
      onCollectionToggle: (id, collected) =>
        this.setRecordCollected(id, collected),
      onCollectionAction: (action, ids) =>
        this.applyCollectionAction(action, ids),
      onSaveSelection: (kind, ids) => this.requestSaveSelection(kind, ids),
      onEditFields: () => this.editSourceFields(),
      onRecordContentRequest: (request) => this.requestRecordContent(request),
      onDataRequest: (request) => this._loadPage(request),
      onViewModeChange: (mode) => this.requestViewMode(mode),
      // simplified interface: Sort and See/hide owners in the toolbar
      getListSort: () => this.listSort,
      onListSortChange: (value) => this.setListSort(value),
      onOwnersToggle: () => this.toggleAdminInfo(),
      onDataSourceAction: async (action) => {
        try {
          return await this.requestDataSourceAction(action);
        } catch (error) {
          this.dispatch("heurist-data-error", {
            error,
            operation: `datasource-${action}`,
          });
          return false;
        }
      },
    };
  }

  /**
   * React to a view-mode change from the active engine. The record-list view
   * modes render in HRecordList; "datatable" swaps the engine to DataTables.
   * Engine replacement and re-rendering are handled by applyConfiguration.
   */
  async requestViewMode(mode) {
    const settings = this.config.persistedSettings;
    if (settings.config.defaults.viewMode === mode) return this.getState();
    settings.config.defaults.viewMode = mode;
    settings.config.defaults.engine =
      mode === "datatable" ? "datatables" : "recordlist";
    await this.applyConfiguration(settings);
    return this.getState();
  }

  /**
   * Set the list's sort (the Sort selector); the engine requests the first page
   * again. Only this module's loads use it: the shared DataSource does not change.
   *
   * @param {string|null} value `/records` sort token (`title`, `-modified`...), or null for the query's own.
   * @returns {string|null} The applied sort.
   */
  setListSort(value) {
    this.listSort = value ? String(value) : null;
    return this.listSort;
  }

  /**
   * See/hide owners: switch the Admin info option, apply it and save the preferences
   * (as the configuration dialog does).
   *
   * @returns {Promise<boolean>} Whether the owners are shown now.
   */
  async toggleAdminInfo() {
    const settings = JSON.parse(JSON.stringify(this.config.persistedSettings));
    const interaction = settings.options.interaction;
    interaction.adminInfoEnabled = interaction.adminInfoEnabled !== true;
    await this.applyConfiguration(settings);
    try {
      await this.host.savePreferences?.(serializeDataConfigurationSettings(settings));
    } catch (error) {
      this.dispatch("heurist-data-error", { error, operation: "save-preferences" });
    }
    return interaction.adminInfoEnabled;
  }

  /**
   * heurist-explorer's simplified interface: its fixed settings over the given ones,
   * so saved preferences cannot undo them (see simplifiedDataSettings.js).
   *
   * @private
   * @param {object} normalized Normalized settings.
   * @param {object|null} raw The settings before normalization (is Admin info set?).
   * @returns {object} The settings to apply.
   */
  _simplified(normalized, raw) {
    if (this.config.simplified !== true) return normalized;
    return applySimplifiedDataSettings(normalized, { adminInfoSaved: hasAdminInfoSetting(raw) });
  }

  /** Load and apply the host's persisted configuration, when not already embedded at bootstrap. */
  async _loadInitialPreferences() {
    if (
      !this.config.loadPreferencesOnInit ||
      typeof this.host.loadPreferences !== "function"
    )
      return;
    try {
      const saved = await this.host.loadPreferences();
      if (!saved) return;
      const normalized = normalizeDataConfigurationSettings(saved);
      if (
        String(this.config.runtimeMode || "").toLowerCase() === "main" &&
        saved?.options?.nativeControls?.search == null
      ) {
        normalized.options.nativeControls.search = false;
      }
      this._setConfiguration(this._simplified(normalized, saved));
    } catch (error) {
      this.dispatch("heurist-data-error", {
        error,
        operation: "load-preferences",
      });
    }
  }

  /** Load and activate a persisted Query Source by ID (internal; not exposed on the public API). */
  async setQuerySource(querySourceId, options = {}) {
    this._setCollectionView(null);
    this.dataSource = cloneValue(options.dataSource);
    this.sourceTitle = text(options.title ?? this.dataSource?.title);
    this._resetActiveLoad({ type: "source", querySourceId, options });
    const result = await this._loadOrEmpty("source", {
      limit: this.config.engineOptions?.pageLength,
      querySourceId,
      ...options,
    });
    this.querySource = result.querySource;
    return this._applyResult(result);
  }

  /** Load and activate a transient Filtered Result query. */
  async setQuery(query, options = {}) {
    if (query == null || query === "") return this.clearData();
    if (options.dataSource) this.dataSource = cloneValue(options.dataSource);
    else if (!options.preserveDataSource)
      this.dataSource = adHocDataSource(query, options.title);
    this.sourceTitle = text(options.title ?? this.dataSource?.title);
    if (options.rememberCurrentResults !== false) {
      this.currentResultsSource = { query, fields: options.fields || [] };
    }
    // Host search events keep Filtered Result up to date, but must not replace
    // a Query Source which the user deliberately selected.
    if (
      this.activeLoad?.type === "source" &&
      options.activateCurrentResults !== true
    ) {
      return this.getState();
    }
    this._setCollectionView(null);
    this._resetActiveLoad({ type: "query", query, options });
    const result = await this._loadOrEmpty("query", {
      limit: this.config.engineOptions?.pageLength,
      query,
      ...options,
    });
    this.querySource = result.querySource;
    return this._applyResult(result);
  }

  /**
   * Show or hide a loading indicator for the active DataSource, called by
   * the host right before/after its setDataSource() call. Drives the same
   * indicator the active engine already shows for its own internal
   * page/filter requests.
   *
   * @param {boolean} loading Whether a load is in progress.
   * @returns {void}
   */
  setLoading(loading) {
    this.engine.setLoading?.(Boolean(loading));
  }

  /**
   * Apply Explorer's complete normalized DataSource without losing identity.
   * A different DataSource hides the expansion-level pane and resets its level;
   * a new request of the same one (e.g. a parameterized search) keeps it (U7).
   */
  async setDataSource(dataSource, options = {}) {
    const request = dataSource?.request || {};
    const fields = dataSource?.presentation?.data?.fields;
    if (this.expansion) {
      // another Query Source / Saved Filter, another record type, or the rules
      // removed (QSE Clear) reset and hide expansion; a Filter Form submit keeps it
      const same = sameExpansionContext(this.collectionView?.dataSource ?? this.dataSource, dataSource);
      if (!same && this.expansion.active) await this.expansion.setActive(false);
      await this.expansion.setRules(request.rules, { reset: !same, reload: false });
      // the control panel closes its expansion section too
      if (!same) this.dispatch("heurist-data-expansion-reset", {});
    }
    return this.setQuery(request.q ?? dataSource?.query, {
      ...options,
      dataSource,
      title: dataSource?.title,
      fields: Array.isArray(fields) ? fields : options.fields,
      activateCurrentResults: true,
    });
  }

  /** Run a generation-guarded, abortable load through the loader registry, dispatching loading/error events. */
  async _load(type, request) {
    const generation = ++this.requestGeneration;
    // A plain string reason (rather than a named AbortError) makes the
    // signal's own consumers (fetch, and our own AbortError checks) reject
    // with that bare string per the AbortController spec - losing `.name`
    // and defeating every downstream "was this just superseded?" check.
    this.abortController?.abort(abortError("Superseded data request"));
    this.abortController = new AbortController();
    const controller = this.abortController;
    this.dispatch("heurist-data-loading", { type, request });
    try {
      const result = await this.loaders.load(type, {
        ...request,
        // the list's Sort (simplified interface) unless the engine sorts itself (Table columns)
        sort: request.sort ?? this.listSort ?? undefined,
        includeQuerySourceFields: this.config.engine !== "recordlist",
        // IMPORTANT: presentation-only virtual fields are fetched but are not
        // inserted into the user's persisted Query Source fieldset.
        additionalFields: this._presentationFields(),
        signal: controller.signal,
      });
      if (generation !== this.requestGeneration) {
        throw abortError("Superseded data request");
      }
      return result;
    } catch (error) {
      if (!controller.signal.aborted && error?.name !== "AbortError") {
        this.dispatch("heurist-data-error", { error, operation: type });
      }
      throw error;
    }
  }

  /**
   * Load a new main result; when the request fails (not when it is superseded) the
   * previous records are removed and the list shows its "Empty result message"
   * instead of keeping the last result (2026-10-17). The error is still reported.
   *
   * @private
   * @param {'query'|'source'} type Loader type.
   * @param {object} request Load request.
   * @returns {Promise<object>} Load result.
   */
  async _loadOrEmpty(type, request) {
    const generation = this.requestGeneration + 1;
    this.resultLoaded = false;
    try {
      return await this._load(type, request);
    } catch (error) {
      if (error?.name !== "AbortError" && generation === this.requestGeneration) {
        this.recordsTotal = 0;
        this.response = { records: [], meta: {}, pagination: { total: 0, offset: 0, limit: 0 } };
        await this.engine.setData({
          querySource: this.querySource,
          records: [],
          meta: {},
          pagination: this.response.pagination,
        });
      }
      throw error;
    }
  }

  /** Extra fields fetched for presentation only, never added to the user's persisted fieldset. */
  _presentationFields() {
    return [
      "rec_OwnerName",
      "rec_ThumbnailURL",
      "rec_Bookmarked",
      "rec_NonOwnerVisibility",
    ];
  }

  /** Apply a load result to the engine and dispatch `heurist-data-loaded`. */
  async _applyResult(result) {
    this.resultLoaded = true;
    this.response = result.response;
    this.recordsTotal = Number(result.response.pagination?.total) || 0;
    this.activeLoad?.totals?.set(filterKey(this.activeLoad.options?.filter), this.recordsTotal);
    await this.engine.setData({
      querySource: result.querySource,
      records: result.response.records || [],
      meta: result.response.meta || {},
      pagination: result.response.pagination || {},
    });
    this.dispatch("heurist-data-loaded", {
      querySource: result.querySource.toJSON(),
      dataSource: cloneValue(this.dataSource),
      title: this.sourceTitle,
      pagination: result.response.pagination || {},
    });
    await this._syncDataSourceActions();
    // a new main result is a new level 0; the main list does not wait for it
    void this.expansion?.reload();
    return this.getState();
  }

  /**
   * Apply changed expansion rules of the active DataSource without reloading the main list.
   *
   * @param {Array<object>} rules Expansion rules.
   * @returns {Promise<void>}
   */
  async setDataSourceRules(rules) {
    // also the dataset behind a shown collection
    for (const source of [this.dataSource, this.collectionView?.dataSource]) {
      if (!source) continue;
      source.request ||= {};
      source.request.rules = cloneValue(Array.isArray(rules) ? rules : []);
    }
    await this.expansion?.setRules(rules);
  }

  /** Whether the host lets this user edit the DataSource's expansion rules. */
  canEditRules() {
    return this.host.supportsRulesEditing?.() === true;
  }

  /**
   * Open the host's Expansion rules dialog; the host applies the result back
   * through `setDataSourceRules`.
   *
   * @returns {Promise<Array<object>|null>} New rules, or `null` when cancelled or unavailable.
   */
  async editRules() {
    if (!this.canEditRules()) return null;
    return (await this.host.editRules()) ?? null;
  }

  /**
   * Open the host's Column fields dialog for the current DataSource (Table view, plan 21a §8); the host applies the
   * new columns through `setDataSource`.
   *
   * @returns {Promise<boolean>} Whether something was changed or saved.
   */
  async editSourceFields() {
    if (!this.host.supportsSourceFieldsEditing?.()) return false;
    return this.host.editSourceFields();
  }

  /** Whether the host lets this view grow the rules (Quick and Smart expansion; also on a published page). */
  canExpandRules() {
    return this.host.supportsRulesExpansion?.() === true || this.canEditRules();
  }

  /** Whether quick expansion can add a step (some branch is shorter than the limit). */
  canQuickExpand() {
    return this.canExpandRules() && appendQuickStep(this.expansion?.rules || []) !== null;
  }

  /**
   * Quick expansion: add one "any pointer or relationship" step to every rule
   * branch, save the rules into the DataSource (through the host) and show the
   * new deepest level.
   *
   * @returns {Promise<boolean>} Whether the rules changed.
   */
  async quickExpand() {
    if (!this.canQuickExpand()) return false;
    const rules = appendQuickStep(this.expansion.rules);
    await this.host.updateRules(rules);
    await this.expansion.setActive(true);
    await this.expansion.setLevel(this.expansion.maxDepth());
    return true;
  }

  /**
   * Smart expansion, first part: the record types the next quick-expansion step
   * would reach from the main result (any pointer or relationship from the end of
   * every rule branch), with their record counts. Nothing changes yet.
   *
   * @param {{signal?: AbortSignal}} [options]
   * @returns {Promise<Array<{id: number, label: string, count: number}>|null>} Record types by
   *          count, or `null` when no rule branch can grow.
   */
  async smartExpansionTypes({ signal } = {}) {
    if (!this.canQuickExpand() || !this.providers.recordDataProvider?.rectypes) return null;
    const query = quickStepReachQuery(this.getState().query, this.expansion.rules);
    if (!query) return null;
    const summary = await this.providers.recordDataProvider.rectypes({ query, signal });
    const counts = summary.rectypes
      .map((row) => ({ id: Number(row.rec_RecTypeID), count: Number(row.count) || 0 }))
      .filter((row) => Number.isInteger(row.id) && row.id > 0);
    const names = await this.providers.recordView?.vocabularyProvider?.getRecordTypeNames?.(counts.map((row) => row.id), { signal })
      .catch((error) => { if (error?.name === "AbortError") throw error; return new Map(); }) || new Map();
    return counts
      .map((row) => ({ ...row, label: names.get(row.id) || `${$HR("Record type")} ${row.id}` }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }

  /**
   * Smart expansion, second part: add one step reaching only the chosen record
   * types to every rule branch, save the rules through the host and show the new
   * deepest level (as quick expansion).
   *
   * @param {Array<number>} types Record types chosen from `smartExpansionTypes()`.
   * @returns {Promise<boolean>} Whether the rules changed.
   */
  async smartExpand(types) {
    if (!this.canQuickExpand() || !types?.length) return false;
    const rules = appendQuickStep(this.expansion.rules, undefined, { types });
    if (!rules) return false;
    await this.host.updateRules(rules);
    await this.expansion.setActive(true);
    await this.expansion.setLevel(this.expansion.maxDepth());
    return true;
  }

  /** Set the active load descriptor and dispatch a pending `heurist-data-source-changed` event. */
  _resetActiveLoad(activeLoad) {
    // totals already counted for this source, per page filter: paging does not count again
    this.activeLoad = { ...activeLoad, totals: new Map() };
    this.recordsTotal = null;
    this.dispatch("heurist-data-source-changed", {
      source: activeLoad.type,
      pending: true,
    });
  }

  /** Load one page of the active source, requested by the engine's pagination/sort/filter controls. */
  async _loadPage({ offset, limit, sort, filter } = {}) {
    if (!this.activeLoad) throw new Error("No Query Source is active");
    // the page size chosen in the list or table: also for the next results and the other views
    if (Number(limit) > 0 && this.config.engineOptions) this.config.engineOptions.pageLength = Number(limit);
    this.activeLoad.filter = filter ?? null;
    const request = {
      ...this.activeLoad.options,
      offset,
      limit,
      sort,
      filter,
    };
    if (this.activeLoad.type === "source")
      request.querySourceId = this.activeLoad.querySourceId;
    else request.query = this.activeLoad.query;
    // another page or sort of a counted query and filter: no count query on the server
    const totals = this.activeLoad.totals;
    const key = filterKey(filter);
    const known = totals?.get(key);
    if (known != null) request.countTotal = false;
    const result = await this._load(this.activeLoad.type, request);
    const reported = Number(result.response.pagination?.total);
    const filteredTotal = Number.isFinite(reported) && reported >= 0 ? reported : (known ?? 0);
    totals?.set(key, filteredTotal);
    if (result.response.pagination) result.response.pagination.total = filteredTotal;
    if (filter == null || filter === "") this.recordsTotal = filteredTotal;
    this.response = result.response;
    return {
      querySource: result.querySource,
      records: result.response.records || [],
      meta: result.response.meta || {},
      recordsTotal: this.recordsTotal ?? filteredTotal,
      recordsFiltered: filteredTotal,
    };
  }

  /**
   * Load the shown page of the active result again and count it again (plan 42). Page, sort, filter, selection and
   * view stay.
   *
   * @returns {Promise<object>} The state afterwards.
   */
  async refresh() {
    if (!this.activeLoad) return this.getState();
    // the result failed or was stopped: there is no page to keep
    if (this.resultLoaded === false) {
      const { type, query, querySourceId, options } = this.activeLoad;
      return type === "source" ? this.setQuerySource(querySourceId, options) : this.setQuery(query, options);
    }
    this.activeLoad.totals = new Map();
    await this.engine.refresh?.();
    this.dispatch("heurist-data-loaded", {
      querySource: this.querySource?.toJSON?.() ?? null,
      dataSource: cloneValue(this.dataSource),
      title: this.sourceTitle,
      pagination: this.response?.pagination || {},
    });
    void this.expansion?.refresh();
    return this.getState();
  }

  /**
   * The records of the DataSource were changed, or it was run again (plan 42): the shown page again, or the result
   * instead of the collection.
   *
   * @returns {Promise<object>} The state afterwards.
   */
  async refreshResult() {
    return this.collectionView ? this._restoreDataset() : this.refresh();
  }

  /**
   * Records were changed in an editor: the shown ones are read and drawn again in their place, also when they do not
   * match the query any more (plan 42). Nothing is requested when none of them is shown.
   *
   * @param {number[]} recordIds Changed records.
   * @param {{result?: boolean}} [options] `result: false`: the result is loaded apart, nothing to do here.
   * @returns {Promise<number[]>} Those this module shows.
   */
  async refreshRecords(recordIds, { result: own = true } = {}) {
    if (!own) return [];
    return this._refreshShown(normalizeIds(recordIds));
  }

  /** The request of refreshRecords(). */
  async _refreshShown(ids) {
    const shown = this.shownRecords(ids);
    const main = new Set((this.response?.records || []).map((record) => Number(record.rec_ID)));
    const own = shown.filter((id) => main.has(id));
    const load = this.activeLoad;
    if (own.length && load) {
      const result = await this.loaders.load("query", {
        query: [{ ids: own.join(",") }],
        // the columns of the shown result
        fields: this.querySource?.fields || load.options?.fields || [],
        limit: own.length,
        offset: 0,
        countTotal: false,
        includeQuerySourceFields: this.config.engine !== "recordlist",
        additionalFields: this._presentationFields(),
      });
      // not when another result came meanwhile
      if (load === this.activeLoad && this.response) {
        const fresh = new Map((result.response.records || []).map((record) => [Number(record.rec_ID), record]));
        this.response.records = (this.response.records || []).map((record) => fresh.get(Number(record.rec_ID)) || record);
        this.engine.updateRecords?.([...fresh.values()]);
      }
    }
    await this.expansion?.refresh(ids);
    return shown;
  }

  /**
   * @param {number[]} recordIds Record ids.
   * @param {{levels?: boolean}} [options] `levels: false`: only the page of the result (none while the collection is shown).
   * @returns {number[]} Those on the shown page or in a shown expansion level.
   */
  shownRecords(recordIds, { levels = true } = {}) {
    if (!levels && this.collectionView) return [];
    const ids = normalizeIds(recordIds);
    const shown = new Set((this.response?.records || []).map((record) => Number(record.rec_ID)));
    if (levels) for (const id of this.expansion?.shownRecords(ids) || []) shown.add(id);
    return ids.filter((id) => shown.has(id));
  }

  /** Replace the selected record IDs and synchronize the rendering engine. */
  async setSelection(recordIds, options = {}) {
    this.selection = normalizeIds(recordIds);
    await this.engine.setSelection(this.selection, options);
    this.expansion?.selectionChanged();
    return [...this.selection];
  }

  /** Clear the current record selection. */
  async clearSelection() {
    return this.setSelection([]);
  }

  /** Abort active loading and clear the rendered data state. */
  async clearData() {
    this.requestGeneration += 1;
    this.abortController?.abort(abortError("Data cleared"));
    this._setCollectionView(null);
    this.querySource = null;
    this.activeLoad = null;
    this.dataSource = null;
    this.sourceTitle = "";
    this.recordsTotal = null;
    this.response = {
      records: [],
      meta: {},
      pagination: { total: 0, offset: 0, limit: 0 },
    };
    this.selection = [];
    await this.engine.setData({
      querySource: null,
      records: [],
      meta: {},
      pagination: this.response.pagination,
    });
    this.dispatch("heurist-data-loaded", {
      querySource: null,
      dataSource: null,
      title: null,
      pagination: this.response.pagination,
    });
    await this._syncDataSourceActions();
    void this.expansion?.reload();
    return this.getState();
  }

  /** Apply a selection reported by the engine and dispatch the public selection-changed event. */
  _selectionFromEngine(recordIds) {
    this.selection = normalizeIds(recordIds);
    this.dispatch("heurist-data-selection-changed", {
      recordIds: [...this.selection],
    });
    this.expansion?.selectionChanged();
  }

  /**
   * Request record editing through the host or dispatch a host event.
   *
   * @param {number|string} recordId Record ID.
   * @param {{pageIds?: number[]}} [options] Ordered ids of the list page (the editor steps through them).
   * @returns {Promise<*>}
   */
  async requestEditRecord(recordId, { pageIds = null } = {}) {
    if (this.host.supportsEditing()) return this.host.editRecord(recordId, { pageIds });
    this.dispatch("heurist-data-edit-record-requested", {
      recordId: Number(recordId),
    });
    return null;
  }

  /**
   * Show a record in the module's popup (a record's "i" action), in the configured
   * Popup template mode. Without the providers the popup needs, the host viewer
   * (or the `heurist-data-view-record-requested` event) is used instead.
   *
   * @param {number|string} recordId Record ID.
   * @param {?HTMLElement} [anchor] Clicked action, the popup is placed beside it.
   * @returns {Promise<*>}
   */
  async requestViewRecord(recordId, anchor = null) {
    if (this.providers.recordView || this.providers.recordContent) {
      this.recordPopup ??= new DataRecordPopup({
        recordViewLoader: this.providers.recordView || null,
        recordContent: this.providers.recordContent || null,
        baseUrl: this.providers.heuristBaseUrl || this.config.engineOptions?.baseUrl || null,
        database: this.config.database,
        // same condition as the row pen: "Enable edit" and a host that can edit
        canEditRecords: () => this._engineOptions().interaction?.editEnabled === true,
        editRecord: (id) => this.requestEditRecord(id),
        limits: this.config.recordLimits,
      });
      return this.recordPopup.open({ recordId, anchor, mode: this.config.engineOptions?.popupTemplate });
    }
    if (this.host.supportsViewing?.()) return this.host.viewRecord(recordId);
    this.dispatch("heurist-data-view-record-requested", {
      recordId: Number(recordId),
    });
    return null;
  }

  /**
   * Add or remove one record from the host's persistent collection.
   *
   * @param {number|string} recordId Record ID to add or remove.
   * @param {boolean} collected `true` to add the record, `false` to remove it.
   * @returns {Promise<boolean>} True when the collection was updated.
   * @throws {Error} When the host doesn't support persistent collections.
   */
  async setRecordCollected(recordId, collected) {
    const id = Number(recordId);
    if (!Number.isInteger(id) || id < 1) return false;
    if (!this.config.engineOptions?.interaction?.persistentSelectionEnabled)
      return false;
    if (!this.host.supportsCollection?.())
      throw new Error("Persistent collection is unavailable from this host");
    // The host returns its canonical validated collection. Do not re-scan it.
    await this._applyCollection(await (collected
      ? this.host.addToCollection(id)
      : this.host.removeFromCollection(id)));
    return true;
  }

  /**
   * Save the selected records, or the collection, as a new Query Source: the host's Quick editor with the IDs in
   * its query (Explorer, 2026-12-14).
   *
   * @param {'selection'|'collection'} kind Which records.
   * @param {Array<number|string>} [ids] Records given by the engine (default: the selection / the collection).
   * @returns {Promise<{saved: boolean, recordId: number|null}|false>} The host's result; false when nothing to save
   *          or the host can not.
   */
  async requestSaveSelection(kind, ids = null) {
    if (!this.host.supportsSaveSelection?.()) return false;
    const collection = kind === "collection";
    const list = normalizeIds(ids ?? (collection ? this.collection : this.selection));
    if (!list.length) return false;
    const title = `${$HR(collection ? "My collection" : "Selected records")} (${list.length})`;
    try {
      return await this.host.saveSelectionAsSource(list, { title });
    } catch (error) {
      this.dispatch("heurist-data-error", { error, operation: "save-selection" });
      return false;
    }
  }

  /**
   * Apply a bulk action to the host's persistent collection. `show` shows the collection instead of the current
   * dataset; again, or when the collection gets empty: the current dataset (2026-12-18).
   *
   * @param {'add'|'remove'|'clear'|'show'} action Action to perform.
   * @param {Array<number|string>} [recordIds] Record IDs the action applies to; ignored by `clear` and `show`.
   * @returns {Promise<boolean|object>} True/false for add/remove/clear, or the result of `show` loading the collection as a query.
   */
  async applyCollectionAction(action, recordIds = []) {
    if (
      !this.config.engineOptions?.interaction?.persistentSelectionEnabled ||
      !this.host.supportsCollection?.()
    )
      return false;
    const ids = normalizeIds(recordIds);
    if (action === "add")
      await this._applyCollection(await this.host.addToCollection(ids));
    else if (action === "remove")
      await this._applyCollection(await this.host.removeFromCollection(ids));
    else if (action === "clear")
      await this._applyCollection(await this.host.removeFromCollection(this.collection));
    else if (action === "show") {
      if (this.collectionView) return this._restoreDataset();
      // nothing to show in an empty collection: the current result stays
      if (!this.collection.length) return false;
      return this._showCollection({
        load: this.activeLoad,
        dataSource: this.dataSource,
        title: this.sourceTitle,
        currentResultsSource: this.currentResultsSource,
        fields: this.querySource?.fields || this.currentResultsSource?.fields || [],
      });
    } else return false;
    return true;
  }

  /**
   * Load the collection instead of the dataset.
   *
   * @private
   * @param {object} view The dataset to return to, see `collectionView`.
   * @returns {Promise<object>} State of the module.
   */
  _showCollection(view) {
    const loading = this.setQuery(
      { ids: [...this.collection] },
      { fields: view.fields, activateCurrentResults: true, rememberCurrentResults: true },
    );
    // setQuery (any new result) ends the mode: set after it has started
    this._setCollectionView({ ...view, key: collectionKey(this.collection) });
    return loading;
  }

  /**
   * Show the dataset that was shown before "Show collection".
   *
   * @private
   * @returns {Promise<object>} State of the module.
   */
  _restoreDataset() {
    const { load, dataSource, title, currentResultsSource } = this.collectionView;
    if (!load) return this.clearData();
    const options = { ...load.options, dataSource, title };
    const loading = load.type === "source"
      ? this.setQuerySource(load.querySourceId, options)
      : this.setQuery(load.query, { ...options, activateCurrentResults: true });
    this.currentResultsSource = currentResultsSource;
    return loading;
  }

  /** @private Set or end (null) the "Show collection" mode and its check mark in the engine. */
  _setCollectionView(view) {
    if (!view && !this.collectionView) return;
    this.collectionView = view;
    this.engine.setCollectionShown?.(Boolean(view));
  }

  /**
   * Take the host's changed collection. While it is shown: load it again, or return to the dataset when it is empty.
   *
   * @private
   * @param {Array<number>} ids The collection.
   * @returns {Promise<void>}
   */
  async _applyCollection(ids) {
    this.collection = ids;
    await this.engine.setCollection?.(ids);
    const view = this.collectionView;
    // our own change comes twice (also from the subscription): the second time nothing differs
    if (!view || view.key === collectionKey(this.collection)) return;
    try {
      await (this.collection.length ? this._showCollection(view) : this._restoreDataset());
    } catch (error) {
      // reported by _load; superseded by a newer change or result
      if (error?.name !== "AbortError") throw error;
    }
  }

  /**
   * Load deferred record presentation content: server HTML for a template (or
   * the legacy standard view), or - for the Built-in Extended view - the shared
   * record renderer's full view, one element per record.
   *
   * @param {{records?: Array<object>, template?: string, signal?: AbortSignal}} [request]
   * @returns {Promise<Map<number, string|HTMLElement>|null>} Content by record ID.
   */
  async requestRecordContent(request = {}) {
    if (request.template === "builtin") return this.renderBuiltinRecords(request);
    return this.providers.recordContent?.load?.(request) ?? null;
  }

  /**
   * Render records with the shared record renderer (the RecordView "builtin"
   * view, without tags and incoming links): one batch request for the records.
   *
   * @param {{records?: Array<object>, signal?: AbortSignal}} request
   * @returns {Promise<Map<number, HTMLElement>>} Rendered record views by record ID.
   */
  async renderBuiltinRecords({ records = [], signal } = {}) {
    const loader = this.providers.recordView;
    if (!loader?.loadMany) return new Map();
    const loaded = await loader.loadMany(records.map((record) => record?.rec_ID), { signal });
    const result = new Map();
    for (const [id, data] of loaded) {
      const container = document.createElement("div");
      container.className = "heurist-data-record-view";
      new RecordViewRenderer({
        container,
        baseUrl: this.providers.heuristBaseUrl || this.config.engineOptions?.baseUrl || null,
        database: this.config.database,
        limits: this.config.recordLimits,
      }).showBuiltin(data.record, {
        sections: data.sections,
        recordTypeName: data.recordTypeName,
        onNavigate: (recordId) => void this.requestViewRecord(recordId),
      });
      result.set(id, container);
    }
    return result;
  }

  /** Return the current engine-neutral application state. */
  getState() {
    const engineState = this.engine.getState?.() || {};
    return {
      querySourceId: this.querySource?.id ?? null,
      query: this.querySource?.source?.query ?? null,
      dataSource: cloneValue(this.dataSource),
      title: this.sourceTitle || null,
      sourceType: this.activeLoad?.type ?? null,
      selection: [...this.selection],
      pagination: engineState.pagination || this.response?.pagination || null,
      ...(engineState.viewMode ? { viewMode: engineState.viewMode } : {}),
    };
  }

  /**
   * Return the host's optional capability flags.
   *
   * @returns {object} Capability flags, or `{}` when the host declares none.
   */
  getCapabilities() {
    return this.host.getCapabilities?.() || {};
  }

  /**
   * Show data (plan 27l1 §3.4): send the DataSource of the main list to the host (a website page gives it to the
   * modules that take their records from this one). Only with the host capability `pageDataset`.
   *
   * @returns {*} The host's result, or false without a DataSource or the capability.
   */
  showDataSource() {
    if (!this.dataSource || this.getCapabilities().pageDataset !== true) return false;
    return this.host.showDatasource(cloneValue(this.dataSource));
  }

  /** Whether this instance is running as Explorer's main data view, with workspace/source actions enabled. */
  _isExplorerMain() {
    const runtimeMain =
      String(this.config.runtimeMode || "").toLowerCase() === "main";
    const hostName = String(this.hostContext?.name || "").toLowerCase();
    return (
      runtimeMain &&
      hostName === "heurist-explorer" &&
      this.host.supportsExplorerDataSources?.() === true
    );
  }

  /**
   * Perform a datasource-related action requested by the engine's source-actions UI
   * (Explorer-main only): toggling workspace membership, or saving as a filter/source.
   *
   * @param {'workspace'|'save-filter'|'save-source'} action Action to perform.
   * @returns {Promise<boolean|*>} For `workspace`, the new membership state; otherwise the host action's result, or `false` when unavailable.
   */
  async requestDataSourceAction(action) {
    if (!this._isExplorerMain() || !this.dataSource) return false;
    if (action === "workspace") {
      const inWorkspace = await this.host.isDataSourceInWorkspace(this.dataSource);
      if (inWorkspace)
        await this.host.removeDataSourceFromWorkspace(this.dataSource);
      else {
        const entry = await this.host.addDataSourceToWorkspace(this.dataSource, {
          title: this.sourceTitle,
        });
        // not added: "Selected" is full (Explorer shows a message)
        if (entry === null) return false;
      }
      await this._syncDataSourceActions();
      return !inWorkspace;
    }
    if (action === "save-filter")
      return this.host.saveDatasourceAsFilter(this.dataSource);
    if (action === "save-source")
      return this.host.saveDatasourceAsSource(
        this._dataSourceWithPresentation(),
        { module: "data" },
      );
    return false;
  }

  /** Clone the active datasource with its current field selection attached as `presentation.data.fields`. */
  _dataSourceWithPresentation() {
    const source = cloneValue(this.dataSource);
    if (!source) return null;
    source.presentation ||= {};
    source.presentation.data = {
      ...(source.presentation.data || {}),
      fields: [
        ...(this.querySource?.fields || this.currentResultsSource?.fields || []),
      ],
    };
    return source;
  }

  /** Refresh the engine's source-actions UI (enabled/workspace state) from current Explorer-main status. */
  async _syncDataSourceActions() {
    const enabled = this._isExplorerMain() && Boolean(this.dataSource);
    const inWorkspace = enabled
      ? await Promise.resolve(
          this.host.isDataSourceInWorkspace?.(this.dataSource),
        ).catch(() => false)
      : false;
    // the host says itself whether this module shows its current DataSource
    const fieldsEditable = Boolean(this.dataSource) && this.host.supportsSourceFieldsEditing?.() === true;
    await this.engine.setDataSourceActions?.({ enabled, inWorkspace, fieldsEditable });
  }

  /**
   * Ask the host to edit the field selection for the active Query Source (or Filtered Result).
   *
   * For a Filtered Result (no Query Source id), the returned field list is applied immediately
   * and remembered as the current-results field selection.
   *
   * @returns {Promise<*>} The host's `editFieldset` result, or `null` when the host doesn't support it
   *   (a `heurist-data-pick-fields-requested` event is dispatched instead).
   */
  async requestPickFields() {
    if (typeof this.host.editFieldset === "function") {
      const result = await this.host.editFieldset({
        querySource: this.querySource?.toJSON?.() || null,
      });
      if (this.querySource?.id == null) {
        const fields = Array.isArray(result)
          ? result
          : (result?.fields ?? result?.value?.fields);
        if (Array.isArray(fields)) {
          const currentQuery = this.querySource?.source?.query ?? null;
          this.currentResultsSource = {
            ...(this.currentResultsSource || {}),
            query: currentQuery,
            fields,
          };
          if (currentQuery)
            await this.setQuery(currentQuery, {
              fields,
              activateCurrentResults: true,
              rememberCurrentResults: true,
            });
        }
      }
      return result;
    }
    this.dispatch("heurist-data-pick-fields-requested", {
      querySource: this.querySource?.toJSON?.() || null,
    });
    return null;
  }

  /**
   * Resize the rendering engine.
   *
   * @returns {*} Result of the engine's resize call.
   */
  resize() {
    return this.engine.resize();
  }

  /**
   * Apply a new persisted configuration, replacing the rendering engine when it changed.
   *
   * @param {object} settings Raw persisted-configuration settings; normalized before applying.
   * @returns {Promise<object>} The normalized, applied settings.
   */
  async applyConfiguration(settings) {
    const normalized = this._simplified(normalizeDataConfigurationSettings(settings), settings);
    const previousEngine = this.engineName;
    this._setConfiguration(normalized);
    if (this.config.engine !== previousEngine) {
      await this._replaceEngine();
      await this.expansion?.applyConfiguration();
      this.dispatch("heurist-data-configuration-changed", {
        options: normalized.options,
        config: normalized.config,
      });
      return normalized;
    }
    await this._configureCollection();
    await this.engine.applyConfiguration?.(this._engineOptions());
    await this.expansion?.applyConfiguration();
    this.dispatch("heurist-data-configuration-changed", {
      options: normalized.options,
      config: normalized.config,
    });
    return normalized;
  }

  /** Apply a normalized configuration to `this.config` (persisted settings, UI flags, engine options). */
  _setConfiguration(normalized) {
    // the configured page size is the initial one: the size chosen in the list or table stays until the option
    // itself is changed (2026-12-18)
    const pageSize = normalized.config.defaults.pageSize;
    const sameOption = this.config.persistedSettings?.config?.defaults?.pageSize === pageSize;
    const pageLength = (sameOption && this.config.engineOptions?.pageLength) || pageSize;
    this.config.persistedSettings = normalized;
    this.config.ui = normalized.options.ui;
    this.config.engine = normalized.config.defaults.engine;
    this.config.engineOptions = {
      ...this.config.engineOptions,
      ...normalized.config.defaults,
      controls: normalized.options.nativeControls,
      interaction: normalized.options.interaction,
      pageLength,
    };
  }

  /**
   * The lists load records without the column fields: before the Table is shown, load the current page again with
   * them and their definitions (titles, types). A page found by the search of the list becomes the first page of the
   * whole result, as the search box of the Table is empty.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _loadTableFields() {
    if (!this.activeLoad || !this.querySource?.fields?.length) return;
    const filtered = Boolean(this.activeLoad.filter);
    this.engine.setLoading?.(true);
    try {
      await this._loadPage({
        offset: filtered ? 0 : Number(this.response?.pagination?.offset) || 0,
        limit: this.config.engineOptions?.pageLength,
      });
    } catch {
      // reported by _load, or superseded by a newer result: the Table shows what there is
    } finally {
      this.engine.setLoading?.(false);
    }
  }

  /** Destroy the current engine and initialize the newly configured one, re-applying live state. */
  async _replaceEngine() {
    if (typeof this.engineFactory !== "function") {
      throw new Error("Data engine factory is unavailable");
    }
    if (this.config.engine === "datatables") await this._loadTableFields();
    await this.engine.destroy();
    this.engine = await this.engineFactory(this.config.engine);
    this.engineName = this.config.engine;
    await this.engine.initialize(this._engineContext());
    this.engine.setCollectionShown?.(Boolean(this.collectionView));
    await this._configureCollection();
    await this.engine.setData({
      querySource: this.querySource,
      records: this.response?.records || [],
      meta: this.response?.meta || {},
      pagination: this.response?.pagination || {
        total: 0,
        offset: 0,
        limit: 0,
      },
    });
    await this.engine.setSelection(this.selection);
    await this._syncDataSourceActions();
  }

  /**
   * Dispatch a public event carrying the given detail payload.
   *
   * @param {string} name Event type.
   * @param {object} detail Event detail payload.
   * @returns {void}
   */
  dispatch(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }

  /** (Re-)subscribe to the host's persistent collection, or clear it when unsupported/disabled. */
  async _configureCollection() {
    const enabled =
      this.config.engineOptions?.interaction?.persistentSelectionEnabled ===
      true;
    this.unsubscribeCollection?.();
    this.unsubscribeCollection = null;
    if (!enabled || !this.host.supportsCollection?.()) {
      await this._applyCollection([]);
      return;
    }
    await this._applyCollection(await this.host.getCollection());
    this.unsubscribeCollection =
      this.host.subscribeCollection?.((ids) => {
        this._applyCollection(ids).catch(() => {});
      }) || null;
  }

  /**
   * Abort any in-flight load, tear down the engine, collection subscription, and host.
   *
   * @returns {Promise<void>} Resolves once teardown completes.
   */
  async destroy() {
    this.requestGeneration += 1;
    this.abortController?.abort(abortError("Application destroyed"));
    await this.expansion?.destroy();
    await this.engine.destroy();
    this.unsubscribeCollection?.();
    this.unsubscribeCollection = null;
    await this.host.destroy();
  }
}

/** Normalize a value into a de-duplicated array of positive integer IDs. */
function normalizeIds(values) {
  const seen = new Set();
  return (Array.isArray(values) ? values : values == null ? [] : [values])
    .map(Number)
    .filter(
      (id) => Number.isInteger(id) && id > 0 && !seen.has(id) && seen.add(id),
    );
}

/**
 * Whether two DataSources are the same saved source or filter (their request may
 * differ, e.g. after a parameterized search). Ad-hoc queries are never the same.
 */
function sameDataSource(a, b) {
  const left = a?.reference;
  const right = b?.reference;
  if (!left || !right || left.type === "query" || left.id == null) return false;
  return left.type === right.type && String(left.id) === String(right.id);
}

/**
 * Whether a new DataSource keeps the expansion (level pane and panel section).
 * It is reset by another saved Query Source or Saved Filter, a change of the
 * query's record type (in the QSE), or rules that were removed (QSE Clear);
 * a new query of the same source - e.g. a Filter Form submit - keeps it.
 *
 * @param {object|null} previous Current DataSource.
 * @param {object|null} next New DataSource.
 * @returns {boolean} Whether expansion is kept.
 */
export function sameExpansionContext(previous, next) {
  if (!previous || !next) return false;
  const saved = (reference) => ["source", "filter"].includes(reference?.type) && reference?.id != null;
  if (saved(previous.reference) || saved(next.reference)) {
    if (!sameDataSource(previous, next)) return false;
  }
  if (inferRecordTypeId(previous.request?.q) !== inferRecordTypeId(next.request?.q)) return false;
  const rules = (source) => (Array.isArray(source?.request?.rules) ? source.request.rules.length : 0);
  return !(rules(previous) > 0 && rules(next) === 0);
}

/** Build an ad-hoc query-type DataSource for a raw query and optional title. */
function adHocDataSource(query, title = null) {
  return {
    reference: { type: "query", id: null },
    title: text(title),
    request: { q: cloneValue(query) ?? query },
    presentation: {},
  };
}

/** Deep-clone a JSON-safe object value, passing scalars through unchanged. */
function cloneValue(value) {
  if (value == null || typeof value !== "object") return value ?? null;
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

/** Trim a value to text, returning `''` for `null`/`undefined`. */
function text(value) {
  return value == null ? "" : String(value).trim();
}

/** Build an `AbortError`-named Error, for cancellation paths that mimic `AbortController` semantics. */
function abortError(message) {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

/** Key of a page filter in the known totals: no filter is ''. */
function filterKey(filter) {
  return filter == null || filter === "" ? "" : JSON.stringify(filter);
}

/** Build the engine's initial page options from a persisted pagination offset. */
function initialPageOptions(pagination) {
  const offset = Math.max(0, Number(pagination?.offset) || 0);
  return offset ? { offset } : {};
}

/** @returns {string} The collection as one value, to see whether it changed. */
function collectionKey(ids) {
  return (ids || []).join(",");
}
