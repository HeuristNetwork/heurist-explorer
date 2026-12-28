/**
 * @file GraphApplication.js
 * @brief Coordinates graph loading, merging, selection, and rendering.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-graph
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { graphUiOptions, isGraphLayout, normalizeLayouts, startLayout } from "./graphLayouts.js";
import { GraphDocument } from "./GraphDocument.js";
import { buildGexf } from "./gexfWriter.js";
import { GraphExpansions } from './GraphExpansions.js';
import { QuerySource } from "#shared/data/QuerySource.js";
import { $HR } from "#shared/ui";
import { appendQuickStep, expansionLevelQuery, quickStepReachQuery } from "#shared/data/expansionRules.js";
import { normalizeGraphConfigurationSettings } from "../ui/config/graphConfigurationSchema.js";
import { RecordPopupContent, normalizePopupMode } from "#shared/recordview/RecordPopupContent.js";

/**
 * Default expansion limits (Graph configuration `limits` can override them):
 * source records per step, records reached by a step, growth factor of a step,
 * and the time of a step after which deeper levels wait for the user.
 */
const EXPANSION_GUARDS = { maxSeeds: 500, maxResults: 2000, maxGrowth: 20, slowMs: 5000 };

/** Coordinates graph loading, merging, selection, expansions, legend state, and rendering. */
export class GraphApplication extends EventTarget {
  /**
   * @param {object} options Application configuration.
   * @param {object} options.config Normalized Graph configuration; see `graphConfig.js`.
   * @param {object} options.provider Graph data provider (loads/merges query results into a `GraphDocument`).
   * @param {object} options.engine Rendering engine adapter.
   * @param {object} options.host Host adapter.
   * @param {object|null} [options.querySourceProvider] Loads persisted Query Source records.
   * @param {object|null} [options.recordContentProvider] Loads per-record popup content.
   * @param {object|null} [options.vocabularyProvider] Resolves field/relation-type/record-type display names.
   * @param {object|null} [options.recordViewLoader] Shared `RecordViewLoader` for the Built-in popup.
   * @param {string|null} [options.heuristBaseUrl] Heurist base URL, for record type icons and media in popups.
   */
  constructor({
    config,
    provider,
    engine,
    host,
    querySourceProvider = null,
    recordContentProvider = null,
    vocabularyProvider = null,
    recordViewLoader = null,
    heuristBaseUrl = null,
  }) {
    super();
    this.config = config;
    this.provider = provider;
    this.engine = engine;
    this.host = host;
    this.querySourceProvider = querySourceProvider;
    this.recordContentProvider = recordContentProvider;
    this.vocabularyProvider = vocabularyProvider;
    this.recordViewLoader = recordViewLoader;
    this.heuristBaseUrl = heuristBaseUrl;
    this.graph = null;
    this.ruleOverrides = new Map();
    this.expansionQueue = Promise.resolve();
    this.expansions = null;
    // Human labels for edges, resolved from the API after every load:
    // `fields` keyed by detail-type dty_ID, `relationTypes` by relation-type
    // trm_ID. `relationTypeTrees` keeps each relation type's descendant tree
    // for the legend renderer. See VocabularyProvider.
    this.edgeLabels = { fields: new Map(), relationTypes: new Map() };
    this.relationTypeTrees = {};
    this.selection = normalizeIds(config.selection);
    this.abortController = null;
    this.generation = 0;
    // Legend state: record types and link groups the viewer has hidden.
    this.hiddenRecordTypes = new Set();
    this.hiddenLinks = new Set();
    this.hiddenRelationships = new Set();
    this.querySource = null;
    this.response = null;
    this.recordTypeNames = new Map();
    // Active load tracking, mirroring heurist-data's DataApplication: a
    // persisted Query Source "wins" against inbound Filtered Result queries until
    // the viewer explicitly reactivates Filtered Result.
    this.activeLoad = null;
    // The host-pushed DataSource currently active (main runtime only), and
    // whether the viewer has "stuck" it so a new inbound push is ignored.
    this.dataSource = null;
    this.pinned = false;
    // Whether an inbound host DataSource push (setDataSource()) is currently
    // loading. Only meaningful while unpinned - a pinned graph never reloads.
    this.loadingDataSource = false;
    this.currentResultsQuery =
      config.query == null || config.query === "" ? null : config.query;
    // DOM handles for the empty-result presentation. Set by initialize().
    this.canvasElement = null;
    this.messageElement = null;
  }

  /**
   * Initialize the host, load persisted preferences, initialize the rendering engine, and restore the initial view.
   *
   * @param {HTMLElement} container Element the rendering engine renders into.
   * @param {{messageElement?: HTMLElement|null}} [options] `messageElement` shown when the graph is empty.
   * @returns {Promise<GraphApplication>} This instance, once initialization completes.
   */
  async initialize(container, { messageElement = null } = {}) {
    this.canvasElement = container;
    this.messageElement = messageElement;
    await this.host?.initialize?.({ config: this.config });
    await this._loadInitialPreferences();
    await this.engine.initialize({
      container,
      options: this.config.engineOptions,
      onSelectionChange: (ids) => this.setSelection(ids, { fromEngine: true }),
      onPopupContentRequest: (request) => this.requestPopupContent(request),
      onPopupContent: (request) => this.createPopupContent(request),
    });
    this.restoring = true;
    try { await this.#restoreInitialView(); }
    finally { this.restoring = false; }
    return this;
  }

  /**
   * Reproduce a published (or host-seeded) view: activate the persisted Query Source
   * by id, or run the persisted query, then re-apply the saved base-scope
   * expansions and legend visibility. Matches heurist-data's publish/open cycle.
   */
  async #restoreInitialView() {
    let loaded = false;
    if (this.config.querySourceId) {
      try {
        await this.setQuerySource(this.config.querySourceId);
        loaded = true;
      } catch (error) {
        this.dispatch("heurist-graph-error", {
          error,
          operation: "restore-query-source",
        });
      }
    }
    if (!loaded && this.config.query != null && this.config.query !== "") {
      await this.load({ query: this.config.query });
      loaded = true;
    }
    if (!loaded) {
      this.#setEmptyState(true);
      return;
    }
    await this.#restoreExpansions(this.config.initialExpansions);
    // no saved level (a website page, a page without its current state)
    if (!Array.isArray(this.config.initialExpansions?.enabled)) await this.#expandWhole();
    await this.#restoreHiddenGroups(this.config.initialHidden);
  }

  /** Re-enable the published rules and drive the base scope to the saved depth. */
  async #restoreExpansions(saved) {
    if (!saved || !this.expansions) return;
    const key = this.config.querySourceId
      ? `querySource:${this.config.querySourceId}`
      : "current";
    if (Array.isArray(saved.rules) && saved.rules.length) {
      this.ruleOverrides.set(key, structuredClone(saved.rules));
      this.expansions.setRules(saved.rules);
    }
    const wrapped = this.expansions.rules || [];
    (Array.isArray(saved.enabled) ? saved.enabled : []).forEach((on, index) => {
      if (wrapped[index]) wrapped[index].enabled = on === true;
    });
    const depth = Math.max(0, Number(saved.depth) || 0);
    if (depth > 0) await this.setExpansionDepth(depth);
    else if (wrapped.some((rule) => rule.enabled)) await this.renderExpansions();
  }

  /**
   * A graph without the control panel (2026-12-18), or on a website page with *Expand to the deepest level*
   * (2026-12-24): it shows every rule to the deepest level. A level that can not be loaded (too many source records)
   * leaves the levels above it.
   */
  async #expandWhole() {
    const state = this.expansions;
    // a page of the website (runtimeMode `published` from PageRenderer)
    const website = ["website", "publish", "published"].includes(this.config.runtimeMode)
      && this.config.persistedSettings?.config?.defaults?.expandWhole !== false;
    if ((this.config.ui?.enabled !== false && !website) || !state?.rules.length) return;
    for (const rule of state.rules) rule.enabled = true;
    let problem = null;
    for (let depth = this.getExpansionState().maxDepth; depth > 0; depth -= 1) {
      // the growth / time warnings do not stop it: nobody can click Expand again
      this.expansionGuardHit = true;
      try {
        await this.setExpansionDepth(depth);
        // the whole graph in view once the new nodes have settled
        if (state === this.expansions) this.engine.rearrange?.(() => this.engine.fit());
        break;
      } catch (error) {
        if (error?.name === "AbortError" || state !== this.expansions) return;
        problem ||= error;
      }
    }
    if (problem) this.dispatch("heurist-graph-warning", { message: problem.message });
  }

  /** Restore hidden record types / link groups after the graph is on screen. */
  async #restoreHiddenGroups(saved) {
    if (!saved) return;
    for (const id of saved.recordTypes || [])
      this.hiddenRecordTypes.add(Number(id) || 0);
    for (const groupKey of saved.links || []) this.hiddenLinks.add(String(groupKey));
    for (const token of saved.relationships || [])
      this.hiddenRelationships.add(String(token));
    if (
      this.hiddenRecordTypes.size ||
      this.hiddenLinks.size ||
      this.hiddenRelationships.size
    )
      await this.#renderVisible();
  }

  /**
   * Load host-persisted settings before the engine's first render, matching
   * heurist-data's DataApplication. This only runs when the bootstrap didn't
   * already embed persisted settings (`config.loadPreferencesOnInit`), so a
   * host that inlines settings at bootstrap never pays for a redundant fetch.
   */
  async _loadInitialPreferences() {
    if (
      !this.config.loadPreferencesOnInit ||
      typeof this.host?.loadPreferences !== "function"
    )
      return;
    try {
      const saved = await this.host.loadPreferences();
      if (!saved) return;
      const normalized = normalizeGraphConfigurationSettings(saved);
      this.config.persistedSettings = normalized;
      this.config.ui = graphUiOptions(normalized.options.ui, this.config.runtimeMode);
      this.config.limits = {
        ...this.config.limits,
        maxNodes:
          Number(normalized.config.defaults.maxNodes) ||
          this.config.limits.maxNodes,
        maxEdges:
          Number(normalized.config.defaults.maxEdges) ||
          this.config.limits.maxEdges,
      };
      this.config.engineOptions = {
        ...this.config.engineOptions,
        gravity: normalized.config.defaults.gravity,
        layoutMode: startLayout(normalized),
        movement: normalized.config.defaults.movement,
        scaling: normalized.config.defaults.scaling,
        showNodeLabels: normalized.config.defaults.showNodeLabels,
        showEdgeLabels: normalized.config.defaults.showEdgeLabels,
        labelMaxLength: normalized.config.defaults.labelLength,
        popupDelay: normalized.config.defaults.popupDelay,
        popupTemplate: normalized.config.defaults.popupTemplate,
        selectionEnabled: normalized.options.interaction.selectionEnabled,
        popupEnabled: normalized.options.interaction.popupEnabled,
        nativeControls: normalized.options.nativeControls,
      };
    } catch (error) {
      this.dispatch("heurist-graph-error", { error, operation: "load-preferences" });
    }
  }

  /**
   * Load or merge a graph for a query.
   *
   * A plain (non-merge) call is ignored while a persisted Query Source is the
   * active source - matching heurist-data's `DataApplication.setQuery()` -
   * so a Filtered Result query the host pushes (a global search event, once
   * applied after the widget becomes visible) never clobbers a Query Source the
   * viewer deliberately selected. Internal callers that manage `this.activeLoad`
   * themselves (`setQuerySource`, `setDataSource`) pass `internal: true` to
   * bypass that guard.
   *
   * Whatever the outcome, the *remembered* Filtered Result query
   * (`this.currentResultsQuery`) is still updated first (matching
   * heurist-data's "host search events keep Current Results up to date"
   * comment), even one that arrived while a Query Source was on screen - not
   * a stale query from before the Query Source was selected. Pass
   * `remember: false` to skip that (restoring/loading a Query Source's own query
   * must never be remembered as a Filtered Result query).
   *
   * An explicit `null`/empty query always wins, even over an active Query Source -
   * it deactivates any Query Source and shows the empty-result message.
   */
  async load({
    query = this.config.query,
    links,
    merge = false,
    internal = false,
    remember = true,
  } = {}) {
    const normalizedQuery = query == null || query === "" ? null : query;

    if (normalizedQuery == null && !merge) {
      this.generation += 1;
      this.abortController?.abort(abortError("Graph cleared"));
      this.activeLoad = null;
      this.config.querySourceId = null;
      this.config.querySourceTitle = null;
      this.config.query = null;
      this.graph = new GraphDocument();
      this.expansions = null;
      this.querySource = null;
      this.response = null;
      await this.engine.setGraph(this.graph);
      await this.engine.setSelection(this.selection);
      this.#setEmptyState(true);
      this.dispatchEvent(
        new CustomEvent("heurist-graph-loaded", {
          detail: { graph: this.graph, total: 0 },
        }),
      );
      return this.getState();
    }

    if (!merge) {
      if (normalizedQuery != null && remember) {
        this.currentResultsQuery = normalizedQuery;
      }
      if (this.activeLoad?.type === "source" && !internal) return this.getState();
      if (!internal) {
        this.activeLoad = { type: "query", query: normalizedQuery };
        this.querySource = null;
      }
    }

    const generation = ++this.generation;
    // the main result: a rotating indicator in the main area instead of "No records"
    if (!merge) this.#setMainLoading(true);
    try {
      const state = await this.#loadResult({ normalizedQuery, links, merge, generation });
      if (merge || this.restoring || generation !== this.generation) return state;
      await this.#expandWhole();
      return this.getState();
    } finally {
      if (!merge && generation === this.generation) this.#setMainLoading(false);
    }
  }

  /**
   * The request and rendering part of `load()` (after the query is settled).
   *
   * @private
   * @param {{normalizedQuery: *, links: *, merge: boolean, generation: number}} request
   * @returns {Promise<object>} Updated application state.
   */
  async #loadResult({ normalizedQuery, links, merge, generation }) {
    // A plain string reason (rather than a named AbortError) makes the
    // signal's own consumers (fetch, and our own AbortError checks) reject
    // with that bare string per the AbortController spec - losing `.name`
    // and defeating every downstream "was this just superseded?" check.
    this.abortController?.abort(abortError("Superseded graph request"));
    this.abortController = new AbortController();

    // An incremental expansion never re-runs internal-edge discovery; the
    // initial graph and a Saved Filter default to discovering every edge
    // unless the caller (or the configured default) narrows it.
    const linkSelection = merge
      ? undefined
      : links ?? this.config.links ?? "all";
    if (!merge) {
      this.mainLinks = linkSelection;
      this.resultLoaded = false;
      this.requestedQuery = normalizedQuery;
    }
    const result = await this.provider.load({
      query: normalizedQuery,
      links: linkSelection,
      limits: this.config.limits,
      signal: this.abortController.signal,
    });
    if (generation !== this.generation)
      throw abortError("Superseded graph request");
    this.response = result;
    if (!merge) {
      this.edgeLabels = { fields: new Map(), relationTypes: new Map() };
      this.relationTypeTrees = {};
      this.recordTypeNames = new Map();
      this.hiddenLinks.clear();
      this.hiddenRelationships.clear();
      this.hiddenRecordTypes.clear();
    }
    this.graph =
      merge && this.graph ? this.graph.merge(result.graph) : result.graph;
    if (!merge) {
      this.expansions = new GraphExpansions(this.graph, this.getExpansionRules(), this.config.limits);
      const rules = this.getExpansionRules();
      if (rules.some(r => !r.name && r.query) && this.host?.describeRules) {
        try {
          const described = await this.host.describeRules(rules);
          if (generation !== this.generation) throw abortError('Graph changed');
          this.expansions.setRules(described);
        } catch (error) { if (error.name === 'AbortError') throw error; }
      }
    }
    this.config.query = normalizedQuery;
    if (!merge) this.resultLoaded = true;
    const visible = this.#filterGraph(this.graph);
    await (merge
      ? this.engine.mergeGraph(visible)
      : this.engine.setGraph(visible));
    await this.engine.setSelection(this.selection);
    // Reframing is requested via `setGraph()` itself (never for an incremental
    // node expansion/merge - an unprompted re-center while expanding, or on an
    // unrelated resize/rejected update, is disorienting) and applied by the
    // engine once its layout has actually settled; fitting synchronously here,
    // before physics stabilizes, would frame the pre-stabilization positions
    // and leave the settled graph off-center.
    this.#setEmptyState(this.graph.records.length === 0);
    this.dispatchEvent(
      new CustomEvent("heurist-graph-loaded", { detail: result }),
    );
    // The graph is already on screen with numeric fallback labels; swap in
    // detail-type and relation-type names once the API resolves them.
    await this.#resolveVocabulary(generation);
    return this.getState();
  }

  /**
   * Run the query and the shown expansion levels again and draw the differences (plan 42). Node positions, zoom,
   * selection, hidden types and links, enabled rules and the level stay; the old graph is shown until then.
   *
   * @returns {Promise<object>} Updated application state.
   */
  async refresh() {
    // the result failed or was stopped: there is no graph to keep
    if (this.resultLoaded === false) {
      return this.load({ query: this.requestedQuery, links: this.mainLinks, internal: true, remember: false });
    }
    const query = this.config.query;
    if (query == null || query === "" || !this.graph) return this.getState();
    const generation = ++this.generation;
    this.abortController?.abort(abortError("Superseded graph request"));
    const controller = new AbortController();
    this.abortController = controller;
    const isCurrent = () => generation === this.generation;
    const limits = this.config.limits;
    this.dispatch("heurist-graph-datasource-loading-changed", { loading: (this.loadingDataSource = true) });
    try {
      const result = await this.provider.load({ query, links: this.mainLinks ?? "all", limits, signal: controller.signal });
      if (!isCurrent()) return this.getState();
      const previous = this.expansions;
      const next = new GraphExpansions(result.graph, (previous?.rules || []).map((rule) => rule.definition), limits);
      next.rules.forEach((rule, index) => { rule.enabled = previous.rules[index].enabled; });
      next.scope().depth = previous?.scope().depth || 0;
      let problem = null;
      try {
        for (const rule of next.rules.filter((item) => item.enabled)) {
          await next.ensure(rule, next.scope(), next.scope().depth, (seeds, step) => {
            this.#checkExpansionSeeds(seeds);
            return this.provider.load({ query: { ids: seeds }, rule: step, limit: seeds.length, limits, signal: controller.signal });
          }, isCurrent);
        }
      } catch (error) {
        if (error?.name === "AbortError" || !isCurrent()) return this.getState();
        problem = error; // the levels loaded so far are shown
      }
      if (!isCurrent()) return this.getState();
      this.response = result;
      this.expansions = next;
      await this.renderExpansions();
      this.#setEmptyState(this.graph.records.length === 0);
      this.dispatchEvent(new CustomEvent("heurist-graph-loaded", { detail: result }));
      if (problem) this.dispatch("heurist-graph-warning", { message: problem.message });
      return this.getState();
    } catch (error) {
      if (error?.name === "AbortError") return this.getState();
      throw error;
    } finally {
      if (isCurrent()) this.dispatch("heurist-graph-datasource-loading-changed", { loading: (this.loadingDataSource = false) });
    }
  }

  /**
   * Records were changed in an editor: the graph is loaded again when it has a node of them (plan 42), also a pinned one.
   *
   * @param {Array<number>} recordIds Changed records.
   * @param {{result?: boolean}} [options] `result: false`: the result is loaded apart; only a pinned graph is refreshed.
   * @returns {Promise<Array<number>>} Those shown.
   */
  async refreshRecords(recordIds, { result = true } = {}) {
    if (!result && !this.pinned) return [];
    const shown = this.shownRecords(recordIds);
    if (shown.length) await this.refresh();
    return shown;
  }

  /**
   * @param {Array<number>} recordIds Record ids.
   * @returns {Array<number>} Those with a node in the graph.
   */
  shownRecords(recordIds) {
    const nodes = new Set(this.graph?.recordIds || []);
    return normalizeIds(recordIds).filter((id) => nodes.has(id));
  }

  /**
   * The records of the host's DataSource were changed (plan 42). A pinned graph keeps its own.
   *
   * @returns {Promise<object>} Updated application state.
   */
  async refreshResult() {
    return this.pinned ? this.getState() : this.refresh();
  }

  /**
   * Resolve human labels for every edge detail type (dty_ID) and relation type
   * (trm_ID) in the loaded graph, push them into the engine, and keep the
   * relation-type trees for the legend. Best-effort: a failure leaves the
   * numeric fallback labels untouched.
   */
  async #resolveVocabulary(generation) {
    if (!this.vocabularyProvider || !this.graph) return;
    const fieldIds = new Set();
    const relationIds = new Set();
    for (const edge of this.graph.edges) {
      if (edge.fieldId) fieldIds.add(edge.fieldId);
      if (edge.relationshipId) relationIds.add(edge.relationshipId);
    }
    for (const spec of Object.values(this.graph.links)) {
      const match = /:rt(\d+):/.exec(String(spec));
      if (match) relationIds.add(Number(match[1]));
    }
    const signal = this.abortController?.signal;
    try {
      const [fields, relations, recordTypes] = await Promise.all([
        fieldIds.size
          ? this.vocabularyProvider.getFieldNames([...fieldIds], { signal })
          : new Map(),
        relationIds.size
          ? this.vocabularyProvider.getRelationTypeTrees([...relationIds], {
              signal,
            })
          : { names: new Map(), trees: {} },
        this.vocabularyProvider.getRecordTypeNames?.(this.graph.records.map(r => r.recordTypeId), { signal }) || new Map(),
      ]);

      if (generation !== undefined && generation !== this.generation) return;
      this.edgeLabels = { fields, relationTypes: relations.names };
      this.relationTypeTrees = relations.trees;
      this.recordTypeNames = recordTypes;
      await this.engine.setEdgeLabels?.(this.edgeLabels);
      this.dispatch("heurist-graph-vocabulary-changed", {
        fields: this.edgeLabels.fields,
        relationTypes: this.edgeLabels.relationTypes,
        relationTypeTrees: this.relationTypeTrees,
      });
    } catch (error) {
      if (error?.name === "AbortError") return;
      this.dispatch("heurist-graph-error", { error, operation: "vocabulary" });
    }
  }

  /**
   * Load a persisted Query Source by id and activate it as the graph's source.
   *
   * Internal: fetches the persisted definition by id, needed for website/
   * publication mode (no host to pre-resolve it) and to restore a published
   * view. Not exposed on the public API.
   *
   * @param {number|string} id Query Source record id.
   * @returns {Promise<object>} Updated application state.
   * @throws {Error} When the Query Source has no executable query.
   */
  async setQuerySource(id) {
    const payload = await this.querySourceProvider?.load?.(id);
    const querySource = new QuerySource(payload);
    this.querySource = querySource;
    this.dataSource = null;
    this.config.querySourceId = Number(id);
    this.config.querySourceTitle = querySource.title || null;
    this.activeLoad = { type: "source", querySourceId: Number(id) };
    return this.load({ query: querySource.source.query, internal: true, remember: false });
  }

  /**
   * Apply a DataSource pushed by the host (main runtime only), unless the viewer has
   * "stuck" the current one - matching heurist-data's `DataApplication.setDataSource()`,
   * plus the pin guard described on `setPinned()`.
   *
   * @param {object} dataSource DataSource to activate.
   * @returns {Promise<object>} Updated application state; unchanged when pinned.
   */
  async setDataSource(dataSource) {
    if (this.pinned) return this.getState();
    const query = dataSource?.request?.q ?? dataSource?.query ?? null;
    // only the rules changed (e.g. the Query Source editor applied edited rules): keep the graph
    if (this.expansions && this.activeLoad?.type === "datasource" && sameExceptRules(this.dataSource, dataSource)) {
      this.dataSource = { ...this.dataSource, title: dataSource.title };
      return this.setDataSourceRules(dataSource?.request?.rules || []);
    }
    this.querySource = null;
    this.dataSource = dataSource || null;
    // A restored/current rule override belongs to the previous datasource.
    // Keeping it here would mask request.rules supplied by the new Query Source.
    this.ruleOverrides.delete('current');
    this.config.querySourceId = null;
    this.config.querySourceTitle = dataSource?.title || null;
    this.activeLoad = { type: "datasource", dataSource };
    return this.load({ query, links: dataSource?.links ?? "all", internal: true, remember: false });
  }

  /**
   * Show or hide a loading indicator for an inbound host DataSource push
   * (main runtime only), called explicitly by the host around its
   * setDataSource() call. Ignored while pinned, since setDataSource() itself
   * is a no-op in that state - nothing is actually loading.
   *
   * @param {boolean} loading Whether a load is in progress.
   * @returns {void}
   */
  setLoading(loading) {
    if (this.pinned) return;
    this.loadingDataSource = loading === true;
    this.dispatch("heurist-graph-datasource-loading-changed", { loading: this.loadingDataSource });
  }

  /**
   * Stick (or unstick) the active DataSource: while pinned, `setDataSource()` ignores
   * every inbound host push instead of replacing the current graph.
   *
   * @param {boolean} pinned New pinned state.
   * @returns {boolean} The applied pinned state.
   */
  setPinned(pinned) {
    this.pinned = pinned === true;
    this.dispatch("heurist-graph-pin-changed", { pinned: this.pinned });
    return this.pinned;
  }

  /**
   * Toggle the pinned state; see `setPinned()`.
   *
   * @returns {boolean} The applied pinned state.
   */
  togglePinned() {
    return this.setPinned(!this.pinned);
  }

  /**
   * Ask the host to activate and display the active DataSource.
   *
   * @returns {Promise<boolean|*>} `false` when there is no active DataSource or the host can't show it, otherwise the host's result.
   */
  async showDataSource() {
    if (!this.dataSource || typeof this.host?.showDatasource !== "function") return false;
    // a website page (plan 27l1 §3.4): what the graph shows, levels 0..n; Explorer: the DataSource as before
    if (this.getHostCapabilities().pageDataset === true) return this.host.showDatasource(this.levelDataSource());
    return this.host.showDatasource(this.dataSource);
  }

  /**
   * The records of levels 0..n of the current expansion as one query (plan 27l1 §3.4, the same rule as the level pane
   * of Data, plan 09 D2): `{any: [Q, levels 1..n]}` of the enabled rules. Level 0: the DataSource itself. The graph
   * starts from its loaded seed page, the query from the whole result (plan 09 D9).
   *
   * @returns {object} A DataSource.
   */
  levelDataSource() {
    const source = structuredClone(this.dataSource);
    const depth = this.getExpansionState().depth;
    const query = source?.request?.q;
    if (!depth || query == null || query === "") return source;
    const rules = (this.expansions?.rules || []).filter((rule) => rule.enabled).map((rule) => rule.definition);
    const levels = expansionLevelQuery(query, rules, depth, { cumulative: true });
    if (!levels) return source;
    return {
      reference: { type: "query" },
      title: `${source.title || $HR("Graph")} (${$HR("levels")} 0-${depth})`,
      request: { q: { any: [{ all: query }, levels] } },
    };
  }

  /**
   * Return the host's optional capability flags.
   *
   * @returns {object} Capability flags, or `{}` when the host declares none.
   */
  getHostCapabilities() {
    return this.host?.getCapabilities?.() || {};
  }

  /**
   * Load server-rendered popup HTML for one record.
   *
   * @param {{recordId: number, signal?: AbortSignal, template?: string}} request The
   *        template defaults to the configured Popup template.
   * @returns {Promise<string|null>} HTML, or `null` without a template.
   */
  async requestPopupContent({ recordId, signal, template = this.config.engineOptions?.popupTemplate } = {}) {
    if (!template || !this.recordContentProvider) return null;
    const id = Number(recordId);
    if (!Number.isInteger(id) || id < 1) return null;
    const content = await this.recordContentProvider.load({
      records: [{ rec_ID: id }],
      template,
      signal,
    });
    return content.get(id) ?? content.get(String(id)) ?? null;
  }

  /**
   * Build the click popup of a node in the configured Popup template mode: Built-in
   * (basic) card, Built-in record view (compact, "More..." for the full record) or
   * a Smarty template, through the shared `RecordPopupContent` (as heurist-map).
   *
   * @param {{recordId: number, node?: object, onLayout?: Function}} request Node and a
   *        callback re-positioning the popup after its content changed.
   * @returns {HTMLElement|null} Popup content, or `null` for the "None" mode.
   */
  createPopupContent({ recordId, node = null, onLayout = null } = {}) {
    const mode = normalizePopupMode(this.config.engineOptions?.popupTemplate);
    const id = Number(recordId);
    if (mode === "none" || !Number.isInteger(id) || id < 1) return null;
    this.popupContent?.cancel();
    this.popupContent = new RecordPopupContent({
      recordViewLoader: this.recordViewLoader,
      loadHtml: this.recordContentProvider
        ? (recordId, template, signal) => this.requestPopupContent({ recordId, template, signal })
        : null,
      baseUrl: this.heuristBaseUrl,
      database: this.config.database,
      // the host can edit and editing is enabled (options.interaction.editEnabled, plan 29)
      canEditRecords: () => this.config.persistedSettings?.options?.interaction?.editEnabled !== false
        && this.getHostCapabilities().editing === true,
      editRecord: typeof this.host?.editRecord === "function" ? (recordId) => this.host.editRecord(recordId) : null,
      limits: this.config.recordLimits,
      onLayout,
    });
    this.popupContent.showRecord({
      id,
      rty: Number(node?.recordTypeId) || null,
      title: node?.title || node?.label || "",
    }, mode);
    return this.popupContent.element;
  }

  /**
   * Apply settings edited in the configuration dialog to the running
   * application, matching heurist-data's `DataApplication.applyConfiguration()`:
   * push the renderer-facing options into the live engine and re-render the
   * current graph, and let `GraphControlPanel` react to the UI-facing options
   * through the dispatched event, instead of only ever taking effect on the
   * next full reload.
   *
   * @param {object} value Raw settings value from the configuration dialog.
   * @returns {Promise<object>} Updated application state.
   */
  async applyConfiguration(value) {
    const normalized = normalizeGraphConfigurationSettings(value);
    const defaults = normalized.config.defaults;
    this.config.persistedSettings = normalized;
    this.config.ui = graphUiOptions(normalized.options.ui, this.config.runtimeMode);
    this.config.limits = {
      ...this.config.limits,
      maxNodes: Number(defaults.maxNodes) || this.config.limits.maxNodes,
      maxEdges: Number(defaults.maxEdges) || this.config.limits.maxEdges,
    };
    this.config.engineOptions = {
      ...this.config.engineOptions,
      gravity: defaults.gravity,
      // the current layout stays when it is one of the selected ones
      layoutMode: startLayout(normalized, this.config.engineOptions?.layoutMode),
      movement: defaults.movement,
      scaling: defaults.scaling,
      showNodeLabels: defaults.showNodeLabels,
      showEdgeLabels: defaults.showEdgeLabels,
      labelMaxLength: defaults.labelLength,
      popupDelay: defaults.popupDelay,
      popupTemplate: defaults.popupTemplate,
      selectionEnabled: normalized.options.interaction.selectionEnabled,
      popupEnabled: normalized.options.interaction.popupEnabled,
      nativeControls: normalized.options.nativeControls,
    };
    await this.engine.applyConfiguration?.(this.config.engineOptions);
    // Gravity/scaling/label length only take effect on vis-network through a
    // fresh render (scaling recomputes each node's `value`, labels are
    // re-truncated); re-render the graph already on screen instead of
    // waiting for the next load().
    await this.#renderVisible();
    this.dispatch("heurist-graph-configuration-changed", {
      options: { ...normalized.options, ui: this.config.ui },
      config: normalized.config,
    });
    return this.getState();
  }

  /**
   * The layouts to choose from (setting *Layout selector*) and the current one.
   *
   * @returns {{layout: string, layouts: string[]}}
   */
  getLayoutState() {
    const layouts = normalizeLayouts(this.config.persistedSettings?.config?.defaults?.layoutMode);
    return { layout: this.config.engineOptions?.layoutMode || layouts[0], layouts };
  }

  /**
   * Arrange the graph with another layout (not saved).
   *
   * @param {string} layout Layout id (`GRAPH_LAYOUTS`).
   * @returns {Promise<string>} The current layout.
   */
  async setLayout(layout) {
    if (!isGraphLayout(layout)) return this.getLayoutState().layout;
    this.config.engineOptions = { ...this.config.engineOptions, layoutMode: layout };
    await this.engine.applyConfiguration?.(this.config.engineOptions, { fit: true });
    this.dispatch("heurist-graph-layout-changed", { layout });
    return layout;
  }

  /**
   * Download the graph as shown (hidden record types and links left out) as a
   * GEXF 1.2 file for Gephi, with the attribute layout of the server export (plan 13).
   *
   * @returns {string} The GEXF text (also returned in non-browser environments, without a download).
   */
  exportGephi() {
    const graph = this.#filterGraph(this.graph || new GraphDocument());
    const payload = buildGexf(graph, {
      fields: this.edgeLabels.fields,
      relationTypes: this.edgeLabels.relationTypes,
      baseUrl: this.heuristBaseUrl,
      database: this.config.database
    });
    if (typeof document === "undefined") return payload;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([payload], { type: "application/xml" }));
    link.download = "heurist-graph.gexf";
    link.click();
    URL.revokeObjectURL(link.href);
    return payload;
  }

  /**
   * Return the effective expansion rules: a restored rule override (from a published view), else
   * the Query Source's or config's rules.
   *
   * @returns {Array<object>} Expansion rule definitions.
   */
  getExpansionRules() {
    const value = this.ruleOverrides.get(this.config.querySourceId ? `querySource:${this.config.querySourceId}` : 'current')
      ?? this.querySource?.rules
      ?? this.dataSource?.request?.rules
      ?? this.config.rules
      ?? [];
    return typeof value === 'string' ? JSON.parse(value || '[]') : value;
  }

  /**
   * Discard a restored rule override, reverting to the Query Source's or config's saved rules.
   *
   * @returns {Promise<void>}
   */
  async resetExpansionRules() {
    this.ruleOverrides.delete(this.config.querySourceId ? `querySource:${this.config.querySourceId}` : 'current');
    this.expansions?.setRules(this.getExpansionRules());
    await this.renderExpansions();
  }

  /**
   * Current expansion level of the whole graph: level 0 is the current result,
   * level n what step n of every enabled rule reaches. It does not depend on the selection.
   *
   * @returns {{depth: number, maxDepth: number, busy: boolean}}
   */
  getExpansionState() {
    const state = this.expansions;
    const maxDepth = Math.max(0, ...(state?.rules || []).filter(r => r.enabled).map(r => r.maxDepth));
    return { depth: state ? Math.min(maxDepth, state.scope().depth) : 0,
      maxDepth,
      busy: !!this.expansionBusy };
  }

  /**
   * Enable or disable one expansion rule. An enabled rule is loaded down to the
   * current level (level 1 when the graph shows only the result), not to its own
   * full depth, so the level does not jump.
   *
   * @param {number|string} id Expansion rule id.
   * @param {boolean} enabled New enabled state.
   * @returns {Promise<void>}
   */
  async setRuleEnabled(id, enabled) {
    const state = this.expansions;
    const rule = state?.rules.find(r => r.id === id);
    if (!rule) return;
    rule.enabled = enabled;
    if (!enabled) return this.renderExpansions();
    const scope = state.scope();
    const previousDepth = scope.depth;
    scope.depth = Math.max(scope.depth, 1);
    try { await this.runExpansion(state, rule, scope); }
    catch (error) {
      rule.enabled = false; scope.depth = previousDepth;
      if (state === this.expansions) await this.renderExpansions();
      throw error;
    }
  }

  /**
   * Set the expansion level of the whole graph, running enabled rules to that level.
   *
   * @param {number} depth Target level, clamped to `[0, maxDepth]`.
   * @returns {Promise<void>}
   */
  async setExpansionDepth(depth) {
    const state = this.expansions;
    if (!state) return;
    const scope = state.scope();
    const previous = scope.depth;
    scope.depth = Math.max(0, Math.min(Number(depth) || 0, this.getExpansionState().maxDepth));
    // after a growth/time warning, the next deeper request continues anyway
    this.expansionGuardsRelaxed = this.expansionGuardHit === true && scope.depth > previous;
    this.expansionGuardHit = false;
    try {
      for (const rule of state.rules.filter(r => r.enabled)) await this.runExpansion(state, rule, scope);
      if (state === this.expansions) await this.renderExpansions();
    } catch (error) {
      scope.depth = previous;
      if (state === this.expansions) await this.renderExpansions();
      throw error;
    }
  }

  /**
   * Expand the whole graph by one level.
   *
   * Defined expansion rules start disabled, which otherwise leaves this at a
   * dead end: `maxDepth` is 0 until a rule is enabled, so there is nothing to
   * advance into. The first expand click turns on every defined rule and
   * shows the first level, instead of requiring the viewer to first find and
   * check each rule in the legend.
   *
   * @returns {Promise<void>}
   */
  advanceExpansion() {
    const state = this.getExpansionState();
    if (state.depth === 0 && state.maxDepth === 0 && this.expansions?.rules?.length) {
      for (const rule of this.expansions.rules) rule.enabled = true;
    }
    return this.setExpansionDepth(this.getExpansionState().depth + 1);
  }

  /**
   * Retreat the whole graph by one level.
   *
   * @returns {Promise<void>}
   */
  pruneExpansion() { return this.setExpansionDepth(this.getExpansionState().depth - 1); }

  /**
   * Apply changed expansion rules of the active DataSource without reloading the
   * graph: unchanged rules keep their cached results, enabled state and the level.
   *
   * @param {Array<object>} rules New expansion rules.
   * @returns {Promise<object>} Updated application state.
   */
  async setDataSourceRules(rules) {
    const next = structuredClone(Array.isArray(rules) ? rules : []);
    if (this.dataSource) {
      this.dataSource = { ...this.dataSource, request: { ...(this.dataSource.request || {}), rules: next } };
    } else {
      this.config.rules = next;
    }
    // rules pushed by the host replace a restored (published) override
    this.ruleOverrides.delete(this.config.querySourceId ? `querySource:${this.config.querySourceId}` : 'current');
    if (this.expansions) {
      this.expansions.setRules(this.getExpansionRules());
      await this.renderExpansions();
      await this.#expandWhole();
    }
    return this.getState();
  }

  /** @returns {boolean} Whether the host lets this view edit the DataSource's rules (authors only). */
  canEditRules() {
    return this.getHostCapabilities().rulesEditing === true;
  }

  /** @returns {boolean} Whether this view may grow the rules (Quick and Smart expansion; also on a published page). */
  canExpandRules() {
    const capabilities = this.getHostCapabilities();
    return capabilities.rulesEditing === true || capabilities.rulesExpansion === true;
  }

  /**
   * Open the host's Expansion rules dialog for the active DataSource. The host
   * applies the result through `setDataSourceRules`.
   *
   * @returns {Promise<Array<object>|null>} Applied rules, or `null` when cancelled or unsupported.
   */
  async editRules() {
    if (!this.canEditRules()) return null;
    return (await this.host.editRules?.()) ?? null;
  }

  /**
   * Quick expansion: add one "any record type → any pointer or relationship →
   * any record type" step to every rule branch that can still grow, save the
   * rules into the DataSource through the host, then show every rule to the
   * new deepest level.
   *
   * @returns {Promise<boolean>} Whether the rules grew.
   */
  async quickExpand() {
    if (!this.canExpandRules() || !this.expansions) return false;
    const rules = appendQuickStep(this.getExpansionRules());
    if (!rules) return false;
    return this.#applyGrownRules(rules);
  }

  /** Save grown rules into the DataSource through the host and show all rules to the deepest level. */
  async #applyGrownRules(rules) {
    const applied = await this.host.updateRules?.(rules);
    if (!applied) return false;
    // the host has pushed the rules back through setDataSourceRules
    if (!this.expansions) return false;
    for (const rule of this.expansions.rules) rule.enabled = true;
    await this.setExpansionDepth(this.getExpansionState().maxDepth);
    return true;
  }

  /**
   * Smart expansion, first part: the record types the next quick-expansion step
   * would reach (any pointer or relationship from the end of every rule branch,
   * from the current result), with their record counts. Nothing is expanded yet.
   *
   * @param {{signal?: AbortSignal}} [options]
   * @returns {Promise<Array<{id: number, label: string, count: number}>|null>} Record types by
   *          count, or `null` when no rule branch can grow.
   */
  async smartExpansionTypes({ signal } = {}) {
    if (!this.canExpandRules() || !this.expansions || !this.provider.countRecordTypes) return null;
    const query = quickStepReachQuery(this.config.query, this.getExpansionRules());
    if (!query) return null;
    const counts = await this.provider.countRecordTypes({ query, signal });
    const names = await this.vocabularyProvider?.getRecordTypeNames?.(counts.map((row) => row.id), { signal })
      .catch((error) => { if (error?.name === 'AbortError') throw error; return new Map(); }) || new Map();
    return counts
      .map((row) => ({ ...row, label: names.get(row.id) || `${$HR('Record type')} ${row.id}` }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }

  /**
   * Smart expansion, second part: add one step reaching only the chosen record
   * types to every rule branch (as quick expansion), save the rules through the
   * host, then show every rule to the new deepest level.
   *
   * @param {Array<number>} types Record types chosen from `smartExpansionTypes()`.
   * @returns {Promise<boolean>} Whether the rules grew.
   */
  async smartExpand(types) {
    if (!this.canExpandRules() || !this.expansions || !types?.length) return false;
    const rules = appendQuickStep(this.getExpansionRules(), undefined, { types });
    if (!rules) return false;
    return this.#applyGrownRules(rules);
  }

  /** @returns {boolean} Whether quick expansion can add a step (some branch is shorter than MAX_RULE_DEPTH). */
  canQuickExpand() {
    return this.canExpandRules() && appendQuickStep(this.getExpansionRules()) !== null;
  }

  /**
   * Queue and run one expansion rule to its scope's current depth, serialized against other expansions.
   *
   * @param {import('./GraphExpansions.js').GraphExpansions} state Expansion state this rule belongs to.
   * @param {object} rule Expansion rule to run.
   * @param {object} scope Expansion scope (seeds and depth) to run the rule against.
   * @returns {Promise<void>}
   */
  runExpansion(state, rule, scope) {
    const valid = () => state === this.expansions && state.rules.includes(rule) && rule.enabled;
    const generation = this.generation;
    const run = async () => {
      if (!valid() || generation !== this.generation) return;
      this.expansionBusy = true;
      this.dispatch('heurist-graph-expansions-changed', {});
      // own controller: Stop ends expansions only; a new main load ends them too
      const controller = new AbortController();
      const mainSignal = this.abortController?.signal;
      const onMainAbort = () => controller.abort();
      if (mainSignal?.aborted) controller.abort();
      else mainSignal?.addEventListener('abort', onMainAbort, { once: true });
      this.expansionController = controller;
      let stopAt = null;
      try {
        await state.ensure(rule, scope, scope.depth, async (seeds, step, level) => {
          this.#checkExpansionSeeds(seeds);
          const started = Date.now();
          const result = await this.provider.load({
            query: { ids: seeds }, rule: step, limit: seeds.length,
            limits: this.config.limits, signal: controller.signal,
          });
          const warning = this.#expansionWarning(seeds.length, result, Date.now() - started);
          if (warning && level < scope.depth) {
            stopAt = level;
            this.dispatch('heurist-graph-warning', { message: warning });
          }
          return result;
        }, () => valid() && generation === this.generation, () => stopAt === null);
        if (stopAt !== null && valid()) {
          // the deeper levels were not loaded: the graph stays at the last loaded level
          scope.depth = Math.min(scope.depth, stopAt);
          this.expansionGuardHit = true;
        }
        if (valid() && generation === this.generation) await this.renderExpansions();
      } finally {
        mainSignal?.removeEventListener('abort', onMainAbort);
        if (this.expansionController === controller) this.expansionController = null;
        this.expansionBusy = false;
        this.dispatch('heurist-graph-expansions-changed', {});
      }
    };
    const pending = this.expansionQueue.then(run);
    this.expansionQueue = pending.catch(() => {});
    return pending;
  }

  /**
   * Stop the running expansion requests (the Stop button of the levels navigator).
   * The main graph keeps loading. The API client asks the server to stop the SQL
   * of the aborted requests.
   *
   * @returns {void}
   */
  stopExpansion() {
    this.expansionController?.abort();
  }

  /** Expansion limits: Graph configuration `limits`, or the defaults. */
  #expansionGuards() {
    const limits = this.config.limits || {};
    return {
      maxSeeds: Number(limits.maxExpansionSeeds) || EXPANSION_GUARDS.maxSeeds,
      maxResults: Number(limits.maxExpansionResults) || EXPANSION_GUARDS.maxResults,
      maxGrowth: Number(limits.maxExpansionGrowth) || EXPANSION_GUARDS.maxGrowth,
      slowMs: Number(limits.slowExpansionMs) || EXPANSION_GUARDS.slowMs
    };
  }

  /** Refuse to expand from too many source records: such requests explode. */
  #checkExpansionSeeds(seeds) {
    const { maxSeeds } = this.#expansionGuards();
    if (seeds.length > maxSeeds) {
      throw new Error(`${$HR('Expansion stopped: too many source records')} (${seeds.length} > ${maxSeeds}). `
        + $HR('Restrict the rules to record types or reduce the result.'));
    }
  }

  /**
   * Warning text when a loaded level is too large, grows too fast or was slow;
   * deeper levels are then not loaded until the user asks again.
   */
  #expansionWarning(seedCount, result, ms) {
    if (this.expansionGuardsRelaxed) return null;
    const guards = this.#expansionGuards();
    const count = result?.expansion?.targetIds?.length || 0;
    const reason = count > guards.maxResults
      ? `${$HR('The expansion step reached too many records')} (${count})`
      : (count > 50 && count > seedCount * guards.maxGrowth
        ? `${$HR('The expansion step grew too fast')} (${seedCount} → ${count})`
        : (ms > guards.slowMs ? `${$HR('The expansion step was slow')} (${Math.round(ms / 100) / 10} s)` : null));
    if (!reason) return null;
    return `${reason}. ${$HR('Deeper expansion levels were not loaded.')} `
      + $HR('Click Expand again to continue anyway.');
  }

  /**
   * Recompose the graph from the current expansion state and push it to the engine.
   *
   * @returns {Promise<void>}
   */
  async renderExpansions() {
    if (!this.expansions) return;
    this.graph = this.expansions.compose();
    const visible = this.#filterGraph(this.graph);
    await (this.engine.syncGraph ? this.engine.syncGraph(visible) : this.engine.setGraph(visible));
    await this.engine.setSelection(this.selection.filter(id => this.graph.recordIds.includes(id)));
    await this.#resolveVocabulary(this.generation);
    this.dispatch('heurist-graph-expansions-changed', {});
  }

  /**
   * Resolved edge vocabulary for the legend renderer: detail-type names keyed
   * by dty_ID, relation-type names keyed by trm_ID, and each relation type's
   * descendant tree (`{ id, label, children }`) keyed by its root trm_ID.
   */
  getVocabulary() {
    return {
      fields: this.edgeLabels.fields,
      relationTypes: this.edgeLabels.relationTypes,
      relationTypeTrees: this.relationTypeTrees,
    };
  }

  /** Best available human label for a legend link group, or null. */
  #linkLabel(entry) {
    const root = /:rt(\d+):/.exec(String(entry.spec || ''));
    if (root && this.edgeLabels.relationTypes.has(Number(root[1]))) {
      return this.edgeLabels.relationTypes.get(Number(root[1]));
    }
    if (entry.relationshipId) {
      const name = this.edgeLabels.relationTypes.get(entry.relationshipId);
      if (name) return name;
    }
    if (entry.fieldId) {
      const name = this.edgeLabels.fields.get(entry.fieldId);
      if (name) return name;
    }
    return null;
  }

  /**
   * Legend model derived from the loaded graph: node counts by record type and
   * edge counts by link group, each with its current visibility flag. Link
   * groups also carry a resolved `label` and the relation-type trees are
   * included for the renderer.
   */
  getLegend() {
    const recordTypes = new Map();
    const links = new Map();
    const typesById = new Map((this.graph?.records || []).map(r => [r.id, r.recordTypeId]));
    for (const record of this.graph?.records || []) {
      const key = record.recordTypeId || 0;
      recordTypes.set(key, (recordTypes.get(key) || 0) + 1);
    }
    for (const edge of this.graph?.edges || []) {
      const key = edgeGroupKey(edge);
      const entry = links.get(key) || {
        key,
        count: 0,
        endpoints: new Set(),
        relationships: new Map(),
        link: edge.link || null,
        path: edge.path || null,
        fieldId: edge.fieldId || null,
        relationshipId: edge.relationshipId || null,
        spec: (edge.link && this.graph?.links?.[edge.link]) || null,
      };
      entry.count += 1;
      const from = typesById.get(edge.from), to = typesById.get(edge.to);
      entry.endpoints.add((this.recordTypeNames.get(from) || from || '?') + (edge.relationshipId ? ' ↔ ' : ' → ') + (this.recordTypeNames.get(to) || to || '?'));
      if (edge.relationshipId) entry.relationships.set(edge.relationshipId, (entry.relationships.get(edge.relationshipId) || 0) + 1);
      links.set(key, entry);
    }
    return {
      total: this.response?.total ?? null,
      offset: this.response?.offset || 0,
      limits: this.graph?.limits || {},
      rules: this.expansions ? this.expansions.rules.map(r => ({ ...r.definition, id:r.id, enabled:r.enabled })) : this.getExpansionRules(),
      rulesOverridden: this.ruleOverrides.has(this.config.querySourceId ? `querySource:${this.config.querySourceId}` : 'current'),
      recordTypes: [...recordTypes.entries()].map(([recordTypeId, count]) => ({
        recordTypeId,
        color: this.engine.getNodeColor?.(recordTypeId),
        label: this.recordTypeNames.get(recordTypeId) || `Record type ${recordTypeId}`,
        count,
        visible: !this.hiddenRecordTypes.has(recordTypeId),
      })),
      links: [...links.values()].map((entry) => ({
        ...entry,
        label: this.#linkLabel(entry),
        endpoints: [...entry.endpoints],
        relationships: [...entry.relationships].map(([id, count]) => ({ id, count, visible: !this.hiddenRelationships.has(entry.key + ':' + id) })),
        visible: !this.hiddenLinks.has(entry.key),
      })),
      relationTypeTrees: this.relationTypeTrees,
    };
  }

  /** Show or hide every node of one record type without reloading. */
  async setRecordTypeVisibility(recordTypeId, visible) {
    const key = Number(recordTypeId) || 0;
    if (visible === false) this.hiddenRecordTypes.add(key);
    else this.hiddenRecordTypes.delete(key);
    await this.#renderVisible();
    return this.getLegend();
  }

  /** Show or hide every edge of one link group without reloading. */
  async setLinkVisibility(key, visible) {
    const group = String(key);
    if (visible === false) this.hiddenLinks.add(group);
    else {
      this.hiddenLinks.delete(group);
      for (const token of this.hiddenRelationships) {
        if (token.startsWith(group + ':')) this.hiddenRelationships.delete(token);
      }
    }
    await this.#renderVisible();
    return this.getLegend();
  }

  /**
   * Show or hide specific relationship types within a link group without reloading.
   *
   * @param {string} key Link group key; see `getLegend`.
   * @param {Array<number|string>} ids Relation-type (trm_ID) ids to toggle.
   * @param {boolean} visible New visibility state.
   * @returns {Promise<object>} Updated legend model; see `getLegend`.
   */
  async setRelationshipVisibility(key, ids, visible) {
    for (const id of ids) {
      const token = String(key) + ':' + Number(id);
      if (visible === false) this.hiddenRelationships.add(token);
      else this.hiddenRelationships.delete(token);
    }
    await this.#renderVisible();
    return this.getLegend();
  }

  async #renderVisible() {
    const graph = this.#filterGraph(this.graph || new GraphDocument());
    await (this.engine.syncGraph ? this.engine.syncGraph(graph) : this.engine.setGraph(graph));
    await this.engine.setSelection(this.selection);
    this.dispatch("heurist-graph-visibility-changed", {});
  }

  /** Drop hidden record types, hidden link groups, and now-dangling edges. */
  #filterGraph(graph) {
    if (!this.hiddenRecordTypes.size && !this.hiddenLinks.size && !this.hiddenRelationships.size) return graph;
    const records = graph.records.filter(
      (record) => !this.hiddenRecordTypes.has(record.recordTypeId || 0),
    );
    const visibleIds = new Set(records.map((record) => record.id));
    const edges = graph.edges.filter(
      (edge) =>
        !this.hiddenLinks.has(edgeGroupKey(edge)) &&
        !this.hiddenRelationships.has(edgeGroupKey(edge) + ":" + edge.relationshipId) &&
        visibleIds.has(edge.from) &&
        visibleIds.has(edge.to),
    );
    return new GraphDocument({
      records,
      edges,
      links: graph.links,
      paths: graph.paths,
      limits: graph.limits,
    });
  }

  /**
   * Show or hide the loading indicator over the main area while the main result
   * loads; the empty-result message waits until the result is there.
   *
   * @param {boolean} loading Whether the main result is loading.
   * @returns {void}
   */
  #setMainLoading(loading) {
    const area = this.canvasElement?.parentElement;
    area?.classList.toggle("heurist-graph-loading", loading);
    if (loading) {
      if (this.messageElement) this.messageElement.hidden = true;
    } else {
      this.#setEmptyState(!this.graph?.records?.length);
    }
  }

  /**
   * The node limit, when the graph already shows that many nodes (expansion would add none).
   *
   * @returns {number} Maximum allowed nodes when reached, otherwise 0.
   */
  nodeLimitReached() {
    const max = Number(this.config.limits?.maxNodes) || 5000;
    return (this.graph?.records?.length || 0) >= max ? max : 0;
  }

  /** Hide the vis-network canvas and show the configured empty-result message. */
  #setEmptyState(empty) {
    if (this.canvasElement) this.canvasElement.hidden = empty;
    if (!this.messageElement) return;
    this.messageElement.hidden = !empty;
    if (empty) {
      this.messageElement.textContent =
        this.config.persistedSettings?.config?.defaults?.emptyResultMessage ||
        "No records";
    }
  }

  /**
   * Set the selected record IDs, syncing the engine and notifying the host and public API listeners.
   *
   * @param {Array<number>} recordIds Selected record IDs.
   * @param {{fromEngine?: boolean, zoom?: boolean, external?: boolean}} [options] Pass `fromEngine: true` when the
   *        selection originated from the engine, to avoid echoing it back. `zoom`: zoom to the selection; `external`: a
   *        selection from another module, zoomed to with the option *Zoom to selection* (`interaction.zoomToSelection`,
   *        2026-12-05).
   * @returns {Promise<Array<number>>} The applied selection.
   */
  async setSelection(recordIds, { fromEngine = false, zoom = false, external = false } = {}) {
    this.selection = normalizeIds(recordIds);
    if (!fromEngine) await this.engine.setSelection(this.selection);
    const zoomTo = zoom === true
      || (external === true && this.config.persistedSettings?.options?.interaction?.zoomToSelection === true);
    if (!fromEngine && zoomTo && this.selection.length) await this.engine.zoomToSelection?.();
    this.dispatchEvent(
      new CustomEvent("heurist-graph-selection-changed", {
        detail: { recordIds: [...this.selection] },
      }),
    );
    this.host?.publishSelection?.(this.selection);
    return [...this.selection];
  }

  /**
   * Clear the current selection.
   *
   * @returns {Promise<Array<number>>} The applied (empty) selection.
   */
  async clearSelection() {
    return this.setSelection([]);
  }

  /**
   * Return the current serialized application state.
   *
   * @returns {object} Current application state.
   */
  getState() {
    return {
      query: this.config.query,
      querySourceId: this.config.querySourceId || null,
      querySourceTitle: this.config.querySourceTitle || null,
      pinned: this.pinned,
      loadingDataSource: this.loadingDataSource,
      selection: [...this.selection],
      recordIds: this.graph?.recordIds || [],
      limits: this.graph?.limits || null,
      layout: this.getLayoutState().layout,
      expansions: this.#expansionState(),
      hidden: {
        recordTypes: [...this.hiddenRecordTypes],
        links: [...this.hiddenLinks],
        relationships: [...this.hiddenRelationships],
      },
    };
  }

  /**
   * Reproducible base-scope expansion state for publication: the effective rule
   * definitions (Query Source/config rules plus any restored override), a
   * parallel array of which rules are active, and the shared expansion depth.
   * Per-seed (single-node) expansions are intentionally not captured.
   */
  #expansionState() {
    if (!this.expansions) return null;
    const wrapped = this.expansions.rules || [];
    if (!wrapped.length) return null;
    return {
      rules: this.getExpansionRules(),
      enabled: wrapped.map((rule) => rule.enabled === true),
      depth: this.expansions.scope().depth || 0,
    };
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
   * Dispatch a CustomEvent carrying `detail`.
   *
   * @param {string} name Event name.
   * @param {object} detail Event detail payload.
   * @returns {void}
   */
  dispatch(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }

  /**
   * Abort in-flight requests and tear down the engine and host.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    this.generation += 1;
    this.abortController?.abort(abortError("Graph destroyed"));
    await this.engine.destroy();
    await this.host?.destroy?.();
  }
}

/** Stable key that groups edges by configured link, then field, then relation. */
function edgeGroupKey(edge) {
  if (edge.link) return `link:${edge.link}`;
  if (edge.path) return `path:${edge.path}`;
  if (edge.fieldId) return `field:${edge.fieldId}`;
  if (edge.relationshipId) return `relationship:${edge.relationshipId}`;
  return "other";
}

/** Normalize a value into a de-duplicated array of positive integer IDs. */
function normalizeIds(value) {
  const values = Array.isArray(value) ? value : [];
  return [
    ...new Set(
      values.map(Number).filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
}

/** Build an `AbortError`-named Error, for cancellation paths that mimic `AbortController` semantics. */
function abortError(message) {
  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

/** Whether two DataSources run the same request (query, links, options) and differ at most in rules and title. */
function sameExceptRules(a, b) {
  if (!a || !b) return false;
  const shape = (source) => {
    const { rules, ...request } = source.request || {};
    return JSON.stringify({ request, links: source.links ?? null, query: source.query ?? null });
  };
  return shape(a) === shape(b);
}
