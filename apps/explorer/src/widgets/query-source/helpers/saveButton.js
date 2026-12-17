/**
 * @file saveButton.js
 * @brief The button *Apply and Save* of the dialogs of presentation settings opened from a module (plan 21a §8).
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

/**
 * @typedef {object} SaveOption
 * @property {string} title Tooltip of the button (translated).
 * @property {boolean} [chosen] Set to true when the dialog was closed with this button.
 */

/**
 * The dialog button *Apply and Save*, after *Apply*.
 *
 * @param {SaveOption|null} [save] No button without it.
 * @param {Function} apply What *Apply* does.
 * @returns {Array<object>} One button of `HMsg.showMsgDlg`, or none.
 */
export function saveButton(save, apply) {
  if (!save) return [];
  return [{
    label: 'Apply and Save',
    title: save.title,
    class: 'h-btn',
    onClick: () => {
      save.chosen = true;
      apply();
    }
  }];
}
