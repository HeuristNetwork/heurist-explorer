/**
 * @file PageSync.js
 * @brief The modules of one website page work together (plan 27l §2.2, §12): records and selection.
 *
 * Records: every search of the page has an origin — `links` (a Saved filter of the URL or of a link to this page),
 * `filter:<id>` (a Filter widget), `module:<id>` (what another module shows). Each module takes the searches of the
 * origins in its `from` list (cmsRecords.js); a module shows the latest one. What a module shows is sent on as
 * `module:<id>` to the modules that take their records from it (its own query at start, later searches it took); the
 * path of a search stops loops. The latest search of each origin is kept, so a module mounted later (a tab, a section
 * loaded by the navigator) starts with the newest one it takes.
 *
 * Selection: one shared SyncEngine for the modules that share the selection (`selection` true): selection and map
 * document. A story map (plan 27q1 §8) takes the selection only and sends its source records on as `module:<id>`. Explorer on a page is one member: it takes `links` through `applyPageRequest`, its own modules stay in its
 * own SyncEngine (no page selection yet, phase D).
 *
 * Links between modules (plan 27l1): *Show data* of a module (a Map layer, a Timeline band, the Data list, the Graph
 * levels) goes as `module:<id>` to the modules that take from it (only those modules get the bridge method). *On
 * selection*: a target with `select:<id>` runs its query (`$SELECTED$`) or expansion rules on the selection of that
 * module and shows the result; an empty selection changes nothing. A selection made in another module of the group
 * counts only with the records the source itself has (plan 44 review 5): none of them = nothing changes.
 *
 * The page RequestMonitor collects the requests of all modules (their monitors register through the small host bridge
 * given to direct mounts), so the page can stop them (Stop of the Filter widget).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { RequestMonitor } from '#shared/api';
import { $HR } from '#shared/ui';
import { normalizeDataSource } from '#shared/data/DataSource.js';
import { SyncEngine } from '#shared/sync/SyncEngine.js';
import { ModuleHandle, SYNC_MODULE_TYPES } from '#shared/sync/ModuleHandle.js';
import { cmsInstanceRecords, cmsSelectQuery, cmsTakesRecords } from '#shared/site/cmsRecords.js';

/** Milliseconds a selection waits before the targets run their query (plan 27l1 §3.7). */
export const SELECT_DELAY = 300;

/**
 * Records and selection of an instance (cmsInstanceRecords with the instances of its page).
 *
 * @param {object|null} instance Instance configuration.
 * @param {object} [instances] The instances of the page.
 * @returns {{from: string[], selection: boolean, own: object|null, select: object, topicFrom?: string,
 *          syncDocument?: boolean, resultOverlay?: boolean, keepDocument?: boolean}} A story map: `topicFrom` — its topic follows the selection
 *          of that module, or of any (`any`), 27l1 §11. `syncDocument` false: a timeline with its own map document;
 *          `resultOverlay`: a search does not replace the map document (plan 44); `keepDocument`: nor does it here, and it is
 *          not shown (keepsMapDocument).
 */
export function instanceLinks(instance, instances = {}) {
  const links = cmsInstanceRecords(instance || {}, instances);
  if (['map', 'timeline'].includes(instance?.type)) {
    // plan 44: only what differs from the default
    const documents = instance.settings?.options?.mapDocuments || {};
    return {
      ...links,
      ...(instance.type === 'timeline' && documents.syncWithMap === false ? { syncDocument: false } : {}),
      ...(documents.resultOverlay === true ? { resultOverlay: true } : {}),
      ...(keepsMapDocument(instance) ? { keepDocument: true } : {})
    };
  }
  if (instance?.type !== 'storymap') return links;
  return { ...links, topicFrom: String(instance.settings?.topicFrom ?? '').trim() };
}

/**
 * Whether a Map or Timeline stays on its map document when the page is searched (2027-01-01): it has a *Default document*
 * and *Workspace/Filtered Result* is off. A timeline that follows the map takes the document of the map.
 *
 * @param {object|null} instance Instance configuration.
 * @returns {boolean}
 */
export function keepsMapDocument(instance) {
  const options = instance?.settings?.options || {};
  const initial = options.mapDocuments?.initiallyActive;
  return ['map', 'timeline'].includes(instance?.type) && options.ui?.showCurrentDocument === false
    && initial != null && initial !== '' && initial !== 'dynamic'
    && !(instance.type === 'timeline' && options.mapDocuments.syncWithMap !== false);
}

/**
 * The instances of the page that take their records from a module (`module:<id>` in their sources): the targets of
 * its *Show data* (plan 27l1 §3.4).
 *
 * @param {string} instanceId
 * @param {object} [instances] The instances of the page.
 * @returns {string[]} Their ids.
 */
export function pageDatasetTakers(instanceId, instances = {}) {
  const origin = `module:${instanceId}`;
  return Object.entries(instances || {})
    .filter(([id, instance]) => id !== instanceId && instance && cmsTakesRecords(cmsInstanceRecords(instance, instances).from, origin))
    .map(([id]) => id);
}

/**
 * One PageSync per page, members by instance id. Event `requestchange` ({request, origin}): a new search of the page
 * (the Filter widget marks its item for `links`).
 */
export class PageSync extends EventTarget {
  /**
   * @param {object} [options]
   * @param {number} [options.selectDelay=300] Milliseconds a selection waits before the targets run their query
   *        (plan 27l1 §3.7: only the last one of fast clicks runs).
   * @param {Function} [options.matching] `(request, ids) => Promise<number[]|null>`: which records are in the result of a
   *        query (matchingRecords), for a Data list, which knows only its page.
   */
  constructor({ selectDelay = SELECT_DELAY, matching = null } = {}) {
    super();
    this._matching = matching;
    this.engine = new SyncEngine();
    this.monitor = new RequestMonitor({ source: 'page' });
    // the latest search of the page: {dataSource, raw?, values?, missing?} (the Filter widget: run its active item?)
    this.request = null;
    // origin => {request, seq}
    this._requests = new Map();
    this._seq = 0;
    this._members = new Map();
    this.selectDelay = selectDelay;
    // source module id => {ids, origin}: its last selection that was not empty and the module where it was made (a target
    // mounted later runs it)
    this._selections = new Map();
    // module id => the last selection made in that module itself (a story map with `topicFrom`, 27l1 §11)
    this._ownSelections = new Map();
    // target id => timer of its waiting selection query
    this._selectTimers = new Map();
    // target id => its newest selection query (an older one that is still checked does not run)
    this._selectRuns = new Map();
    // visible range of the page timeline {start, end} (ISO): every map of the page filters by it (plan 41 §4.1)
    this._timeRange = null;
    // the map document shown by the map of the page, for its timelines (plan 44); null: no map yet
    this._mapDocument = null;
  }

  /**
   * The host bridge of a module mounted directly: its request monitor reports to the page (the modules guard every
   * other bridge method, so they behave as without a host). A module that another module of the page takes its records
   * from (`module:<id>`) also gets *Show data* (plan 27l1 §3.4): `showDatasource` and the flag `pageDataset` (Data and
   * Graph show their button only with it; Explorer's bridge never has it).
   *
   * @param {string|null} [instanceId] The module.
   * @param {object} [instances] The instances of the page.
   * @returns {{registerRequestMonitor: Function, showDatasource?: Function, pageDataset?: boolean}}
   */
  bridge(instanceId = null, instances = {}) {
    const bridge = {
      registerRequestMonitor: (monitor) => this.monitor.attachChild(monitor)
    };
    if (instanceId && pageDatasetTakers(instanceId, instances).length) {
      bridge.pageDataset = true;
      bridge.showDatasource = (source) => this.showData(instanceId, source);
    }
    return bridge;
  }

  /**
   * Show data of a module (plan 27l1 §3.4): a layer, band, the result list or the graph levels go to the modules that
   * take their records from it (origin `module:<id>`, as a clicked count of Crosstabs). The module itself is not given
   * it back (path).
   *
   * @param {string} instanceId The module that sends.
   * @param {object} source A DataSource.
   * @returns {Promise<boolean>} False without a DataSource.
   */
  async showData(instanceId, source) {
    let dataSource = null;
    try {
      dataSource = source?.request ? normalizeDataSource(source) : null;
    } catch (error) {
      console.warn(`Show data: ${instanceId} sent no records`, error);
    }
    if (!dataSource) return false;
    await this._send({ dataSource, values: {}, missing: [] }, `module:${instanceId}`, [instanceId]);
    return true;
  }

  /**
   * The records of a clicked count of Crosstabs (*Cell click* Selection, 2026-12-18): the modules that share the
   * selection get them, and the modules with an action on the selection of the crosstab (or of one of those modules) run
   * their query. The crosstab is not given back what they show.
   *
   * @param {string} instanceId The crosstab.
   * @param {number[]} ids
   * @returns {Promise<void>}
   */
  async selectRecords(instanceId, ids) {
    const selection = Array.isArray(ids) ? ids : [];
    if (!selection.length) return;
    this._selectionChanged(instanceId, selection, { shared: true });
    await this.engine.setSelection(selection, { origin: instanceId });
  }

  /**
   * Register a mounted module (again: the old registration is replaced).
   *
   * @param {string} instanceId
   * @param {string} type Module type.
   * @param {object} api Its public API.
   * @param {{from?: string[], selection?: boolean}} [links] Its sources and whether it shares the selection
   *        (instanceLinks).
   * @param {object|null} [start] The search it started with (sent on to the modules that take from it).
   * @returns {object|null} The member, null for a module that does not take part.
   */
  register(instanceId, type, api, { from = [], selection = true, select = {}, topicFrom = '', syncDocument = true, resultOverlay = false,
    keepDocument = false } = {}, start = null) {
    this.unregister(instanceId);
    if (!api) return null;
    let member = null;
    if (type === 'explorer') {
      member = new ExplorerMember(instanceId, api, from);
    } else if (type === 'storymap') {
      member = new StoryMapMember(instanceId, api, from, topicFrom);
    } else if (type === 'crosstabs') {
      member = new CrosstabsMember(instanceId, api, from);
    } else if (SYNC_MODULE_TYPES.includes(type)) {
      member = new ModuleMember(instanceId, type, api, from, selection, select, { syncDocument, resultOverlay, keepDocument });
      // On selection (plan 27l1 §3.7): its selection goes to the modules that run a query on it, shared or not
      member._onSelect = (event) => this._selectionChanged(instanceId, event.detail?.selection);
      member.addEventListener('selectionchange', member._onSelect);
      // the page timeline filters every map of the page (plan 41 §4.1), whatever the selection group
      member._onTimeRange = (event) => this._timeRangeChanged(instanceId, event.detail?.range ?? null);
      member.addEventListener('timerangechange', member._onTimeRange);
      if (this._timeRange) void member.setTimeRange({ ...this._timeRange });
      member._onDocument = (event) => this._documentChanged(member, event.detail?.documentId);
      member.addEventListener('mapdocumentchange', member._onDocument);
    }
    if (!member) return null;
    this._members.set(instanceId, member);
    if (member.selection) {
      this.engine.register(member);
      // a module mounted later: the current selection (its records came with its start state)
      if (this.engine.selection.length) void member.setSelection(this.engine.selection);
    }
    // a story map mounted later: the last selection made in its module
    if (member.topicFrom && member.topicFrom !== 'any' && this._ownSelections.get(member.topicFrom)?.length) {
      void member.setSelection(this._ownSelections.get(member.topicFrom));
    }
    // a target mounted later: the last selection of its sources
    for (const sourceId of Object.keys(member.select || {})) {
      const kept = this._selections.get(sourceId);
      if (kept) this._scheduleSelect(member, sourceId, kept.ids, { origin: kept.origin });
    }
    if (start?.dataSource) void this._send(start, `module:${instanceId}`, [instanceId]);
    // a search sent while it was mounting (modules mount side by side): the newest one of its sources
    const missed = this.latest(member.from);
    if (missed && missed !== start) void this._deliver(member, missed, []);
    this._startDocument(member, Boolean(missed));
    return member;
  }

  /**
   * The map document at the start (plan 44): the map decides. Its timelines get the document it shows, also those mounted
   * later; a timeline that shows a result of its own keeps it, unless it shows results over the document.
   *
   * @private
   * @param {object} member The module mounted now.
   * @param {boolean} hasRecords It just got records of the page.
   */
  _startDocument(member, hasRecords) {
    const give = (timeline, waiting = false) => {
      if (timeline.syncDocument && (timeline.resultOverlay || !(waiting || timeline.showsResult()))) {
        this._setDocument(timeline, this._mapDocument);
      }
    };
    if (member.type === 'map' && this._mapDocument == null) {
      this._mapDocument = member.documentId();
      if (this._mapDocument == null) return;
      for (const other of this._members.values()) if (other.type === 'timeline') give(other);
    } else if (member.type === 'timeline' && this._mapDocument != null) give(member, hasRecords);
  }

  /**
   * A module shows another map document (plan 44). Map and timeline: the option of the timeline *Show the same map
   * document as the map*. Two maps: when both share the selection. A document changed by a search is not given to a
   * module that shows results over its document.
   *
   * @private
   * @param {object} source
   * @param {string} documentId
   */
  _documentChanged(source, documentId) {
    if (documentId == null || !source.syncDocument) return;
    if (source.type === 'map') this._mapDocument = String(documentId);
    for (const target of this._members.values()) {
      if (target === source || !target.hasDocuments || !target.syncDocument) continue;
      if (source.type === target.type && !(source.selection && target.selection)) continue;
      if (source.searching && (target.resultOverlay || target.keepDocument)) continue;
      // both got the search: each one goes to the current result by itself, a second change at the same time breaks it
      if (source.searching && target.searching) continue;
      if (target.type === 'map') this._mapDocument = String(documentId);
      this._setDocument(target, documentId);
    }
  }

  /** @private A module that fails does not stop the others: logged. */
  _setDocument(member, documentId) {
    void Promise.resolve(member.setActiveMapDocument(documentId)).catch((error) =>
      console.warn(`Page map document: ${member.type} (${member.id}) did not take it`, error));
  }

  /** Remove a module (its part of the page was removed). */
  unregister(instanceId) {
    const member = this._members.get(instanceId);
    if (!member) return;
    if (member.selection) this.engine.unregister(instanceId);
    if (member._onSelect) member.removeEventListener('selectionchange', member._onSelect);
    if (member._onTimeRange) member.removeEventListener('timerangechange', member._onTimeRange);
    if (member._onDocument) member.removeEventListener('mapdocumentchange', member._onDocument);
    clearTimeout(this._selectTimers.get(instanceId));
    this._selectTimers.delete(instanceId);
    this._selectRuns.delete(instanceId);
    member.destroy();
    this._members.delete(instanceId);
  }

  /**
   * The visible range of a timeline of the page changed (plan 41 §4.1): every map of the page filters its features.
   *
   * @private
   * @param {string} sourceId The timeline.
   * @param {{start: string, end: string}|null} range
   */
  _timeRangeChanged(sourceId, range) {
    this._timeRange = range?.start && range?.end ? { start: range.start, end: range.end } : null;
    for (const [id, member] of this._members) {
      if (id === sourceId || typeof member.setTimeRange !== 'function') continue;
      void Promise.resolve(member.setTimeRange(this._timeRange ? { ...this._timeRange } : null)).catch((error) =>
        console.warn(`Page time range: ${member.type} (${id}) did not take it`, error));
    }
  }

  /**
   * The selection of a module changed (plan 27l1 §3.7): the modules with an action on it run their query. When it
   * shares the selection, the other modules of that group have it too, so their targets run as well — except the module
   * where the selection was made (a child sharing the selection with its parent does not run on its own selection). An empty
   * selection changes nothing (the targets keep their last records, Artem 2026-11-28), nor do records the source has not
   * (_ownRecords).
   *
   * @private
   * @param {string} sourceId
   * @param {number[]} ids
   * @param {{shared?: boolean}} [options] `shared`: a source outside of the group gives its selection to the group
   *        (Crosstabs); the records found from it are not sent back to the source.
   */
  _selectionChanged(sourceId, ids, { shared = false } = {}) {
    const selection = Array.isArray(ids) ? ids : [];
    if (!selection.length) return;
    // a story map with this module as its topic source (27l1 §11): only a selection made in that module
    this._ownSelections.set(sourceId, selection);
    for (const member of this._members.values()) {
      if (member.type === 'storymap' && member.topicFrom === sourceId) void member.setSelection(selection);
    }
    const sources = new Set([sourceId]);
    if (shared || this._members.get(sourceId)?.selection) {
      for (const member of this._members.values()) if (member.selection) sources.add(member.id);
    }
    for (const id of sources) this._selections.set(id, { ids: selection, origin: sourceId });
    for (const target of this._members.values()) {
      // a target that shares the selection with its source: its own selection does not run its rule (27l1 §10)
      if (target.id === sourceId) continue;
      const sourceIdOfTarget = Object.keys(target.select || {}).find((id) => id !== target.id && sources.has(id));
      if (sourceIdOfTarget) {
        this._scheduleSelect(target, sourceIdOfTarget, selection, { origin: sourceId, path: shared ? [sourceId] : [] });
      }
    }
  }

  /**
   * Run the action of a target on a selection after the delay; a newer selection replaces a waiting one.
   *
   * @private
   * @param {object} [options]
   * @param {string} [options.origin] The module where the selection was made (default: the source).
   * @param {string[]} [options.path] Instance ids the found records are not sent to (besides the source).
   */
  _scheduleSelect(target, sourceId, ids, { origin = sourceId, path = [] } = {}) {
    clearTimeout(this._selectTimers.get(target.id));
    const key = {};
    this._selectRuns.set(target.id, key);
    const run = async () => {
      this._selectTimers.delete(target.id);
      const own = origin === sourceId ? ids : await this._ownRecords(sourceId, ids);
      if (own.length && this._selectRuns.get(target.id) === key) await this._runSelect(target, sourceId, own, path);
    };
    if (this.selectDelay > 0) this._selectTimers.set(target.id, setTimeout(run, this.selectDelay));
    else void run();
  }

  /**
   * The records of a selection made in another module that the source has (2027-01-01): an event selected in the graph is
   * no selection in a list of persons. Record View shows any selected record, so it has all of them.
   *
   * @private
   * @param {string} sourceId
   * @param {number[]} ids
   * @returns {Promise<number[]>} All of them when it is not known.
   */
  async _ownRecords(sourceId, ids) {
    const source = this._members.get(sourceId);
    const api = source?.handle?.api;
    if (!api?.shownRecords || source.type === 'recordview') return ids;
    const shown = api.shownRecords(ids, { levels: false });
    if (source.type !== 'data' || shown.length === ids.length || !this._matching) return shown;
    // the list knows only its page: ask for the whole result
    const state = api.getState?.();
    const request = state?.dataSource?.request || (state?.query ? { q: state.query } : null);
    return request ? await this._matching(request, ids) ?? ids : shown;
  }

  /**
   * The query of a target on the selection of a source: given to the target, then sent on as `module:<target>` (path
   * source → target stops loops).
   *
   * @private
   * @returns {Promise<boolean>} False when the query could not be built.
   */
  async _runSelect(target, sourceId, ids, path = []) {
    const q = cmsSelectQuery(target.select?.[sourceId], ids);
    if (q == null) return false;
    let dataSource = null;
    try {
      dataSource = normalizeDataSource({ reference: { type: 'query' }, title: $HR('Linked records'), request: { q } });
    } catch (error) {
      console.warn(`On selection: no query for ${target.id}`, error);
      return false;
    }
    await this._deliver(target, { dataSource, values: {}, missing: [] }, [...path, sourceId]);
    return true;
  }

  /**
   * A new search of the page: every member that takes its origin gets it.
   *
   * @param {{dataSource: object, raw?: object, values?: object, missing?: string[]}} request
   * @param {object} [options]
   * @param {string} [options.origin='links'] `links`, `filter:<id>` or `module:<id>`.
   * @returns {Promise<void>}
   */
  async setRequest(request, { origin = 'links' } = {}) {
    if (!request?.dataSource) return;
    this.dispatchEvent(new CustomEvent('requestchange', { detail: { request, origin } }));
    await this._send(request, origin, []);
  }

  /**
   * Keep a search without giving it to the modules (the Saved filter of the URL: the modules start with it).
   *
   * @param {object} request
   * @param {string} [origin='links']
   */
  remember(request, origin = 'links') {
    if (!request?.dataSource) return;
    // a search of the page, not what a module sends on
    if (!origin.startsWith('module:')) this.request = request;
    this._requests.set(origin, { request, seq: ++this._seq });
  }

  /**
   * The newest kept search of the given origins (a module mounted later starts with it), or null.
   *
   * @param {string[]} from
   * @returns {object|null}
   */
  latest(from = []) {
    let found = null;
    for (const origin of from) {
      const kept = this._requests.get(origin);
      if (kept && (!found || kept.seq > found.seq)) found = kept;
    }
    return found?.request || null;
  }

  /** @returns {object|null} The latest page DataSource. */
  get dataSource() {
    return this.request?.dataSource || null;
  }

  /** @returns {string[]} Stop every running request of the page modules. */
  stopAll() {
    return this.monitor.abortAll();
  }

  /** Unregister every module. */
  destroy() {
    for (const timer of this._selectTimers.values()) clearTimeout(timer);
    this._selectTimers.clear();
    for (const id of [...this._members.keys()]) this.unregister(id);
  }

  /**
   * Keep a search and give it to the members that take its origin, then send on what each of them shows.
   *
   * @private
   * @param {object} request
   * @param {string} origin
   * @param {string[]} path Instance ids the search went through (a loop stops).
   */
  async _send(request, origin, path) {
    this.remember(request, origin);
    const takers = [...this._members.values()].filter((member) => !path.includes(member.id) && cmsTakesRecords(member.from, origin));
    await Promise.all(takers.map((member) => this._deliver(member, request, path)));
  }

  /**
   * Give a search to one member; what it shows then goes on to the modules that take their records from it.
   *
   * @private
   */
  async _deliver(member, request, path) {
    const taken = await member.setDataSource(request.dataSource, request);
    if (taken !== false) await this._send(request, `module:${member.id}`, [...path, member.id]);
  }
}

/** A record module of the page (a ModuleHandle with an id, its sources and whether it shares the selection). */
class ModuleMember extends EventTarget {
  constructor(id, type, api, from, selection, select = {}, { syncDocument = true, resultOverlay = false, keepDocument = false } = {}) {
    super();
    this.id = id;
    this.type = type;
    this.from = from;
    this.selection = Boolean(selection);
    // source module id => its action on the selection there (plan 27l1 §3.5)
    this.select = select && typeof select === 'object' ? select : {};
    // the map document (plan 44): shared with the other modules; a search is shown over it
    this.syncDocument = syncDocument !== false;
    this.resultOverlay = resultOverlay === true;
    // it stays on its map document, a search is not shown
    this.keepDocument = keepDocument === true;
    // counts the searches it is given now
    this._searches = 0;
    // the SyncEngine of the page gives it the selection only (PageSync gives the records, the map document and the time)
    this.syncMode = 'selection';
    this.handle = new ModuleHandle({ type, api }).bind();
    this._forward = (event) => this.dispatchEvent(new CustomEvent(event.type, { detail: event.detail }));
    this.handle.addEventListener('selectionchange', this._forward);
    this.handle.addEventListener('mapdocumentchange', this._forward);
    this.handle.addEventListener('timerangechange', this._forward);
  }

  /**
   * Map / Timeline show the document of the current result with it (as the Saved filter of the URL), unless they show
   * results over a map document (plan 44) or keep their document. A module that fails does not stop the others: logged.
   *
   * @returns {Promise<*>} False when it did not take the records.
   */
  async setDataSource(source) {
    this._searches += 1;
    try {
      const over = (this.resultOverlay || this.keepDocument) && !['dynamic', null].includes(this.documentId());
      return await this.handle.setDataSource(source, { showDynamic: !over });
    } catch (error) {
      console.warn(`Page result: ${this.type} (${this.id}) did not take the records`, error);
      return false;
    } finally {
      this._searches -= 1;
    }
  }

  /** @returns {boolean} Whether it is given a search now. */
  get searching() {
    return this._searches > 0;
  }

  /** @returns {boolean} Whether it has map documents. */
  get hasDocuments() {
    return this.handle.hasDocuments;
  }

  /** @returns {string|null} The map document it shows: its id, `dynamic` for the current result, null for none. */
  documentId() {
    const document = this.hasDocuments ? this.handle.api?.getActiveMapDocument?.() : null;
    if (!document) return null;
    return document.persistent === false ? 'dynamic' : String(document.id);
  }

  /** @returns {boolean} Whether a timeline shows records of its own, not of a map document. */
  showsResult() {
    return this.documentId() === 'dynamic'
      && (this.handle.api?.getLayers?.() || []).some((layer) => !layer.emptyStub && !layer.hostLayer);
  }

  setSelection(ids) {
    return this.handle.setSelection(ids);
  }

  setActiveMapDocument(documentId) {
    return this.handle.setActiveMapDocument(documentId);
  }

  setRules(rules) {
    return this.handle.setRules(rules);
  }

  setTimeRange(range) {
    return this.handle.setTimeRange(range);
  }

  destroy() {
    this.handle.unbind();
    this.handle.removeEventListener('selectionchange', this._forward);
    this.handle.removeEventListener('mapdocumentchange', this._forward);
    this.handle.removeEventListener('timerangechange', this._forward);
  }
}

/**
 * A story map on the page (plan 27q1 §8): its own records come with its start. Its topic follows the selection of one
 * module (`topicFrom` = its id: PageSync gives it the selections made there), of any module (`any`: a member of the
 * shared selection, as before 27l1 §11) or of none (not set). With the topic range
 * *Saved filter by Action* (27q3 §13, the widget has `setPageRecords`) it takes the records of the page as the range
 * of its topic list.
 */
class StoryMapMember extends EventTarget {
  constructor(id, widget, from = [], topicFrom = '') {
    super();
    this.id = id;
    this.type = 'storymap';
    this.from = typeof widget?.setPageRecords === 'function' ? from.filter((origin) => origin !== 'own') : [];
    this.topicFrom = String(topicFrom || '');
    this.selection = this.topicFrom === 'any';
    this.syncMode = 'selection';
    this.widget = widget;
  }

  /** The records of the page: the range of the topic list (Saved filter by Action). */
  async setDataSource(dataSource) {
    try {
      await this.widget?.setPageRecords?.(dataSource);
    } catch (error) {
      console.warn(`Page result: story map (${this.id}) did not take the records`, error);
    }
    return false;
  }

  setSelection(ids) {
    return this.widget?.setSelection?.(ids);
  }

  setActiveMapDocument() {}

  setRules() {}

  destroy() {}
}

/**
 * Crosstabs on the page (plan 27q2 §10): count the records of their sources; they take no selection. What they show is not
 * sent on (a clicked count is sent by the widget itself: PageSync#showData or PageSync#selectRecords).
 */
class CrosstabsMember extends EventTarget {
  constructor(id, widget, from) {
    super();
    this.id = id;
    this.type = 'crosstabs';
    this.from = from.filter((origin) => origin !== 'own');
    this.selection = false;
    this.widget = widget;
  }

  /** The records of the page; with the request a Saved filter link shows the Filter Form of its source (review 6). */
  async setDataSource(dataSource, request = null) {
    try {
      if (typeof this.widget?.applyPageRequest === 'function') await this.widget.applyPageRequest(request || { dataSource, values: {}, missing: [] });
      else await this.widget?.setQuery?.(dataSource?.request?.q ?? null);
    } catch (error) {
      console.warn(`Page result: crosstabs (${this.id}) did not take the records`, error);
    }
    return false;
  }

  setSelection() {}

  setActiveMapDocument() {}

  setRules() {}

  destroy() {}
}

/** Explorer on the page: takes the Saved filter links (its filter form asks for missing values); no page selection. */
class ExplorerMember extends EventTarget {
  constructor(id, api, from) {
    super();
    this.id = id;
    this.type = 'explorer';
    this.from = from.filter((origin) => origin === 'links');
    this.selection = false;
    this.api = api;
  }

  /** The page request with its values and missing values. */
  async setDataSource(dataSource, request) {
    try {
      await this.api.applyPageRequest?.(request || { dataSource, values: {}, missing: [] });
      // its own result is not sent on (no module takes from Explorer)
      return false;
    } catch (error) {
      console.warn(`Page result: Explorer (${this.id}) did not take the records`, error);
      return false;
    }
  }

  destroy() {}
}
