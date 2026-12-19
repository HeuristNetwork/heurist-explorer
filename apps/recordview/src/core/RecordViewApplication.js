/**
 * @file RecordViewApplication.js
 * @brief Coordinates single-record loading, selection-following, and rendering.
 *
 * RecordView never owns a DataSource and never runs a search: it only ever
 * fetches the one record it is currently asked to display (`RecordDataProvider#load`
 * issues a single `ids:<id>` query), and it only ever consumes the shared
 * selection — it does not receive DataSource pushes (see `IframeModuleAdapter`).
 *
 * Selection sync is one-way by default: `setSelection()` (the path driven by
 * `SyncEngine` when another module's selection changes) never dispatches this
 * module's own selection-changed event. `navigateToRecord()` is the one
 * deliberate escape hatch, for a future "follow a linked record" interaction
 * inside the rendered content — it both updates the display and echoes the
 * new selection outward, exactly like clicking a record elsewhere would.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-recordview
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */
import { $HR } from "#shared/ui";
import { normalizeRecordViewConfigurationSettings } from "../ui/config/recordViewConfigurationSchema.js";
import { RecentRecords } from "./RecentRecords.js";

/** A record not shown after this time gets "Loading..." (plan 23). */
const LOADING_DELAY_MS = 250;

const SETTABLE_DEFAULTS = [
  "engine",
  "template",
  "selectionMode",
  "showHeader",
  "headerTitle",
  "emptyMessage",
];

/** Coordinates single-record loading, selection-following, and rendering. */
export class RecordViewApplication extends EventTarget {
  /**
   * @param {object} options Application configuration.
   * @param {object} options.config Normalized Record View configuration; see `recordViewConfig.js`.
   * @param {object} options.recordDataProvider Fetches one fully-resolved record, for the `builtin` engine.
   * @param {object} options.vocabularyProvider Resolves the record type's display name, for the `builtin` engine's header.
   * @param {object} options.structureProvider Resolves one record type's field structure/sections, for the `builtin` engine.
   * @param {object} options.recordContentProvider Builds the `legacy`/`smarty` renderer URL.
   * @param {object} options.renderer `RecordViewRenderer` instance the application renders into.
   * @param {object} options.host Host adapter.
   * @param {object} [options.relationsProvider] Loads relationships and incoming links, for the `builtin` engine.
   * @param {RecentRecords} [options.recentRecords] Last viewed records; defaults to this database's browser list.
   */
  constructor({
    config,
    recordDataProvider,
    vocabularyProvider,
    structureProvider,
    recordContentProvider,
    renderer,
    host,
    relationsProvider = null,
    recentRecords = null,
  }) {
    super();
    this.config = config;
    this.recordDataProvider = recordDataProvider;
    this.vocabularyProvider = vocabularyProvider;
    this.structureProvider = structureProvider;
    this.recordContentProvider = recordContentProvider;
    this.renderer = renderer;
    this.host = host;
    this.relationsProvider = relationsProvider;
    this.settings = config.persistedSettings;
    this.selection = normalizeIds(config.selection);
    this.recordId = config.recordId || null;
    // Only ever populated by the `builtin` engine, which fetches the record;
    // `legacy`/`smarty` render an iframe and never see the record's fields.
    this.recordTitle = null;
    this.generation = 0;
    this.abortController = null;
    this.recentRecords = recentRecords || new RecentRecords({ database: config.database });
  }

  /**
   * The last viewed records (at most 12), most recent first.
   *
   * @returns {Array<{id:number, title:string}>}
   */
  getRecentRecords() {
    return this.recentRecords.list();
  }

  /** Current render-engine selection (`'builtin'|'legacy'|'smarty'`). */
  get engineName() {
    return this.settings.config.defaults.engine;
  }

  /** Current selection-following policy (`'first'|'last'|'single-only'`). */
  get selectionMode() {
    return this.settings.config.defaults.selectionMode;
  }

  /**
   * Initialize the host, load persisted preferences, and render the initial record.
   *
   * @returns {Promise<RecordViewApplication>} This instance, once initialization completes.
   */
  async initialize() {
    await this.host?.initialize?.({ config: this.config });
    await this._loadInitialPreferences();
    if (this.recordId) {
      await this.#applyRecord(this.recordId);
    } else if (this.selection.length) {
      await this.setSelection(this.selection);
    } else {
      this.renderer.showEmpty(this.#emptyMessage());
    }
    return this;
  }

  /**
   * Load host-persisted settings before the first render, matching heurist-graph's
   * `GraphApplication#_loadInitialPreferences`. Only runs when the bootstrap didn't
   * already embed persisted settings.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _loadInitialPreferences() {
    if (!this.config.loadPreferencesOnInit || typeof this.host?.loadPreferences !== "function") return;
    try {
      const saved = await this.host.loadPreferences();
      if (saved) this.settings = normalizeRecordViewConfigurationSettings(saved);
    } catch (error) {
      this.dispatch("heurist-recordview-error", { error, operation: "load-preferences" });
    }
  }

  /**
   * Apply a new shared selection, choosing the primary record per `selectionMode`.
   *
   * Never dispatches this module's own selection-changed event — this is the
   * passive/follower path driven by `SyncEngine`.
   *
   * @param {Array<number>} ids Shared selection, as pushed by the host.
   * @returns {Promise<object>} Updated application state; see `getState`.
   */
  async setSelection(ids) {
    this.selection = normalizeIds(ids);
    if (!this.selection.length) return this.clear();

    const mode = this.selectionMode;
    if (mode === "single-only" && this.selection.length > 1) {
      if (this.recordId == null) {
        this.renderer.setNotice(null);
        this.renderer.showEmpty($HR("multiple_selected_single_only", "Select a single record"));
      } else {
        this.#updateNotice(this.selection.length, { ignored: true });
      }
      return this.getState();
    }

    const picked = mode === "first" ? this.selection[0] : this.selection[this.selection.length - 1];
    this.#updateNotice(this.selection.length, { ignored: false });
    if (picked === this.recordId) return this.getState();
    await this.#applyRecord(picked);
    return this.getState();
  }

  /**
   * Directly display one record, bypassing the selection-array policy.
   *
   * Used for programmatic/standalone use; does not touch `this.selection` and
   * does not dispatch a selection-changed event.
   *
   * @param {number|string} id Record id to display.
   * @returns {Promise<object>} Updated application state; see `getState`.
   */
  async setRecord(id) {
    const recordId = Number(id);
    if (!Number.isInteger(recordId) || recordId < 1) return this.clear();
    await this.#applyRecord(recordId);
    return this.getState();
  }

  /**
   * Records were changed in an editor: the displayed one is read again (plan 42).
   *
   * @param {Array<number>} ids Changed records.
   * @returns {Promise<Array<number>>} The displayed one of them.
   */
  async refreshRecords(ids) {
    const shown = this.shownRecords(ids);
    if (shown.length) await this.#render(this.recordId);
    return shown;
  }

  /**
   * @param {Array<number>} ids Record ids.
   * @returns {Array<number>} The displayed one of them.
   */
  shownRecords(ids) {
    return normalizeIds(ids).filter((id) => id === this.recordId);
  }

  /**
   * Navigate to a different record the user explicitly followed a link to
   * inside the rendered content. Updates the display like `setRecord()` and
   * additionally echoes the new selection outward — the one deliberate
   * exception to one-way selection sync.
   *
   * @param {number|string} id Record id to navigate to.
   * @returns {Promise<object>} Updated application state; see `getState`.
   */
  async navigateToRecord(id) {
    const recordId = Number(id);
    if (!Number.isInteger(recordId) || recordId < 1) return this.getState();
    await this.#applyRecord(recordId);
    this.dispatch("heurist-recordview-selection-changed", { selection: [recordId] });
    this.host?.publishSelection?.([recordId]);
    return this.getState();
  }

  /**
   * Ask the host to search the records carrying a tag: `[{"tag":<tag id>}]`.
   *
   * @param {{id: number, name?: string}} tag Tag to search by.
   * @returns {*} Result of the host's search action, or `null` when unsupported.
   */
  searchTag(tag) {
    const id = Number(tag?.id);
    if (!Number.isInteger(id) || id < 1) return null;
    return this.host?.showDatasource?.({
      reference: { type: "query" },
      title: tag.name ? `${$HR("Tag")}: ${tag.name}` : null,
      request: { q: [{ tag: id }] },
    }) ?? null;
  }

  /**
   * Ask the host to search the records of one cut row of linked records ("Show all (N) in
   * search", plan 23): e.g. `[{"t":12},{"lt":151}]` or `[{"rt":[{"ids":151},{"r":5369}]}]`.
   *
   * @param {Array<object>} query Search of the row's records (from `RecordRelationsProvider`).
   * @param {string} title Title of the result (row label and record title).
   * @returns {*} Result of the host's search action, or `null` when unsupported.
   */
  searchLinks(query, title) {
    if (!Array.isArray(query) || !query.length) return null;
    return this.host?.showDatasource?.({
      reference: { type: "query" },
      title: title || null,
      request: { q: query },
    }) ?? null;
  }

  /**
   * Ask the host to show a record with every record linked or related to it: a dynamic
   * Query Source - the record itself, expanded by two rules (links, relationships).
   *
   * @param {{rec_ID: number|string, rec_Title?: string}} record The shown record.
   * @returns {*} Result of the host's action, or `null` when unsupported.
   */
  showLinkedRecords(record) {
    const id = Number(record?.rec_ID);
    if (!Number.isInteger(id) || id < 1) return null;
    const title = String(record?.rec_Title ?? "").replace(/<[^>]*>/g, "").trim() || `#${id}`;
    return this.host?.showDatasource?.({
      reference: { type: "query" },
      title: `${$HR("Linked and related")}: ${title}`,
      request: {
        q: { ids: id },
        rules: [
          { query: { links: id }, levels: [], name: `all linked to ${title}` },
          { query: { related: id }, levels: [], name: `all related to ${title}` },
        ],
      },
    }) ?? null;
  }

  /**
   * Clear the current selection and displayed record.
   *
   * @returns {Promise<object>} Updated application state; see `getState`.
   */
  async clear() {
    this.generation += 1;
    this.abortController?.abort("Record View cleared");
    this.selection = [];
    this.recordId = null;
    this.recordTitle = null;
    this.renderer.setNotice(null);
    this.renderer.showEmpty(this.#emptyMessage());
    this.dispatch("heurist-recordview-cleared", {});
    return this.getState();
  }

  /**
   * Merge partial option overrides (engine/template/selectionMode/language/
   * showHeader/headerTitle/emptyMessage) and re-render.
   *
   * @param {object} [options] Partial option overrides.
   * @returns {Promise<object>} Updated application state; see `getState`.
   */
  async setOptions(options = {}) {
    const current = this.settings;
    const next = {
      options: {
        ui: {
          ...current.options.ui,
          ...(options.language !== undefined ? { language: options.language } : {}),
        },
        interaction: { ...current.options.interaction },
      },
      config: {
        defaults: {
          ...current.config.defaults,
          ...pickDefined(options, SETTABLE_DEFAULTS),
        },
      },
    };
    return this.applyConfiguration(next);
  }

  /**
   * Apply settings edited in the configuration dialog (or `setOptions`) to the running application.
   *
   * @param {object} value Raw settings value.
   * @returns {Promise<object>} Updated application state; see `getState`.
   */
  async applyConfiguration(value) {
    this.settings = normalizeRecordViewConfigurationSettings(value);
    if (this.recordId) await this.#render(this.recordId);
    else this.renderer.showEmpty(this.#emptyMessage());
    this.dispatch("heurist-recordview-configuration-changed", {
      options: this.settings.options,
      config: this.settings.config,
    });
    return this.getState();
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
   * Return the current serialized application state.
   *
   * @returns {object} Current application state.
   */
  getState() {
    return {
      recordId: this.recordId,
      recordTitle: this.recordTitle,
      selection: [...this.selection],
      selectionMode: this.selectionMode,
      engine: this.engineName,
      options: JSON.parse(JSON.stringify(this.settings.options)),
    };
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
   * Abort in-flight requests and tear down the renderer and host.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    this.generation += 1;
    this.abortController?.abort("Record View destroyed");
    this.renderer?.destroy?.();
    await this.host?.destroy?.();
  }

  /** Set `this.recordId` and render it. */
  async #applyRecord(id) {
    this.recordId = id;
    await this.#render(id);
  }

  /**
   * Fetch (for `builtin`) or build the frame URL (for `legacy`/`smarty`) and render.
   *
   * @private
   * @param {number} id Record id to render.
   * @returns {Promise<void>}
   */
  async #render(id) {
    const generation = ++this.generation;
    this.abortController?.abort("Record View superseded");
    this.abortController = new AbortController();
    const engine = this.engineName;
    // "Loading..." with a rotating icon when the record takes a while (a very large
    // record, plan 23); a quick load keeps the shown record until the new one is there
    let loadingShown = false;
    const loadingTimer = engine === "builtin" ? setTimeout(() => {
      if (generation !== this.generation) return;
      loadingShown = true;
      this.renderer.showLoading?.();
    }, LOADING_DELAY_MS) : null;
    try {
      if (engine === "builtin") {
        const record = await this.recordDataProvider.load({ id, signal: this.abortController.signal });
        if (generation !== this.generation) return;
        if (!record) {
          this.recordTitle = null;
          this.renderer.showEmpty(this.#emptyMessage());
          return;
        }
        const recordTypeId = Number(record.rec_RecTypeID) || 0;
        const signal = this.abortController.signal;
        const sectionsLoad = this.structureProvider.fieldSections(recordTypeId, { signal });
        const [sections, recordTypes, tags, relations] = await Promise.all([
          sectionsLoad,
          this.vocabularyProvider.getRecordTypeNames([recordTypeId], { signal: this.abortController.signal }),
          // the current user's tags on this record (none for guests)
          this.recordDataProvider.loadTags?.({ id, signal: this.abortController.signal }) ?? null,
          // relmarker fields' relationships, and relationships/records linking here
          this.relationsProvider?.load
            ? sectionsLoad.then((loaded) => this.relationsProvider.load({ id, rty: recordTypeId, sections: loaded, signal }))
            : null,
        ]);
        if (generation !== this.generation) return;
        const recordTypeName = recordTypes.get(recordTypeId) || null;
        this.recordTitle = record.rec_Title || recordTypeName || null;
        const hasGeoField = sections.some((section) => section.fields.some((field) =>
          field.type === "geo" && record?.details?.[String(field.id)]?.length));
        const canZoomExtent = hasGeoField && (await this.host?.hasMapModule?.());
        if (generation !== this.generation) return;
        clearTimeout(loadingTimer);
        this.renderer.showBuiltin(record, {
          sections,
          recordTypeName,
          canEdit: Boolean(this.getHostCapabilities().editing)
            && this.config.persistedSettings?.options?.interaction?.editEnabled !== false,
          onEdit: (recordId) => this.host?.editRecord?.(recordId),
          onNavigate: (recordId) => this.navigateToRecord(recordId),
          canZoomExtent: Boolean(canZoomExtent),
          onZoomExtent: (wkt) => this.host?.zoomToExtent?.(wkt),
          tags,
          relations,
          onSearchTag: typeof this.host?.showDatasource === "function" ? (tag) => this.searchTag(tag) : null,
          onSearchLinks: typeof this.host?.showDatasource === "function" ? (query, title) => this.searchLinks(query, title) : null,
          onShowLinks: typeof this.host?.showDatasource === "function" ? (shown) => this.showLinkedRecords(shown) : null,
        });
      } else {
        this.recordTitle = null;
        const url = this.recordContentProvider?.buildUrl(id, engine, this.settings.config.defaults.template);
        if (!url) {
          this.renderer.showEmpty($HR("record_viewer_unconfigured", "Record viewer is not configured"));
          return;
        }
        this.renderer.showFrame(url);
      }
      this.recentRecords.add(id, this.recordTitle);
      this.dispatch("heurist-recordview-loaded", { recordId: id, title: this.recordTitle });
    } catch (error) {
      if (error?.name === "AbortError") return;
      // never leave "Loading..." after a failure
      if (loadingShown && generation === this.generation) this.renderer.showEmpty(this.#emptyMessage());
      this.dispatch("heurist-recordview-error", { error, operation: "load" });
    } finally {
      clearTimeout(loadingTimer);
    }
  }

  /** Current configured empty-state message. */
  #emptyMessage() {
    return this.settings.config.defaults.emptyMessage;
  }

  /** Show (or hide) the multi-selection notice above the rendered record. */
  #updateNotice(count, { ignored = false } = {}) {
    if (count <= 1) {
      this.renderer.setNotice(null);
      return;
    }
    const text = ignored
      ? $HR("selected_ignored_notice", "{n} selected — showing previous selection")
      : $HR("selected_showing_notice", "{n} selected — showing this record");
    this.renderer.setNotice(text.replace("{n}", String(count)));
  }
}

/** Normalize a value into a de-duplicated array of positive integer IDs. */
function normalizeIds(value) {
  const values = Array.isArray(value) ? value : [];
  return [...new Set(values.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
}

/** Return a copy of `source` containing only the listed keys whose value is not `undefined`. */
function pickDefined(source, keys) {
  const result = {};
  for (const key of keys) {
    if (source[key] !== undefined) result[key] = source[key];
  }
  return result;
}
