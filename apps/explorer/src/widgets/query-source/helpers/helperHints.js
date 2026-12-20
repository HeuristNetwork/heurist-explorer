/**
 * @file helperHints.js
 * @brief The hint at the top of the Query Source dialogs (geographic, time and column fields, expansion rules) and the
 *        question-mark button that shows or hides it (plan 43). One state for all dialogs, remembered in the browser.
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

const STORAGE_KEY = 'heurist.explorer.sourceHints';

/** The state while the storage is not available. */
let shown = true;

/** @returns {boolean} Whether the hints are shown (at first: yes). */
export function hintsShown() {
  try {
    const saved = globalThis.localStorage?.getItem?.(STORAGE_KEY);
    if (saved != null) shown = saved !== 'hidden';
  } catch { /* storage may be unavailable */ }
  return shown;
}

/** Remember the state. */
function setHintsShown(on) {
  shown = on === true;
  try { globalThis.localStorage?.setItem?.(STORAGE_KEY, shown ? 'shown' : 'hidden'); } catch { /* storage may be unavailable */ }
}

/**
 * The hint of a dialog and its header button (`headerButtons` of `HMsg.showMsgDlg`).
 *
 * @param {string} text Hint (translated here).
 * @param {(on: boolean) => void} [onChange] More hints of the dialog follow the button.
 * @returns {{element: HTMLElement, button: object}}
 */
export function dialogHint(text, onChange = null) {
  const element = document.createElement('p');
  element.className = 'h-qse-hint h-muted';
  element.textContent = $HR(text);
  element.hidden = !hintsShown();
  return {
    element,
    button: {
      icon: 'fa-circle-question',
      title: 'Show or hide the hints',
      pressed: hintsShown(),
      onClick: (button) => {
        const on = !hintsShown();
        setHintsShown(on);
        element.hidden = !on;
        button.setAttribute('aria-pressed', on ? 'true' : 'false');
        onChange?.(on);
      }
    }
  };
}
