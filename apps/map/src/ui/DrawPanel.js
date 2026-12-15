/**
 * @file DrawPanel.js
 * @brief Compact controls for an active map drawing session.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { showMapMessage } from './mapMessages.js';
import { $HR, applyI18n } from '#shared/ui';

/** Local storage key of the collapsed state of the panel (plan 27q5). */
const COLLAPSED_KEY = 'heurist-map-draw-panel-collapsed';

/**
 * Compact floating panel exposing controls for an active map drawing session. It can be collapsed to a column of icon
 * buttons (plan 27q5, 2026-12-14); the state is kept in the browser.
 */
export class DrawPanel {
  /**
   * @param {{api: object, container: HTMLElement}} options `api` is the map's public API;
   *        `container` is the element the panel mounts into.
   */
  constructor({ api, container }) {
    this.api = api;
    this.container = container;
    this.element = null;
  }

  /**
   * Build and mount the panel.
   *
   * @returns {DrawPanel} `this`, for chaining.
   */
  mount() {
    const panel = document.createElement('aside');
    panel.className = 'heurist-map-draw-panel h-compact';
    stopMapInteraction(panel);
    this.toggleButton = action('Collapse', () => this.setCollapsed(!this.collapsed), 'heurist-map-draw-panel-toggle', 'fa-angles-right');
    // Allow multiple objects: a toggle button, so it is an icon too when collapsed
    this.multipleControl = action('Allow multiple objects', () => {
      const pressed = this.multipleControl.getAttribute('aria-pressed') !== 'true';
      this.setMultiple(pressed);
      void this.api.setDrawingOptions({ allowMultiple: pressed });
    }, 'heurist-map-draw-panel-multiple', 'fa-clone');
    this.standardControls = [
      this.multipleControl,
      action('Set style', () => this.api.editDrawingStyle(), '', 'fa-palette'),
      action('Add Geometry', () => this.openGeometryEditor('add'), '', 'fa-upload'),
      action('Get Geometry', () => this.openGeometryEditor('get'), '', 'fa-download'),
      action('Zoom to drawing', () => this.api.zoomToDrawing(), '', 'fa-magnifying-glass'),
      action('Clear all', () => this.api.clearDrawing(), '', 'fa-eraser')
    ];
    this.cancelButton = action('Cancel', () => this.api.cancelDrawing(), '', 'fa-xmark');
    this.finishButton = action('Save', () => this.api.finishDrawing(), 'primary', 'fa-check');
    panel.append(this.toggleButton, ...this.standardControls, this.cancelButton, this.finishButton);
    this.container.append(panel);
    applyI18n(panel);
    this.element = panel;
    this.setCollapsed(readCollapsed());
    this.sessionHandler = (event) => {
      this.setMultiple(event.detail?.options?.allowMultiple === true);
      this.applySessionOptions(event.detail?.options || {});
    };
    this.container.addEventListener('heurist-map-drawing-session-started', this.sessionHandler);
    return this;
  }

  /**
   * Collapse the panel to icon buttons, or expand it (the labels shown).
   *
   * @param {boolean} collapsed
   * @returns {void}
   */
  setCollapsed(collapsed) {
    this.collapsed = collapsed === true;
    this.element?.classList.toggle('is-collapsed', this.collapsed);
    const label = $HR(this.collapsed ? 'Expand' : 'Collapse');
    this.toggleButton.title = label;
    this.toggleButton.setAttribute('aria-label', label);
    this.toggleButton.setAttribute('aria-expanded', String(!this.collapsed));
    this.toggleButton.querySelector('.heurist-map-draw-panel-label').textContent = label;
    this.toggleButton.querySelector('i').className = `fa-solid ${this.collapsed ? 'fa-angles-left' : 'fa-angles-right'}`;
    try {
      globalThis.localStorage?.setItem(COLLAPSED_KEY, this.collapsed ? '1' : '0');
    } catch {
      // storage refused (private mode): the state is not kept
    }
  }

  /** @private The state of Allow multiple objects. */
  setMultiple(on) {
    this.multipleControl.setAttribute('aria-pressed', String(on === true));
    this.multipleControl.classList.toggle('is-active', on === true);
  }

  /**
   * Show/hide and relabel controls to match the active drawing session mode.
   *
   * @param {object} options Drawing session options (`{ mode, hostActions }`).
   * @returns {void}
   */
  applySessionOptions(options) {
    const mode = options.mode || 'full';
    const bboxExtent = mode === 'image' || mode === 'rectangle' || mode === 'filter';
    for (const control of this.standardControls) control.hidden = bboxExtent;
    // the host saves and cancels (the story places editor, plan 27q5)
    this.cancelButton.hidden = options.hostActions === true;
    this.finishButton.hidden = options.hostActions === true;
    const finish = $HR(mode === 'image' ? 'Apply image extent'
      : mode === 'rectangle' ? 'Save extent'
        : mode === 'filter' ? 'Apply Extent' : 'Save');
    this.finishButton.querySelector('.heurist-map-draw-panel-label').textContent = finish;
    this.finishButton.title = finish;
    this.finishButton.setAttribute('aria-label', finish);
  }

  /**
   * Open the "Add Geometry" or "Get Geometry" dialog.
   *
   * @param {'add'|'get'} mode Dialog mode.
   * @returns {void}
   */
  openGeometryEditor(mode) {
    this.geometryDialog?.close();
    this.geometryDialog?.remove();
    const dialog = document.createElement('dialog');
    dialog.className = 'h-dialog';
    const header = document.createElement('header');
    header.className = 'h-dialog-header';
    const heading = document.createElement('h2');
    heading.className = 'h-dialog-title h-i18n';
    heading.textContent = $HR(mode === 'add' ? 'Add Geometry' : 'Get Geometry');
    const textarea = document.createElement('textarea');
    textarea.className = 'h-input';
    textarea.style.resize = 'vertical';
    textarea.rows = 12;
    textarea.setAttribute('aria-label', heading.textContent);
    textarea.placeholder = mode === 'add' ? $HR('Paste WKT or GeoJSON') : '';
    const body = document.createElement('div');
    body.className = 'h-dialog-body h-stack';
    body.style.gap = 'var(--h-gap)';
    const controls = document.createElement('footer');
    controls.className = 'h-dialog-footer';
    let formatControl = null;
    const close = () => dialog.close();
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (this.geometryDialog === dialog) this.geometryDialog = null;
    });
    dialog.setAttribute('aria-label', heading.textContent);
    const closeButton = action('×', close, 'h-dialog-close');
    closeButton.setAttribute('aria-label', $HR('Close'));
    header.append(heading, closeButton);
    stopMapInteraction(dialog);

    if (mode === 'add') {
      controls.append(
        action('Cancel', close),
        action('Apply', async () => {
          try {
            await this.api.setDrawing(textarea.value, { clear: false, zoom: true });
            close();
          } catch (exception) {
            showMapMessage(exception, { error: true, title: 'Geometry error' });
          }
        }, 'h-btn-primary')
      );
    } else {
      const format = radioGroup('drawing-output-format', [
        ['wkt', 'WKT'], ['geojson', 'GeoJSON']
      ]);
      const refresh = () => {
        const result = this.api.getDrawing();
        textarea.value = !result ? '' : format.value() === 'geojson'
          ? JSON.stringify(result.geojson, null, 2) : result.wkt;
      };
      format.element.addEventListener('change', refresh);
      textarea.readOnly = true;
      formatControl = format.element;
      controls.append(action('Close', close));
      refresh();
    }

    if (formatControl) body.append(formatControl);
    body.append(textarea);
    dialog.append(header, body, controls);
    this.container.append(dialog);
    applyI18n(dialog);
    this.geometryDialog = dialog;
    dialog.showModal();
    textarea.focus();
  }

  /**
   * Remove the panel and any open dialog, and detach listeners.
   *
   * @returns {void}
   */
  destroy() {
    if (this.sessionHandler) {
      this.container.removeEventListener('heurist-map-drawing-session-started', this.sessionHandler);
    }
    this.element?.remove();
    this.geometryDialog?.close();
    this.geometryDialog?.remove();
    this.element = this.multipleControl = this.toggleButton = this.sessionHandler = this.geometryDialog = null;
  }
}

/**
 * Build a group of mutually exclusive radio inputs.
 *
 * @param {string} name Shared `name` attribute for the radio group.
 * @param {Array<[string, string]>} values `[value, label]` pairs; the first is selected by default.
 * @returns {{element: HTMLElement, value: Function}} The group element and a getter for the selected value.
 */
function radioGroup(name, values) {
  const element = document.createElement('div');
  element.className = 'h-inline';
  const controls = values.map(([value, label], index) => {
    const row = document.createElement('label');
    row.className = 'h-inline';
    const input = document.createElement('input');
    input.className = 'h-checkbox';
    input.type = 'radio';
    input.name = name;
    input.value = value;
    input.checked = index === 0;
    const text = document.createElement('span'); text.className = 'h-i18n'; text.textContent = label;
    row.append(input, text);
    element.append(row);
    return input;
  });
  return { element, value: () => controls.find((item) => item.checked)?.value || values[0][0] };
}

/**
 * Stop pointer/touch events on an element from reaching the underlying map.
 *
 * @param {HTMLElement} element Element to isolate from map interaction.
 * @returns {void}
 */
function stopMapInteraction(element) {
  for (const eventName of ['mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'wheel',
    'touchstart', 'touchmove', 'touchend']) {
    element.addEventListener(eventName, (event) => event.stopPropagation());
  }
}

/**
 * Build a button that runs an async handler and surfaces failures as a map error message.
 *
 * @param {string} label Localizable button label (also the tip, for the collapsed panel).
 * @param {Function} handler Click handler; may be async.
 * @param {string} [className] Additional CSS class(es).
 * @param {string} [icon] Font Awesome icon class: the button gets the icon and the label in its own span.
 * @returns {HTMLButtonElement} The button element.
 */
function action(label, handler, className = '', icon = '') {
  const button = document.createElement('button');
  button.type = 'button';
  if (icon) {
    button.className = `${className} h-btn`.trim();
    const glyph = document.createElement('i');
    glyph.className = `fa-solid ${icon}`;
    glyph.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'heurist-map-draw-panel-label h-i18n';
    text.textContent = $HR(label);
    button.append(glyph, text);
    button.title = $HR(label);
    button.setAttribute('aria-label', $HR(label));
  } else {
    button.className = `${className} h-btn h-i18n`.trim();
    button.textContent = $HR(label);
  }
  button.addEventListener('click', async () => {
    try { await handler(); } catch (error) { showMapMessage(error, { error: true, title: 'Map error' }); }
  });
  return button;
}

/** @returns {boolean} The panel was collapsed the last time. */
function readCollapsed() {
  try {
    return globalThis.localStorage?.getItem(COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}
