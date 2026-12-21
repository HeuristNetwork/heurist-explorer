/**
 * @file HTimeFieldSelector.js
 * @brief Direct/linked date and year field selector used by Timeline Query Source profile.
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
import { DefaultFieldsBlock, missingOwnFields } from './DefaultFieldsBlock.js';
import { fieldListItems } from './fieldListItems.js';
import { fieldCodeLabel, fieldPathCode, normalizeFieldDescriptors } from './fieldPathUtils.js';
import { fieldPathTitle } from '#shared/data/fieldPathCodes.js';

/**
 * Direct/linked date and year field selector used by Timeline Query Source profile. The fields are marked in a list
 * (paths up to two links) or in the field tree; without a selected field the default fields are used (plan 43).
 */
export class HTimeFieldSelector extends HFieldSelectionEditor {
  /**
   * @param {object} [options] Forwarded to HFieldSelectionEditor; `title` and the date/year selection settings are fixed.
   * @param {string[]} [options.defaults] Default codes of the configuration for this query.
   */
  constructor({ defaults = [], ...options } = {}) {
    super({ ...options, title: 'Time fields', selectableTypes: ['date', 'year'], hideUnselectable: true, allowReorder: false, showSort: false });
    this.defaultFields = new DefaultFieldsBlock({
      dbdefs: this.dbdefs, kind: 'time', defaults,
      onUse: (codes) => {
        const missing = missingOwnFields(codes, this.fields.map((item) => item.field));
        this.fields.push(...normalizeFieldDescriptors(missing, this.dbdefs));
        this._renderRows();
      }
    });
  }

  /** @returns {string} Hint of the dialog. */
  get hint() {
    return 'The selected date fields are shown on the Timeline. A start and an end date of one record make one period.';
  }

  /** @inheritdoc */
  setValue(value) {
    const fields = normalizeFieldDescriptors(value, this.dbdefs);
    const shown = this.defaultFields.open(fields.map((item) => item.field));
    return super.setValue(shown.length ? fields : []);
  }

  /** @returns {Array} The selected fields; nothing selected: see `DefaultFieldsBlock#result`. */
  getValue() {
    if (this.fields.length) return super.getValue();
    return normalizeFieldDescriptors(this.defaultFields.result([]), this.dbdefs);
  }

  /** @inheritdoc */
  render() {
    super.render();
    this._rows.before(this.defaultFields.render(this.recordTypeId));
    this._renderRows();
    return this;
  }

  /** @inheritdoc */
  _treeScope() {
    const codes = this.fields.map((item) => item.field);
    return {
      openDepth: 2,
      relationTypes: true,
      openCodes: codes,
      listItems: fieldListItems(this.dbdefs, this.recordTypeId, 'time', codes),
      multiSelect: true,
      marks: {
        has: (path) => this._indexOf(path) >= 0,
        toggle: (path) => {
          const index = this._indexOf(path);
          if (index >= 0) this.fields.splice(index, 1);
          else this._addPath(path);
          this._renderRows();
        }
      }
    };
  }

  /** Position of a tree path in the list; an own field may be stored without its record type. */
  _indexOf(path) {
    const code = fieldPathCode(path, this.recordTypeId);
    return this.fields.findIndex((item) => item.field === code || `${this.recordTypeId}:${item.field}` === code);
  }

  /** @inheritdoc */
  _renderRows() {
    super._renderRows();
    this.tree.refreshMarks();
    this.defaultFields.show(!this.fields.length);
  }

  /** @inheritdoc */
  _row(field, index) {
    const title = fieldPathTitle(field.field, this.dbdefs) || fieldCodeLabel(field.field, this.dbdefs);
    return super._row({ ...field, title }, index);
  }
}
