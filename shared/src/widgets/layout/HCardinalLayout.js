/**
 * @file HCardinalLayout.js
 * @brief Generic five-region resizable cardinal layout widget.
 *
 * HCardinalLayout owns geometry only. It knows nothing about Explorer module
 * types or DataSources. LayoutManager assigns semantic modules to its regions.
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
import './HCardinalLayout.css';

const REGIONS = ['north', 'west', 'center', 'east', 'south'];
const EDGE_REGIONS = ['north', 'west', 'east', 'south'];
const MIDDLE_REGIONS = ['west', 'center', 'east'];
const OPPOSITE = { north: 'south', south: 'north', west: 'east', east: 'west' };

/** Divider buttons: icon of the button that shrinks and of the one that grows each edge region. */
const SPLITTER_ICONS = {
  west: { shrink: 'fa-chevron-left', grow: 'fa-chevron-right' },
  east: { grow: 'fa-chevron-left', shrink: 'fa-chevron-right' },
  north: { shrink: 'fa-chevron-up', grow: 'fa-chevron-down' },
  south: { grow: 'fa-chevron-up', shrink: 'fa-chevron-down' }
};

const DEFAULT_OPTIONS = {
  northSize: 140,
  westSize: null,
  eastSize: 300,
  southSize: 240,
  collapsedSize: 26,
  // height of a collapsed north/south strip (and of the squeezed middle row); null = collapsedSize
  collapsedHeight: null,
  splitterSize: 7,
  minNorth: 80,
  minWest: 250,
  minEast: 180,
  minSouth: 120,
  minCenterWidth: 240,
  minCenterHeight: 180,
  // the center keeps its least size also when both opposite edges are shown
  keepCenter: false,
  // narrow collapse/maximize buttons on the dividers (setSplitterButtons)
  splitterButtons: false
};

/**
 * Controls north, west, center, east and south layout regions.
 *
 * Public state distinguishes these conditions:
 * - visible and expanded;
 * - visible and collapsed (edge regions only);
 * - visible and maximized (edge regions only, one at a time): it takes the space
 *   of its axis, the other regions there are squeezed to collapsed strips;
 * - hidden, where the region consumes no layout space.
 */
export class HCardinalLayout extends EventTarget {
  /**
   * @param {HTMLElement} container Parent element that will contain the layout.
   * @param {object} [options] Size and minimum-size overrides.
   */
  constructor(container, options = {}) {
    super();

    if (!(container instanceof HTMLElement)) {
      throw new TypeError('HCardinalLayout container must be an HTMLElement');
    }

    this.container = container;
    const visibleWidth = container.getBoundingClientRect().width
      || container.clientWidth
      || globalThis.innerWidth
      || 960;
    // without an explicit westSize, west takes `westRatio` of the width (default a third)
    const westRatio = Number(options.westRatio) > 0 && Number(options.westRatio) < 1 ? Number(options.westRatio) : 1 / 3;
    const defaults = {
      ...DEFAULT_OPTIONS,
      westSize: Math.max(DEFAULT_OPTIONS.minWest, Math.round(visibleWidth * westRatio))
    };
    this.options = { ...defaults, ...options };
    this.regions = new Map();
    this.splitters = new Map();
    this._focusSnapshot = null;
    this._drag = null;
    this._dragVeil = null;

    this.state = {
      north: regionState(false, false, this.options.northSize),
      west: regionState(true, false, this.options.westSize),
      center: regionState(true, false, null),
      east: regionState(false, false, this.options.eastSize),
      south: regionState(false, false, this.options.southSize),
      focused: null
    };

    this._build();
    this.setSplitterButtons(this.options.splitterButtons === true);
    this._applyState();
  }

  /**
   * Sets the DOM content for a region.
   *
   * @param {'north'|'west'|'center'|'east'|'south'} region Region name.
   * @param {Node|null} content Content node, or null to empty the region.
   * @returns {HTMLElement} Region host element.
   */
  setContent(region, content) {
    const element = this._region(region);
    element.replaceChildren();

    if (content instanceof Node) {
      element.append(content);
    }

    return element;
  }

  /**
   * Returns the first content node assigned to a region.
   *
   * @param {string} region Region name.
   * @returns {Node|null}
   */
  getContent(region) {
    return this._region(region).firstChild || null;
  }

  /**
   * Returns the region host element.
   *
   * @param {string} region Region name.
   * @returns {HTMLElement}
   */
  getRegionElement(region) {
    return this._region(region);
  }

  /**
   * Makes a region part of the layout.
   *
   * @param {string} region Region name.
   * @returns {boolean} True when state changed.
   */
  show(region) {
    this._assertRegion(region);

    if (this.state[region].visible) {
      return false;
    }

    this.state[region].visible = true;
    this._applyState();
    this._emit('regionvisibilitychange', { region, visible: true });
    return true;
  }

  /**
   * Removes a region from layout completely.
   *
   * Center may be hidden just like any other region. When hidden, no center
   * space is reserved and visible west/east regions expand into the free area.
   *
   * @param {string} region Region name.
   * @returns {boolean} True when state changed.
   */
  hide(region) {
    this._assertRegion(region);

    if (!this.state[region].visible) {
      return false;
    }

    this.state[region].visible = false;
    this.state[region].maximized = false;
    this._applyState();
    this._emit('regionvisibilitychange', { region, visible: false });
    return true;
  }

  /**
   * Collapses an edge region to the configured narrow restore strip.
   * Center cannot be collapsed; use hide('center') instead.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} True when state changed.
   */
  collapse(region) {
    this._assertEdgeRegion(region);

    if (this.state[region].collapsed) {
      return false;
    }

    this.state[region].visible = true;
    this.state[region].collapsed = true;
    this.state[region].maximized = false;
    this._applyState();
    this._emit('regioncollapsechange', { region, collapsed: true });
    return true;
  }

  /**
   * Expands a collapsed edge region.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} True when state changed.
   */
  expand(region) {
    this._assertEdgeRegion(region);

    if (!this.state[region].collapsed && this.state[region].visible) {
      return false;
    }

    this.state[region].visible = true;
    this.state[region].collapsed = false;
    this._applyState();
    this._emit('regioncollapsechange', { region, collapsed: false });
    return true;
  }

  /**
   * Toggles collapse state for an edge region.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} New collapsed state.
   */
  toggle(region) {
    this._assertEdgeRegion(region);

    if (this.state[region].collapsed) {
      this.expand(region);
    } else {
      this.collapse(region);
    }

    return this.state[region].collapsed;
  }

  /**
   * Maximizes an edge region: it takes the whole space of its axis and the other
   * regions there (center included) are squeezed to collapsed strips. Its normal
   * size is kept for restore(). Only one region is maximized at a time.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} True when state changed.
   */
  maximize(region) {
    this._assertEdgeRegion(region);

    if (this.state[region].maximized && this.state[region].visible) {
      return false;
    }

    for (const other of EDGE_REGIONS) {
      this.state[other].maximized = false;
    }

    this.state[region].visible = true;
    this.state[region].collapsed = false;
    this.state[region].maximized = true;
    this._applyState();
    this._emit('regionmaximizechange', { region, maximized: true });
    return true;
  }

  /**
   * Returns a maximized edge region to its normal size.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} True when state changed.
   */
  restore(region) {
    this._assertEdgeRegion(region);

    if (!this.state[region].maximized) {
      return false;
    }

    this.state[region].maximized = false;
    this._applyState();
    this._emit('regionmaximizechange', { region, maximized: false });
    return true;
  }

  /**
   * One step larger: collapsed → normal → maximized.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} True when state changed.
   */
  grow(region) {
    this._assertEdgeRegion(region);

    if (this.state[region].collapsed) {
      return this.expand(region);
    }

    return this.maximize(region);
  }

  /**
   * One step smaller: maximized → normal → collapsed.
   *
   * @param {string} region Edge region name.
   * @returns {boolean} True when state changed.
   */
  shrink(region) {
    this._assertEdgeRegion(region);

    if (this.state[region].maximized) {
      return this.restore(region);
    }

    return this.collapse(region);
  }

  /**
   * Whether an edge region is maximized.
   *
   * @param {string} region Region name.
   * @returns {boolean}
   */
  isMaximized(region) {
    this._assertRegion(region);
    return this.state[region].maximized === true;
  }

  /**
   * Shows or hides the narrow collapse/maximize buttons on the dividers.
   *
   * @param {boolean} on Whether the buttons are shown.
   * @returns {HCardinalLayout}
   */
  setSplitterButtons(on) {
    this.options.splitterButtons = on === true;
    this.root.classList.toggle('has-splitter-buttons', this.options.splitterButtons);
    return this;
  }

  /**
   * Sets preferred expanded size in pixels for an edge region.
   *
   * @param {string} region Edge region name.
   * @param {number} pixels Requested size.
   * @returns {number} Applied size.
   */
  setSize(region, pixels) {
    this._assertEdgeRegion(region);

    const size = this._clampRegionSize(region, Number(pixels));
    this.state[region].size = size;
    this._applyState();
    this._emit('regionresize', { region, size });
    return size;
  }

  /**
   * Returns configured expanded size for an edge region.
   *
   * @param {string} region Edge region name.
   * @returns {number|null}
   */
  getSize(region) {
    this._assertRegion(region);
    return this.state[region].size ?? null;
  }

  /**
   * Temporarily focuses one visible region over the full layout.
   * Previous state is preserved exactly for restoreFocus().
   *
   * @param {string} region Region name.
   * @returns {boolean} True when focus mode changed.
   */
  focus(region) {
    this._assertRegion(region);

    if (!this.state[region].visible || this.state.focused === region) {
      return false;
    }

    if (!this._focusSnapshot) {
      this._focusSnapshot = this.getState();
    }

    this.state.focused = region;
    this._applyState();
    this._emit('focuschange', { region, focused: true });
    return true;
  }

  /**
   * Restores layout state saved by focus().
   *
   * @returns {boolean} True when focus mode was restored.
   */
  restoreFocus() {
    if (!this._focusSnapshot) {
      return false;
    }

    const snapshot = this._focusSnapshot;
    this._focusSnapshot = null;
    this.setState(snapshot, { preserveFocusSnapshot: true });
    this._emit('focuschange', { region: snapshot.focused || null, focused: false });
    return true;
  }

  /**
   * Returns a serializable copy of current geometry state.
   *
   * @returns {object}
   */
  getState() {
    return cloneState(this.state);
  }

  /**
   * Applies a previously captured geometry state.
   *
   * @param {object} state State returned by getState().
   * @param {object} [options] Internal restore options.
   * @returns {HCardinalLayout}
   */
  setState(state = {}, options = {}) {
    for (const region of REGIONS) {
      const incoming = state[region];

      if (!incoming || typeof incoming !== 'object') {
        continue;
      }

      this.state[region].visible = incoming.visible !== false;
      this.state[region].collapsed = EDGE_REGIONS.includes(region)
        ? incoming.collapsed === true
        : false;
      this.state[region].maximized = EDGE_REGIONS.includes(region)
        && incoming.maximized === true
        && !this.state[region].collapsed;

      if (EDGE_REGIONS.includes(region) && Number.isFinite(Number(incoming.size))) {
        this.state[region].size = this._clampRegionSize(region, Number(incoming.size));
      }
    }

    this.state.focused = REGIONS.includes(state.focused) ? state.focused : null;

    if (!options.preserveFocusSnapshot) {
      this._focusSnapshot = null;
    }

    this._applyState();
    this._emit('layoutchange', { state: this.getState() });
    return this;
  }

  /**
   * Re-applies current dimensions, e.g. after the outer container changes.
   *
   * @returns {HCardinalLayout}
   */
  resize() {
    this._applyState();
    this._emit('layoutchange', { state: this.getState() });
    return this;
  }

  /**
   * Removes listeners and generated layout DOM.
   */
  destroy() {
    this._stopDrag();
    window.removeEventListener('resize', this._onWindowResize);
    this.root.remove();
    this.regions.clear();
    this.splitters.clear();
  }

  /**
   * Build the region and splitter DOM and attach the window resize listener.
   *
   * @private
   * @returns {void}
   */
  _build() {
    this.root = document.createElement('div');
    this.root.className = 'h-cardinal-layout';

    this._dragVeil = document.createElement('div');
    this._dragVeil.className = 'h-cardinal-drag-veil';
    this._dragVeil.hidden = true;

    this.middle = document.createElement('div');
    this.middle.className = 'h-cardinal-middle';

    this._appendRegion(this.root, 'north');
    this.root.append(this._createSplitter('north'));

    this._appendRegion(this.middle, 'west');
    this.middle.append(this._createSplitter('west'));
    this._appendRegion(this.middle, 'center');
    this.middle.append(this._createSplitter('east'));
    this._appendRegion(this.middle, 'east');

    this.root.append(this.middle);
    this.root.append(this._createSplitter('south'));
    this._appendRegion(this.root, 'south');
    this.root.append(this._dragVeil);

    this.container.replaceChildren(this.root);

    this._onWindowResize = () => this.resize();
    window.addEventListener('resize', this._onWindowResize);
  }

  /**
   * Create and register one region's host element under `parent`.
   *
   * @private
   * @param {HTMLElement} parent Element to append the region into.
   * @param {string} region Region name.
   * @returns {void}
   */
  _appendRegion(parent, region) {
    const element = document.createElement('section');
    element.className = `h-cardinal-region h-cardinal-${region}`;
    element.dataset.region = region;
    parent.append(element);
    this.regions.set(region, element);
  }

  /**
   * Create and register a region's resize splitter, wiring drag, double-click, and keyboard resize.
   *
   * @private
   * @param {string} region Edge region name.
   * @returns {HTMLElement} The generated splitter element.
   */
  _createSplitter(region) {
    const splitter = document.createElement('div');
    splitter.className = `h-cardinal-splitter h-cardinal-splitter-${region}`;
    splitter.dataset.region = region;
    splitter.setAttribute('role', 'separator');
    splitter.tabIndex = 0;

    const orientation = region === 'west' || region === 'east'
      ? 'vertical'
      : 'horizontal';
    splitter.setAttribute('aria-orientation', orientation);

    splitter.addEventListener('pointerdown', (event) => this._startDrag(event, region));
    splitter.addEventListener('dblclick', () => this.toggle(region));
    splitter.addEventListener('keydown', (event) => this._handleSplitterKey(event, region));
    splitter.append(this._createSplitterButtons(region));

    this.splitters.set(region, splitter);
    return splitter;
  }

  /**
   * Build a splitter's shrink and grow buttons (shown with `setSplitterButtons(true)`).
   * They swallow pointerdown/dblclick, so a click never starts a drag or a toggle.
   *
   * @private
   * @param {string} region Edge region name.
   * @returns {HTMLElement} The buttons' wrapper.
   */
  _createSplitterButtons(region) {
    const wrap = document.createElement('div');
    wrap.className = 'h-cardinal-splitter-buttons';
    const icons = SPLITTER_ICONS[region];
    // left/up first
    const actions = region === 'west' || region === 'north' ? ['shrink', 'grow'] : ['grow', 'shrink'];

    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `h-cardinal-splitter-button h-cardinal-splitter-${action}`;
      button.dataset.action = action;
      button.tabIndex = -1;
      button.innerHTML = `<span class="fa-solid ${icons[action]}" aria-hidden="true"></span>`;
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('dblclick', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (action === 'grow') this.grow(region);
        else this.shrink(region);
      });
      wrap.append(button);
    }

    return wrap;
  }

  /**
   * Begin an interactive splitter drag: capture the start position and show the drag veil.
   *
   * @private
   * @param {PointerEvent} event Originating pointerdown event.
   * @param {string} region Edge region being resized.
   * @returns {void}
   */
  _startDrag(event, region) {
    if (!this.state[region].visible || this.state[region].collapsed || this._maximizedRegion()) {
      return;
    }

    event.preventDefault();

    this._drag = {
      region,
      startX: event.clientX,
      startY: event.clientY,
      startSize: this.state[region].size
    };

    this._showDragVeil(region);

    this._onPointerMove = (moveEvent) => this._dragResize(moveEvent);
    this._onPointerUp = () => this._stopDrag();
    document.addEventListener('pointermove', this._onPointerMove);
    document.addEventListener('pointerup', this._onPointerUp, { once: true });
    document.addEventListener('pointercancel', this._onPointerUp, { once: true });
    document.body.classList.add('h-cardinal-resizing');
  }

  /**
   * Apply the in-progress splitter drag's size delta for the current pointer position.
   *
   * @private
   * @param {PointerEvent} event Current pointermove event.
   * @returns {void}
   */
  _dragResize(event) {
    if (!this._drag) {
      return;
    }

    const { region, startX, startY, startSize } = this._drag;
    let delta = 0;

    if (region === 'west') {
      delta = event.clientX - startX;
    } else if (region === 'east') {
      delta = startX - event.clientX;
    } else if (region === 'north') {
      delta = event.clientY - startY;
    } else if (region === 'south') {
      delta = startY - event.clientY;
    }

    const size = this._clampRegionSize(region, startSize + delta);
    this.state[region].size = size;
    this._applyState();
    this._emit('regionresize', { region, size, interactive: true });
  }

  /**
   * End an interactive splitter drag: detach pointer listeners and hide the drag veil.
   *
   * @private
   * @returns {void}
   */
  _stopDrag() {
    if (this._onPointerMove) {
      document.removeEventListener('pointermove', this._onPointerMove);
    }

    if (this._onPointerUp) {
      document.removeEventListener('pointerup', this._onPointerUp);
      document.removeEventListener('pointercancel', this._onPointerUp);
    }

    this._hideDragVeil();

    this._onPointerMove = null;
    this._onPointerUp = null;
    this._drag = null;
    document.body?.classList.remove('h-cardinal-resizing');
  }

  /**
   * Show the full-viewport drag veil with a cursor matching the resize axis.
   *
   * @private
   * @param {string} region Edge region being resized.
   * @returns {void}
   */
  _showDragVeil(region) {
    if (!this._dragVeil) {
      return;
    }

    const horizontal = region === 'west' || region === 'east';
    this._dragVeil.style.cursor = horizontal ? 'col-resize' : 'row-resize';
    this._dragVeil.hidden = false;
  }

  /**
   * Hide the drag veil.
   *
   * @private
   * @returns {void}
   */
  _hideDragVeil() {
    if (!this._dragVeil) {
      return;
    }

    this._dragVeil.hidden = true;
    this._dragVeil.style.removeProperty('cursor');
  }

  /**
   * Resize a region by keyboard arrow keys on its splitter.
   *
   * @private
   * @param {KeyboardEvent} event Originating keydown event.
   * @param {string} region Edge region name.
   * @returns {void}
   */
  _handleSplitterKey(event, region) {
    const horizontal = region === 'west' || region === 'east';
    const decrementKey = horizontal ? 'ArrowLeft' : 'ArrowUp';
    const incrementKey = horizontal ? 'ArrowRight' : 'ArrowDown';

    if (event.key !== decrementKey && event.key !== incrementKey) {
      return;
    }

    event.preventDefault();
    const direction = event.key === incrementKey ? 1 : -1;
    const signedDirection = region === 'east' || region === 'south'
      ? -direction
      : direction;
    this.setSize(region, this.state[region].size + (signedDirection * 16));
  }

  /**
   * Recompute region visibility/collapsed classes and grid track sizes from current state.
   *
   * @private
   * @returns {void}
   */
  _applyState() {
    const maximized = this._maximizedRegion();

    for (const region of REGIONS) {
      const element = this.regions.get(region);
      const regionStateValue = this.state[region];
      const focused = this.state.focused;
      const visible = focused ? focused === region : regionStateValue.visible;

      element.hidden = !visible;
      element.classList.toggle('is-collapsed', regionStateValue.collapsed === true || this._isSqueezed(region, maximized));
      element.classList.toggle('is-maximized', region === maximized);
    }

    for (const region of EDGE_REGIONS) {
      const splitter = this.splitters.get(region);
      const regionStateValue = this.state[region];
      const focused = this.state.focused;
      let visible = !focused && regionStateValue.visible;

      if (!this.state.center.visible && region === 'east' && this.state.west.visible) {
        visible = false;
      }

      splitter.hidden = !visible;
      this._syncSplitterButtons(region);
    }

    const north = this._effectiveSize('north', maximized);
    const west = this._effectiveSize('west', maximized);
    const east = this._effectiveSize('east', maximized);
    const south = this._effectiveSize('south', maximized);
    const splitter = this.options.splitterSize;
    const strip = this.options.collapsedSize;
    const stripHeight = this._stripSize('north');
    const focused = this.state.focused;

    if (focused) {
      if (focused === 'north') {
        this.root.style.gridTemplateRows = '1fr 0 0 0 0';
      } else if (focused === 'south') {
        this.root.style.gridTemplateRows = '0 0 0 0 1fr';
      } else {
        this.root.style.gridTemplateRows = '0 0 1fr 0 0';
      }

      this.middle.style.gridTemplateColumns = focused === 'west'
        ? '1fr 0 0 0 0'
        : focused === 'east'
          ? '0 0 0 0 1fr'
          : '0 0 1fr 0 0';
      return;
    }

    const northSplitter = this.state.north.visible ? splitter : 0;
    const southSplitter = this.state.south.visible ? splitter : 0;
    // a maximized north/south takes the rest; the middle row is squeezed to a strip
    const northTrack = maximized === 'north' ? 'minmax(0, 1fr)' : `${north}px`;
    const southTrack = maximized === 'south' ? 'minmax(0, 1fr)' : `${south}px`;
    const middleTrack = maximized === 'north' || maximized === 'south' ? `${stripHeight}px` : 'minmax(0, 1fr)';
    this.root.style.gridTemplateRows = `${northTrack} ${northSplitter}px ${middleTrack} ${southSplitter}px ${southTrack}`;

    const westVisible = this.state.west.visible;
    const centerVisible = this.state.center.visible;
    const eastVisible = this.state.east.visible;
    const westSplitter = westVisible && (centerVisible || eastVisible) ? splitter : 0;
    const eastSplitter = centerVisible && eastVisible ? splitter : 0;

    let centerTrack = centerVisible ? 'minmax(0, 1fr)' : '0';
    let westTrack = westVisible ? `${west}px` : '0';
    let eastTrack = eastVisible ? `${east}px` : '0';

    if (maximized === 'west' || maximized === 'east') {
      // the maximized region takes the rest; center and the opposite edge are strips
      if (centerVisible) centerTrack = `${strip}px`;
      if (maximized === 'west') westTrack = 'minmax(0, 1fr)';
      else eastTrack = 'minmax(0, 1fr)';
    } else if (!centerVisible) {
      if (westVisible && eastVisible) {
        westTrack = `minmax(0, ${Math.max(1, west)}fr)`;
        eastTrack = `minmax(0, ${Math.max(1, east)}fr)`;
      } else if (westVisible) {
        westTrack = 'minmax(0, 1fr)';
      } else if (eastVisible) {
        eastTrack = 'minmax(0, 1fr)';
      }
    }

    this.middle.style.gridTemplateColumns = `${westTrack} ${westSplitter}px ${centerTrack} ${eastSplitter}px ${eastTrack}`;
  }

  /**
   * Show the splitter buttons that can act now and title them by what they do.
   *
   * @private
   * @param {string} region Edge region name.
   * @returns {void}
   */
  _syncSplitterButtons(region) {
    const splitter = this.splitters.get(region);
    const state = this.state[region];
    const shrink = splitter?.querySelector('.h-cardinal-splitter-shrink');
    const grow = splitter?.querySelector('.h-cardinal-splitter-grow');

    if (!shrink || !grow) {
      return;
    }

    shrink.hidden = state.collapsed === true;
    grow.hidden = state.maximized === true;
    shrink.title = $HR(state.maximized ? 'Restore pane size' : 'Collapse pane');
    grow.title = $HR(state.collapsed ? 'Expand pane' : 'Maximize pane');
    shrink.setAttribute('aria-label', shrink.title);
    grow.setAttribute('aria-label', grow.title);
  }

  /**
   * The visible, expanded edge region that is maximized, if any.
   *
   * @private
   * @returns {string|null}
   */
  _maximizedRegion() {
    if (this.state.focused) {
      return null;
    }

    return EDGE_REGIONS.find((region) => {
      const value = this.state[region];
      return value.maximized && value.visible && !value.collapsed;
    }) || null;
  }

  /**
   * Whether a region is squeezed to a strip by the maximized region of its axis.
   *
   * @private
   * @param {string} region Region name.
   * @param {string|null} maximized The maximized region.
   * @returns {boolean}
   */
  _isSqueezed(region, maximized) {
    if (!maximized || region === maximized || !this.state[region].visible) {
      return false;
    }

    if (region === OPPOSITE[maximized]) {
      return true;
    }

    // west/east maximized squeeze center; north/south squeeze the whole middle row
    return maximized === 'west' || maximized === 'east'
      ? region === 'center'
      : MIDDLE_REGIONS.includes(region);
  }

  /**
   * The pixel size a region currently occupies: 0 hidden, collapsed size (also when
   * squeezed by a maximized region), or its expanded size.
   *
   * @private
   * @param {string} region Region name.
   * @param {string|null} [maximized] The maximized region.
   * @returns {number}
   */
  _effectiveSize(region, maximized = null) {
    const value = this.state[region];

    if (!value.visible) {
      return 0;
    }

    return value.collapsed || this._isSqueezed(region, maximized) ? this._stripSize(region) : value.size;
  }

  /**
   * The size of a region's collapsed strip: its height for north/south, else its width.
   *
   * @private
   * @param {string} region Region name.
   * @returns {number}
   */
  _stripSize(region) {
    const height = this.options.collapsedHeight;
    return (region === 'north' || region === 'south') && Number.isFinite(height) ? height : this.options.collapsedSize;
  }

  /**
   * Clamp a requested edge-region size to its configured minimum and the space center needs.
   *
   * @private
   * @param {string} region Edge region name.
   * @param {number} value Requested size in pixels.
   * @returns {number} Clamped size in pixels.
   */
  _clampRegionSize(region, value) {
    const minimums = {
      north: this.options.minNorth,
      west: this.options.minWest,
      east: this.options.minEast,
      south: this.options.minSouth
    };

    const minimum = minimums[region] || 0;

    if (!Number.isFinite(value)) {
      return minimum;
    }

    const bounds = this.container.getBoundingClientRect();
    const horizontal = region === 'west' || region === 'east';
    const available = horizontal ? bounds.width : bounds.height;
    const centerMinimum = horizontal
      ? this.options.minCenterWidth
      : this.options.minCenterHeight;
    const opposite = OPPOSITE[region];
    const taken = this.options.keepCenter && this.state[opposite].visible
      ? this._effectiveSize(opposite) + this.options.splitterSize
      : 0;
    const maximum = Math.max(minimum, available - centerMinimum - this.options.splitterSize - taken);

    return Math.max(minimum, Math.min(value, maximum));
  }

  /**
   * Look up a region's host element, validating the region name first.
   *
   * @private
   * @param {string} region Region name.
   * @returns {HTMLElement}
   * @throws {RangeError} When `region` is not one of `REGIONS`.
   */
  _region(region) {
    this._assertRegion(region);
    return this.regions.get(region);
  }

  /**
   * Validate that a value is one of the five cardinal regions.
   *
   * @private
   * @param {string} region Region name to validate.
   * @returns {void}
   * @throws {RangeError} When `region` is not one of `REGIONS`.
   */
  _assertRegion(region) {
    if (!REGIONS.includes(region)) {
      throw new RangeError(`Unknown cardinal region: ${region}`);
    }
  }

  /**
   * Validate that a value is one of the four resizable/collapsible edge regions.
   *
   * @private
   * @param {string} region Region name to validate.
   * @returns {void}
   * @throws {RangeError} When `region` is not one of `EDGE_REGIONS`.
   */
  _assertEdgeRegion(region) {
    if (!EDGE_REGIONS.includes(region)) {
      throw new RangeError(`Region cannot be collapsed or resized: ${region}`);
    }
  }

  /**
   * Dispatch a CustomEvent carrying `detail`.
   *
   * @private
   * @param {string} type Event type.
   * @param {object} detail Event detail payload.
   * @returns {void}
   */
  _emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }
}

/** Build one region's state record. */
function regionState(visible, collapsed, size) {
  return { visible, collapsed, size, maximized: false };
}

/** Deep-copy a geometry state object. */
function cloneState(state) {
  return {
    north: { ...state.north },
    west: { ...state.west },
    center: { ...state.center },
    east: { ...state.east },
    south: { ...state.south },
    focused: state.focused || null
  };
}
