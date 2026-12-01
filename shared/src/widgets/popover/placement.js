/**
 * @file placement.js
 * @brief Place an element next to an anchor (a button) in the window: below it, or above it when there is no room below;
 *        kept inside the window. Moved from popover.js (plan 27o §3.2a) for the popups of website pages; no CSS here,
 *        so the site runtime imports it without a stylesheet.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-shared
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/**
 * Fixed position next to an anchor, kept inside the window: `position`, `top`, `left` and `max-height` of the element.
 *
 * @param {HTMLElement} element The element to place (in the page or in the body).
 * @param {HTMLElement} anchor The element it belongs to.
 * @param {object} [options]
 * @param {'left'|'right'} [options.align] `right`: the right edges of the element and the anchor are aligned.
 * @param {boolean} [options.flip] Above the anchor when the room below is smaller than the element and the room above.
 * @param {number} [options.minHeight] Smallest max-height below the anchor.
 * @param {Window} [options.win] The window (tests pass their own).
 * @returns {boolean} Whether the element was placed (false without a box or a window).
 */
export function placeNear(element, anchor, { align = 'left', flip = true, minHeight = 160, win = globalThis.window } = {}) {
  const rect = anchor?.getBoundingClientRect?.();
  const width = win?.innerWidth;
  const height = win?.innerHeight;
  if (!rect || !width) return false;
  element.style.position = 'fixed';
  const box = Math.min(element.offsetWidth || 380, width - 16);
  const left = align === 'right' ? rect.right - box : rect.left;
  element.style.left = `${Math.round(Math.max(8, Math.min(left, width - box - 8)))}px`;
  const below = Math.round(height - rect.bottom - 16);
  const above = Math.round(rect.top - 16);
  const needed = element.scrollHeight || element.offsetHeight || 0;
  if (flip && needed > below && above > below) {
    const room = Math.max(minHeight, above);
    element.style.maxHeight = `${room}px`;
    element.style.top = `${Math.round(Math.max(8, rect.top - 2 - Math.min(needed, room)))}px`;
    return true;
  }
  element.style.top = `${Math.round(rect.bottom + 2)}px`;
  element.style.maxHeight = `${Math.max(minHeight, below)}px`;
  return true;
}
