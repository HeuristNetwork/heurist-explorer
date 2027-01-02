/**
 * @file markerSelection.js
 * @brief The selected look of the icon markers (icon font, record type icon, image, clustered circle): Leaflet markers
 *        have no `setStyle`, so the icon is built again with the colour and size of the selection symbol.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/** Class of a selected marker element (style.css). */
const SELECTED_CLASS = 'heurist-map-feature-selected';

/** CSS variable with the colour of the halo of a selected marker. */
const SELECTION_COLOUR = '--heurist-map-selection-color';

/** How to build the icon of a marker again: marker → `{symbol, buildIcon, circle, icon, selected, colour}`. */
const markerIcons = new WeakMap();

/**
 * Remember how the icon of a marker is built, to change it when the marker is selected.
 *
 * @param {Object} marker Leaflet marker.
 * @param {Object} symbol Effective symbol of the marker.
 * @param {Function} buildIcon `(symbol) → Leaflet icon`.
 * @param {{circle?: boolean}} [options] `circle`: a circle drawn as an icon (marker clustering).
 * @returns {Object} The marker.
 */
export function rememberMarkerIcon(marker, symbol, buildIcon, { circle = false } = {}) {
  markerIcons.set(marker, { symbol, buildIcon, circle, icon: marker.options?.icon, selected: false, colour: null });
  // Leaflet makes a new element when the marker comes out of a cluster
  marker.on?.('add', () => highlightMarker(marker));
  return marker;
}

/**
 * Show a marker as selected or as it was.
 *
 * @param {Object} marker Leaflet marker.
 * @param {boolean} selected
 * @param {Object} [selection={}] Selection symbol (only the given properties are used).
 * @param {number} [baseOpacity=1] Opacity of the marker when it is not selected.
 * @param {number} [multiplier=1] Opacity of the layer.
 * @returns {boolean} False when the marker was not remembered.
 */
export function selectMarker(marker, selected, selection = {}, baseOpacity = 1, multiplier = 1) {
  const state = markerIcons.get(marker);
  if (!state) return false;

  if (state.selected !== selected) {
    const symbol = selected ? selectedMarkerSymbol(state.symbol, selection, state.circle) : state.symbol;
    const icon = symbol === state.symbol ? state.icon : state.buildIcon(symbol);
    if (icon !== marker.options.icon) marker.setIcon(icon);
    state.selected = selected;
    state.colour = selected ? selection.color || null : null;
  }

  // the opacity of a circle is in the colours of its border and fill
  const opacity = selected && !state.circle ? selection.opacity ?? baseOpacity : baseOpacity;
  marker.setOpacity(opacity * multiplier);
  highlightMarker(marker);
  return true;
}

/**
 * The symbol of a selected marker. An icon keeps its type and takes the colour and size, if the selection symbol has
 * them; an image without a colour (a picture) is not tinted. A circle takes the same properties as a circle marker.
 *
 * @param {Object} symbol Effective symbol of the marker.
 * @param {Object} [selection={}] Selection symbol.
 * @param {boolean} [circle=false]
 * @returns {Object} The same object when nothing changes.
 */
export function selectedMarkerSymbol(symbol, selection = {}, circle = false) {
  if (circle) {
    return {
      ...symbol,
      color: selection.color ?? '#ff0000',
      fillColor: selection.fillColor ?? '#ffff00',
      weight: selection.weight ?? Math.max(Number(symbol.weight) || 2, 4),
      opacity: selection.opacity ?? 1,
      fillOpacity: selection.fillOpacity ?? Math.max(Number(symbol.fillOpacity) || 0, 0.35),
      fill: selection.fill ?? symbol.fill,
      stroke: selection.stroke ?? symbol.stroke,
      radius: selection.radius ?? (Number(symbol.radius) || 6) * 1.5
    };
  }

  const changes = {};
  if (selection.color && (symbol.color || symbol.iconType === 'iconfont')) changes.color = selection.color;
  if (selection.iconSize != null) {
    changes.iconSize = selection.iconSize;
    const scale = sizeOf(selection.iconSize) / sizeOf(symbol.iconSize);
    // the same point of the bigger icon stays on the place
    if (Array.isArray(symbol.iconAnchor) && Number.isFinite(scale)) {
      changes.iconAnchor = symbol.iconAnchor.map((value) => value * scale);
    }
  }
  return Object.keys(changes).length ? { ...symbol, ...changes } : symbol;
}

/** @private Width of an icon size (a number or a pair). */
function sizeOf(size) {
  return Number(Array.isArray(size) ? size[0] : size) || NaN;
}

/** @private The halo of the selected marker, on its present element. */
function highlightMarker(marker) {
  const state = markerIcons.get(marker);
  if (state) highlightElement(marker.getElement?.(), state.selected, state.colour);
}

/**
 * The halo of a selected feature (marker, circle, line, polygon).
 *
 * @param {?Element} element HTML or SVG element of the feature.
 * @param {boolean} selected
 * @param {?string} [colour=null] Selection colour; without it the default one of style.css.
 * @returns {void}
 */
export function highlightElement(element, selected, colour = null) {
  if (!element) return;
  element.classList.toggle(SELECTED_CLASS, selected);
  if (selected && colour) element.style.setProperty(SELECTION_COLOUR, colour);
  else element.style.removeProperty(SELECTION_COLOUR);
}
