/**
 * @file ExplorerApplication.js
 * @brief Explorer's top-level application controller: modules, layout, datasource, and synchronization.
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

import { hasQueryParameters, lostQueryParameters } from '#shared/data/queryParameters.js';
import { HeuristApiClient, RequestMonitor } from '#shared/api';
import { extentFromWkt, isExtent } from '#shared/utils';
import { HostAdapter } from '#shared/host';
import { HMsg, $HR, InlineHelp, getActiveLanguage, getAssetBaseUrl } from '#shared/ui';
import { LayoutManager } from './LayoutManager.js';
import {
  cloneDataSource, dataSourceKey, dataSourceRequest, dataSourceRole, isSameRun, normalizeDataSource
} from '#shared/data/DataSource.js';
import { changesByKind, noteChanges, RecordChanges, resultDifference } from '#shared/sync/RecordChanges.js';
import { matchingRecords } from '#shared/data/matchingRecords.js';
import { DataSourceFavorites } from './DataSourceFavorites.js';
import { DataSourceHistory } from './DataSourceHistory.js';
import { ExplorerWorkspace, SELECTED_LIMIT } from './ExplorerWorkspace.js';
import { WorkspaceManager } from '../workspaces/WorkspaceManager.js';
import { SavedFilterManager } from './SavedFilterManager.js';
import { LegacySavedFilterConverter } from '#shared/data/legacy/LegacySavedFilterConverter.js';
import { RecordTypeManager } from './RecordTypeManager.js';
import { UserGroupManager, ownerScope } from './UserGroupManager.js';
import { clearQueryChoiceCache, listQueryChoices, queryChoiceDefinition } from '#shared/data/queryChoices.js';
import { saveWorkspace, workspaceSettings } from '#shared/data/workspaces.js';
import { QuerySourceManager } from './QuerySourceManager.js';
import { RecordEditorHost } from './RecordEditorHost.js';
import { querySourceDetails, settingsDetails, SETTING_KINDS } from './querySourceRecord.js';
import { hasSourceDefaults, withRuntimeDefaults, withSavedDefaults } from './sourceDefaults.js';
import { defaultSourceFields } from '#shared/data/defaultSourceFields.js';
import { RecordEditError } from '#shared/data/RecordEditClient.js';
import { HRuleBuilder, describeExpansionRule } from '../widgets/query-source/helpers/HRuleBuilder.js';
import { HGeoFieldSelector } from '../widgets/query-source/helpers/HGeoFieldSelector.js';
import { HFieldSetEditor } from '../widgets/query-source/helpers/HFieldSetEditor.js';
import { HTimeFieldSelector } from '../widgets/query-source/helpers/HTimeFieldSelector.js';
import { showHelperDialog } from '../widgets/query-source/helpers/showHelperDialog.js';
import { inferRecordTypeId } from '../widgets/query-source/helpers/fieldPathUtils.js';
import { SyncEngine } from '#shared/sync/SyncEngine.js';
import { IframeModuleAdapter } from '../modules/IframeModuleAdapter.js';
import { DirectModuleAdapter } from '../modules/DirectModuleAdapter.js';
import { ExplorerControlPanel } from '../ui/ExplorerControlPanel.js';
import {
  applyUiRegions, ExplorerUiConfig, isModuleUsed, leadingPaneTypes, MODULE_TYPES, PRESENTATION_TYPES, resolveUiLanguage, TOOL_TYPES,
  UNUSED_REGION, effectiveUiConfig
} from './ExplorerUiConfig.js';
import { ExplorerToolModule } from '../tools/ExplorerToolModule.js';
import { HDbDefs } from '#shared/data/HDbDefs.js';
import { RecordTypeProvider } from '#shared/data/RecordTypeProvider.js';
import { recordLimitsDiffer } from '#shared/recordview/recordLimits.js';
import { baseStyleDiffers } from '#shared/ui/baseStyle.js';
import { EditorServices } from './EditorServices.js';
import { QuerySourcePanel } from '../widgets/query-source/QuerySourcePanel.js';
import { QueryTracePanel } from '../widgets/query-source/QueryTracePanel.js';
import { ExplorerAuthoringDock } from '../ui/ExplorerAuthoringDock.js';
import { ExplorerCompactMode } from '../ui/ExplorerCompactMode.js';
import { ExplorerPaneToolbar } from '../ui/ExplorerPaneToolbar.js';
import { ExplorerRefreshNotice } from '../ui/ExplorerRefreshNotice.js';
import { ExplorerWelcome } from '../ui/ExplorerWelcome.js';
import { ExplorerTour, loadTourText } from '../ui/ExplorerTour.js';
import { explorerTourSteps, explorerTourTopics } from '../ui/explorerTourSteps.js';
import './ExplorerApplication.css';
import { aggregate } from '#shared/data/aggregate.js';
import { openTagManager } from '../ui/ExplorerTagManager.js';
import { WebsiteClient } from '#shared/api/WebsiteClient.js';
import { publishModuleTo } from '#shared/site/modulePublisher.js';
import { HFilter } from '#shared/widgets/filter/HFilter.js';
import { OWN_MAP_SETTINGS, OWN_TIMELINE_SETTINGS } from '#shared/widgets/storymap/storyMapTimeline.js';
import { memoryStorage, normalizePublishedFilter, publishedModuleSettings, publishedUiConfig } from './publishedView.js';
import { filterItemCaptions, querySourceInfo } from '#shared/site/cmsFilterWidget.js';
import { cmsFilterFormValues } from '#shared/site/cmsSavedFilter.js';

/** Explorer's top-level application controller: modules, layout, datasource, and synchronization. */
export class ExplorerApplication {
  /**
   * @param {object} options Application configuration.
   * @param {HTMLElement} options.container Root element Explorer renders into.
   * @param {object} options.config Normalized Explorer configuration; see `explorerConfig.js`.
   */
  constructor({ container, config }) {
    this.container = container;
    this.config = config;
    // a published page keeps no History, Workspace or Favorites in the visitor's browser (plan 27b §11.3)
    const storage = config.published ? memoryStorage() : null;
    this._storage = storage;
    // untitled searches are named by the query in words (once definitions are loaded)
    this.history = new DataSourceHistory({ database: config.database, storage, describe: (q) => this._describeQuery(q) });
    this.workspace = new ExplorerWorkspace({
      database: config.database,
      storage,
      resolver: (reference) => this.resolveDataSourceReference(reference)
    });
    // last executed request per DataSource key: a parameterized Workspace source
    // is sent to Map/Timeline with the values of its last Filter Form search
    this.resolvedRequests = new Map();
    // definitions of the hidden sources of the Workspace, read once (plan 21b: a workspace can have dozens)
    this._hiddenSources = new Map();
    this.favorites = new DataSourceFavorites({
      database: config.database,
      storage,
      resolver: (reference) => this.resolveDataSourceReference(reference)
    });
    // a published Explorer (plan 27b): the configuration of its page, kept in memory only
    this.uiConfig = config.published && config.settings?.ui && typeof config.settings.ui === 'object'
      ? ExplorerUiConfig.fromValue(config.database, config.settings.ui)
      : new ExplorerUiConfig({ database: config.database });
    this.uiConfigValue = ExplorerUiConfig.defaults();
    this.modules = new Map();
    this.sync = new SyncEngine({
      onDataSourceRequest: (source, options) => this.activateDataSource(source, options)
    });
    if (config.state?.activeMapDocument != null) this.sync.activeMapDocument = String(config.state.activeMapDocument);
    this.layout = null;
    this.controlPanel = null;
    this.savedFilters = null;
    this.recordTypes = null;
    this.querySources = null;
    this._moduleCounter = 0;
    this.layoutDefinitions = [];
    // the single Query Source editor / Filter Form, in the authoring dock's west pane
    this.querySourcePanel = null;
    // a published page: the filters of the page instead of the editor (plan 27b §11.3)
    this.publishedFilter = null;
    // the query trace, below the editor in the west pane (Query tracer in the configuration dialog)
    this.queryTracePanel = null;
    this.authoringDock = null;
    // narrow-screen presentation; removable, see ExplorerCompactMode
    this.compactMode = null;
    // Each embedded module (map, timeline, ...) owns its own persisted user
    // preference (`heurist-<type>`), separate from the Explorer layout config
    // in this.config.settings. IframeModuleAdapter's bridge only supplies
    // whatever is passed as definition.settings at creation time, so without
    // this the module boots from bare defaults instead of the user's saved
    // preference, even though the module's own preferences dialog loads that
    // same preference correctly (it fetches it live, on demand).
    // A published page: the module settings captured at publication (captureView); else
    // only the changes of this session.
    const publishedModules = config.published ? config.settings?.modules : null;
    this.modulePreferences = publishedModules && typeof publishedModules === 'object' && !Array.isArray(publishedModules)
      ? JSON.parse(JSON.stringify(publishedModules)) : {};
  }

  /**
   * Build the workspace DOM, load Explorer's supporting data (filters, record types, query
   * sources), mount the control panel, apply the initial layout, and restore bootstrap state.
   *
   * @returns {Promise<ExplorerApplication>} This instance, once initialization completes.
   */
  async initialize() {
    this.container.classList.add('h-explorer');
    const workspace = document.createElement('div');
    workspace.className = 'h-explorer-workspace';
    this.container.replaceChildren(workspace);
    this.workspaceElement = workspace;

    // Every data request of Explorer and its modules: Stop button and the query trace
    // (while the trace is closed, requests carry no debug flag)
    this.requestMonitor = new RequestMonitor({ source: 'explorer', traceEnabled: readTraceShown() && readTracePreference() });
    this.requestMonitor.addEventListener('tracechange', (event) => {
      // closing the trace switches Debug off but keeps the user's choice for next time
      if (this.queryTracePanel) writeTracePreference(event.detail.enabled);
    });
    const apiClient = new HeuristApiClient({
      apiBaseUrl: this.config.apiBaseUrl,
      database: this.config.database,
      accessToken: this.config.accessToken,
      headers: this.config.requestHeaders,
      requestMonitor: this.requestMonitor
    });
    this.apiClient = apiClient;
    this._watchRecordChanges();
    // Saved Filters and Query Sources of the current user's scope: Everyone,
    // Website filters, their groups and themselves (ownerScope)
    const ownerIds = () => ownerScope(this.userGroups?.data || null);
    // a published page reads only its own filters (by id, the latest version)
    const pageFilter = this.config.published ? normalizePublishedFilter(this.config.settings?.filter) : null;
    this.savedFilters = new SavedFilterManager({
      apiClient,
      ...(pageFilter ? { filterIds: pageFilterIds(pageFilter) } : {}),
      legacyConverter: new LegacySavedFilterConverter({ getDbDefs: () => this._ensureDbDefs() }),
      ownerIds
    });
    this.recordTypes = new RecordTypeManager({
      apiClient,
      dbDefsProvider: () => this._ensureDbDefs(),
      baseUrl: this.config.baseUrl,
      database: this.config.database
    });
    this.userGroups = new UserGroupManager({
      apiClient,
      dbDefsProvider: () => this._ensureDbDefs()
    });
    // system records (query sources, map documents/layers, reports, website pages)
    // open in Explorer's record editor, also without the legacy host (plan 14)
    this.recordEditing = new RecordEditorHost({
      apiClient,
      // the saved filters of the ▾ of a query field: the owner scope of the user (review 7)
      queryOwnerIds: () => ownerScope(this.userGroups?.data || null),
      getDbDefs: () => this._dbDefs || null,
      ensureDbDefs: () => this._ensureDbDefs(),
      getBridge: () => this.config.hostBridge || null,
      isLoggedIn: () => Number(this.userGroups?.data?.currentUserId) > 0,
      // options of the map (imageUrl of a map image layer, 2026-12-08)
      selectExtent: this.config.moduleUrls?.map ? (current, options) => this.selectFilterExtent(current, options) : null,
      selectGeometry: this.config.moduleUrls?.map ? (current, options) => this.selectGeometry(current, options) : null,
      editQuery: (query, filterForm, options) => this._editQueryWithBuilder(query, filterForm, undefined, options),
      describeQuery: (q) => this._describeQuery(q),
      onSaved: ({ record }) => this._recordSaved(record),
      changes: this.recordChanges,
      // tags of a record changed in its editor; "Manage tags" of its Tags panel (plan 20, 4a)
      onTagsChanged: (recordId) => this._tagsChanged(recordId),
      manageTags: () => this.manageTags(),
      // record type icons in the symbol previews of the symbology editors (plan 17)
      rectypeIconUrl: (id) => this.recordTypes?.iconUrl?.(id) || '',
      language: this.config.language,
      baseUrl: this.config.baseUrl,
      database: this.config.database,
      recordLimits: this.config.recordLimits,
      // default geographic and time fields of a new Query Source (plan 43)
      sourceDefaults: () => this._sourceDefaults(),
      // a warning when another Query Source or workspace of the lists has the same name (plan 21b, review 4)
      otherNames: (rectypeId, recordId) => this._otherNames(rectypeId, recordId),
      // the record editor settings of the configuration (plan 25), read when an editor opens
      editorSettings: () => this.uiConfigSaved?.recordEditor || null
    });
    this.querySources = new QuerySourceManager({
      apiClient,
      recordTypeProvider: new RecordTypeProvider({ apiClient }),
      ownerIds,
      dbDefsProvider: () => this._ensureDbDefs()
    });
    // saved workspaces: chosen lists of query sources (plan 21b); a published page has none
    this.workspaces = this.config.published ? null : new WorkspaceManager({
      apiClient,
      database: this.config.database,
      storage: this._storage,
      dbDefsProvider: () => this._ensureDbDefs(),
      getSource: (id) => this.querySources.get(id),
      getUserData: () => this.userGroups?.data || null
    });
    // users/groups first: they decide which filters and sources are listed, and
    // feed the owner/creator pickers. A failure (or a guest) leaves the public scope.
    try {
      await this.userGroups.load();
    } catch (error) {
      if (error?.name !== 'AbortError') console.warn('Users and groups could not be loaded', error);
    }
    try {
      await this.savedFilters.load();
    } catch (error) {
      if (error?.name !== 'AbortError') HMsg.showMsgErr(error?.message || String(error));
    }
    try {
      await this.recordTypes.load();
    } catch (error) {
      if (error?.name !== 'AbortError') HMsg.showMsgErr(error?.message || String(error));
    }
    try {
      await this.querySources.load();
    } catch (error) {
      if (error?.name !== 'AbortError') HMsg.showMsgErr(error?.message || String(error));
    }
    await this._loadWorkspaces();

    // the saved configuration (edited in the dialog) and the one applied (simplified interface)
    this.uiConfigSaved = this.uiConfig.load();
    this.uiConfigValue = this.config.published ? publishedUiConfig(this.uiConfigSaved) : effectiveUiConfig(this.uiConfigSaved);
    this.container.classList.toggle('h-explorer-published', this.config.published === true);
    // outer layout: authoring pane (west or north) beside the presentation-module layout (center)
    this.authoringDock = new ExplorerAuthoringDock(workspace, { database: this.config.database, storage: this._storage });
    // compact mode and a vertical Filter Form move the pane; the editor follows its region
    this.authoringDock.addEventListener('placementchange', (event) => {
      this.querySourcePanel?.setOrientation(event.detail.region === 'west' ? 'vertical' : 'horizontal');
    });
    this.layout = new LayoutManager(this.authoringDock.modulesElement).bindModules(this.modules);
    // "In panes" toolbar position: switched on by the control panel's toolbar configuration
    this.paneToolbar = new ExplorerPaneToolbar({ application: this });
    this.controlPanel = new ExplorerControlPanel({
      application: this,
      initiallyCollapsed: this.config.settings?.controlPanel?.initiallyCollapsed === true
    });
    await this.controlPanel.mount(this.container);
    this._bindRunningQueries();
    if (pageFilter) await this._createPublishedFilter(pageFilter);
    else await this._createQuerySourcePanel();
    // the simplified interface has no query tracer
    if (!pageFilter && readTraceShown() && !this.isSimplifiedUI()) this.showQueryTrace();
    this.applySimplifiedUI();
    if (pageFilter) this.authoringDock.setForcedPlacement(pageFilter.placement);
    // modules of panes not expanded at start are created when first opened
    await this.applyLayout(this.config.settings.layout || defaultLayout(), { deferHidden: true });
    this.paneToolbar.refresh();
    // no toolbar on a published page: tabs and divider buttons switch the panes as "In panes"
    if (pageFilter) this.paneToolbar.startPublished();
    this.compactMode = new ExplorerCompactMode({ application: this }).start();
    // a Saved filter of the website page URL (plan 27j) wins over the filter of the page
    if (this.config.state.pageRequest) await this._startPageRequest(this.config.state.pageRequest);
    else if (pageFilter?.active) await this.publishedFilter?.select(pageFilter.active);
    else if (this.config.state.dataSource) await this.activateDataSource(this.config.state.dataSource);
    else await this._startUp();
    if (this.config.state.selection) await this.sync.setSelection(this.config.state.selection);
    return this;
  }

  /**
   * Start with the Saved filter of a website page URL (plan 27j, site runtime `pageRequest`): values still missing are
   * asked in the filter form of the Search pane, filled in with the given ones; otherwise its records are shown (a
   * missing value left out where there is no form).
   *
   * @private
   * @param {{dataSource: object, raw: object, values: object, missing: string[]}} request
   * @returns {Promise<void>}
   */
  async applyPageRequest(request) {
    if (request?.dataSource) await this._startPageRequest(request);
  }

  /** @private The start of applyPageRequest and of a page opened with a Saved filter. */
  async _startPageRequest(request) {
    const given = Object.keys(request.values || {}).length > 0;
    if (request.missing?.length && this.publishedFilter) {
      this.authoringDock?.show();
      await this.publishedFilter.showSource(request.raw, cmsFilterFormValues(request.values || {}));
      // the records of the given values at once (review 2026-11-15); the form refines them. No value: the form only
      if (!given) return;
    }
    await this.activateDataSource(request.dataSource, { origin: 'page-request', allowDirty: true });
  }

  /**
   * Apply a new module layout: create newly-listed modules, and destroy modules no longer present.
   *
   * @param {Array<object>|{modules: Array<object>}} layout Layout definition; see `normalizeLayout`.
   * @param {object} [options]
   * @param {boolean} [options.deferHidden=false] At startup: modules of panes that are not
   *        expanded at start (Explorer configuration, Layout) are not created now - they
   *        are created, from the kept definition, when first opened from the toolbar.
   * @returns {Promise<ExplorerApplication>} This instance, for chaining.
   */
  async applyLayout(layout, { deferHidden = false } = {}) {
    let moduleDefs = applyUiRegions(normalizeLayout(layout), this.uiConfigValue);
    if (deferHidden) {
      const panes = this.uiConfigValue?.panes || {};
      // an expanded pane starts with the first module of the configured order;
      // its other modules wait, like those of hidden panes, until first opened
      const leading = leadingPaneTypes(this.uiConfigValue);
      for (const [region, type] of leading) {
        if (panes[region] !== false && !moduleDefs.some((item) => item.type === type)) {
          moduleDefs.push({ id: type, type, region, context: type === 'data' ? { role: 'current' } : null });
        }
      }
      const shown = (item) => panes[item.region] !== false && leading.get(item.region) === item.type;
      this.deferredDefinitions = new Map(moduleDefs
        .filter((item) => !shown(item))
        .map((item) => [item.type, { ...item }]));
      moduleDefs = moduleDefs.filter(shown);
    }
    this.layoutDefinitions = moduleDefs.map((item) => ({ ...item }));
    this.layout.setLayout(moduleDefs);
    const active = new Set(moduleDefs.map((item) => item.id));
    for (const id of [...this.modules.keys()]) {
      if (!active.has(id)) await this._removeModule(id);
    }

    for (const definition of moduleDefs) {
      if (!this.modules.has(definition.id)) await this._createModule(definition);
    }
    this.controlPanel?.refreshActiveTool?.();
    return this;
  }

  /**
   * Unregister, destroy and remove one module with its layout slot and definition.
   *
   * @private
   * @param {string} id Module id.
   * @returns {Promise<void>}
   */
  async _removeModule(id) {
    const module = this.modules.get(id);
    // the Query Source editor shown in this Result module goes back to the dock first
    if (id === this._resultEditorModuleId) {
      this.authoringDock?.setExternalHost(null);
      this._resultEditorModuleId = null;
    }
    this.sync.unregister(id);
    this.modules.delete(id);
    await module?.destroy();
    this.layout.removeDefinition(id);
    this.layoutDefinitions = (this.layoutDefinitions || []).filter((item) => item.id !== id);
  }

  /**
   * Simplified interface: the Query Source editor is shown in the Result module,
   * under its header (`setHeaderContent` of heurist-data, direct mode only). The
   * Filter Form still opens in the Search pane (ExplorerAuthoringDock#setExternalHost).
   * Without that API, or in iframe mode, the editor stays in its north pane.
   *
   * @private
   * @param {import('./ExplorerModule.js').ExplorerModule} module A newly created module.
   * @returns {void}
   */
  _attachEditorToResult(module) {
    if (!this.isSimplifiedUI() || module.type !== 'data' || module.context?.role !== 'current') return;
    if (this._resultEditorModuleId || typeof module.api?.setHeaderContent !== 'function') return;
    const slot = document.createElement('div');
    slot.className = 'h-explorer-result-editor';
    if (module.api.setHeaderContent(slot) === false) return;
    this.authoringDock?.setExternalHost(slot);
    this._resultEditorModuleId = module.id;
  }

  /**
   * Create, mount, and register one module adapter from a layout definition: a
   * presentation (iframe or direct) or a tool.
   *
   * @private
   * @param {object} definition Layout definition for one module.
   * @returns {Promise<import('./ExplorerModule.js').ExplorerModule>} The mounted, registered module.
   * @throws {Error} When `direct` mode is requested for a module type with no entry in `DIRECT_MOUNTERS`.
   */
  async _createModule(definition) {
    if (TOOL_TYPES.includes(definition.type)) return this._createToolModule(definition);
    const moduleContainer = this.layout.createSlot(definition.id, definition.type);
    const mode = definition.mode || this.config.moduleModes?.[definition.type] || 'iframe';
    const mountModule = DIRECT_MOUNTERS[definition.type];
    if (mode === 'direct' && !mountModule) {
      throw new Error(`Direct mode is not implemented for ${definition.type}`);
    }
    const Adapter = mode === 'direct' ? DirectModuleAdapter : IframeModuleAdapter;
    const module = new Adapter({
      id: definition.id,
      type: definition.type,
      container: moduleContainer,
      url: definition.url || this.config.moduleUrls[definition.type],
      ...(mode === 'direct' ? {
        mountModule,
        assetBaseUrl: this.config.moduleAssetUrls?.[definition.type]
      } : {}),
      runtime: {
        database: this.config.database,
        apiBaseUrl: this.config.apiBaseUrl,
        baseUrl: this.config.baseUrl,
        accessToken: this.config.accessToken,
        requestHeaders: this.config.requestHeaders,
        language: this.config.language,
        // "Interface for dummies": modules simplify themselves (Data, plan 16 Part 4)
        simplifiedUI: this.isSimplifiedUI(),
        // limits of the built-in record view and popups (plan 23 §3.1)
        recordLimits: this.config.recordLimits,
        // Base style settings (2026-11-20): colours and fonts of the module's UI
        baseStyle: this.config.baseStyle || {}
      },
      settings: this._moduleSettings(definition),
      state: definition.state || null,
      context: definition.context || null,
      hostActions: this._hostActions(),
      withDefaults: (source) => this._withRuntimeDefaults(source),
      onSettingsChange: (settings) => { this.modulePreferences[definition.type] = settings; }
    });
    this.modules.set(definition.id, module);
    await module.mount();
    this.sync.register(module);
    this._attachEditorToResult(module);
    if (['map', 'timeline'].includes(module.type)) {
      if (this.sync.activeMapDocument != null) await module.setActiveMapDocument(this.sync.activeMapDocument);
      else {
        const active = module.api?.getActiveMapDocument?.();
        if (active) await this.sync.setActiveMapDocument(active.persistent === false ? 'dynamic' : active.id, { origin: module.id });
      }
      await this._syncWorkspaceMap(module);
    }

    // New presentation followers join the currently active datasource. Data
    // modules keep independent sources and are assigned explicitly by
    // activateDataSource().
    if (this.sync.dataSource && module.type !== 'data') {
      await module.setDataSource(this.sync.dataSource, { origin: 'sync' });
    }
    if (this.sync.selection.length) await module.setSelection(this.sync.selection, { origin: 'sync' });

    return module;
  }

  /**
   * Create the single Query Source panel (editor or runtime Filter Form) in the
   * authoring dock. Without database definitions the pane is hidden.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _createQuerySourcePanel() {
    let dbdefs;
    try { dbdefs = await this._ensureDbDefs(); }
    catch (error) {
      this.authoringDock.hide();
      this.syncSearchButton();
      HMsg.showMsgErr?.($HR('Unable to load database structure') + ': ' + (error?.message || error));
      return;
    }
    const panel = new QuerySourcePanel({
      dbdefs,
      apiClient: this.apiClient,
      lang: this.config.language,
      openFilterBuilder: (query, filterForm) => this._editQueryWithBuilder(query, filterForm,
        (current) => panel.selectExtent(current)),
      editRules: (rules, options) => this.config.hostBridge?.editRules?.(rules, options),
      editSymbology: (value, options) => this.recordEditing.symbology.edit(value, options),
      describeRules: (rules) => this.config.hostBridge?.describeRules?.(rules),
      sourceDefaults: () => this._sourceDefaults(),
      onExecute: (source) => this.activateDataSource(source, {
        origin: 'query-source-editor', allowDirty: true, keepEditorDraft: true
      }),
      onApply: (source) => this._applyQuerySourceDraft(source),
      onSaveFilter: (source) => this.saveDatasourceAsFilter(source),
      // the QSE offers no "Save as Filter" (decided 2026-10-01); kept off here, not removed
      canSaveFilter: () => false,
      canSaveSource: () => this.canSaveSources(),
      onSaveSource: (source) => this._saveQuerySourceDraft(source),
      onUpdateSource: (source, id) => this._saveQuerySourceDraft(source, id),
      // Save / Update opens the Quick editor with the current filter (2026-12-14)
      onEditSource: (source) => this.editCurrentQuerySource(source),
      // with the inline editor (configuration) Save / Update saves its values directly
      canEditSource: () => !this.isInlineSourceEditor(),
      advanced: this.isInlineSourceEditor(),
      onWorkspaceAdd: (source) => this.addDataSourceToWorkspace(source),
      onWorkspaceRemove: (source) => this.removeDataSourceFromWorkspace(source),
      selectExtent: (current) => this.selectFilterExtent(current),
      isInWorkspace: (source) => this.isDataSourceInWorkspace(source),
      onClearResults: () => this.clearCurrentResult(),
      onShow: () => this.showQuerySourcePanel(),
      onModeChange: (mode) => this.authoringDock?.setMode(mode),
      onStop: () => this.stopAllQueries(),
      // layout: Vertical (west) / Horizontal (north), More, Help
      orientation: this.authoringDock.getRegion() === 'west' ? 'vertical' : 'horizontal',
      expanded: this.authoringDock.getAdvanced(),
      onExpandedChange: (expanded) => this.authoringDock?.setAdvanced(expanded),
      onLayoutChange: (orientation) => {
        this.authoringDock?.setPlacement(orientation === 'horizontal' ? 'north' : 'west');
        this.authoringDock?.show();
        this.syncSearchButton();
      },
      canChangeLayout: () => this.authoringDock?.isDrawerMode() !== true,
      onFormPlacement: (region) => this.authoringDock?.setTemporaryPlacement(region),
      onRevealForm: () => {
        this.authoringDock?.reveal();
        this.syncSearchButton();
      },
      isOutsideSearchPane: () => this.authoringDock?.getRegion() === 'external',
      // a Filter Form in the West pane covers it: the docked list is hidden meanwhile
      onFormVisible: (visible) => {
        this.authoringDock?.setFormCover(visible && this.authoringDock.getRegion() === 'west');
        this.syncSearchButton();
      },
      onHelp: () => this.controlPanel?.openFilterHelp(),
      // simplified interface: "Save filter for re-use" opens the legacy "Add new filter"
      // dialog with the query text (2026-10-14)
      simplified: this.isSimplifiedUI(),
      onSaveFilterForReuse: (query) => this.editSavedFilter(null, query)
        .catch((error) => HMsg.showMsgErr?.(error?.message || String(error))),
      canSaveFilterForReuse: () => this.canEditSavedFilters(),
      // simplified interface p6: legacy search builder and faceted search wizard (2026-10-15)
      openSearchBuilder: typeof this.config.hostBridge?.openSearchBuilder === 'function'
        ? (query) => this.openSearchBuilder(query) : null,
      onFacetBuilder: () => this.editFacetedFilter()
        .catch((error) => HMsg.showMsgErr?.(error?.message || String(error))),
      canFacetBuilder: () => this.canEditFacetedFilters()
    });
    // own host element: the panel replaces its container's class, and the pane
    // must keep `h-explorer-authoring` (its scroll container)
    const host = document.createElement('div');
    this.authoringDock.paneElement.append(host);
    panel.attach(host).render();
    this.querySourcePanel = panel;
    this.syncSearchButton();
  }

  /**
   * Settings a module is created with: its preferences and the layout's settings; on a
   * published page without its Help, Options and Publish buttons.
   *
   * @private
   * @param {object} definition Layout definition of the module.
   * @returns {object}
   */
  _moduleSettings(definition) {
    const settings = { ...(this.modulePreferences[definition.type] || {}), ...(definition.settings || {}) };
    return this.config.published ? publishedModuleSettings(settings) : settings;
  }

  /**
   * A published page (plan 27b §11.3): HFilter with the filters of the page in the Search pane
   * (West or North) instead of the Query Source editor and the lists. No pane for one filter
   * without parameters: it is run at start.
   *
   * @private
   * @param {ReturnType<typeof normalizePublishedFilter>} pageFilter Filters of the page.
   * @returns {Promise<void>}
   */
  async _createPublishedFilter(pageFilter) {
    const dock = this.authoringDock;
    // the caption of a query source: its name in the language of the page (DT_NAME with translations, 2026-11-14);
    // saved filters keep the name of publication time (they have no translations yet). The same rule as the Filter
    // widget of a website page (shared filterItemCaptions)
    const language = resolveUiLanguage(this.uiConfigValue, this.config.language);
    const items = filterItemCaptions(pageFilter.items, (id) => this.querySources?.get?.(id)?.names, language);
    const parameterized = (key) => {
      const item = items.find((entry) => entry.key === key);
      if (item?.kind === 'query') return hasQueryParameters(item.request?.q);
      if (item?.kind === 'filter') return this.savedFilters?.list?.().find((filter) => filter.id === item.id)?.kind === 'parametrized';
      return this.querySources?.get?.(item?.id)?.parametrized === true;
    };
    const pane = HFilter.needsPane(items, parameterized);
    // one filter without parameters: it is run, no list
    if (!pane && items.length === 1 && !pageFilter.active) pageFilter.active = items[0].key;
    const dbdefs = await this._ensureDbDefs().catch(() => null);
    if (pane) dock.paneElement.append(this._publishedSearchHead());
    const host = document.createElement('div');
    host.className = 'h-explorer-search-body';
    dock.paneElement.append(host);
    this.publishedFilter = new HFilter().attach(host, {
      items,
      mode: pageFilter.mode,
      dbdefs,
      apiClient: this.apiClient,
      resolve: (item) => this._resolvePublishedItem(item),
      // the map extent of a parameter (review 2026-11-15: it was disabled on a published page)
      selectExtent: this.config.moduleUrls?.map ? (current) => this.selectFilterExtent(current) : null,
      onRun: (dataSource) => this.activateDataSource(dataSource, { origin: 'published-filter', allowDirty: true }),
      onError: (error) => HMsg.showMsgErr?.(error?.message || String(error)),
      // Stop while the requests of Explorer and its modules run (plan 27l §4), as the rail of the main Explorer
      requestMonitor: this.requestMonitor
    }).render();
    if (pane) dock.show();
    else dock.hide();
  }

  /**
   * Head of the Search pane of a published page: the caption and «, which collapses the
   * pane to a strip with the magnifier and the vertical "Search"; a click on the strip
   * expands it (as the Structure pane of the record editor).
   *
   * @private
   * @returns {HTMLElement}
   */
  _publishedSearchHead() {
    const cardinal = this.authoringDock.cardinal;
    cardinal.options.collapsedSize = PUBLISHED_SEARCH_STRIP;
    const west = cardinal.getRegionElement('west');
    const head = document.createElement('div');
    head.className = 'h-explorer-search-head';
    const icon = document.createElement('span');
    icon.className = 'fa-solid fa-magnifying-glass';
    icon.setAttribute('aria-hidden', 'true');
    const caption = document.createElement('span');
    caption.className = 'h-explorer-search-caption h-i18n';
    caption.textContent = $HR('Search');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'heurist-icon-button h-explorer-search-toggle';
    toggle.title = $HR('Hide the search pane');
    toggle.setAttribute('aria-label', toggle.title);
    toggle.innerHTML = '<span class="fa-solid fa-angles-left" aria-hidden="true"></span>';
    toggle.addEventListener('click', (event) => {
      event.stopPropagation();
      cardinal.collapse('west');
    });
    head.append(icon, caption, toggle);
    west.addEventListener('click', () => {
      if (cardinal.state.west.collapsed) cardinal.expand('west');
    });
    return head;
  }

  /**
   * The DataSource of a filter of a published page: the latest saved filter or query source,
   * the query of publication time as it was (with its presentation).
   *
   * @private
   * @param {{kind: string, id?: number, title: string, request?: object, presentation?: object}} item
   * @returns {Promise<object|null>}
   */
  async _resolvePublishedItem(item) {
    if (item.kind === 'query') {
      // pages published before 2026-10-31 have no presentation in the item: the one of the
      // saved DataSource when it has the same query
      const saved = this.config.state?.dataSource;
      const presentation = item.presentation
        || (saved?.presentation && JSON.stringify(saved.request?.q) === JSON.stringify(item.request?.q) ? saved.presentation : null);
      return normalizeDataSource({ reference: { type: 'query' }, title: item.title, request: structuredClone(item.request),
        presentation: presentation ? structuredClone(presentation) : null });
    }
    return this.resolveDataSourceReference({ type: item.kind, id: item.id });
  }

  /** Apply the Query Source draft to synchronized presentations without persisting it. */
  async _applyQuerySourceDraft(source) {
    const active = this.sync.dataSource;
    let dataSource = normalizeDataSource(source);
    // the count of the draft can be old (plan 42, B8): the one of the shown result, or of the changed query
    if (active && JSON.stringify(active.request) === JSON.stringify(dataSource.request)) {
      dataSource = normalizeDataSource({ ...dataSource, meta: { ...dataSource.meta, count: active.meta?.count } });
    } else {
      dataSource = await this._withResultCount(dataSource, { recount: true });
      this._forgetResultChanges();
    }
    this._noteChangedSettings(active, dataSource);
    const dataModule = this.layout?.findCurrentResultDataModule?.();
    await this.sync.setDataSource(dataSource, {
      origin: 'query-source-editor-apply',
      preserveDataViews: true,
      dataModuleId: dataModule?.id
    });
    return dataSource;
  }

  /** Protect QuerySourceEditor drafts from silent datasource replacement. */
  async _confirmQuerySourceNavigation(panel) {
    const draft = panel?.getDraftDataSource?.();
    if (!draft) return true;
    const sourceId = draft.reference?.type === 'source' ? Number(draft.reference.id) : null;
    const message = document.createElement('div');
    message.style.width = 'min(520px, calc(100vw - 48px))';
    message.style.maxWidth = '100%';
    message.textContent = sourceId > 0
      ? $HR('This Query Source has unsaved changes.')
      : $HR('This source has unsaved configuration.');
    return new Promise((resolve) => {
      const finish = (value) => { HMsg.closeMsgDlg?.(); resolve(value); };
      const save = async () => {
        try {
          const result = await this._saveQuerySourceDraft(draft, sourceId > 0 ? sourceId : null);
          finish(result?.saved !== false);
        } catch (error) {
          HMsg.showMsgErr?.(error?.message || String(error));
        }
      };
      HMsg.showMsgDlg(message, {
        message: true,
        title: $HR('Unsaved Query Source changes'),
        preventClose: true,
        buttons: [
          // saving needs a host that can save sources (a logged-in user)
          ...(this.canSaveSources() ? [{ label: sourceId > 0 ? $HR('Update Source') : $HR('Save as Source'), class: 'h-btn h-btn-primary', onClick: () => void save() }] : []),
          { label: $HR('Discard'), class: 'h-btn', onClick: () => finish(true) },
          { label: $HR('Cancel'), class: 'h-btn', onClick: () => finish(false) }
        ]
      });
    });
  }

  /** Persist a QuerySourceEditor draft with the record API and refresh its stable reference. */
  async _saveQuerySourceDraft(source, id = null) {
    const panel = this._currentQuerySourcePanel();
    const prepared = !String(source?.title || '').trim() ? (panel?.prepareDraftForSave?.() || source) : source;
    if (!queryDefined(prepared?.request?.q)) return { saved: false, reason: 'empty-query' };
    const result = await this.saveDatasourceAsSource(prepared, id ? { id } : {});
    const recordId = Number(result?.recordId ?? id);
    if (result?.saved !== false && recordId > 0) {
      await this._querySourceSaved(recordId);
      if (!id && prepared.reference?.type !== 'source') await this._addToCurrentWorkspace(recordId);
    }
    return result;
  }

  /**
   * A Query Source of the editor was saved: the editor is attached to it (its name is shown),
   * the lists load again and a Workspace copy is updated.
   *
   * @private
   * @param {number} recordId Query Source record.
   * @returns {Promise<object|null>} The saved Query Source as a DataSource.
   */
  async _querySourceSaved(recordId) {
    const panel = this._currentQuerySourcePanel();
    const resolved = await this.querySources.resolveDataSource(recordId);
    if (resolved) panel?.markCommitted(resolved);
    else panel?.markCommitted();
    this._changedSettings?.unsaved.clear();
    await this.querySources.load().catch(() => {});
    this._hiddenSources.clear();
    if (resolved && this.workspace.has(resolved)) this.updateDataSourceInWorkspace(resolved, { refresh: true });
    this.controlPanel?.refreshNavigationLists?.();
    return resolved || null;
  }

  /**
   * Save / Update of the Query Source editor (2026-12-14): the Quick editor (plan 21a) of the attached
   * Query Source with the current filter put in, or of a new one filled in from the editor (name,
   * filter, Filter Form, presentation settings); the settings changed from the modules (plan 21a §8) are put into
   * a saved one too. When saved, the editor is attached to it; a saved query that differs from the one shown runs.
   *
   * @param {object} draft Save-ready draft of the editor (`prepareDraftForSave`).
   * @returns {Promise<{saved: boolean, recordId: number|null}>}
   */
  async editCurrentQuerySource(draft) {
    try {
      if (!draft || !queryDefined(draft.request?.q)) return { saved: false, recordId: null };
      if (!this.canSaveSources()) throw new Error($HR('Source editor is not available'));
      const dbdefs = await this._ensureDbDefs();
      const sourceId = draft.reference?.type === 'source' ? Number(draft.reference.id) || 0 : 0;
      // a new source is saved with the default fields (plan 43)
      if (!(sourceId > 0)) draft = withSavedDefaults(draft, dbdefs, this._sourceDefaults());
      const { details } = querySourceDetails(draft, dbdefs);
      const values = {};
      const put = (code) => {
        const field = Number(dbdefs.dbconst?.(code)) || 0;
        if (field > 0 && details[String(field)]) values[field] = details[String(field)][0] ?? '';
      };
      put('DT_QUERY_STRING');
      put('DT_FILTER_FORM');
      if (!(sourceId > 0)) put('DT_NAME');
      const kinds = sourceId > 0 ? this._unsavedSettings(draft) : SETTING_KINDS;
      for (const [field, list] of Object.entries(settingsDetails(draft, dbdefs, kinds))) {
        // a new source: what is set; a saved one: also what was cleared
        if (list.length || sourceId > 0) values[field] = list.length > 1 ? list : list[0] ?? '';
      }
      const result = await this.recordEditing.quickEditQuerySource(sourceId, { values });
      const recordId = Number(result?.recordId) || (result?.saved ? sourceId : 0) || null;
      if (result?.saved && recordId > 0) {
        const saved = await this._querySourceSaved(recordId);
        // the record's filter was changed in the Quick editor: show its result
        if (saved && !sameSearch(saved, draft)) {
          await this.activateDataSource(saved);
        } else if (saved) await this._adoptSavedSettings(saved, recordId);
        if (!(sourceId > 0)) await this._addToCurrentWorkspace(recordId);
      }
      return { saved: result?.saved === true, recordId };
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return { saved: false, recordId: null };
    }
  }

  /**
   * The current Query Source was saved with the same query: the modules get its changed settings (expansion rules,
   * geographic, time and column fields) without a new search.
   *
   * @private
   * @param {object} saved The saved Query Source as a DataSource.
   * @param {number} recordId Its record.
   * @returns {Promise<void>}
   */
  async _adoptSavedSettings(saved, recordId) {
    const current = this.sync?.dataSource;
    if (!current || this._currentSourceId() !== Number(recordId)) return;
    const changed = SETTING_KINDS.filter((kind) => !sameSettings(settingsOf(current, kind), settingsOf(saved, kind)));
    if (!changed.length) return;
    // the Workspace copy is sent to Map and Timeline at the same save: one after the other
    await this._workspaceSync?.catch(() => {});
    const applying = changed.map((kind) => {
      const value = structuredClone(settingsOf(saved, kind));
      this._settingsChanged(kind);
      this._changedSettings.unsaved.delete(kind);
      if (kind === 'rules') return this.sync.setRules(value);
      return this.sync.setPresentation(kind, value, { dataModuleId: this.layout?.findCurrentResultDataModule?.()?.id ?? null });
    });
    // the last query is opened from the history at the next start
    this._addToHistory(this.sync.dataSource);
    await Promise.all(applying);
  }

  _currentQuerySourcePanel() {
    return this.querySourcePanel;
  }

  /** Show or hide the authoring pane (Query Source editor / Filter Form). @returns {Promise<boolean>} New visibility. */
  async toggleQuerySourceEditor() {
    if (!this.querySourcePanel || !this.authoringDock) return false;
    // a Filter Form covering the West pane: Search closes it and returns to the editor
    if (this.authoringDock.isFormCover()) {
      await this.closeCoveringFilterForm();
      this.authoringDock.show();
      this.syncSearchButton();
      return true;
    }
    const visible = this.authoringDock.toggle();
    this.syncSearchButton();
    return visible;
  }

  /**
   * Close the Filter Form when it covers the West pane, so the Query Source editor
   * and the docked list come back.
   *
   * @returns {Promise<boolean>} Whether a form was closed.
   */
  async closeCoveringFilterForm() {
    if (!this.authoringDock?.isFormCover()) return false;
    await this.querySourcePanel?.closeFilterForm({ clearEditor: this.isSimplifiedUI() });
    this.authoringDock.setFormCover(false);
    return true;
  }

  /** Whether the toolbar lists (Filters ... Workspace) are docked in the West pane (not in compact mode). */
  isListsDocked() {
    return this.uiConfigValue?.lists !== 'popup' && this.authoringDock?.isDrawerMode() !== true;
  }

  /** Whether the authoring pane is visible. */
  isQuerySourceEditorVisible() {
    return Boolean(this.querySourcePanel) && this.authoringDock?.isVisible() === true;
  }

  /** Reveal the authoring pane, e.g. when a filter or query source is picked from a list. */
  showQuerySourcePanel() {
    if (!this.querySourcePanel || !this.authoringDock) return;
    this.authoringDock.show();
    this.syncSearchButton();
  }

  /** Mirror the authoring pane's (and docked list's) visibility on the toolbar buttons. */
  syncSearchButton() {
    if (this.controlPanel?.syncAuthoringButtons) this.controlPanel.syncAuthoringButtons();
    else this.controlPanel?.leftRail?.setActive('search', this.isQuerySourceEditorVisible());
  }

  /** Clear the reusable current result while retaining the editor's draft/source. */
  async clearCurrentResult() {
    const dataModule = this.layout?.findCurrentResultDataModule?.();
    await this.sync.setSelection([]);
    await this.sync.setDataSource(null, {
      preserveDataViews: true,
      dataModuleId: dataModule?.id || null
    });
  }

  /**
   * Create a new heurist-data module instance for a datasource, adding it to the layout.
   *
   * @private
   * @param {object} source Datasource the new data module should display.
   * @param {object|null} [context] Module context; `role` defaults from `dataSourceRole(source)`.
   * @returns {Promise<import('./ExplorerModule.js').ExplorerModule>} The created data module.
   */
  async _createDataModule(source, context = null) {
    const role = context?.role || dataSourceRole(source);
    const id = this._nextDataModuleId(source, role);
    // the Result module deferred at startup keeps its layout definition
    const deferred = role === 'current' ? this.deferredDefinitions?.get('data') : null;
    if (deferred) this.deferredDefinitions.delete('data');
    const definition = {
      ...(deferred || {}),
      id,
      type: 'data',
      region: this.uiConfigValue?.regions?.data || deferred?.region,
      title: source?.title || (role === 'current' ? 'Current result' : 'Data'),
      context: { ...(deferred?.context || {}), ...(context || {}), role },
      settings: { ...(deferred?.settings || {}), title: source?.title || undefined }
    };
    this.layout.addDefinition(definition);
    return this._createModule(definition);
  }

  /**
   * Derive a unique data-module id for a new datasource/role pairing.
   *
   * @private
   * @param {object} source Datasource the module will display.
   * @param {'current'|'saved'|'other'} role Data-module role; see `dataSourceRole`.
   * @returns {string} A unique, unused module id.
   */
  _nextDataModuleId(source, role) {
    if (role === 'current' && !this.modules.has('data')) return 'data';
    const reference = source?.reference;
    const stem = reference?.type === 'filter' && reference?.id ? `data-filter-${reference.id}`
      : reference?.type === 'source' && reference?.id ? `data-source-${reference.id}`
        : role === 'pinned' ? 'data-pinned' : 'data-view';
    let id = stem;
    while (this.modules.has(id)) id = `${stem}-${++this._moduleCounter}`;
    return id;
  }

  /**
   * Applies a DataSource to the single reusable Explorer data module and all
   * presentation followers. Query, Filter and Dataset sources replace the
   * contents of this one data view; they do not create additional data panes.
   *
   * @param {object} source DataSource emitted by a Filter Form search, saved filter, or a presentation.
   * @param {object} [syncOptions] Options forwarded to `SyncEngine#setDataSource`; `values`: what the Filter Form of a
   *        parameterized query is filled with.
   * @returns {Promise<object|null>} Reusable data module.
   */
  async activateDataSource(source, syncOptions = {}) {
    if (!source) {
      return null;
    }

    const panelBefore = this._currentQuerySourcePanel();
    // without the inline editor (configuration) the changes of the draft are dropped, no question (2026-12-16)
    if (this.isInlineSourceEditor() && panelBefore?.isDirty?.() && syncOptions.allowDirty !== true) {
      const draftBefore = panelBefore.getDraftDataSource?.();
      const isSavedSource = draftBefore?.reference?.type === 'source' && Number(draftBefore.reference.id) > 0;
      const hasConfiguredFields = panelBefore.hasConfiguredFields?.() === true;
      if (isSavedSource || hasConfiguredFields) {
        const mayContinue = await this._confirmQuerySourceNavigation(panelBefore);
        if (!mayContinue) return null;
      }
    }

    const requestedSource = normalizeDataSource(source);
    // a published page: a parameterized source is run from its Filter Form in HFilter
    if (hasQueryParameters(requestedSource.request?.q) && this.publishedFilter) return null;
    if (hasQueryParameters(requestedSource.request?.q) && panelBefore) {
      // opens the Filter Form, which reveals the pane
      panelBefore.setDataSource(requestedSource, { values: syncOptions.values || null });
      return null;
    }

    // the same source is run again: fresh data in every module, which keeps its page, view and selection (plan 42)
    const again = !syncOptions.origin || syncOptions.origin === 'query-source-editor';
    const isRerun = (value) => again && Boolean(this.sync.dataSource) && isSameRun(this.sync.dataSource, value);
    // always counted now: the count of the record types list or of the history can be old, and the notice about added
    // records compares with it (plan 42, B8)
    const dataSource = await this._withResultCount(requestedSource, { recount: true });
    const key = dataSource.reference?.key;
    if (key) this.resolvedRequests.set(key, { request: structuredClone(dataSource.request), meta: { ...(dataSource.meta || {}) } });
    // a source of "Selected" that was added hidden: its layers are shown from its first run (plan 21b)
    if (key && this.workspace?.reveal(key)) await this._syncWorkspaceMap();
    let dataModule = this.layout.findCurrentResultDataModule();
    const rerun = Boolean(dataModule) && isRerun(dataSource);

    if (!dataModule) {
      dataModule = await this._createDataModule(dataSource, { role: 'current' });
    }

    // changed settings belong to the source they were made in; kept while its draft or its current copy runs
    if (this._changedSettings?.key !== key || !(syncOptions.keepEditorDraft || syncOptions.keepSettings)) this._changedSettings = null;

    // Every module's IframeModuleAdapter.setDataSource() brackets its own
    // call with setLoading(true)/setLoading(false), so every caller here
    // (saved filter/source/record-type selection, a Filter Form search) gets
    // a consistent loading indicator without this method managing one itself.
    this._forgetResultChanges();
    if (rerun) {
      await this.sync.refreshResult({ meta: dataSource.meta || {}, dataModuleId: dataModule.id });
    } else {
      await this.sync.setDataSource(dataSource, {
        ...syncOptions,
        preserveDataViews: true,
        dataModuleId: dataModule.id
      });
    }

    if (!this._dbDefs && !dataSource.title) await this._ensureDbDefs().catch(() => null);
    this._addToHistory(dataSource);
    this.controlPanel?.refreshNavigationLists?.();

    this.layout.activateModule(dataModule.id);
    if (syncOptions.keepEditorDraft !== true && this.querySourcePanel) {
      this.querySourcePanel.setDataSource(dataSource);
      this.showQuerySourcePanel();
    }
    this.controlPanel?.refreshActiveTool?.();
    return dataModule;
  }

  /**
   * Add or remove a persistent reference from Favorites.
   *
   * @param {object} reference Persistent reference (filter/recordtype/source).
   * @param {string|null} [title] Explicit title override when adding.
   * @returns {boolean} True when the reference is now favorited, false when it was just removed.
   */
  toggleFavorite(reference, title = null) {
    const removed = this.favorites.has(reference);
    if (removed) this.favorites.remove(reference);
    else this.favorites.add(reference, { title });
    this.controlPanel?.refreshNavigationLists?.();
    return !removed;
  }

  /**
   * Start without a DataSource in the bootstrap state: reopen the most recent
   * history entry (a parameterized query opens the Filter Form, any other runs at
   * once), or on the very first visit show the welcome popup (plan 11).
   *
   * @private
   * @returns {Promise<void>}
   */
  async _startUp() {
    // on a website page (plan 27a) neither the visitor's own last query nor the welcome popup
    if (this.config.published) return;
    // a story map opened by the CMS designer (plan 27q1 §2.4): ?tool=storymap&preset=<id>
    const params = new URLSearchParams(globalThis.location?.search || '');
    if (params.get('tool') === 'storymap' && Number(params.get('preset')) > 0) {
      this.container?.classList?.remove('h-explorer-booting');
      await this.openStoryMap(Number(params.get('preset'))).catch((error) => HMsg.showMsgErr?.(error?.message || String(error)));
      return;
    }
    // a crosstab opened by the CMS designer (plan 27q2 §8, §17): ?tool=crosstabs[&preset=<id>], the designer full screen
    if (params.get('tool') === 'crosstabs') {
      this.container?.classList?.remove('h-explorer-booting');
      await this.openCrosstabs(Number(params.get('preset')) || 0).catch((error) => HMsg.showMsgErr?.(error?.message || String(error)));
      return;
    }
    const last = this.history.list()[0];
    if (last?.dataSource) {
      // the workspace is ready: the query's progress is the Query Source loading
      // veil (with Stop), not the start-up indicator over the whole screen
      this.container?.classList?.remove('h-explorer-booting');
      this.querySourcePanel?.setLoading(true);
      try { await this.activateHistoryEntry(last); }
      catch (error) { if (error?.name !== 'AbortError') HMsg.showMsgErr?.(error?.message || String(error)); }
      finally { this.querySourcePanel?.setLoading(false); }
      return;
    }
    if (new ExplorerWelcome().isFirstVisit()) this.showWelcome();
  }

  /**
   * Show the query trace in the West region, below the Query Source editor (Query
   * tracer in the Explorer configuration dialog). A docked list covers it.
   *
   * @returns {void}
   */
  /**
   * The tag manager of the current user (plan 20, Phase 4a): add, rename, merge and delete
   * personal and group tags; a usage count searches the records of the tag.
   *
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageTags() {
    const dbdefs = await this._ensureDbDefs().catch(() => null);
    return openTagManager({
      apiClient: this.apiClient,
      dbdefs,
      onSearchTag: (tag) => void this.showDatasource({
        reference: { type: 'query' },
        title: `${$HR('Tag')}: ${tag.name}`,
        request: { q: [{ tag: tag.id }] }
      }),
      onChange: () => void this._tagsChanged(0)
    });
  }

  /**
   * The users or the groups of the database in the record manager (plan 20, Phase 4d); after
   * a change the users and groups of the pickers load again.
   *
   * @param {'user'|'group'} type Users or groups.
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageUsersOrGroups(type) {
    try {
      const dbdefs = await this._ensureDbDefs();
      const { openUserGroupManager } = await import('../ui/ExplorerUserGroupManager.js');
      await openUserGroupManager(type, {
        apiClient: this.apiClient,
        dbdefs,
        baseUrl: this.config.baseUrl,
        database: this.config.database,
        onChange: () => this.userGroups?.load()
      });
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /** "Manage users" (plan 20, Phase 4d). */
  manageUsers() {
    return this.manageUsersOrGroups('user');
  }

  /** "Manage groups" (plan 20, Phase 4d). */
  manageGroups() {
    return this.manageUsersOrGroups('group');
  }

  /**
   * The registered files of the database in the record manager (plan 20 §10.12).
   *
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageFiles() {
    try {
      await this.recordEditing.manageFiles();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * The Query Source manager (plan 21a): filter, Filter Builder, full editor, delete. The Query Source
   * list and the navigation lists are loaded again after each change.
   *
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageQuerySources() {
    try {
      await this.recordEditing.manageQuerySources({ onChanged: () => void this._querySourcesChanged() });
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /** @private Read the saved workspaces; a failure leaves the built-in ones. */
  async _loadWorkspaces() {
    try {
      await this.workspaces?.load();
    } catch (error) {
      if (error?.name !== 'AbortError') console.warn('Workspaces could not be loaded', error);
    }
  }

  /** @returns {boolean} Whether the user can add and change workspaces (plan 21b). */
  canEditWorkspaces() {
    return this.workspaces?.available === true && this.canEditRecordType('RT_PRESENTATION_SET') === true;
  }

  /**
   * Whether the user may change a saved workspace, by its owner as the server does (RecordRepository::editableIds):
   * Everyone, the user, one of their groups; an administrator all. The extra edit groups of a record are not known here.
   *
   * @param {number|string} id
   * @returns {boolean}
   */
  canEditWorkspace(id) {
    const workspace = this.canEditWorkspaces() ? this.workspaces.get(id) : null;
    const user = this.userGroups?.data;
    if (!workspace || !(Number(user?.currentUserId) > 0)) return false;
    const owner = workspace.ownerGroupId;
    return user.isDbAdmin === true || owner === 0 || owner === Number(user.currentUserId)
      || (user.groups || []).some((group) => Number(group.id) === owner && ['member', 'admin'].includes(group.role));
  }

  /**
   * Choose a workspace for the Query Sources list; its "Active on start" source runs (plan 21b, decision 4).
   *
   * @param {string|number} key `all` or the id of a saved workspace.
   * @returns {Promise<void>}
   */
  async chooseWorkspace(key) {
    this.workspaces?.setCurrent(key);
    this.controlPanel?.refreshNavigationLists?.();
    const active = this.workspaces?.get(key)?.settings.active;
    const item = active ? this.workspaces.items(key).find((entry) => entry.key === active) : null;
    if (!item) return;
    try {
      await this.clearCurrentResult?.();
      await this.activateQuerySource(item.id);
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * The editor of a workspace (plan 21b).
   *
   * @param {number} [id] 0: a new one.
   * @param {{fromSelected?: boolean, show?: boolean}} [options] `fromSelected`: a new one with the sources of "Selected";
   *        `show`: the list of Explorer changes to the saved workspace.
   * @returns {Promise<number|null>} The record id; null when cancelled.
   */
  async openWorkspaceEditor(id = 0, { fromSelected = false, show = false } = {}) {
    try {
      // the CMS designer can ask for one made after the start
      if (Number(id) && !this.workspaces?.get(id)) await this._loadWorkspaces();
      const stored = Number(id) ? this.workspaces?.get(id) : null;
      if (Number(id) && !stored) throw new Error($HR('The workspace does not exist or you cannot see it'));
      // not an error of the server after the work is done
      if (stored && !this.canEditWorkspace(id)) throw new Error($HR('You can not edit this workspace: it belongs to another user or group'));
      const dbdefs = await this._ensureDbDefs();
      const selected = this.selectedSources();
      const { openWorkspaceEditor } = await import('../workspaces/WorkspaceEditor.js');
      const recordId = await openWorkspaceEditor({
        workspace: stored || { id: 0, title: '', names: [], settings: workspaceSettings({
          items: fromSelected ? selected.map((item) => ({ kind: 'source', id: item.id, title: item.title })) : [], search: true
        }) },
        selected,
        readSources: (ids) => querySourceInfo(this.apiClient, ids, Number(dbdefs?.dbconst?.('DT_NAME')) || 0),
        browseSources: () => this.recordEditing.browseRecords({
          recordTypes: [Number(dbdefs?.dbconst?.('RT_QUERY_SOURCE'))], selectMode: 'select_multi', title: $HR('Select Query Sources')
        }),
        otherNames: this.workspaces.list().filter((item) => item.id !== stored?.id).map((item) => item.title),
        save: (workspace) => saveWorkspace(workspace, { apiClient: this.apiClient, dbdefs })
      });
      if (!recordId) return null;
      await this._loadWorkspaces();
      if (show) this.controlPanel?.showWorkspace?.(recordId);
      else this.controlPanel?.refreshNavigationLists?.();
      HMsg.showMsgFlash?.($HR('Saved'), { showDelay: 1500 });
      return recordId;
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return null;
    }
  }

  /**
   * The query sources of the per-browser workspace ("Selected") by their current names.
   *
   * @returns {Array<{id: number, title: string}>}
   */
  selectedSources() {
    return this.workspace.list().filter((entry) => entry.reference?.type === 'source').map((entry) => {
      const id = Number(entry.reference.id);
      return { id, title: this.querySources?.get?.(id)?.title || entry.title };
    });
  }

  /**
   * Save "Selected" as a workspace; afterwards it can be cleared (it stays unless the user chooses Clear).
   *
   * @returns {Promise<void>}
   */
  async saveSelectedAsWorkspace() {
    const id = await this.openWorkspaceEditor(0, { fromSelected: true, show: true });
    if (id) await this.clearSelectedSources('The workspace is saved. Clear Selected too? Its layers are removed from Map and Timeline.');
  }

  /**
   * Clear "Selected" after a question.
   *
   * @param {string} [question]
   * @returns {Promise<void>}
   */
  async clearSelectedSources(question = 'Remove all Query Sources from Selected? Their layers are removed from Map and Timeline.') {
    const { askChoice } = await import('#shared/ui/askChoice.js');
    if ((await askChoice(question, $HR('Clear Selected'), [['clear', $HR('Clear')]])) !== 'clear') return;
    this.workspace.clear();
    this.controlPanel?.refreshNavigationLists?.();
    await this._syncWorkspaceMap();
  }

  /**
   * Add the query sources of a saved workspace to "Selected". A workspace can have dozens of them: their layers on Map and
   * Timeline are hidden (nothing is loaded) until the source is run or the user shows the layer. The ones already there keep
   * their settings. Only the first ones when "Selected" gets full.
   *
   * @param {number|string} id
   * @returns {Promise<number>} How many were added.
   */
  async copyWorkspaceToSelected(id) {
    const all = (this.workspaces?.items(id) || []).filter((item) => !this.workspace.has(item.key));
    const items = all.slice(0, this.workspace.room());
    for (const item of items) this.workspace.add({ type: 'source', id: item.id }, { title: item.title, hidden: true });
    const added = `${$HR('Query Sources added to Selected:')} ${items.length}`;
    if (items.length < all.length) HMsg.showMsgErr?.(`${added}. ${$HR('Not added:')} ${all.length - items.length}. ${selectedFullText()}`);
    else HMsg.showMsgFlash?.(added, { showDelay: 2000 });
    if (items.length) {
      this.controlPanel?.refreshNavigationLists?.();
      await this._syncWorkspaceMap();
    }
    return items.length;
  }

  /**
   * The Workspace manager (plan 21b).
   *
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageWorkspaces() {
    try {
      await this.recordEditing.manageWorkspaces({
        editWorkspace: (id) => this.openWorkspaceEditor(id),
        onChanged: () => void this._loadWorkspaces().then(() => this.controlPanel?.refreshNavigationLists?.())
      });
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /**
   * The Quick editor of a Query Source (plan 21a): Add and the pen of the Query Source list.
   *
   * @param {number|string} [id] Record id; 0 = a new Query Source.
   * @param {{addTo?: string|null}} [options] The workspace a new one is added to: `selected` or the id of a saved one.
   * @returns {Promise<void>}
   */
  async quickEditQuerySource(id = 0, { addTo = null } = {}) {
    try {
      const result = await this.recordEditing.quickEditQuerySource(id);
      const recordId = Number(id) || 0;
      if (!recordId && addTo && result?.saved === true && Number(result.recordId) > 0) {
        await this._addSourceToWorkspace(Number(result.recordId), addTo);
        return;
      }
      // the current one: shown with its new query and settings, as after Update of the editor (not over a changed draft)
      if (result?.saved !== true || !(recordId > 0) || this._currentSourceId() !== recordId
        || this.querySourcePanel?.isDirty?.()) return;
      const before = this.querySourcePanel?.getDraftDataSource?.() || this.sync.dataSource;
      const saved = await this._querySourceSaved(recordId);
      if (!saved) return;
      if (sameSearch(saved, before)) await this._adoptSavedSettings(saved, recordId);
      else await this.activateDataSource(saved);
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
    }
  }

  /** @private Names of the other items of the list a record belongs to: Query Sources or workspaces; null for other records. */
  _otherNames(rectypeId, recordId = 0) {
    const others = (list) => list.filter((item) => Number(item.id) !== Number(recordId)).map((item) => item.title);
    if (Number(rectypeId) === Number(this._dbDefs?.dbconst?.('RT_QUERY_SOURCE'))) return others(this.querySources?.list?.() || []);
    return this.workspaces?.get(recordId) ? others(this.workspaces.list()) : null;
  }

  /**
   * A new Query Source goes to the workspace chosen in the Query Sources list (plan 21b, review 5); nothing for All Query
   * Sources, or without the right to change it. It stays saved when it can not be added.
   *
   * @private
   * @param {number|null} id Its record.
   * @returns {Promise<void>}
   */
  async _addToCurrentWorkspace(id) {
    const key = this.workspaces?.currentKey;
    if (!(Number(id) > 0) || !this.canEditWorkspace(key)) return;
    try {
      await this._addSourceToWorkspace(Number(id), key);
      HMsg.showMsgFlash?.(`${$HR('Added to workspace:')} ${this.workspaces.get(key)?.title || ''}`, { showDelay: 2000 });
    } catch (error) {
      HMsg.showMsgErr?.(error?.payload?.message || error?.message || String(error));
    }
  }

  /** @private Add a new Query Source at the end of "Selected" or of a saved workspace, and show the lists again. */
  async _addSourceToWorkspace(id, key) {
    await this._querySourcesChanged();
    const title = this.querySources?.get?.(id)?.title || `#${id}`;
    if (key === 'selected') {
      this.addDataSourceToWorkspace({ reference: { type: 'source', id } }, { title });
      return;
    }
    // as it is stored now: just read again
    const workspace = this.workspaces?.get(key);
    if (!workspace) throw new Error($HR('The workspace does not exist or you cannot see it'));
    if (workspace.settings.items.some((item) => item.id === id)) return;
    const settings = workspaceSettings({ ...workspace.settings, tree: [...workspace.settings.tree, { kind: 'source', id, title }] });
    await saveWorkspace({ ...workspace, settings }, { apiClient: this.apiClient, dbdefs: await this._ensureDbDefs() });
    await this._loadWorkspaces();
    this.controlPanel?.refreshNavigationLists?.();
  }

  /**
   * A new Query Source of some records (Save selection / collection as Query Source of the Data module,
   * 2026-12-14): the Quick editor (plan 21a) with the name and the query `[{"ids":"…"}]` filled in.
   *
   * @param {Array<number|string>} ids Record ids.
   * @param {{title?: string}} [options] Name of the new Query Source.
   * @returns {Promise<{saved: boolean, recordId: number|null}>}
   */
  async saveSelectionAsSource(ids, { title = '' } = {}) {
    const list = [...new Set((ids || []).map(Number).filter((id) => id > 0))];
    try {
      if (!list.length) throw new Error($HR('No records'));
      if (!this.canSaveSources()) throw new Error($HR('Source editor is not available'));
      const dbdefs = await this._ensureDbDefs();
      const name = Number(dbdefs.dbconst?.('DT_NAME')) || 0;
      const query = Number(dbdefs.dbconst?.('DT_QUERY_STRING')) || 0;
      if (!(query > 0)) throw new Error($HR('Query Source record type is not available'));
      const values = { [query]: JSON.stringify([{ ids: list.join(',') }]) };
      if (name > 0 && title) values[name] = title;
      const result = await this.recordEditing.quickEditQuerySource(0, { values });
      const recordId = Number(result?.recordId) || null;
      if (result?.saved) {
        await this._querySourcesChanged();
        await this._addToCurrentWorkspace(recordId);
      }
      return { saved: result?.saved === true, recordId };
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return { saved: false, recordId: null };
    }
  }

  /** @private Load the Query Sources again and show the lists (a change in the manager, plan 21a). */
  async _querySourcesChanged() {
    try {
      await this.querySources?.load?.();
      // the pickers and workspaces show the changed sources too (plan 21b)
      clearQueryChoiceCache(this.apiClient);
      this._hiddenSources?.clear();
      await this._loadWorkspaces();
      this.controlPanel?.refreshNavigationLists?.();
    } catch (error) {
      console.warn('Query sources could not be reloaded', error);
    }
  }

  /**
   * Tags changed (the tag manager, or the Tags panel of a record editor): the tag lists
   * (HDbDefs, filters by tag) load again, and a Record View that shows the record (any
   * record for a change in the manager) shows its tags again.
   *
   * @param {number} recordId The tagged record, or 0.
   * @returns {Promise<void>}
   */
  async _tagsChanged(recordId) {
    try {
      await this.userGroups?.load();
    } catch (error) {
      if (error?.name !== 'AbortError') console.warn('Tags could not be reloaded', error);
    }
    for (const module of this.modules.values()) {
      if (module.type !== 'recordview') continue;
      const shown = Number(module.api?.getState?.()?.recordId) || 0;
      if (shown > 0 && (!recordId || shown === Number(recordId))) await module.api?.setRecord?.(shown);
    }
  }

  showQueryTrace() {
    const dock = this.authoringDock;
    if (!dock) return;
    if (!this.queryTracePanel) {
      this.queryTracePanel = new QueryTracePanel({
        monitor: this.requestMonitor,
        onClose: () => this.hideQueryTrace()
      });
      // own host element: the panel replaces its container's class, and the dock's
      // trace host must keep its classes (and its [hidden] rule)
      const host = document.createElement('div');
      dock.traceElement.replaceChildren(host);
      this.queryTracePanel.attach(host).render();
      this.requestMonitor.traceEnabled = readTracePreference();
    }
    dock.setTraceShown(true);
    writeTraceShown(true);
  }

  /** Close the query trace; requests stop asking for server timings. */
  hideQueryTrace() {
    const panel = this.queryTracePanel;
    this.queryTracePanel = null;
    void panel?.destroy?.();
    this.authoringDock?.traceElement.replaceChildren();
    this.authoringDock?.setTraceShown(false);
    if (this.requestMonitor) this.requestMonitor.traceEnabled = false;
    writeTraceShown(false);
  }

  /** @returns {boolean} Whether the simplified interface ("Interface for dummies (v7 like)") is on. */
  isSimplifiedUI() {
    return this.uiConfigValue?.isSimplifiedUI === true;
  }

  /**
   * @returns {boolean} Whether the Query Source editor shows its inline presentation settings (configuration
   *          *Inline Query Source editor*, advanced interface only, 2026-12-14).
   */
  isInlineSourceEditor() {
    return !this.isSimplifiedUI() && this.uiConfigValue?.inlineSourceEditor === true;
  }

  /**
   * Apply the simplified interface (or leave it): fewer toolbar buttons (root class
   * `h-explorer-simplified`), the Query Source editor's simple button row, no query
   * tracer. Its toolbar and layout come with the configuration (`effectiveUiConfig`).
   *
   * @returns {void}
   */
  applySimplifiedUI() {
    const on = this.isSimplifiedUI();
    this.container?.classList.toggle('h-explorer-simplified', on);
    // the editor is always horizontal (its north pane, or inside Result)
    this.authoringDock?.setForcedPlacement(on ? 'north' : null);
    this.querySourcePanel?.setSimplified?.(on);
    if (on && this.queryTracePanel) this.hideQueryTrace();
  }

  /** @returns {boolean} Whether the query trace is open (it may be covered by a docked list). */
  isQueryTraceShown() {
    return Boolean(this.queryTracePanel) && this.authoringDock?.isTraceShown() === true;
  }

  /**
   * Open a module's configuration form in Explorer's window (host action `openConfiguration`,
   * plan 29), a lazy chunk with the module's configuration entry. In publication mode the
   * page is published here (the module gives its settings and state).
   *
   * @param {{moduleType: string, mode?: string, value?: object, state?: object, title?: string, simplified?: boolean}} request
   * @returns {Promise<object|null>} The settings (configuration) or the publication; null when cancelled.
   */
  async openModuleConfiguration(request = {}) {
    // one form at a time: a second click while it is open gives the same result
    if (this._moduleConfiguration) return this._moduleConfiguration;
    this._moduleConfiguration = this._openModuleConfiguration(request).finally(() => { this._moduleConfiguration = null; });
    return this._moduleConfiguration;
  }

  /** @private The form of openModuleConfiguration. */
  async _openModuleConfiguration(request) {
    const { openModuleConfiguration } = await import('../modules/moduleConfigurations.js');
    return openModuleConfiguration(request, {
      baseUrl: this.config.baseUrl,
      database: this.config.database,
      apiClient: this.apiClient,
      language: this.config.language,
      openWebsiteManager: (options) => this.openWebsiteManager(options),
      // the form inputs (extent picker...) and the symbology editors of Explorer's window
      formServices: async () => (await this.recordEditing?.formServices?.()) || {},
      editSymbology: (value, options) => this.recordEditing.symbology.edit(value, options)
    });
  }

  /**
   * Show a module's user manual over Explorer (the module asked from its iframe,
   * see `useHostHelp`). The module resolves the manual's URL: it is in its bundle.
   *
   * @param {{moduleName?: string, url?: string, anchor?: string|null}} [request] Manual to show.
   * @returns {boolean} Whether a manual was shown.
   */
  openModuleHelp({ moduleName = 'module', url = '', anchor = null } = {}) {
    if (!url) return false;
    this._moduleHelp?.close();
    this._moduleHelp = new InlineHelp({ parent: this.container, moduleName, url });
    this._moduleHelp.open(anchor);
    return true;
  }

  /** Show the welcome popup (first visit, or Getting started in the configuration dialog). */
  showWelcome() {
    new ExplorerWelcome({ onGettingStarted: () => this.openGettingStarted() }).open();
  }

  /**
   * Getting started: the guided tour over the Explorer interface (plan 11). The
   * Query Source editor's More state is restored when the tour closes.
   *
   * @param {number} [index=0] Step to start with.
   * @returns {Promise<boolean>} Whether the tour opened.
   */
  async openGettingStarted(index = 0) {
    if (this._tour?.isOpen()) return true;
    const editor = this.querySourcePanel?.editor;
    const expanded = editor?.isExpanded?.();
    const base = String(getAssetBaseUrl() || '').replace(/\/+$/, '');
    const language = getActiveLanguage();
    const suffix = language.charAt(0).toUpperCase() + language.slice(1);
    this._tour = new ExplorerTour({
      steps: explorerTourSteps(this),
      topics: explorerTourTopics(),
      // texts per language; the English file when a translation is missing
      loadText: () => loadTourText(`${base}/explorerGettingStarted${suffix}.htm`, `${base}/explorerGettingStartedEng.htm`),
      onReadMore: (anchor) => this.openManual(anchor),
      isCompact: () => this.compactMode?.active === true,
      onClose: () => { if (expanded != null) editor?.setExpanded(expanded); }
    });
    return this._tour.start(index);
  }

  /**
   * Open the Explorer manual, optionally at a section.
   *
   * @param {string|null} [anchor] Section id in the manual.
   */
  openManual(anchor = null) {
    this._manualHelp ||= new InlineHelp({ parent: this.container, moduleName: 'explorer' });
    this._manualHelp.open(anchor);
  }

  /**
   * Put a DataSource that was run on top of the history; the result of a Filter Form with its parameterized query.
   *
   * @private
   * @param {object} source DataSource.
   * @returns {void}
   */
  _addToHistory(source) {
    this.history?.add(source, this.querySourcePanel?.parameterSearch?.(source) || null);
  }

  /**
   * Activate a datasource from a history entry. A Filter Form search opens its form with the same values: the filled
   * query never comes into the editor, where Update would write it over the saved one (2027-01-02).
   *
   * @param {{dataSource?: object}} entry History entry; see `DataSourceHistory#list`.
   * @returns {Promise<object|null>} Reusable data module, or `null` when the entry has no datasource.
   */
  async activateHistoryEntry(entry) {
    const dataSource = entry?.dataSource;
    if (!dataSource) return null;
    const { q, values = null } = entry.search || {};
    if (hasQueryParameters(q)) {
      return this.activateDataSource({ ...dataSource, request: { ...dataSource.request, q } }, { values });
    }
    // an entry stored before 2027-01-02 has the filled query only: the saved one is read
    const template = lostQueryParameters(dataSource.request?.q, dataSource.presentation?.filterForm)
      ? await this._parameterizedTemplate(dataSource) : null;
    return this.activateDataSource(template || dataSource);
  }

  /**
   * Resolve and activate a datasource from a workspace entry.
   *
   * @param {object} entry Workspace entry; see `ExplorerWorkspace#list`.
   * @returns {Promise<object|null>} Reusable data module, or `null` when the entry can't be resolved.
   */
  async activateWorkspaceEntry(entry) {
    const dataSource = await this.workspace.resolve(entry);
    return dataSource ? this.activateDataSource(dataSource) : null;
  }

  /**
   * Add a datasource (or the currently active one) to the workspace.
   *
   * @param {object|null} [source] Datasource to add; defaults to `this.sync.dataSource`.
   * @param {object} [options] Options forwarded to `ExplorerWorkspace#add`.
   * @returns {object|null} The stored workspace entry, or `null` when there was nothing to add or it is full (a message).
   */
  addDataSourceToWorkspace(source = null, options = {}) {
    const value = source || this.sync.dataSource;
    const sourceId = value?.reference?.type === 'source' ? Number(value.reference.id) : 0;
    if (!(sourceId > 0)) return null;
    const entry = this.workspace.add(value, options);
    if (entry) {
      this.controlPanel?.refreshNavigationLists?.();
      void this._syncWorkspaceMap();
    } else if (this.workspace.room?.() === 0) HMsg.showMsgErr?.(selectedFullText());
    return entry;
  }

  /**
   * Remove a workspace entry.
   *
   * @param {object|string} sourceOrKey Datasource, entry, reference, or key string identifying the entry.
   * @returns {boolean} True when an entry was found and removed.
   */
  removeDataSourceFromWorkspace(sourceOrKey) {
    const removed = this.workspace.remove(sourceOrKey);
    if (removed) {
      this.controlPanel?.refreshNavigationLists?.();
      void this._syncWorkspaceMap();
    }
    return removed;
  }

  /**
   * Whether a datasource (or the currently active one) is in the workspace.
   *
   * @param {object|null} [source] Datasource to check; defaults to `this.sync.dataSource`.
   * @returns {boolean} True when the source is present in the workspace.
   */
  isDataSourceInWorkspace(source = null) {
    return this.workspace.has(source || this.sync.dataSource);
  }

  /**
   * Persist module-owned presentation state for a workspace entry.
   *
   * @param {object} source Datasource (carrying `.presentation`) identifying the entry to update.
   * @param {{refresh?: boolean}} [options] `refresh`: the source itself was changed, the modules get it also when the
   *        presentation is the same.
   * @returns {object|null} The updated entry, or `null` when not found.
   */
  updateDataSourceInWorkspace(source, { refresh = false } = {}) {
    const before = JSON.stringify(this.workspace.get(source));
    const updated = this.workspace.update(source, source?.presentation);
    if (updated && (refresh || JSON.stringify(updated) !== before)) {
      this.controlPanel?.refreshNavigationLists?.();
      this._workspaceSync = Promise.resolve(this._syncWorkspaceMap());
      this._workspaceSync.catch(() => {});
    }
    return updated;
  }

  /**
   * Resolve every workspace entry to an executable DataSource with a result count.
   * A parameterized query gets the request of its last Filter Form search; before
   * the first search it keeps its template, which Map and Timeline do not load.
   *
   * @returns {Promise<Array<object>>} Resolved workspace datasources.
   */
  async getWorkspaceDataSources() {
    const values = await Promise.all(this.workspace.list().map((entry) => this._workspaceSource(entry)));
    return Promise.all(values.filter(Boolean).map((source) => {
      // the count chooses the layer loaded by map extent: not needed for a hidden one
      if (source.presentation?.map?.visible === false) return source;
      if (!hasQueryParameters(source.request?.q)) return this._withResultCount(source);
      const resolved = this.resolvedRequests.get(source.reference?.key);
      if (!resolved || hasQueryParameters(resolved.request?.q)) return source;
      return normalizeDataSource({
        ...source,
        request: structuredClone(resolved.request),
        meta: { ...(source.meta || {}), ...resolved.meta }
      });
    }));
  }

  /** @private The DataSource of a Workspace entry; a hidden one is read once, until the Query Sources change. */
  async _workspaceSource(entry) {
    const { map, timeline } = entry.presentation || {};
    if (map?.visible !== false || timeline?.visible !== false) return this.workspace.resolve(entry);
    const key = `${entry.key} ${JSON.stringify(entry.presentation)}`;
    if (!this._hiddenSources.has(key)) {
      const source = await this.workspace.resolve(entry);
      if (!source) return null;
      this._hiddenSources.set(key, source);
    }
    return structuredClone(this._hiddenSources.get(key));
  }

  /**
   * Fetch and attach a result count to a datasource's metadata, when not already present.
   *
   * @private
   * @param {object} source Datasource to annotate.
   * @param {{recount?: boolean}} [options] `recount`: the count it has can be old and is not used (plan 42).
   * @returns {Promise<object>} The datasource, with `meta.count` set when the count request succeeded.
   */
  async _withResultCount(source, { recount = false } = {}) {
    if (recount) {
      const { count: _old, ...meta } = source.meta || {};
      source = { ...source, meta };
    } else if (Number.isFinite(Number(source?.meta?.count))) return source;
    const request = source?.request || {};
    const query = { q: request.q };
    if (request.filter != null) query.filter = request.filter;
    try {
      const payload = await aggregate(this.apiClient, 'count', query);
      const count = Number(payload?.count ?? payload?.total ?? payload?.records_count
        ?? (typeof payload === 'number' ? payload : NaN));
      if (Number.isFinite(count) && count >= 0) {
        return normalizeDataSource({
          ...source,
          meta: { ...(source.meta || {}), count }
        });
      }
    } catch { /* count only selects the viewport-loading candidate */ }
    return source;
  }

  /**
   * Push the resolved workspace datasource list to the map module.
   *
   * @private
   * @param {import('./ExplorerModule.js').ExplorerModule|null} [module] Target map module; defaults to the first mounted map module.
   * @returns {Promise<boolean>} True when the map module accepted the update.
   */
  async _syncWorkspaceMap(module = null) {
    const targets = module ? [module] : [...this.modules.values()].filter((item) => ['map', 'timeline'].includes(item.type));
    // simplified interface: Map and Timeline show the current result only, no Workspace sources
    const sources = this.isSimplifiedUI() ? [] : await this.getWorkspaceDataSources();
    return Promise.all(targets.map((target) => target.setWorkspaceDataSources?.(sources)));
  }

  /**
   * Resolve and activate an arbitrary datasource-like value requested by a presentation module.
   *
   * @param {object} source Datasource-like value; see `_resolveRequestedDataSource`.
   * @returns {Promise<object|null>} Reusable data module, or `null` when unresolved.
   */
  async showDatasource(source, options = {}) {
    const requested = await this._resolveRequestedDataSource(source);
    if (!requested) return null;
    const dataSource = this._withCurrentSettings(requested);
    // a Workspace layer/band keeps the result of a parameterized source: show its Filter
    // Form filled with the values of that search, with the result, not the resolved query
    const template = this._withCurrentSettings(await this._parameterizedTemplate(dataSource));
    const values = template ? this.querySourcePanel.lastParameterValues(dataSource.reference.key) : null;
    if (values) {
      this.querySourcePanel.setDataSource(template, { values, keepResults: true });
      this.showQuerySourcePanel();
      return this.activateDataSource(dataSource, { ...options, keepEditorDraft: true });
    }
    return this.activateDataSource(template || dataSource, { ...options, keepSettings: true });
  }

  /**
   * The saved parameterized query of a resolved Query Source (its `$X$` values filled).
   *
   * @private
   * @param {object} dataSource Resolved DataSource.
   * @returns {Promise<object|null>} The saved source with its template, or null.
   */
  async _parameterizedTemplate(dataSource) {
    if (dataSource.reference?.type !== 'source' || !this.querySourcePanel
      || hasQueryParameters(dataSource.request?.q)) return null;
    try {
      const saved = await this.resolveDataSourceReference(dataSource.reference);
      return hasQueryParameters(saved?.request?.q) ? normalizeDataSource(saved) : null;
    } catch {
      return null;
    }
  }

  /**
   * Open the Saved Filter editor seeded with a datasource's (or the active) request.
   *
   * @param {object|null} [source] Datasource to save; defaults to `this.sync.dataSource`.
   * @returns {Promise<*>} Result of `editSavedFilter`.
   * @throws {Error} When there is no datasource to save.
   */
  async saveDatasourceAsFilter(source = null) {
    const dataSource = await this._resolveRequestedDataSource(source || this.sync.dataSource);
    if (!dataSource) throw new Error($HR('No data source to save'));
    return this.editSavedFilter(null, dataSource.request);
  }

  /**
   * Save a datasource (or the active one) as a Query Source record with the record
   * API (plan 14): a new record (POST), or an update (PATCH) of the fields the Query
   * Source editor owns, so the other fields of the record (summary, creators...) stay.
   *
   * @param {object|null} [source] Datasource to save; defaults to `this.sync.dataSource`.
   * @param {{id?: number}} [options] `id`: the Query Source record to update.
   * @returns {Promise<{saved: boolean, recordId: number|null, record: object|null}>}
   * @throws {Error} When there is nothing to save, the user cannot save, or the server refuses
   *         (the message lists the invalid fields).
   */
  async saveDatasourceAsSource(source = null, options = {}) {
    const dataSource = await this._resolveRequestedDataSource(source || this.sync.dataSource);
    if (!dataSource) throw new Error($HR('No data source to save'));
    if (!this.canSaveSources()) throw new Error($HR('Source editor is not available'));
    const dbdefs = await this._ensureDbDefs();
    const rectypeId = Number(dbdefs.dbconst?.('RT_QUERY_SOURCE')) || 0;
    if (!(rectypeId > 0)) throw new Error($HR('Query Source record type is not available'));
    const reference = dataSource.reference;
    const recordId = Number(options.id || (reference?.type === 'source' ? reference.id : 0)) || 0;
    // a new source is saved with the default fields (plan 43)
    const { details } = querySourceDetails(recordId > 0 ? dataSource
      : withSavedDefaults(dataSource, dbdefs, this._sourceDefaults()), dbdefs);
    return this._writeQuerySource(recordId, rectypeId, details);
  }

  /**
   * Write a Query Source record: PATCH of the given fields, or POST of a new record.
   *
   * @private
   * @param {number} recordId Record, 0 = a new one.
   * @param {number} rectypeId Record type of a new one.
   * @param {Object<string, Array>} details Fields.
   * @returns {Promise<{saved: boolean, recordId: number|null, record: object|null}>}
   * @throws {Error} When the server refuses (the message lists the invalid fields).
   */
  async _writeQuerySource(recordId, rectypeId, details) {
    const client = this.recordEditing.client;
    try {
      const result = recordId > 0
        ? await client.patch(recordId, { details })
        : await client.insert({ rec_ID: '0', rec_RecTypeID: String(rectypeId), details });
      return { saved: true, recordId: Number(result.record?.rec_ID) || recordId || null, record: result.record };
    } catch (error) {
      if (error instanceof RecordEditError && error.issues.length) {
        const messages = error.issues.filter((issue) => issue.severity !== 'warning').map((issue) => issue.message);
        throw new Error(`${$HR('The Query Source could not be saved')}: ${messages.join('; ') || error.message}`);
      }
      throw error;
    }
  }

  /**
   * Normalize an arbitrary datasource-like, workspace-entry-like, or reference-like value
   * requested by a presentation module into an executable DataSource.
   *
   * @private
   * @param {*} value Value to resolve.
   * @returns {Promise<object|null>} Resolved DataSource, or `null` when `value` is empty or unresolvable.
   */
  async _resolveRequestedDataSource(value) {
    if (!value) return null;
    if (value?.dataSource) return normalizeDataSource(value.dataSource);
    try {
      const normalized = normalizeDataSource(value);
      if (normalized.reference.type === 'source' && normalized.presentation?.data == null) {
        const resolved = await this.resolveDataSourceReference(normalized.reference);
        if (resolved) return normalizeDataSource({
          ...resolved,
          title: normalized.title || resolved.title,
          presentation: {
            ...(resolved.presentation || {}),
            map: { ...(resolved.presentation?.map || {}), ...(normalized.presentation?.map || {}) }
          }
        });
      }
      return normalized;
    } catch {
      const workspaceEntry = this.workspace.get(value);
      if (workspaceEntry) return this.workspace.resolve(workspaceEntry);
      const reference = value?.reference ?? value;
      return this.resolveDataSourceReference(reference);
    }
  }

  /**
   * Resolve and activate a favorite entry.
   *
   * @param {object} entry Favorite entry; see `DataSourceFavorites#list`.
   * @returns {Promise<object|null>} Reusable data module, or `null` when unresolved.
   */
  async activateFavorite(entry) {
    let dataSource;
    try { dataSource = await this.favorites.resolve(entry); } catch (error) { this._showOpenError(error); return null; }
    const module = dataSource ? await this.activateDataSource(dataSource) : null;
    this._showDataSourceWarnings(dataSource);
    return module;
  }

  /**
   * Resolve and activate a saved filter by id.
   *
   * @param {number|string} id Saved filter record id.
   * @returns {Promise<object|null>} Reusable data module, or `null` when unresolved.
   */
  async activateSavedFilter(id) {
    let dataSource;
    try { dataSource = await this.savedFilters.resolveDataSource(id, { origin: 'filter' }); } catch (error) { this._showOpenError(error); return null; }
    const module = dataSource ? await this.activateDataSource(dataSource) : null;
    this._showDataSourceWarnings(dataSource);
    return module;
  }

  /**
   * Show non-fatal warnings attached to a resolved DataSource (`meta.warnings`),
   * e.g. parts of a legacy saved filter that could not be converted.
   *
   * @private
   * @param {object|null} dataSource Resolved DataSource.
   * @returns {void}
   */
  _showDataSourceWarnings(dataSource) {
    const warnings = dataSource?.meta?.warnings;
    if (!Array.isArray(warnings) || !warnings.length) return;
    const body = document.createElement('div');
    const intro = document.createElement('p');
    intro.className = 'h-i18n';
    intro.textContent = $HR('Some parts of this filter could not be converted:');
    const list = document.createElement('ul');
    for (const warning of warnings) {
      const item = document.createElement('li');
      item.textContent = warning;
      list.append(item);
    }
    body.append(intro, list);
    HMsg.showMsgDlg(body, { title: dataSource.title || 'Saved filter', buttons: { [$HR('OK')]: () => HMsg.closeMsgDlg() } });
  }

  /**
   * Report a DataSource that cannot be opened, including a legacy query when available.
   *
   * @private
   * @param {Error} error Resolution error.
   * @returns {void}
   */
  _showOpenError(error) {
    if (error?.name === 'AbortError') return;
    const body = document.createElement('div');
    const message = document.createElement('p');
    message.textContent = error?.message || String(error);
    body.append(message);
    if (error?.legacyQuery) {
      const query = document.createElement('pre');
      query.className = 'h-explorer-legacy-query';
      query.textContent = error.legacyQuery;
      body.append(query);
    }
    HMsg.showMsgErr(body);
  }

  /**
   * List loaded record types.
   *
   * @param {object} [options] Options forwarded to `RecordTypeManager#list`.
   * @returns {Array<object>} Record types, or `[]` when not yet loaded.
   */
  getRecordTypes(options = {}) {
    return this.recordTypes?.list?.(options) || [];
  }

  /**
   * Build a DataSource that queries all records of a record type.
   *
   * @param {number|string} id Record type id.
   * @param {object} [options] Options forwarded to `RecordTypeManager#resolveDataSource`.
   * @returns {object|null} Resolved DataSource, or `null` when the record type is unknown.
   */
  dataSourceFromRecordType(id, options = {}) {
    return this.recordTypes?.resolveDataSource?.(id, options) || null;
  }

  /**
   * Activate the "all records of this type" datasource for a record type.
   *
   * @param {number|string} id Record type id.
   * @returns {Promise<object|null>} Reusable data module, or `null` when the record type is unknown.
   */
  async activateRecordType(id) {
    const dataSource = this.dataSourceFromRecordType(id, { origin: 'recordtype' });
    return dataSource ? this.activateDataSource(dataSource) : null;
  }

  /**
   * List loaded RT_QUERY_SOURCE sources.
   *
   * @param {object} [options] Options forwarded to `QuerySourceManager#list`.
   * @returns {Array<object>} Sources, or `[]` when not yet loaded.
   */
  getQuerySources(options = {}) {
    return this.querySources?.list?.(options) || [];
  }

  /**
   * Resolve and activate a query source by id.
   *
   * @param {number|string} id Source record id.
   * @returns {Promise<object|null>} Reusable data module, or `null` when unresolved.
   */
  async activateQuerySource(id) {
    const dataSource = await this.querySources?.resolveDataSource?.(id, { origin: 'source' });
    return dataSource ? this.activateDataSource(dataSource) : null;
  }

  /**
   * Resolve a persistent reference (filter/recordtype/source) to its current executable DataSource.
   *
   * @param {{type?: string, id?: number, key?: string}} reference Persistent reference to resolve.
   * @returns {Promise<object|null>} Resolved DataSource, or `null` when it cannot be resolved.
   */
  async resolveDataSourceReference(reference) {
    if (reference?.type === 'filter') {
      return this.savedFilters.resolveDataSource(reference.id, { origin: 'favorite' });
    }

    if (reference?.type === 'recordtype') {
      return this.recordTypes.resolveDataSource(reference.id, { origin: 'favorite' });
    }

    if (reference?.type === 'source') {
      return this.querySources.resolveDataSource(reference.id, { origin: 'source' });
    }

    if (dataSourceKey(this.sync.dataSource) === reference?.key) {
      return cloneDataSource(this.sync.dataSource);
    }

    const resolved = await this.config.hostBridge?.resolveDataSource?.(reference);
    return resolved ? normalizeDataSource(resolved) : null;
  }

  /**
   * Delegate to the host's Saved Filter editor, refreshing local state when it saves.
   *
   * @param {number|string|null} svsID Existing saved-filter id, or `null` to create one.
   * @param {*} [squery] Seed query/definition for the editor. A new filter with a
   *        parameterized query is refused (message): it belongs in a Query Source.
   * @returns {Promise<object|null>} Editor result, or `null` when the host returned nothing (or refused).
   * @throws {Error} When the host doesn't support editing saved filters.
   */
  async editSavedFilter(svsID, squery = null) {
    const bridge = this.config.hostBridge;
    if (!bridge || typeof bridge.editSavedFilter !== 'function') {
      throw new Error($HR('Saved Filter editor is not available'));
    }
    // a parameterized query (Filter Form) is not saved as a new Saved Filter: the legacy
    // format can not hold it; it is a Query Source (Artem, 2026-10-14)
    const isNew = !(Number(svsID) > 0);
    if (isNew && hasQueryParameters(squery && typeof squery === 'object' && !Array.isArray(squery) ? squery.q : squery)) {
      HMsg.showMsgDlg?.('A query with parameters (Filter Form) can not be saved as a Saved Filter. Save it as a Query Source.',
        { title: 'Save filter' });
      return null;
    }
    const result = await bridge.editSavedFilter(svsID, squery);
    if (result?.saved) {
      await this.savedFilters.load();
      this._savedFilterSaved(result);
      this.controlPanel?.refreshNavigationLists?.();
    }
    return result || null;
  }

  /**
   * Open the host's legacy search builder (searchBuilder.js) as a query designer.
   *
   * @param {string} [query=''] Query text it starts with.
   * @returns {Promise<string|null>} The composed query text, or null when closed without one.
   * @throws {Error} When the host has no search builder.
   */
  async openSearchBuilder(query = '') {
    const bridge = this.config.hostBridge;
    if (typeof bridge?.openSearchBuilder !== 'function') {
      throw new Error($HR('Search Builder is not available'));
    }
    const result = await bridge.openSearchBuilder({ query: String(query ?? '') });
    return result == null ? null : String(result);
  }

  /**
   * Open the host's faceted search wizard for a new faceted Saved Filter; the Saved
   * Filters are reloaded when it saves.
   *
   * @returns {Promise<object|null>} Editor result, or null.
   * @throws {Error} When the host has no faceted search wizard.
   */
  async editFacetedFilter() {
    const bridge = this.config.hostBridge;
    if (typeof bridge?.editFacetedFilter !== 'function') {
      throw new Error($HR('Faceted search wizard is not available'));
    }
    const result = await bridge.editFacetedFilter();
    if (result?.saved) {
      await this.savedFilters.load();
      this._savedFilterSaved(result);
      this.controlPanel?.refreshNavigationLists?.();
    }
    return result || null;
  }

  /** @returns {boolean} Whether the host faceted search wizard can be used (as the Saved Filter editor). */
  canEditFacetedFilters() {
    return hostCan(this.config.hostBridge, 'editFacetedFilter', 'canEditSavedFilters');
  }

  /**
   * @returns {boolean} Whether records can be edited: Explorer's record editor for a
   *          logged-in user (every record type, plan 21), else the host record editor.
   */
  canEditRecords() {
    return this.recordEditing?.canEditRecords() === true || hostCan(this.config.hostBridge, 'editRecord', 'canEditRecords');
  }

  /** @returns {boolean} Whether the host Saved Filter editor can be used. */
  canEditSavedFilters() {
    return hostCan(this.config.hostBridge, 'editSavedFilter', 'canEditSavedFilters');
  }

  /** @returns {boolean} Whether the host can save a Query Source record. */
  canSaveSources() {
    // the record API (plan 14): any logged-in user; the server checks the ownership
    return this.canEditRecordType('RT_QUERY_SOURCE');
  }

  /**
   * Whether records of a type can be edited: Explorer's record editor (logged-in
   * user, every type), or the legacy host editor.
   *
   * @param {number|string} recordType Record type id or code name (`RT_QUERY_SOURCE`).
   * @returns {boolean}
   */
  canEditRecordType(recordType) {
    return this.recordEditing?.canEditRecordType(recordType) === true;
  }

  /**
   * Edit a record: system records in Explorer's record editor, others in the host editor.
   *
   * @param {number|string} id Record id.
   * @param {{recordType?: number|string}} [options] Record type id or code name, when known.
   * @returns {Promise<{saved: boolean, recordId: number}|*>}
   */
  async editRecord(id, options = {}) {
    return this.recordEditing.editRecord(id, options);
  }

  /**
   * Create a record of a type (Explorer's record editor for system record types).
   *
   * @param {number|string} recordType Record type id or code name.
   * @param {{access?: object, values?: Object<number, *>}} [options] See RecordEditorHost.addRecord.
   * @returns {Promise<{saved: boolean, recordId: number}|*>}
   */
  async addRecord(recordType, options = {}) {
    return this.recordEditing.addRecord(recordType, options);
  }

  /** Open a Query Source record in the record editor. */
  async editQuerySource(id) {
    const recordId = Number(id);
    if (!Number.isFinite(recordId) || recordId <= 0) return null;
    if (!this.canEditRecordType('RT_QUERY_SOURCE')) {
      throw new Error($HR('Record editor is not available'));
    }
    return this.editRecord(recordId, { recordType: 'RT_QUERY_SOURCE' });
  }

  /**
   * A record was saved in Explorer's record editor: refresh the lists that show it.
   *
   * @private
   * @param {object} record Saved record.
   * @returns {Promise<void>}
   */
  async _recordSaved(record) {
    const rectypeId = Number(record?.rec_RecTypeID);
    if (rectypeId > 0 && rectypeId === Number(this._dbDefs?.dbconst?.('RT_QUERY_SOURCE'))) {
      try {
        await this.querySources?.load?.();
        this.controlPanel?.refreshNavigationLists?.();
      } catch (error) {
        console.warn('Query sources could not be reloaded', error);
      }
    }
  }

  /**
   * Collect the records written in the editors and tools of Explorer (plan 42). A published page has no editors.
   *
   * @private
   * @returns {void}
   */
  _watchRecordChanges() {
    if (this.config.published) return;
    this.recordChanges = new RecordChanges();
    this.recordChanges.addEventListener('recordschange', (event) => {
      this._recordsChanged(event.detail).catch((error) => console.warn('The modules could not be refreshed', error));
    });
    this.apiClient.onRecordsWritten = ({ kind, ids }) => this.recordChanges.note(kind, ids);
    this.refreshNotice = new ExplorerRefreshNotice({
      container: this.container,
      onRefresh: () => this.refreshResult().catch((error) => HMsg.showMsgErr?.(error?.message || String(error)))
    });
  }

  /**
   * The last editor was closed: the modules show the changed records again. The user is asked to load the result again
   * only when its list of records is another one (plan 42 §2, §3).
   *
   * @private
   * @param {{changed: number[], added: number[], deleted: number[]}} changes Record ids.
   * @returns {Promise<void>}
   */
  async _recordsChanged({ changed, added, deleted }) {
    if (deleted.length && this.sync.selection.some((id) => deleted.includes(id))) {
      await this.sync.setSelection(this.sync.selection.filter((id) => !deleted.includes(id)));
    }
    this._resultChanges ||= new Map();
    noteChanges(this._resultChanges, 'changed', changed);
    noteChanges(this._resultChanges, 'added', added);
    noteChanges(this._resultChanges, 'deleted', deleted);
    const results = await Promise.allSettled([
      this.sync.refreshRecords(changed),
      // a deleted record leaves the result with Refresh, the other layers at once
      this.sync.refreshRecords(deleted, { result: false }),
      this._checkResult()
    ]);
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }

  /**
   * Compare the list of records of the current result with the one that was loaded, and show the difference.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _checkResult() {
    const source = this.sync.dataSource;
    const changes = this._resultChanges;
    if (!source || !changes?.size) return;
    const check = (this._resultCheck = (this._resultCheck || 0) + 1);
    const { changed, added } = changesByKind(changes);
    const [matching, counted] = await Promise.all([
      this._matchingRecords(source.request, [...changed, ...added]),
      this._withResultCount(source, { recount: true })
    ]);
    // another result, or more changes, meanwhile
    if (check !== this._resultCheck || source !== this.sync.dataSource || changes !== this._resultChanges) return;
    const number = (value) => (value == null ? null : Number(value));
    this.refreshNotice?.show(resultDifference({
      changes,
      matching,
      shown: this.layout.findCurrentResultDataModule()?.resultRecords?.([...changes.keys()]) || [],
      before: number(source.meta?.count),
      total: number(counted.meta?.count)
    }));
  }

  /**
   * Which of the records match a query now.
   *
   * @private
   * @param {object} request Request of a DataSource (`q`, `filter`).
   * @param {number[]} ids Record ids.
   * @returns {Promise<number[]|null>} Null when it is not known (too many records, a filter in the old text format, an error).
   */
  _matchingRecords(request, ids) {
    return matchingRecords(this.apiClient, request, ids);
  }

  /**
   * Load the records of the current result again in all modules (plan 42): Refresh of the notice, the Actions tool.
   *
   * @returns {Promise<object|null>} The active DataSource.
   */
  async refreshResult() {
    const source = this.sync.dataSource;
    if (!source) return null;
    const counted = await this._withResultCount(cloneDataSource(source), { recount: true });
    if (source !== this.sync.dataSource) return this.sync.dataSource;
    this._forgetResultChanges();
    return this.sync.refreshResult({
      meta: counted.meta || {}, dataModuleId: this.layout.findCurrentResultDataModule()?.id ?? null
    });
  }

  /** @private The result is loaded again, or another one: its earlier changes do not matter. */
  _forgetResultChanges() {
    this._resultChanges = null;
    this.refreshNotice?.hide();
  }

  /**
   * Auto-favorite a newly-saved filter that was already favorited under a placeholder reference.
   *
   * @private
   * @param {{id?: number, request?: {svs_Name?: string}}} result Saved-filter editor result.
   * @returns {void}
   */
  _savedFilterSaved(result) {
    const id = Number(result?.id);
    const title = result?.request?.svs_Name;
    const reference = { type: 'filter', id };
    if (Number.isInteger(id) && id > 0 && title && this.favorites.has(reference)) {
      this.favorites.add(reference, { title });
      this.controlPanel?.refreshNavigationLists?.();
    }
  }

  /**
   * Show a record in Explorer's Record view: make that module visible (creating it
   * when needed; in compact mode also scrolled to) and select the record, which
   * every synchronized module follows. Used for a module's "view record" request.
   * Without a configured Record view the request goes to the outer host bridge.
   *
   * @param {number|string} id Record id.
   * @returns {Promise<*>} The Record view module, or the bridge's result.
   */
  async viewRecord(id) {
    const recordId = Number(id);
    if (!Number.isInteger(recordId) || recordId < 1) return null;
    const module = await this.showPresentation('recordview');
    if (!module) return this.config.hostBridge?.viewRecord?.(recordId);
    await this.sync.setSelection([recordId]);
    return module;
  }

  /**
   * Make a module (presentation or tool) visible in its configured pane, creating
   * it when needed (deferred at start). Unlike togglePresentation() it never hides
   * the module. Used by the pane tabs and dividers of the "In panes" toolbar too.
   *
   * @param {string} type Module type; see `MODULE_TYPES`.
   * @returns {Promise<object|null>} The module, or null when its type is not placed in a pane.
   */
  async showPresentation(type) {
    if (!isModuleUsed(this.uiConfigValue, type)) return null;
    const region = this.uiConfigValue.regions[type];

    let module = [...this.modules.values()].find((item) => item.type === type);
    if (!module) {
      module = await this._createPresentation(type, region);
    } else if (!(this.layout.cardinal.getState()[region]?.visible && this.layout.getModuleForRegion(region) === module.id)) {
      this.layout.assignModule(module.id, region);
      this.layout.showModule(module.id);
      await module.resize();
    }
    this.controlPanel?.refreshPresentationState?.();
    this.compactMode?.scrollToPresentation(type);
    return module || null;
  }

  /** Add a presentation module of this type to the layout, in the given region. */
  async _createPresentation(type, region) {
    // a module deferred at startup keeps its layout definition (settings, state, context)
    const deferred = this.deferredDefinitions?.get(type);
    this.deferredDefinitions?.delete(type);
    const definition = { ...(deferred || {}), id: deferred?.id || type, type, region };
    this.layoutDefinitions.push(definition);
    this.layout.addDefinition(definition);
    return this._createModule(definition);
  }

  /**
   * Toggles a module (presentation or tool) in its configured pane. Modules
   * sharing a pane behave as a radio group.
   *
   * @param {string} type Module type; see `MODULE_TYPES`.
   * @returns {Promise<boolean>} New visible state.
   */
  async togglePresentation(type) {
    // compact (stacked) layout: a visible module off screen is scrolled to, not hidden
    const compact = this.compactMode?.togglePresentation(type);
    if (compact != null) return compact;

    if (!isModuleUsed(this.uiConfigValue, type)) return false;
    const region = this.uiConfigValue.regions[type];

    const module = [...this.modules.values()].find((item) => item.type === type);
    const currentId = this.layout.getModuleForRegion(region);
    const cardinalState = this.layout.cardinal.getState();
    const isVisible = module && cardinalState[region]?.visible && currentId === module.id;

    if (isVisible) {
      // the last visible module stays: hiding it would leave a blank workspace
      const othersVisible = MODULE_TYPES
        .some((other) => other !== type && this.layout.isPresentationVisible(other));
      if (!othersVisible) {
        HMsg.showMsgFlash?.($HR('At least one module must stay visible'));
        this.controlPanel?.refreshPresentationState?.();
        return true;
      }
      this.layout.hideModule(module.id);
      this.controlPanel?.refreshPresentationState?.();
      return false;
    }

    return this.showPresentation(type);
  }

  /**
   * Default geographic and time fields of the configuration (plan 43); none in a published Explorer: the saved sources
   * of its page have their fields.
   *
   * @private
   * @returns {object|null}
   */
  _sourceDefaults() {
    const settings = this.config?.published ? null : this.uiConfigValue?.sourceDefaults;
    return hasSourceDefaults(settings) ? settings : null;
  }

  /**
   * A DataSource for Map, Timeline or Export, with the default fields of the configuration where nothing is selected.
   *
   * @private
   * @param {object|null} source DataSource.
   * @returns {Promise<object|null>} The same one when there are no defaults or no definitions.
   */
  async _withRuntimeDefaults(source) {
    const settings = this._sourceDefaults();
    if (!settings || !source) return source;
    try {
      return withRuntimeDefaults(source, await this._ensureDbDefs(), settings);
    } catch (error) {
      console.warn('Default fields: database definitions are not available', error);
      return source;
    }
  }

  /** @private The default fields were changed in the configuration: Map, Timeline and Export get the sources again. */
  async _applySourceDefaults() {
    const source = this.sync?.dataSource;
    const modules = [...this.modules.values()].filter((module) => ['map', 'timeline', 'export'].includes(module.type));
    await this._syncWorkspaceMap();
    if (source) await Promise.all(modules.map((module) => module.setDataSource(cloneDataSource(source))));
  }

  /**
   * Persists a new toolbar/layout configuration and applies it live: already-created
   * modules whose type moved to a different region are reassigned there; those
   * moved to Unused are destroyed (a tool with unsaved work is confirmed first).
   *
   * @param {object} next Configuration value; see `ExplorerUiConfig`'s shape.
   * @returns {Promise<object|false>} The normalized, persisted configuration; false
   *          when the user kept a tool with unsaved work (the dialog stays open).
   */
  async applyUiConfig(next) {
    const nextRegions = effectiveUiConfig(next || {})?.regions || {};
    const unused = [...this.modules.values()].filter((module) => nextRegions[module.type] === UNUSED_REGION);
    if (unused.some((module) => module.hasUnsavedChanges?.())
      && !globalThis.confirm?.($HR('The report template has unsaved changes. Close it without saving?'))) {
      return false;
    }
    for (const module of unused) await this._removeModule(module.id);

    const previousRegions = this.uiConfigValue.regions;
    const previousDefaults = JSON.stringify(this.uiConfigValue.sourceDefaults ?? null);
    const wasSimplified = this.isSimplifiedUI();
    const saved = this.uiConfig.save(next);
    // the simplified interface reaches the modules at start (runtime.simplifiedUI): reload
    if (saved.isSimplifiedUI !== wasSimplified && typeof globalThis.location?.reload === 'function') {
      globalThis.location.reload();
      return saved;
    }
    // the simplified interface applies its own toolbar and layout over the saved value
    const applied = effectiveUiConfig(saved);
    this.uiConfigSaved = saved;
    this.uiConfigValue = applied;
    this.applySimplifiedUI();
    this.querySourcePanel?.setAdvanced(this.isInlineSourceEditor());

    // another interface language, other record view limits or another base style: Explorer
    // reloads, and passes them to every module at start
    const language = resolveUiLanguage(saved, this.config.hostLanguage || this.config.language);
    const reload = language !== this.config.language || recordLimitsDiffer(saved.recordLimits, this.config.recordLimits)
      || (!this.config.published && baseStyleDiffers(saved.baseStyle, this.config.baseStyle));
    if (reload && typeof globalThis.location?.reload === 'function') {
      globalThis.location.reload();
      return saved;
    }

    const vacatedRegions = new Set();
    for (const module of this.modules.values()) {
      const newRegion = applied.regions[module.type];
      if (!newRegion || newRegion === previousRegions[module.type]) continue;
      const oldRegion = this.layout.getRegionForModule(module.id);
      this.layout.assignModule(module.id, newRegion);
      this.layout.showModule(module.id);
      await module.resize();
      if (oldRegion && oldRegion !== newRegion) vacatedRegions.add(oldRegion);
    }

    // A module left behind as the sole occupant of a vacated pane is now
    // visible for the first time; its presentation engine (map/graph/etc.)
    // needs a resize to render into its now-nonzero container.
    for (const region of vacatedRegions) {
      const promotedId = this.layout.getModuleForRegion(region);
      const promoted = promotedId ? this.modules.get(promotedId) : null;
      if (promoted) await promoted.resize();
    }

    this.controlPanel?.applyToolbarConfig(applied.toolbar);
    this.controlPanel?.applyModuleOrder(applied);
    this.controlPanel?.applyListMode();
    this.compactMode?.refresh();
    this.paneToolbar?.refresh();
    this.controlPanel?.refreshPresentationState?.();
    if (JSON.stringify(applied.sourceDefaults ?? null) !== previousDefaults) {
      // not awaited: the dialog closes, the modules show their loading state
      void this._applySourceDefaults().catch((error) => console.warn('Default fields could not be applied', error));
    }
    return saved;
  }

  /**
   * Create, mount and register a tool module (Report, Crosstabs, Actions, Export).
   * The tool follows DataSource, selection and rules like a presentation.
   *
   * @private
   * @param {object} definition Layout definition for the tool.
   * @returns {Promise<ExplorerToolModule>} The mounted, registered module.
   */
  async _createToolModule(definition) {
    const module = new ExplorerToolModule({
      id: definition.id,
      type: definition.type,
      container: this.layout.createSlot(definition.id, definition.type),
      title: TOOL_TITLES[definition.type],
      create: {
        report: (body, module) => this._createReportsTool(body, module),
        export: (body) => this._createExportTool(body),
        actions: (body) => this._createActionsTool(body),
        storymap: (body, module) => this._createStoryMapTool(body, module),
        crosstabs: (body, module) => this._createCrosstabsTool(body, module)
      }[definition.type] || null
    });
    this.modules.set(definition.id, module);
    await module.mount();
    this.sync.register(module);
    if (this.sync.dataSource) await module.setDataSource(cloneDataSource(this.sync.dataSource));
    if (this.sync.selection.length) await module.setSelection(this.sync.selection);
    return module;
  }

  /**
   * Mount heurist-reports into the Report tool's body. The reports app (and its
   * CodeMirror editor) is loaded only now, by a dynamic import of its public direct
   * entry. Explorer in publication mode has no tools.
   *
   * @private
   * @param {HTMLElement} body Tool body.
   * @param {object} [module] Its ExplorerToolModule (`actions`: the buttons on the header, 27q3 review 3).
   * @returns {Promise<object>} The reports app API (`hasUnsavedChanges`, `setSelection`, `destroy`).
   */
  _createReportsTool(body, module = null) {
    const mount = this._reportsMounter || mountDirectReports;
    return mount({
      container: body,
      bootstrap: { runtime: this._reportsRuntime() },
      bridge: this._reportsBridge(),
      assetBaseUrl: this.config.moduleAssetUrls?.reports || null,
      headerActions: module?.actions || null
    });
  }

  /** @private Runtime of heurist-reports (Report tool, generated reports panel). */
  _reportsRuntime() {
    return {
      database: this.config.database,
      apiBaseUrl: this.config.apiBaseUrl,
      baseUrl: this.config.baseUrl,
      accessToken: this.config.accessToken,
      requestHeaders: this.config.requestHeaders,
      language: this.config.language,
      runtimeMode: 'main'
    };
  }

  /**
   * Open the Website manager (plan 27b) over the whole screen, as the template editor of
   * the reports (§11, 2026-10-28): a management tool, not a pane module. apps/website is
   * loaded only now by a dynamic import of its direct entry (not the public site runtime).
   * When it is open already, only the record is selected.
   *
   * @param {{recordId?: number, design?: {site: number, page?: number}}} [options] Record to select (after
   *        Publish); `design`: open the CMS designer on this website / page (plan 27c §6).
   * @returns {Promise<boolean>} False when the manager could not be opened.
   */
  async openWebsiteManager({ recordId = null, design = null } = {}) {
    // an open Story map / Crosstabs editor is closed first (27q3 review 9): else Website manager → CMS editor → the same
    // editor again (the circle Editor → Publish → Website manager → CMS editor → Editor)
    if (!this._websiteManager && !(await this._closePresentationEditors())) return false;
    try {
      if (!this._websiteManager) {
        // the full screen host of the presentation views (plan 27q3 §2.3)
        const { openFullScreenHost } = await import('#shared/widgets/presentation/presentationShell.js');
        const host = openFullScreenHost('h-website-manager-host');
        const mount = this._websiteMounter || mountDirectWebsite;
        this._websiteManager = mount(this._websiteMountOptions(host, () => this.closeWebsiteManager()));
        this._websiteManager.host = host;
      }
      const manager = await this._websiteManager;
      if (recordId) await manager?.selectRecord?.(recordId);
      if (design?.site) await manager?.openDesigner?.(design.site, { page: design.page || 0 });
      return true;
    } catch (error) {
      this.closeWebsiteManager();
      HMsg.showMsgErr?.(error?.message || String(error));
      return false;
    }
  }

  /**
   * Close the full screen editors of Story maps and Crosstabs (their unsaved changes are asked first).
   *
   * @private
   * @returns {Promise<boolean>} False when an editor stays open (the user cancelled).
   */
  async _closePresentationEditors() {
    for (const entry of [this._storyMapDesigner, this._crosstabsDesigner]) {
      if (!entry?.designer?.close) continue;
      if (!(await entry.designer.close())) return false;
    }
    return true;
  }

  /**
   * Edit a page that shows a presentation (the List of Crosstabs / Story maps, 27q3 review 1): the CMS editor on the
   * website of a menu page or on the standalone page. Alone, without the Website manager under it (27q3 review 6);
   * within the manager when it is open.
   *
   * @param {{id: number, site?: {id: number}|null}} page
   * @returns {Promise<boolean>}
   */
  async editWebsitePage(page) {
    const siteId = Number(page?.site?.id) || 0;
    const pageId = Number(page?.id) || 0;
    if (!pageId) return false;
    const design = { site: siteId || pageId, page: siteId ? pageId : 0 };
    if (this._websiteManager) return this.openWebsiteManager({ recordId: siteId || pageId, design });
    if (this._websiteDesigner) return true;
    try {
      const open = this._websiteDesignerOpener || openDirectWebsiteDesigner;
      const options = this._websiteMountOptions(null, null);
      this._websiteDesigner = open({
        recordId: design.site, page: design.page, bootstrap: options.bootstrap, bridge: options.bridge,
        assetBaseUrl: options.assetBaseUrl, onClose: () => { this._websiteDesigner = null; }
      });
      await this._websiteDesigner;
      return true;
    } catch (error) {
      this._websiteDesigner = null;
      HMsg.showMsgErr?.(error?.message || String(error));
      return false;
    }
  }

  /** Close the Website manager (its Close button). */
  closeWebsiteManager() {
    const pending = this._websiteManager;
    if (!pending) return;
    this._websiteManager = null;
    void Promise.resolve(pending).then((manager) => manager?.destroy?.()).catch(() => {})
      .finally(() => pending.host?.remove());
  }

  /**
   * "Publish this view" (Explorer options, plan 27b §11.3): the publication form (Publish to,
   * page title, language, the filters of the page), then the URL of the page with a Website
   * manager button.
   *
   * @returns {Promise<object|null>} The page `{id, url, embed}`, null when cancelled.
   */
  async publishView() {
    try {
      const client = new WebsiteClient({ apiClient: this.apiClient });
      const [{ ModuleConfigurationDialog }, publication, { publishTarget }] = await Promise.all([
        import('#shared/ui/config/ModuleConfigurationDialog.js'),
        import('../ui/config/explorerPublication.js'),
        import('../modules/moduleConfigurations.js')
      ]);
      const choices = publication.publicationFilterChoices({
        choices: await this._websiteQueryChoices(),
        current: this.sync?.dataSource || null
      });
      const target = await publishTarget(client, 'explorer', { database: this.config.database });
      const form = publication.explorerPublicationForm(choices);
      let result = null;
      await new ModuleConfigurationDialog({
        form: { ...form, groups: [...target.groups, ...form.groups] },
        formId: 'explorer',
        mode: 'publication',
        title: 'Publish this view',
        value: { ui: { language: this.uiConfigSaved?.language || 'auto' } },
        defaults: () => publication.normalizePublicationValues({}),
        normalize: publication.normalizePublicationValues,
        formOptions: { onChange: target.onChange },
        onSave: async (values, { form: editForm }) => {
          const view = await this.captureView();
          const publish = editForm.getValues().publish || {};
          result = await publishModuleTo({
            client,
            database: this.config.database,
            type: 'explorer',
            settings: publication.publicationSettings(view.settings, values, choices, this.config.language),
            state: view.state,
            title: publish.title,
            pageId: publish.target === 'update' ? Number(publish.pageId) || 0 : 0
          });
          return Boolean(result);
        }
      }).open();
      if (!result) return null;
      const { PublishedDialog } = await import('#shared/ui/PublishedDialog.js');
      new PublishedDialog({
        publication: { ...result, actions: [{ label: 'Website manager', run: () => this.openWebsiteManager({ recordId: result.id }) }] }
      }).open();
      return result;
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return null;
    }
  }

  /**
   * The filters a published page may offer (plan 27b §11.3): the public query sources and the saved filters of "Website
   * filters", by their names (the one list, review 7).
   *
   * @private
   * @returns {Promise<Array<object>>} listQueryChoices.
   */
  async _websiteQueryChoices() {
    return listQueryChoices({ apiClient: this.apiClient, dbdefs: await this._ensureDbDefs().catch(() => null), scope: 'website' })
      .catch(() => []);
  }

  /**
   * Mount options of the Website manager: runtime, bridge and its Close.
   *
   * @private
   * @param {HTMLElement} container Host of the manager.
   * @param {Function} onClose Called by the Close button of the manager.
   * @returns {object}
   */
  _websiteMountOptions(container, onClose) {
    return {
      container,
      onClose,
      bootstrap: {
        runtime: {
          database: this.config.database,
          apiBaseUrl: this.config.apiBaseUrl,
          baseUrl: this.config.baseUrl,
          accessToken: this.config.accessToken,
          requestHeaders: this.config.requestHeaders,
          language: this.config.language,
          recordLimits: this.config.recordLimits,
          runtimeMode: 'main'
        }
      },
      bridge: this._websiteBridge(),
      assetBaseUrl: this.config.moduleAssetUrls?.website || null
    };
  }

  /**
   * Host bridge given to the Website manager and the CMS designer: record editor, record manager (the
   * background images of the style editor), definitions, module configuration in website mode and the
   * configuration of an Explorer instance (plan 27c §5.4).
   *
   * @private
   * @returns {object} Bridge object.
   */
  _websiteBridge() {
    return {
      editRecord: (id) => this.editRecord(id),
      // a popup over the manager / designer (the Record View pane is under them)
      viewRecord: (id) => this.recordEditing.viewRecord(id),
      browseRecords: (options) => this.recordEditing.browseRecords(options),
      createRecordBrowser: (options) => this.recordEditing.createRecordBrowser(options),
      addRecord: (rectypeId) => this.addRecord(rectypeId),
      recordFieldServices: () => this.recordEditing.fieldServices(),
      editQuery: (query, filterForm, options) => this._editQueryWithBuilder(query, filterForm, undefined, options),
      describeQuery: (query) => this._describeQuery(query),
      // the expansion rules of an action On selection of a page module (plan 27l1 §3.8)
      editRules: (rules, options) => this._editRulesWithBuilder(rules, options),
      // the map extent of a Filter Form (Saved filter of the CMS designer, review 2026-11-15)
      ...(this.config.moduleUrls?.map ? { selectExtent: (current) => this.selectFilterExtent(current) } : {}),
      canEditRecords: () => this.canEditRecordType('RT_CMS_PAGE'),
      getDbDefs: () => this._ensureDbDefs(),
      // the website definitions were installed: load the definitions again
      definitionsChanged: () => this._definitionsChanged(),
      isLoggedIn: () => Number(this.userGroups?.data?.currentUserId) > 0,
      openConfiguration: (request) => this.openModuleConfiguration(request),
      configureExplorerInstance: (request) => this.configureExplorerInstance(request),
      // the configuration forms inline in the designer (review 2026-11-14)
      createConfigurationPanel: (request) => this._moduleConfigurationPanel(request),
      createExplorerInstancePanel: (request) => this._explorerInstancePanel(request),
      // the settings of a module new on a website page: its website defaults (review 2026-11-15)
      websiteDefaults: (request) => this._websiteDefaults(request),
      createReportOutputsPanel: (options) => this._reportOutputsPanel(options),
      // the full screen editor of a crosstab or a story map over the designer (27q3 §13)
      openPresentationEditor: (kind, presetId) => this._openPresentationEditor(kind, presetId),
      // the Query Source manager (the Filter element of the CMS designer, plan 21a review)
      manageQuerySources: () => this.manageQuerySources(),
      // the editor of a workspace (the Filter element, plan 21b); null when cancelled
      openWorkspaceEditor: (id) => this.openWorkspaceEditor(id)
    };
  }

  /**
   * The editor of a crosstab or a story map over the whole screen, opened from the CMS designer (bridge
   * `openPresentationEditor`, 27q3 §13); when it is closed the pane of the kind (if placed) shows that one again.
   *
   * @private
   * @param {'crosstabs'|'storymap'} kind
   * @param {number} [presetId] 0: a new one.
   * @returns {Promise<{presetId: number}|null>} The one shown when the editor was closed; null when it could not open.
   */
  async _openPresentationEditor(kind, presetId = 0) {
    const id = Number(presetId) || 0;
    const result = kind === 'crosstabs' ? await this.openCrosstabsDesigner(id, { onTop: true })
      : kind === 'storymap' ? await this.openStoryMapDesigner(id, { onTop: true }) : null;
    const module = result ? [...this.modules.values()].find((item) => item.type === kind) : null;
    const tool = module ? await module.ready?.() : null;
    await tool?.reload?.(result?.presetId);
    return result;
  }

  /**
   * The configuration form of a module instance of a website page without a dialog (bridge
   * `createConfigurationPanel`, review 2026-11-14): website mode, the same lists and editors as the dialog.
   *
   * @private
   * @param {{moduleType: string, mode?: string, value?: object, terms?: object, fields?: object}} request
   * @returns {Promise<{element: HTMLElement, read: function(): object|null, reset: function(): void, isDirty: function(): boolean,
   *          destroy: function(): Promise<void>}>}
   */
  async _moduleConfigurationPanel(request = {}) {
    const { createModuleConfigurationPanel } = await import('../modules/moduleConfigurations.js');
    return createModuleConfigurationPanel({ ...request, mode: request.mode || 'website' }, {
      baseUrl: this.config.baseUrl,
      database: this.config.database,
      // the lists of the form (the map documents of the map)
      apiClient: this.apiClient,
      formServices: async () => (await this.recordEditing?.formServices?.()) || {},
      editSymbology: (value, options) => this.recordEditing.symbology.edit(value, options)
    });
  }

  /**
   * The configuration of an Explorer instance of a website page without a dialog (bridge
   * `createExplorerInstancePanel`, review 2026-11-14): filters, layout of the presentation modules, the current view
   * for a new instance (explorerWebsitePanel.js).
   *
   * @private
   * @param {{value?: {settings?: object, state?: object}|null, recordsSection?: HTMLElement|null}} [request] The
   *        instance; `recordsSection`: the fields *Records and selection* of the designer (plan 27l §12), at the top of
   *        the filters.
   * @returns {Promise<object>} See createExplorerWebsitePanel (with `showFilters`).
   */
  async _explorerInstancePanel({ value = null, recordsSection = null } = {}) {
    const { createExplorerWebsitePanel } = await import('../ui/config/explorerWebsitePanel.js');
    return createExplorerWebsitePanel({
      value,
      choices: await this._websiteQueryChoices(),
      defaults: async () => (await this._websiteDefaults({ moduleType: 'explorer' })).settings,
      recordsSection
    });
  }

  /**
   * The settings of a module instance new on a website page (bridge `websiteDefaults`, review 2026-11-15): the module
   * defaults with the website defaults of its form; an Explorer: every presentation module so, the default layout
   * without the tools, no filters.
   *
   * @private
   * @param {{moduleType: string}} request
   * @returns {Promise<{settings: object, state: null}|null>} Null for an unknown type.
   */
  async _websiteDefaults({ moduleType } = {}) {
    const { websiteModuleDefaults } = await import('../modules/moduleConfigurations.js');
    if (moduleType !== 'explorer') {
      const settings = await websiteModuleDefaults(moduleType);
      return settings ? { settings, state: null } : null;
    }
    const { websiteExplorerSettings } = await import('../ui/config/explorerWebsitePanel.js');
    const modules = {};
    for (const type of PRESENTATION_TYPES) {
      const settings = await websiteModuleDefaults(type);
      if (settings) modules[type] = settings;
    }
    return { settings: websiteExplorerSettings(modules), state: null };
  }

  /**
   * New settings of a published Explorer (a website page in the CMS designer, review 2026-11-15: as the settings of
   * its modules, without mounting it again): the filters of the Search pane, the layout (panes, regions, module list)
   * and the settings of the modules. Another interface language: false (it is mounted again).
   *
   * @param {object} settings heurist-explorer-settings.
   * @returns {Promise<boolean>} Whether they were applied.
   */
  async applySettings(settings) {
    if (!this.config.published || !settings || typeof settings !== 'object') return false;
    const before = this.config.settings || {};
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (!same(before.ui?.language, settings.ui?.language)) return false;
    const next = JSON.parse(JSON.stringify(settings));
    this.config.settings = { ...before, ...next };
    if (!same(before.filter, next.filter)) await this._replacePublishedFilter();
    const moduleList = (value) => (Array.isArray(value) ? value : []).map((item) => ({ ...item, settings: null }));
    if (!same(before.ui, next.ui) || !same(moduleList(before.layout), moduleList(next.layout))) {
      this.uiConfig = ExplorerUiConfig.fromValue(this.config.database, next.ui && typeof next.ui === 'object' ? next.ui : {});
      this.uiConfigSaved = this.uiConfig.load();
      this.uiConfigValue = publishedUiConfig(this.uiConfigSaved);
      // the modules of the new list in their panes; the others go (made again when first opened)
      await this.applyLayout(next.layout || defaultLayout(), { deferHidden: true });
      for (const module of this.modules.values()) await module.resize?.();
      this.controlPanel?.applyModuleOrder?.(this.uiConfigValue);
      this.paneToolbar?.refresh();
      this.controlPanel?.refreshPresentationState?.();
    }
    const types = new Set([...Object.keys(before.modules || {}), ...Object.keys(next.modules || {})]);
    for (const type of types) {
      if (!same(before.modules?.[type], next.modules?.[type]) && next.modules?.[type]) await this.setModuleSettings(type, next.modules[type]);
    }
    return true;
  }

  /**
   * The Search pane of a published Explorer made again for other filters (applySettings): its filters are loaded, the
   * active one is run.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _replacePublishedFilter() {
    const pageFilter = normalizePublishedFilter(this.config.settings?.filter);
    await this.publishedFilter?.destroy?.();
    this.publishedFilter = null;
    this.authoringDock.paneElement.replaceChildren();
    this.savedFilters.setFilterIds(pageFilterIds(pageFilter));
    try {
      await this.savedFilters.load();
    } catch (error) {
      if (error?.name !== 'AbortError') HMsg.showMsgErr(error?.message || String(error));
    }
    await this._createPublishedFilter(pageFilter);
    this.authoringDock.setForcedPlacement(pageFilter.placement);
    if (pageFilter.active) await this.publishedFilter?.select(pageFilter.active);
  }

  /**
   * New settings of the modules of one type (a website page, the CMS designer applies a configuration without
   * mounting Explorer again, review 2026-11-15).
   *
   * @param {string} type Module type.
   * @param {object} settings Settings envelope of the module.
   * @returns {Promise<boolean>} Whether a mounted module took them.
   */
  async setModuleSettings(type, settings) {
    this.modulePreferences[type] = settings;
    let applied = false;
    for (const definition of this.layoutDefinitions || []) {
      if (definition.type !== type) continue;
      definition.settings = settings;
      const api = this.modules.get(definition.id)?.api;
      if (typeof api?.setConfiguration !== 'function') continue;
      await api.setConfiguration(this._moduleSettings({ ...definition, settings }));
      applied = true;
    }
    return applied;
  }

  /**
   * The generated reports panel of heurist-reports for the element Generated Report of the CMS designer
   * (plan 27e §28): the same lazy chunk as the Report tool, with its bridge.
   *
   * @private
   * @param {{report?: number|string|null, pick: object}} options See createReportOutputsPanel of apps/reports.
   * @returns {Promise<{element: HTMLElement, ready: Promise<void>, destroy: function(): void}>}
   */
  async _reportOutputsPanel({ report = null, pick } = {}) {
    const { createReportOutputsPanel } = await import('../../../reports/src/direct.js');
    return createReportOutputsPanel({
      bootstrap: { runtime: this._reportsRuntime() },
      bridge: this._reportsBridge(),
      assetBaseUrl: this.config.moduleAssetUrls?.reports || null,
      report,
      pick
    });
  }

  /**
   * The configuration of an Explorer instance of a website page (CMS designer, plan 27c §5.4): the form of
   * *Publish this view* without "Publish to". The settings are the current view of this Explorer with the
   * values of the form (language, filters); the state is its current DataSource and selection.
   *
   * @param {{value?: object}} [request] The instance's form values from before.
   * @returns {Promise<{settings: object, state: object}|null>} Null when cancelled.
   */
  async configureExplorerInstance({ value = null } = {}) {
    try {
      const [{ ModuleConfigurationDialog }, publication] = await Promise.all([
        import('#shared/ui/config/ModuleConfigurationDialog.js'),
        import('../ui/config/explorerPublication.js')
      ]);
      const choices = publication.publicationFilterChoices({
        choices: await this._websiteQueryChoices(),
        current: this.sync?.dataSource || null
      });
      let result = null;
      await new ModuleConfigurationDialog({
        form: publication.explorerPublicationForm(choices),
        formId: 'explorer',
        mode: 'website',
        title: 'Explorer on the page: this view',
        value: value || { ui: { language: this.uiConfigSaved?.language || 'auto' } },
        defaults: () => publication.normalizePublicationValues({}),
        normalize: publication.normalizePublicationValues,
        onSave: async (values) => {
          const view = await this.captureView();
          result = {
            settings: publication.publicationSettings(view.settings, values, choices, this.config.language),
            state: view.state
          };
          return true;
        }
      }).open();
      return result;
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return null;
    }
  }

  /**
   * The current view for "Publish this view" (plan 27b §6): an `explorer` instance of a page.
   * Settings: layout, the Explorer configuration and the settings each module uses now (its
   * `getConfiguration()`, 2026-10-31: the module's own saved preferences were not known to
   * Explorer, so a page got the defaults); state: the current DataSource and selection.
   *
   * @returns {Promise<{settings: object, state: object}>}
   */
  async captureView() {
    const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
    const modules = { ...(this.modulePreferences || {}) };
    const layout = [];
    for (const { id, type, region, context, settings, state } of this.layoutDefinitions) {
      if (TOOL_TYPES.includes(type)) continue;
      const current = await this._currentModuleSettings(id);
      if (current && !modules[type]) modules[type] = current;
      layout.push({ id, type, region, context: context || null, settings: current || settings || null, state: state || null });
    }
    return {
      settings: {
        format: 'heurist-explorer-settings',
        version: 1,
        layout: clone(layout),
        ui: clone(this.uiConfigSaved || this.uiConfigValue),
        modules: clone(modules)
      },
      state: {
        dataSource: this.sync?.dataSource ? clone(cloneDataSource(this.sync.dataSource)) : null,
        selection: [...(this.sync?.selection || [])]
      }
    };
  }

  /**
   * The settings a mounted module uses now (`getConfiguration()` of its public API), or null.
   *
   * @private
   * @param {string} id Layout id of the module.
   * @returns {Promise<object|null>}
   */
  async _currentModuleSettings(id) {
    try {
      const value = await this.modules.get(id)?.api?.getConfiguration?.();
      return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : null;
    } catch {
      return null;
    }
  }

  /**
   * Create the Export tool (plan 13) in its body: the export form for the current
   * DataSource. Loaded only now (dynamic import, its own chunk). A running export
   * continues on the server when the tool is destroyed and is shown again on the next open.
   *
   * @private
   * @param {HTMLElement} body Tool body.
   * @returns {Promise<object>} The ExportTool.
   */
  async _createExportTool(body) {
    const { ExportTool } = await (this._exportLoader || loadExportTool)();
    const tool = new ExportTool({
      apiClient: this.apiClient,
      getDbDefs: () => this._ensureDbDefs(),
      getDataSource: () => (this.sync?.dataSource ? cloneDataSource(this.sync.dataSource) : null),
      // the default geographic and time fields are exported as they are shown (plan 43)
      withDefaults: (source) => this._withRuntimeDefaults(source),
      getSelection: () => [...(this.sync?.selection || [])],
      database: this.config.database,
      language: this.config.language,
      // saved export settings are Presentation sets of kind Export (plan 27q3): named in the record editor
      addRecord: this.config.published ? null : (type, options) => this.addRecord(type, options),
      editRecord: this.config.published ? null : (id) => this.editRecord(id)
    });
    body.replaceChildren();
    tool.attach(body);
    await tool.render();
    return tool;
  }

  /**
   * Create the Actions tool (plan 33) in its body: actions over the records of the current
   * result or selection. Loaded only now (dynamic import, its own chunk). A running action
   * continues on the server when the tool is destroyed and is shown again on the next open.
   *
   * @private
   * @param {HTMLElement} body Tool body.
   * @returns {Promise<object>} The ActionsTool.
   */
  async _createActionsTool(body) {
    const { ActionsTool } = await (this._actionsLoader || loadActionsTool)();
    const tool = new ActionsTool({
      apiClient: this.apiClient,
      getDbDefs: () => this._ensureDbDefs(),
      getDataSource: () => (this.sync?.dataSource ? cloneDataSource(this.sync.dataSource) : null),
      getSelection: () => [...(this.sync?.selection || [])],
      showRecords: (ids, title) => void this.showDatasource({
        reference: { type: 'query' },
        title,
        request: { q: [{ ids: ids.join(',') }] }
      }),
      // deleted records leave the result (and the selection), new titles and values are shown
      onRecordsChanged: async ({ deleted = false } = {}) => {
        // one record is written by the tool itself: not twice
        const own = this.recordChanges?.take();
        if (deleted && this.sync?.selection?.length) await this.sync.setSelection([]);
        await this.refreshResult();
        if (own) await this.sync.refreshRecords([...own.changed, ...own.deleted], { result: false });
      },
      language: this.config.language
    });
    body.replaceChildren();
    tool.attach(body);
    await tool.render();
    return tool;
  }

  /**
   * Create the Story map tool (plan 27q1 §7) in its body: the viewer of story maps (plan 27q3), the story of the selected
   * record, its current element on the Map module of Explorer; Edit / New open the full screen editor. Loaded only now
   * (its own chunk).
   *
   * @private
   * @param {HTMLElement} body Tool body.
   * @param {object} [module] Its ExplorerToolModule (`actions`: the buttons on the header).
   * @returns {Promise<object>} The StoryMapTool.
   */
  async _createStoryMapTool(body, module = null) {
    const { StoryMapTool } = await (this._storyMapLoader || loadStoryMapTool)();
    const tool = new StoryMapTool(this._storyMapOptions({
      mode: 'viewer',
      headerActions: module?.actions || null,
      openDesigner: this.config.published ? null : (presetId) => this.openStoryMapDesigner(presetId),
      editPage: this.config.published ? null : (page) => void this.editWebsitePage(page),
      publish: this.config.published ? null : (options) => this.publishStoryMap(options),
      // Close and clear (27q3 §13): the pane is minimised when the story map is alone in it
      minimizePane: module?.id ? () => this._minimizeAlonePane(module.id) : null
    }));
    body.replaceChildren();
    tool.attach(body);
    await tool.render();
    return tool;
  }

  /**
   * Minimise the pane of a module when it is the only module configured for it (27q3 §13, Close and clear of the
   * story map): collapsed to its strip in the "In panes" mode, else hidden. Never the center.
   *
   * @private
   * @param {string} id Module id.
   * @returns {boolean} Minimised.
   */
  _minimizeAlonePane(id) {
    const region = this.layout?.getRegionForModule(id);
    if (!region || region === 'center') return false;
    if ((this.paneToolbar?.tabs?.paneTypes?.().get(region) || []).length > 1) return false;
    if (this.paneToolbar?.isActive?.()) this.layout.cardinal.collapse(region);
    else this.layout.hideModule(id);
    return true;
  }

  /**
   * The options of the Story map viewer and editor.
   *
   * @private
   * @param {object} own Options of the mode.
   * @returns {object}
   */
  _storyMapOptions(own) {
    return {
      apiClient: this.apiClient,
      getDbDefs: () => this._ensureDbDefs(),
      getDataSource: () => (this.sync?.dataSource ? cloneDataSource(this.sync.dataSource) : null),
      getSelection: () => [...(this.sync?.selection || [])],
      // the Map module of the layout (created when it was deferred at start), its public API once it is ready
      getMap: async () => {
        const map = [...this.modules.values()].find((module) => module.type === 'map') || await this.showPresentation('map');
        return typeof map?.getPublicApi === 'function' ? map.getPublicApi() : null;
      },
      // the Timeline module of the layout, only when there is one (the story is a band of it, 27q3 review 6)
      getTimeline: () => {
        const timeline = [...this.modules.values()].find((module) => module.type === 'timeline');
        return typeof timeline?.getPublicApi === 'function' ? timeline.getPublicApi() : null;
      },
      showRecords: (query, title) => this.showDatasource({ reference: { type: 'query' }, title, request: { q: query } }),
      selectRecords: (ids) => this.sync?.setSelection(ids),
      // story elements are edited in the View pane too (plan 27q4 §11); not in a published Explorer; `pageIds`: the
      // elements of the story (Prev / Next of the record editor, 2026-12-22)
      editRecord: this.config.published ? null : (id, options) => this.editRecord(id, options),
      // Add story element of the toolbar of the story (2026-12-10)
      addRecord: this.config.published ? null : (type, options) => this.addRecord(type, options),
      // the special editors and pointer services of the record editor (plan 27q1 §15: no new inputs)
      specialEditors: (dbdefs) => this.recordEditing.specialEditors(dbdefs),
      formServices: () => this.recordEditing.formServices(),
      editSymbology: (value, options) => this.recordEditing.symbology.edit(value, options),
      // Help: the Story map section of the Explorer manual
      openManual: this.config.published ? null : (anchor) => this.openManual(anchor),
      // a map and a timeline of its own (Story map review, 2026-11-25): the direct entries, no host bridge
      mountOwnMap: (container) => mountDirectMap({
        container, bootstrap: { runtime: this._reportsRuntime(), settings: structuredClone(OWN_MAP_SETTINGS) }, assetBaseUrl: this.config.moduleAssetUrls?.map || null
      }),
      // the Map of the story places editor (plan 27q5): drawing mode, the map documents to choose a background
      mountPlacesMap: this.config.published ? null : (container) => mountDirectMap({
        container,
        bootstrap: {
          runtime: { ...this._reportsRuntime(), viewerMode: 'draw' },
          settings: { options: { ui: {
            initiallyExpanded: false, showCurrentDocument: false, showMapDocuments: true, showOptions: false, showPublish: false, showSourceHeader: false
          } } }
        },
        assetBaseUrl: this.config.moduleAssetUrls?.map || null
      }),
      mountOwnTimeline: (container) => mountDirectTimeline({
        container, bootstrap: { runtime: this._reportsRuntime(), settings: structuredClone(OWN_TIMELINE_SETTINGS) }, assetBaseUrl: this.config.moduleAssetUrls?.timeline || null
      }),
      runtime: this._reportsRuntime(),
      ...own
    };
  }

  /**
   * The story map editor over the whole screen (plan 27q3 §2.3, as the crosstab editor): the form and the story.
   * Resolves when it is closed (unsaved changes are asked first).
   *
   * @param {number} [presetId] Presentation set id, 0: a new story map.
   * @param {{onTop?: boolean}} [options] `onTop`: above the CMS editor (opened from it).
   * @returns {Promise<{presetId: number}|null>} The story map shown when it was closed; null when it could not open.
   */
  async openStoryMapDesigner(presetId = 0, { onTop = false } = {}) {
    if (this._storyMapDesigner) return this._storyMapDesigner.closed;
    const { openFullScreenHost } = await import('#shared/widgets/presentation/presentationShell.js');
    // onTop: opened from the CMS editor, above it (27q3 review 7)
    const host = openFullScreenHost(`h-storymap-designer-host${onTop ? ' h-presentation-fullscreen-top' : ''}`);
    let resolveClosed;
    const closed = new Promise((resolve) => { resolveClosed = resolve; });
    const entry = { host, closed, designer: null };
    this._storyMapDesigner = entry;
    const finish = (result) => {
      if (this._storyMapDesigner !== entry) return;
      this._storyMapDesigner = null;
      void Promise.resolve(entry.designer?.destroy()).catch(() => {}).finally(() => host.remove());
      resolveClosed(result);
    };
    try {
      const { StoryMapTool } = await (this._storyMapLoader || loadStoryMapTool)();
      const designer = new StoryMapTool(this._storyMapOptions({
        // opened from the CMS editor: no Publish there (27q3 review 8)
        mode: 'editor', onClose: (result) => finish(result), publish: onTop ? null : (options) => this.publishStoryMap(options)
      }));
      entry.designer = designer;
      designer.attach(host);
      await designer.render();
      if (Number(presetId) > 0) await designer.openPreset(Number(presetId));
      else await designer.newStoryMap();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      finish(null);
    }
    return closed;
  }

  /**
   * Create the Crosstabs pane (plan 27q2 §17) in its body: the viewer of crosstabs (current result or their own query);
   * Edit / New open the full screen designer. Loaded only now (its own chunk: HCrosstab, DataTables and Chart.js when
   * they are shown).
   *
   * @private
   * @param {HTMLElement} body Tool body.
   * @param {object} [module] Its ExplorerToolModule (`actions`: the buttons on the header).
   * @returns {Promise<object>} The CrosstabsTool.
   */
  async _createCrosstabsTool(body, module = null) {
    const { CrosstabsTool } = await (this._crosstabsLoader || loadCrosstabsTool)();
    const tool = new CrosstabsTool({
      apiClient: this.apiClient,
      getDbDefs: () => this._ensureDbDefs(),
      getDataSource: () => (this.sync?.dataSource ? cloneDataSource(this.sync.dataSource) : null),
      getSelection: () => [...(this.sync?.selection || [])],
      // a published Explorer (a website page): the viewer only (review 2026-11-23)
      openDesigner: this.config.published ? null : (presetId) => this.openCrosstabsDesigner(presetId),
      // Cell click of the pane (2026-12-18); `keepOut`: the crosstab does not get its own cell back
      selectRecords: this.config.published ? null : (ids, { keepOut = false } = {}) =>
        this.sync?.setSelection(ids, { origin: keepOut ? module?.id ?? null : null }),
      showRecords: this.config.published ? null : (query, title, { keepOut = false } = {}) =>
        this.showDatasource({ reference: { type: 'query' }, title, request: { q: query } }, { origin: keepOut ? module?.id ?? null : null }),
      publish: this.config.published ? null : (options) => this.publishCrosstab(options),
      // the List of the crosstabs (plan 27q3 §2.1): Properties, and Edit of a page that shows a crosstab
      editRecord: this.config.published ? null : (id) => this.editRecord(id),
      editPage: this.config.published ? null : (page) => void this.editWebsitePage(page),
      openManual: this.config.published ? null : (anchor) => this.openManual(anchor),
      // Publish and Help on the header of the pane, as the modules (review 5)
      headerActions: module?.actions || null,
      // a geo parameter of the Filter Form: the extent drawn on the map (review 6)
      selectExtent: this.config.moduleUrls?.map ? (current) => this.selectFilterExtent(current) : null,
      runtime: this._reportsRuntime()
    });
    body.replaceChildren();
    tool.attach(body);
    await tool.render();
    return tool;
  }

  /**
   * The crosstab designer over the whole screen (plan 27q2 §17, as the Website manager): the settings form and a preview
   * on its own test records. Resolves when it is closed (unsaved changes are asked first).
   *
   * @param {number} [presetId] Presentation set id, 0: a new crosstab.
   * @param {{onTop?: boolean}} [options] `onTop`: above the CMS editor (opened from it).
   * @returns {Promise<{presetId: number}|null>} The crosstab shown when it was closed; null when it could not open.
   */
  async openCrosstabsDesigner(presetId = 0, { onTop = false } = {}) {
    if (this._crosstabsDesigner) return this._crosstabsDesigner.closed;
    // the full screen host of the presentation editors (plan 27q3 §2.3); onTop: from the CMS editor, above it (review 7)
    const { openFullScreenHost } = await import('#shared/widgets/presentation/presentationShell.js');
    const host = openFullScreenHost(`h-crosstabs-designer-host${onTop ? ' h-presentation-fullscreen-top' : ''}`);
    let resolveClosed;
    const closed = new Promise((resolve) => { resolveClosed = resolve; });
    const entry = { host, closed, designer: null };
    this._crosstabsDesigner = entry;
    const finish = (result) => {
      if (this._crosstabsDesigner !== entry) return;
      this._crosstabsDesigner = null;
      void Promise.resolve(entry.designer?.destroy()).catch(() => {}).finally(() => host.remove());
      resolveClosed(result);
    };
    try {
      const { CrosstabsDesigner } = await (this._crosstabsDesignerLoader || loadCrosstabsDesigner)();
      const designer = new CrosstabsDesigner({
        apiClient: this.apiClient,
        getDbDefs: () => this._ensureDbDefs(),
        getCurrentQuery: () => this.sync?.dataSource?.request?.q ?? null,
        getSelection: () => [...(this.sync?.selection || [])],
        editRecord: (id) => this.editRecord(id),
        // the query editor of the record editor (no new inputs); ▾ offers the current result first
        specialEditors: (dbdefs, options) => this.recordEditing.specialEditors(dbdefs, options),
        formServices: () => this.recordEditing.formServices(),
        openManual: (anchor) => this.openManual(anchor),
        selectExtent: this.config.moduleUrls?.map ? (current) => this.selectFilterExtent(current) : null,
        // Publish of the editor (plan 27q3 §3): the crosstab is saved first
        // opened from the CMS editor: no Publish there (27q3 review 8)
        publish: onTop ? null : (options) => this.publishCrosstab(options),
        onClose: (result) => finish(result),
        runtime: this._reportsRuntime()
      });
      entry.designer = designer;
      designer.attach(host);
      await designer.render();
      if (Number(presetId) > 0) await designer.openPreset(Number(presetId));
      else await designer.newCrosstab();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      finish(null);
    }
    return closed;
  }

  /**
   * Open a crosstab in the designer (the CMS designer: Edit in new window, `?tool=crosstabs&preset=<id>`); without an id
   * a new crosstab. When it is closed, the Crosstabs pane (if placed) shows it.
   *
   * @param {number} presetId Presentation set id, 0: a new crosstab.
   * @returns {Promise<boolean>} False when the designer could not open.
   */
  async openCrosstabs(presetId) {
    const result = await this.openCrosstabsDesigner(Number(presetId) || 0);
    if (!result) return false;
    const module = await this.showPresentation('crosstabs');
    const tool = await module?.ready?.();
    await tool?.reload?.(result.presetId);
    return true;
  }

  /**
   * Publish a crosstab as a standalone page (presentation-sources.md §6, review 2026-11-23): the configuration form of
   * the crosstabs in publication mode (crosstab, records, what visitors can, Publish to), as the modules publish. The
   * page gets one Crosstabs element; with *Current result* the query of the records shown now.
   *
   * @param {{presetId: number, query?: *, source?: string, presets?: Array<{id: number, title: string}>}} options
   * @returns {Promise<object|null>} The publication, null when cancelled.
   */
  async publishCrosstab({ presetId, query = null, source = 'current', presets = [] }) {
    try {
      return await this.openModuleConfiguration({
        moduleType: 'crosstabs',
        mode: 'publication',
        title: 'Publish crosstab',
        value: { preset: Number(presetId) || null, records: source === 'own' ? 'own' : 'current' },
        publication: { query: query != null && query !== '' ? query : null },
        terms: { crosstabPresets: presets.map((item) => ({ id: String(item.id), label: item.title })) }
      });
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return null;
    }
  }

  /**
   * Publish a story map as a web page with a story topic (27q3 §12, §13): the publication form (Source: the story map,
   * the topic, whether visitors choose the topic and from which range; Map and timeline; Interface; Publish to).
   *
   * @param {object} options
   * @param {number} options.presetId The story map.
   * @param {number} [options.topic] The topic chosen in Show for.
   * @param {boolean} [options.single] A single story (item 20, 2026-12-18): no topic, its fields are not shown.
   * @param {Array<{id: number, title: string}>} [options.presets]
   * @param {string} [options.topicTitle] Title of the topic.
   * @param {string} [options.typeName] Name of the topic record type (All <type>).
   * @param {boolean} [options.hasQuery] The story map has a Story topics query.
   * @param {string} [options.range] The range preselected (Show for).
   * @param {*} [options.query] The query of the current result (range Current result).
   * @returns {Promise<object|null>} The publication, null when cancelled.
   */
  async publishStoryMap({ presetId, topic = 0, single = false, presets = [], topicTitle = '', typeName = '', hasQuery = true, range = 'story', query = null }) {
    try {
      const { storyMapTopicRangeTerms } = await import('#shared/widgets/storymap/storyMapConfiguration.js');
      const ranges = storyMapTopicRangeTerms('publication', { typeName, hasQuery });
      const id = Number(topic) || 0;
      return await this.openModuleConfiguration({
        moduleType: 'storymap',
        mode: 'publication',
        title: 'Publish story map',
        value: {
          preset: Number(presetId) || null, topic: id || null, showMap: true, showTimeline: true,
          topicRange: ranges.some((term) => term.id === range) ? range : ranges[0].id
        },
        // the story map and the topic are the ones of the pane (shown, not changed here)
        fields: {
          preset: { readOnly: true },
          ...(single ? Object.fromEntries(['topicSelect', 'topicRange', 'topic'].map((name) => [name, { req: 'forbidden' }])) : {})
        },
        publication: {
          presetId: Number(presetId) || 0, single, topic: id, query: query != null && query !== '' ? query : null,
          // the Map and Timeline elements added beside the story map get their website defaults (27q3 review 7)
          companionDefaults: {
            map: await this._websiteDefaults({ moduleType: 'map' }).catch(() => null),
            timeline: await this._websiteDefaults({ moduleType: 'timeline' }).catch(() => null)
          }
        },
        terms: {
          storyMapPresets: presets.map((item) => ({ id: String(item.id), label: item.title })),
          topicRanges: ranges,
          storyTopic: id ? [{ id: String(id), label: topicTitle || `#${id}` }] : []
        }
      });
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return null;
    }
  }

  /**
   * Open a story map in its editor (the CMS designer: Edit in new window, `?tool=storymap&preset=<id>`, plan 27q3); when
   * it is closed the Story map pane (if placed) shows it, its source records become the result and the story of the first
   * one is shown (Show for = Story topics).
   *
   * @param {number} presetId Presentation set id.
   * @returns {Promise<boolean>} False when the editor or the story map is not there.
   */
  async openStoryMap(presetId) {
    const result = await this.openStoryMapDesigner(Number(presetId) || 0);
    if (!result) return false;
    const module = await this.showPresentation('storymap');
    const tool = await module?.ready?.();
    if (!tool?.openPreset || !result.presetId) return Boolean(result);
    // Show for = Story topics, the first one shown (the story does not follow the selection, 2026-11-25)
    return tool.openPreset(Number(result.presetId), { showSource: true });
  }

  /**
   * Host bridge given to heurist-reports: record editor, current result,
   * selection, Query Sources and users/groups of Explorer.
   *
   * @private
   * @returns {object} Bridge object.
   */
  _reportsBridge() {
    return {
      // report records are system records: Explorer's record editor (plan 14)
      editRecord: (id) => this.editRecord(id),
      addRecord: (rt, options) => this.addRecord(rt, options),
      canEditRecords: () => this.canEditRecordType('RT_PRESENTATION_SET'),
      // the report record types were installed: load the definitions again
      definitionsChanged: () => this._definitionsChanged(),
      describeQuery: (query) => this._describeQuery(query),
      getCurrentQuery: () => {
        const source = this.sync?.dataSource;
        const query = source ? dataSourceRequest(source)?.q ?? null : null;
        return query ? { query, title: source.title || '' } : null;
      },
      getSelection: () => [...(this.sync?.selection || [])],
      // the one list of query sources and saved filters (review 7): what the user can read, by their names
      getQueryChoices: async () => listQueryChoices({
        apiClient: this.apiClient, dbdefs: await this._ensureDbDefs().catch(() => null), scope: 'user',
        ownerIds: ownerScope(this.userGroups?.data || null)
      }),
      getQueryChoiceDefinition: async (choice) => queryChoiceDefinition(choice, {
        apiClient: this.apiClient, dbdefs: await this._ensureDbDefs().catch(() => null)
      }),
      getUserGroups: async () => (await this.userGroups?.ensure(['users'])) || null,
      // Help of the reports pane and editor (27q3 review 3)
      openManual: (anchor) => this.openManual(anchor)
    };
  }

  /**
   * Build the host action callbacks exposed to mounted presentation modules.
   *
   * @private
   * @returns {object} Host actions bound to this application and its configured host bridge.
   */
  _hostActions() {
    const bridge = this.config.hostBridge || {};
    return {
      // system records in Explorer's record editor, other records in the host editor
      editRecord: (id, options) => this.editRecord(id, options),
      // modules show edit actions only when the outer host can really edit
      canEditRecords: () => this.canEditRecords(),
      canEditRecordType: (recordType) => this.canEditRecordType(recordType),
      // shown in Explorer's own Record view; see viewRecord()
      viewRecord: (id) => this.viewRecord(id),
      addRecord: (rt) => this.addRecord(rt),
      // the record manager (plan 21): Select records of some types in a dialog
      browseRecords: (options) => this.recordEditing.browseRecords(options),
      // Data module: Save selection / collection as Query Source (Quick editor, 2026-12-14)
      saveSelectionAsSource: (ids, options) => this.saveSelectionAsSource(ids, options),
      // same draw-mode Map dialog as the Filter Builder extent picker;
      // the outer host editor is only a fallback without a Map module URL
      editExtent: (value, options) => (this.config.moduleUrls?.map
        ? this.selectFilterExtent(value)
        : bridge.editExtent?.(value, options)),
      // expansion rules of the active DataSource, edited in Explorer's own dialog
      editRules: () => this.editDataSourceRules(),
      updateRules: (rules) => this.updateDataSourceRules(rules),
      canEditRules: () => this.canEditRules(),
      // geographic fields (Map) and time fields (Timeline) of the active DataSource (plan 21a §8)
      editSourceFields: (kind) => this.editSourceFields(kind),
      canEditSourceFields: (kind, moduleId) => this.canEditSourceFields(kind, moduleId),
      canExpandRules: () => this.canExpandRules(),
      describeRules: (rules) => bridge.describeRules?.(rules),
      editFieldset: (value, options) => bridge.editFieldset?.(value, options),
      zoomToExtent: (wkt) => this.zoomActiveMapToExtent(wkt),
      // symbol / thematic map / image filter editors in Explorer's window, not in the
      // module's iframe (2026-10-14); the module saves the result itself
      editSymbology: (value, options) => this.recordEditing.symbology.edit(value, options),
      // a module's manual in Explorer's window (InlineHelp of the module, useHostHelp)
      openHelp: (request) => this.openModuleHelp(request),
      // a module's configuration / publication form in Explorer's window (plan 29); the
      // module applies or publishes the settings it gets back
      openConfiguration: (request) => this.openModuleConfiguration(request),
      // the Website manager after a module's Publish (plan 27b)
      openWebsiteManager: (options) => this.openWebsiteManager(options),
      // published: Explorer on a published page (plan 27b), e.g. Map symbology for this session only
      getHostContext: () => ({
        name: 'heurist-explorer', runtimeMode: 'main', hasMapModule: this.hasActiveMapModule(),
        published: this.config.published === true
      }),
      showDatasource: (source, options) => this.showDatasource(source, options),
      // module request monitors report to Explorer's monitor (trace, Stop)
      registerRequestMonitor: (monitor) => this.requestMonitor.attachChild(monitor)
    };
  }

  /**
   * Stop every running data request of Explorer and all modules. Fetches are
   * aborted and the server is asked to stop the running SQL.
   *
   * @returns {string[]} Request ids that were stopped.
   */
  stopAllQueries() {
    return this.requestMonitor?.abortAll() || [];
  }

  /**
   * Show the rail Stop button while requests run. It appears after a short
   * delay so quick queries do not make it flicker.
   *
   * @private
   * @returns {void}
   */
  _bindRunningQueries() {
    const rail = this.controlPanel?.leftRail;
    if (!rail || !this.requestMonitor) return;
    let timer = null;
    const update = () => {
      const count = this.requestMonitor.inFlightCount;
      if (!count) {
        clearTimeout(timer);
        timer = null;
        rail.setRunningQueries(0);
        return;
      }
      if (rail.isShowingRunningQueries()) {
        rail.setRunningQueries(count, () => this.stopAllQueries());
        return;
      }
      timer ??= setTimeout(() => {
        timer = null;
        const current = this.requestMonitor.inFlightCount;
        rail.setRunningQueries(current, () => this.stopAllQueries());
      }, RUNNING_QUERY_DELAY);
    };
    this.requestMonitor.addEventListener('change', update);
  }

  /** @returns {boolean} Whether presentations may edit the active DataSource's rules (authoring is available). */
  canEditRules() {
    return Boolean(this.querySourcePanel && this.sync?.dataSource);
  }

  /**
   * Whether a module may grow the rules of the active DataSource (Quick and Smart
   * expansion): also on a published page, where the rules change for this visit only.
   *
   * @returns {boolean}
   */
  canExpandRules() {
    return Boolean(this.sync?.dataSource);
  }

  /**
   * Open the Expansion rules dialog for the active DataSource and apply the result.
   *
   * @returns {Promise<Array<object>|null>} Applied rules, or `null` when cancelled or unchanged.
   */
  async editDataSourceRules() {
    const source = this.sync?.dataSource;
    if (!this.canEditRules()) return null;
    const dbdefs = await this._ensureDbDefs();
    const current = source.request?.rules || [];
    const builder = new HRuleBuilder({ dbdefs, lang: this.config.language });
    const save = this._settingsSaveOption();
    const rules = await builder.setRules(current).open({ dataSource: cloneDataSource(source), save });
    if (rules == null) return null;
    const applied = JSON.stringify(rules) === JSON.stringify(current) ? null : await this.updateDataSourceRules(rules);
    if (save?.chosen) await this._saveSettings('rules');
    return applied;
  }

  /**
   * Whether a module can edit its fields of the active DataSource; of several Data modules only the one that shows it.
   *
   * @param {'data'|'map'|'timeline'} [kind] Type of the module.
   * @param {string|null} [moduleId] The module.
   * @returns {boolean}
   */
  canEditSourceFields(kind, moduleId = null) {
    if (!this.canEditRules()) return false;
    const current = kind === 'data' ? this.layout?.findCurrentResultDataModule?.() : null;
    return !current || moduleId == null || String(current.id) === String(moduleId);
  }

  /**
   * Column fields (Data, Table view), Geographic fields (Map) or Time fields (Timeline) of the active DataSource in the dialog of the Query Source
   * editor, opened from the module (plan 21a §8). *Apply* changes the active DataSource and the draft of the editor;
   * *Apply and Save* (a saved Query Source) also writes the changed settings to its record.
   *
   * @param {'data'|'map'|'timeline'} kind Which settings.
   * @returns {Promise<boolean>} False when cancelled, or unchanged and not saved.
   */
  async editSourceFields(kind) {
    const source = this.sync?.dataSource;
    if (!this.canEditRules() || !['data', 'map', 'timeline'].includes(kind)) return false;
    const dbdefs = await this._ensureDbDefs();
    const save = this._settingsSaveOption();
    const recordType = inferRecordTypeId(source.request?.q);
    const defaults = defaultSourceFields(dbdefs, source.request?.q ?? null, this._sourceDefaults());
    const profile = structuredClone(source.presentation?.[kind] || {});
    let value;
    if (kind === 'map') {
      const editor = new HGeoFieldSelector({
        dbdefs, query: source.request?.q ?? null, defaults: defaults.geo,
        editSymbology: (symbology, options) => this.recordEditing.symbology.edit(symbology, options)
      });
      editor.setRecordType(recordType).setMapProfile(profile);
      value = await showHelperDialog('Geographic fields', editor, () => editor.getMapProfile(), { save });
    } else if (kind === 'data') {
      const editor = new HFieldSetEditor({ dbdefs });
      editor.setRecordType(recordType).setValue(profile.fields || []);
      const before = editor.getValue();
      value = await showHelperDialog('Column fields', editor, () => ({ fields: editor.getValue() }), { save });
      // the editor completes the stored columns (header): that is no change
      if (value && sameSettings(value.fields, before)) value = { fields: profile.fields };
    } else {
      const editor = new HTimeFieldSelector({ dbdefs, defaults: defaults.time });
      editor.setRecordType(recordType).setValue((profile.fields || []).map((field) => (typeof field === 'object' ? field : { field })));
      value = await showHelperDialog('Time fields', editor,
        () => ({ fields: editor.getValue().map((item) => item.field) }), { save });
    }
    if (!value) return false;

    const next = { ...profile, ...value };
    if (kind === 'map' && !next.network) delete next.network;
    const changed = !sameSettings(next, profile);
    // the module loads while the record is saved
    const applying = changed ? this.applySourceFields(kind, next) : null;
    const saving = save?.chosen ? this._saveSettings(kind, applying) : null;
    await applying;
    return (await saving) === true || changed;
  }

  /**
   * Change the Data, Map or Timeline settings of the active DataSource and of the draft of the Query Source editor.
   *
   * @param {'data'|'map'|'timeline'} kind Which settings.
   * @param {object} value New profile.
   * @returns {Promise<object|null>} The active DataSource.
   */
  applySourceFields(kind, value) {
    this._settingsChanged(kind);
    if (this._isDraftOfCurrent()) this.querySourcePanel.setPresentation(kind, value);
    return this.sync.setPresentation(kind, value, { dataModuleId: this.layout?.findCurrentResultDataModule?.()?.id ?? null });
  }

  /**
   * The saved Query Source of the active DataSource: its own, or the one the editor was attached to when its query
   * was saved.
   *
   * @private
   * @returns {number} Record id, 0 for a query that is not saved.
   */
  _currentSourceId() {
    const source = this.sync?.dataSource;
    const id = querySourceId(source);
    if (id || !source) return id;
    const draft = this.querySourcePanel?.getDraftDataSource?.();
    return JSON.stringify(draft?.request?.q) === JSON.stringify(source.request?.q) ? querySourceId(draft) : 0;
  }

  /** @private @returns {boolean} Whether the draft of the editor is of the active DataSource (not cleared or replaced). */
  _isDraftOfCurrent() {
    const draft = this.querySourcePanel?.getDraftDataSource?.();
    return queryDefined(draft?.request?.q) && querySourceId(draft) === this._currentSourceId();
  }

  /**
   * The button *Apply and Save* of the dialogs of the modules: for a saved Query Source and a user who can save.
   *
   * @private
   * @returns {import('../widgets/query-source/helpers/saveButton.js').SaveOption|null}
   */
  _settingsSaveOption() {
    const id = this._currentSourceId();
    if (!id || !this.canSaveSources()) return null;
    return {
      title: `${$HR('Update Source')}: ${$HR('Save query source with new presentation settings.')} (${$HR('Query Source')} #${id})`
    };
  }

  /** @private Remember that settings of the active DataSource were changed here and are not saved. */
  _settingsChanged(kind) {
    const key = this.sync.dataSource?.reference?.key || null;
    if (this._changedSettings?.key !== key) this._changedSettings = { key, changed: new Set(), unsaved: new Set() };
    this._changedSettings.changed.add(kind);
    this._changedSettings.unsaved.add(kind);
  }

  /** @private Remember the settings changed by the inline Query Source editor. */
  _noteChangedSettings(before, after) {
    if (!before || before.reference?.key !== after?.reference?.key) return;
    for (const kind of SETTING_KINDS) {
      if (!sameSettings(settingsOf(before, kind), settingsOf(after, kind))) this._settingsChanged(kind);
    }
  }

  /**
   * @private
   * @param {object} source DataSource.
   * @returns {string[]} Its settings changed here and not saved.
   */
  _unsavedSettings(source) {
    const key = this._changedSettings?.key;
    if (!key) return [];
    // a query saved as a new source meanwhile: the active DataSource still has the key of the query
    const same = key === source?.reference?.key || (key === this.sync?.dataSource?.reference?.key
      && querySourceId(source) > 0 && querySourceId(source) === this._currentSourceId());
    return same ? [...this._changedSettings.unsaved] : [];
  }

  /**
   * A copy of the active DataSource given by a module can be older: the settings changed here are put into it.
   *
   * @private
   * @param {object|null} source DataSource.
   * @returns {object|null}
   */
  _withCurrentSettings(source) {
    const current = this.sync?.dataSource;
    if (!source || !current || this._changedSettings?.key !== source.reference?.key
      || current.reference?.key !== source.reference?.key) return source;
    const result = structuredClone(source);
    for (const kind of this._changedSettings.changed) {
      if (kind === 'rules') result.request.rules = structuredClone(current.request?.rules || []);
      else {
        const value = { ...(result.presentation?.[kind] || {}), ...structuredClone(current.presentation?.[kind] || {}) };
        if (!current.presentation?.[kind]?.network) delete value.network;
        result.presentation = { ...(result.presentation || {}), [kind]: value };
      }
    }
    return result;
  }

  /**
   * Write the changed presentation settings of the active DataSource to its Query Source record (PATCH). The query, the
   * name and the Filter Form are never written; a setting that was not changed here neither (the copy of a source from
   * the history can be older than its record).
   *
   * @private
   * @param {'rules'|'data'|'map'|'timeline'} kind Settings of the dialog, always written.
   * @param {Promise<*>|null} [applying] The module is loading the new settings: the Workspace is sent after it.
   * @returns {Promise<boolean>} Whether they were saved (an error is shown).
   */
  async _saveSettings(kind, applying = null) {
    const source = cloneDataSource(this.sync.dataSource);
    const recordId = this._currentSourceId();
    if (!(recordId > 0)) return false;
    const kinds = [...new Set([...this._unsavedSettings(source), kind])];
    try {
      const dbdefs = await this._ensureDbDefs();
      await this._writeQuerySource(recordId, 0, settingsDetails(source, dbdefs, kinds));
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return false;
    }
    for (const saved of kinds) this._changedSettings?.unsaved.delete(saved);
    if (this._isDraftOfCurrent()) this.querySourcePanel.markSettingsSaved(kinds);
    // the last query is opened from the history at the next start
    this._addToHistory(source);
    HMsg.showMsgFlash?.($HR('Saved'), { showDelay: 1000 });
    await Promise.resolve(applying).catch(() => {});
    await this.querySources.load().catch(() => {});
    this._hiddenSources?.clear();
    if (this.workspace?.has({ type: 'source', id: recordId })) await this._syncWorkspaceMap().catch(() => {});
    this.controlPanel?.refreshNavigationLists?.();
    return true;
  }

  /**
   * The Expansion rules dialog for rules that are not of the active DataSource (the CMS designer: an action On
   * selection of a page module, plan 27l1 §3.8). Nothing is applied here.
   *
   * @param {Array<object>} [rules] The rules to edit.
   * @param {{recordTypes?: number[]}} [options] Record types listed first (a new rule starts from them).
   * @returns {Promise<Array<object>|null>} The described rules, or null on Cancel.
   */
  async _editRulesWithBuilder(rules = [], { recordTypes = null } = {}) {
    const dbdefs = await this._ensureDbDefs();
    const current = Array.isArray(rules) ? rules : [];
    const builder = new HRuleBuilder({ dbdefs, lang: this.config.language });
    const result = await builder.setRules(current).open({
      ...(Array.isArray(recordTypes) && recordTypes.length ? { recordTypes } : {}),
      newRule: !current.length
    });
    if (result == null) return null;
    return result.map((rule) => (rule?.name ? rule : { ...rule, ...describeExpansionRule(rule, dbdefs) }));
  }

  /**
   * Replace the active DataSource's expansion rules: described, pushed to the
   * presentations that use rules (no reload) and into the Query Source draft,
   * which becomes dirty so the author can save it (no draft on a published page).
   *
   * @param {Array<object>} rules New expansion rules.
   * @returns {Promise<Array<object>|null>} Applied rules, or `null` when rules can't be changed.
   */
  async updateDataSourceRules(rules) {
    if (!this.canExpandRules() || !Array.isArray(rules)) return null;
    const dbdefs = await this._ensureDbDefs();
    const described = rules.map((rule) => (rule?.name ? rule : { ...rule, ...describeExpansionRule(rule, dbdefs) }));
    this._settingsChanged('rules');
    this.querySourcePanel?.setRules(described);
    await this.sync.setRules(described);
    return structuredClone(described);
  }

  /**
   * Loads (once) and caches the database-definition snapshot used by the
   * Filter Builder.
   *
   * @private
   * @returns {Promise<HDbDefs>} The cached (or newly loaded) database-definition snapshot.
   */
  /**
   * Definitions of the database changed (a module installed record types or fields): the next
   * `_ensureDbDefs()` loads `/def/snapshot` again.
   *
   * @private
   */
  _definitionsChanged() {
    this._dbDefsPromise = null;
    this._dbDefs = null;
  }

  async _ensureDbDefs() {
    if (!this._dbDefsPromise) {
      const url = this.apiClient.buildUrl('/def/snapshot');
      this._dbDefsPromise = HDbDefs.load(url, { lang: this.config.language }).then((dbdefs) => {
        this._dbDefs = dbdefs;
        return dbdefs;
      }, (error) => {
        this._dbDefsPromise = null;
        throw error;
      });
    }
    return this._dbDefsPromise;
  }

  /**
   * Map drawing, query editor and query description (EditorServices, plan 21 Phase 6:
   * shared with the editor mode).
   *
   * @returns {EditorServices}
   */
  get editorServices() {
    this._editorServices ??= new EditorServices({
      config: this.config,
      apiClient: () => this.apiClient,
      ensureDbDefs: () => this._ensureDbDefs(),
      getDbDefs: () => this._dbDefs || null,
      hostActions: () => this._hostActions(),
      browseRecords: (options) => this.recordEditing.browseRecords(options)
    });
    return this._editorServices;
  }

  /**
   * A query in words for titles, e.g. 'Find Persons where Gender is not "Male"';
   * `''` when it cannot be described.
   *
   * @private
   * @param {*} q Query (array, object or text).
   * @returns {string}
   */
  _describeQuery(q) {
    return this.editorServices.describeQuery(q);
  }

  /** Open HFilterBuilder as a value editor and resolve with its JSON query, or null on cancel. */
  async _editQueryWithBuilder(query, filterForm = null, selectExtent = (current) => this.selectFilterExtent(current), options = {}) {
    return this.editorServices.editQuery(query, filterForm, selectExtent, options);
  }

  /**
   * Draw a filter extent in the dedicated Map dialog (EditorServices).
   *
   * @param {object|null} current Existing bounds, used to seed the drawn rectangle.
   * @returns {Promise<object|null>} West/south/east/north bounds, or null on cancel.
   */
  async selectFilterExtent(current = null, options = {}) {
    return this.editorServices.selectFilterExtent(current, options);
  }

  /**
   * Draw a geometry for a geo field of an edit form (EditorServices).
   *
   * @param {string|object|null} current Existing WKT or GeoJSON, drawn first.
   * @param {{allowMultiple?: boolean}} [options] Several objects in one value.
   * @returns {Promise<{type: string, wkt: string, geojson: object}|null>} The drawing, or null on cancel.
   */
  async selectGeometry(current = null, options = {}) {
    return this.editorServices.selectGeometry(current, options);
  }

  /**
   * Whether a Map module is currently mounted in the active layout (not the
   * hidden dedicated instance of EditorServices used for drawing).
   *
   * @returns {boolean} Whether at least one mounted layout module is a ready Map instance.
   */
  hasActiveMapModule() {
    return [...this.modules.values()].some((module) => module.type === 'map' && module.api);
  }

  /**
   * Zoom the active layout's Map module to a WKT geometry's (or an extent's) bounds.
   *
   * @param {string|object} wkt WKT geometry text, or a `{west,south,east,north}` extent.
   * @returns {Promise<boolean>} Whether the map viewport was changed.
   */
  async zoomActiveMapToExtent(wkt) {
    const module = [...this.modules.values()].find((item) => item.type === 'map' && item.api);
    const bounds = isExtent(wkt) ? wkt : extentFromWkt(wkt);
    if (!module || !bounds) return false;
    await module.api.fitBounds(bounds);
    return true;
  }

  /**
   * Activate a module's slot and briefly flash it, to draw the user's attention.
   *
   * @param {string} id Module id.
   * @returns {boolean} True when the module has a slot and was focused.
   */
  focusModule(id) {
    const slot = this.layout?.getSlot(id);
    if (!slot) return false;
    this.layout.activateModule(id);
    slot.classList.remove('h-explorer-slot-focus');
    void slot.offsetWidth;
    slot.classList.add('h-explorer-slot-focus');
    setTimeout(() => slot.classList.remove('h-explorer-slot-focus'), 900);
    return true;
  }

  /**
   * Set the active Explorer datasource.
   *
   * @param {object} source Datasource to activate.
   * @returns {Promise<object|null>} Reusable data module.
   */
  async setDataSource(source) { return this.activateDataSource(source); }

  /**
   * Set the shared record selection.
   *
   * @param {Array<number>} ids Selected record IDs.
   * @returns {Promise<Array<number>>} Updated selection.
   */
  async setSelection(ids) { return this.sync.setSelection(ids); }

  /**
   * Resize the layout and every mounted module.
   *
   * @returns {Promise<boolean>} Always `true`.
   */
  async resize() {
    this.layout?.resize();
    await Promise.all([...this.modules.values()].map((module) => module.resize()));
    return true;
  }

  /**
   * Return Explorer's current serialized state, including every mounted module's own state.
   *
   * @returns {Promise<object>} Current application state.
   */
  async getState() {
    return {
      dataSource: this.sync.dataSource,
      activeMapDocument: this.sync.activeMapDocument,
      selection: [...this.sync.selection],
      activeModuleId: this.layout?.activeModuleId || null,
      layout: this.layout?.getState() || null,
      modules: Object.fromEntries(await Promise.all([...this.modules].map(async ([id, module]) => [id, await module.getState()])))
    };
  }

  /**
   * Tear down every module and Explorer's own owned resources.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    await this._editorServices?.destroy();
    this._editorServices = null;
    this.compactMode?.destroy();
    this.paneToolbar?.destroy();
    this.compactMode = null;
    this.recordChanges?.destroy();
    this._forgetResultChanges();
    await Promise.all([...this.modules.values()].map((module) => module.destroy()));
    this.modules.clear();
    this.sync.destroy();
    void this.querySourcePanel?.destroy?.();
    this.querySourcePanel = null;
    void this.queryTracePanel?.destroy?.();
    this.queryTracePanel = null;
    this.layout?.destroy();
    this.authoringDock?.destroy();
    this.authoringDock = null;
    this.savedFilters?.destroy?.();
    this.recordTypes?.destroy?.();
    this.querySources?.destroy?.();
    this.controlPanel?.destroy?.();
  }
}

/** Load and mount heurist-data's direct (same-realm) bootstrap for `direct` module mode. */
async function mountDirectData(options) {
  const { mountHeuristData } = await import('../../../data/src/direct.js');
  return mountHeuristData(options);
}

/** Load and mount heurist-map's direct entry: the own map of the Story map (Story map review, 2026-11-25). */
async function mountDirectMap(options) {
  const { mountHeuristMap } = await import('../../../map/src/direct.js');
  return mountHeuristMap(options);
}

/** Load and mount heurist-timeline's direct entry: the own timeline of the Story map. */
async function mountDirectTimeline(options) {
  const { mountHeuristTimeline } = await import('../../../timeline/src/direct.js');
  return mountHeuristTimeline(options);
}

/** Load the Export tool (its own lazy chunk). */
function loadExportTool() {
  return import('../tools/export/ExportTool.js');
}

/** Lazy chunk of the Actions tool (plan 33). */
function loadActionsTool() {
  return import('../tools/actions/ActionsTool.js');
}

/** Lazy chunk of the Story map tool (plan 27q1). */
function loadStoryMapTool() {
  return import('../tools/storymap/StoryMapTool.js');
}

/** Load the Crosstabs tool chunk (plan 27q2). */
function loadCrosstabsTool() {
  return import('../tools/crosstabs/CrosstabsTool.js');
}

/** Load the crosstab designer chunk (plan 27q2 §17). */
function loadCrosstabsDesigner() {
  return import('../tools/crosstabs/CrosstabsDesigner.js');
}

/** Load and mount heurist-reports' direct bootstrap into the Reports tool. */
async function mountDirectReports(options) {
  const { mountHeuristReports } = await import('../../../reports/src/direct.js');
  return mountHeuristReports(options);
}

/** Load and mount the Website manager's direct bootstrap, over the whole screen (plan 27b §11). */
async function mountDirectWebsite(options) {
  const { mountWebsiteManager } = await import('../../../website/src/direct.js');
  return mountWebsiteManager(options);
}

/** Load the website bundle's direct entry and open the CMS designer alone (27q3 review 6). */
async function openDirectWebsiteDesigner(options) {
  const { openWebsiteDesigner } = await import('../../../website/src/direct.js');
  return openWebsiteDesigner(options);
}

/** Load and mount heurist-recordview's direct (same-realm) bootstrap for `direct` module mode. */
async function mountDirectRecordView(options) {
  const { mountHeuristRecordView } = await import('../../../recordview/src/direct.js');
  return mountHeuristRecordView(options);
}

/** Width of the collapsed Search pane of a published page (magnifier and the vertical "Search"). */
const PUBLISHED_SEARCH_STRIP = 22;

/** Saved filter ids of a published page's filters. */
function pageFilterIds(pageFilter) {
  return pageFilter.items.filter((item) => item.kind === 'filter').map((item) => item.id);
}

/** Direct-mode bootstraps, keyed by module type. Only types listed here support `mode: 'direct'`. */
const DIRECT_MOUNTERS = {
  data: mountDirectData,
  recordview: mountDirectRecordView
};

/** Header captions of the tool modules. */
const TOOL_TITLES = {
  report: 'Custom reports manager and editor',
  crosstabs: 'Crosstabs / Charts',
  actions: 'Actions Dashboard',
  export: 'Export records',
  storymap: 'Story map'
};

/** Explorer's built-in default layout: Data west, Map center. */
function defaultLayout() {
  return [
    { id: 'data', type: 'data', region: 'west', context: { role: 'current' } },
    { id: 'map', type: 'map', region: 'center' }
  ];
}

/** Normalize a persisted or bootstrap layout value, guaranteeing Data and Map are present. */
function normalizeLayout(value) {
  const list = Array.isArray(value) ? value : value?.modules;
  const normalized = (Array.isArray(list) ? list : defaultLayout())
    .filter((item) => item && ['data', 'map', 'timeline', 'graph', 'recordview'].includes(item.type))
    .map((item, index) => ({
      ...item,
      id: String(item.id || `${item.type}-${index + 1}`),
      context: item.context || (item.type === 'data' && (item.id === 'data' || index === 0) ? { role: 'current' } : null)
    }));

  // Data and Map are Explorer's default long-lived presentation modules.
  // Older saved layout settings may predate the cardinal layout and omit one
  // or both; guarantee that they are present rather than leaving Explorer
  // with only an optional presentation such as Timeline.
  if (!normalized.some((item) => item.type === 'data')) {
    normalized.unshift({
      id: 'data',
      type: 'data',
      region: 'west',
      context: { role: 'current' }
    });
  }

  if (!normalized.some((item) => item.type === 'map')) {
    normalized.push({
      id: 'map',
      type: 'map',
      region: 'center'
    });
  }

  return normalized;
}

function queryDefined(q) { return q != null && (typeof q !== 'string' || q.trim().length > 0); }

/**
 * Whether a host bridge action can be used: the action exists and the bridge's
 * `can…()` check answers true. A bridge without the check cannot prove it
 * (e.g. an older cached host script), so the action is not offered.
 *
 * @param {object|null} bridge Host bridge.
 * @param {string} action Action name (e.g. `editRecord`).
 * @param {string} check Check name (e.g. `canEditRecords`).
 * @returns {boolean} Whether the action is usable.
 */
function hostCan(bridge, action, check) {
  if (typeof bridge?.[action] !== 'function') return false;
  if (typeof bridge[check] !== 'function') return false;
  try {
    return bridge[check]() === true;
  } catch {
    return false;
  }
}

/** Milliseconds a request must run before the rail shows the Stop button. */
const RUNNING_QUERY_DELAY = 300;

/** localStorage key of the query trace switch (per browser). */
const TRACE_PREFERENCE_KEY = 'heurist-explorer-query-trace';
/** localStorage key of the query trace pane being open (per browser). */
const TRACE_SHOWN_KEY = 'heurist-explorer-query-trace-shown';

/** @returns {boolean} Whether the query trace pane was left open in this browser. */
function readTraceShown() {
  try {
    return globalThis.localStorage?.getItem(TRACE_SHOWN_KEY) === '1';
  } catch {
    return false;
  }
}

/** @param {boolean} shown Remember whether the query trace pane is open in this browser. */
function writeTraceShown(shown) {
  try {
    globalThis.localStorage?.setItem(TRACE_SHOWN_KEY, shown ? '1' : '0');
  } catch {
    // storage blocked: the pane is not reopened next time
  }
}

/** @returns {boolean} Whether the query trace was switched on in this browser. */
function readTracePreference() {
  try {
    return globalThis.localStorage?.getItem(TRACE_PREFERENCE_KEY) === '1';
  } catch {
    return false;
  }
}

/** @param {boolean} enabled Remember the query trace switch in this browser. */
function writeTracePreference(enabled) {
  try {
    globalThis.localStorage?.setItem(TRACE_PREFERENCE_KEY, enabled ? '1' : '0');
  } catch {
    // storage blocked: the switch is not remembered
  }
}

/** @returns {number} Record id of a saved Query Source, 0 for other DataSources. */
function querySourceId(source) {
  return source?.reference?.type === 'source' ? Number(source.reference.id) || 0 : 0;
}

/** @returns {Array|object} Expansion rules or a presentation profile of a DataSource. */
function settingsOf(source, kind) {
  return kind === 'rules' ? source.request?.rules || [] : source.presentation?.[kind] || {};
}

/** Whether two DataSources have the same query and Filter Form (no new search is needed). */
function sameSearch(a, b) {
  const same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
  return same(a.request?.q, b.request?.q)
    && same(a.presentation?.filterForm || null, b.presentation?.filterForm || null);
}

/** Whether two settings are the same (any order of keys; null, false and empty values are as not set). */
function sameSettings(a, b) {
  const plain = (value) => {
    if (Array.isArray(value)) return value.length ? value.map(plain) : null;
    if (!value || typeof value !== 'object') return value === false || value === '' ? null : value ?? null;
    const entries = Object.entries(value).map(([key, item]) => [key, plain(item)]).filter(([, item]) => item !== null);
    return entries.length ? Object.fromEntries(entries.sort(([x], [y]) => (x < y ? -1 : 1))) : null;
  };
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
}

/** @returns {string} Why nothing can be added to "Selected". */
function selectedFullText() {
  return $HR('Selected can have at most {n} Query Sources. Remove some of them first.').replace('{n}', String(SELECTED_LIMIT));
}
