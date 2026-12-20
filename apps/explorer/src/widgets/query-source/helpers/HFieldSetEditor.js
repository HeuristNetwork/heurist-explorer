/**
 * @file HFieldSetEditor.js
 * @brief Ordered Data-presentation column field-set editor built on HFieldTree.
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

import { HFieldSelectionEditor } from './HFieldSelectionEditor.js';
import { fieldCodeLabel } from './fieldPathUtils.js';
import { $HR } from '#shared/ui';

/** Ordered Data-presentation column field-set editor built on HFieldTree. */
export class HFieldSetEditor extends HFieldSelectionEditor {
  /** @param {object} [options] Forwarded to HFieldSelectionEditor; `title`, `includeHeaders`, `allowReorder` and `multiSelect` are fixed. */
  constructor(options = {}) { super({ ...options, title: 'Column fields', includeHeaders: true, allowReorder: true, multiSelect: true }); }

  /** @returns {Array} A clone of the selected columns, stripped of the internal `_type` hint. */
  getValue() {
    return this.fields.map(({ _type, ...field }) => ({ ...field }));
  }

  /** @returns {string} Hint of the dialog (plan 43). */
  get hint() {
    return 'The selected fields are the columns of the result list in Table view. If no fields are selected, only the title and the record type are shown.';
  }

  /** The selected columns under a header row: Field, Header, Width (2026-10-18). */
  _renderRows() {
    super._renderRows();
    if (!this._rows || !this.fields.length) return;
    const head = document.createElement('div');
    head.className = 'h-qse-fieldset-row h-qse-fieldset-head';
    for (const text of ['', '', 'Field', 'Header', 'Width', '']) {
      const cell = document.createElement('span');
      if (text) {
        cell.className = 'h-i18n';
        cell.textContent = $HR(text);
      }
      head.append(cell);
    }
    this._rows.prepend(head);
  }

  _row(field, index) {
    const row = document.createElement('div');
    row.className = 'h-qse-fieldset-row';
    row.dataset.field = field.field;
    this._enableDrag(row, index);
    const drag = this._dragHandle();

    const visible = document.createElement('input');
    visible.type = 'checkbox';
    visible.checked = field.visible !== false;
    visible.title = $HR('Visible');
    visible.addEventListener('change', () => { field.visible = visible.checked; });

    const name = document.createElement('span');
    name.className = 'h-qse-fieldset-name';
    name.textContent = fieldCodeLabel(field.field, this.dbdefs) || field.title || field.field;
    if (field.ext) name.textContent += ` [${field.ext}]`;
    name.title = field.ext ? `${field.field} (${field.ext})` : field.field;

    const title = document.createElement('input');
    title.type = 'text';
    title.className = 'h-input h-qse-fieldset-title';
    title.value = field.title || fieldCodeLabel(field.field, this.dbdefs) || '';
    title.placeholder = $HR('Column title');
    title.addEventListener('input', () => { field.title = title.value || null; });

    const width = document.createElement('input');
    width.type = 'text';
    width.className = 'h-input h-qse-fieldset-width';
    width.value = field.width || '';
    width.placeholder = $HR('Auto');
    width.title = $HR('Width');
    width.addEventListener('input', () => { field.width = width.value || null; });

    // aggregation is not offered here (Crosstabs); a stored value is kept in the field
    const remove = smallButton('×', $HR('Remove'), () => { this.fields.splice(index, 1); this._renderRows(); });
    row.append(drag, visible, name, title, width, remove);
    return row;
  }
}

function smallButton(text, title, onClick) {
  const button = document.createElement('button'); button.type = 'button';
  button.className = 'h-btn h-btn-small h-qse-helper-icon'; button.textContent = text; button.title = title;
  button.addEventListener('click', onClick); return button;
}
