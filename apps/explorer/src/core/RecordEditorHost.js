/**
 * @file RecordEditorHost.js
 * @brief Explorer as record editor host (plan 14, Phase 3).
 *
 * Records of every type open in HRecordEditor, in an Explorer dialog, for a
 * logged-in user - also without the legacy Heurist host (plan 21 Phase 5; until
 * then only the system record types of shared/src/data/writableRecordTypes.js).
 * The host's (legacy) record editor is the fallback when nobody is logged in to
 * the new API. Modules reach this through the host
 * bridge: `editRecord(id, {recordType})`, `addRecord(rtyId)`,
 * `canEditRecordType(recordType)`, `browseRecords(options)` (the record manager,
 * plan 21: Browse of pointer fields).
 *
 * The special fields of these record types get a readable value plus the
 * editors Explorer already has: the query and its filter form (HFilterBuilder),
 * expansion rules (HRuleBuilder) and symbology (the shared symbology editors, plan 17).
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

import { HMsg, $HR } from '#shared/ui';
import { HRecordEditor } from '#shared/widgets/record-editor/HRecordEditor.js';
import { ReportTemplateProvider } from '#shared/data/ReportTemplateProvider.js';
import { recordEntityPath } from '#shared/data/recordDomains.js';
import { RecordEditClient } from '#shared/data/RecordEditClient.js';
import { RecordStructureProvider } from '#shared/recordview/RecordStructureProvider.js';
import { HRuleBuilder, describeExpansionRule } from '../widgets/query-source/helpers/HRuleBuilder.js';
import { HFieldSetEditor } from '../widgets/query-source/helpers/HFieldSetEditor.js';
import { HGeoFieldSelector } from '../widgets/query-source/helpers/HGeoFieldSelector.js';
import { HTimeFieldSelector } from '../widgets/query-source/helpers/HTimeFieldSelector.js';
import { showHelperDialog } from '../widgets/query-source/helpers/showHelperDialog.js';
import { fieldCodeLabel, inferRecordTypeId } from '../widgets/query-source/helpers/fieldPathUtils.js';
import { SymbologyService } from '#shared/symbology/SymbologyService.js';
import { RecordPopupContent } from '#shared/recordview/RecordPopupContent.js';
import { RecordViewLoader } from '#shared/recordview/RecordViewLoader.js';
import { loadRecordAddDefaults, saveRecordAddDefaults } from '#shared/data/recordAccess.js';
import { fileEditStructure, registeredFileType, systemFieldIds } from '#shared/data/systemEntities.js';
import { multilangFieldIds } from '#shared/data/writableRecordTypes.js';
import { normalizeRecordLimits } from '#shared/recordview/recordLimits.js';
import { buildFileMediaItem, fileMediaUrls } from '#shared/recordview/fileMediaItem.js';
import { TranslationClient } from '#shared/data/TranslationClient.js';
import { mediaTag } from '#shared/widgets/rich-text/mediaTag.js';
import { querySourceAction } from '#shared/widgets/edit-form/querySourceChooser.js';
import { listQueryChoices, queryChoiceDefinition } from '#shared/data/queryChoices.js';
import { watchSameName } from '#shared/widgets/edit-form/sameNameWarning.js';
import { workspaceFilter } from '#shared/data/recordManagerFilters.js';
import { hasWorkspaces, workspaceIds } from '#shared/data/workspaces.js';
import { STORY_STYLES_FIELD, storyStylesSpecial } from '../tools/storymap/storyStylesEditors.js';
import { defaultSourceFields } from '#shared/data/defaultSourceFields.js';
import { activeNetwork } from '#shared/widgets/storymap/networkSettings.js';
import { describeNetwork } from '#shared/widgets/storymap/storyMapStyles.js';
import { quickEditStructure } from './querySourceRecord.js';
import { hasField, withTemplateSelector } from './templateField.js';

/** Id prefix of the record editor dialogs (a numbered id each: a pointed record opens over its editor). */
const DIALOG_ID = 'h-record-editor-dialog';

/** Number of dialogs opened (unique dialog ids). */
let dialogCount = 0;

/** Last saved record of each editor host element (open / mount results). */
const savedRecords = new WeakMap();

/** The listeners of an editor on its host, by editor (removed when New replaces the editor). */
const hostListeners = new WeakMap();

/** Record types whose new records are public (27q3 review 4): Presentation sets and Generated reports. */
const PUBLIC_RECORD_TYPES = Object.freeze(['RT_PRESENTATION_SET', 'RT_REPORT_OUTPUT']);

/** Opens system records in HRecordEditor; other records in the legacy host editor. */
export class RecordEditorHost {
  /**
   * @param {object} options
   * @param {object} options.apiClient HeuristApiClient.
   * @param {Function} options.getDbDefs Returns the loaded HDbDefs or null (sync).
   * @param {Function} options.ensureDbDefs Resolves with HDbDefs.
   * @param {Function} options.getBridge Returns the legacy host bridge (may be null).
   * @param {Function} options.isLoggedIn Whether a user is logged in.
   * @param {Function} [options.selectExtent] Map extent picker for geo fields.
   * @param {function(): number[]} [options.queryOwnerIds] Owners of the saved filters in the ▾ of a query field.
   * @param {Function} [options.selectGeometry] Map drawing of a geometry for geo fields: `(wkt) → {type, wkt}|null`.
   * @param {Function} [options.editQuery] `(query, filterForm, {allowParameters}) => Promise<{query, filterForm}|null>` (HFilterBuilder).
   * @param {Function} [options.describeQuery] Query in words.
   * @param {Function} [options.onSaved] Called with `{record, created}` after each save.
   * @param {import('#shared/sync/RecordChanges.js').RecordChanges} [options.changes] Told when an editor opens and
   *        closes, and what the legacy host editor saved (plan 42).
   * @param {Function} [options.rectypeIconUrl] `(rectypeId) → url` of record type icons (symbol previews).
   * @param {string} [options.language] UI language.
   * @param {object} [options.recordLimits] Limits of the built-in record view and of Linked records (plan 23).
   * @param {() => object|null} [options.editorSettings] Settings of the record editor (recordEditorSettings.js, plan 25).
   * @param {() => object|null} [options.sourceDefaults] Default geographic and time fields of the configuration (plan 43).
   * @param {Function} [options.onTagsChanged] Called with the record id after its tags changed in the editor.
   * @param {Function} [options.manageTags] Opens the tag manager ("Manage tags" of the Tags panel).
   */
  constructor(options = {}) {
    this.options = options;
    // what is being opened (repeated clicks) and the records open now; see _single
    this._running = new Map();
    // a record of an entity (website, report ...) is written at the URL of its entity (plan 28a)
    this.client = new RecordEditClient({
      apiClient: options.apiClient,
      entityPath: (rectypeId) => recordEntityPath(this._dbdefs, rectypeId)
    });
    // registered files are records of RT_REGISTERED_FILE written through /files (plan 20)
    this.fileClient = new RecordEditClient({ apiClient: options.apiClient, domain: 'files' });
    this.structures = new RecordStructureProvider({ apiClient: options.apiClient });
    this.symbology = new SymbologyService({
      api: options.apiClient,
      loadDbDefs: () => options.ensureDbDefs(),
      iconUrl: options.rectypeIconUrl || null,
      // ranges by record of the thematic maps (2026-12-17)
      browseRecords: (request) => this.browseRecords(request),
      // the Image icon: a registered image file, chosen in the record manager of files (2026-12-10)
      files: {
        database: options.database || '',
        baseUrl: options.baseUrl || '',
        browseRecords: (request) => this.browseRecords(request),
        createRecordBrowser: (request) => this.createRecordBrowser(request)
      }
    });
  }

  /**
   * Whether records of a type can be edited: any type in Explorer's editor (logged-in
   * user), or with the legacy host editor.
   *
   * @param {number|string} recordType Record type id or code name (`RT_MAP_LAYER`).
   * @returns {boolean}
   */
  canEditRecordType(recordType) {
    return (this.options.isLoggedIn() && this._usesNewEditor(recordType)) || this.canEditInHost();
  }

  /** @returns {boolean} Whether records can be edited at all (Explorer's editor or the host's). */
  canEditRecords() {
    return this.options.isLoggedIn() || this.canEditInHost();
  }

  /** @returns {boolean} Whether the legacy host record editor can be used. */
  canEditInHost() {
    const bridge = this.options.getBridge() || {};
    if (typeof bridge.editRecord !== 'function' || typeof bridge.canEditRecords !== 'function') return false;
    try {
      return bridge.canEditRecords() === true;
    } catch {
      return false;
    }
  }

  /**
   * Edit a record in Explorer's editor (logged-in user), else in the host editor.
   *
   * @param {number|string} recordId Record id.
   * @param {{recordType?: number|string|null, relation?: object|null, pageIds?: number[]}} [options] Record
   *        type id or code name, when known; `relation`: constraints of a relationship record opened from a
   *        relmarker field (HRecordEditor `relation`; the host editor ignores them); `pageIds`: ordered ids of
   *        the list page the record was opened from (the editor steps through them, 2026-10-27).
   * @returns {Promise<{saved: boolean, recordId: number}|*>} Result of the editor.
   * @throws {Error} When no editor can edit the record.
   */
  async editRecord(recordId, { recordType = null, relation = null, pageIds = null } = {}) {
    const id = Number(recordId);
    if (!(id > 0)) throw new Error($HR('A valid record ID is required'));
    return this._single(`edit:${id}`, { whileOpen: true }, async (onShown) => {
      if (this.options.isLoggedIn()) {
        const rectypeId = await this._rectypeOf(id, recordType);
        if (this._usesNewEditor(rectypeId)) return this.open({ recordId: id, relation, pageIds: relation ? null : pageIds, onShown });
      }
      if (this.canEditInHost()) return this._inHostEditor('changed', () => this.options.getBridge().editRecord(id));
      throw new Error($HR('Record editor is not available'));
    });
  }

  /**
   * One editor of a thing at a time. A repeated click while the editor is loading gives the running one. With
   * `whileOpen` a record stays taken until its editor closes, and the user is told when it is asked for again
   * (from a pointer field of another editor). Without it the key is free once the dialog is shown: a new
   * record of the same type may be added from a pointer field of the editor just opened.
   *
   * @param {string} key What is opened.
   * @param {{whileOpen?: boolean}} options
   * @param {function(function(): void): Promise<*>} start Opens it; calls the given function when it is shown.
   * @returns {Promise<*>} The result of the editor.
   */
  _single(key, { whileOpen = false }, start) {
    const running = this._running.get(key);
    if (running) {
      if (running.shown) HMsg.showMsgFlash?.($HR('This record is already open'), { showDelay: 2000 });
      return running.promise;
    }
    const entry = { shown: false, promise: null };
    const onShown = () => {
      entry.shown = true;
      if (!whileOpen) this._running.delete(key);
    };
    entry.promise = Promise.resolve().then(() => start(onShown)).finally(() => {
      if (this._running.get(key) === entry) this._running.delete(key);
    });
    this._running.set(key, entry);
    return entry.promise;
  }

  /**
   * Edit the details of a registered file (caption, description, copyright...) in the
   * record editor, written through `/files/{id}` (plan 20). Edit button of file fields.
   *
   * @param {number|string} fileId File id.
   * @returns {Promise<{saved: boolean, recordId: number, record: object|null}>}
   */
  async editFile(fileId) {
    const id = Number(fileId);
    if (!(id > 0)) throw new Error($HR('A valid file ID is required'));
    if (!this.options.isLoggedIn()) throw new Error($HR('Record editor is not available'));
    return this._single(`file:${id}`, { whileOpen: true }, (onShown) => this.open({ recordId: id, domain: 'files', onShown }));
  }

  /**
   * Quick editor of a Query Source (plan 21a, Add and pen of Explorer's Query Source list): HRecordEditor
   * with the essential fields only (`quickEditStructure`), no Record summary, Structure pane, New or Dupe;
   * the values of the other fields are kept on save. *Full editor* saves or drops the changes and opens
   * the whole record (or a new one, when the new record was not saved).
   *
   * @param {number|string} [recordId] Query Source record; 0 = a new one.
   * @param {{values?: Object<number, *>}} [options] Values by field id: the first values of a new Query Source (Save
   *        selection as Query Source of the Data module), or the changes of a saved one (the current filter, Update
   *        of the Query Source editor; only values that differ are set), 2026-12-14.
   * @returns {Promise<{saved: boolean, recordId: number, record: object|null}|*>} Result of the last editor.
   */
  async quickEditQuerySource(recordId = 0, { values = null } = {}) {
    if (!this.options.isLoggedIn()) throw new Error($HR('Record editor is not available'));
    const id = Number(recordId) || 0;
    const rectypeId = await this._rectypeId('RT_QUERY_SOURCE');
    if (!(rectypeId > 0)) throw new Error($HR('Query Sources are not defined in this database'));
    let full = null;
    const fullEditor = {
      label: 'Full editor',
      title: 'Edit all fields of this record',
      run: async (editor, button) => {
        if (!(await editor.confirmLeave($HR('Save the changes before you open the full editor?'), button))) return;
        full = Number(editor.record?.rec_ID) || 0;
        await editor.close({ confirm: false });
      }
    };
    const result = await this._single(id > 0 ? `edit:${id}` : `quick:${rectypeId}`, { whileOpen: id > 0 }, async (onShown) => this.open({
      recordId: id,
      rectypeId: id > 0 ? 0 : rectypeId,
      access: id > 0 ? null : await this._addDefaults(rectypeId),
      values: id > 0 ? null : values,
      title: id > 0 ? $HR('Edit Query Source') : $HR('New Query Source'),
      onShown,
      editorOptions: {
        structure: () => this._quickQuerySourceStructure(rectypeId),
        ...(id > 0 && values ? { changes: values } : {}),
        // the name first; a new one's suggested name selected, to be typed over (2026-12-14)
        focusField: (await this.options.ensureDbDefs())?.dbconst?.('DT_NAME') || null,
        selectFocused: !(id > 0),
        structurePane: false,
        summary: false,
        footerActions: [fullEditor]
      }
    }));
    if (full === null) return result;
    return full > 0 ? this.editRecord(full, { recordType: rectypeId }) : this.addRecord(rectypeId, { values });
  }

  /** @returns {Promise<object>} The short edit structure of the Quick editor (plan 21a). */
  async _quickQuerySourceStructure(rectypeId) {
    const dbdefs = await this.options.ensureDbDefs();
    const structure = await this.structures.editStructure(rectypeId, { dbdefs, multilangIds: multilangFieldIds(dbdefs, rectypeId) });
    return quickEditStructure(structure, dbdefs);
  }

  /**
   * Create a record of a type in Explorer's editor (logged-in user), else in the host editor.
   * Without a type (an unconstrained pointer field, plan 21) the Add record dialog asks for
   * the type and the owner / visibility first. A new record starts with the remembered
   * owner and visibility of the user's last new record.
   *
   * @param {number|string|null} recordType Record type id or code name; null = ask.
   * @param {{access?: {owner: number, visibility: string, viewGroups: number[]}, values?: Object<number, *>}} [options]
   *        Owner and visibility of the new record (default: the remembered ones); first values by field id.
   * @returns {Promise<{saved: boolean, recordId: number}|*>} `{saved: false}` when the dialog is cancelled.
   */
  async addRecord(recordType, { access = null, parentContext = null, values = null } = {}) {
    if (recordType == null || recordType === '' || Number(recordType) === 0) {
      const choice = await this._single('choose', {}, (onShown) => this._chooseNewRecord(0, onShown));
      if (!choice) return { saved: false, recordId: 0, record: null };
      return this.addRecord(choice.rectypeId, { access: choice.access, parentContext, values });
    }
    return this._single(`add:${recordType}`, {}, async (onShown) => {
      const rectypeId = await this._rectypeId(recordType);
      if (this.options.isLoggedIn() && this._usesNewEditor(rectypeId)) {
        return this.open({ rectypeId, access: access || (await this._addDefaults(rectypeId)), parentContext, values, onShown });
      }
      const bridge = this.options.getBridge() || {};
      if (this.canEditInHost() && typeof bridge.addRecord === 'function') return this._inHostEditor('added', () => bridge.addRecord(rectypeId));
      throw new Error($HR('Record editor is not available'));
    });
  }

  /**
   * Run the legacy host editor and report the record it saved (plan 42).
   *
   * @private
   * @param {'changed'|'added'} kind
   * @param {function(): (Promise<*>|*)} edit Opens the editor.
   * @returns {Promise<*>} Its result.
   */
  async _inHostEditor(kind, edit) {
    const { changes } = this.options;
    changes?.begin();
    try {
      const result = await edit();
      if (result?.saved) changes?.note(kind, [result.recordId]);
      return result;
    } finally {
      changes?.end();
    }
  }

  /**
   * The Add record dialog: type, owner and visibility of a new record (the last added type first).
   *
   * @param {number} [rectypeId] Type to show first instead of the last added one (New of the editor).
   * @returns {Promise<{rectypeId: number, access: object}|null>}
   */
  async _chooseNewRecord(rectypeId = 0, onShown = null) {
    const dbdefs = await this.options.ensureDbDefs();
    const { openRecordAddDialog } = await import('#shared/widgets/record-access/openRecordAddDialog.js');
    const choice = openRecordAddDialog({ dbdefs, database: this.options.database || '', rectypeId });
    onShown?.();
    return choice;
  }

  /**
   * Open HRecordEditor in a dialog. Its New button replaces the editor with one of a new
   * record in the same dialog; the result stays the one of the first record.
   *
   * @param {{recordId?: number, rectypeId?: number, domain?: 'records'|'files', access?: object, relation?: object}} target
   *        Record to edit, or record type of a new record (`access`: its owner and visibility); `files`: a
   *        registered file (plan 20); `relation`: constraints of a relationship record (HRecordEditor);
   *        `pageIds`: the list page to step through (HRecordEditor); `onShown`: called when the dialog is shown;
   *        `editorOptions`: more HRecordEditor options (the Quick editor, plan 21a: no New or Dupe); `title`: of the dialog.
   * @returns {Promise<{saved: boolean, recordId: number, record: object|null}>} When the dialog closes.
   */
  async open(target) {
    // the modules are refreshed once, when the last editor is closed (plan 42)
    this.options.changes?.begin();
    try {
      return await this._openDialog(target);
    } finally {
      this.options.changes?.end();
    }
  }

  /** @private The dialog of open(). */
  async _openDialog({ recordId = 0, rectypeId = 0, domain = 'records', access = null, relation = null, parentContext = null, pageIds = null, values = null, onShown = null, editorOptions = null, title = '' } = {}) {
    const isFile = domain === 'files';
    const dialogId = `${DIALOG_ID}-${++dialogCount}`;
    const host = document.createElement('div');
    host.className = 'h-record-editor-host';
    // New (not for files, relationships, children made from a parent's field and the Quick editor)
    const offersNew = !isFile && !relation && !parentContext && !editorOptions;
    let first = null;
    let dialog = null;
    let settled = false;
    let replace = null;
    // Dupe in the same cases as New
    const create = (target) => this._createEditor(host, { ...target, domain, editorOptions, duplicate: offersNew, onNew: offersNew ? (state) => void replace(state) : null });
    let editor = await create({ recordId, rectypeId, access, relation, parentContext, pageIds, values });
    // New: a record of the same type with the owner and visibility of the current one (no dialog, 2026-11-10)
    replace = async ({ rectypeId: current, access: currentAccess = null }) => {
      const choice = current > 0
        ? { rectypeId: current, access: currentAccess || loadRecordAddDefaults(await this._who()) }
        : await this._chooseNewRecord(0);
      if (!choice || settled) return;
      first ||= this._result(host, recordId);
      hostListeners.get(editor)?.abort();
      await editor.destroy();
      savedRecords.delete(host);
      editor = await create({ rectypeId: choice.rectypeId, access: choice.access });
      if (settled) {
        await editor.destroy();
        return;
      }
      const title = dialog?.querySelector('.h-dialog-title');
      if (title) title.textContent = $HR('New record');
      editor.open().catch((error) => HMsg.showMsgErr?.(error?.message || String(error)));
    };
    return new Promise((resolve) => {
      const finish = async () => {
        if (settled) return;
        settled = true;
        dialog?.removeEventListener('close', onDialogClose);
        HMsg.closeMsgDlg(dialogId);
        await editor.destroy();
        resolve(first || this._result(host, recordId));
      };
      // Escape closes the browser dialog even with preventClose: that is Close (unsaved changes are lost)
      const onDialogClose = () => void finish();
      host.addEventListener('h-record-editor-close', () => void finish());
      dialog = HMsg.showMsgDlg(host, {
        dialogId,
        title: title || (isFile ? $HR('File details') : (recordId > 0 ? $HR('Edit record') : $HR('New record'))),
        hideFooter: true,
        preventClose: true,
        maximize: true
      });
      dialog?.classList.add('h-dialog-record-editor');
      dialog?.addEventListener('close', onDialogClose);
      onShown?.();
      editor.open().catch((error) => {
        HMsg.showMsgErr?.(error?.message || String(error));
        void finish();
      });
    });
  }

  /**
   * Show HRecordEditor in a container of the page (the editor mode, plan 21 Phase 6), not
   * in a dialog. Records opened from it (pointer Edit, Add, Browse) open dialogs over it.
   *
   * @param {HTMLElement} container Host element.
   * @param {{recordId?: number, rectypeId?: number, access?: object}} target Record to edit, or record
   *        type of a new record and its owner / visibility (default: the remembered ones).
   * @returns {Promise<{editor: HRecordEditor, closed: Promise<{saved: boolean, recordId: number, record: object|null}>}>}
   *          The editor (opened) and a promise of its Close.
   */
  async mount(container, { recordId = 0, rectypeId = 0, access = null } = {}) {
    const id = Number(recordId) || 0;
    const rty = id > 0 ? 0 : await this._rectypeId(rectypeId);
    if (!(id > 0) && !(rty > 0)) throw new Error($HR('A valid record ID is required'));
    const host = document.createElement('div');
    host.className = 'h-record-editor-host h-record-editor-page';
    container.replaceChildren(host);
    const editor = await this._createEditor(host, {
      recordId: id,
      rectypeId: rty,
      access: id > 0 ? null : access || loadRecordAddDefaults(await this._who())
    });
    this.options.changes?.begin();
    const closed = new Promise((resolve) => {
      host.addEventListener('h-record-editor-close', async () => {
        await editor.destroy();
        this.options.changes?.end();
        resolve(this._result(host, id));
      }, { once: true });
    });
    await editor.open();
    return { editor, closed };
  }

  /** HRecordEditor with the services of this host; saves are reported and remembered. */
  async _createEditor(host, { recordId = 0, rectypeId = 0, domain = 'records', access = null, relation = null, parentContext = null, values = null, onNew = null, pageIds = null, duplicate = false, editorOptions = null } = {}) {
    const isFile = domain === 'files';
    const dbdefs = await this.options.ensureDbDefs();
    this._dbdefs = dbdefs;
    const editor = new HRecordEditor().attach(host, {
      apiClient: this.options.apiClient,
      dbdefs,
      recordId,
      rectypeId,
      access,
      relation,
      parentContext,
      values,
      onNew,
      pageIds,
      duplicate,
      client: isFile ? this.fileClient : this.client,
      structureProvider: this.structures,
      selectExtent: this.options.selectExtent,
      selectGeometry: this.options.selectGeometry,
      // Edit / View buttons of pointer fields (plan 14a); Browse / Add (plan 21)
      editRecord: (id, options) => this.editRecord(id, { relation: options?.relation || null }),
      viewRecord: (id) => this.viewRecord(id),
      browseRecords: (options) => this.browseRecords(options),
      createRecordBrowser: (options) => this.createRecordBrowser(options),
      addRecord: (rectypeId, context) => this.addRecord(rectypeId, { parentContext: context }),
      specialEditors: this.specialEditors(dbdefs),
      onFormReady: (made) => {
        const names = isFile ? null : this.options.otherNames?.(made.rectypeId, Number(made.record?.rec_ID) || 0);
        if (names?.length) watchSameName(made.editForm, dbdefs?.dbconst?.('DT_NAME'), names);
      },
      prepareStructure: (structure, record) => this._templateSelector(structure, record, dbdefs),
      fileUrl: (file) => this._fileUrl(file),
      // Edit button of file fields (plan 20)
      editFile: (id) => this.editFile(id),
      // the file below a file field (thumbnail click, plan 21)
      fileViewer: this.options.baseUrl ? { baseUrl: this.options.baseUrl, database: this.options.database || '' } : null,
      // links per row in the Record summary's Linked records (plan 23)
      limits: this.options.recordLimits || null,
      settings: this.options.editorSettings?.() || null,
      onManageTags: this.options.manageTags || null,
      // the HTML editor of blocktext fields: URLs relative to Heurist, Media and Record buttons (plan 25)
      richText: {
        baseUrl: this.options.baseUrl || '',
        insertMedia: () => this._insertMedia(dbdefs),
        insertRecordLink: (text) => this._insertRecordLink(text)
      },
      // Translate of translations: the translation service of the server, when it has one (plan 25)
      translator: new TranslationClient({ apiClient: this.options.apiClient, available: Boolean(dbdefs?.translator?.()) }),
      // a registered file (plan 20 §10.11): hard-coded structure by its type, no Structure pane,
      // the summary without Private and Tags, Linked records = the records that refer to the file
      ...(isFile ? this._fileEditorOptions(dbdefs) : {}),
      ...(editorOptions || {})
    });
    const listeners = new AbortController();
    hostListeners.set(editor, listeners);
    const { signal } = listeners;
    // tags are saved at once (plan 20, 4a): the host shows them again
    host.addEventListener('h-record-tags-change', (event) => this.options.onTagsChanged?.(Number(event.detail?.recordId) || 0), { signal });
    host.addEventListener('h-record-editor-saved', (event) => {
      savedRecords.set(host, event.detail.record);
      // the owner / visibility of a new record are the defaults of the next one (plan 21)
      if (event.detail.created && !isFile) void this._rememberAccess(event.detail.record);
      this.options.onSaved?.({ record: event.detail.record, created: event.detail.created });
    }, { signal });
    return editor;
  }

  /** HRecordEditor options of a registered file (plan 20 §10.11). */
  _fileEditorOptions(dbdefs) {
    const fileUrls = this.options.baseUrl ? fileMediaUrls(this.options.baseUrl, this.options.database || '') : null;
    const rty = Number(dbdefs?.dbconst?.('RT_REGISTERED_FILE')) || 0;
    const limit = normalizeRecordLimits(this.options.recordLimits).links;
    return {
      structure: (record) => fileEditStructure(record, dbdefs, { fileUrls, multilangIds: multilangFieldIds(dbdefs, rty) }),
      structurePane: false,
      summarySections: ['admin', 'linked'],
      // the thumbnail or player of the file and its links, for local and external files (plan 20 §10.12)
      preview: fileUrls ? (record) => this._filePreview(record, dbdefs, fileUrls) : null,
      onOpenRecord: (id) => void this.viewRecord(id),
      linkedRecords: async (record) => {
        const key = String(record?.rec_Hash || '');
        if (!key) return { records: [], total: 0 };
        const response = await this.options.apiClient.get('/records', {
          query: { q: [{ file: `@${key}` }], fields: 'rec_Title,rec_RecTypeID', limit }
        });
        const records = Array.isArray(response?.records) ? response.records : [];
        const total = Number(response?.pagination?.total);
        return { records, total: Number.isFinite(total) ? total : records.length };
      }
    };
  }

  /** Result of a closed editor: whether it saved, the record id and the saved record. */
  _result(host, recordId) {
    const saved = savedRecords.get(host) || null;
    return { saved: Boolean(saved), recordId: Number(saved?.rec_ID ?? recordId) || 0, record: saved };
  }

  /**
   * The edit structure with the template field (2-922) as a selector of the card reports, in any record type (Artem,
   * 2026-12-17). The field stays a text input when the reports can not be read.
   *
   * @private
   * @param {object} structure Edit structure.
   * @param {object|null} record Loaded record (null: new record).
   * @param {object} dbdefs HDbDefs.
   * @returns {Promise<object>} The structure, or a changed copy.
   */
  async _templateSelector(structure, record, dbdefs) {
    const id = (code) => Number(dbdefs?.dbconst?.(code)) || 0;
    const dty = id('DT_SMARTY_TEMPLATE');
    if (!dty || !this.options.baseUrl || !hasField(structure, dty)) return structure;
    const provider = new ReportTemplateProvider({ baseUrl: this.options.baseUrl, database: this.options.database || '' });
    const reports = await provider.list().catch(() => null);
    if (!reports) return structure;
    const rectypeId = Number(structure.rty ?? record?.rec_RecTypeID) || 0;
    return withTemplateSelector(structure, {
      dty,
      reports,
      record,
      popupModes: rectypeId > 0 && rectypeId === id('RT_MAP_LAYER'),
      // the legacy website reads the file name from its home record
      storeFile: rectypeId > 0 && rectypeId === id('RT_CMS_HOME')
    });
  }

  /**
   * Special fields of the system record types, by local field id.
   *
   * @param {object} dbdefs HDbDefs.
   * @param {{currentQuery?: function(): *}} [options] `currentQuery`: the ▾ of the query offers *Current result* first
   *        (the crosstab designer, plan 27q2 §17).
   * @returns {Object<number, {json: boolean, describe: Function, edit?: Function}>}
   */
  specialEditors(dbdefs, { currentQuery = null } = {}) {
    const id = (code) => Number(dbdefs?.dbconst?.(code)) || 0;
    const query = id('DT_QUERY_STRING');
    const form = id('DT_FILTER_FORM');
    const rules = id('DT_EXPANSION_RULES');
    const columns = id('DT_TABLE_FIELDS');
    const geoFields = id('DT_GEO_FIELDS');
    const outputMode = id('DT_GEO_OUTPUTMODE');
    const timeFields = id('DT_TIMELINE_FIELDS');
    const yes = id('TRM_YES');
    const no = id('TRM_NO');
    const symbology = id('DT_SYMBOLOGY');
    // Animation and Styles (2-1090): of a Query Source it is the network on the map (plan 27q4 §24)
    const storyStyles = Number(dbdefs?.localId?.('dty', STORY_STYLES_FIELD)) || 0;
    const editQuery = this.options.editQuery;
    const specials = {};

    // a new Query Source gets the default geographic and time fields of its record type (plan 43); another record type
    // replaces them while they are still the defaults
    const fillDefaults = (context, before, after) => {
      const settings = this.options.sourceDefaults?.();
      const rectype = Number(context.rectypeId || context.record?.rec_RecTypeID) || 0;
      if (!settings || Number(context.record?.rec_ID) > 0 || !(rectype > 0) || rectype !== id('RT_QUERY_SOURCE')) return;
      const old = defaultSourceFields(dbdefs, parseJson(before) ?? before, settings);
      const next = defaultSourceFields(dbdefs, after, settings);
      for (const [field, kind] of [[geoFields, 'geo'], [timeFields, 'time']]) {
        if (!(field > 0) || context.hasField?.(field) === false) continue;
        const codes = listValues(context.getValue(field));
        if (codes.length && codes.join() !== old[kind].join()) continue;
        if (kind === 'geo' && storyStyles > 0 && context.getValue(storyStyles)) continue; // the network has its own places
        if (codes.join() !== next[kind].join()) context.setValue(field, next[kind]);
      }
    };

    // query and filter form: one Filter Builder edits both; the filter form field is hidden
    // in the form and set from here (plan 14a, 2026-10-17)
    const editDefinition = async (context) => {
      const hasForm = Boolean(form) && context.hasField?.(form) !== false;
      // parameters need the form: without the field (a report schedule) the builder offers none
      const definition = await editQuery(parseJson(context.getValue(query)) ?? context.getValue(query) ?? [],
        hasForm ? parseJson(context.getValue(form)) : null, { allowParameters: hasForm });
      if (!definition) return null;
      const before = context.getValue(query);
      if (query) context.setValue(query, JSON.stringify(definition.query ?? []));
      fillDefaults(context, before, definition.query);
      if (hasForm) context.setValue(form, definition.filterForm ? JSON.stringify(definition.filterForm) : '');
      return definition;
    };
    if (query) {
      const edit = editQuery ? async (value, context) => {
        const definition = await editDefinition(context);
        return definition ? JSON.stringify(definition.query ?? []) : undefined;
      } : undefined;
      const querySourceType = id('RT_QUERY_SOURCE');
      specials[query] = {
        json: false, // legacy query strings are text
        // icons and tooltips of the Query Source editor (2026-10-18)
        icon: 'fa-sliders',
        title: 'Open the Filter Builder',
        describe: (value) => this.options.describeQuery?.(parseJson(value) ?? value) || '',
        edit,
        // ▾ copies the query of a query source (plan 27n1 §4, by value); a query source itself has Edit only
        actionsFor: (context) => {
          const actions = edit ? [{ label: 'Edit', icon: 'fa-sliders', title: 'Open the Filter Builder', primary: true, run: edit }] : [];
          const rectype = Number(context.rectypeId || context.record?.rec_RecTypeID) || 0;
          if (querySourceType > 0 && rectype === querySourceType) return actions;
          // asked at the click: the (hidden) Filter form field may come after the query and is not in the form yet when
          // these actions are made (review 5: the query sources with parameters were missing in the crosstab editor)
          const hasForm = () => Boolean(form) && context.hasField?.(form) !== false;
          const current = typeof currentQuery === 'function';
          actions.push(querySourceAction({
            // the one list of query sources and saved filters (review 7): what the user can read
            list: () => listQueryChoices({
              apiClient: this.options.apiClient, dbdefs, scope: 'user', ownerIds: this.options.queryOwnerIds || null
            }),
            // Current result: the query of Explorer's result; a saved filter is read (and converted)
            definition: async (choice) => {
              if (choice.value !== 'current') return queryChoiceDefinition(choice, { apiClient: this.options.apiClient, dbdefs });
              const query = currentQuery();
              if (query == null) HMsg.showMsgFlash?.($HR('There is no current result'), 2000);
              return query == null ? null : { query, filterForm: null };
            },
            first: current ? [{ value: 'current', label: 'Current result' }] : [],
            // without a Filter form field the parameterized ones are shown disabled
            parameters: () => (hasForm() ? 'any' : 'without'),
            apply: (item, current) => {
              if (hasForm()) current.setValue?.(form, item.filterForm ? JSON.stringify(item.filterForm) : '');
              return typeof item.query === 'string' ? item.query : JSON.stringify(item.query ?? []);
            }
          }));
          return actions;
        }
      };
    }
    if (form) {
      // not shown: the Edit of the query field sets it
      specials[form] = { json: true, hidden: true };
    }
    if (rules) {
      specials[rules] = {
        json: true,
        icon: 'fa-hexagon-nodes',
        title: 'Rules used by Graph to expand the result through linked records.',
        describe: (value) => describeRules(parseJson(value), dbdefs),
        // `start`: the record type a caller starts the rules from (the topic type of a story map, 27q3 §17.5): listed
        // first, and without rules one rule from it is there at once
        edit: async (value, context, start = {}) => {
          const current = asArray(parseJson(value));
          const builder = new HRuleBuilder({ dbdefs, lang: this.options.language });
          const types = (start.recordTypes || []).map(Number).filter((id) => id > 0);
          const result = await builder.setRules(current).open({
            dataSource: { request: { q: query ? parseJson(context.getValue(query)) ?? context.getValue(query) : null } },
            ...(types.length ? { recordTypes: types, newRule: true } : {})
          });
          return result == null ? undefined : (result.length ? JSON.stringify(result) : '');
        }
      };
    }
    // the helpers of the Query Source editor, for the record type of the current query (plan 14a)
    const recordTypeOf = (context) => (query ? inferRecordTypeId(parseJson(context.getValue(query)) ?? context.getValue(query)) : null);
    // the default fields of the configuration for the current query (plan 43)
    const defaultsOf = (context) => defaultSourceFields(dbdefs,
      query ? parseJson(context.getValue(query)) ?? context.getValue(query) : null, this.options.sourceDefaults?.() || null);
    const labels = (text) => listValues(text).map((code) => fieldCodeLabel(code, dbdefs) || code).join(', ');
    if (columns) {
      specials[columns] = {
        json: true,
        icon: 'fa-table',
        editLabel: 'Select',
        title: 'Columns and formatting used by the Data table presentation.',
        describe: (value) => describeColumns(parseJson(value)),
        edit: async (value, context) => {
          const editor = new HFieldSetEditor({ dbdefs });
          editor.setRecordType(recordTypeOf(context)).setValue(asArray(parseJson(value)));
          const result = await this._openHelper('Column fields', editor, () => editor.getValue());
          return result == null ? undefined : (result.length ? JSON.stringify(result) : '');
        }
      };
    }
    if (timeFields) {
      specials[timeFields] = {
        list: true, // one field code per value
        icon: 'fa-clock',
        title: 'Date and year fields used by Timeline.',
        describe: (value) => labels(value),
        edit: async (value, context) => {
          const editor = new HTimeFieldSelector({ dbdefs, defaults: defaultsOf(context).time });
          editor.setRecordType(recordTypeOf(context)).setValue(listValues(value).map((field) => ({ field })));
          const result = await this._openHelper('Time fields', editor, () => editor.getValue());
          return result == null ? undefined : result.map((item) => String(item.field));
        }
      };
    }
    if (geoFields) {
      // the dialog also sets the output mode (DT_GEO_OUTPUTMODE) and the network (2-1090), both hidden in the form;
      // extent loading and zoom levels are fields of the form, or of the dialog when the form does not show them (Quick editor)
      const extent = id('DT_IS_LOADED_BY_EXTENT');
      const minZoom = id('DT_MINIMUM_ZOOM_LEVEL');
      const maxZoom = id('DT_MAXIMUM_ZOOM_LEVEL');
      const features = (context) => outputMode > 0 && Number(context.getValue?.(outputMode)) === yes && yes > 0;
      specials[geoFields] = {
        list: true,
        icon: 'fa-map-location-dot',
        title: 'Fields used by Map to obtain geometry, including linked geographic fields.',
        describeEmpty: (context) => (storyStyles > 0 && context?.getValue ? describeNetwork(context.getValue(storyStyles), $HR) : ''),
        // Show raw: the paths only. Transition and end places are stored with the network (2-1090): with them the text has
        // all paths, read only, so that they are not saved as begin places
        rawText: (value, context) => {
          const places = storyStyles > 0 && context?.getValue ? activeNetwork(context.getValue(storyStyles))?.places : null;
          const others = [...(places?.transition || []), ...(places?.end || [])];
          return others.length ? [...new Set([...listValues(value), ...others])].join('\n') : null;
        },
        describe: (value, context) => {
          const text = labels(value);
          const network = storyStyles > 0 && context?.getValue ? describeNetwork(context.getValue(storyStyles), $HR) : '';
          const notes = [text && features(context) ? $HR('individual linked map features') : '', network].filter(Boolean).join(', ');
          return notes ? `${text} (${notes})` : text;
        },
        edit: async (value, context) => {
          const networkField = storyStyles > 0 && context.hasField?.(storyStyles) === true;
          const viewport = extent > 0 && yes > 0 && no > 0 && context.isManaged?.(extent) === true;
          const editor = new HGeoFieldSelector({
            dbdefs, viewportOptions: viewport, networkAvailable: networkField, defaults: defaultsOf(context).geo,
            editSymbology: (symbology, options) => this.symbology.edit(symbology, options),
            services: await this.formServices().catch(() => null),
            query: query ? parseJson(context.getValue(query)) ?? context.getValue(query) ?? null : null
          });
          editor.setRecordType(recordTypeOf(context));
          editor.setMapProfile({
            geoFields: listValues(value), geoOutputMode: features(context) ? 'features' : 'records',
            network: networkField ? context.getValue(storyStyles) : null,
            ...(viewport ? {
              dynamicRequests: Number(context.getValue(extent)) === yes,
              minZoom: context.getValue(minZoom), maxZoom: context.getValue(maxZoom)
            } : {})
          });
          const result = await this._openHelper('Geographic fields', editor, () => editor.getMapProfile());
          if (result == null) return undefined;
          if (outputMode > 0 && yes > 0 && no > 0 && context.hasField?.(outputMode) !== false) {
            context.setValue(outputMode, String(result.geoOutputMode === 'features' ? yes : no));
          }
          if (viewport) {
            // "No" is written only over a stored value
            if (result.dynamicRequests || context.getValue(extent)) context.setValue(extent, String(result.dynamicRequests ? yes : no));
            for (const [field, level] of [[minZoom, result.minZoom], [maxZoom, result.maxZoom]]) {
              if (field > 0) context.setValue(field, level == null ? '' : String(level));
            }
          }
          if (networkField) context.setValue(storyStyles, result.network ? JSON.stringify(result.network) : '');
          return (result.geoFields || []).map(String);
        }
      };
    }
    if (outputMode) specials[outputMode] = { json: false, hidden: true };
    if (symbology) specials[symbology] = this._symbologySpecial(dbdefs);
    // Animation and Styles of a story element (plan 27q4 §11): the popup with the Animation and styles form
    if (storyStyles > 0) {
      specials[storyStyles] = storyStylesSpecial({
        dbdefs,
        editSymbology: (value, options) => this.symbology.edit(value, options),
        formServices: () => this.formServices()
      });
      // of a Query Source: the network, set by the dialog of its geographic fields
      const querySourceType = id('RT_QUERY_SOURCE');
      specials[storyStyles].hidden = (context) => querySourceType > 0
        && Number(context.rectypeId || context.record?.rec_RecTypeID) === querySourceType;
    }
    return specials;
  }

  /**
   * DT_SYMBOLOGY (plan 17 §6): Style (symbol editor; image filters for a Map Layer of an
   * image source) and, for a Map Layer, Thematic maps - its data source is read on every
   * click (it may change while the form is open). The website colour scheme of
   * RT_CMS_HOME stays raw JSON.
   *
   * @private
   * @param {object} dbdefs HDbDefs.
   * @returns {object} Special field definition.
   */
  _symbologySpecial(dbdefs) {
    const id = (code) => Number(dbdefs?.dbconst?.(code)) || 0;
    const mapLayer = id('RT_MAP_LAYER');
    const cmsHome = id('RT_CMS_HOME');
    const describe = (value) => describeSymbology(parseJson(value));
    const store = (result) => (result == null ? undefined : (Object.keys(result).length ? JSON.stringify(result) : ''));
    const isRectype = (context, rty) => rty > 0 && Number(context.rectypeId || context.record?.rec_RecTypeID) === rty;
    const style = {
      label: 'Style',
      // icons of the Map module control panel (2026-10-18)
      icon: 'fa-palette',
      title: 'Open symbology editor',
      primary: true,
      run: async (value, context) => {
        if (isRectype(context, cmsHome)) return undefined;
        if (!isRectype(context, mapLayer)) return store(await this.symbology.edit(parseJson(value)));
        const source = await this._mapLayerSource(context, dbdefs);
        const kind = source?.image ? 'image' : 'style';
        return store(await this.symbology.edit(parseJson(value), { kind, query: source?.query || null }));
      }
    };
    const thematic = {
      label: 'Thematic maps',
      icon: 'fa-chart-simple',
      title: 'Open thematic maps editor',
      run: async (value, context) => {
        const source = await this._mapLayerSource(context, dbdefs);
        if (!source?.query) {
          HMsg.showMsgFlash?.($HR('Not supported for current data source'), 2000);
          return undefined;
        }
        return store(await this.symbology.edit(parseJson(value), { kind: 'thematic', query: source.query }));
      }
    };
    return {
      json: true,
      describe,
      // per record type: RT_CMS_HOME raw only, a Map Layer both editors, others the style editor
      actionsFor: (context) => {
        if (isRectype(context, cmsHome)) return [];
        return isRectype(context, mapLayer) ? [style, thematic] : [style];
      }
    };
  }

  /**
   * The data source of the Map Layer being edited: its record type, and the query of a
   * Query Source; `image` for an image / tiled image source.
   *
   * @private
   * @param {object} context Special field context (`getValue`).
   * @param {object} dbdefs HDbDefs.
   * @returns {Promise<{recordId: number, rectypeId: number, query: *, image: boolean}|null>}
   */
  async _mapLayerSource(context, dbdefs) {
    const id = (code) => Number(dbdefs?.dbconst?.(code)) || 0;
    const field = id('DT_DATA_SOURCE');
    let sourceId = field ? context.getValue?.(field) : null;
    if (Array.isArray(sourceId)) sourceId = sourceId[0];
    if (sourceId && typeof sourceId === 'object') sourceId = sourceId.id ?? sourceId.rec_ID ?? sourceId.value;
    const recordId = Number(sourceId) || 0;
    if (!recordId) return null;
    const payload = await this.options.apiClient.get('/records', { query: { q: `ids:${recordId}`, fields: '_all' } });
    const record = payload?.records?.[0];
    if (!record) return null;
    const rectypeId = Number(record.rec_RecTypeID) || 0;
    const queryField = id('DT_QUERY_STRING');
    const raw = rectypeId === id('RT_QUERY_SOURCE') && queryField ? record.details?.[queryField]?.[0] ?? null : null;
    const text = raw && typeof raw === 'object' ? raw.value ?? null : raw;
    return {
      recordId,
      rectypeId,
      query: text ? (parseJson(text) ?? text) : null,
      image: [id('RT_IMAGE_SOURCE'), id('RT_TILED_IMAGE_SOURCE')].filter(Boolean).includes(rectypeId)
    };
  }

  /**
   * Whether a record type (id or code name) is edited in the new editor: every known
   * type (plan 21 Phase 5; the legacy save steps that srv does not do are listed in
   * plan 21 §6a).
   */
  _usesNewEditor(recordType) {
    if (typeof recordType === 'string' && /^RT_/.test(recordType)) return true;
    return Number(recordType) > 0;
  }

  /** Local id of a record type given by id or code name. */
  /**
   * Owner and visibility of a new record: the remembered ones; Presentation sets and Generated reports are public
   * (27q3 review 4, 2026-11-25).
   *
   * @param {number} rectypeId
   * @returns {Promise<{owner: number, visibility: string, viewGroups: number[]}>}
   */
  async _addDefaults(rectypeId) {
    const access = loadRecordAddDefaults(await this._who());
    const dbdefs = await Promise.resolve(this.options.ensureDbDefs?.()).catch(() => null);
    const publicTypes = PUBLIC_RECORD_TYPES.map((code) => Number(dbdefs?.dbconst?.(code)) || 0);
    return publicTypes.includes(Number(rectypeId)) ? { ...access, visibility: 'public', viewGroups: [] } : access;
  }

  async _rectypeId(recordType) {
    if (typeof recordType === 'string' && /^RT_/.test(recordType)) {
      const dbdefs = await this.options.ensureDbDefs();
      return Number(dbdefs?.dbconst?.(recordType)) || 0;
    }
    return Number(recordType) || 0;
  }

  /** Record type of a record: given, or read from the server. */
  async _rectypeOf(recordId, recordType) {
    if (recordType != null && recordType !== '') return this._rectypeId(recordType);
    try {
      const payload = await this.options.apiClient.get(`/records/${recordId}`, { query: { fields: 'rec_RecTypeID' } });
      return Number(payload?.records?.[0]?.rec_RecTypeID) || 0;
    } catch {
      return 0;
    }
  }

  /**
   * Services of the inputs of an HEditForm in Explorer (pointer titles, vocabularies,
   * map extent, file links), as the record editor has them (plan 14a).
   *
   * @returns {Promise<{apiClient: object, dbdefs: object, selectExtent: Function|null, selectGeometry: Function|null, fileUrl: Function}>}
   */
  async formServices() {
    return {
      apiClient: this.options.apiClient,
      dbdefs: await this.options.ensureDbDefs(),
      selectExtent: this.options.selectExtent || null,
      selectGeometry: this.options.selectGeometry || null,
      editRecord: (id, options) => this.editRecord(id, { relation: options?.relation || null }),
      viewRecord: (id) => this.viewRecord(id),
      browseRecords: (options) => this.browseRecords(options),
      createRecordBrowser: (options) => this.createRecordBrowser(options),
      addRecord: (rectypeId) => this.addRecord(rectypeId),
      fileUrl: (file) => this._fileUrl(file),
      editFile: (id) => this.editFile(id),
      fileViewer: this.options.baseUrl ? { baseUrl: this.options.baseUrl, database: this.options.database || '' } : null
    };
  }

  /** @returns {Promise<{database: string, userId: number}>} Key of the remembered access of new records. */
  async _who() {
    const dbdefs = await this.options.ensureDbDefs();
    return { database: this.options.database || '', userId: Number(dbdefs?.currentUserId?.()) || 0 };
  }

  /** Remember the owner and visibility of a created record. */
  async _rememberAccess(record) {
    if (!record) return;
    saveRecordAddDefaults(await this._who(), {
      owner: Number(record.rec_OwnerUGrpID) || 0,
      visibility: record.rec_NonOwnerVisibility || 'viewable',
      viewGroups: (record.rec_NonOwnerVisibilityGroups || []).map(Number)
    });
  }

  /**
   * Browse records in the record manager (plan 21): pick records for a pointer field,
   * add new ones with the record editor. The manager is loaded on first use.
   *
   * @param {object} [options] HRecordManager options: `recordTypes`, `selectMode`
   *        (`select` default, `select_multi`, `manager`, `relations` with `relations: {store}`, plan 24),
   *        `allowAddition`, `query`, `title`.
   * @returns {Promise<number[]|null|{changed: boolean}>} Selected record ids, or null when cancelled;
   *          `{changed}` in relations mode.
   */
  async browseRecords(options = {}) {
    const { openRecordManager } = await import('#shared/widgets/record-manager/openRecordManager.js');
    return openRecordManager(await this._managerOptions(options));
  }

  /**
   * The record manager of one field, kept between its Browse clicks (2026-11-03): `open()` shows it again with its
   * filter and page; the field or input calls `destroy()` when it is destroyed (the edit form closes).
   *
   * @param {object} [options] As browseRecords (select modes).
   * @returns {{open: () => Promise<number[]|null>, destroy: () => Promise<void>}}
   */
  createRecordBrowser(options = {}) {
    let session = null;
    let destroyed = false;
    return {
      open: async () => {
        if (destroyed) return null;
        if (!session) {
          const { createRecordManagerSession } = await import('#shared/widgets/record-manager/openRecordManager.js');
          const managerOptions = await this._managerOptions(options);
          if (destroyed) return null;
          session = createRecordManagerSession(managerOptions);
        }
        return session.open();
      },
      destroy: async () => {
        destroyed = true;
        await session?.destroy();
        session = null;
      }
    };
  }

  /**
   * Services of one field in a form outside the record editor (Record field of the CMS designer, plan 27e §22): the same
   * as the editor gets.
   *
   * @returns {Promise<{richText: object, fileUrl: Function, editFile: Function, fileViewer: object|null}>}
   */
  async fieldServices() {
    const dbdefs = await this.options.ensureDbDefs();
    return {
      richText: {
        baseUrl: this.options.baseUrl || '',
        insertMedia: () => this._insertMedia(dbdefs),
        insertRecordLink: (text) => this._insertRecordLink(text)
      },
      fileUrl: (file) => this._fileUrl(file),
      editFile: (id) => this.editFile(id),
      fileViewer: this.options.baseUrl ? { baseUrl: this.options.baseUrl, database: this.options.database || '' } : null
    };
  }

  /** HRecordManager options of browseRecords / createRecordBrowser: the services of the host. */
  async _managerOptions({ parentContext = null, ...options } = {}) {
    const dbdefs = await this.options.ensureDbDefs();
    // a child field of a record (HRecordEditor, plan 26): its Add record makes a child of that record (2026-11-20); a
    // function, read when a record is added
    const childOf = () => (typeof parentContext === 'function' ? parentContext() : parentContext) || null;
    // registered files (/files, plan 20): edited with editFile, added by Upload / Tile stack / URL
    const fileType = Number(dbdefs?.dbconst?.('RT_REGISTERED_FILE')) || 0;
    const types = (options.recordTypes || []).map(Number).filter((id) => id > 0);
    const files = fileType > 0 && types.length > 0 && types.every((id) => id === fileType);
    return {
      selectMode: 'select',
      ...options,
      ...(files && this.options.isLoggedIn() ? { addActions: this._fileAddActions(dbdefs) } : {}),
      apiClient: this.options.apiClient,
      dbdefs,
      addRecord: (rectypeId) => this.addRecord(rectypeId, { parentContext: childOf() }),
      // null = any type (the Add record dialog)
      canAddRecordType: (rectypeId) => (rectypeId == null ? this.options.isLoggedIn() : this.canEditRecordType(rectypeId)),
      // a relationship record of the relations mode keeps its field's constraints (plan 24)
      editRecord: files ? (id) => this.editFile(id) : (id, edit) => this.editRecord(id, { relation: edit?.relation || null }),
      viewRecord: files ? null : (id) => this.viewRecord(id),
      baseUrl: this.options.baseUrl || '',
      database: this.options.database || ''
    };
  }

  /**
   * The registered files of the database in the record manager (Explorer's "Manage registered
   * files", plan 20 §10.12): upload, register a URL, edit the details of a file.
   *
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageFiles() {
    const dbdefs = await this.options.ensureDbDefs();
    const fileType = Number(dbdefs?.dbconst?.('RT_REGISTERED_FILE')) || 0;
    if (!(fileType > 0)) throw new Error($HR('This database has no record type for registered files'));
    await this.browseRecords({ selectMode: 'manager', recordTypes: [fileType], title: $HR('Registered files') });
  }

  /**
   * The Query Source manager (plan 21a): the record manager of RT_QUERY_SOURCE with its built-in filter
   * (name, owner, parameterized, geo, time, expansion rules), Sort and Show owners; on each row the Filter
   * Builder at once (fa-sliders), the full record editor (pen) and delete.
   *
   * @param {{onChanged?: Function}} [options] `onChanged`: called after a save or delete (the host reloads its lists).
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageQuerySources({ onChanged = null } = {}) {
    const dbdefs = await this.options.ensureDbDefs();
    const rectypeId = Number(dbdefs?.dbconst?.('RT_QUERY_SOURCE')) || 0;
    if (!(rectypeId > 0)) throw new Error($HR('Query Sources are not defined in this database'));
    const changed = () => {
      try {
        onChanged?.();
      } catch (error) {
        console.warn('Query Source lists could not be reloaded', error);
      }
    };
    const canEdit = this.canEditRecordType(rectypeId);
    const options = await this._managerOptions({ selectMode: 'manager', recordTypes: [rectypeId], title: $HR('Query Sources') });
    const { openRecordManager } = await import('#shared/widgets/record-manager/openRecordManager.js');
    await openRecordManager({
      ...options,
      allowAddition: canEdit,
      // the same nativeControls as the file manager: Sort and Show owners
      listOptions: { controls: { sort: true, showOwner: true } },
      recordTools: canEdit ? (record, list) => this._querySourceTools(record, dbdefs, async () => {
        await list.reload();
        changed();
      }) : undefined,
      // a save in the record editor is reported by onSaved (the host reloads its lists)
      editRecord: canEdit ? (id) => this.editRecord(id, { recordType: rectypeId }) : undefined,
      deleteRecord: canEdit ? async (id) => {
        const deleted = await this._deleteQuerySource(id);
        if (deleted) changed();
        return deleted;
      } : undefined
    });
  }

  /**
   * The Workspace manager (plan 21b): the Presentation sets of kind workspace, as the Query Source manager. The pen,
   * a double click and Add open the Workspace editor; Properties the record (owner and visibility).
   *
   * @param {object} options
   * @param {(id: number) => Promise<number|null>} options.editWorkspace The Workspace editor (0: a new one); the id saved.
   * @param {Function} [options.onChanged] After Properties or a delete.
   * @returns {Promise<void>} Resolved when the manager closes.
   */
  async manageWorkspaces({ editWorkspace, onChanged = null }) {
    const dbdefs = await this.options.ensureDbDefs();
    if (!hasWorkspaces(dbdefs)) throw new Error($HR('Workspaces are not defined in this database'));
    const ids = workspaceIds(dbdefs);
    const canEdit = this.canEditRecordType(ids.rectype);
    const edit = async (id) => {
      const recordId = await editWorkspace(Number(id) || 0);
      return { saved: Boolean(recordId), recordId };
    };
    const options = await this._managerOptions({ selectMode: 'manager', recordTypes: [ids.rectype], title: $HR('Workspaces') });
    const { openRecordManager } = await import('#shared/widgets/record-manager/openRecordManager.js');
    await openRecordManager({
      ...options,
      baseQuery: [{ [`f:${ids.type}`]: String(ids.term) }],
      filter: workspaceFilter(),
      allowAddition: canEdit,
      listOptions: { controls: { sort: true, showOwner: true } },
      addRecord: canEdit ? () => edit(0) : undefined,
      editRecord: canEdit ? edit : undefined,
      recordTools: canEdit ? (record, list) => managerRowTool('fa-list-check', 'Name, owner and visibility of the workspace', async () => {
        const result = await this.editRecord(Number(record?.rec_ID), { recordType: ids.rectype });
        if (!result?.saved) return;
        await list.reload();
        onChanged?.();
      }) : undefined,
      deleteRecord: canEdit ? async (id) => {
        const deleted = await this._deleteWorkspace(id);
        if (deleted) onChanged?.();
        return deleted;
      } : undefined
    });
  }

  /** @private Delete a workspace after a question; one used by website pages is refused by the server. */
  async _deleteWorkspace(id) {
    const { askChoice } = await import('#shared/ui/askChoice.js');
    const answer = await askChoice('Delete this workspace? Its Query Sources are not deleted.', $HR('Delete'), [['delete', $HR('Delete')]]);
    if (answer !== 'delete') return false;
    try {
      // the URL of the entity: its hook checks the website pages
      await this.options.apiClient.request(`/presentation/${Number(id)}`, { method: 'DELETE' });
    } catch (error) {
      const pages = Number(error?.payload?.details?.pages ?? error?.payload?.pages) || 0;
      HMsg.showMsgErr?.(pages ? `${$HR('The workspace is used by website pages and can not be deleted')} (${pages})`
        : error?.payload?.message || error?.message || String(error));
      return false;
    }
    HMsg.showMsgFlash?.($HR('Deleted'), { showDelay: 1500 });
    return true;
  }

  /**
   * Row tool of the Query Source manager: the Filter Builder at once (plan 21a); the query and the filter
   * form are written by PATCH, the other fields stay as they are.
   *
   * @param {object} record List record (`rec_ID`).
   * @param {object} dbdefs HDbDefs.
   * @param {Function} saved Called after a save.
   * @returns {HTMLElement}
   */
  _querySourceTools(record, dbdefs, saved) {
    const id = Number(record?.rec_ID) || 0;
    return managerRowTool('fa-sliders', 'Open the Filter Builder', async () => {
      if (await this._editQuerySourceQuery(id, dbdefs)) await saved();
    });
  }

  /**
   * Edit the query and filter form of a Query Source in the Filter Builder and save them (PATCH).
   *
   * @param {number} id Record id.
   * @param {object} dbdefs HDbDefs.
   * @returns {Promise<boolean>} True when saved.
   */
  async _editQuerySourceQuery(id, dbdefs) {
    if (!(id > 0) || typeof this.options.editQuery !== 'function') return false;
    const query = Number(dbdefs?.dbconst?.('DT_QUERY_STRING')) || 0;
    const form = Number(dbdefs?.dbconst?.('DT_FILTER_FORM')) || 0;
    if (!(query > 0)) return false;
    const { record } = await this.client.load(id);
    if (!record) throw new Error($HR('The record does not exist or you cannot see it'));
    const first = (field) => {
      const values = record.details?.[field] ?? record.details?.[String(field)];
      const value = Array.isArray(values) ? values[0] : values;
      return value && typeof value === 'object' ? value.value ?? null : value ?? null;
    };
    const queryText = first(query);
    const definition = await this.options.editQuery(parseJson(queryText) ?? queryText ?? [],
      form > 0 ? parseJson(first(form)) : null, { allowParameters: form > 0 });
    if (!definition) return false;
    const details = { [query]: [JSON.stringify(definition.query ?? [])] };
    if (form > 0) details[form] = definition.filterForm ? [JSON.stringify(definition.filterForm)] : [];
    await this.client.patch(id, { details }, { fields: 'rec_ID' });
    HMsg.showMsgFlash?.($HR('Saved'), { showDelay: 1500 });
    return true;
  }

  /**
   * Delete a Query Source after a question; a source that other records refer to (pages, presentations)
   * is deleted only when the user agrees to remove those references too.
   *
   * @param {number|string} recordId Record id.
   * @returns {Promise<boolean>} True when deleted.
   */
  async _deleteQuerySource(recordId) {
    const id = Number(recordId) || 0;
    if (!(id > 0)) return false;
    const { askChoice } = await import('#shared/ui/askChoice.js');
    const answer = await askChoice($HR('Delete this Query Source?'), $HR('Delete'), [['delete', $HR('Delete')]]);
    if (answer !== 'delete') return false;
    try {
      await this.client.remove(id);
    } catch (error) {
      if (!error?.hasReferences) throw error;
      const count = (value) => (Array.isArray(value) ? value.length : Number(value) || 0);
      const total = count(error.references?.pointers) + count(error.references?.relationships);
      const again = await askChoice(`${$HR('Other records refer to this Query Source')} (${total}). `
        + $HR('Delete it and remove these references?'), $HR('Delete'), [['delete', $HR('Delete')]]);
      if (again !== 'delete') return false;
      await this.client.remove(id, { force: true });
    }
    HMsg.showMsgFlash?.($HR('Deleted'), { showDelay: 1500 });
    return true;
  }

  /** Media item of a registered file (record of /files): as in Record View. */
  _filePreview(record, dbdefs, fileUrls) {
    const key = String(record?.rec_Hash || '');
    if (!key) return null;
    const { originalName } = systemFieldIds('file', dbdefs);
    const first = (id) => {
      const value = id ? record.details?.[String(id)]?.[0] : null;
      return value && typeof value === 'object' ? value.value ?? '' : value ?? '';
    };
    // the server derives the MIME type from the file type (extension), 2026-10-27
    const mimeType = registeredFileType(record, dbdefs).startsWith('iiif') ? 'application/json' : String(record.fxm_MimeType || '');
    return buildFileMediaItem({
      ulf_ObfuscatedFileID: key,
      ulf_OrigFileName: String(first(originalName) || ''),
      ulf_ExternalFileReference: record.rec_URL || null,
      ulf_Caption: String(record.rec_Title || ''),
      fxm_MimeType: mimeType
    }, { urls: fileUrls });
  }

  /**
   * "Media" of the HTML editor (plan 25): a registered file from the record manager and an
   * optional caption; its HTML as the legacy editor inserts it (mediaTag.js).
   *
   * @returns {Promise<string|null>} HTML, or null when cancelled.
   */
  async _insertMedia(dbdefs) {
    const fileType = Number(dbdefs?.dbconst?.('RT_REGISTERED_FILE')) || 0;
    if (!(fileType > 0)) throw new Error($HR('This database has no record type for registered files'));
    const ids = await this.browseRecords({ recordTypes: [fileType], selectMode: 'select', title: $HR('Select media') });
    if (!ids?.length) return null;
    const { record } = await this.fileClient.load(ids[0]);
    if (!record) return null;
    const { originalName } = systemFieldIds('file', dbdefs);
    const first = (id) => {
      const value = id ? record.details?.[String(id)]?.[0] : null;
      return value && typeof value === 'object' ? value.trm_Label ?? value.value ?? '' : value ?? '';
    };
    // the server derives the MIME type from the file type (extension), 2026-10-27
    const mimeType = String(record.fxm_MimeType || '');
    const local = registeredFileType(record, dbdefs) === 'local' || registeredFileType(record, dbdefs) === 'tiled';
    const caption = await this._askCaption();
    if (caption === null) return null;
    return mediaTag({
      key: local ? String(record.rec_Hash || '') : '',
      url: local ? '' : String(record.rec_URL || ''),
      mime: mimeType,
      name: String(first(originalName) || record.rec_Title || ''),
      caption
    }, { database: this.options.database || '' });
  }

  /** The caption of inserted media (empty: none); null when cancelled. */
  async _askCaption() {
    const { openEditFormDialog } = await import('#shared/widgets/edit-form/editFormDialog.js');
    const result = await openEditFormDialog({
      title: $HR('Insert media'),
      form: { localized: false, groups: [{ id: 'media', type: 'group', children: [
        { name: 'caption', type: 'freetext', label: 'Caption', help: 'Optional: shown below the media', width: 40 }
      ] }] },
      values: { caption: '' },
      okLabel: 'Insert media'
    });
    if (!result) return null;
    return String(result.caption ?? '').trim();
  }

  /**
   * "Record" of the HTML editor (plan 25): a link to a record chosen in the record manager,
   * stored as legacy (`href="123"`, opened by the record view); its text is the selected text
   * or the record title.
   *
   * @param {string} text Selected text.
   * @returns {Promise<string|null>} HTML, or null when cancelled.
   */
  async _insertRecordLink(text) {
    const ids = await this.browseRecords({ selectMode: 'select', title: $HR('Link to a record') });
    const id = Number(ids?.[0]) || 0;
    if (!(id > 0)) return null;
    let label = String(text ?? '').trim();
    if (!label) {
      const response = await this.options.apiClient.get('/records', { query: { q: `ids:${id}`, fields: 'rec_Title' } });
      label = String(response?.records?.[0]?.rec_Title ?? '').replace(/<[^>]*>/g, '') || `#${id}`;
    }
    const escaped = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<a href="${id}" target="_blank">${escaped}</a>`;
  }

  /** Add buttons of the registered files' record manager (fileRegistration.js). */
  _fileAddActions(dbdefs) {
    const register = async (kind) => {
      const { registerNewFile } = await import('#shared/widgets/form/inputs/fileRegistration.js');
      return registerNewFile(kind, { apiClient: this.options.apiClient, dbdefs });
    };
    return [
      { id: 'upload', icon: 'fa-upload', label: 'Upload and register a new file', run: () => register('upload') },
      {
        id: 'url', icon: 'fa-link', label: 'Register an external resource (URL)', run: () => register('url'),
        title: 'A file on the web, a YouTube / Vimeo / SoundCloud page, or a IIIF manifest or image service'
      },
      {
        id: 'tiled', icon: 'fa-table-cells', label: 'Upload a tile stack', run: () => register('tiled'),
        title: 'Map tiles of an image: a zip file of {z}/{x}/{y} tiles, or an MBTiles file'
      }
    ];
  }

  /**
   * Show a record in a dialog with the built-in record renderer (View button of
   * pointer fields: the Record view pane is behind the editor dialog).
   *
   * @param {number|string} recordId Record id.
   * @returns {void}
   */
  viewRecord(recordId) {
    const recId = Number(recordId);
    if (!(recId > 0)) return;
    this._recordViewLoader ??= RecordViewLoader.create({
      apiClient: this.options.apiClient, language: this.options.language, limits: this.options.recordLimits || null
    });
    const content = new RecordPopupContent({
      recordViewLoader: this._recordViewLoader,
      baseUrl: this.options.baseUrl || null,
      database: this.options.database || null,
      canEditRecords: () => false,
      limits: this.options.recordLimits || null
    });
    const dialogId = `h-record-view-dialog-${++dialogCount}`;
    const dialog = HMsg.showMsgDlg(content.element, {
      dialogId,
      title: $HR('Record'),
      buttons: [{ label: $HR('Close'), class: 'h-btn', onClick: () => HMsg.closeMsgDlg(dialogId) }]
    });
    if (dialog) dialog.style.width = 'min(680px, calc(100vw - 24px))';
    dialog?.addEventListener('close', () => content.cancel(), { once: true });
    content.showRecord({ id: recId }, 'builtin', { full: true });
  }

  /**
   * Show a Query Source helper in its dialog (tests replace this method).
   *
   * @private
   * @param {string} title Dialog title.
   * @param {object} editor Helper widget.
   * @param {() => *} getResult Reads the result on Apply.
   * @returns {Promise<*>} The result, or null on Cancel.
   */
  _openHelper(title, editor, getResult) {
    return showHelperDialog(title, editor, getResult);
  }

  /** Link to view an uploaded file (`/api/{db}/files/{key}/asset`, plan 34). */
  _fileUrl(file) {
    const obfuscated = String(file?.ulf_ObfuscatedFileID || '').replace(/[^a-z0-9]/gi, '');
    if (!obfuscated) return file?.ulf_ExternalFileReference || '';
    const base = String(this.options.baseUrl || '').replace(/\?$/, '');
    if (!base) return '';
    return fileMediaUrls(base, this.options.database || '').file(obfuscated);
  }
}

/** @returns {string[]} The values of a list special field (one per line). */
export function listValues(text) {
  return String(text ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

/** @returns {*} Parsed JSON, or null when the text is not JSON. */
export function parseJson(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value;
  const text = value.trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** @returns {Array} The value as an array. */
function asArray(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

/** Filter form in words: its inputs. */
export function describeFilterForm(form) {
  if (!form || typeof form !== 'object') return '';
  const groups = Array.isArray(form.groups) ? form.groups : [];
  const inputs = groups.flatMap((group) => group?.children || []);
  const labels = inputs.map((input) => input?.label).filter(Boolean);
  const count = `${inputs.length} ${inputs.length === 1 ? $HR('input') : $HR('inputs')}`;
  return labels.length ? `${count}: ${labels.join(', ')}` : count;
}

/** Expansion rules in words: their names. */
export function describeRules(rules, dbdefs) {
  const list = asArray(rules);
  if (!list.length) return '';
  const names = list.map((rule) => {
    if (rule?.name) return rule.name;
    try {
      return describeExpansionRule(rule, dbdefs)?.name || '';
    } catch {
      return '';
    }
  }).filter(Boolean);
  return names.length ? names.join('; ') : `${list.length} ${$HR('rules')}`;
}

/** Column fields in words: their number. */
export function describeColumns(columns) {
  if (Array.isArray(columns)) return `${columns.length} ${$HR('columns')}`;
  if (columns && typeof columns === 'object') {
    const list = columns.fields || columns.columns;
    if (Array.isArray(list)) return `${list.length} ${$HR('columns')}`;
  }
  return '';
}

/** Symbology in words: colours, icon, thematic maps. */
export function describeSymbology(symbology) {
  if (!symbology || typeof symbology !== 'object') return '';
  const symbol = symbology.symbol && typeof symbology.symbol === 'object' ? symbology.symbol : symbology;
  const parts = [];
  if (symbol.color) parts.push(`${$HR('line')} ${symbol.color}`);
  if (symbol.fillColor) parts.push(`${$HR('fill')} ${symbol.fillColor}`);
  if (symbol.iconType || symbol.iconUrl) parts.push(`${$HR('icon')} ${symbol.iconType || ''}`.trim());
  const thematic = Array.isArray(symbology.thematic) ? symbology.thematic.length : 0;
  if (thematic) parts.push(`${thematic} ${$HR('thematic maps')}`);
  return parts.join(', ') || $HR('Symbology defined');
}

/**
 * A tool button of a row of a record manager.
 *
 * @param {string} icon Font Awesome class.
 * @param {string} title Tooltip.
 * @param {() => Promise<*>} run
 * @returns {HTMLElement}
 */
function managerRowTool(icon, title, run) {
  const box = document.createElement('span');
  box.className = 'h-record-manager-row-tools';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'heurist-icon-button';
  button.title = $HR(title);
  button.setAttribute('aria-label', button.title);
  button.innerHTML = `<span class="fa-solid ${icon}" aria-hidden="true"></span>`;
  // not the selection of the row
  button.addEventListener('dblclick', (event) => event.stopPropagation());
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    run().catch((error) => HMsg.showMsgErr?.(error?.message || String(error)));
  });
  box.append(button);
  return box;
}
