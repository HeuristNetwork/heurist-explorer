/**
 * @file cmsLayers.js
 * @brief Multilevel layout of a website page (plan 27o): a stage (a group with layers), its base and the overlays over it.
 *
 * A stage is a group with `data-h-layers` (`section`: its own height, `window`: the window below the header). Its first
 * child that is not an overlay is the base (a map, timeline, image ...), which fills the stage. Overlays are groups with
 * `data-h-overlay`: a `panel` (a child of a stage, always visible, may collapse to its caption), a `popup` (shown and
 * hidden by the Show / hide action) or a `popup-auto` (also closed by a click outside or Esc). `data-h-anchor` places an
 * overlay at one of nine points of its stage; a popup also next to the button that opened it (`button`, its default) and,
 * outside a stage, at a point of the window. `data-h-collapse` (`open` / `closed`) is the start state of a panel that can
 * collapse. `data-h-open` (`first` / `always`) opens a popup by itself when the page opens. No CSS here: the designer and the site runtime both import it. StoredText (PHP) allows the same values.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/** Layouts of a stage (`data-h-layers`): its own height (default 70vh) or the window below the header. */
export const CMS_LAYERS = Object.freeze(['section', 'window']);

/** Kinds of an overlay (`data-h-overlay`). */
export const CMS_OVERLAYS = Object.freeze(['panel', 'popup', 'popup-auto']);

/** Points of a stage (or of the window) an overlay is placed at (`data-h-anchor`). */
export const CMS_ANCHORS = Object.freeze(['top-left', 'top', 'top-right', 'left', 'center', 'right', 'bottom-left', 'bottom',
  'bottom-right']);

/** The anchor of a popup next to the button that opened it (plan 27o §3.2a). */
export const CMS_BUTTON_ANCHOR = 'button';

/** Start states of a panel that can collapse (`data-h-collapse`); none = it can not collapse. */
export const CMS_COLLAPSE = Object.freeze(['open', 'closed']);

/** When a popup opens by itself (`data-h-open`): at the first visit of the page or always; none = only by its button. */
export const CMS_POPUP_OPEN = Object.freeze(['first', 'always']);

/**
 * Whether an overlay kind is a popup.
 *
 * @param {string} kind
 * @returns {boolean}
 */
export function isCmsPopup(kind) {
  return kind === 'popup' || kind === 'popup-auto';
}

/**
 * The anchors an overlay kind may have; the first is its default (not stored).
 *
 * @param {string} kind One of CMS_OVERLAYS.
 * @returns {string[]}
 */
export function cmsAnchorsOf(kind) {
  if (isCmsPopup(kind)) return [CMS_BUTTON_ANCHOR, ...CMS_ANCHORS];
  // a panel: top right first
  return ['top-right', ...CMS_ANCHORS.filter((anchor) => anchor !== 'top-right')];
}

/**
 * The anchor of an overlay from its stored attribute: the default of its kind when none or not allowed.
 *
 * @param {string} kind One of CMS_OVERLAYS.
 * @param {string|null} stored `data-h-anchor`.
 * @returns {string}
 */
export function cmsOverlayAnchor(kind, stored) {
  const allowed = cmsAnchorsOf(kind);
  return allowed.includes(stored) ? stored : allowed[0];
}
