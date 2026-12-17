/**
 * @file templateField.js
 * @brief The template field (2-922) of the record editor as a selector of the card reports.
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
import { structureFields } from '#shared/data/recordEditStructure.js';

/** Popup modes of a Map Layer, as in the map settings (mapConfigurationForm.json). */
const POPUP_MODES = Object.freeze([
  ['none', 'None'], ['basic', 'Built-in (basic)'], ['builtin', 'Built-in'], ['standard', 'Standard (Legacy)']
]);

/**
 * Whether the structure has a field.
 *
 * @param {object} structure Edit structure.
 * @param {number} dty Field id.
 * @returns {boolean}
 */
export function hasField(structure, dty) {
  return structureFields(structure).some((field) => Number(field.dty) === dty);
}

/**
 * The edit structure with the template field as a select. A report is stored as its record id. A stored template name
 * keeps its value and is shown with the title of its report; a value that is not in the list is added to it, so
 * opening and saving a record never changes the field.
 *
 * @param {object} structure Edit structure (not changed: it is cached).
 * @param {object} options
 * @param {number} options.dty The template field.
 * @param {Array<{value: string, label: string, file?: string}>} options.reports ReportTemplateProvider list.
 * @param {object|null} [options.record] Loaded record.
 * @param {boolean} [options.popupModes=false] Offer the popup modes too (Map Layer).
 * @param {boolean} [options.storeFile=false] Store the template file name, not the id.
 * @returns {object} Changed copy.
 */
export function withTemplateSelector(structure, { dty, reports, record = null, popupModes = false, storeFile = false }) {
  const raw = record?.details?.[String(dty)] ?? [];
  const stored = (Array.isArray(raw) ? raw : [raw])
    .map((item) => String((item && typeof item === 'object' ? item.value : item) ?? '').trim())
    .filter(Boolean);

  const change = (field) => {
    // translated values: the text input stays
    if (Number(field.dty) !== dty || field.multilang) return field;
    const values = field.default ? [...stored, String(field.default).trim()] : stored;
    return {
      ...field,
      type: 'enum',
      mode: 'select',
      terms: templateTerms(reports, values, { popupModes, storeFile }),
      ...(popupModes ? { emptyLabel: $HR('As in map settings') } : {})
    };
  };
  return { ...structure, groups: structure.groups.map((group) => ({ ...group, children: (group.children || []).map(change) })) };
}

/** The choices: popup modes, reports, and the stored values that are none of them. */
function templateTerms(reports, stored, { popupModes, storeFile }) {
  const terms = popupModes ? POPUP_MODES.map(([id, label]) => ({ id, label: $HR(label) })) : [];
  const used = new Set(stored);

  for (const report of reports) {
    const id = String(report.value);
    const names = report.file ? [report.file, `${report.file}.tpl`] : [];
    const label = report.label || id;
    const own = storeFile && report.file ? `${report.file}.tpl` : id;
    // values stored in another form (a name, or the id for a website) keep their form
    const others = [id, ...names].filter((name) => name !== own && used.has(name));
    if (!others.length || used.has(own)) terms.push({ id: own, label });
    for (const name of others) terms.push({ id: name, label });
  }
  const known = new Set(terms.map((term) => term.id));
  for (const value of used) if (!known.has(value)) terms.push({ id: value, label: value });
  return terms;
}
