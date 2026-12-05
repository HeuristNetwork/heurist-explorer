/**
 * @file NavControls.js
 * @brief Custom pan/zoom overlay for the vis-network canvas.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-graph
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 *
 * vis-network's built-in `interaction.navigationButtons` renders its glyphs as
 * baked-in PNG background images, so they can be neither recoloured nor
 * individually toggled. This overlay replaces them with Font Awesome buttons
 * (styled by `.heurist-graph-nav` in style.css) driving the same Network API,
 * and lets the "Native controls -> Zoom / Pan" configuration toggles actually
 * hide their button groups.
 */

import { $HR } from "#shared/ui";

const ZOOM_STEP = 1.2;
const PAN_STEP = 80; // canvas pixels per press
// Zoom to selection: not closer than the natural size of the nodes (vis-network scale 1)
const SELECTION_MAX_ZOOM = 1;

/**
 * Zoom to the selected nodes and centre them (2026-12-05): the native `fit` of vis-network on these nodes, not closer
 * than the natural size (one node is not blown up).
 *
 * @param {import("vis-network/standalone").Network} network
 * @param {Array<number|string>} [nodeIds] Nodes; default the selected nodes.
 * @returns {boolean} Whether there was a node to zoom to.
 */
export function zoomToNodes(network, nodeIds = network?.getSelectedNodes?.() || []) {
  if (!network || !nodeIds.length) return false;
  network.fit({ nodes: nodeIds, maxZoomLevel: SELECTION_MAX_ZOOM, animation: { duration: 250 } });
  return true;
}

/** One button: `<button><span class="fa-solid fa-*"></span></button>`. */
function navButton(iconClass, title, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "heurist-graph-nav-button";
  button.title = title;
  button.setAttribute("aria-label", title);
  button.innerHTML = `<span class="fa-solid ${iconClass}" aria-hidden="true"></span>`;
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    onClick();
  });
  return button;
}

export class NavControls {
  /**
   * @param {HTMLElement} container - the same element the Network is mounted in.
   * @param {import("vis-network/standalone").Network} network
   */
  constructor(container, network, onRearrange = () => {}) {
    this.network = network;
    this.root = document.createElement("div");
    this.root.className = "heurist-graph-nav";

    this.panGroup = document.createElement("div");
    this.panGroup.className = "heurist-graph-nav-group heurist-graph-nav-pan";
    // Arrow direction = camera movement direction; vis-network's y axis points
    // down, so "up" is a negative y step.
    this.panGroup.append(
      navButton("fa-chevron-up", "Pan up", () => this.#pan(0, -PAN_STEP)),
      navButton("fa-chevron-left", "Pan left", () => this.#pan(-PAN_STEP, 0)),
      navButton("fa-chevron-right", "Pan right", () => this.#pan(PAN_STEP, 0)),
      navButton("fa-chevron-down", "Pan down", () => this.#pan(0, PAN_STEP)),
    );

    this.zoomGroup = document.createElement("div");
    this.zoomGroup.className = "heurist-graph-nav-group heurist-graph-nav-zoom";
    this.zoomGroup.append(
      navButton("fa-plus", "Zoom in", () => this.#zoom(ZOOM_STEP)),
      navButton("fa-minus", "Zoom out", () => this.#zoom(1 / ZOOM_STEP)),
      navButton("fa-expand", "Fit graph", () => this.#fit()),
      navButton("fa-crosshairs", $HR("Zoom to selection"), () => zoomToNodes(this.network)),
    );

    this.rearrangeButton = navButton("fa-rotate-right", $HR("Rearrange"), onRearrange);
    this.bottomGroup = document.createElement("div");
    this.bottomGroup.className = "heurist-graph-nav-bottom";
    this.bottomGroup.append(this.zoomGroup, this.rearrangeButton);
    this.root.append(this.panGroup, this.bottomGroup);
    container.appendChild(this.root);
  }

  /**
   * Show/hide the pan and zoom groups. Both default to visible so an omitted
   * flag keeps the previous behaviour.
   * @param {{zoom?: boolean, pan?: boolean}} [nativeControls]
   */
  setVisibility(nativeControls = {}) {
    const showZoom = nativeControls.zoom !== false;
    const showPan = nativeControls.pan !== false;
    this.zoomGroup.hidden = !showZoom;
    this.panGroup.hidden = !showPan;
    const showRearrange = nativeControls.rearrange !== false;
    this.rearrangeButton.hidden = !showRearrange;
    this.bottomGroup.hidden = !showZoom && !showRearrange;
    this.root.hidden = !showZoom && !showPan && !showRearrange;
  }

  /**
   * Zoom the network by a scale factor.
   *
   * @private
   * @param {number} factor Multiplier applied to the current scale (`> 1` zooms in).
   * @returns {void}
   */
  #zoom(factor) {
    if (!this.network) return;
    const scale = this.network.getScale() * factor;
    this.network.moveTo({ scale, animation: { duration: 150 } });
  }

  /**
   * Pan the network by a pixel offset.
   *
   * @private
   * @param {number} dx Horizontal offset in canvas pixels.
   * @param {number} dy Vertical offset in canvas pixels.
   * @returns {void}
   */
  #pan(dx, dy) {
    if (!this.network) return;
    const { x, y } = this.network.getViewPosition();
    const scale = this.network.getScale() || 1;
    // getViewPosition is in graph coordinates; convert the pixel step.
    this.network.moveTo({
      position: { x: x + dx / scale, y: y + dy / scale },
      animation: { duration: 150 },
    });
  }

  /**
   * Fit the viewport to the full graph.
   *
   * @private
   * @returns {void}
   */
  #fit() {
    this.network?.fit({ animation: { duration: 250 } });
  }

  /**
   * Remove the overlay from the DOM.
   *
   * @returns {void}
   */
  destroy() {
    this.root?.remove();
    this.root = null;
    this.network = null;
  }
}
