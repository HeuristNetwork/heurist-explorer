/**
 * @file DefaultFieldsBlock.js
 * @brief *Use own fields* and the default fields of linked records above the list of the geographic and time fields
 *        (plan 43), and what an empty list means when the dialog is applied.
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

import { $HR } from '#shared/ui';
import { findFieldPaths, isOwnFieldCode } from '#shared/data/defaultSourceFields.js';
import { fieldPathTitle } from '#shared/data/fieldPathCodes.js';

/** The default fields of one kind, for one query. */
export class DefaultFieldsBlock {
  /**
   * @param {object} options
   * @param {object} options.dbdefs HDbDefs.
   * @param {'geo'|'time'} options.kind Kind of fields.
   * @param {string[]} [options.defaults] Default codes of the configuration; none = the own fields of the record.
   * @param {(codes: string[]) => void} options.onUse *Use own fields*: the codes are added to the selected fields.
   */
  constructor({ dbdefs, kind, defaults = [], onUse }) {
    this.dbdefs = dbdefs;
    this.kind = kind;
    this.defaults = defaults || [];
    this.onUse = onUse;
    this.stored = [];
    this.recordTypeId = null;
    this.element = null;
    this.linkedElement = null;
  }

  /**
   * The stored fields. Those equal to the defaults are shown as defaults, not as selected fields.
   *
   * @param {string[]} codes Stored codes.
   * @returns {string[]} Codes to show as selected.
   */
  open(codes) {
    this.stored = [...codes];
    return this.defaults.length && sameCodes(codes, this.defaults) ? [] : codes;
  }

  /**
   * The codes to store. Nothing selected: an empty stored list and the stored defaults stay as they are; removed fields
   * give the defaults back.
   *
   * @param {string[]} selected Selected codes.
   * @returns {string[]}
   */
  result(selected) {
    if (selected.length || !this.stored.length) return selected;
    return sameCodes(this.stored, this.defaults) ? [...this.stored] : [...this.defaults];
  }

  /** @returns {string[]} The own fields of the record type. */
  ownCodes() {
    return this.recordTypeId ? findFieldPaths(this.dbdefs, this.recordTypeId, { kind: this.kind, maxDepth: 0 }) : [];
  }

  /**
   * @param {number|null} recordTypeId Record type of the query.
   * @returns {HTMLElement} The block.
   */
  render(recordTypeId) {
    this.recordTypeId = recordTypeId;
    const own = this.ownCodes();
    const element = document.createElement('div');
    element.className = 'h-qse-defaults h-muted';
    element.hidden = !recordTypeId;
    const row = document.createElement('div');
    row.className = 'h-qse-defaults-own';
    const text = document.createElement('span');
    text.className = 'h-qse-defaults-text';
    text.textContent = own.length ? this._titles(own) : $HR('No own fields');
    if (own.length) {
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'h-btn h-btn-small';
      use.textContent = `${$HR('Use own fields')}:`;
      use.title = $HR('Add the fields of the records themselves to the selected fields');
      use.addEventListener('click', () => this.onUse?.(own));
      row.append(use);
    }
    row.append(text);
    element.append(row);

    const linked = this.defaults.filter((code) => !isOwnFieldCode(code));
    this.linkedElement = null;
    if (linked.length) {
      this.linkedElement = document.createElement('div');
      this.linkedElement.className = 'h-qse-defaults-text';
      this.linkedElement.textContent = `${$HR('Also used while nothing is selected, from linked records')}: ${this._titles(linked)}`;
      element.append(this.linkedElement);
    }
    this.element = element;
    return element;
  }

  /** @param {boolean} on Nothing is selected: the default fields of linked records are shown. */
  show(on) {
    if (this.linkedElement) this.linkedElement.hidden = !on;
  }

  /** Titles of field codes in one line. */
  _titles(codes) {
    return codes.map((code) => fieldPathTitle(code, this.dbdefs)).join('; ');
  }
}

/**
 * The own fields that are not selected yet. An own field may be stored without its record type.
 *
 * @param {string[]} own Codes of the own fields.
 * @param {string[]} selected Selected codes.
 * @returns {string[]}
 */
export function missingOwnFields(own, selected) {
  return own.filter((code) => !selected.includes(code) && !selected.includes(code.split(':')[1]));
}

/** Whether two lists have the same codes, in any order. */
function sameCodes(a, b) {
  return a.length === b.length && a.every((code) => b.includes(code));
}
