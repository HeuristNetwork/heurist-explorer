/**
 * @file sameNameWarning.js
 * @brief A warning below the name input of a form while another item of the current list has the same name (plan 21b,
 *        review 4). It does not prevent the save: names need not be unique, and only the loaded list is checked.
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

import { $HR } from '../../ui/i18n/HResource.js';
import { splitLanguage } from '../../data/recordEditValues.js';

/** A name to compare: without the language code, case and outer spaces. */
const plain = (name) => splitLanguage(name).text.trim().toLowerCase();

/**
 * Watch the name field of a form.
 *
 * @param {import('./HEditForm.js').HEditForm} form A rendered form.
 * @param {string|number} name The name field.
 * @param {string[]} names Names of the other items (not of the edited one).
 * @returns {HTMLElement|null} The warning, hidden when the name is not used; null without the field.
 */
export function watchSameName(form, name, names) {
  const host = form?.getFieldWidget?.(String(name))?.container;
  if (!host) return null;
  const taken = new Set((names || []).map(plain).filter(Boolean));
  const warning = document.createElement('div');
  warning.className = 'h-edit-field-issue is-warning h-edit-same-name';
  warning.setAttribute('role', 'status');
  warning.textContent = $HR('This name is already used in the list');

  const show = (values) => {
    warning.hidden = !values.some((value) => taken.has(plain(value?.value ?? value ?? '')));
    // a value set by the host draws the field again, without the warning
    if (warning.parentElement !== host) host.append(warning);
  };
  const showStored = () => show([form.getValue(String(name))].flat());
  // while typing the form has still the value before
  host.addEventListener('input', (event) => show([event.target?.value]));
  form.container.addEventListener('h-edit-form-change', (event) => {
    if (String(event.detail?.name) === String(name)) showStored();
  });
  showStored();
  return warning;
}
