/**
 * @file MapDocumentSelector.js
 * @brief Renders mutually exclusive MapDocument choices.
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

import { $HR } from '#shared/ui';
import { CONTROLS_LOCKED } from './SourceActions.js';

/** Selectors made so far: every one has its own group of radio buttons (a page can have a map and a timeline, plan 44). */
let selectorCount = 0;

/** Renders the list of MapDocuments available to the current map, with selection and edit controls. */
export class MapDocumentSelector {
  /**
   * @param {{api: object, container: HTMLElement, dynamicExtent?: boolean}} options `api` is the map's public API;
   *        `container` is the element the document list renders into; `dynamicExtent` false: no button *Zoom to map
   *        document extent* for the Workspace (dynamic) document.
   */
  constructor({ api, container, dynamicExtent = true }) {
    this.dynamicExtent = dynamicExtent;
    this.api = api;
    this.container = container;
    this.radioName = `heurist-map-document-${++selectorCount}`;
  }

  /**
   * Render the MapDocument list, with the active document's content inline.
   *
   * @param {Array<object>} documents Map documents available to the current map.
   * @param {*} activeId Id of the currently active document.
   * @param {Function} [createActiveContent] Returns extra content to render for the active document.
   * @param {{editingEnabled?: boolean, onEditDocument?: Function|null, onActivateDocument?: Function|null,
   *        onSwitchOff?: Function|null, locked?: boolean}} [options] `onSwitchOff`: the list starts with the choice *Off*;
   *        `locked`: the choice is shown but disabled (a story map leads the module, plan 44).
   * @returns {void}
   */
  render(documents, activeId, createActiveContent, { editingEnabled = false, onEditDocument = null, onActivateDocument = null, onSwitchOff = null, locked = false } = {}) {
    this.container.replaceChildren();
    if (onSwitchOff && documents.length) {
      this.container.append(createOffBlock(!documents.some((item) => String(item.id) === String(activeId)), onSwitchOff, locked, this.radioName));
    }
    for (const item of documents) {
      const active = String(item.id) === String(activeId);
      const block = document.createElement('div');
      block.className = `heurist-map-document-block${active ? ' active' : ''}`;
      block.append(createRow(item, active, this.api, {
        editingEnabled, onEditDocument, onActivateDocument, locked, radioName: this.radioName, zoomable: this.dynamicExtent || item.persistent !== false
      }));
      if (active && createActiveContent) {
        const content = createActiveContent(item);
        if (content) block.append(content);
      }
      this.container.append(block);
    }
    if (!documents.length) this.container.append(createEmpty('No map documents'));
  }
}

/**
 * Build the choice *Off*: no map document is shown.
 *
 * @param {boolean} checked Whether no document of the list is shown now.
 * @param {Function} onSwitchOff Called when it is selected.
 * @param {boolean} [locked] Shown but disabled.
 * @param {string} [radioName] Name of the radio group.
 * @returns {HTMLElement} The block element.
 */
function createOffBlock(checked, onSwitchOff, locked = false, radioName = 'heurist-map-document') {
  const block = document.createElement('div');
  block.className = 'heurist-map-document-block';
  const row = document.createElement('div');
  row.className = 'heurist-map-document-row';
  const label = document.createElement('label');
  label.className = 'heurist-map-row-main';
  label.title = $HR(locked ? CONTROLS_LOCKED : 'Hide the map document');
  const selector = document.createElement('input');
  selector.type = 'radio';
  selector.className = 'h-checkbox';
  selector.name = radioName;
  selector.checked = checked;
  selector.disabled = locked;
  selector.addEventListener('change', () => { if (selector.checked) onSwitchOff(); });
  const title = document.createElement('span');
  title.className = 'heurist-map-document-title';
  title.textContent = $HR('Off');
  label.append(selector, title);
  row.append(label);
  block.append(row);
  return block;
}

/**
 * Build one MapDocument row (selection control, status, title, and actions).
 *
 * @param {object} item MapDocument list entry.
 * @param {boolean} active Whether this document is currently active.
 * @param {object} api Map's public API.
 * @param {{editingEnabled?: boolean, onEditDocument?: Function|null, onActivateDocument?: Function|null,
 *        locked?: boolean, zoomable?: boolean, radioName?: string}} [options] `locked`: the radio button is disabled; `zoomable`: with the
 *        button *Zoom to map document extent*.
 * @returns {HTMLElement} The row element.
 */
function createRow(item, active, api, {
  editingEnabled = false, onEditDocument = null, onActivateDocument = null, locked = false, zoomable = true,
  radioName = 'heurist-map-document'
} = {}) {
  const row = document.createElement('div');
  row.className = 'heurist-map-document-row';

  const label = document.createElement('label');
  label.className = 'heurist-map-row-main';
  const isLoading = item.activating === true || item.loadState === 'loading';
  let selector;
  if (isLoading) {
    selector = document.createElement('span');
    selector.className = 'heurist-map-document-selector-spinner';
    selector.innerHTML = '<span class="heurist-map-spinner" aria-hidden="true"></span>';
    selector.title = $HR('Loading map document');
    selector.setAttribute('aria-label', $HR('Loading map document'));
  } else {
    selector = document.createElement('input');
    selector.type = 'radio';
    selector.classList.add('h-checkbox');
    selector.name = radioName;
    selector.checked = active;
    selector.disabled = locked;
    if (locked) selector.title = $HR(CONTROLS_LOCKED);
    selector.setAttribute('aria-label', `${$HR('Activate')} ${item.title}`);
    selector.addEventListener('change', () => {
      if (selector.checked) {
        onActivateDocument?.(item.id);
        api.activateMapDocument(item.id).catch(() => {});
      }
    });
  }

  const status = createDocumentStatus(item);
  const title = document.createElement('span');
  title.className = 'heurist-map-document-title';
  title.textContent = item.title;
  title.title = item.error?.message || item.title;
  label.append(selector, status, title);

  const actions = document.createElement('span');
  actions.className = 'heurist-map-row-actions';
  if (zoomable) {
    actions.append(iconButton('fa-solid fa-magnifying-glass-plus', 'Zoom to map document extent', () => api.zoomToMapDocument(item.id)));
  }
  if (active) actions.append(iconButton('fa-solid fa-rotate', 'Reload map document', () => api.reloadMapDocument(item.id).catch(() => {})));
  if (editingEnabled && item.persistent !== false && typeof onEditDocument === 'function') {
    actions.append(iconButton('fa-solid fa-pencil', 'Edit map document', () => onEditDocument(item.id)));
  }
  row.append(label, actions);
  return row;
}

/**
 * Build a document's loading/error status indicator.
 *
 * @param {object} item MapDocument list entry.
 * @returns {HTMLElement} The status element.
 */
function createDocumentStatus(item) {
  const status = document.createElement('span');
  status.className = 'heurist-map-document-status';
  if (item.loadState === 'error') {
    status.innerHTML = '<span class="fa-solid fa-triangle-exclamation" aria-hidden="true"></span>';
    status.classList.add('state-error');
    status.title = item.error?.message || $HR('Map document loading failed');
  }
  return status;
}

/**
 * Build a small icon-only action button.
 *
 * @param {string} icon Font Awesome icon class.
 * @param {string} title Localizable tooltip/aria-label text.
 * @param {Function} handler Click handler.
 * @returns {HTMLButtonElement} The button element.
 */
function iconButton(icon, title, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'heurist-icon-button';
  button.title = $HR(title);
  button.setAttribute('aria-label', $HR(title));
  button.innerHTML = `<span class="${icon}" aria-hidden="true"></span>`;
  button.addEventListener('click', (event) => { event.stopPropagation(); handler(event); });
  return button;
}

/**
 * Build the "no documents" empty-state element.
 *
 * @param {string} text Localizable empty-state text.
 * @returns {HTMLElement} The empty-state element.
 */
function createEmpty(text) {
  const element = document.createElement('div');
  element.className = 'heurist-map-empty h-i18n';
  element.textContent = $HR(text);
  return element;
}
