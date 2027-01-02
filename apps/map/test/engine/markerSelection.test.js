/**
 * @file markerSelection.test.js
 * @brief Selected look and opacity of icon markers (plan 17, Change 2027-01-02).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rememberMarkerIcon, selectMarker, selectedMarkerSymbol } from '../../src/engine/leaflet/markerSelection.js';

const FONT = { iconType: 'iconfont', iconFont: 'fa-star', color: '#0000ff', opacity: 0.4, iconSize: [18, 18] };

/** A marker with the methods of Leaflet that are used. */
function fakeMarker(icon) {
  const newElement = () => {
    const classes = new Set();
    const styles = new Map();
    return {
      classes,
      styles,
      classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
      style: { setProperty: (name, value) => styles.set(name, value), removeProperty: (name) => styles.delete(name) }
    };
  };
  const handlers = {};
  const marker = {
    options: { icon },
    element: newElement(),
    icons: 0,
    opacity: null,
    on: (name, handler) => { handlers[name] = handler; },
    setIcon(value) { this.options.icon = value; this.icons += 1; },
    setOpacity(value) { this.opacity = value; },
    getElement() { return this.element; },
    addAgain() { this.element = newElement(); handlers.add(); }
  };
  return marker;
}

function remembered(symbol, options) {
  const build = (value) => ({ built: value });
  const icon = build(symbol);
  return { marker: rememberMarkerIcon(fakeMarker(icon), symbol, build, options), icon };
}

test('a selected icon takes colour, size and opacity of the selection symbol and gets them back', () => {
  const { marker, icon } = remembered(FONT);
  const selection = { color: '#00ff00', opacity: 0.8, iconSize: [30, 30] };

  selectMarker(marker, true, selection, 0.4, 0.5);
  assert.equal(marker.options.icon.built.color, '#00ff00');
  assert.deepEqual(marker.options.icon.built.iconSize, [30, 30]);
  assert.equal(marker.options.icon.built.iconFont, 'fa-star');
  assert.equal(marker.opacity, 0.4);
  assert.ok(marker.element.classes.has('heurist-map-feature-selected'));
  assert.equal(marker.element.styles.get('--heurist-map-selection-color'), '#00ff00');

  // the opacity slider does not build the icon again
  selectMarker(marker, true, selection, 0.4, 1);
  assert.equal(marker.icons, 1);
  assert.equal(marker.opacity, 0.8);

  selectMarker(marker, false, selection, 0.4, 1);
  assert.equal(marker.options.icon, icon);
  assert.equal(marker.opacity, 0.4);
  assert.equal(marker.element.classes.size, 0);
  assert.equal(marker.element.styles.size, 0);
});

test('without a selection symbol the icon stays as it is, with the default halo', () => {
  const { marker } = remembered(FONT);
  selectMarker(marker, true, {}, 0.4, 1);
  assert.equal(marker.icons, 0);
  assert.equal(marker.opacity, 0.4);
  assert.ok(marker.element.classes.has('heurist-map-feature-selected'));
  assert.equal(marker.element.styles.size, 0);
});

test('the halo is set again on a new element (out of a cluster)', () => {
  const { marker } = remembered(FONT);
  selectMarker(marker, true, { color: '#00ff00' });
  marker.addAgain();
  assert.ok(marker.element.classes.has('heurist-map-feature-selected'));
  assert.equal(marker.element.styles.get('--heurist-map-selection-color'), '#00ff00');
});

test('a picture without a colour is not tinted; the anchor follows the size', () => {
  const picture = { iconType: 'url', color: null, iconSize: [20, 20], iconAnchor: [10, 20] };
  assert.equal(selectedMarkerSymbol(picture, { color: '#00ff00' }), picture);
  assert.equal(selectedMarkerSymbol({ ...picture, iconType: 'rectype', color: '#ff0000' }, { color: '#00ff00' }).color, '#00ff00');
  assert.deepEqual(selectedMarkerSymbol(picture, { iconSize: [30, 30] }).iconAnchor, [15, 30]);
});

test('a circle of a clustered layer is selected as a circle marker', () => {
  const { marker } = remembered({ iconType: 'circle', color: '#0000ff', weight: 1, fillOpacity: 0.2, radius: 6 }, { circle: true });
  selectMarker(marker, true, {}, 1, 1);
  const { color, fillColor, weight, fillOpacity, radius } = marker.options.icon.built;
  assert.deepEqual({ color, fillColor, weight, fillOpacity, radius }, { color: '#ff0000', fillColor: '#ffff00', weight: 4, fillOpacity: 0.35, radius: 9 });
  selectMarker(marker, false, {}, 1, 1);
  selectMarker(marker, true, { color: '#00ff00', opacity: 0.5 }, 1, 1);
  assert.equal(marker.options.icon.built.color, '#00ff00');
  assert.equal(marker.opacity, 1, 'its opacity is in the colours');
});

test('a marker that was not remembered is left to the caller', () => {
  assert.equal(selectMarker(fakeMarker(null), true), false);
});

test('icon markers and their samples have the stroke opacity; animations keep it', () => {
  const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.match(read('../../src/engine/LeafletMapAdapter.js'), /icon: buildIcon\(symbol\), opacity: symbol\.opacity/);
  assert.match(read('../../src/engine/leaflet/LeafletLayerAnimation.js'), /child\.setOpacity\(base\.opacity \* factor\)/);
  assert.match(read('../../src/ui/legend/LegendRenderer.js'), /icon\.style\.opacity = [\s\S]*image\.style\.opacity = /);
  assert.match(read('../../src/style.css'), /var\(--heurist-map-selection-color, #ff0000\)/);
});
