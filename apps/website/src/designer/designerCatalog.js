/**
 * @file designerCatalog.js
 * @brief Catalogs of the CMS designer (plan 27c §19): page templates of *Add page* and elements of *Add element*,
 *        with their descriptions and wireframe previews (inline SVG).
 *
 * An entry: `{value, label, description (HTML), preview, available, pending}`. Entries that are not available yet
 * are shown grey and can not be added; `pending` templates can be added but give a blank page for now. A preview is a list of shapes in a 120 x 80 box:
 *   ['h', x, y, w, h]          heading bar        ['t', x, y, w, h]   text lines
 *   ['i', x, y, w, h]          image              ['b', x, y, w, h]   frame (group, card)
 *   ['m', x, y, w, h, label]   module or widget   ['f', x, y, w, h]   filled bar (button, tab, field)
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/** Page templates of *Add page*: the form of a new page follows (plan 27i §9; Blog plan 27i1). */
export const PAGE_TEMPLATES = Object.freeze([{
  label: '',
  items: [
    {
      value: 'blank', label: 'Blank', available: true, defaultTitle: '',
      description: 'A simple page with one text element: a heading with the page title and a paragraph.'
        + '<p>Add other elements to it in the editor.</p>',
      preview: [['h', 10, 8, 60, 7], ['t', 10, 22, 100, 40]]
    },
    {
      value: 'cover', label: 'Cover', available: true, defaultTitle: 'Cover',
      description: 'A welcome page over the whole window: a banner as the background, the logo, title, subtitle and'
        + ' summary of the website and an <i>Enter site</i> button. The header and footer of the website are hidden at first.'
        + '<p>Without a background and with a flag as the logo: an acknowledgement page.</p>',
      preview: [['i', 1, 1, 118, 78], ['i', 50, 14, 20, 16], ['h', 30, 36, 60, 7], ['t', 30, 46, 60, 12], ['f', 48, 62, 24, 8]]
    },
    {
      value: 'landing', label: 'Landing', available: true, defaultTitle: 'Welcome',
      description: 'A welcome page: a banner, the logo and the summary of the website beside a slideshow, buttons'
        + ' (<i>About</i>, <i>Explore</i>), features and news as record cards.<p>Usually the home page of the website.</p>',
      preview: [['i', 10, 8, 18, 18], ['h', 32, 13, 50, 7], ['t', 10, 32, 55, 26], ['f', 10, 64, 22, 7], ['f', 36, 64, 22, 7], ['i', 72, 30, 38, 40]]
    },
    {
      value: 'about', label: 'About', available: true, defaultTitle: 'About',
      description: 'Describes your project in sections of your choice, each with a heading, a starting text and an image:'
        + ' origins, description, aims and methodology, sources of data, acknowledgements, Heurist.',
      preview: [['h', 10, 6, 50, 7], ['i', 10, 18, 30, 24], ['h', 46, 18, 40, 5], ['t', 46, 26, 64, 16],
        ['h', 10, 48, 40, 5], ['t', 10, 56, 64, 16], ['i', 80, 48, 30, 24]]
    },
    {
      value: 'features', label: 'Features', available: true, defaultTitle: 'Features',
      description: 'The main features or parts of the project as cards, each with a title, an image and a short'
        + ' description, in three columns or one under another.',
      preview: [['h', 10, 6, 40, 7], ['b', 8, 20, 32, 54], ['i', 11, 23, 26, 18], ['t', 11, 44, 26, 26],
        ['b', 44, 20, 32, 54], ['i', 47, 23, 26, 18], ['t', 47, 44, 26, 26],
        ['b', 80, 20, 32, 54], ['i', 83, 23, 26, 18], ['t', 83, 44, 26, 26]]
    },
    {
      value: 'team', label: 'Team', available: true, defaultTitle: 'Team',
      description: 'Presents the project team: a card for each person record, made by the Smarty report <i>Team member</i>,'
        + ' or cards with a name, role and text to fill in.',
      preview: [['h', 10, 6, 40, 7], ['b', 10, 20, 46, 26], ['i', 13, 23, 14, 20], ['t', 30, 24, 23, 18],
        ['b', 64, 20, 46, 26], ['i', 67, 23, 14, 20], ['t', 84, 24, 23, 18],
        ['b', 10, 50, 46, 26], ['i', 13, 53, 14, 20], ['t', 30, 54, 23, 18],
        ['b', 64, 50, 46, 26], ['i', 67, 53, 14, 20], ['t', 84, 54, 23, 18]]
    },
    {
      value: 'discover', label: 'Discover', available: true, defaultTitle: 'Discover',
      description: 'A discovery page with the Explorer of the database: search filters, results and the presentation'
        + ' modules (data, map, timeline, graph).<p>Configure the Explorer in the page tree.</p>',
      preview: [['h', 10, 6, 40, 7], ['m', 8, 18, 104, 56, 'Explorer']]
    },
    {
      value: 'storymap', label: 'Story map', available: true, defaultTitle: 'Story map',
      description: 'A story told on a map and a timeline: the Story map element (a story map made in Explorer, chosen in the'
        + ' next step) beside a Map, the Timeline below, as a story map published from Explorer.'
        + '<p>The map and the timeline can be configured in the page tree.</p>',
      preview: [['h', 10, 6, 40, 7], ['m', 8, 18, 50, 38, 'Story'], ['m', 62, 18, 50, 38, 'Map'], ['m', 8, 60, 104, 16, 'Timeline']]
    },
    {
      value: 'blog', label: 'Blog', available: true, defaultTitle: 'News',
      description: 'A blog or news page with dated posts (records <i>Blog entry</i>), the newest first, to keep visitors'
        + ' informed about the latest work, events and publications of your project.'
        + '<p>Shown as a simple list of the posts, as cards (featured posts and a news feed, each opening the post) or with a'
        + ' filter by author, category and title.</p>',
      preview: [['h', 10, 6, 40, 7], ['i', 10, 18, 22, 16], ['h', 36, 18, 50, 4], ['t', 36, 25, 74, 9],
        ['i', 10, 40, 22, 16], ['h', 36, 40, 50, 4], ['t', 36, 47, 74, 9], ['i', 10, 62, 22, 14], ['h', 36, 62, 50, 4], ['t', 36, 69, 74, 7]]
    },
    {
      value: 'contact', label: 'Contact', available: true, defaultTitle: 'Contact',
      description: 'A contact page: address and contact details of the project, an email form which visitors use to send a'
        + ' message (the email address is not shown on the page) and links to social media.',
      preview: [['h', 10, 6, 40, 7], ['t', 10, 20, 40, 30], ['f', 60, 20, 50, 7], ['f', 60, 31, 50, 7], ['f', 60, 42, 50, 20], ['f', 88, 66, 22, 7]]
    },
    {
      value: 'record', label: 'Record page', available: true, defaultTitle: 'Record',
      description: 'One record of the database, for example a person, place or document, shown with a Smarty report'
        + ' (chosen in the next step). Record cards, record fields, media and action menus link to it with the record id.',
      preview: [['h', 10, 6, 60, 7], ['m', 8, 18, 104, 56, 'Record view']]
    },
    {
      value: 'publications', label: 'Publications', available: true, defaultTitle: 'Publications',
      description: 'A bibliography: the publications of the project or the references of the database as a generated'
        + ' report (chosen in the next step), for example grouped by year or type.',
      preview: [['h', 10, 6, 50, 7], ['h', 10, 18, 20, 4], ['t', 10, 24, 100, 16], ['h', 10, 46, 20, 4], ['t', 10, 52, 100, 22]]
    }
  ]
}]);

/** Elements of *Add element* (values of CMS_ELEMENTS where available) in five groups (plan 27n §5). */
export const ELEMENT_GROUPS = Object.freeze([
  {
    label: 'Content',
    items: [
      {
        value: 'text', label: 'Text', available: true, title: 'heading',
        description: 'The simple text box contains WYSIWYG text which can be edited with the embedded TinyMCE text editor.'
          + ' This allows for headings, font styles, quotes, hyperlinks, etc.<p>Embedded media referenced by the database'
          + ' (whether local to the database or a remote reference) will be rendered in place in the page.</p><p>The simple'
          + ' text box may occupy the whole width of the page or be placed within a group or other element to be scaled'
          + ' in width and/or sit next to other elements.</p>',
        preview: [['h', 10, 10, 60, 7], ['t', 10, 24, 100, 46]]
      },
      {
        value: 'media', label: 'Media', available: true,
        description: 'An image, a video or audio player, or a YouTube, Vimeo or SoundCloud player with a caption, from a'
          + ' registered file, a media record or a file field of any record. IIIF, 3D files and PDF are shown as their thumbnail.'
          + '<p>A small size (under 200 px) shows the thumbnail. With the action Player / Viewer a click opens the full view'
          + ' or the player.</p>',
        preview: [['i', 20, 8, 80, 50], ['t', 30, 64, 60, 8]]
      },
      {
        value: 'gallery', label: 'Media gallery', available: true,
        description: 'Images and other media of media records, registered files or the file field of any record, as a gallery or a slideshow.',
        preview: [['i', 8, 8, 32, 30], ['i', 44, 8, 32, 30], ['i', 80, 8, 32, 30], ['i', 8, 42, 32, 30], ['i', 44, 42, 32, 30], ['i', 80, 42, 32, 30]]
      },
      {
        value: 'field', label: 'Record field', available: true,
        description: 'The value of one field of a record, of this website or of this page: a name, a date, a description, an'
          + ' image.<p>The page shows the current value of the record. Translations of the value follow the language of the'
          + ' page. The value can be edited here: the record itself changes.</p>',
        preview: [['h', 10, 28, 100, 7], ['t', 10, 42, 70, 8]]
      },
      {
        value: 'cards', label: 'Record cards', available: true,
        description: 'A card for each record, made by a Smarty template: records picked by hand or a query, at most 50.'
          + ' Shown as a list, a carousel or a slideshow.',
        preview: [['b', 8, 10, 32, 56], ['b', 44, 10, 32, 56], ['b', 80, 10, 32, 56]]
      },
      {
        value: 'report', label: 'Generated report', available: true,
        description: 'Shows a report generated by a report schedule, with one file for each language of the website.',
        preview: [['h', 10, 8, 50, 6], ['t', 10, 20, 100, 52]]
      }
    ]
  },
  {
    label: 'Layout',
    items: [
      {
        value: 'group', label: 'Group', available: true, title: 'caption',
        description: 'A group is normally used to keep several other elements together so that they can be displayed and'
          + ' scaled across the page, for example a search on the left, results in the middle and a map on the right.'
          + '<p>Groups will normally be defined as flex so that they can adjust widths or heights proportionally according'
          + ' to the width and height of the screen or container.</p><p>Without groups, all the elements are displayed'
          + ' one above the other.</p>',
        preview: [['b', 8, 8, 104, 64], ['b', 14, 14, 44, 52], ['b', 62, 14, 44, 52]]
      },
      {
        value: 'mapPanels', label: 'Map with panels', available: true,
        description: 'A map that fills the window below the header, with a panel over it (multilevel layout). Add other'
          + ' elements to the panel, e.g. a list of results or a legend; add more panels or popups to the group.'
          + '<p>Layers of a group: the first element is the base (a map, timeline, image ...), the other groups are shown'
          + ' over it as panels (always shown) or popups (opened by a Show / hide action). On narrow screens the panels are'
          + ' shown below the map.</p>',
        preview: [['m', 8, 8, 104, 64, 'Map'], ['b', 72, 14, 34, 40], ['f', 74, 16, 30, 6], ['t', 74, 26, 30, 22]]
      },
      {
        value: 'columns2', label: 'Group 2 columns', available: true, title: 'caption',
        description: 'A group with two side-by-side columns containing editable text. On narrow screens the columns are'
          + ' shown one above the other.',
        preview: [['t', 8, 10, 50, 60], ['t', 62, 10, 50, 60]]
      },
      {
        value: 'columns3', label: 'Group 3 columns', available: true, title: 'caption',
        description: 'A group with three side-by-side columns containing editable text. On narrow screens the columns are'
          + ' shown one above the other.',
        preview: [['t', 8, 10, 32, 60], ['t', 44, 10, 32, 60], ['t', 80, 10, 32, 60]]
      },
      {
        value: 'accordion', label: 'Accordion', available: true,
        description: 'Organises content into collapsible sections, allowing one or more sections to be opened as required.'
          + '<p>Each section has a label and takes any other elements.</p>',
        preview: [['f', 8, 8, 104, 8], ['t', 12, 20, 96, 22], ['f', 8, 46, 104, 8], ['f', 8, 58, 104, 8]]
      },
      {
        value: 'tabs', label: 'Tabs', available: true,
        description: 'Organises content into separate tabbed sections, with one section displayed at a time.'
          + '<p>Each tab has a label and takes any other elements.</p>',
        preview: [['f', 8, 8, 26, 8], ['f', 36, 8, 26, 8], ['f', 64, 8, 26, 8], ['b', 8, 16, 104, 56], ['t', 14, 24, 92, 40]]
      }
    ]
  },
  {
    label: 'Action and navigation',
    items: [
      {
        value: 'actionmenu', label: 'Action menu', available: true,
        description: 'Your own list of links and actions, shown as links, buttons, icons or a drop-down menu:'
          + '<ul><li>go to a page of the website,</li><li>open another website,</li>'
          + '<li>add a new record (with Heurist Explorer on the page).</li></ul>',
        preview: [['f', 8, 10, 30, 9], ['f', 44, 10, 30, 9], ['f', 80, 10, 30, 9], ['t', 8, 28, 104, 40]]
      },
      {
        value: 'menu', label: 'Main menu', available: true,
        description: 'Provides a navigation menu containing links to the pages of the website.',
        preview: [['f', 8, 10, 104, 9], ['t', 8, 28, 104, 40]]
      }
    ]
  },
  {
    label: 'Modules',
    items: [
      {
        value: 'explorer', label: 'Explorer', available: true,
        description: 'A combination of all presentation modules (data, map, timeline, graph, record view ...) in a flexible'
          + ' and configurable cardinal layout, or a column layout on narrow (mobile) screens, with search filters.',
        preview: [['m', 8, 6, 26, 68, 'Filter'], ['m', 38, 6, 42, 68, 'Data'], ['m', 84, 6, 28, 33, 'Map'], ['m', 84, 41, 28, 33, 'Record']]
      },
      {
        // Result, as in Explorer (review 27n §21.3)
        value: 'data', label: 'Result', available: true,
        description: 'The records as a list or a table, with sorting, paging and selection; a click opens the record.',
        preview: [['f', 8, 8, 104, 7], ['t', 8, 20, 104, 52]]
      },
      {
        value: 'map', label: 'Map', available: true,
        description: 'Records with spatial data on a map, with base maps, map documents, layers and thematic maps.',
        preview: [['m', 8, 8, 104, 64, 'Map']]
      },
      {
        value: 'timeline', label: 'Timeline', available: true,
        description: 'Records with dates and date ranges on a timeline that can be zoomed and moved.',
        preview: [['f', 12, 20, 40, 6], ['f', 30, 32, 60, 6], ['f', 62, 44, 34, 6], ['f', 20, 56, 20, 6], ['b', 8, 66, 104, 6]]
      },
      {
        value: 'graph', label: 'Graph', available: true,
        description: 'Records as nodes of a network graph, with their links and relationships as edges; nodes can be'
          + ' expanded to their linked records.',
        preview: [['m', 8, 8, 104, 64, 'Graph']]
      },
      {
        value: 'recordview', label: 'Record view', available: true,
        description: 'The full view of one record: its fields, media and linked records. It shows the record selected in'
          + ' other modules, or a fixed record.',
        preview: [['h', 10, 8, 60, 7], ['i', 10, 20, 30, 24], ['t', 46, 20, 64, 50], ['t', 10, 50, 30, 20]]
      },
      {
        value: 'filter', label: 'Filter', available: true,
        description: 'Saved filters and query sources as buttons, a list or a select; the chosen one shows its records'
          + ' in the modules of the page (a filter with parameters shows its form first). Stop while a search runs.',
        preview: [['f', 8, 10, 40, 8], ['f', 8, 22, 40, 8], ['f', 8, 34, 40, 8], ['t', 56, 10, 56, 50]]
      },
      {
        value: 'crosstabs', label: 'Crosstabs', available: true,
        description: 'A cross tabulation of the records by the values of up to three fields, with counts, sums or averages,'
          + ' percentages and charts; the records come from the Filter widget or the query of the crosstab. Choose a'
          + ' crosstab made in Explorer (tool Crosstabs).',
        preview: [['f', 8, 8, 104, 7], ['b', 8, 18, 104, 54], ['t', 12, 22, 96, 46]]
      },
      {
        value: 'storymap', label: 'Story map', available: true,
        description: 'The story of the selected record (e.g. the life events of a person) as a vertical or horizontal list, a carousel or tabs;'
          + ' the current element is shown on a map of the page. Choose a story map made in Explorer (tool Story map).',
        preview: [['t', 8, 8, 36, 64], ['m', 48, 8, 64, 64, 'Map']]
      }
    ]
  },
  {
    label: 'Helpers and sets',
    items: [
      {
        value: 'breadcrumbs', label: 'Breadcrumbs', available: true,
        description: 'Where the visitor is: Home › Section › Page (the record on a record page), or the record pages'
          + ' visited before (History).',
        preview: [['f', 8, 12, 22, 7], ['f', 36, 12, 22, 7], ['f', 64, 12, 30, 7], ['t', 8, 28, 104, 40]]
      },
      {
        value: 'language', label: 'Language switcher', available: true,
        description: 'Switches the website to another of its languages (multilingual websites); the visitor stays on'
          + ' the same page.',
        preview: [['f', 70, 10, 12, 8], ['f', 84, 10, 12, 8], ['f', 98, 10, 12, 8], ['t', 8, 28, 104, 40]]
      },
      {
        value: 'badges', label: 'Badges', available: true,
        description: 'A row of logos with links: the participants, sponsors or hosts of the project. For social media use'
          + ' Social media links.',
        preview: [['i', 6, 28, 22, 22], ['i', 34, 28, 22, 22], ['i', 62, 28, 22, 22], ['i', 90, 28, 22, 22]]
      },
      {
        value: 'social', label: 'Social media links', available: true,
        description: 'Icons with links to the website on social media (Facebook, Mastodon, YouTube ...): enter the addresses of'
          + ' the networks you use.',
        preview: [['i', 10, 30, 16, 16], ['i', 32, 30, 16, 16], ['i', 54, 30, 16, 16], ['i', 76, 30, 16, 16]]
      },
      {
        value: 'email', label: 'Email form', available: true,
        description: 'A form which visitors use to send an email to the website owner (the address is not shown).',
        preview: [['f', 10, 10, 100, 8], ['f', 10, 22, 100, 8], ['f', 10, 34, 100, 26], ['f', 82, 64, 28, 8]]
      },
      {
        value: 'headerSet', label: 'Header: default set', available: true,
        description: 'The header of the website: logo, title and subtitle of the website record, the main menu and the'
          + ' language switch; the banner image of the website is its background. One row on normal screens, two rows on'
          + ' medium screens, stacked on narrow screens, a column in a vertical header (Styles, Navigation and layout).',
        preview: [['i', 6, 12, 14, 14], ['h', 24, 13, 30, 6], ['t', 24, 20, 24, 5], ['f', 60, 15, 40, 6], ['f', 104, 15, 10, 6]]
      },
      {
        value: 'siteFooter', label: 'Footer: default set', available: true,
        description: 'Choose the blocks of a footer: partners and sponsors (badges), social media, links to pages, copyright,'
          + ' Powered by Heurist and the organisation that hosts this Heurist.',
        preview: [['i', 8, 50, 18, 14], ['i', 30, 50, 18, 14], ['f', 56, 50, 24, 5], ['f', 56, 58, 24, 5], ['t', 86, 50, 26, 16]]
      }
    ]
  }
]);

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Wireframe preview of a catalog entry.
 *
 * @param {Array<Array>} shapes See the file header.
 * @returns {SVGElement}
 */
export function previewSvg(shapes = []) {
  const svg = node('svg', { viewBox: '0 0 120 80', class: 'h-cms-pv', 'aria-hidden': 'true' });
  svg.append(node('rect', { x: 1, y: 1, width: 118, height: 78, rx: 3, class: 'h-cms-pv-page' }));
  for (const [kind, x, y, w, h, label] of shapes) {
    if (kind === 't') {
      for (let line = y + 2; line < y + h; line += 6) {
        const width = line + 6 >= y + h ? w * 0.6 : w;
        svg.append(node('rect', { x, y: line, width, height: 2.5, rx: 1, class: 'h-cms-pv-line' }));
      }
    } else if (kind === 'i') {
      svg.append(node('rect', { x, y, width: w, height: h, class: 'h-cms-pv-image' }));
      svg.append(node('path', { d: `M${x} ${y + h}L${x + w * 0.4} ${y + h * 0.45}L${x + w * 0.65} ${y + h * 0.75}L${x + w * 0.8} ${y + h * 0.6}L${x + w} ${y + h}Z`, class: 'h-cms-pv-hill' }));
    } else if (kind === 'b') {
      svg.append(node('rect', { x, y, width: w, height: h, rx: 2, class: 'h-cms-pv-frame' }));
    } else if (kind === 'm') {
      svg.append(node('rect', { x, y, width: w, height: h, rx: 2, class: 'h-cms-pv-module' }));
      // font size in units of the 120 x 80 box
      const text = node('text', { x: x + w / 2, y: y + h / 2 + 2.5, 'font-size': 7, class: 'h-cms-pv-label' });
      text.textContent = label || '';
      svg.append(text);
    } else {
      svg.append(node('rect', { x, y, width: w, height: h, rx: 1.5, class: kind === 'h' ? 'h-cms-pv-heading' : 'h-cms-pv-bar' }));
    }
  }
  return svg;
}

function node(tag, attrs) {
  const element = document.createElementNS ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  return element;
}
