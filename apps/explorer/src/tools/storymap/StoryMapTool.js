/**
 * @file StoryMapTool.js
 * @brief Story map tool of Explorer (plan 27q1 §7, §15; plan 27q3): the viewer pane and the full screen editor of story
 *        maps (one widget, `mode` viewer | editor).
 *
 * A story map is a Presentation set (2-1112) of kind StoryMap: its name, the source query (2-12, the story topics) and
 * the settings (Configuration 2-1187, storyMapModel.js). **Viewer** (the pane, 27q3 §2): New | selector | Edit
 * ‖ Show for | Refresh | Publish, and on the header of the pane List and Help; List shows the story maps of the database and the website pages of the selected
 * one (field 2-1204), Delete is there. **Editor** (full screen, ExplorerApplication.openStoryMapDesigner): header with
 * Close and the common toolbar of the presentations (presentationShell.js): New | selector | Properties | Save | Save as ‖
 * Show for | Refresh | Publish; the form is always open. Publish (both modes): a web page with the story map and the
 * story topic chosen in Show for (Explorer's publication form).
 * The form (HEditForm, storyMapForm.js) is applied at once, except the query, the rule and the background map: they
 * make Apply primary and are applied after a question.
 * **Show for** (Story map review, 2026-11-25), in both modes: *Current result* | *Story topics* (the own query) | *Any
 * <topic type>*, and a record picker (HInputResource) of the story topic record type in that range; the story is the
 * story of the chosen record. Explorer's selection is not followed (a click on the Map or in Data does not change the
 * story). The story is HStoryMap, its current element on a map (StoryMapBinding over the Map public API): the editor
 * has its own map with a timeline under it (the direct entries of Map and Timeline, mounted by Explorer); the View
 * uses the Map and Timeline modules of Explorer (item 25, 2026-12-21: no own map there).
 * The editor has HCardinalLayout whatever the orientation of the stories: the form on the west (it can be collapsed), the
 * story in the center, the own map and timeline on the east. Opened by the CMS designer with `?tool=storymap&preset=<id>`
 * (ExplorerApplication.openStoryMap).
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

import { HBaseWidget } from '#shared/widgets/HBaseWidget.js';
import { $HR, HMsg } from '#shared/ui';
import { askChoice } from '#shared/ui/askChoice.js';
import { HEditForm } from '#shared/widgets/edit-form/HEditForm.js';
import { HCardinalLayout } from '#shared/widgets/layout/HCardinalLayout.js';
import {
  confirmLeave, createFormSwitches, createScopeSelect, createSourceHeader, formSwitchState, presentationButton,
  renderHeaderActions, renderPresentationToolbar, togglePresentationList
} from '#shared/widgets/presentation/presentationShell.js';
import { createHInput } from '#shared/widgets/form/inputs/createHInput.js';
import { storyTopicInputOptions } from '#shared/widgets/storymap/storyTopicInput.js';
import { HPresentationList } from '#shared/widgets/presentation/HPresentationList.js';
import { describePresentationUse, renderPresentationPages } from '#shared/widgets/presentation/presentationPages.js';
import { HTree } from '#shared/widgets/tree/HTree.js';
import { HStoryMap } from '#shared/widgets/storymap/HStoryMap.js';
import { StoryMapBinding } from '#shared/widgets/storymap/storyMapBinding.js';
import { StoryMapService } from '#shared/widgets/storymap/storyMapService.js';
import { storyTimelineLayer, storyTimelineSync } from '#shared/widgets/storymap/storyMapTimeline.js';
import {
  defaultPlaces, normalizeStoryMapSettings, queryRecordTypes, RANGE_LIMIT, SINGLE_ORDER_KEY, SINGLE_STORY_ID, storyElementLink, storyElementTypes, storyTopicType, withType
} from '#shared/widgets/storymap/storyMapModel.js';
import { RecordEditClient } from '#shared/data/RecordEditClient.js';
import { storyStylesSpecials } from './storyStylesEditors.js';
import { StoryPlacesEditor } from './StoryPlacesEditor.js';
import { MANUAL_APPLY, formValues, orderTerms, storyMapForm, valuesSettings } from './storyMapForm.js';
import './StoryMapTool.css';

/** Width of the pane below which the story is hidden while the form is open: side by side / one above the other. */
const NARROW = Object.freeze({ side: 600, above: 400 });

/** Editor: start width of the form and least width of the own map (px). */
const FORM_WIDTH = 420;
const MIN_MAP_WIDTH = 280;

// the ones of the tool and of the website element (27q3 §13): kept as exports of the tool
export { RANGE_LIMIT, withType };

/** The choices of Show for (27q3 Story map review, 2026-11-25). */
export const SHOW_FOR = Object.freeze(['current', 'own', 'any']);

/** Session key: Show for and the chosen topic per story map. */
const SCOPE_KEY = 'h-storymap-scope';

/** Delay of the instant apply after a change of the form (ms). */
const APPLY_DELAY = 300;

/** The elements of a single story must have one record type (order, places, new elements). */
const QUERY_TYPE_MESSAGE = 'All story elements must be of one record type: choose one record type in the query';

/** Story map tool widget. */
export class StoryMapTool extends HBaseWidget {
  /**
   * @param {object} options Tool options.
   * @param {object} options.apiClient API client of Explorer (writes).
   * @param {function(): Promise<object>} options.getDbDefs Database definitions (HDbDefs).
   * @param {function(): object|null} options.getDataSource Current DataSource.
   * @param {function(): number[]} options.getSelection Selected record ids.
   * @param {function(): (object|null|Promise<object|null>)} options.getMap Public API of Explorer's Map module.
   * @param {function(): (object|null|Promise<object|null>)} [options.getTimeline] Public API of Explorer's Timeline module
   *        (none: no pane); the story is a band of it while there is no own timeline (27q3 review 6).
   * @param {function(object, string): Promise<*>} [options.showRecords] Show a query as the result of Explorer.
   * @param {function(number[]): Promise<*>} [options.selectRecords] Select records in Explorer.
   * @param {function(number): Promise<{saved: boolean}>} [options.editRecord] Explorer's record editor.
   * @param {function(number, object): Promise<{saved: boolean, recordId: number}>} [options.addRecord] A new record in
   *        Explorer's record editor (`{values}`: first values by field id): Add story element (2026-12-10).
   * @param {function(object): Object<number, object>} [options.specialEditors] Special editors of the record editor
   *        by field id (RecordEditorHost.specialEditors): the query and the rule.
   * @param {function(): Promise<object>} [options.formServices] Services of pointer fields (RecordEditorHost.formServices).
   * @param {function(object, object): Promise<object|null>} [options.editSymbology] Symbology editor (plan 17).
   * @param {function(string): void} [options.openManual] Explorer manual at a section (Help: `storymap`).
   * @param {'viewer'|'editor'} [options.mode='viewer'] The pane, or the full screen editor.
   * @param {function(number): Promise<{presetId: number}|null>} [options.openDesigner] Viewer: the editor of a story map
   *        (0: a new one); resolves when it is closed.
   * @param {function({id: number, kind: string, site: object|null}): *} [options.editPage] Viewer, List: edit a website page that shows a story map.
   * @param {HTMLElement|null} [options.headerActions] Viewer: the buttons on the header of the pane (List, Help).
   * @param {function(): boolean} [options.minimizePane] Viewer: minimise the pane when the story map is alone in it
   *        (Close and clear).
   * @param {function({presetId: number}): void} [options.onClose] Editor: closed (unsaved changes asked first).
   * @param {function(object): Promise<*>} [options.publish] Publish the story map with a story topic as a web page:
   *        `{presetId, title, topic, presets, topicTitle, typeName, hasQuery, range, query}`; a single story:
   *        `{presetId, title, single: true, presets}`.
   * @param {function(HTMLElement): Promise<object>} [options.mountOwnMap] Editor: mount a Map of its own (its public API).
   * @param {function(HTMLElement): Promise<object>} [options.mountOwnTimeline] Editor: mount a Timeline of its own.
   * @param {function(HTMLElement): Promise<object>} [options.mountPlacesMap] Mount the Map of the story places editor
   *        (drawing mode, plan 27q5); none: no Edit places.
   * @param {object} options.runtime `{apiBaseUrl, database, requestHeaders, accessToken, language}`.
   */
  constructor(options) {
    super();
    this.tool = options;
    this.mode = options.mode === 'editor' ? 'editor' : 'viewer';
    this.language = options.runtime?.language || 'eng';
    const headers = { ...(options.runtime?.requestHeaders || {}) };
    if (options.runtime?.accessToken) headers.Authorization = `Bearer ${options.runtime.accessToken}`;
    this.service = new StoryMapService({ apiBaseUrl: options.runtime?.apiBaseUrl, database: options.runtime?.database, headers });
    this.preset = null;
    this.presets = [];
    this.templates = [];
    this.values = this._valuesOf(null);
    // the settings shown by the story (the query, the rule and the background map wait for Apply)
    this.applied = this.values.settings;
    // the query of the elements of a single story, as shown
    this.appliedQuery = null;
    this.pending = new Set();
    this._dirty = false;
    // Show for (Story topics first when the story map has their query, else All <type>) and the chosen story topic
    this.scope = 'any';
    this.topicId = 0;
    this.rangeIds = null;
    // only the editor has its own map and timeline (item 25, 2026-12-21)
    this.ownMapOn = this.mode === 'editor' && typeof options.mountOwnMap === 'function';
    this.ownMap = null;
    this.ownTimeline = null;
    this._timeline = storyTimelineSync(() => this.ownTimeline);
    // the View: Explorer's Timeline pane has the story as a band "StoryMap: <name>"
    this._hostTimeline = storyTimelineLayer(() => (this.ownMapOn ? null : this.tool.getTimeline?.() ?? null), () => this._layerTitle());
  }

  /**
   * Toolbar, form (closed) and the story.
   *
   * @returns {Promise<StoryMapTool>}
   */
  async render() {
    this.dbdefs = await this.tool.getDbDefs().catch(() => null);
    // Browse of the record picker of Show for
    this._services = (await this.tool.formServices?.().catch(() => null)) || null;
    this.container.classList.add('h-storymap-tool', `is-${this.mode}`);
    // the browser asks before the window or tab with unsaved changes is closed or reloaded (2026-12-24)
    if (this.mode === 'editor' && globalThis.window) {
      this.listen(globalThis.window, 'beforeunload', (event) => {
        if (!this._dirty) return;
        event.preventDefault();
        event.returnValue = '';
      });
    }
    // the editor: the header with Help | Close (27q3 §2.3, review 3)
    this.header = this.mode === 'editor'
      ? createSourceHeader({
        title: '',
        closeTitle: 'Close the story map editor',
        onClose: () => void this.close(),
        actions: [this.tool.openManual ? { icon: 'fa-circle-question', label: 'Help of the story map', run: () => this.tool.openManual('storymap') } : null]
      })
      : null;
    this.toolbar = element('div', 'h-toolbar h-storymap-tool-toolbar');
    this.toolbar.setAttribute('role', 'toolbar');
    this.main = element('div', 'h-storymap-tool-main');
    this.formPane = element('div', 'h-storymap-tool-form');
    this.formHost = element('div', 'h-storymap-tool-form-body');
    this.formFooter = element('div', 'h-storymap-tool-form-footer');
    this.formSwitches = createFormSwitches(() => this.form);
    this.formSwitches.classList.add('h-storymap-tool-form-switches');
    this.formPane.append(this.formSwitches, this.formHost, this.formFooter);
    this.formPane.hidden = true;
    this.view = element('div', 'h-storymap-tool-view');
    // the editor: the form on the west of HCardinalLayout whatever the orientation of the stories (review 2026-11-25)
    if (this.mode === 'editor') this.main.append(this.view);
    else this.main.append(this.formPane, this.view);
    this.content = element('div', 'h-storymap-tool-content');
    this.content.append(this.main);
    if (this.mode === 'editor') {
      this.layoutHost = element('div', 'h-storymap-tool-layout');
      this.container.replaceChildren(this.header.element, this.toolbar, this.layoutHost);
      // the own map on the east takes a half of the place without the form
      const width = this.layoutHost.getBoundingClientRect().width || globalThis.innerWidth || 0;
      this.layout = new HCardinalLayout(this.layoutHost, {
        westSize: FORM_WIDTH, minWest: 300, minCenterWidth: 320, keepCenter: true,
        eastSize: Math.max(MIN_MAP_WIDTH, Math.round((width - FORM_WIDTH) / 2)), minEast: MIN_MAP_WIDTH
      });
      this.layout.setContent('west', this.formPane);
      this.layout.setContent('center', this.content);
      this._renderFormToggle();
      this._syncWest();
      if (this.ownMapOn) this._renderGeo();
    } else {
      this.container.replaceChildren(...(this.header ? [this.header.element] : []), this.toolbar, this.content);
    }
    await Promise.all([this._loadPresets(), this._loadTemplates()]);
    this._renderToolbar();
    this._mountStory();
    if (this.ownMapOn) void this._openOwnMap();
    if (typeof ResizeObserver === 'function') {
      this._resize = new ResizeObserver(() => this._layout());
      this._resize.observe(this.container);
    }
    this._layout();
    this.state = 'rendered';
    return this;
  }

  /**
   * Open a story map: Show for and the topic kept for it in this session. `showSource`: Show for = Story topics, its
   * records become the result of Explorer and the first one is shown.
   *
   * @param {number} id Presentation set id.
   * @param {{showSource?: boolean}} [options]
   * @returns {Promise<boolean>} False when it was not found.
   */
  async openPreset(id, { showSource = false } = {}) {
    const preset = await this.service.loadPreset(id).catch(() => null);
    if (!preset) {
      HMsg.showMsgErr?.($HR('The story map was not found'));
      return false;
    }
    this.preset = preset;
    this.values = this._valuesOf(preset);
    this._takeApplied();
    this.pending.clear();
    this._dirty = false;
    const kept = readSession(`${SCOPE_KEY}-${preset.id}`) || {};
    this.scope = showSource && this._hasQuery() ? 'own' : this._validScope(kept.scope);
    this.topicId = showSource ? 0 : Number(kept.topic) || 0;
    if (!this.presets.some((item) => item.id === preset.id)) this.presets.push({ id: preset.id, title: preset.title });
    // the editor: the form is always open (Story map review item 1, 2026-11-25)
    if (this.mode === 'editor') this.editing = true;
    this._renderToolbar();
    if (this.mode === 'editor' && this.formPane.hidden) await this._toggleForm();
    else if (!this.formPane.hidden) await this._renderForm({ read: false });
    this._layout();
    // the story of the story map before goes
    await this.story?.clear();
    await this._updateStory({ reload: true });
    if (showSource && preset.query != null && this.tool.showRecords) await this.tool.showRecords(preset.query, preset.title);
    await this._refreshRange();
    // opened from the CMS designer: the first story topic is shown
    if (showSource && !this.topicId && this.rangeIds?.length) await this._showTopic(this.rangeIds[0]);
    return true;
  }

  /** Explorer's result changed: the range of Show for = Current result (no story is chosen by it). */
  async setDataSource(source) {
    this.source = source;
    if (this.scope === 'current') await this._refreshRange();
  }

  /**
   * Explorer's selection changed: not followed (Story map review item 6, 2026-11-25): the story is chosen in Show for.
   *
   * @returns {Promise<void>}
   */
  async setSelection() {}

  /** @returns {boolean} Changes of the form that are not saved. */
  hasUnsavedChanges() {
    return this._dirty === true;
  }

  /**
   * Editor: a new story map (the form open).
   *
   * @returns {Promise<void>}
   */
  newStoryMap() {
    return this._new({ ask: false, open: true });
  }

  /**
   * Editor: close (Save | Discard | Cancel first when there are changes).
   *
   * @returns {Promise<boolean>} False when the user stays.
   */
  async close() {
    if (!(await this._confirmLeave())) return false;
    this._dirty = false;
    this.tool.onClose?.({ presetId: this.preset?.id || 0 });
    return true;
  }

  /**
   * Viewer: the story maps were changed in the editor: read the list again and show the one closed there.
   *
   * @param {number} [presetId]
   * @returns {Promise<void>}
   */
  async reload(presetId = 0) {
    await this._loadPresets();
    const id = Number(presetId) || this.preset?.id || 0;
    if (id && this.presets.some((item) => item.id === id)) {
      await this.openPreset(id);
      return;
    }
    this.preset = null;
    this.values = this._valuesOf(null);
    this._takeApplied();
    this._renderToolbar();
    await this._updateStory({ reload: true });
  }

  /**
   * Viewer: the List of the story maps in the pane (27q3 §2.1), or the story again.
   *
   * @param {boolean} [show] Show the List; default: the other one.
   * @returns {Promise<void>}
   */
  async toggleList(show = !this.list) {
    if (!show) {
      // the List is kept (hidden) with its selection: shown again it is not read again (27q3 review 6)
      if (this.list) this._hiddenList = this.list;
      this.list = null;
      if (this.listHost) this.listHost.hidden = true;
      this.toolbar.hidden = false;
      this.content.hidden = false;
      this._renderHeaderActions();
      return;
    }
    if (this.list || this.mode !== 'viewer') return;
    // the List only: no story (review 2026-11-25)
    this.toolbar.hidden = true;
    this.content.hidden = true;
    if (this._hiddenList) {
      this.list = this._hiddenList;
      this._hiddenList = null;
      this.listHost.hidden = false;
      this._renderHeaderActions();
      await this.list.showAgain({ changes: this._listChanges, selectedId: this.preset?.id || null });
      this._listChanges = null;
      return;
    }
    this._listChanges = null;
    this.listHost = element('div', 'h-storymap-tool-list-mode');
    this.container.append(this.listHost);
    const design = Boolean(this.tool.openDesigner);
    this.list = new HPresentationList().attach(this.listHost, {
      apiClient: this.tool.apiClient,
      dbdefs: this.dbdefs,
      kinds: ['storymap'],
      title: 'Story maps',
      newLabel: 'New story map',
      // New, Help and View are on the header of the pane (27q3 review 3)
      showBar: false,
      selectHint: 'Select a story map in the list',
      selectedId: this.preset?.id || null,
      canEdit: design,
      onNew: design ? () => void this._design(0) : null,
      onEdit: design ? (id) => void this._design(id) : null,
      editRecord: this.tool.editRecord || null,
      describeUse: (id) => describePresentationUse(this.tool.apiClient, this.dbdefs, id),
      onDeleted: (id) => void this.reload(this.preset?.id === id ? -1 : 0),
      // no story map yet: the editor at once (27q3 §2.2)
      onEmpty: design ? () => void this._design(0) : null,
      renderOutputs: (id, host) => renderPresentationPages(host, {
        apiClient: this.tool.apiClient, dbdefs: this.dbdefs, presentationId: id, editPage: this.tool.editPage || null
      }),
      baseUrl: this.tool.runtime?.baseUrl,
      database: this.tool.runtime?.database
    });
    // after this.list is set: the buttons of the List
    this._renderHeaderActions();
    await this.list.render();
  }

  /** @returns {Promise<void>} */
  async destroy() {
    await this.list?.destroy();
    await this._hiddenList?.destroy();
    this.list = null;
    this._hiddenList = null;
    this.tool.headerActions?.replaceChildren();
    void this._hostTimeline.reset();
    this._resize?.disconnect();
    clearTimeout(this._applyTimer);
    this.picker?.destroy?.();
    this.picker = null;
    await this.form?.destroy();
    await this.story?.destroy();
    this.story = null;
    await this._destroyOwnMap();
    this.layout?.destroy();
    this.layout = null;
    await super.destroy();
  }

  // ------------------------------------------------------------------ data

  /** @private Field, type and term ids of the database. */
  _ids() {
    const id = (code) => Number(this.dbdefs?.dbconst?.(code)) || 0;
    return {
      rectype: id('RT_PRESENTATION_SET'), name: id('DT_NAME'), query: id('DT_QUERY_STRING'), rules: id('DT_EXPANSION_RULES'),
      configuration: id('DT_CONFIGURATION'), type: id('DT_PRESENTATION_TYPE'), storymap: id('TRM_PRESENTATION_STORYMAP'),
      mapDocument: id('RT_MAP_DOCUMENT')
    };
  }

  /** @private The story maps of the database (Presentation sets of kind StoryMap). */
  async _loadPresets() {
    const ids = this._ids();
    if (!ids.rectype) {
      this.presets = [];
      return;
    }
    const answer = await this.tool.apiClient.get('/records', {
      query: { q: JSON.stringify([{ t: String(ids.rectype) }]), fields: `rec_ID,rec_Title,${ids.type}`, limit: 1000 }
    }).catch(() => null);
    this.presets = ((answer?.data ?? answer)?.records || [])
      .filter((record) => {
        const type = Number([record.details?.[ids.type]].flat()[0]) || 0;
        return !type || type === ids.storymap;
      })
      .map((record) => ({ id: Number(record.rec_ID), title: String(record.rec_Title || `#${record.rec_ID}`) }))
      .sort((a, b) => a.title.localeCompare(b.title));
  }

  /** @private The report templates (cards first). */
  async _loadTemplates() {
    // reports are Presentation sets (plan 27q3): meta.items has the reports only
    const answer = await this.tool.apiClient.get('/presentation', { query: { fields: 'rec_ID', limit: 5000 } }).catch(() => null);
    this.templates = Object.values((answer?.data ?? answer)?.meta?.items ?? {})
      .filter((report) => report.id != null)
      .map((report) => ({ id: Number(report.id), title: report.title || report.file || `#${report.id}`, card: Boolean(report.isCardView) }))
      .sort((a, b) => Number(b.card) - Number(a.card) || a.title.localeCompare(b.title));
  }

  /** @private Name, query text and settings of a preset (or a new story map). */
  _valuesOf(preset) {
    const query = preset?.query == null ? '' : (typeof preset.query === 'string' ? preset.query : JSON.stringify(preset.query));
    const settings = normalizeStoryMapSettings(preset?.configuration || null);
    // an older story map: the topic type of its query (Story map review, 2026-11-25)
    if (!settings.story.topicType) settings.story.topicType = storyTopicType(settings, query || null);
    return { title: preset?.title || '', query, settings };
  }

  /** @private Type of the story elements (the rule's last level; a single story: of its query), 0 for any or none. */
  _elementType(settings = this.values.settings, query = this.values.query) {
    const types = settings.story.single ? queryRecordTypes(query) : storyElementTypes(settings.story.rule);
    return types.length === 1 ? types[0] : 0;
  }

  /** @private @returns {boolean} The story shown is a single story: no topic, no Show for (item 20, 2026-12-18). */
  _single() {
    return this.applied?.story?.single === true;
  }

  /** @private The values are the ones shown: the settings, and the query of the elements of a single story. */
  _takeApplied() {
    this.applied = structuredClone(this.values.settings);
    this.appliedQuery = this.applied.story.single && this._hasQuery() ? parseQuery(this.values.query.trim()) : null;
  }

  /** @private The story with the applied settings (a single story: its elements by the applied query). */
  async _updateStory({ reload = false } = {}) {
    await this.story?.setSettings(this.applied, { sourceQuery: this.appliedQuery, title: this.values.title, reload });
    // a single story without elements: no current element tells the timeline
    if (this._single()) this._syncTimeline(this.story?.items?.[this.story.current] || null);
  }

  // ------------------------------------------------------------------ save, delete, run

  /**
   * @private Save the story map; `asNew`: a new Presentation set with the values of the form (Save as), its name with
   * "(copy)" when it was not changed.
   * @returns {Promise<boolean>} Saved.
   */
  async _save({ asNew = false } = {}) {
    const ids = this._ids();
    if (!ids.rectype || !ids.configuration || !ids.type) {
      HMsg.showMsgErr?.($HR('This database has no record type Presentation set (2-1112)'));
      return false;
    }
    if (!(await this._checkForm())) return false;
    if (asNew && this.values.title.trim() === String(this.preset?.title || '').trim()) {
      this.values.title = `${this.values.title.trim()} (${$HR('copy')})`;
    }
    const title = this.values.title.trim();
    const settings = structuredClone(this.values.settings);
    if (!settings.actions) delete settings.actions;
    if (settings.story.single) {
      // what a single story does not have is not written
      delete settings.story.topicType;
      delete settings.story.rule;
      delete settings.start.template;
      delete settings.end.template;
      delete settings.presentation.messages.intro;
    }
    const details = {
      [ids.name]: [title],
      [ids.type]: [ids.storymap],
      [ids.configuration]: [JSON.stringify(settings)],
      [ids.query]: this.values.query.trim() ? [this.values.query.trim()] : []
    };
    try {
      const id = asNew ? 0 : (this.preset?.id || 0);
      const answer = id
        ? await this.tool.apiClient.request(`/presentation/${id}`, { method: 'PATCH', body: { details } })
        // a new story map is public, as a new crosstab (27q3 review 3); Properties changes it
        : await this.tool.apiClient.post('/presentation/0', { body: { rec_RecTypeID: ids.rectype, rec_NonOwnerVisibility: 'public', details } });
      const saved = Number((answer?.data ?? answer)?.records?.[0]?.rec_ID ?? (answer?.data ?? answer)?.recordId ?? id) || 0;
      this._dirty = false;
      this._syncApply();
      await this._loadPresets();
      if (saved) await this.openPreset(saved);
      HMsg.showMsgFlash?.($HR('Saved'), { showDelay: 1500 });
      return true;
    } catch (error) {
      HMsg.showMsgErr?.(errorText(error));
      return false;
    }
  }

  /**
   * @private The check of the form before Save and Apply (required fields and formats, marked in the form as in every
   * HEditForm); a closed form is opened for it. The values are read into `this.values`.
   * @returns {Promise<boolean>} The form is fine.
   */
  async _checkForm() {
    if (this.formPane.hidden) await this._toggleForm();
    if (!this.form) return false;
    const problems = this.form.validate();
    this._readForm();
    if (problems.length) {
      // the marked fields are seen
      if (this.layout?.state.west.collapsed) this.layout.expand('west');
      HMsg.showMsgFlash?.($HR('Fill in the required fields of the configuration'), { showDelay: 2500 });
      return false;
    }
    // the raw text of the query is not checked when it is typed
    if (this.values.settings.story.single && !this._elementType()) {
      HMsg.showMsgErr?.($HR(QUERY_TYPE_MESSAGE));
      return false;
    }
    return true;
  }

  /** @private Unsaved changes: Save | Discard | Cancel (27q3 §3.2). @returns {Promise<boolean>} The caller may go on. */
  _confirmLeave() {
    return confirmLeave({ dirty: this._dirty, save: () => this._save(), message: 'Story has been changed. Save changes?' });
  }

  /** @private Viewer: the editor (full screen); the pane shows the story map closed there, the List is read again. */
  async _design(presetId) {
    const result = await this.tool.openDesigner?.(Number(presetId) || 0);
    await this.reload(result?.presetId || 0);
    if (this.list) {
      this.list.selectedId = result?.presetId || this.list.selectedId;
      await this.list.reload();
    } else if (this._hiddenList) {
      this._listChanges = 'list';
    }
  }

  /** @private The Presentation set in the record editor (name, owner, visibility). */
  async _editRecord() {
    const id = this.preset?.id;
    if (!id || !this.tool.editRecord || !(await this._confirmLeave())) return;
    const result = await this.tool.editRecord(id);
    if (result?.saved === false) return;
    if (this._hiddenList) this._listChanges = 'list';
    await this._loadPresets();
    await this.openPreset(id);
  }

  // ------------------------------------------------------------------ Show for (Story map review, 2026-11-25)

  /** @private The record type of the story topics (the form's value, else the stored one, else the query's type). */
  _topicType() {
    return storyTopicType(this.values.settings, this.values.query || null);
  }

  /** @private The story map has a query of story topics. */
  _hasQuery() {
    return String(this.values.query || '').trim() !== '';
  }

  /** @private A Show for choice that is offered now (Story topics only with a query). */
  _validScope(scope) {
    // Story topics by default when there is a query of them (item 20f, 2026-12-18), else All <type> (27q3 review 7):
    // the current result often has no topic of the type
    const first = this._hasQuery() ? 'own' : 'any';
    if (scope === 'own') return first;
    return SHOW_FOR.includes(scope) ? scope : first;
  }

  /** @private Keep Show for and the topic of this story map in the session. */
  _keepScope() {
    if (this.preset?.id) writeSession(`${SCOPE_KEY}-${this.preset.id}`, { scope: this.scope, topic: this.topicId || 0 });
  }

  /**
   * @private The query of the range of Show for, of the topic type only: Current result or the Story topics query;
   * null for Any.
   */
  _rangeQuery() {
    const type = this._topicType();
    const query = this.scope === 'current'
      ? this._rangeSourceQuery()
      : (this.scope === 'own' && this._hasQuery() ? parseQuery(this.values.query.trim()) : null);
    if (this.scope === 'any' || query == null || query === '') return null;
    return withType(query, type);
  }

  /** @private The query of Explorer's current result (Show for = Current result; Publish keeps it for the page). */
  _rangeSourceQuery() {
    return this.source?.request?.q ?? this.tool.getDataSource?.()?.request?.q ?? null;
  }

  /**
   * @private The ids of the range (Current result, Story topics), at most RANGE_LIMIT; null for Any. Then the picker
   * is made again; a range of one record shows its story when no topic is chosen.
   * @returns {Promise<void>}
   */
  async _refreshRange() {
    if (this._single()) {
      this.rangeIds = null;
      return;
    }
    const serial = (this._rangeSerial = (this._rangeSerial || 0) + 1);
    let ids = null;
    if (this.scope !== 'any') {
      const query = this._rangeQuery();
      ids = query == null ? [] : await this.service.queryIds(query, RANGE_LIMIT).catch(() => []);
    }
    if (serial !== this._rangeSerial) return;
    this.rangeIds = ids;
    this._renderPicker();
    if (!this.topicId && ids?.length === 1) {
      await this._showTopic(ids[0]);
      return;
    }
    if (this.topicId && this.story?.story?.source?.id !== this.topicId) await this._showTopic(this.topicId);
  }

  /** @private Show for: the select of the range and the record picker beside it. */
  _scopeBox() {
    const type = this._topicType();
    const typeName = type ? (this.dbdefs?.rectypeName?.(type) || `#${type}`) : '';
    const choices = [
      ['current', 'Current result'],
      ...(this._hasQuery() ? [['own', 'Story topics']] : []),
      ['any', typeName ? `${$HR('Any')} ${typeName}` : 'Any record']
    ];
    this.scope = this._validScope(this.scope);
    const box = element('span', 'h-storymap-tool-scope');
    box.append(createScopeSelect({
      choices,
      value: this.scope,
      label: 'Show for',
      title: 'The records whose story can be chosen',
      onChange: (value) => {
        this.scope = this._validScope(value);
        this._keepScope();
        void this._refreshRange();
      }
    }));
    this.pickerHost = element('span', 'h-storymap-tool-picker');
    box.append(this.pickerHost);
    this.topicButton = null;
    if (this.mode === 'editor' && this.tool.editRecord) {
      // the record of the story topic (item 25, 2026-12-21)
      this.topicButton = presentationButton(box, {
        icon: 'fa-pen', label: 'Edit the story topic', caption: false, disabled: !this.topicId, run: () => void this._editTopic()
      });
    }
    return box;
  }

  /**
   * @private The record picker (HInputResource) of the topic type in the range of Show for; Browse is the record
   * manager of Explorer.
   */
  _renderPicker() {
    if (!this.pickerHost) return;
    this.picker?.destroy?.();
    this.picker = null;
    this.pickerHost.replaceChildren();
    if (this._single()) return;
    const type = this._topicType();
    if (!this.preset && !this.editing) return;
    if (!type) {
      const note = element('span', 'h-storymap-tool-picker-note');
      note.textContent = $HR('Choose the story topic record type in the configuration');
      this.pickerHost.append(note);
      return;
    }
    const ids = this.rangeIds;
    const services = this._services || { apiClient: this.tool.apiClient, dbdefs: this.dbdefs };
    const host = element('span', 'h-storymap-tool-picker-input');
    this.pickerHost.append(host);
    // the same picker as the CMS form and the website element (27q3 review 8)
    this.picker = createHInput('resource', host, storyTopicInputOptions({
      apiClient: this.tool.apiClient, dbdefs: this.dbdefs, type, ids, value: this.topicId || null,
      browseRecords: services.browseRecords, viewRecord: services.viewRecord
    }));
    host.addEventListener('h-input-change', () => {
      const id = Number([this.picker?.getValue()].flat()[0]) || 0;
      if (id && id !== this.topicId) void this._showTopic(id);
    });
    if (Array.isArray(ids) && !ids.length) host.title = $HR('No records of this type in the chosen range');
  }

  /**
   * @private Show the story of a topic (the picker shows it, Show for keeps it). It is the selection of HStoryMap, so a
   * change of the settings keeps it.
   */
  async _showTopic(id) {
    this.topicId = Number(id) || 0;
    if (this.topicButton) this.topicButton.disabled = !this.topicId;
    this._keepScope();
    if (this.picker && Number([this.picker.getValue()].flat()[0]) !== this.topicId) this.picker.setValue(this.topicId || null);
    await this.story?.setSelection(this.topicId ? [this.topicId] : []);
    this._syncTimeline(this.story?.items?.[this.story.current] || null);
  }

  /** @private Editor: the chosen story topic in the record editor; after a save its title and the story are read again. */
  async _editTopic() {
    const id = this.topicId;
    if (!id || !this.tool.editRecord) return;
    this.story?.stop();
    const result = await this.tool.editRecord(id);
    if (!result?.saved) return;
    await this._reloadStory();
    await this._refreshRange();
  }

  /** @private Refresh: the story again with fresh cards and places, and its map document read again (2026-12-24). */
  async _reloadStory() {
    if (this.mode === 'editor') this._readForm();
    if (this.topicId || this._single()) {
      await this.story?.refresh({ reloadBackground: true });
      return;
    }
    await this.story?.reloadBackground();
    await this._refreshRange();
  }

  // ------------------------------------------------------------------ own map and timeline

  /**
   * @private Editor: mount the own map and timeline, then the background and the story on them.
   * @returns {Promise<void>}
   */
  async _openOwnMap() {
    this._ownMapReady = this._mountOwn();
    await this._ownMapReady;
    // closed while the map was loading
    if (!this.story) return;
    await this.story.showBackground();
    if (this.story?.story) await this.story.refresh();
    this._timeline.reset();
    this._syncTimeline();
  }

  /** @private Mount the own map and timeline (Explorer gives the direct entries). */
  async _mountOwn() {
    try {
      this.ownMap = await this.tool.mountOwnMap(this.mapHost);
    } catch (error) {
      console.warn('Story map: own map', error);
      this.ownMap = null;
    }
    if (typeof this.tool.mountOwnTimeline === 'function') {
      try {
        this.ownTimeline = await this.tool.mountOwnTimeline(this.timelineHost);
      } catch (error) {
        console.warn('Story map: own timeline', error);
        this.ownTimeline = null;
      }
    }
    this.timelineHost.hidden = !this.ownTimeline;
    // the map draws the whole pane again when its size changes (Leaflet follows the window only)
    if (this.ownMap && typeof ResizeObserver === 'function') {
      this._mapResize = new ResizeObserver(() => {
        cancelAnimationFrame(this._mapFrame);
        this._mapFrame = requestAnimationFrame(() => {
          void Promise.resolve(this.ownMap?.invalidateSize?.()).catch(() => {});
        });
      });
      this._mapResize.observe(this.mapHost);
    }
  }

  /** @private Destroy the own map and timeline. */
  async _destroyOwnMap() {
    const map = this.ownMap;
    const timeline = this.ownTimeline;
    this._mapResize?.disconnect();
    this._mapResize = null;
    this.ownMap = null;
    this.ownTimeline = null;
    this._ownMapReady = null;
    await Promise.resolve(timeline?.destroy?.()).catch(() => {});
    await Promise.resolve(map?.destroy?.()).catch(() => {});
    this.mapHost?.replaceChildren();
    this.timelineHost?.replaceChildren();
  }

  /** @private The map of the story: the own one (the editor), else Explorer's Map module. */
  async _mapApi() {
    if (this.ownMapOn) {
      await this._ownMapReady;
      return this.ownMap;
    }
    return this.tool.getMap?.() ?? null;
  }

  /**
   * @private The own timeline: the elements of the shown story (a new story: its query), the current element selected.
   * @param {object} [item] The current item of the story (`{kind, element}`).
   */
  _syncTimeline(item = null) {
    this._timeline.sync(this.story?.story || null, item);
    void this._hostTimeline.sync(this.story?.story || null, item);
  }

  /** @private Why a story element can not be added to the topic now ('' = it can): the link of the rule (2026-12-10). */
  _addElementReason() {
    if (this._single()) {
      return this._elementType(this.applied, this.appliedQuery) ? '' : $HR(QUERY_TYPE_MESSAGE);
    }
    const link = storyElementLink(this.applied?.story?.rule);
    if (link.reason === 'none') return $HR('The story map has no rule of the story elements');
    if (link.reason === 'any-type') return $HR('The rule does not give the record type of the story elements');
    if (link.reason) return $HR('The story topic and its story elements are linked in a complex way (several levels or a relationship). Add the story element and its link in the record editor.');
    return '';
  }

  /**
   * @private Add story element (2026-12-10): a new record of the element type in the record editor, linked to the
   * topic by the rule — `lt:F` the element points to the topic (F filled in the editor); `lf:F` the topic points to
   * the element (the new id added to F of the topic after the save). A single story: no link, the query has to find it.
   *
   * @param {number} topicId
   * @param {HTMLElement} [anchor] The button: the menu of the types when the rule has several.
   * @returns {Promise<{saved: boolean, recordId?: number}>}
   */
  async _addElement(topicId, anchor = null) {
    if (this._single()) {
      const elementType = this._elementType(this.applied, this.appliedQuery);
      if (!elementType || !this.tool.addRecord) return { saved: false };
      const added = await this.tool.addRecord(elementType, {});
      const addedId = Number(added?.recordId) || 0;
      return added?.saved && addedId ? { saved: true, recordId: addedId } : { saved: false };
    }
    const link = storyElementLink(this.applied?.story?.rule);
    if (link.reason || !this.tool.addRecord) return { saved: false };
    const type = link.types.length > 1 ? await this._chooseElementType(link.types, anchor) : link.types[0];
    if (!type) return { saved: false };
    const values = link.side === 'element' ? { [link.field]: [String(topicId)] } : null;
    const result = await this.tool.addRecord(type, values ? { values } : {});
    const recordId = Number(result?.recordId) || 0;
    if (!result?.saved || !recordId) return { saved: false };
    if (link.side === 'topic') {
      try {
        await this._appendToTopic(topicId, link.field, recordId);
      } catch (error) {
        HMsg.showMsgErr?.(`${$HR('The new story element could not be added to the story topic')}: ${errorText(error)}`);
      }
    }
    return { saved: true, recordId };
  }

  /**
   * @private Edit places (plan 27q5): the story places editor over the story shown, with the settings applied now.
   * @param {number} elementId The element shown first.
   * @param {object} story The story of HStoryMap (`source`, `elements` with their places).
   * @returns {Promise<{saved: boolean, elementId: number}>} When it is closed.
   */
  async _editPlaces(elementId, story) {
    const editor = new StoryPlacesEditor({
      apiClient: this.tool.apiClient,
      dbdefs: this.dbdefs,
      service: this.service,
      settings: this.applied,
      story,
      mountMap: this.tool.mountPlacesMap,
      editRecord: this.tool.editRecord || null,
      editSymbology: this.tool.editSymbology || null
    });
    return editor.open(elementId);
  }

  /**
   * @private Remove a story element (item 25, 2026-12-21). Linked by one pointer field: *Yes* takes only the link away, *Yes
   * and delete record* deletes the record. A single story or a complex rule finds the element by a query: only the
   * record can be deleted.
   *
   * @param {number} elementId
   * @returns {Promise<{removed: boolean}>}
   */
  async _removeElement(elementId) {
    const id = Number(elementId) || 0;
    const topicId = Number(this.story?.story?.source?.id) || 0;
    const link = this._single() ? { reason: 'single' } : storyElementLink(this.applied?.story?.rule);
    const linked = !link.reason && topicId > 0;
    if (!(id > 0)) return { removed: false };
    const answer = await askChoice(
      linked ? 'Remove this element from story?' : 'This story element is found by a query. It can be removed only by deleting its record.',
      $HR('Remove story element'),
      linked ? [['remove', $HR('Yes')], ['delete', $HR('Yes and delete record')]] : [['delete', $HR('Delete record')]]
    );
    if (!answer) return { removed: false };
    const client = new RecordEditClient({ apiClient: this.tool.apiClient });
    try {
      if (answer === 'delete') return { removed: await this._deleteElement(client, id, linked && link.side === 'topic' ? { topicId, field: link.field } : null) };
      // the other values of the field stay
      const [recordId, value] = link.side === 'topic' ? [topicId, id] : [id, topicId];
      const result = await client.patch(recordId, { details: { [link.field]: [] }, detailsMatch: { [link.field]: `=${value}` } },
        { fields: 'rec_ID,rec_Modified' });
      if (Number(result.changed?.[link.field]) === 0) {
        HMsg.showMsgErr?.($HR('The link between the story topic and this element was not found'));
        return { removed: false };
      }
      return { removed: true };
    } catch (error) {
      HMsg.showMsgErr?.(`${$HR('The story element could not be removed')}: ${errorText(error)}`);
      return { removed: false };
    }
  }

  /**
   * @private Delete the record of a story element; other records that refer to it: a second question. The link of the
   * story topic itself is not one of them.
   *
   * @param {RecordEditClient} client
   * @param {number} id
   * @param {{topicId: number, field: number}|null} own The link of the topic.
   * @returns {Promise<boolean>} Deleted.
   */
  async _deleteElement(client, id, own) {
    try {
      await client.remove(id);
      return true;
    } catch (error) {
      if (!error?.hasReferences) throw error;
      const pointers = (error.references?.pointers || [])
        .filter((item) => !(own && Number(item.rec_ID) === own.topicId && Number(item.dty_ID) === own.field));
      const total = pointers.length + (error.references?.relationships || []).length;
      if (total > 0) {
        const again = await askChoice(`${$HR('Other records refer to this story element')} (${total}). ${$HR('Delete it and remove these references?')}`,
          $HR('Remove story element'), [['delete', $HR('Delete record')]]);
        if (again !== 'delete') return false;
      }
      await client.remove(id, { force: true });
      return true;
    }
  }

  /** @private The new element appended to the pointer field of the topic (PATCH `detailsAdd`, plan 32). */
  async _appendToTopic(topicId, fieldId, recordId) {
    const client = new RecordEditClient({ apiClient: this.tool.apiClient });
    await client.patch(topicId, { detailsAdd: { [fieldId]: [String(recordId)] } }, { fields: 'rec_ID,rec_Modified' });
  }

  /** @private The record type of a new element when the rule has several: a list under the button. */
  _chooseElementType(types, anchor) {
    if (!anchor) return Promise.resolve(types[0]);
    return new Promise((resolve) => {
      const items = types.map((id) => ({ id, title: this.dbdefs?.rectypeName?.(id) || `#${id}` }));
      togglePresentationList(anchor, items, { onSelect: (item) => resolve(Number(item.id)) });
      // closed without a choice: the promise stays open and is dropped
    });
  }

  /** @private The title of the layers of the story on a map and a timeline (27q3 review 6): the topic, else the story map. */
  _layerTitle() {
    const name = this.story?.story?.source?.title || this.preset?.title || '';
    return name ? `StoryMap: ${name}` : 'StoryMap';
  }

  // ------------------------------------------------------------------ story

  /**
   * @private The story widget over the applied settings, on the own map or Explorer's Map module. Explorer's selection
   * is not given to it: the story is chosen in Show for (Story map review, 2026-11-25).
   */
  _mountStory() {
    this.binding = new StoryMapBinding({ getMap: () => this._mapApi(), settings: this.applied, title: () => this._layerTitle() });
    this.story = new HStoryMap().attach(this.view, {
      service: this.service,
      binding: this.binding,
      settings: this.applied,
      language: this.language,
      onCurrent: (index, item) => this._syncTimeline(item),
      // the story elements can be edited (plan 27q4 §6), in the editor and in the View pane (§11)
      ...(this.tool.editRecord ? { editRecord: (id, options) => this.tool.editRecord(id, options) } : {}),
      // the trash beside the pen: only in the editor (item 25, 2026-12-21)
      ...(this.tool.editRecord && this.mode === 'editor' ? { removeElement: (id) => this._removeElement(id) } : {}),
      // Play, Go to and Add story element above the list (2026-12-10); Add only in the editor (review 9, 2026-12-12)
      toolbar: true,
      ...(this.tool.addRecord && this.mode === 'editor' ? { addElement: { check: () => this._addElementReason(), run: (topic, anchor) => this._addElement(topic, anchor),
        notFound: () => HMsg.showMsgFlash?.($HR('The record is added, but the query of the story elements does not find it'), { showDelay: 3500 }) } } : {}),
      // Edit places (plan 27q5): in the editor, as Add story element
      ...(this.tool.mountPlacesMap && this.mode === 'editor' ? { editPlaces: { run: (id, story) => this._editPlaces(id, story) } } : {})
    }).render();
    this.source = this.tool.getDataSource?.() || null;
  }

  /**
   * @private The settings of the form on the story at once; the query, the rule and the background map as applied
   * before (they wait for Apply).
   */
  _applyInstant() {
    clearTimeout(this._applyTimer);
    // Single story switched: everything waits for Apply (other fields, another query)
    if (this.pending.has(MANUAL_APPLY.single)) return;
    this._applyTimer = setTimeout(() => {
      this._readForm();
      const settings = structuredClone(this.values.settings);
      if (this.pending.has(MANUAL_APPLY.rules)) settings.story.rule = this.applied.story.rule;
      if (this.pending.has(MANUAL_APPLY.background)) settings.map.background = this.applied.map.background;
      this.applied = settings;
      this._layout();
      void this._updateStory();
    }, APPLY_DELAY);
  }

  // ------------------------------------------------------------------ toolbar and layout

  /**
   * @private The toolbar: the viewer's New | selector | Edit ‖ Show for | Refresh (the slots of the editor, as the
   * Crosstabs pane, 27q3 review 3; Show for: Story map review 2026-11-25), or the editor's.
   */
  _renderToolbar() {
    if (this.mode === 'editor') {
      this._renderEditorToolbar();
      return;
    }
    // New and Edit: the editor over the whole screen (not on a website page)
    const design = Boolean(this.tool.openDesigner);
    renderPresentationToolbar(this.toolbar, {
      new: design ? { label: 'New story map', title: 'A new story map in the editor (full screen)', run: () => void this._design(0) } : null,
      selector: {
        icon: 'fa-book-open', label: this.preset?.title || $HR('Select story map'), title: 'Story map', disabled: !this.presets.length,
        run: (anchor) => togglePresentationList(anchor, this.presets, {
          current: this.preset?.id,
          onSelect: (item) => { if (item.id !== this.preset?.id) void this.openPreset(item.id); }
        })
      },
      edit: design ? {
        title: 'Open the story map in the editor (full screen)', disabled: !this.preset, run: () => void this._design(this.preset?.id || 0)
      } : null,
      scope: this.preset && !this._single() ? this._scopeBox() : null,
      refresh: { title: 'Reload the story', disabled: !this.preset, run: () => void this._reloadStory() },
      publish: this.tool.publish ? {
        title: 'Publish the story map as a web page, with the story topic chosen in Show for', disabled: !this.preset,
        run: () => void this._publish()
      } : null
    });
    this._renderHeaderActions();
    if (this.preset) this._renderPicker();
  }

  /** @private Editor: New | selector | Properties | Save | Save as ‖ Show for | Refresh (Help | Close on the header). */
  _renderEditorToolbar() {
    this.header?.setTitle(`${$HR('Story map editor')}: ${this.preset?.title || $HR('New story map')}`);
    const active = Boolean(this.preset) || this.editing === true;
    renderPresentationToolbar(this.toolbar, {
      new: { label: 'New story', title: 'New story map', run: () => void this._new() },
      selector: {
        icon: 'fa-book-open', label: this.preset?.title || $HR('New story map'), title: 'Story map', disabled: !this.presets.length,
        run: (anchor) => togglePresentationList(anchor, this.presets, {
          current: this.preset?.id,
          onSelect: async (item) => {
            if (item.id !== this.preset?.id && (await this._confirmLeave())) await this.openPreset(item.id);
          }
        })
      },
      properties: { title: 'Name, owner and visibility of the story map', disabled: !this.preset?.id || !this.tool.editRecord, run: () => void this._editRecord() },
      save: { title: 'Save the story map', disabled: !active, run: () => void this._saveForm() },
      saveAs: { title: 'Save the changes as a new story map', disabled: !this.preset?.id, run: () => void this._save({ asNew: true }) },
      // Show for and Refresh as in the View (Run is gone, Story map review 2026-11-25)
      scope: active && !this._single() ? this._scopeBox() : null,
      refresh: { title: 'Reload the story', disabled: !active, run: () => void this._reloadStory() },
      // Publish (review 2026-11-25): saved first, the chosen story topic
      publish: this.tool.publish ? {
        title: 'Publish the story map as a web page, with the story topic chosen in Show for', disabled: !active,
        run: () => void this._publish()
      } : null
    });
    if (active) this._renderPicker();
  }

  /**
   * @private Viewer: the buttons on the header of the pane, the mode switch last (as the Crosstabs pane, 27q3 review 3):
   * viewer Help | List, List New | Help | View.
   */
  _renderHeaderActions() {
    if (this.mode !== 'viewer') return;
    const design = Boolean(this.tool.openDesigner);
    renderHeaderActions(this.tool.headerActions, [
      this.list && design ? { icon: 'fa-circle-plus', label: 'New story map', run: () => void this._design(0) } : null,
      this.tool.openManual ? { icon: 'fa-circle-question', label: 'Help of the story map', run: () => this.tool.openManual('storymap') } : null,
      design ? {
        icon: this.list ? 'fa-book-open' : 'fa-list-ul',
        label: this.list ? 'Back to the story map' : 'List of the story maps and their published pages',
        run: () => void this.toggleList()
      } : null,
      { icon: 'fa-xmark', label: 'Close and clear the story map', run: () => void this.closeAndClear() }
    ]);
  }

  /**
   * Viewer: Close and clear (27q3 §13, 2026-11-27): no story map chosen, no story, its layers off the map;
   * the pane is minimised when the story map is alone in it.
   *
   * @returns {Promise<void>}
   */
  async closeAndClear() {
    // the pane first: it is minimised whatever happens while clearing (review 6: it stayed open)
    try {
      this.tool.minimizePane?.();
    } catch (error) {
      console.warn('Story map: minimise the pane', error);
    }
    try {
      await this._clearAll();
    } catch (error) {
      console.warn('Story map: Close and clear', error);
    }
  }

  /** @private Close and clear: no story map, no story. */
  async _clearAll() {
    // the layers of the map and the band of the timeline first: an error below must not leave them (8a, 2026-12-03)
    await Promise.all([
      this.binding?.clear?.().catch((error) => console.warn('Story map: clear the map', error)),
      this._hostTimeline.reset(),
      Promise.resolve(this._timeline.reset())
    ]);
    if (this.list) await this.toggleList(false);
    if (this.preset?.id) globalThis.sessionStorage?.removeItem(`${SCOPE_KEY}-${this.preset.id}`);
    this.preset = null;
    this.editing = false;
    this.values = this._valuesOf(null);
    this._takeApplied();
    this.pending.clear();
    this._dirty = false;
    this.scope = 'any';
    this.topicId = 0;
    this.rangeIds = null;
    clearTimeout(this._applyTimer);
    this.picker?.destroy?.();
    this.picker = null;
    await this.form?.destroy();
    this.form = null;
    this.formHost.replaceChildren();
    this.formFooter.replaceChildren();
    this.formPane.hidden = true;
    await this.story?.clear();
    await this.binding?.clear?.().catch(() => {});
    this._timeline.reset();
    void this._hostTimeline.reset();
    this._renderToolbar();
    this._layout();
    await this._updateStory({ reload: true });
  }

  /**
   * @private Publish (review 2026-11-25): the story map as a web page with the story topic chosen in Show for; the
   * editor saves it first. Without a chosen topic: a message only.
   */
  async _publish() {
    if (!this.tool.publish) return;
    if (this.mode === 'editor' && (this._dirty || !this.preset?.id) && !(await this._save())) return;
    if (!this.preset?.id) return;
    if (this._single()) {
      // a single story: no topic and nothing to choose (item 20, 2026-12-18)
      await this.tool.publish({ presetId: this.preset.id, title: this.preset.title, single: true, presets: this.presets });
      if (this._hiddenList) this._listChanges ||= 'pages';
      return;
    }
    if (!this.topicId) {
      HMsg.showMsgDlg?.($HR('Choose a story topic in Show for first: the published page shows its story'),
        { title: $HR('Publish story map') });
      return;
    }
    // the form of the publication (27q3 §13): the topic by its title, the ranges a visitor may choose from (Show for first)
    const type = this._topicType();
    const story = this.story?.story;
    await this.tool.publish({
      presetId: this.preset.id, title: this.preset.title, topic: this.topicId, presets: this.presets,
      topicTitle: Number(story?.source?.id) === this.topicId ? story.source.title : '',
      typeName: type ? (this.dbdefs?.rectypeName?.(type) || `#${type}`) : '',
      hasQuery: this._hasQuery(),
      range: { current: 'current', own: 'story', any: 'any' }[this.scope] || 'story',
      query: this._rangeSourceQuery()
    });
    // the pages of the kept List are read again when it is shown
    if (this._hiddenList) this._listChanges ||= 'pages';
  }

  /** @private A new story map: the form opens. */
  async _new({ ask = true, open = true } = {}) {
    if (ask && !(await this._confirmLeave())) return;
    this.preset = null;
    this.editing = open;
    this.values = this._valuesOf(null);
    // a new story map is a single story (Artem, 2026-12-18)
    this.values.settings = normalizeStoryMapSettings({ story: { single: true } });
    this._takeApplied();
    this.pending.clear();
    this._dirty = false;
    this.scope = 'any';
    this.topicId = 0;
    this.rangeIds = null;
    clearTimeout(this._applyTimer);
    await this.story?.clear();
    await this.form?.destroy();
    this.form = null;
    this.formHost.replaceChildren();
    this.formFooter.replaceChildren();
    this.formPane.hidden = true;
    this._syncWest();
    this._renderToolbar();
    if (open) await this._toggleForm();
    else this._layout();
    await this._updateStory({ reload: true });
  }

  /** @private Show / hide the form (only for a story map that is open or new). */
  async _toggleForm() {
    if (this.formPane.hidden && !this.preset && !this.editing) return;
    if (this.formPane.hidden) {
      this.formPane.hidden = false;
      await this._renderForm();
    } else {
      this._readForm();
      this.formPane.hidden = true;
    }
    this.editorButton?.classList.toggle('is-active', !this.formPane.hidden);
    this._syncWest();
    this._layout();
  }

  /** @private Editor: the west region of the layout is there while the form is open. */
  _syncWest() {
    if (!this.layout) return;
    if (this.formPane.hidden) this.layout.hide('west');
    else this.layout.show('west');
  }

  /** @private Editor: « / » at the end of the switches collapses the form to a strip and opens it (item 25, 2026-12-21). */
  _renderFormToggle() {
    const toggle = element('button', 'heurist-icon-button h-storymap-tool-form-toggle');
    toggle.type = 'button';
    const icon = element('span');
    icon.setAttribute('aria-hidden', 'true');
    toggle.append(icon);
    toggle.addEventListener('click', () => this.layout?.toggle('west'));
    this.formSwitches.append(toggle);
    const sync = () => {
      const collapsed = this.layout.state.west.collapsed === true;
      icon.className = `fa-solid ${collapsed ? 'fa-angles-right' : 'fa-angles-left'}`;
      toggle.title = $HR(collapsed ? 'Show the configuration' : 'Hide the configuration');
      toggle.setAttribute('aria-label', toggle.title);
      toggle.setAttribute('aria-expanded', String(!collapsed));
    };
    this.layout.addEventListener('regioncollapsechange', (event) => {
      sync();
      // the form takes its place again: the map gives it, not the story
      if (event.detail?.region === 'west' && !event.detail.collapsed && this.layout.state.east.visible) {
        this.layout.setSize('east', this.layout.getSize('east'));
      }
    });
    sync();
  }

  /** @private Editor: the hosts of the own map and, under it, the own timeline, on the east of the layout. */
  _renderGeo() {
    this.geo = element('div', 'h-storymap-tool-geo');
    this.mapHost = element('div', 'h-storymap-tool-map');
    this.timelineHost = element('div', 'h-storymap-tool-timeline');
    this.geo.append(this.mapHost, this.timelineHost);
    this.layout.setContent('east', this.geo);
    this.layout.show('east');
  }

  /**
   * @private The viewer: form and story side by side for vertical stories, one above the other for horizontal ones; the
   * story is hidden while the form is open in a narrow pane. The editor: the form is on the west of its layout.
   */
  _layout() {
    if (!this.main) return;
    const above = this.applied.presentation.layout === 'horizontal';
    const width = this.container.clientWidth || this.container.getBoundingClientRect?.().width || 0;
    const narrow = width > 0 && width < (above ? NARROW.above : NARROW.side);
    this.main.classList.toggle('is-above', above);
    this.main.classList.toggle('is-side', !above);
    this.view.hidden = !this.layout && !this.formPane.hidden && narrow;
  }

  // ------------------------------------------------------------------ form

  /** @private The form (HEditForm) with the values of the story map. */
  async _renderForm({ read = true } = {}) {
    const ids = this._ids();
    // another story map was opened: its values, not the ones of the form before (review 4, 2026-11-20)
    if (read) this._readForm();
    await this.form?.destroy();
    this.form = null;
    const services = (await this.tool.formServices?.().catch(() => null)) || { apiClient: this.tool.apiClient, dbdefs: this.dbdefs };
    this._formType = this._elementType();
    this.form = new HEditForm().attach(this.formHost, {
      ...services,
      form: storyMapForm({ ids, templates: this.templates, dateFields: this._dateFields(this._formType) }),
      values: formValues(this.values, ids),
      // the record type pickers read the definitions of the form
      dbdefs: services.dbdefs || this.dbdefs,
      keepHidden: true,
      labelPos: 'above',
      showOptional: formSwitchState().optional,
      specialEditors: this._specialEditors(ids),
      onChange: (form, change) => this._changed(change.name)
    });
    this.form.render();
    this.form.setFieldHelpVisible(formSwitchState().help);
    // Save (was Apply, 2026-12-24): the changes are applied to the story at once, the query, rule and map when saved
    const apply = element('button', 'h-btn h-storymap-tool-apply');
    apply.type = 'button';
    apply.textContent = $HR('Save');
    apply.title = $HR('Save the story map');
    apply.addEventListener('click', () => void this._saveForm());
    this.applyButton = apply;
    this.formFooter.replaceChildren(apply);
    this._syncApply();
  }

  /** @private The values of the form into `this.values` (the form open). */
  _readForm() {
    if (!this.form || this.formPane?.hidden) return;
    this.values = valuesSettings(this.form.getValues(), this._ids(), this.values.settings);
  }

  /** @private A value of the form changed: instant apply, or Apply for the query, the rule and the background map. */
  _changed(name) {
    if (name == null) return;
    this._dirty = true;
    this._syncApply();
    // another topic type: Show for offers its records, the topic chosen before goes
    if (name === 'topicType') {
      this._readForm();
      this.topicId = 0;
      void this.story?.clear();
      this._renderToolbar();
      void this._refreshRange();
    }
    if (name === MANUAL_APPLY.single) {
      // the order fields and the places of the element type of the other mode, when it has one
      this._readForm();
      const type = this._elementType();
      if (type && type !== this._formType) void this._typeChanged(type);
    }
    const ids = this._ids();
    const manual = {
      [MANUAL_APPLY.single]: MANUAL_APPLY.single,
      [MANUAL_APPLY.elements]: MANUAL_APPLY.elements,
      [String(ids.query || MANUAL_APPLY.query)]: MANUAL_APPLY.query,
      [String(ids.rules || MANUAL_APPLY.rules)]: MANUAL_APPLY.rules,
      [MANUAL_APPLY.background]: MANUAL_APPLY.background,
      [MANUAL_APPLY.topicBackground]: MANUAL_APPLY.background
    }[String(name)];
    if (manual) {
      this.pending.add(manual);
      this._readForm();
      this._syncApply();
      return;
    }
    this._applyInstant();
  }

  /** @private Save of the form is primary while there are unsaved changes (or a query, the rule or the map waits). */
  _syncApply() {
    this.applyButton?.classList.toggle('h-btn-primary', this._dirty === true || this.pending.size > 0);
  }

  /**
   * @private Save of the form: saved and opened again, so the waiting query, rule and map are applied too; a new query
   * of the topics is offered in Show for (as Apply did).
   * @returns {Promise<void>}
   */
  async _saveForm() {
    clearTimeout(this._applyTimer);
    const newQuery = this.pending.has(MANUAL_APPLY.query) || this.pending.has(MANUAL_APPLY.single);
    if (!(await this._save())) return;
    if (newQuery && !this._single() && this._hasQuery()) {
      this.scope = 'own';
      this._keepScope();
      this._renderToolbar();
      await this._refreshRange();
    }
  }

  /** @private Date fields of the element type (the Order choices). */
  _dateFields(rectypeId) {
    if (!rectypeId) return [];
    return (this.dbdefs?.fields?.(rectypeId) || []).filter((field) => ['date', 'year'].includes(field.type))
      .map((field) => ({ id: Number(field.id), label: field.name }));
  }

  /** @private Special editors of the form: query and rule of the record editor, manual order, geo fields and symbology. */
  _specialEditors(ids) {
    const record = this.tool.specialEditors?.(this.dbdefs) || {};
    const parse = (value) => {
      try {
        return value ? JSON.parse(value) : null;
      } catch {
        return null;
      }
    };
    const rules = record[ids.rules];
    // geographic fields and symbology: the same editors as the popup of a story element (plan 27q4 §11)
    const styles = storyStylesSpecials({
      dbdefs: this.dbdefs, rectypeId: () => this._formType || this._elementType(), editSymbology: this.tool.editSymbology || null
    });
    return {
      query: record[ids.query] || null,
      elementsQuery: this._elementsEditor(record[ids.query], ids),
      rules: rules ? { ...rules, edit: (value, context) => this._editRule(rules, value, context) } : null,
      geoFields: styles.geoFields,
      manualOrder: {
        json: true,
        icon: 'fa-arrow-down-short-wide',
        title: 'Order the elements of the shown story',
        describe: (value) => {
          const count = Object.keys(parse(value) || {}).length;
          return count ? `${count} ${$HR('stories ordered')}` : '';
        },
        edit: (value) => this._editManualOrder(parse(value) || {})
      },
      symbol: styles.symbol,
      symbology: styles.symbology
    };
  }

  /**
   * @private The rule editor of the record editor; the elements must be of one record type. A new type asks first
   * and gives the order and the places of the new type. The rule starts from the story topic record type: without a
   * rule the dialog opens with one rule from that type (27q3 §17.5).
   */
  async _editRule(base, value, context) {
    const topicType = Number([this.form?.getValue('topicType')].flat()[0]) || 0;
    const result = await base.edit(value, context, topicType ? { recordTypes: [topicType] } : {});
    if (result === undefined) return undefined;
    const rules = (() => {
      try {
        return result ? JSON.parse(result) : [];
      } catch {
        return [];
      }
    })();
    const rule = rules[0] || null;
    if (rules.length > 1) {
      HMsg.showMsgErr?.($HR('A story map has one rule: the first one is used'));
    }
    const types = storyElementTypes(rule);
    if (rule && types.length !== 1) {
      HMsg.showMsgErr?.($HR('All story elements must be of one record type: choose one type in the last step of the rule'));
      return undefined;
    }
    if (!(await this._acceptType(types[0] || 0))) return undefined;
    return rule ? JSON.stringify([rule]) : '';
  }

  /**
   * @private The editor of the elements query of a single story (item 20, 2026-12-18): the one of the record editor
   * (Filter Builder and the list of query sources, both without parameters) on this field; the query must ask for one
   * record type.
   *
   * @param {object|undefined} base The special editor of the query field (RecordEditorHost.specialEditors).
   * @param {{query: number}} ids
   * @returns {object|null}
   */
  _elementsEditor(base, ids) {
    if (!base) return null;
    const { edit, actionsFor, ...rest } = base;
    // the editor reads and writes the query field: here it is this field
    const own = (context, value) => ({
      ...context,
      getValue: (name) => (Number(name) === ids.query ? value : context.getValue?.(name)),
      setValue: (name, next) => { if (Number(name) !== ids.query) context.setValue?.(name, next); }
    });
    const accept = async (result) => {
      if (result === undefined) return undefined;
      const text = String(result ?? '').trim();
      if (!text || text === '[]') return '';
      const types = queryRecordTypes(text);
      if (types.length !== 1) {
        HMsg.showMsgErr?.($HR(QUERY_TYPE_MESSAGE));
        return undefined;
      }
      return (await this._acceptType(types[0])) ? text : undefined;
    };
    return {
      ...rest,
      ...(edit ? { edit: async (value, context) => accept(await edit(value, own(context, value))) } : {}),
      ...(actionsFor ? {
        actionsFor: (context) => actionsFor(context).map((action) => ({
          ...action, run: async (value, current, anchor) => accept(await action.run(value, own(current || context, value), anchor))
        }))
      } : {})
    };
  }

  /**
   * @private The record type of the elements of a new rule or query: another type asks first, then the order and the
   * places of that type are set.
   *
   * @param {number} after Record type, 0: none.
   * @returns {Promise<boolean>} False when the user does not continue.
   */
  async _acceptType(after) {
    const before = this._formType;
    if (before && after && before !== after) {
      const ok = await askChoice('Changing the record type of the story elements will distort the presentation configuration. Continue?',
        $HR('Story elements'), [['yes', $HR('Continue')]]);
      if (ok !== 'yes') return false;
    }
    if (after && after !== before) void this._typeChanged(after);
    return true;
  }

  /**
   * @private A new element type (after the rule field has its new value): the order choices and the places of that
   * type in the form; they wait for Apply with the rule.
   */
  async _typeChanged(rectypeId) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!this.form) return;
    this._formType = rectypeId;
    const order = this.form.getValue('order');
    await this.form.updateField('order', { terms: orderTerms(this._dateFields(rectypeId)) });
    await this.form.setValue('order', ['date', 'rule', 'manual'].includes(order) ? order : 'date');
    await this.form.setValue('manual', '');
    const places = this._defaultPlaces(rectypeId);
    for (const role of ['begin', 'transition', 'end']) await this.form.setValue(role, places[role]);
    await this.form.setValue('connect', places.begin.length > 0 && (places.transition.length + places.end.length) > 0 ? 'path' : 'none');
    this._readForm();
  }

  /** @private The default places of a story element type (2-28, 2-134, 1414-1092 / 1414-1090 / 2-864). */
  _defaultPlaces(rectypeId) {
    const dbdefs = this.dbdefs;
    const fields = new Map((dbdefs?.fields?.(rectypeId) || []).map((field) => [Number(field.id), field]));
    return defaultPlaces(rectypeId, {
      fieldOf: (code) => {
        const id = Number(dbdefs?.localId?.('dty', code)) || 0;
        const field = fields.get(id);
        return field ? { id, type: field.type, targets: dbdefs.fieldGlobal?.(id)?.targetTypes || [] } : null;
      },
      placeType: Number(dbdefs?.localId?.('rty', '3-1009')) || 0,
      geoField: Number(dbdefs?.localId?.('dty', '2-28')) || 0
    });
  }

  /** @private The manual order of the shown story: its elements in a tree that is ordered by drag and drop. */
  async _editManualOrder(manual) {
    const story = this.story?.story;
    if (!story?.elements?.length) {
      HMsg.showMsgFlash?.($HR('Select a story topic with story elements first'), { showDelay: 2000 });
      return undefined;
    }
    const topic = story.source.id === SINGLE_STORY_ID ? SINGLE_ORDER_KEY : story.source.id;
    let items = story.elements.map((item) => ({ id: item.id, label: item.title || `#${item.id}`, icon: 'fa-solid fa-grip-vertical', draggable: true }));
    const stored = manual[topic] || [];
    items.sort((a, b) => {
      const at = (id) => (stored.includes(id) ? stored.indexOf(id) : Infinity);
      return at(a.id) - at(b.id);
    });
    const host = element('div', 'h-storymap-tool-order');
    const tree = new HTree().attach(host, {
      items,
      canDrop: (dragId, targetId, position) => position !== 'inside',
      onDrop: (dragId, targetId, position) => {
        const moved = items.find((item) => item.id === Number(dragId));
        items = items.filter((item) => item.id !== Number(dragId));
        const index = items.findIndex((item) => item.id === Number(targetId));
        items.splice(position === 'after' ? index + 1 : index, 0, moved);
        tree.setItems(items);
      }
    }).render();
    const done = await new Promise((resolve) => {
      const dialogId = 'h-storymap-order-dialog';
      HMsg.showMsgDlg(host, {
        dialogId,
        title: `${$HR('Order of the story')}: ${story.source.title}`,
        buttons: [
          { label: $HR('Apply'), class: 'h-btn h-btn-primary', onClick: () => { HMsg.closeMsgDlg(dialogId); resolve(true); } },
          { label: $HR('Cancel'), class: 'h-btn', onClick: () => { HMsg.closeMsgDlg(dialogId); resolve(false); } }
        ],
        onClose: () => resolve(false)
      });
    });
    await tree.destroy?.();
    if (!done) return undefined;
    return JSON.stringify({ ...manual, [topic]: items.map((item) => item.id) });
  }
}

/** A value kept in the session storage (null when there is none or it can not be read). */
function readSession(key) {
  try {
    const text = globalThis.sessionStorage?.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Keep a value in the session storage. */
function writeSession(key, value) {
  try {
    globalThis.sessionStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // no session storage (a private window)
  }
}

/** A query of the form: JSON, else the text (Heurist query language). */
function parseQuery(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function element(tag, className = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

/** Text of an error of the API. */
function errorText(error) {
  return error?.payload?.message || error?.message || String(error);
}
