/**
 * @file HRecordEditor.js
 * @brief Record editor of the new write API (plan 14 §6): ownership, the fields
 *        of the record type in groups (tabs, accordion or plain groups, as set by
 *        the separators of the record structure), save with the server's issues.
 *        The fields are an HEditForm (plan 14a) of the record structure.
 *
 * For now it edits the system record types of writableRecordTypes.js (query
 * sources, map documents and layers, reports, website pages); other records
 * keep the host's record editor. Usage:
 *
 *   const editor = new HRecordEditor().attach(host, { apiClient, dbdefs, recordId });
 *   await editor.open();               // loads the record and its structure, renders
 *   host.addEventListener('h-record-editor-saved', (event) => ...);
 *
 * Events on the container: `h-record-editor-saved` {record, issues, created},
 * `h-record-editor-close` {saved}, `h-record-editor-change` {dirty}. With `onNew` the footer has New:
 * the host replaces the editor with one of a new record (unsaved changes are saved first if wanted).
 * With `pageIds` the footer steps through the records of the list page; with `duplicate`, Dupe copies
 * the record and opens the copy. A record the user may not change is shown read only (2026-10-27).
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

import { HBaseWidget } from '../HBaseWidget.js';
import { HEditForm } from '../edit-form/HEditForm.js';
import { HRecordAccess, describeAccess, ownerChoices } from '../record-access/HRecordAccess.js';
import { accessFormState, accessHeader } from '../../data/recordAccess.js';
import { UserGroupSource } from '../../data/valueSources/localSources.js';
import { RecordEditClient, RecordEditError } from '../../data/RecordEditClient.js';
import { recordEntityPath } from '../../data/recordDomains.js';
import { assignParent, loadParents, parentCandidate } from '../../data/parentRecords.js';
import { childCreationChoice, chooseParentField } from './parentDialogs.js';
import { RecordStructureProvider } from '../../recordview/RecordStructureProvider.js';
import { buildRecordBody, defaultFieldValues, recordFieldValues } from '../../data/recordEditValues.js';
import { multilangFieldIds } from '../../data/writableRecordTypes.js';
import { allowsStoredCode, isStoredCodeField } from '../../data/storedTextPolicy.js';
import { nonStandardGroup, relationRecordStructure, reportRecordStructure, reverseRelmarkerGroup, splitLargeGroups, structureFields } from '../../data/recordEditStructure.js';
import { loadRelationship, loadRelmarkerStates, relationFits, relationshipBody } from '../../data/relmarkerRelations.js';
import { RecordRelationStore } from '../../data/relationStores.js';
import { HCardinalLayout } from '../layout/HCardinalLayout.js';
import { recordTypeIconUrl } from '../record-list/recordAdminInfo.js';
import { FIND_THRESHOLD, HStructureTree } from '../structure-tree/HStructureTree.js';
import { HTagSelector } from '../tags/HTagSelector.js';
import { HRecordPrivate } from '../user-data/HRecordPrivate.js';
import { TagClient } from '../../data/TagClient.js';
import { RecordRelationsProvider } from '../../recordview/RecordRelationsProvider.js';
import { buildLinkedFromSection, buildLinksRow, linkEditButton } from '../../recordview/RecordViewRenderer.js';
import { normalizeRecordLimits } from '../../recordview/recordLimits.js';
import { normalizeRecordEditorSettings } from '../../data/recordEditorSettings.js';
import { HMsg } from '../../ui/HMsg.js';
import { $HR } from '../../ui/i18n/HResource.js';
import { fillLoading, loadingIndicator } from '../../ui/loadingIndicator.js';
import './HRecordEditor.css';

/** Header fields of the server issues, shown in the ownership pane. */
const HEADER_FIELDS = new Set(['rec_OwnerUGrpID', 'rec_NonOwnerVisibility', 'rec_NonOwnerVisibilityGroups', 'rec_EditGroups']);

/** Milliseconds an info or warning message is shown. */
const MESSAGE_DELAY = 4000;

/** Ids of the Record summary sections (option `summarySections`) by their titles. */
const SUMMARY_SECTION_IDS = Object.freeze({
  Admin: 'admin', Private: 'private', Tags: 'tags', 'Linked records': 'linked', Scratchpad: 'scratchpad'
});

/** Editor of one record. */
export class HRecordEditor extends HBaseWidget {
  /**
   * @param {HTMLElement} container Editor host.
   * @param {object} options
   * @param {object} options.apiClient HeuristApiClient.
   * @param {object} options.dbdefs HDbDefs (record type names, vocabularies, users and groups, dbconst).
   * @param {number|string} [options.recordId] Record to edit.
   * @param {number|string} [options.rectypeId] Record type of a new record (no recordId).
   * @param {{owner?: number, visibility?: string, viewGroups?: number[]}} [options.access] Owner and
   *        visibility of a new record (the remembered ones, plan 21); default: current user, viewable.
   * @param {object} [options.client] RecordEditClient (default: one over apiClient).
   * @param {object} [options.structureProvider] RecordStructureProvider (shared cache).
   * @param {string[]} [options.languages] Language codes offered for translations.
   * @param {object} [options.translator] Machine translation of values (TranslationClient, plan 25).
   * @param {object} [options.richText] HTML / code editors of blocktext fields (HInputText, plan 25): `baseUrl`,
   *        `insertMedia()` (Media button), `insertRecordLink(text)` (Record button).
   * @param {object} [options.settings] Settings of the configuration (recordEditorSettings.js, plan 25): start
   *        values of "Show help" / "Show optional" of the Structure pane, the reverse relationships and
   *        non-standard fields groups, the HTML editor at once. Without them "Show help" is remembered.
   * @param {Function} [options.selectExtent] Map extent picker of geo fields.
   * @param {Function} [options.selectGeometry] Map drawing of geo fields: `(wkt) → Promise<{type, wkt}|null>`.
   * @param {Function} [options.editRecord] Edit button of pointer fields: `(id, options) → Promise<{saved, record}>`
   *        (a relmarker field passes `{relation}`, see `relation` below).
   * @param {Function} [options.viewRecord] View button of pointer fields: `(id)`.
   * @param {{vocabulary?: number, targetTypes?: number[], reverse?: boolean}} [options.relation] A relationship
   *        record (RT_RELATION) opened from a relmarker field: its vocabulary and the allowed types of the other
   *        record; without it relation type, source and target are read only (`relationRecordStructure`).
   * @param {Function} [options.browseRecords] Browse of pointer fields (record manager, plan 21): `(options) → Promise<number[]|null>`.
   * @param {Function} [options.createRecordBrowser] The record manager kept per field: `(options) → {open, destroy}`
   *        (RecordEditorHost.createRecordBrowser); without it browseRecords.
   * @param {Function} [options.addRecord] Add of pointer fields: `(rectypeId, parentContext?) → Promise<{saved, recordId}>`.
   * @param {{recordId:number, rectypeId:number, fieldId:number, title?:string}} [options.parentContext]
   *        Creation from a parent's resource input; that input owns the forward write, so do not prompt or write twice.
   * @param {Object<number, *>} [options.values] First values of a new record, by field id.
   * @param {Object<number, *>} [options.changes] Values put into a saved record when it is loaded, by field id
   *        (only those that differ from the stored value, so the record is changed only by them): the Update
   *        of Explorer's Query Source editor puts the current filter into the Quick editor (2026-12-14).
   * @param {number|string} [options.focusField] Field (id or name) focused when the form is shown.
   * @param {boolean} [options.selectFocused] Select the value of that field, so that typing replaces it.
   * @param {Function} [options.fileUrl] Link to view a file of a file field.
   * @param {Function} [options.editFile] Edit button of file fields (host file editor): `(id) → Promise<{saved, record}>`.
   * @param {{baseUrl: string, database: string}} [options.fileViewer] File fields: show the file below the input.
   * @param {Object<number, object>} [options.specialEditors] Special fields by field id: `{json, describe, edit}`
   *        (see HEditField); `describe` and `edit` get `{field, record, getValue(dty), setValue(dty, value)}`.
   * @param {function(object, object|null): Promise<object>} [options.prepareStructure] Changes the edit structure of
   *        the record before the form is made: `(structure, record)`; returns a copy (the structure is cached).
   * @param {(editor: HRecordEditor) => void} [options.onFormReady] The form was made (again after a change of the record).
   * @param {Function} [options.onSaved] Called after a save with `{record, issues, created}`.
   * @param {Function} [options.onClose] Called when the editor asks to close, with `{saved}`.
   * @param {Function} [options.onNew] New button of the footer: `({rectypeId, access, saved})`, called after the
   *        unsaved changes were saved or dropped; the host opens a new record of the same type, with the owner and
   *        visibility of this one (`access`: {owner, visibility, viewGroups}; an owner the user could not choose:
   *        the current user), in place of this one (no dialog).
   * @param {number[]} [options.pageIds] Ordered record ids of the list page the record was opened from:
   *        the footer steps through them (this editor loads the other record).
   * @param {boolean} [options.duplicate] Dupe button of the footer: copy a saved record and open the copy.
   * @param {Array<{label: string, title?: string, run: function(HRecordEditor, HTMLElement): void}>} [options.footerActions]
   *        Buttons of the host on the left of the footer, after New (the Quick editor's *Full editor*, plan 21a).
   * @param {boolean} [options.readOnly] Display only.
   * @param {'inline'|'above'|'auto'} [options.labelPos='auto'] Labels beside or above the inputs
   *        (auto: beside when the form is wide enough), see formLayout.js.
   * @param {'flow'|'stack'} [options.inputPos='stack'] One field per line, or side by side.
   * @param {boolean} [options.summary=true] The Record summary pane on the right.
   * @param {string[]} [options.summarySections] Sections of the Record summary (default all): 'admin',
   *        'private', 'tags', 'linked', 'scratchpad' (a registered file: admin and linked, plan 20 §10.11).
   * @param {boolean} [options.structurePane=true] The Structure pane on the left.
   * @param {Function} [options.structure] `(record, dbdefs) → structure`: a hard-coded structure instead of
   *        `/rst` (registered files, plan 20 §10.11), made again from the saved record after each save.
   *        Its named fields that are not record details: `header` (a record header such as rec_URL),
   *        `transient` (shown, not sent; `value`), `upload` (the token of a new content, sent as `upload`).
   * @param {Function} [options.preview] `(record) → HTMLElement|null`: shown below the form, made again after
   *        each save (a registered file: its thumbnail or player and links, plan 20 §10.12).
   * @param {Function} [options.linkedRecords] `(record) → Promise<{records, total}>`: the Linked records
   *        of the summary as a list of records (`rec_ID`, `rec_Title`, `rec_RecTypeID`) instead of the
   *        relationships and links of the record.
   * @param {Function} [options.onOpenRecord] Called with a record id: a linked record of the summary.
   * @param {Function} [options.onManageTags] Opens the tag manager ("Manage tags" of the Tags panel).
   * @param {object} [options.limits] Limits of the built-in record view (`recordLimits.js`, plan 23): a
   *        group with more than `fields` fields gets collapsed parts, a field shows the inputs of its first
   *        `values` values, the summary's Linked records show `links` records per row.
   * @returns {HRecordEditor} This editor.
   */
  attach(container, options = {}) {
    super.attach(container, options);
    if (!options.apiClient) throw new TypeError('HRecordEditor requires an API client');
    this.client = options.client || new RecordEditClient({
      apiClient: options.apiClient,
      entityPath: (rectypeId) => recordEntityPath(options.dbdefs, rectypeId)
    });
    this.structureProvider = options.structureProvider || new RecordStructureProvider({ apiClient: options.apiClient });
    this.dbdefs = options.dbdefs || null;
    this.record = null;
    this.structure = null;
    this.editForm = null;
    this._saved = false;
    return this;
  }

  /** @returns {number} Record type of the record. */
  get rectypeId() {
    return Number(this.record?.rec_RecTypeID ?? this.options.rectypeId) || 0;
  }

  /** @returns {boolean} Whether the record is not saved yet. */
  get isNew() {
    return !(Number(this.record?.rec_ID) > 0);
  }

  /**
   * Put the first values of a new record (`options.values`, by field id) into the form, or the
   * changes of a saved one (`options.changes`, only values that differ from the stored ones).
   *
   * @returns {Promise<void>}
   */
  async _setFirstValues() {
    if (!this.editForm) return;
    if (this.isNew) {
      for (const [field, value] of Object.entries(this.options.values || {})) await this.editForm.setValue(field, value);
    } else {
      for (const [field, value] of Object.entries(this.options.changes || {})) {
        if (!this.editForm.getField(field)) continue;
        if (sameFieldValue(this.editForm.getValue(field), value)) continue;
        await this.editForm.setValue(field, value);
      }
    }
    // changes given by the host can be saved at once (Save was disabled, 2026-12-14)
    this._syncButtons();
    const focus = this.options.focusField;
    if (focus !== undefined && focus !== null && focus !== '') {
      this.editForm.revealField?.(String(focus));
      this.editForm.getFieldWidget(String(focus))?.focus({ select: this.options.selectFocused === true });
    }
  }

  /**
   * @returns {boolean} Whether the user may change the record: the server gives `rec_EditGroups`
   *          only with the records the user may change (plan 14); a new record always.
   */
  get canEdit() {
    return this.isNew || Array.isArray(this.record?.rec_EditGroups);
  }

  /** @returns {boolean} Whether the fields cannot be changed (option `readOnly`, or no rights). */
  get _readOnly() {
    return Boolean(this.options.readOnly) || !this.canEdit;
  }

  /**
   * Load the record (or prepare a new one) and its structure, then render.
   *
   * @param {{signal?: AbortSignal}} [options]
   * @returns {Promise<HRecordEditor>} This editor.
   * @throws {Error} When the record cannot be loaded or is not visible.
   */
  async open({ signal } = {}) {
    if (!this.container) throw new Error('HRecordEditor must be attached before open');
    this._renderLoading();
    // names of other users (Admin panel, owner list) are loaded on first use (2026-10-27)
    const users = Promise.resolve(this.dbdefs?.ensureUserGroups?.(['users'])).catch(() => null);
    const recordId = Number(this.options.recordId) || 0;
    if (recordId > 0) {
      // a record of the page is loaded before the current one is removed (openRecord)
      const preloaded = Number(this._preloaded?.rec_ID) === recordId ? this._preloaded : null;
      this._preloaded = null;
      const record = preloaded || (await this.client.load(recordId, { signal, recordType: this.options.rectypeId })).record;
      if (!record) throw new Error($HR('The record does not exist or you cannot see it'));
      this.record = record;
    } else if (!(Number(this.options.rectypeId) > 0)) {
      throw new TypeError('HRecordEditor needs recordId or rectypeId');
    }
    const rty = this.rectypeId;
    if (typeof this.options.structure === 'function') {
      // a hard-coded structure (registered files): no reverse or non-standard groups
      this.structure = await this.options.structure(this.record, this.dbdefs);
      await users;
      this.render();
      // first values of a new record here too (the Quick editor of a Query Source, 2026-12-14)
      await this._setFirstValues();
      return this;
    }
    // a relationship record: constraints of the relmarker field it was opened from (2026-10-22)
    const structure = reportRecordStructure(relationRecordStructure(await this.structureProvider.editStructure(rty, {
      signal, dbdefs: this.dbdefs, multilangIds: multilangFieldIds(this.dbdefs, rty)
    }), this.dbdefs, this.options.relation || null), this.dbdefs, Number(this.options.recordId) || 0);
    // relationships of other record types' relmarker fields that target this type (plan 22),
    // then the values of fields the structure does not have: last groups (a copy: the structure is cached)
    // both groups can be switched off in the configuration (plan 25); the values of non-standard
    // fields are kept and saved as they are (buildRecordBody)
    const settings = this._settings();
    const reverse = settings.reverseRelations ? reverseRelmarkerGroup(rty, this.dbdefs, $HR('Relationships from other records')) : null;
    const extra = settings.nonStandardFields ? nonStandardGroup(this.record, structure, this.dbdefs, $HR('Non-standard fields')) : null;
    const groups = reverse || extra
      ? { ...structure, groups: [...structure.groups, ...(reverse ? [reverse] : []), ...(extra ? [extra] : [])] }
      : structure;
    // the host may change fields: the template field as a selector (2026-12-17)
    const prepared = typeof this.options.prepareStructure === 'function'
      ? await this.options.prepareStructure(groups, this.record) : groups;
    // a group with more fields than "Limit fields": the others in collapsed parts (plan 23 §4.2)
    this.structure = splitLargeGroups(prepared, this._limits().fields, (from, to) => `${$HR('Fields')} ${from}-${to}`);
    await this._loadParents(signal);
    const relationsMessage = await this._loadRelmarkers(signal);
    await users;
    this.render();
    if (relationsMessage) this._showMessages([relationsMessage]);
    await this._setFirstValues();
    if (this.isNew && this._parentField && !this.options.parentContext) {
      const choice = await childCreationChoice(this.dbdefs, rty);
      if (!choice) this.close();
      else if (choice === 'parent') {
        const selection = await this._browseParent();
        if (!selection?.length) this.close();
        else {
          await this.editForm.setValue('_parent', selection[0]);
          this._renderParentWarning();
        }
      }
    }
    return this;
  }

  /** Add a transient first field; lookup errors cannot be treated as missing parents. */
  async _loadParents(signal) {
    this._parentField = null;
    if (!this.dbdefs?.isChildRectype?.(this.rectypeId)) return;
    this._parents = [];
    this._parentError = null;
    try {
      this._parents = await loadParents({ apiClient: this.options.apiClient, dbdefs: this.dbdefs,
        recordId: this.record?.rec_ID, rectypeId: this.rectypeId, signal });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      this._parentError = error;
    }
    const context = this.options.parentContext;
    if (this.isNew && context?.recordId > 0) {
      this._parents = [{ fieldId: context.fieldId, record: { rec_ID: context.recordId, rec_RecTypeID: context.rectypeId, rec_Title: context.title || `#${context.recordId}` } }];
    }
    this._parentField = {
      name: '_parent', type: 'resource', label: $HR('Parent record'), transient: true,
      max: this._parents.length ? 0 : 1, required: false, readOnly: Boolean(this._parents.length || this._parentError || context),
      targetTypes: [...new Set(this.dbdefs.parentLinks(this.rectypeId).map((link) => link.parentRectypeId))],
      pointerMode: 'browseonly', showAdd: false,
      // a defined parent is read only, but can be opened in its own editor
      editReadOnly: true
    };
    const parentId = this.dbdefs.dbconst?.('DT_PARENT_ENTITY');
    const removeStoredParent = (group) => ({ ...group,
      children: (group.children || []).filter((field) => Number(field.dty) !== parentId)
    });
    this.structure = { ...this.structure, groups: [
      { id: '_parent_group', children: [this._parentField] },
      ...this.structure.groups.filter((group) => group.id !== '_parent_group').map(removeStoredParent)
    ] };
  }

  /** Select a parent, retaining the actual forward field for assignment after save. */
  async _browseParent() {
    if (typeof this.options.browseRecords !== 'function') return null;
    const ids = await this.options.browseRecords({ selectMode: 'select', recordTypes: this._parentField.targetTypes,
      title: $HR('Find or create parent record') });
    if (!ids?.length) return null;
    let links;
    try {
      ({ links } = await parentCandidate({ apiClient: this.options.apiClient, dbdefs: this.dbdefs,
        parentId: ids[0], childRectypeId: this.rectypeId }));
    } catch (error) {
      this._showMessages([{ severity: 'error', message: $HR(error?.message || String(error)) }]);
      return null;
    }
    const link = await chooseParentField(this.dbdefs, links);
    if (!link) return null;
    this._pendingParent = { parentId: Number(ids[0]), fieldId: link.fieldId };
    return [Number(ids[0])];
  }

  /**
   * The parent context of a new child added from a field of this record (plan 26): the field creates children
   * (`createChild`). The child then shows this record as its parent and is linked by this record's save.
   *
   * @param {number} fieldId Pointer field of this record.
   * @returns {{recordId: number, rectypeId: number, fieldId: number, title: string}|null}
   */
  _childContext(fieldId) {
    if (!this.dbdefs?.field(this.rectypeId, fieldId)?.createChild) return null;
    return { recordId: Number(this.record?.rec_ID) || 0, rectypeId: this.rectypeId, fieldId: Number(fieldId),
      title: this.record?.rec_Title };
  }

  /**
   * The record manager request of a pointer field: for a child field its Add record gets the parent context
   * (2026-11-20, the Add of the manager showed the orphan warning). A function: the manager is kept per field and
   * this record may be saved (a new id) after the first Browse.
   *
   * @param {object} request
   * @param {object} [field] Field of the edit form (`dty`).
   * @returns {object}
   */
  _childRequest(request, field) {
    if (!this._childContext(field?.dty)) return request;
    return { ...request, parentContext: () => this._childContext(field.dty) };
  }

  /** @returns {number} The parent chosen in the virtual field (0 for none). */
  _selectedParent() {
    return Number(this.editForm?.getStates().get('_parent')?.values?.[0]?.value) || 0;
  }

  /**
   * Write the forward pointer of a parent chosen for a saved child, then show the derived parents again.
   * A failure leaves the selection for Save again (the write is idempotent).
   */
  async _savePendingParent() {
    if (!this._pendingParent) return;
    if (this._selectedParent() !== this._pendingParent.parentId) {
      this._pendingParent = null;
      return;
    }
    await assignParent({ apiClient: this.options.apiClient, dbdefs: this.dbdefs,
      childId: this.record.rec_ID, childRectypeId: this.rectypeId, ...this._pendingParent });
    this._pendingParent = null;
    const refreshed = await this.client.load(this.record.rec_ID, { recordType: this.record.rec_RecTypeID });
    this.record = refreshed.record || this.record;
    await this._loadParents();
    await this._destroyForm();
    this.render();
  }

  /** @returns {HRecordEditor} This editor (after open()). */
  render() {
    if (!this.structure) throw new Error('HRecordEditor.render needs open() first');
    this.clearListeners();
    this.container.replaceChildren();
    this.container.classList.add('h-widget', 'h-record-editor');

    this.titleElement = document.createElement('div');
    this.titleElement.className = 'h-record-editor-title';
    this.body = document.createElement('div');
    this.body.className = 'h-record-editor-body';
    this.messages = document.createElement('div');
    this.messages.className = 'h-record-editor-messages';
    this.messages.setAttribute('role', 'status');
    const footer = this._renderFooter();
    // the messages lie over the form, on top of the footer (2026-10-27)
    footer.prepend(this.messages);
    const header = this._initialHeader();
    if (this.options.summary === false) {
      this.container.append(this.titleElement, this.body, footer);
      this.body.append(this._renderOwnership(header));
    } else {
      // the form and, on the right, the Record summary (owner and access are in its Admin panel)
      this.layoutHost = document.createElement('div');
      this.layoutHost.className = 'h-record-editor-layout';
      this.container.append(this.titleElement, this.layoutHost, footer);
      this._renderLayout(header);
    }
    this._renderTitle();
    this._renderNoRights();
    const values = this.record ? recordFieldValues(this.record, this.structure) : defaultFieldValues(this.structure);
    this._renderForm(values);
    // "Show help" of the Structure pane (remembered; also before the pane is opened)
    this.editForm.setFieldHelpVisible(this._fieldHelpShown());
    this._renderStructureTree();

    this.listen(this.container, 'h-input-change', () => this._onChange());
    // text inputs commit on Enter or blur: Save is offered while typing already
    this.listen(this.container, 'input', (event) => {
      if (!this._readOnly && event.target !== this.scratchpad) this._syncButtons(true);
    });
    this._initial = JSON.stringify(this.getRecord());
    this.state = 'rendered';
    this._syncButtons();
    return this;
  }

  /**
   * The record in the write format, as a save would send it.
   *
   * @returns {object} Record body.
   */
  getRecord() {
    const fields = new Map();
    // record fields only (reverse relationship fields are named rev:<dty>)
    for (const [name, state] of this.editForm?.getStates() || []) {
      if (/^\d+$/.test(name)) fields.set(Number(name), state);
    }
    const body = buildRecordBody({
      record: this.record,
      rectypeId: this.rectypeId,
      header: this._header(),
      fields,
      structure: this.structure
    });
    // Scratchpad panel of the Record summary
    if (this.scratchpad) body.rec_ScratchPad = this.scratchpad.value;
    // named fields of a hard-coded structure (plan 20 §10.11): headers and the new content
    const states = this.editForm?.getStates() || new Map();
    for (const field of structureFields(this.structure)) {
      if (field.dty || field.transient) continue;
      const value = states.get(field.name)?.values?.[0]?.value;
      const text = value === null || value === undefined ? '' : String(value).trim();
      if (field.header) body[field.header] = text;
      else if (field.name === 'upload' && text) body.upload = text;
    }
    return body;
  }

  /** @returns {boolean} Whether something changed since the record was loaded or saved. */
  isDirty() {
    const pendingParent = Boolean(this._pendingParent) && this._selectedParent() === this._pendingParent.parentId;
    return this.state === 'rendered' && (pendingParent || JSON.stringify(this.getRecord()) !== this._initial);
  }

  /**
   * Check the values in the browser (required fields, input formats) and show
   * the problems.
   *
   * @returns {Array<{field: string, message: string}>} Problems; empty when the record can be sent.
   */
  validate() {
    // the form shows the problems beside the fields and opens the first one
    const problems = this.editForm ? this.editForm.validate() : [];
    const warnings = this.editForm?.validationIssues?.filter((issue) => issue.severity === 'warning') || [];
    this._showMessages(problems.length ? [{ severity: 'error', message: $HR('Please correct the marked fields') }]
      : warnings.length ? [{ severity: 'warning', message: $HR('JavaScript and CSS are not allowed in this field and will be removed when saving.') }] : []);
    return problems;
  }

  /**
   * Save the record (insert or replace). Invalid values and a change by someone
   * else are shown in the editor.
   *
   * @param {{close?: boolean, force?: boolean}} [options] `close`: close after a save;
   *        `force`: overwrite a change by someone else.
   * @returns {Promise<boolean>} True when saved.
   */
  async save({ close = false, force = false } = {}) {
    if (this._readOnly || this._saving) return false;
    if (this.validate().length) return false;
    const body = this.getRecord();
    const created = this.isNew;
    this._setBusy(true);
    // a very large record takes a while to save (plan 23)
    this._showMessages([{ severity: 'info', message: $HR('Saving…'), busy: true }]);
    try {
      const result = created ? await this.client.insert(body) : await this.client.update(body, { force });
      this.record = result.record;
      this._saved = true;
      if (this.accessValue) this._savedAccess = { ...this.accessValue };
      // the child is saved: a failed parent write is a partial success (plan 26)
      try {
        await this._savePendingParent();
        result.record = this.record;
      } catch (error) {
        const issue = { severity: 'warning', code: 'parent',
          message: `${$HR('The record was saved, but the parent operation failed. Save again to retry.')} ${$HR(error?.message || String(error))}` };
        this._showMessages([{ ...issue, severity: 'error' }]);
        this._emit('h-record-editor-saved', { record: this.record, issues: [issue], created });
        this.options.onSaved?.({ record: this.record, issues: [issue], created });
        return false;
      }
      if (typeof this.options.structure === 'function' || result.issues?.some((issue) => issue.code === 'html_sanitized')) {
        // Show the stored values after server sanitization or file metadata changes.
        if (typeof this.options.structure === 'function') this.structure = await this.options.structure(this.record, this.dbdefs);
        await this._destroyForm();
        this.render();
      }
      this._afterSave(result.issues);
      this._renderAdminInfo();
      // a new record: the summary sections that asked to save it first (bookmark, tags, links)
      if (created) this._summaryRebuilds?.forEach((rebuild) => rebuild());
      this._emit('h-record-editor-saved', { record: result.record, issues: result.issues, created });
      this.options.onSaved?.({ record: result.record, issues: result.issues, created });
      if (close) this.close();
      return true;
    } catch (error) {
      if (error instanceof RecordEditError && error.isValidation) {
        this._showIssues(error.issues);
      } else if (error instanceof RecordEditError && error.isConflict) {
        if (await confirmDialog($HR('This record was changed by someone else after you opened it. Save your version anyway?'),
          $HR('Record changed'))) {
          this._setBusy(false);
          return this.save({ close, force: true });
        }
        this._showMessages([{ severity: 'error', message: $HR('Not saved: the record was changed by someone else') }]);
      } else {
        this._showMessages([{ severity: 'error', message: error?.message || $HR('The record could not be saved') }]);
      }
      return false;
    } finally {
      this._setBusy(false);
      // "Saving…" goes when no other message replaced it (issues are shown at their fields)
      this.messages?.querySelector('.h-loading')?.remove();
    }
  }

  /**
   * Ask to close the editor (the host removes it). Unsaved changes are confirmed first.
   *
   * @param {{confirm?: boolean}} [options] `confirm: false` closes without asking.
   * @returns {Promise<boolean>} True when closing.
   */
  async close({ confirm = true } = {}) {
    if (confirm && this.isDirty()
      && !(await confirmDialog($HR('Close without saving your changes?'), $HR('Unsaved changes')))) {
      return false;
    }
    this._emit('h-record-editor-close', { saved: this._saved });
    this.options.onClose?.({ saved: this._saved });
    return true;
  }

  /**
   * New (option `onNew`): ask the host for a new record. Unsaved changes are saved first,
   * or dropped, as the user chooses.
   *
   * @returns {Promise<boolean>} True when the host was asked.
   */
  async newRecord() {
    if (typeof this.options.onNew !== 'function' || this._saving) return false;
    if (!(await this._saveOrDrop($HR('Save the changes of this record before you add a new one?')))) return false;
    this.options.onNew({ rectypeId: this.rectypeId, access: this._newRecordAccess(), saved: this._saved });
    return true;
  }

  /**
   * Owner and visibility of a record made by New: those of this record; its owner only when the user
   * could choose it (Any logged-in user, the user, a group of the user; a database administrator: anyone),
   * else the current user (2026-11-10).
   *
   * @returns {{owner: number, visibility: string, viewGroups: number[]}}
   */
  _newRecordAccess() {
    const { owner, visibility, viewGroups } = this._header();
    const allowed = ownerChoices(this.dbdefs).items().some((item) => Number(item.value) === Number(owner));
    return {
      owner: allowed ? owner : Number(this.dbdefs?.currentUserId?.()) || 0,
      visibility,
      viewGroups: [...viewGroups]
    };
  }

  /**
   * Unsaved changes before the host leaves the record (a footer action): Save, Don't save or Cancel.
   *
   * @param {string} question The question.
   * @param {HTMLElement} [anchor] The clicked button: the question is shown above it.
   * @returns {Promise<boolean>} True when the record can be left (saved, dropped or unchanged).
   */
  confirmLeave(question, anchor = null) {
    return this._saveOrDrop(question, anchor);
  }

  /**
   * Unsaved changes before the record is left: Save, Don't save or Cancel.
   *
   * @param {string} question The question.
   * @param {HTMLElement} [anchor] The clicked button: the question is shown above it.
   * @returns {Promise<boolean>} True when the record can be left (saved, dropped or unchanged).
   */
  async _saveOrDrop(question, anchor = null) {
    if (!this.isDirty()) return true;
    const answer = await askDialog(question, $HR('Unsaved changes'), [
      { label: 'Save', value: 'save', primary: true },
      { label: "Don't save", value: 'drop' },
      { label: 'Cancel', value: null }
    ], anchor);
    if (!answer) return false;
    return answer === 'drop' || this.save();
  }

  /**
   * Show another record in this editor (the page navigation, the copy of Dupe). Unsaved changes
   * are saved first, or dropped, as the user chooses; the record is loaded before the current
   * one is removed, so a failed load leaves the editor as it was.
   *
   * @param {number} recordId Record to show.
   * @param {{ask?: boolean, anchor?: HTMLElement}} [options] `ask: false`: do not ask about unsaved changes;
   *        `anchor`: the clicked button (the question is shown above it).
   * @returns {Promise<boolean>} True when the record is shown.
   */
  async openRecord(recordId, { ask = true, anchor = null } = {}) {
    const id = Number(recordId) || 0;
    if (!(id > 0) || this._saving) return false;
    if (ask && !(await this._saveOrDrop($HR('Save the changes of this record before you open another one?'), anchor))) return false;
    this._setBusy(true);
    let record = null;
    try {
      ({ record } = await this.client.load(id));
      if (!record) throw new Error($HR('The record does not exist or you cannot see it'));
    } catch (error) {
      this._showMessages([{ severity: 'error', message: error?.message || String(error) }]);
      return false;
    } finally {
      this._setBusy(false);
    }
    this._pendingParent = null;
    await this.tagSelector?.destroy();
    this.tagSelector = null;
    await this.privatePanel?.destroy();
    this.privatePanel = null;
    await this._destroyForm();
    this.options.recordId = id;
    this.record = null;
    this.structure = null;
    this.state = 'loading';
    this._preloaded = record;
    try {
      await this.open();
    } catch (error) {
      this.container.replaceChildren(note(error?.message || String(error)));
      return false;
    }
    return true;
  }

  /**
   * Dupe (option `duplicate`): copy the saved record ("Copy of ..." name) and open the copy.
   * Offered when nothing is unsaved.
   *
   * @returns {Promise<boolean>} True when the copy is shown.
   */
  async duplicateRecord() {
    if (!this.options.duplicate || this.isNew || this._saving || this.isDirty()) return false;
    if (!(await confirmDialog($HR('Make a copy of this record and open the copy?'), $HR('Duplicate record')))) return false;
    this._setBusy(true);
    let result;
    try {
      result = await this.client.duplicate(this.record.rec_ID, { recordType: this.record.rec_RecTypeID });
    } catch (error) {
      this._showMessages([{ severity: 'error', message: error?.message || $HR('The record could not be copied') }]);
      return false;
    } finally {
      this._setBusy(false);
    }
    this._saved = true;
    this._emit('h-record-editor-saved', { record: result.record, issues: result.issues, created: true });
    this.options.onSaved?.({ record: result.record, issues: result.issues, created: true });
    return this.openRecord(result.record.rec_ID, { ask: false });
  }

  /**
   * Drop the unsaved changes: the form again with the values of the record as it was
   * loaded or last saved (confirmed first when something changed).
   *
   * @returns {Promise<boolean>} True when the form was reloaded.
   */
  async dropChanges() {
    if (this.isDirty()
      && !(await confirmDialog($HR('Drop your changes and show the saved values again?'), $HR('Drop changes')))) {
      return false;
    }
    this._pendingParent = null;
    await this._destroyForm();
    this.render();
    return true;
  }

  /** Remove the inputs and the layout of the form (before render() again or destroy()). */
  async _destroyForm() {
    this._relationsAbort?.abort();
    this.cardinal?.destroy();
    this.cardinal = null;
    await this.editForm?.destroy();
    this.editForm = null;
    await this.access?.destroy();
    this.access = null;
    this.accessRestore = null;
  }

  /** @returns {Promise<void>} Completion after the inputs are removed. */
  async destroy() {
    clearTimeout(this._messageTimer);
    await this.tagSelector?.destroy();
    this.tagSelector = null;
    await this.privatePanel?.destroy();
    this.privatePanel = null;
    await this._destroyForm();
    await super.destroy();
  }

  // ----------------------------------------------------------------- render ---

  /** Placeholder while loading. */
  _renderLoading() {
    this.container.replaceChildren();
    this.container.classList.add('h-widget', 'h-record-editor');
    this.container.append(loadingIndicator($HR('Loading…'), 'h-record-editor-loading'));
  }

  /** Record type, title and id. */
  _renderTitle() {
    const typeName = this.dbdefs?.rectypeName?.(this.rectypeId) || `#${this.rectypeId}`;
    this.titleElement.replaceChildren();
    // the record type icon before its name (the icon base of the file fields)
    const iconUrl = recordTypeIconUrl({ rec_RecTypeID: this.rectypeId }, this.options.fileViewer || {});
    if (iconUrl) {
      const icon = document.createElement('img');
      icon.className = 'h-record-editor-type-icon';
      icon.src = iconUrl;
      icon.alt = '';
      this.titleElement.append(icon);
    }
    const type = document.createElement('span');
    type.className = 'h-record-editor-type';
    type.textContent = typeName;
    const title = document.createElement('span');
    title.className = 'h-record-editor-record';
    title.textContent = this.isNew ? $HR('New record') : stripTags(this.record.rec_Title) || `#${this.record.rec_ID}`;
    this.titleElement.append(type, title);
    if (!this.isNew) {
      const id = document.createElement('span');
      id.className = 'h-record-editor-id';
      id.textContent = `ID ${this.record.rec_ID}`;
      this.titleElement.append(id);
    }
  }

  /**
   * Footer (Artem 2026-10-27): the page navigation, Dupe, New on the left; Save, Save and close,
   * Close and, apart, Drop changes on the right. Their states: _syncButtons.
   */
  _renderFooter() {
    const footer = document.createElement('div');
    footer.className = 'h-record-editor-footer';
    const button = (label, className, onClick) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = `h-btn ${className} h-i18n`;
      element.textContent = $HR(label);
      this.listen(element, 'click', onClick);
      footer.append(element);
      return element;
    };
    this._renderNavigation(footer);
    // Dupe: a copy of the saved record, opened in this editor
    this.dupeButton = button('Dupe', 'h-record-editor-dupe', () => void this.duplicateRecord());
    this.dupeButton.title = $HR('Make a copy of this record');
    this.dupeButton.hidden = !this.options.duplicate || this.isNew;
    // New: a new record in the same popup (the host replaces this editor)
    this.newButton = button('New', 'h-record-editor-new', () => void this.newRecord());
    this.newButton.title = $HR('Add a new record');
    this.newButton.hidden = typeof this.options.onNew !== 'function';
    // buttons of the host (plan 21a)
    for (const action of this.options.footerActions || []) {
      const element = button(action.label, 'h-record-editor-host-action', () => action.run(this, element));
      if (action.title) element.title = $HR(action.title);
    }
    const spacer = document.createElement('span');
    spacer.className = 'h-record-editor-footer-spacer';
    footer.append(spacer);
    this.saveButton = button('Save', 'h-btn-primary', () => this.save());
    this.saveCloseButton = button('Save and close', '', () => this.save({ close: true }));
    button('Close', '', () => this.close());
    // Drop changes: the form again with the values of the record as loaded or last saved
    this.dropButton = button('Drop changes', 'h-record-editor-drop', () => void this.dropChanges());
    if (this.options.readOnly) {
      this.saveButton.hidden = true;
      this.saveCloseButton.hidden = true;
      this.dropButton.hidden = true;
      this.newButton.hidden = true;
      this.dupeButton.hidden = true;
    }
    return footer;
  }

  /** "Step through current page" ◀ position/size ▶, when the record is one of `pageIds`. */
  _renderNavigation(footer) {
    this.navPrevButton = null;
    this.navNextButton = null;
    const ids = (this.options.pageIds || []).map(Number).filter((id) => id > 0);
    const index = ids.indexOf(Number(this.record?.rec_ID));
    if (ids.length < 2 || index < 0) return;
    const nav = document.createElement('div');
    nav.className = 'h-record-editor-nav';
    const label = document.createElement('span');
    label.className = 'h-record-editor-nav-label h-i18n';
    label.textContent = $HR('Step through current page');
    const arrow = (icon, title, target) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'heurist-icon-button';
      element.title = $HR(title);
      element.setAttribute('aria-label', element.title);
      element.append(iconElement(icon));
      // the first / last record of the page
      element.dataset.end = String(target < 0 || target >= ids.length);
      element.disabled = element.dataset.end === 'true';
      this.listen(element, 'click', () => void this.openRecord(ids[target], { anchor: element }));
      return element;
    };
    this.navPrevButton = arrow('fa-circle-left', 'Previous record', index - 1);
    this.navNextButton = arrow('fa-circle-right', 'Next record', index + 1);
    const position = document.createElement('span');
    position.className = 'h-record-editor-nav-position';
    position.textContent = `${index + 1}/${ids.length}`;
    nav.append(label, this.navPrevButton, position, this.navNextButton);
    footer.append(nav);
  }

  /**
   * Enable the footer buttons: Save, Save and close and Drop changes with unsaved changes; Dupe
   * and New without them; nothing while saving.
   *
   * @param {boolean} [maybeDirty] Something is being typed (not committed yet): as with changes.
   */
  _syncButtons(maybeDirty = false) {
    if (this.state !== 'rendered') return;
    const busy = Boolean(this._saving);
    const dirty = maybeDirty || this.isDirty();
    for (const button of [this.saveButton, this.saveCloseButton, this.dropButton]) {
      if (button) button.disabled = busy || !dirty;
    }
    for (const button of [this.newButton, this.dupeButton]) {
      if (button) button.disabled = busy || dirty;
    }
    for (const button of [this.navPrevButton, this.navNextButton]) {
      if (button) button.disabled = busy || button.dataset.end === 'true';
    }
  }

  /**
   * A record the user may not change: a warning below the title at once; the fields, the owner
   * pen and the Scratchpad are read only (Private and Tags stay).
   */
  _renderNoRights() {
    if (this.options.readOnly || this.canEdit) return;
    const warning = document.createElement('div');
    warning.className = 'h-record-editor-norights';
    warning.setAttribute('role', 'alert');
    warning.append(iconElement('fa-triangle-exclamation'), document.createTextNode(` ${$HR('You cannot change record')} ${this.record.rec_ID}; `
      + $HR('you must be the database administrator or a member of a group that owns it')));
    this.titleElement.after(warning);
  }

  /**
   * The form in the center and the Record summary on the right (HCardinalLayout):
   * resizable, collapsed to a strip with a large «/» button and its caption.
   */
  _renderLayout(header) {
    const collapsed = readSummaryCollapsed();
    this.cardinal = new HCardinalLayout(this.layoutHost, {
      eastSize: 300, minEast: 220, westSize: 240, minWest: 180, collapsedSize: 30, minCenterWidth: 280
    });
    this.cardinal.setContent('center', this.body);
    // the Structure of the form on the left (plan 23 §4.3); filled after the form is made
    if (this.options.structurePane !== false) {
      this.structurePane = this._renderStructurePane();
      this.cardinal.setContent('west', this.structurePane);
      this.cardinal.show('west');
    } else {
      // HCardinalLayout shows west at start
      this.cardinal.hide('west');
    }
    this.summary = this._renderSummary(header);
    this.cardinal.setContent('east', this.summary);
    this.cardinal.show('east');
    if (collapsed) this.cardinal.collapse('east');
    const sync = () => {
      const isCollapsed = this.cardinal.state.east.collapsed === true;
      this.summaryToggleIcon.className = `fa-solid ${isCollapsed ? 'fa-angles-left' : 'fa-angles-right'}`;
      this.summaryToggle.title = isCollapsed ? $HR('Show the record summary') : $HR('Hide the record summary');
      this.summaryToggle.setAttribute('aria-label', this.summaryToggle.title);
      this.summaryToggle.setAttribute('aria-expanded', String(!isCollapsed));
      writeSummaryCollapsed(isCollapsed);
    };
    this.cardinal.addEventListener('regioncollapsechange', sync);
    sync();
    // the lazy sections when the pane is open (now, or when it is opened)
    const loadSections = () => this._summaryLoaders?.forEach((load) => load());
    this.cardinal.addEventListener('regioncollapsechange', loadSections);
    loadSections();
    const syncStructure = () => {
      if (!this.structureToggle) return;
      const isCollapsed = this.cardinal.state.west.collapsed === true;
      this.structureToggleIcon.className = `fa-solid ${isCollapsed ? 'fa-angles-right' : 'fa-angles-left'}`;
      this.structureToggle.title = isCollapsed ? $HR('Show the structure') : $HR('Hide the structure');
      this.structureToggle.setAttribute('aria-label', this.structureToggle.title);
      this.structureToggle.setAttribute('aria-expanded', String(!isCollapsed));
    };
    this.cardinal.addEventListener('regioncollapsechange', (event) => {
      syncStructure();
      if (event?.detail?.region !== 'west') return;
      // the user's choice only (not the start state set by _renderStructureTree)
      if (!this._structureStarting) writeStructureCollapsed(event.detail.collapsed === true);
      // the tree is made when the pane is first opened (lazy), its counts when it is opened again
      if (event.detail.collapsed !== true && this._ensureStructureTree()) this._refreshStructureTree();
    });
    this._syncStructureToggle = syncStructure;
  }

  /** Structure pane (plan 23 §4.3): the head as the Record summary's, then HStructureTree. */
  _renderStructurePane() {
    const pane = document.createElement('div');
    pane.className = 'h-record-editor-summary h-record-editor-structure';
    const head = document.createElement('div');
    head.className = 'h-record-editor-summary-head';
    this.structureToggle = document.createElement('button');
    this.structureToggle.type = 'button';
    this.structureToggle.className = 'heurist-icon-button h-record-editor-summary-toggle';
    this.structureToggleIcon = iconElement('fa-angles-left');
    this.structureToggle.append(this.structureToggleIcon);
    // the whole head toggles the pane (the button too: its click reaches the head)
    this.listen(head, 'click', () => this.cardinal.toggle('west'));
    const caption = document.createElement('span');
    caption.className = 'h-record-editor-summary-caption h-i18n';
    caption.textContent = $HR('Structure');
    head.append(this.structureToggle, caption);
    this.structureHost = document.createElement('div');
    this.structureHost.className = 'h-record-editor-structure-tree';
    pane.append(head, this.structureHost);
    return pane;
  }

  /**
   * The Structure pane after the form is made: collapsed at start for a small form unless
   * the user opened it before. Its tree is made only when the pane is open (lazy).
   */
  _renderStructureTree() {
    if (!this.structureHost || !this.editForm) return;
    this.structureTree = null;
    const remembered = readStructureCollapsed();
    const collapsed = remembered ?? structureFields(this.structure).length <= FIND_THRESHOLD;
    this._structureStarting = true;
    if (collapsed) this.cardinal.collapse('west');
    else this.cardinal.expand('west');
    this._structureStarting = false;
    this._syncStructureToggle?.();
    // "Show optional" off in the configuration filters the form at once: the tree is needed then
    if (!collapsed || !this._settings().showOptional) this._ensureStructureTree();
  }

  /**
   * The tree of the form in the Structure pane (made once): a click shows the field in the
   * form; its requirement and "Empty only" filters filter the form too (view filter).
   *
   * @returns {HStructureTree|null} The tree.
   */
  _ensureStructureTree() {
    if (this.structureTree || !this.structureHost || !this.editForm) return this.structureTree || null;
    this._structureStates = this.editForm.getStates();
    this.structureTree = new HStructureTree().attach(this.structureHost, {
      form: this.editForm.form,
      valueCount: (name) => this._structureStates?.get(name)?.values?.length || 0,
      onSelect: (name) => {
        this.editForm.revealField(name);
        this.editForm.getFieldWidget(name)?.focus();
      },
      onFilterChange: (names) => this.editForm?.setViewFilter(names),
      showHelp: this._fieldHelpShown(),
      showOptional: this._settings().showOptional,
      onShowHelpChange: (shown) => {
        // the configuration sets the start value; the pane changes it for this editor (plan 25)
        this._showHelpNow = shown;
        if (!this.options.settings) writeShowFieldHelp(shown);
        this.editForm?.setFieldHelpVisible(shown);
      }
    }).render();
    // a problem in a field the filter hides cleared the form's filter: the tree's too
    this.listen(this.container, 'h-edit-form-view-filter-cleared', () => this.structureTree?.clearFilters());
    return this.structureTree;
  }

  /** @returns {object} The editor settings of the configuration, with defaults (recordEditorSettings.js). */
  _settings() {
    return normalizeRecordEditorSettings(this.options.settings);
  }

  /** @returns {boolean} "Show help": changed in this editor, else the configuration's, else the remembered one. */
  _fieldHelpShown() {
    if (this._showHelpNow !== undefined) return this._showHelpNow;
    return this.options.settings ? this._settings().showHelp : readShowFieldHelp();
  }

  /** The values changed: the counts of the Structure tree. */
  _refreshStructureTree() {
    // a collapsed pane is refreshed when it is opened
    if (!this.structureTree || !this.editForm || this.cardinal?.state?.west?.collapsed === true) return;
    this._structureStates = this.editForm.getStates();
    this.structureTree.refresh();
  }

  /** Record summary: Admin, Private, Tags, Linked records, Scratchpad (plan 18). */
  _renderSummary(header) {
    const pane = document.createElement('div');
    pane.className = 'h-record-editor-summary';
    const head = document.createElement('div');
    head.className = 'h-record-editor-summary-head';
    this.summaryToggle = document.createElement('button');
    this.summaryToggle.type = 'button';
    this.summaryToggle.className = 'heurist-icon-button h-record-editor-summary-toggle';
    this.summaryToggleIcon = iconElement('fa-angles-right');
    this.summaryToggle.append(this.summaryToggleIcon);
    // the whole head toggles the pane (the button too: its click reaches the head)
    this.listen(head, 'click', () => this.cardinal.toggle('east'));
    const caption = document.createElement('span');
    caption.className = 'h-record-editor-summary-caption h-i18n';
    caption.textContent = $HR('Record summary');
    head.append(this.summaryToggle, caption);
    pane.append(head);

    const sections = this.options.summarySections || null;
    // Private, Tags and Linked records are loaded when the pane and the section are open (2026-10-27)
    this._summaryLoaders = [];
    // sections built for a new record ("Save the record to ..."): built again after its first save
    this._summaryRebuilds = [];
    const section = (title, open, build, lazy = false) => {
      const id = SUMMARY_SECTION_IDS[title];
      if (sections && !sections.includes(id)) return null;
      const details = document.createElement('details');
      details.className = 'h-record-editor-summary-section';
      details.open = open;
      const summary = document.createElement('summary');
      summary.className = 'h-i18n';
      summary.textContent = $HR(title);
      const body = document.createElement('div');
      body.className = 'h-record-editor-summary-body';
      details.append(summary, body);
      pane.append(details);
      if (!lazy) {
        build(body);
        return details;
      }
      let built = false;
      this._summaryRebuilds.push(() => {
        if (built) build(body);
      });
      const load = () => {
        if (built || !details.open || this.cardinal?.state?.east?.collapsed === true) return;
        built = true;
        build(body);
      };
      this.listen(details, 'toggle', load);
      this._summaryLoaders.push(load);
      return details;
    };
    this.adminSection = section('Admin', true, (body) => this._renderAdmin(body, header));
    section('Private', false, (body) => this._renderPrivate(body), true);
    section('Tags', true, (body) => this._renderTags(body), true);
    section('Linked records', true, (body) => {
      this.linkedBody = body;
      this._renderLinkedRecords(body);
    }, true);
    section('Scratchpad', false, (body) => {
      this.scratchpad = document.createElement('textarea');
      this.scratchpad.className = 'h-input h-record-editor-scratchpad';
      this.scratchpad.rows = 6;
      this.scratchpad.value = this.record?.rec_ScratchPad || '';
      this.scratchpad.readOnly = this._readOnly;
      this.scratchpad.setAttribute('aria-label', $HR('Scratchpad'));
      this.listen(this.scratchpad, 'input', () => this._onChange());
      body.append(this.scratchpad);
    });
    return pane;
  }

  /**
   * Tags of the record (plan 20, Phase 4a): HTagSelector, the changes are sent at once.
   * A new record is tagged after its first save; a guest sees no tags.
   */
  _renderTags(body) {
    body.replaceChildren();
    void this.tagSelector?.destroy();
    this.tagSelector = null;
    if (this.isNew) {
      body.append(note($HR('Save the record to tag it')));
      return;
    }
    const currentUserId = Number(this.dbdefs?.currentUserId?.()) || 0;
    if (typeof this.options.apiClient?.request !== 'function') {
      body.append(note($HR('Tags are not available here')));
      return;
    }
    if (currentUserId < 1) {
      body.append(note($HR('Log in to see your tags')));
      return;
    }
    const host = document.createElement('div');
    body.append(host);
    this.tagSelector = new HTagSelector().attach(host, {
      tagClient: new TagClient({ apiClient: this.options.apiClient, dbdefs: this.dbdefs }),
      recordId: Number(this.record.rec_ID),
      currentUserId,
      groups: (this.dbdefs?.groups?.() || []).map((group) => ({ id: Number(group.id), name: String(group.name ?? '') })),
      readOnly: Boolean(this.options.readOnly),
      onManage: typeof this.options.onManageTags === 'function' ? () => this.options.onManageTags() : null,
      // the host refreshes the record view and its list of tags
      onChange: (tags) => this._emit('h-record-tags-change', { recordId: Number(this.record?.rec_ID) || 0, tags })
    }).render();
  }

  /**
   * Private (plan 20, Phase 4b): the bookmark and the reminders of the user (HRecordPrivate),
   * sent at once. A new record gets them after its first save; a guest has none.
   */
  _renderPrivate(body) {
    body.replaceChildren();
    void this.privatePanel?.destroy();
    this.privatePanel = null;
    if (this.isNew) {
      body.append(note($HR('Save the record to bookmark it')));
      return;
    }
    if (typeof this.options.apiClient?.request !== 'function') {
      body.append(note($HR('Bookmarks are not available here')));
      return;
    }
    if ((Number(this.dbdefs?.currentUserId?.()) || 0) < 1) {
      body.append(note($HR('Log in to bookmark records')));
      return;
    }
    const host = document.createElement('div');
    body.append(host);
    this.privatePanel = new HRecordPrivate().attach(host, {
      apiClient: this.options.apiClient,
      dbdefs: this.dbdefs,
      recordId: Number(this.record.rec_ID),
      readOnly: Boolean(this.options.readOnly),
      onChange: (change) => this._emit('h-record-private-change', { recordId: Number(this.record?.rec_ID) || 0, ...change })
    }).render();
  }

  /** Admin: owner and access (editable), added by, added and updated. */
  _renderAdmin(body, header) {
    body.append(this._renderOwnership(header, { legend: false }));
    this._adminBody = body;
    this._renderAdminInfo();
  }

  /** Admin: added by, added and updated (not for a new record; again after each save). */
  _renderAdminInfo() {
    this._adminInfo?.remove();
    this._adminInfo = null;
    const body = this._adminBody;
    if (!body || this.isNew) return;
    const users = new UserGroupSource(this.dbdefs);
    const info = document.createElement('dl');
    info.className = 'h-record-editor-admin-info';
    const row = (label, value) => {
      if (!value) return;
      const dt = document.createElement('dt');
      dt.className = 'h-i18n';
      dt.textContent = $HR(label);
      const dd = document.createElement('dd');
      dd.textContent = value;
      info.append(dt, dd);
    };
    const addedBy = Number(this.record.rec_AddedByUGrpID) || 0;
    row('Added by', addedBy ? users.labelFor(addedBy) || `#${addedBy}` : '');
    row('Added', localTime(this.record.rec_Added));
    row('Updated', localTime(this.record.rec_Modified));
    this._adminInfo = info;
    body.append(info);
  }

  /**
   * Linked records: relationships of the relmarker fields and the records linking
   * here, with the code of Record View's built-in renderer (RecordRelationsProvider,
   * buildLinksRow, buildLinkedFromSection).
   */
  _renderLinkedRecords(body) {
    this._relationsAbort?.abort();
    body.replaceChildren();
    if (this.isNew) {
      body.append(note($HR('Save the record to see its links')));
      return;
    }
    body.append(loadingIndicator($HR('Loading…'), 'h-record-editor-summary-note'));
    if (typeof this.options.linkedRecords === 'function') {
      this._renderLinkedList(body);
      return;
    }
    // a row shows `links` records; more of a very large record by "Show more" (plan 23); a pen on mouse over
    // edits a linked record (2026-12-10)
    const linkOptions = { limit: normalizeRecordLimits(this.options.limits).links, onEdit: this._linkedEditor(body) };
    const provider = new RecordRelationsProvider({
      apiClient: this.options.apiClient, dbDefsProvider: async () => this.dbdefs, limit: linkOptions.limit
    });
    const relmarkers = structureFields(this.structure).filter((field) => field.type === 'relmarker' && !field.reverse);
    const onNavigate = (id) => this.options.onOpenRecord?.(id);
    this._relationsAbort = new AbortController();
    provider.load({
      id: Number(this.record.rec_ID),
      rty: this.rectypeId,
      sections: [{ fields: relmarkers.map((field) => ({ id: field.dty, type: 'relmarker' })) }],
      signal: this._relationsAbort.signal
    }).then((relations) => {
      const parts = [];
      const rows = [];
      for (const field of relmarkers) {
        const group = relations.related?.[String(field.dty)];
        if (group?.items?.length) rows.push(buildLinksRow(field.label, group, onNavigate, true, linkOptions));
      }
      if (rows.length) {
        const fieldset = document.createElement('fieldset');
        fieldset.className = 'heurist-recordview-section heurist-recordview-related';
        const legend = document.createElement('legend');
        legend.textContent = $HR('Related');
        const dl = document.createElement('dl');
        dl.className = 'heurist-recordview-section-fields';
        for (const [dt, dd] of rows) dl.append(dt, dd);
        fieldset.append(legend, dl);
        parts.push(fieldset);
      }
      const linkedFrom = buildLinkedFromSection(relations, onNavigate, linkOptions);
      if (linkedFrom) parts.push(linkedFrom);
      body.replaceChildren(...(parts.length ? parts : [note($HR('No linked records'))]));
      body.classList.toggle('can-open', typeof this.options.onOpenRecord === 'function');
    }).catch((error) => {
      if (error?.name === 'AbortError') return;
      body.replaceChildren(note(error?.message || String(error)));
    });
  }

  /**
   * Pen of a linked record in the Linked records section (2026-12-10): edits that record (option
   * `editRecord`); after a save the section is loaded again (titles may have changed).
   *
   * @param {HTMLElement} body The section body.
   * @returns {((recordId: number) => Promise<void>)|null} Null without `editRecord`.
   */
  _linkedEditor(body) {
    if (typeof this.options.editRecord !== 'function') return null;
    const record = this.record;
    return async (recordId) => {
      const result = await this.options.editRecord(Number(recordId));
      if (result?.saved && this.record === record && this.state === 'rendered') this._renderLinkedRecords(body);
    };
  }

  /**
   * Owner and access as read-only lines with a pen; the pen opens HRecordAccess (port of
   * the legacy access form, plan 21 §6) inline. Each change counts at once: the lines show it
   * and the record is unsaved (2026-12-21); the header goes with the record on Save. The
   * server issues of the header are shown below.
   */
  _renderOwnership(header, { legend: withLegend = true } = {}) {
    const pane = document.createElement('fieldset');
    pane.className = 'h-record-editor-ownership';
    if (withLegend) {
      const legend = document.createElement('legend');
      legend.className = 'h-i18n';
      legend.textContent = $HR('Ownership and access');
      pane.append(legend);
    }
    this.accessValue = { ...header };
    // the values Restore brings back: as loaded, or as last saved
    this._savedAccess = { ...header };
    const view = document.createElement('div');
    view.className = 'h-record-editor-access';
    const lines = document.createElement('dl');
    lines.className = 'h-record-editor-access-lines';
    const line = (label) => {
      const dt = document.createElement('dt');
      dt.className = 'h-i18n';
      dt.textContent = $HR(label);
      const dd = document.createElement('dd');
      lines.append(dt, dd);
      return dd;
    };
    this.ownerText = line('Owner');
    this.accessText = line('Access');
    view.append(lines);
    if (!this._readOnly) {
      const pen = document.createElement('button');
      pen.type = 'button';
      pen.className = 'heurist-icon-button h-record-editor-access-edit';
      pen.title = $HR('Change owner and access');
      pen.setAttribute('aria-label', pen.title);
      pen.append(iconElement('fa-pen'));
      this.listen(pen, 'click', () => this._openAccessForm());
      view.append(pen);
      this.accessPen = pen;
    }
    this.accessFormHost = document.createElement('div');
    this.accessFormHost.className = 'h-record-editor-access-form';
    this.accessFormHost.hidden = true;
    pane.append(view, this.accessFormHost);
    this._syncAccessText();
    this.ownershipIssues = document.createElement('div');
    this.ownershipIssues.className = 'h-edit-field-issues';
    pane.append(this.ownershipIssues);
    return pane;
  }

  /** The owner and access lines of the current header. */
  _syncAccessText() {
    if (!this.ownerText) return;
    const text = describeAccess(this.accessValue || {}, this.dbdefs);
    this.ownerText.textContent = text.owner;
    this.accessText.textContent = text.access;
  }

  /** @returns {boolean} The owner of this record can not be changed by the user (websites and web pages). */
  _ownerLocked() {
    if (this.dbdefs?.isDbAdmin?.()) return false;
    const types = ['RT_CMS_HOME', 'RT_CMS_PAGE'].map((name) => Number(this.dbdefs?.dbconst?.(name)) || 0);
    return types.includes(Number(this.rectypeId));
  }

  /** The access form inline: its changes count at once; Close folds it, Restore brings the saved values back. */
  _openAccessForm() {
    if (this.access || !this.accessFormHost) return;
    const formHost = document.createElement('div');
    this.access = new HRecordAccess().attach(formHost, {
      dbdefs: this.dbdefs,
      value: this.accessValue,
      // "Also editable by" (rec_EditGroups) is hidden for now - an intentional
      // simplification, as in the legacy access form (Artem 2026-10-19, plan 21 §11).
      // The stored edit groups are kept on save (HRecordAccess keeps them without the picker).
      // Show it again with `editGroups: true`.
      editGroups: false,
      // websites and web pages: only database administrators change the owner (review 2026-11-08)
      ownerLocked: this._ownerLocked(),
      onChange: (value) => this._setAccess(value)
    }).render();
    const buttons = document.createElement('div');
    buttons.className = 'h-record-editor-access-buttons';
    const button = (label, title, run) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'h-btn h-btn-small h-i18n';
      element.textContent = $HR(label);
      element.title = $HR(title);
      this.listen(element, 'click', () => void run());
      buttons.append(element);
      return element;
    };
    button('Close', 'Close the form (the changes stay)', () => this._closeAccessForm());
    this.accessRestore = button('Restore', 'Bring back the saved owner and access', () => this._restoreAccess());
    this._syncAccessRestore();
    this.accessFormHost.replaceChildren(formHost, buttons);
    this.accessFormHost.hidden = false;
    if (this.accessPen) this.accessPen.hidden = true;
  }

  /** New owner and access of the record, not saved yet. */
  _setAccess(value) {
    this.accessValue = { ...value };
    this._syncAccessText();
    this._syncAccessRestore();
    this._onChange();
  }

  /** Restore is shown while owner and access differ from the saved ones. */
  _syncAccessRestore() {
    if (!this.accessRestore) return;
    // compared as the form writes them (a public record has no view groups)
    const text = (header) => JSON.stringify(accessHeader(accessFormState(header)));
    this.accessRestore.hidden = text(this.accessValue) === text(this._savedAccess);
  }

  /** Bring back the owner and access as loaded or last saved; the form stays open. */
  async _restoreAccess() {
    await this._closeAccessForm();
    this._setAccess(this._savedAccess);
    this._openAccessForm();
  }

  /**
   * Close the inline access form; its changes stay for the next Save.
   *
   * @returns {Promise<void>}
   */
  async _closeAccessForm() {
    const { access } = this;
    if (!access) return;
    this.access = null;
    this.accessRestore = null;
    await access.destroy();
    this.accessFormHost.replaceChildren();
    this.accessFormHost.hidden = true;
    if (this.accessPen) this.accessPen.hidden = false;
  }

  /**
   * More options of the map of a geo field (2026-12-08, as the legacy editor): the extent of a map image layer
   * (RT_IMAGE_SOURCE) is drawn over its image (field DT_FILE_RESOURCE), half transparent.
   *
   * @param {object} field Form field.
   * @returns {object|null} `{imageUrl}`, or null.
   */
  _geoDrawOptions(field) {
    const id = (code) => Number(this.dbdefs?.dbconst?.(code)) || 0;
    const imageType = id('RT_IMAGE_SOURCE');
    const fileField = id('DT_FILE_RESOURCE');
    if (!(imageType > 0) || this.rectypeId !== imageType || Number(field?.dty) !== id('DT_GEO_OBJECT') || !(fileField > 0)) return null;
    const file = this.editForm?.getStates?.().get(String(fileField))?.values?.[0]?.file;
    const imageUrl = file && typeof this.options.fileUrl === 'function' ? this.options.fileUrl(file) : '';
    return imageUrl ? { imageUrl } : null;
  }

  /**
   * The fields of the structure in an HEditForm: groups as tabs, accordion or
   * fieldsets (the separators), labels inline / above and fields stacked / side by
   * side (plan 18).
   */
  _renderForm(values) {
    const host = document.createElement('div');
    host.className = 'h-record-editor-form';
    this.body.append(host);
    const states = new Map();
    for (const [dty, state] of values) states.set(String(dty), state);
    // named fields of a hard-coded structure: a record header, or a value shown only
    for (const field of structureFields(this.structure)) {
      if (field.dty) continue;
      if (field.name === '_parent') {
        const unique = new Map((this._parents || []).map(({ record }) => [Number(record.rec_ID), {
          value: Number(record.rec_ID), label: record.rec_Title, rectype: Number(record.rec_RecTypeID), hidden: false
        }]));
        states.set(field.name, { values: [...unique.values()], translations: [] });
        continue;
      }
      const value = field.header ? this.record?.[field.header] : field.value;
      const text = value === null || value === undefined ? '' : String(value);
      states.set(field.name, { values: text ? [{ value: text, hidden: false }] : [], translations: [] });
    }
    // relationships of the relmarker fields (loaded in open, kept up to date by the inputs)
    for (const [name, state] of this._relmarkerStates || []) states.set(name, state);
    this.editForm = new HEditForm().attach(host, {
      // labels of the record structure come from the database: not translated
      form: { localized: true, groups: this.structure.groups },
      states,
      allowHidden: true,
      labelPos: this.options.labelPos || 'auto',
      inputPos: this.options.inputPos || 'stack',
      apiClient: this.options.apiClient,
      dbdefs: this.dbdefs,
      // the database setting "Languages" (was: the languages of definition translations)
      languages: this.options.languages,
      translator: this.options.translator || null,
      // translation rows of multilingual fields: the switch "Show translations", remembered in the browser
      showTranslations: readShowTranslations(),
      onShowTranslations: (show) => writeShowTranslations(show),
      // text / wysiwyg / codeeditor of blocktext fields; HTML at once by the configuration (plan 25)
      richText: this.options.richText ? { ...this.options.richText, autoWysiwyg: this._settings().wysiwygInline } : null,
      selectExtent: this.options.selectExtent,
      selectGeometry: this.options.selectGeometry,
      geoDrawOptions: (field) => this._geoDrawOptions(field),
      editRecord: this.options.editRecord,
      viewRecord: this.options.viewRecord,
      browseRecords: (request, field) => field?.name === '_parent' ? this._browseParent()
        : this.options.browseRecords?.(this._childRequest(request, field)),
      // the record manager kept per field (2026-11-03); not for the parent (its own browse)
      createRecordBrowser: typeof this.options.createRecordBrowser === 'function'
        ? (request, field) => (field?.name === '_parent' ? null : this.options.createRecordBrowser(this._childRequest(request, field)))
        : undefined,
      addRecord: typeof this.options.addRecord === 'function'
        ? (rectypeId, context) => this.options.addRecord(rectypeId, this._childContext(context?.fieldId)) : undefined,
      fileUrl: this.options.fileUrl,
      editFile: this.options.editFile,
      fileViewer: this.options.fileViewer,
      readOnly: this._readOnly,
      specialEditors: this.options.specialEditors || {},
      specialContext: () => ({ record: this.record, rectypeId: this.rectypeId }),
      relationships: this._relationshipService(),
      textPolicy: (field) => ({
        allowCode: allowsStoredCode(this.dbdefs, this.rectypeId, field.dty),
        codeField: isStoredCodeField(this.dbdefs, field.dty)
      }),
      // very large records (plan 23 §4.1, §4.4): widgets of a group when it is shown,
      // inputs of the first "Limit values per field" values
      lazyGroups: true,
      valueLimit: this._limits().values
    }).render();
    this._renderParentWarning();
    this.options.onFormReady?.(this);
    const preview = this.record && typeof this.options.preview === 'function' ? this.options.preview(this.record) : null;
    if (preview) {
      const box = document.createElement('div');
      box.className = 'h-record-editor-preview';
      box.append(preview);
      this.body.append(box);
    }
  }

  /** Missing-parent or lookup-error message, independent of the help visibility setting. */
  _renderParentWarning() {
    const host = this.editForm?.getFieldWidget('_parent')?.container;
    host?.querySelector('.h-record-editor-parent-warning')?.remove();
    if (!host || !this._parentField || this._parents.length) return;
    if (!this._parentError && this._selectedParent() > 0) return;
    const note = document.createElement('div');
    note.className = 'h-record-editor-parent-warning h-i18n';
    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-triangle-exclamation';
    const message = this._parentError ? $HR('The parents could not be loaded')
      : this.options.parentContext ? $HR('The child will be linked when the parent record is saved')
        : $HR('Please define a parent record');
    note.append(icon, document.createTextNode(` ${message}`));
    if (this._parentError) {
      const retry = document.createElement('button');
      retry.type = 'button'; retry.className = 'h-btn h-i18n'; retry.textContent = $HR('Retry');
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        try {
          await this._loadParents();
          await this.editForm.updateField('_parent', this._parentField);
          const ids = [...new Set(this._parents.map(({ record }) => Number(record.rec_ID)))];
          if (ids.length) await this.editForm.setValue('_parent', ids);
          this._renderParentWarning();
        } catch (error) {
          retry.disabled = false;
          this._showMessages([{ severity: 'error', message: error?.message || $HR('The parents could not be loaded') }]);
        }
      });
      note.append(retry);
    }
    host.append(note);
  }

  /** @returns {{fields: number, values: number, thumbs: number, links: number}} The record view limits (plan 23). */
  _limits() {
    return normalizeRecordLimits(this.options.limits);
  }

  /**
   * Relationships of the relmarker fields of a saved record (plan 22).
   *
   * @returns {Promise<{severity: string, message: string}|null>} An error when they could not be
   *          loaded, a warning when the record has more than were loaded (plan 23), else null.
   */
  async _loadRelmarkers(signal) {
    this._relmarkerStates = new Map();
    const fields = structureFields(this.structure).filter((field) => field.type === 'relmarker');
    if (this.isNew || !fields.length) return null;
    let partial = null;
    try {
      this._relmarkerStates = await loadRelmarkerStates({
        apiClient: this.options.apiClient,
        dbdefs: this.dbdefs,
        recordId: Number(this.record.rec_ID),
        fields,
        signal,
        onPartial: (loaded, total) => { partial = { loaded, total }; }
      });
      if (!partial) return null;
      return {
        severity: 'warning',
        message: `${$HR('The relationship fields show')} ${partial.loaded} ${$HR('of')} ${partial.total} ${$HR('relationships of this record')}`
      };
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      return { severity: 'error', message: `${$HR('The relationships could not be loaded')}: ${error?.message || error}` };
    }
  }

  /** Report the ends of a written relationship as changed records (plan 42). */
  _relationEndsChanged(ids) {
    this.options.apiClient?.onRecordsWritten?.({ kind: 'changed', ids: ids.map(Number) });
  }

  /**
   * The service of the relmarker inputs (HInputRelmarker): a new record is saved before its
   * first relationship (plan 14 §5: no temporary record); relationships are records of their
   * own, saved and deleted at once, with the owner and visibility of this record. A
   * repeatable field is managed in the relations mode of the record manager (`manage`,
   * plan 24, through the host's `browseRecords`).
   */
  _relationshipService() {
    const service = {
      ensureRecord: async () => {
        if (this._readOnly) return null;
        if (this.isNew && !(await this.save())) return null;
        return { id: Number(this.record.rec_ID), rty: this.rectypeId, title: stripTags(this.record.rec_Title) };
      },
      create: async (relationship) => {
        const result = await this.client.insert(relationshipBody(this.dbdefs, { ...relationship, header: this._header() }));
        // both ends show something else now, e.g. the edge in Graph (plan 42)
        this._relationEndsChanged([relationship.source, relationship.target]);
        return Number(result.record?.rec_ID) || 0;
      },
      remove: async (relId) => {
        const result = await this.client.remove(relId);
        this._relationEndsChanged([this.record?.rec_ID]);
        return result;
      },
      load: (relId) => loadRelationship(this.options.apiClient, this.dbdefs, relId, Number(this.record?.rec_ID)),
      fits: (field, relation) => relationFits(field, relation, this.dbdefs),
      changed: () => this._relationshipsChanged()
    };
    if (typeof this.options.browseRecords === 'function') {
      // the relations of one field in the record manager; then the relations of the field
      service.manage = async (field) => {
        const record = await service.ensureRecord();
        if (!record) return null;
        const store = new RecordRelationStore({
          apiClient: this.options.apiClient, dbdefs: this.dbdefs, client: this.client, field, record, header: () => this._header()
        });
        const label = field.label || this.dbdefs?.fieldName?.(this.rectypeId, field.dty) || '';
        await this.options.browseRecords({
          selectMode: 'relations',
          relations: { store },
          title: `${$HR('Relationships')}: ${record.title || `#${record.id}`}${label ? ` (${$HR('Field')}: ${label})` : ''}`
        });
        return store.list();
      };
    }
    return service;
  }

  /**
   * Linked records given by the host (`linkedRecords`, e.g. the records that refer to a
   * registered file): a list of links, "N more" when there are more than shown.
   */
  _renderLinkedList(body) {
    const record = this.record;
    Promise.resolve(this.options.linkedRecords(record)).then((result) => {
      if (this.record !== record) return;
      const records = result?.records || [];
      if (!records.length) {
        body.replaceChildren(note($HR('No linked records')));
        return;
      }
      const list = document.createElement('ul');
      list.className = 'h-record-editor-linked-list';
      // a pen on mouse over edits a linked record (2026-12-10)
      const onEdit = this._linkedEditor(body);
      for (const item of records) {
        const row = document.createElement('li');
        const iconUrl = recordTypeIconUrl({ rec_RecTypeID: item.rec_RecTypeID }, this.options.fileViewer || {});
        if (iconUrl) {
          const icon = document.createElement('img');
          icon.className = 'h-record-editor-type-icon';
          icon.src = iconUrl;
          icon.alt = '';
          row.append(icon);
        }
        const link = document.createElement('a');
        link.href = '#';
        link.className = 'heurist-recordview-resource-link';
        link.textContent = stripTags(item.rec_Title) || `#${item.rec_ID}`;
        link.title = `ID ${item.rec_ID}`;
        this.listen(link, 'click', (event) => {
          event.preventDefault();
          this.options.onOpenRecord?.(Number(item.rec_ID));
        });
        row.append(link);
        if (onEdit) {
          row.classList.add('has-edit');
          row.append(linkEditButton(Number(item.rec_ID), onEdit));
        }
        list.append(row);
      }
      const parts = [list];
      const more = (Number(result.total) || records.length) - records.length;
      if (more > 0) parts.push(note(`${$HR('and')} ${more} ${$HR('more')}`));
      body.replaceChildren(...parts);
      body.classList.toggle('can-open', typeof this.options.onOpenRecord === 'function');
    }).catch((error) => {
      if (this.record === record) body.replaceChildren(note(error?.message || String(error)));
    });
  }

  /** A relationship was added, changed or deleted: keep the states (a new render) and the Linked records. */
  _relationshipsChanged() {
    const names = new Set(structureFields(this.structure).filter((field) => field.type === 'relmarker')
      .map((field) => String(field.name ?? field.dty)));
    for (const [name, state] of this.editForm?.getStates() || []) {
      if (names.has(name)) this._relmarkerStates.set(name, state);
    }
    if (this.linkedBody) this._renderLinkedRecords(this.linkedBody);
    this._emit('h-relmarker-change', { recordId: Number(this.record?.rec_ID) || 0 });
  }

  // ------------------------------------------------------------------- state ---

  /** Ownership of the loaded record, or of a new record (owner: current user). */
  _initialHeader() {
    const record = this.record;
    if (!record) {
      const access = this.options.access || {};
      const owner = Number(access.owner);
      return {
        owner: Number.isFinite(owner) && access.owner != null ? owner : Number(this.dbdefs?.currentUserId?.()) || 0,
        visibility: access.visibility || 'viewable',
        viewGroups: (access.viewGroups || []).map(Number),
        editGroups: []
      };
    }
    return {
      owner: Number(record.rec_OwnerUGrpID) || 0,
      visibility: record.rec_NonOwnerVisibility || 'viewable',
      viewGroups: (record.rec_NonOwnerVisibilityGroups || []).map(Number),
      editGroups: (record.rec_EditGroups || []).map(Number)
    };
  }

  /** Ownership as edited. */
  _header() {
    return this.accessValue ? { ...this.accessValue } : this._initialHeader();
  }

  /** A value changed: tell the host whether there are unsaved changes. */
  _onChange() {
    // a parent chosen in the virtual field: the missing-parent warning goes (plan 26)
    if (this._parentField) this._renderParentWarning();
    this._refreshStructureTree();
    this._syncButtons();
    this._emit('h-record-editor-change', { dirty: this.isDirty() });
  }

  /** After a save: new title and rec_Modified; warnings; nothing unsaved. */
  _afterSave(issues = []) {
    this._renderTitle();
    this._showIssues(issues);
    this._initial = JSON.stringify(this.getRecord());
    this._syncAccessRestore();
    this._syncButtons();
    const warnings = (issues || []).length;
    this._showMessages([{
      severity: 'info',
      message: warnings ? $HR('Saved, with warnings') : $HR('Saved')
    }]);
  }

  /** Disable the buttons while saving. */
  _setBusy(busy) {
    this._saving = busy;
    if (this.saveButton) this.saveButton.disabled = busy;
    if (this.saveCloseButton) this.saveCloseButton.disabled = busy;
    if (this.newButton) this.newButton.disabled = busy;
    this.container?.classList.toggle('is-busy', busy);
    this._syncButtons();
  }

  /**
   * Show the issues of the server next to their fields; header issues in the
   * ownership pane; issues of fields not in the form in the message area.
   */
  _showIssues(issues = []) {
    const header = [];
    const fieldIssues = [];
    for (const issue of issues || []) {
      if (HEADER_FIELDS.has(String(issue.field ?? ''))) header.push(issue);
      else fieldIssues.push(issue);
    }
    // issues of fields not in the form come back for the message area
    const other = this.editForm ? this.editForm.setIssues(fieldIssues) : fieldIssues;
    this.ownershipIssues.replaceChildren(...header.map((issue) => issueElement(issue)));
    // owner/access problems: show them in the Record summary
    if (header.length && this.cardinal) {
      this.cardinal.expand('east');
      if (this.adminSection) this.adminSection.open = true;
    }
    const errors = (issues || []).filter((issue) => issue.severity !== 'warning');
    const summary = errors.length
      ? [{ severity: 'error', message: $HR('Not saved: please correct the marked fields') }]
      : [];
    this._showMessages([...summary, ...other]);
    const first = fieldIssues.find((issue) => !other.includes(issue));
    if (errors.length && first) this._revealField(first.field);
  }

  /**
   * Show messages on top of the footer. Info and warnings go after MESSAGE_DELAY; errors and
   * "Saving…" stay until the next messages (2026-10-27).
   */
  _showMessages(messages) {
    clearTimeout(this._messageTimer);
    const list = messages || [];
    this.messages.replaceChildren(...list.map((issue) => issueElement(issue)));
    if (!list.length || list.some((issue) => issue.busy || !['info', 'warning'].includes(issue.severity))) return;
    this._messageTimer = setTimeout(() => this.messages?.replaceChildren(), MESSAGE_DELAY);
  }

  /** Switch to the tab or open the accordion that holds a field. */
  _revealField(dty) {
    this.editForm?.revealField(String(dty));
  }

  /** Dispatch an editor event on the container. */
  _emit(type, detail) {
    this.container?.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
  }
}

/** @returns {HTMLElement} One message or issue line (`busy`: with the rotating icon). */
function issueElement(issue) {
  const element = document.createElement('div');
  element.className = `h-record-editor-message is-${issue.severity === 'warning' ? 'warning' : issue.severity === 'info' ? 'info' : 'error'}`;
  if (issue.busy) return fillLoading(element, String(issue.message || ''));
  element.textContent = String(issue.message || '');
  return element;
}

/** @returns {string} Text without HTML tags (titles may have markup). */
function stripTags(value) {
  return String(value ?? '').replace(/<[^>]*>/g, '').trim();
}

/**
 * Yes/No question in the common message dialog.
 *
 * @returns {Promise<boolean>} True for Yes.
 */
function confirmDialog(message, title) {
  return askDialog(message, title, [{ label: 'Yes', value: true, primary: true }, { label: 'No', value: false }])
    .then((value) => value === true);
}

/**
 * A question with buttons `{label, value, primary}`: resolves with the value of the chosen one (null when closed).
 * `anchor`: the dialog is shown above this element.
 */
function askDialog(message, title, choices, anchor = null) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (value) => {
      if (answered) return;
      answered = true;
      HMsg.closeMsgDlg();
      resolve(value);
    };
    const dialog = HMsg.showMsgDlg(message, {
      message: true,
      title,
      // above the clicked button, when given
      ...(anchor ? { position: { of: anchor, my: 'center bottom', at: 'center top' } } : {}),
      buttons: choices.map(({ label, value, primary }) => ({
        label, class: primary ? 'h-btn h-btn-primary' : 'h-btn', onClick: () => answer(value)
      }))
    });
    dialog?.addEventListener?.('close', () => answer(null), { once: true });
  });
}

/** A muted note of the Record summary. */
function note(text) {
  const element = document.createElement('div');
  element.className = 'h-record-editor-summary-note';
  element.textContent = text;
  return element;
}

/** A stored date-time (server time) with the browser's local time. */
export function localTime(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  // as the legacy editor (getTimeForLocalTimeZone): the stored time is UTC, the local time beside it
  const date = new Date(`${text.replace(' ', 'T')}${/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? '' : 'Z'}`);
  if (Number.isNaN(date.getTime())) return text;
  const pad = (number) => String(number).padStart(2, '0');
  return `${text} (${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${$HR('local')})`;
}

const SUMMARY_KEY = 'heurist.recordEditor.summaryCollapsed';
const STRUCTURE_KEY = 'heurist.recordEditor.structureCollapsed';
const FIELD_HELP_KEY = 'heurist.recordEditor.showFieldHelp';
const TRANSLATIONS_KEY = 'heurist.recordEditor.showTranslations';

/** Translation rows shown in edit forms (hidden by default, 2026-11-02). */
function readShowTranslations() {
  try { return globalThis.localStorage?.getItem(TRANSLATIONS_KEY) === '1'; } catch { return false; }
}

function writeShowTranslations(shown) {
  try { globalThis.localStorage?.setItem(TRANSLATIONS_KEY, shown ? '1' : '0'); } catch { /* storage may be unavailable */ }
}

/** @returns {boolean} Whether the help texts of the fields are shown ("Show help"; default yes). */
function readShowFieldHelp() {
  try { return globalThis.localStorage?.getItem(FIELD_HELP_KEY) !== '0'; } catch { return true; }
}

/** Remember "Show help". */
function writeShowFieldHelp(shown) {
  try { globalThis.localStorage?.setItem(FIELD_HELP_KEY, shown ? '1' : '0'); } catch { /* storage may be unavailable */ }
}

/** @returns {boolean|null} Whether the user collapsed the Structure pane last time (null: never chosen). */
function readStructureCollapsed() {
  try {
    const value = globalThis.localStorage?.getItem(STRUCTURE_KEY);
    return value === '1' ? true : value === '0' ? false : null;
  } catch {
    return null;
  }
}

/** Remember whether the Structure pane is collapsed. */
function writeStructureCollapsed(collapsed) {
  try { globalThis.localStorage?.setItem(STRUCTURE_KEY, collapsed ? '1' : '0'); } catch { /* storage may be unavailable */ }
}

/** @returns {boolean} Whether the user collapsed the Record summary last time. */
function readSummaryCollapsed() {
  try { return globalThis.localStorage?.getItem(SUMMARY_KEY) === '1'; } catch { return false; }
}

/** Remember whether the Record summary is collapsed. */
function writeSummaryCollapsed(collapsed) {
  try { globalThis.localStorage?.setItem(SUMMARY_KEY, collapsed ? '1' : '0'); } catch { /* storage may be unavailable */ }
}

/** A Font Awesome icon element. */
function iconElement(icon) {
  const element = document.createElement('span');
  element.className = `fa-solid ${icon}`;
  element.setAttribute('aria-hidden', 'true');
  return element;
}

/**
 * Whether two values of a field are the same: empty values are equal, a single value equals a list of
 * it, JSON texts are compared parsed (stored and new JSON may differ in spacing).
 *
 * @param {*} a Value.
 * @param {*} b Value.
 * @returns {boolean}
 */
function sameFieldValue(a, b) {
  const norm = (value) => {
    let v = Array.isArray(value) && value.length === 1 ? value[0] : value;
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
    if (typeof v === 'string') {
      const text = v.trim();
      if (/^[[{]/.test(text)) {
        try { return JSON.stringify(JSON.parse(text)); } catch { /* plain text */ }
      }
      return text;
    }
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  };
  return norm(a) === norm(b);
}
