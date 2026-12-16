/**
 * @file storyMapStyles.js
 * @brief The *Animation and styles* form of a story map (plan 27q4 §11): one set of HEditForm fields — the places by
 *        role, the pattern, the animation, the flight and the symbology by role (begin, transition, end, moving
 *        symbol, line) — used inline in the Mapping section of the Story map editor (the story map) and in the popup of
 *        the field *Animation and Styles* (2-1090) of one story element (`inherit`: empty = the value of the story map).
 *        Pure: the fields, the conversion between the form values and the settings, a short description.
 *
 *   const fields = storyStylesFields({ inherit: true });
 *   const values = stylesFormValues(elementMapSettings(fieldValue));
 *   const own = stylesFromValues(form.getValues(), { inherit: true });   // → JSON of field 2-1090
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

import {
  ANIMATION_PRESET_NAMES, SYMBOLOGY_ROLES, connectValue, geoPaths, normalizeAnimation
} from './storyMapPatterns.js';

/** Roles of the places, in the order of the form. */
const PLACE_ROLES = Object.freeze(['begin', 'transition', 'end']);

/** Choices of *Connect the places*. */
export const CONNECT_TERMS = Object.freeze([
  { id: 'none', label: 'No line' }, { id: 'path', label: 'Path' }, { id: 'arc', label: 'Arc' },
  { id: 'smooth', label: 'Smooth path' },
  { id: 'path_noarrow', label: 'Path without arrows' }, { id: 'arc_noarrow', label: 'Arc without arrows' },
  { id: 'smooth_noarrow', label: 'Smooth path without arrows' }
]);

/** Choices of *Animation* (the presets, plan 27q4 §8.2). */
export const ANIMATION_TERMS = Object.freeze([
  { id: 'none', label: 'None (jump)' }, { id: 'fly', label: 'Fly' }, { id: 'fly_fade', label: 'Fly and fade in' },
  { id: 'draw_path', label: 'Draw the path' }, { id: 'follow_path', label: 'Follow the path' }, { id: 'morph', label: 'Change (morph)' }
]);

/** Help texts of the fields. */
export const STYLES_HELP = Object.freeze({
  begin: 'Geographic fields of the story element or of the records it points to: the place where the element begins, or its only place.',
  transition: 'Places on the way, in their order.',
  end: 'Places where the element ends. Several end places fork from the last transition place (or from the single begin place).',
  connect: 'How the places of one element are connected: straight lines (Path), light curves (Arc) or one smooth curve through all places (Smooth path), with or without arrows at the ends. One begin → transitions → one end is one path. Several begin places are connected with the first transition place (or with the single end place); several end places with the last transition place (or with the single begin place). One begin place with several polyline transitions and as many end places: each polyline is a separate route from the begin place to its own end place. Several begin and end places without transitions are connected in pairs; when their numbers differ there is no line. A polygon is connected at its centre.',
  animation: 'What happens on the map when an element becomes current: the flight, then the places appear, the line is drawn, a marker follows the path, or the begin polygon changes into the end polygon. A story element can have its own values in its field Animation and Styles.',
  duration: 'Duration of each part of the animation, in milliseconds: the move of the map to the element, then the drawing of the path, the marker along the path, or the change of the polygon. Before a path or a change the map moves at most 1500. All paths of one element share this time: a short and a long path take the same time. 0 = no animation.',
  beginSymbology: 'Symbol of the begin places (or the only place) of the current element. Empty: the default style of the map. Thematic map: the symbol by the values of fields of the story element.',
  transitionSymbology: 'Symbol of the transition places. Thematic map: the symbol by the values of fields of the story element.',
  endSymbology: 'Symbol of the end places. Thematic map: the symbol by the values of fields of the story element.',
  moverSymbology: 'Symbol that moves along the line with the animation Follow the path.',
  lineSymbology: 'Line between the places of the current element. Thematic map: the line by the values of fields of the story element.',
  clearPrevious: 'This element begins a new part of the story (e.g. a new campaign): the places of the elements before it are hidden on the map. They are shown again when an earlier element becomes current.'
});

/** The note of the popup of one element (the help texts stay the same: they are translated as they are). */
export const INHERIT_NOTE = 'Empty fields use the values of the story map.';

/** Form names of the symbology roles. */
const symbologyName = (role) => `${role}Symbology`;

/** Labels of the symbology roles. */
const SYMBOLOGY_LABELS = Object.freeze({
  begin: 'Begin symbology', transition: 'Transition symbology', end: 'End symbology', mover: 'Moving symbol', line: 'Line symbology'
});

/** @returns {boolean} A plain object. */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The first of a form value. */
const one = (value) => (Array.isArray(value) ? value[0] : value);

/** A symbology from a form value (JSON text or object), null when empty. */
function parseSymbology(value) {
  const first = one(value);
  if (first == null || first === '') return null;
  let parsed = first;
  if (typeof first === 'string') {
    try {
      parsed = JSON.parse(first);
    } catch {
      return null;
    }
  }
  return isObject(parsed) && Object.keys(parsed).length ? parsed : null;
}

/**
 * The fields of the form (HEditForm children).
 *
 * @param {object} [options]
 * @param {boolean} [options.inherit=false] The popup of one element: every field may be empty (the story map value).
 * @param {boolean} [options.element=false] The popup of one story element: also *Clear previous stories on map*.
 * @returns {Array<object>}
 */
export function storyStylesFields({ inherit = false, element = false } = {}) {
  const help = (key) => STYLES_HELP[key];
  const select = (name, label, terms) => ({
    name, type: 'enum', mode: 'select', label, help: help(name), terms: [...terms],
    ...(inherit ? { clearable: true, emptyLabel: '(as the story map)' } : { clearable: false })
  });
  return [
    { name: 'begin', type: 'special', special: 'geoFields', max: 0, label: 'Begin or main', help: help('begin'), ...(inherit ? {} : { req: 'recommended' }) },
    { name: 'transition', type: 'special', special: 'geoFields', max: 0, label: 'Transition', help: help('transition') },
    { name: 'end', type: 'special', special: 'geoFields', max: 0, label: 'End', help: help('end') },
    select('connect', 'Connect the places', CONNECT_TERMS),
    select('animation', 'Animation', ANIMATION_TERMS),
    { name: 'duration', type: 'integer', label: 'Animation duration (ms)', help: help('duration'), minValue: 0, maxValue: 20000, step: 100,
      clearable: inherit },
    ...SYMBOLOGY_ROLES.map((role) => ({
      // the moving symbol is one marker: the symbol editor only; the others also a thematic map (2026-12-05)
      name: symbologyName(role), type: 'special', special: role === 'mover' ? 'symbol' : 'symbology', label: SYMBOLOGY_LABELS[role],
      help: help(symbologyName(role)),
      ...(role === 'mover' ? { showWhen: { animation: inherit ? ['follow_path', ''] : 'follow_path' } } : {})
    })),
    ...(element ? [{ name: 'clearPrevious', type: 'boolean', mode: 'checkbox', label: 'Clear previous stories on map',
      help: help('clearPrevious'), clearable: false, default: false }] : [])
  ];
}

/**
 * The values of the form for a `map` (of the story map, normalised) or for the own settings of an element
 * (elementMapSettings): what is missing is empty.
 *
 * @param {object} map
 * @returns {object} Form values.
 */
export function stylesFormValues(map) {
  const source = map || {};
  const places = source.places || {};
  const symbology = source.symbology || {};
  const values = {
    connect: source.connect ?? null,
    animation: source.animation?.preset ?? null,
    duration: source.duration ?? null
  };
  if (source.clearPrevious === true) values.clearPrevious = true;
  for (const role of PLACE_ROLES) values[role] = [...(places[role] || [])];
  for (const role of SYMBOLOGY_ROLES) values[symbologyName(role)] = symbology[role] ? JSON.stringify(symbology[role]) : '';
  return values;
}

/**
 * The settings from the values of the form. For the story map: every key (`places`, `connect`, `animation`,
 * `duration`, `symbology` with every role); for an element (`inherit`): only what is set.
 *
 * @param {object} values Form values.
 * @param {object} [options]
 * @param {boolean} [options.inherit=false]
 * @param {object} [options.previous] The `map` before: own animation steps (preset `custom`, not offered) are kept.
 * @returns {object}
 */
export function stylesFromValues(values, { inherit = false, previous = null } = {}) {
  const result = {};
  const places = Object.fromEntries(PLACE_ROLES.map((role) => [role, geoPaths([values?.[role] ?? []].flat().map(String))]));
  const anyPlace = PLACE_ROLES.some((role) => places[role].length);
  if (!inherit || anyPlace) result.places = places;
  const connect = connectValue(one(values?.connect));
  if (connect) result.connect = connect;
  const preset = one(values?.animation);
  if (preset === 'custom' && previous?.animation?.preset === 'custom') result.animation = structuredClone(previous.animation);
  else if (ANIMATION_PRESET_NAMES.includes(preset)) result.animation = normalizeAnimation({ preset });
  const durationValue = one(values?.duration);
  const duration = Number(durationValue);
  if (durationValue != null && durationValue !== '' && Number.isFinite(duration) && duration >= 0) result.duration = duration;
  const symbology = {};
  for (const role of SYMBOLOGY_ROLES) {
    const value = parseSymbology(values?.[symbologyName(role)]);
    if (value || !inherit) symbology[role] = value;
  }
  if (!inherit || Object.keys(symbology).length) result.symbology = symbology;
  const clear = one(values?.clearPrevious);
  if (inherit && (clear === true || clear === 'true' || clear === 1 || clear === '1')) result.clearPrevious = true;
  return result;
}

/**
 * The value of field 2-1090 for the own settings of an element: JSON, '' when the element has none.
 *
 * @param {object} own stylesFromValues with `inherit`.
 * @returns {string}
 */
export function elementStylesValue(own) {
  return own && Object.keys(own).length ? JSON.stringify(own) : '';
}

/**
 * The own settings of an element in words (the field in the record editor): "Arc, Draw the path, own places, 2 styles".
 *
 * @param {object} own elementMapSettings.
 * @param {(text: string) => string} [translate]
 * @returns {string}
 */
export function describeElementStyles(own, translate = (text) => text) {
  if (!own || !Object.keys(own).length) return '';
  const label = (terms, id) => translate(terms.find((term) => term.id === id)?.label || id);
  const parts = [];
  if (own.connect) parts.push(label(CONNECT_TERMS, own.connect));
  if (own.animation) parts.push(own.animation.preset === 'custom' ? translate('Own animation steps') : label(ANIMATION_TERMS, own.animation.preset));
  if (own.places) parts.push(translate('own places'));
  if (own.duration != null) parts.push(`${translate('duration')} ${own.duration} ms`);
  const styles = Object.keys(own.symbology || {}).length;
  if (styles) parts.push(`${styles} ${translate(styles === 1 ? 'style' : 'styles')}`);
  if (own.clearPrevious) parts.push(translate('clears earlier places'));
  return parts.join(', ');
}
