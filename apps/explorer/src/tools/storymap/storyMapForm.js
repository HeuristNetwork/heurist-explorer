/**
 * @file storyMapForm.js
 * @brief Settings form of the Story map tool (plan 27q1 §15): the HEditForm JSON in three sections Source /
 *        Presentation / Mapping, made only of existing inputs and special editors, and the conversion between the
 *        story map settings (storyMapModel.js) and the values of the form.
 *
 * The story topics query and the expansion rule are named by their field ids (DT_QUERY_STRING, DT_EXPANSION_RULES):
 * the special editors of the Query source record (RecordEditorHost.specialEditors) work on them unchanged.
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

import { STORY_KEEPS, STORY_LIMIT, normalizeStoryMapSettings } from '#shared/widgets/storymap/storyMapModel.js';
import { storyAnimationFields, storyStylesFields, stylesFormValues, stylesFromValues } from '#shared/widgets/storymap/storyMapStyles.js';

/** Help texts of the form (Artem's texts, corrected, review 1 2026-11-20). */
export const HELP = Object.freeze({
  topicType: 'Record type of the records whose stories are told, e.g. Person or Expedition. Show for offers the records of this type.',
  single: 'The story map tells one story: its elements are found by a query. There is no story topic and nothing to choose in Show for.',
  singleElements: 'The records that tell the story in time and on the map. All story elements must be of one record type.',
  topics: 'Optional: the records whose stories are told, e.g. the persons of a project. Show for offers them as "Story topics"; a website page offers them as its choice.',
  elements: 'Records that tell the story of a topic in time and on the map, e.g. the life events of a person or the campsites of an expedition. They are found by an expansion rule from the topic. All story elements must be of one record type.',
  order: 'Order of the story elements: by the first date of the element, by a date field, as found by the rule, or set by hand for each story.',
  manual: 'The order of the elements of the story shown now. Drag the elements; the order is kept for this story topic.',
  limit: 'Most story elements read for one story topic.',
  start: 'Shown before the first element: a text ({title} = the title of the story topic) or a template run on the story topic.',
  end: 'Shown after the last element: a text ({title} = the title of the story topic) or a template run on the story topic.',
  template: 'Template of one story element.',
  layout: 'Vertical: the elements one below the other; Horizontal: side by side; Carousel: one element with Previous / Next; Tabs: a tab per element.',
  position: 'Where the start and end info is shown.',
  distinct: 'How the current element is marked in a vertical or horizontal story.',
  intro: 'Shown until a story topic is selected.',
  empty: 'Shown when a story topic has no story elements (they may exist but not be public).',
  background: 'Map document shown under the story, e.g. all places of all topics or a historical base map. Without it all map documents are switched off while the story is shown.',
  fromTopic: 'Every story topic has its own background map: the map document linked to the topic record by a pointer field or a relationship. A topic without one is shown on the Background map above.',
  timeFilter: 'Show only the features of the background map whose time overlaps the time of the current element.',
  keep: 'Places of the other elements on the map. Up to the current element: the elements before the current one stay in their own styles (a campaign, the route so far); The whole story: the places of all elements in grey.'
});

/** Names of the fields whose change needs Apply (a query is run, or a map document loaded). */
export const MANUAL_APPLY = Object.freeze({ query: 'query', rules: 'rules', background: 'background', single: 'single', elements: 'elementsQuery',
  topicBackground: 'topicBackground' });

/**
 * Texts by language → values of a multilingual field (`["text", "fre:texte"]`).
 *
 * @param {object} texts `{def, fre, …}`.
 * @returns {string[]}
 */
export function textValues(texts) {
  const list = [];
  if (texts?.def) list.push(texts.def);
  for (const [language, text] of Object.entries(texts || {})) {
    if (language !== 'def' && text) list.push(`${language}:${text}`);
  }
  return list;
}

/**
 * Values of a multilingual field → texts by language.
 *
 * @param {string[]|string|null} values
 * @returns {object} `{def, fre, …}`.
 */
export function valueTexts(values) {
  const texts = {};
  for (const value of [values ?? []].flat()) {
    const text = String(value ?? '');
    const match = /^([a-z]{3}):([\s\S]*)$/.exec(text);
    if (match) texts[match[1]] = match[2];
    else if (text.trim()) texts.def = text;
  }
  return texts;
}

/**
 * The form JSON.
 *
 * @param {object} context
 * @param {{query: number, rules: number, mapDocument: number}} context.ids Field ids of the query and the rule, the
 *        record type Map document.
 * @param {Array<{id: number, title: string, card: boolean}>} context.templates Report templates.
 * @param {Array<{id: number, label: string}>} context.dateFields Date fields of the story element type.
 * @returns {object} heurist-edit-form/1.
 */
export function storyMapForm({ ids, templates = [], dateFields = [] }) {
  const templateTerms = templates.map((item) => ({ id: String(item.id), label: item.card ? item.title : `${item.title} (not a card)` }));
  const template = (name, label, help) => ({ name, type: 'enum', mode: 'select', label, help, terms: templateTerms, emptyLabel: '(none)' });
  // fields of a story map with story topics (hidden for a single story)
  const withTopic = { single: false };
  return {
    format: 'heurist-edit-form/1',
    groups: [
      {
        id: 'source', type: 'accordion', label: 'Source', open: true,
        children: [
          { name: 'title', type: 'freetext', label: 'Name', req: 'required' },
          // Single story (item 20, 2026-12-18): no topic; the elements by a query instead of a rule from the topic
          { name: MANUAL_APPLY.single, type: 'boolean', mode: 'checkbox', label: 'Single story', help: HELP.single, clearable: false,
            req: 'recommended' },
          // the record type of the topics, required; the query is optional (27q3 Story map review, 2026-11-25)
          // the shared record type picker (27q3 §17.4): grouped, hide without records
          { name: 'topicType', type: 'enum', mode: 'select', label: 'Story topic record type', help: HELP.topicType, req: 'required',
            source: 'rectypes', hideEmpty: true, showWhen: withTopic },
          { name: String(ids.query || MANUAL_APPLY.query), type: 'special', special: 'query', label: 'Story topics', help: HELP.topics, showWhen: withTopic },
          { name: String(ids.rules || MANUAL_APPLY.rules), type: 'special', special: 'rules', label: 'Story elements', help: HELP.elements, req: 'required',
            showWhen: withTopic },
          { name: MANUAL_APPLY.elements, type: 'special', special: 'elementsQuery', label: 'Story elements', help: HELP.singleElements, req: 'required',
            showWhen: { single: true } },
          { name: 'order', type: 'enum', mode: 'select', label: 'Order', help: HELP.order, clearable: false, terms: orderTerms(dateFields) },
          { name: 'dir', type: 'enum', mode: 'radio', label: 'Direction', clearable: false,
            terms: [{ id: 'asc', label: 'Ascending' }, { id: 'desc', label: 'Descending' }], showWhen: directionShown(dateFields) },
          { name: 'manual', type: 'special', special: 'manualOrder', label: 'Manual order', help: HELP.manual, showWhen: { order: 'manual' } },
          { name: 'limit', type: 'integer', label: 'Limit', help: HELP.limit, minValue: 1, maxValue: STORY_LIMIT.max, clearable: false }
        ]
      },
      { id: 'start', type: 'group', inner: true, label: 'Start info', help: HELP.start,
        children: [
          { name: 'startText', type: 'blocktext', label: 'Content', rows: 3, multilang: true },
          { ...template('startTemplate', 'Template', ''), showWhen: withTopic }
        ] },
      { id: 'end', type: 'group', inner: true, label: 'End info', help: HELP.end,
        children: [
          { name: 'endText', type: 'blocktext', label: 'Content', rows: 3, multilang: true },
          { ...template('endTemplate', 'Template', ''), showWhen: withTopic }
        ] },
      {
        id: 'presentation', type: 'accordion', label: 'Presentation', open: true,
        children: [
          { ...template('template', 'Story element template', HELP.template), req: 'required' },
          { name: 'layout', type: 'enum', mode: 'select', label: 'Show as', help: HELP.layout, clearable: false, req: 'recommended',
            terms: [{ id: 'list', label: 'Vertical' }, { id: 'horizontal', label: 'Horizontal' }, { id: 'carousel', label: 'Carousel' }, { id: 'tabs', label: 'Tabs' }] },
          { name: 'startMode', type: 'enum', mode: 'select', label: 'Start info', help: HELP.position, clearable: false,
            terms: [{ id: 'none', label: 'None' }, { id: 'inline', label: 'As the first element' }, { id: 'header', label: 'Above the story' }] },
          { name: 'endMode', type: 'enum', mode: 'select', label: 'End info', clearable: false,
            terms: [{ id: 'none', label: 'None' }, { id: 'inline', label: 'As the last element' }, { id: 'footer', label: 'Below the story' }] },
          { name: 'distinct', type: 'enum', mode: 'select', label: 'Current element', help: HELP.distinct, clearable: false, showWhen: { layout: ['list', 'horizontal'] },
            terms: [{ id: 'highlight', label: 'Highlight' }, { id: 'veil', label: 'Veil the others' }, { id: 'none', label: 'None' }] },
          { name: 'intro', type: 'blocktext', label: 'Introduction', help: HELP.intro, rows: 2, multilang: true, showWhen: withTopic },
          { name: 'empty', type: 'blocktext', label: 'No story found', help: HELP.empty, rows: 2, multilang: true }
        ]
      },
      {
        id: 'mapping', type: 'accordion', label: 'Mapping', open: false,
        children: [
          { name: MANUAL_APPLY.background, type: 'resource', label: 'Background map', help: HELP.background, targetTypes: ids.mapDocument ? [ids.mapDocument] : [],
            pointerMode: 'browseonly' },
          // a background map per topic (item 19b, 2026-12-18); waits for Apply as the background map
          { name: MANUAL_APPLY.topicBackground, type: 'boolean', mode: 'checkbox', label: 'Use map document linked to story topic record',
            help: HELP.fromTopic, clearable: false, req: 'recommended', showWhen: withTopic },
          { name: 'timeFilter', type: 'boolean', mode: 'checkbox', label: 'Apply time filter on the background map', help: HELP.timeFilter },
          // none / the elements before the current one / all (27q4 §15, 2026-12-08)
          { name: 'keep', type: 'enum', mode: 'select', label: 'Keep on the map', help: HELP.keep, clearable: false,
            terms: [{ id: 'none', label: 'Only the current element' }, { id: 'past', label: 'Up to the current element' }, { id: 'all', label: 'The whole story' }] },
          // Animation and styles (plan 27q4 §11): the same fields as the popup of field 2-1090 of a story element
          ...storyStylesFields()
        ]
      },
      { id: 'animation', type: 'group', inner: true, label: 'Animation', children: storyAnimationFields() }
    ]
  };
}

/**
 * The choices of the order: the first date, the date fields of the element type, as found, manual.
 *
 * @param {Array<{id: number, label: string}>} dateFields
 * @returns {Array<{id: string|number, label: string}>}
 */
export function orderTerms(dateFields) {
  return [
    { id: 'date', label: 'Date (the first date of the element)' },
    ...dateFields.map((field) => ({ id: Number(field.id), label: field.label })),
    { id: 'rule', label: 'As found' },
    { id: 'manual', label: 'Manual' }
  ];
}

/**
 * When Ascending / Descending is shown: an order by a date, not As found or Manual (review 3, 2026-11-20).
 *
 * @param {Array<{id: number, label: string}>} dateFields
 * @returns {object} showWhen of the direction.
 */
export function directionShown(dateFields) {
  return { order: orderTerms(dateFields).map((term) => term.id).filter((id) => id !== 'rule' && id !== 'manual') };
}

/**
 * The values of the form for a story map.
 *
 * @param {{title: string, query: string, settings: object}} values Name, query text and normalised settings.
 * @param {{query: number, rules: number}} ids
 * @returns {object} Form values.
 */
export function formValues({ title, query, settings }, ids) {
  const { story, element, start, end, presentation, map } = settings;
  const json = (value) => (value ? JSON.stringify(value) : '');
  return {
    title,
    [MANUAL_APPLY.single]: story.single === true,
    topicType: story.topicType ? String(story.topicType) : null,
    // the query of the record: the story topics, or the elements of a single story
    [String(ids.query || MANUAL_APPLY.query)]: story.single ? '' : query || '',
    [MANUAL_APPLY.elements]: story.single ? query || '' : '',
    [String(ids.rules || MANUAL_APPLY.rules)]: story.rule ? JSON.stringify([story.rule]) : '',
    order: story.order.by,
    dir: story.order.dir,
    manual: json(Object.keys(story.order.manual).length ? story.order.manual : null),
    limit: story.limit,
    startText: textValues(start.text),
    startTemplate: start.template ? String(start.template) : null,
    endText: textValues(end.text),
    endTemplate: end.template ? String(end.template) : null,
    template: element.template ? String(element.template) : null,
    layout: presentation.layout,
    startMode: start.mode,
    endMode: end.mode,
    distinct: presentation.distinct,
    intro: textValues(presentation.messages.intro),
    empty: textValues(presentation.messages.empty),
    [MANUAL_APPLY.background]: map.background?.mapDocument || null,
    [MANUAL_APPLY.topicBackground]: map.background?.fromTopic === true,
    timeFilter: map.background?.timeFilter === true,
    keep: map.keep,
    ...stylesFormValues(map)
  };
}

/**
 * Name, query and settings from the values of the form.
 *
 * @param {object} values Form values (getValues, with the hidden fields).
 * @param {{query: number, rules: number}} ids
 * @param {object} [previous] Settings before (what the form does not show: `actions`).
 * @returns {{title: string, query: string, settings: object}}
 */
export function valuesSettings(values, ids, previous = null) {
  const parse = (text) => {
    if (text == null || text === '') return null;
    if (typeof text === 'object') return text;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };
  const one = (value) => (Array.isArray(value) ? value[0] : value);
  const rules = parse(one(values[String(ids.rules || MANUAL_APPLY.rules)]));
  const single = one(values[MANUAL_APPLY.single]) === true;
  const mapDocument = Number(one(values[MANUAL_APPLY.background])) || 0;
  const settings = normalizeStoryMapSettings({
    story: {
      single,
      topicType: Number(one(values.topicType)) || null,
      rule: Array.isArray(rules) ? rules[0] || null : rules,
      order: { by: one(values.order), dir: one(values.dir), manual: parse(one(values.manual)) || {} },
      limit: Number(one(values.limit)) || STORY_LIMIT.default
    },
    element: { template: Number(one(values.template)) || null },
    start: { mode: one(values.startMode), template: Number(one(values.startTemplate)) || null, text: valueTexts(values.startText) },
    end: { mode: one(values.endMode), template: Number(one(values.endTemplate)) || null, text: valueTexts(values.endText) },
    presentation: {
      layout: one(values.layout),
      distinct: one(values.distinct),
      messages: { intro: valueTexts(values.intro), empty: valueTexts(values.empty) }
    },
    map: {
      background: { mapDocument, timeFilter: one(values.timeFilter) === true, fromTopic: one(values[MANUAL_APPLY.topicBackground]) === true },
      // places, pattern, animation (own steps, not offered by the form, stay), flight, symbology by role
      ...stylesFromValues(values, { previous: previous?.map }),
      keep: STORY_KEEPS.includes(one(values.keep)) ? one(values.keep) : 'none'
    },
    actions: previous?.actions ?? null
  });
  return {
    title: String(one(values.title) ?? '').trim(),
    query: String(one(values[single ? MANUAL_APPLY.elements : String(ids.query || MANUAL_APPLY.query)]) ?? '').trim(),
    settings
  };
}
