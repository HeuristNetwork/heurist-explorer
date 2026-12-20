/**
 * @file DefaultFieldsBlock.js
 * @brief *Default fields, used while nothing is selected* above the list of the geographic and time fields (plan 43),
 *        and what an empty list means when the dialog is applied.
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
import { findFieldPaths } from '#shared/data/defaultSourceFields.js';
import { fieldPathTitle } from '#shared/data/fieldPathCodes.js';

/** The default fields of one kind, for one query. */
export class DefaultFieldsBlock {
  /**
   * @param {object} options
   * @param {object} options.dbdefs HDbDefs.
   * @param {'geo'|'time'} options.kind Kind of fields.
   * @param {string[]} [options.defaults] Default codes of the configuration; none = the own fields of the record.
   * @param {(codes: string[]) => void} options.onUse *Use these fields*: the codes become selected fields.
   */
  constructor({ dbdefs, kind, defaults = [], onUse }) {
    this.dbdefs = dbdefs;
    this.kind = kind;
    this.defaults = defaults || [];
    this.onUse = onUse;
    this.stored = [];
    this.recordTypeId = null;
    this.element = null;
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

  /** @returns {string[]} The codes shown: the defaults, or the own fields of the record type. */
  codes() {
    if (this.defaults.length) return this.defaults;
    return this.recordTypeId ? findFieldPaths(this.dbdefs, this.recordTypeId, { kind: this.kind, maxDepth: 0 }) : [];
  }

  /**
   * @param {number|null} recordTypeId Record type of the query.
   * @returns {HTMLElement} The block.
   */
  render(recordTypeId) {
    this.recordTypeId = recordTypeId;
    const codes = this.codes();
    const element = document.createElement('div');
    element.className = 'h-qse-defaults h-muted';
    const text = document.createElement('span');
    text.className = 'h-qse-defaults-text';
    text.textContent = `${$HR('Default fields, used while nothing is selected')}: ${
      codes.map((code) => fieldPathTitle(code, this.dbdefs)).join('; ') || $HR('none')}`;
    element.append(text);
    if (codes.length) {
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'h-btn h-btn-small';
      use.textContent = $HR('Use these fields');
      use.title = $HR('Select the default fields, to remove some of them or to add others');
      use.addEventListener('click', () => this.onUse?.([...codes]));
      element.append(use);
    }
    this.element = element;
    return element;
  }

  /** @param {boolean} on Shown: a record type and nothing selected. */
  show(on) {
    if (this.element) this.element.hidden = !on || !this.recordTypeId;
  }
}

/** Whether two lists have the same codes, in any order. */
function sameCodes(a, b) {
  return a.length === b.length && a.every((code) => b.includes(code));
}
