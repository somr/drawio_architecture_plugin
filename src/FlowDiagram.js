'use strict';

// Flow pages (specs §10.10): draws one flow view (FlowViews.buildView +
// layout) on its generated page — boxes (in System containers on the
// Workflow / Tier page), one keyed edge per ordered pair, and the key table
// below. The page is wiped and re-created on every run; its cells carry the
// view's PROP_MODEL_VIEW marker, so forEachPage skips it.

var GP = require('./GeneratedPage');
var FlowViews = require('./FlowViews');

var TOP       = 112;    // the diagram starts below the title and legend
var PAIR_OFF  = 10;     // the two directions of a pair, each this far off the centre line
var TABLE_GAP = 60;     // between the diagram and the key table
var HEAD_ROW  = 26;     // a key block's heading
var ROW       = 22;     // one underlying flow
var BLOCK_GAP = 14;     // between key blocks
var DESC_MAX  = 60;     // characters of a description shown in a row

// Key table columns: [title, width].
var COLUMNS = [['Flow', 340], ['Levels', 250], ['ID', 140], ['Description', 280], ['Kind', 80], ['Pages', 170]];
var TABLE_W = COLUMNS.reduce(function(w, c) { return w + c[1]; }, 0);

var KIND_LABEL = { declared: 'declared', lifted: 'lifted', projected: 'projected' };

/**
 * Draws the view v (FlowViews.buildView) with its layout
 * (layoutSystemView / layoutTierView) on its page, as one undo step (plus
 * one for creating the page). Switches to the page.
 *
 * meta: { source, generated } for the title. ctx: { pagesOf
 * (GP.pagesOfElements), index (where to insert the page when it is new) }.
 * Returns { page, edges, flows }.
 */
function render(ui, sp, model, meta, v, layout, ctx) {
  var esc = mxUtils.htmlEntities;
  var def = FlowViews.VIEWS[v.view];
  var kind = v.view === 'system' ? sp.MODEL_VIEW_FLOWS_SYSTEM : sp.MODEL_VIEW_FLOWS_TIER;
  var pageName = 'Flows – ' + def.label;

  var byId = {};
  model.elements.forEach(function(el) { byId[el.id] = el; });
  var issues = GP.findingsByElement(model, sp);
  var connIssues = GP.findingsByConnector(model);
  var pagesOf = ctx.pagesOf || {};

  var page = GP.showPage(ui, sp, kind, pageName, ctx.index);
  var graph = ui.editor.graph;
  var gm = graph.model;
  var value = GP.valueFactory(sp, kind);
  var width = Math.max(TABLE_W, layout.width);

  function name(id) { return byId[id] ? byId[id].name : id; }
  function level(id) { return byId[id] ? sp.getLevelLabel(byId[id].type) : '?'; }
  function pairText(from, to) {
    return name(from) + ' (' + from + ') → ' + name(to) + ' (' + to + ')';
  }

  // One tooltip line per underlying flow, page names as links.
  function sourceLine(item) {
    var s = item.src;
    var where = GP.pagesOfRefs(s.refs);
    return esc(KIND_LABEL[item.kind] + ': ' + pairText(s.from, s.to) +
               (s.id ? ' — ' + s.id : '') + (s.description ? ' — ' + s.description : '')) +
           (where.length ? ' [' + GP.pageLinks(where) + ']' : '');
  }
  function capped(items, key) {
    var lines = items.slice(0, GP.TOOLTIP_ROWS).map(sourceLine);
    if (items.length > GP.TOOLTIP_ROWS) {
      lines.push(esc('… ' + (items.length - GP.TOOLTIP_ROWS) + ' more' +
                     (key ? ' — see ' + key + ' in the key table' : '')));
    }
    return lines;
  }

  // Extra box lines: Organization (system page) and internal flows.
  function boxExtra(el) {
    var lines = [], tip = [];
    if (v.view === 'system' && el.parent !== undefined && byId[el.parent] && byId[el.parent].type === 'organization') {
      lines.push('<font style="font-size:10px" color="#666666">' + esc(byId[el.parent].name) + '</font>');
    }
    var inner = v.internal[el.id] || [];
    if (inner.length) {
      lines.push('<font style="font-size:10px">' + inner.length + ' internal flow' + (inner.length === 1 ? '' : 's') + '</font>');
      tip.push('Internal flows:');
      capped(inner).forEach(function(l) { tip.push(l); });
    }
    return { lines: lines, tip: tip };
  }

  var cellOf = {}, rectOf = {};
  var title;
  gm.beginUpdate();
  try {
    GP.wipe(graph);
    var parent = graph.getDefaultParent();

    // Title and legend.
    var summary = v.boxes.length + ' ' + (v.view === 'system' ? 'systems' : 'workflows / tiers') + ' · ' +
      v.edges.length + ' edge' + (v.edges.length === 1 ? '' : 's') + ' · ' +
      v.flowCount + ' flow' + (v.flowCount === 1 ? '' : 's') +
      (v.notPlaced.length ? ' · ' + v.notPlaced.length + ' not placed (an element on the way has no parent)' : '');
    title = graph.insertVertex(parent, null, value({
      label: '<b style="font-size:16px">' + esc(pageName) + '</b><br>' +
             esc(meta.source || '') + ' · generated ' + esc(meta.generated || '') + ' · ' + esc(summary) +
             '<br><i>Generated page — re-created by “Generate model page”; edits here are lost.</i>',
    }), 0, 0, width, 60, GP.TEXT_STYLE);
    graph.insertVertex(parent, null, value({
      label: 'Flows of every level, projected to ' + esc(def.label.toLowerCase()) + '. ' +
             '<b>Solid</b>: a flow is drawn at this level · <b>dashed</b>: only through lower-level or lifted flows · ' +
             'line width: 1, 2–4, 5+ flows · <font color="' + GP.SEVERITY_STROKE.error + '">red</font> / ' +
             '<font color="' + GP.SEVERITY_STROKE.warning + '">orange</font>: a connector has an error / warning · ' +
             'each key (' + def.prefix + '1, ' + def.prefix + '2, …) is listed in the key table below.' +
             (v.view === 'tier' ? ' Flows of Nodes that sit directly in a Software System attach to its container.' : ''),
    }), 0, 64, width, 36, GP.TEXT_STYLE);

    // System containers (Workflow / Tier page).
    (layout.containers || []).forEach(function(c) {
      var cell;
      var base = 'rounded=1;arcSize=4;whiteSpace=wrap;html=1;container=1;collapsible=0;recursiveResize=0;' +
                 'verticalAlign=top;align=left;spacingLeft=10;spacingTop=4;fontSize=12;';
      if (c.system) {
        var el = c.system;
        var box = GP.elementBox(sp, el, issues[el.id], pagesOf[el.id], boxExtra(el));
        // A container has a lighter fill and its box lines as a heading.
        cell = graph.insertVertex(parent, null, value({
          label: box.label.split('<br>').join(' · '), tooltip: box.tooltip, link: box.link,
        }),
          c.x, TOP + c.y, c.w, c.h, base + box.style + 'fillColor=#eef4fc;');
        cellOf[el.id] = cell;
      } else {
        cell = graph.insertVertex(parent, null, value({
          label: '<b>Unplaced</b> — no Software System parent, an unresolved parent or a parent cycle',
        }), c.x, TOP + c.y, c.w, c.h, base + 'dashed=1;strokeColor=#999999;fillColor=none;fontColor=#555555;');
      }
      rectOf[c.system ? c.system.id : '\0unplaced'] = { x: c.x, y: TOP + c.y, w: c.w, h: c.h, cell: cell };
    });

    // Boxes, inside their container on the Workflow / Tier page.
    v.boxes.forEach(function(el) {
      var r = layout.boxes[el.id];
      var host = parent, ox = 0, oy = TOP;
      if (layout.containers) {
        var c = (el.parent !== undefined && rectOf[el.parent] && byId[el.parent].type === 'software-system')
          ? rectOf[el.parent] : rectOf['\0unplaced'];
        host = c.cell;
        ox = -c.x;
        oy = TOP - c.y;
      }
      var box = GP.elementBox(sp, el, issues[el.id], pagesOf[el.id], boxExtra(el));
      cellOf[el.id] = graph.insertVertex(host, null, value({
        label: box.label, tooltip: box.tooltip, link: box.link,
      }), r.x + ox, r.y + oy, r.w, r.h, 'rounded=1;whiteSpace=wrap;html=1;arcSize=12;fontSize=12;' + box.style);
      rectOf[el.id] = { x: r.x, y: TOP + r.y, w: r.w, h: r.h };
    });

    // Edges: one per ordered pair; the two directions of a pair run side by side.
    var has = {};
    v.edges.forEach(function(e) { has[e.from + '\0' + e.to] = true; });
    var edgeCells = [];
    v.edges.forEach(function(e) {
      var two = has[e.to + '\0' + e.from];
      var worst = null;
      e.sources.forEach(function(item) {
        item.src.refs.forEach(function(r) {
          GP.sortedBySeverity(connIssues[r.cell.getId ? r.cell.getId() : r.cell.id]).slice(0, 1).forEach(function(f) {
            if (!worst || GP.SEVERITY_RANK[f.severity] < GP.SEVERITY_RANK[worst]) worst = f.severity;
          });
        });
      });
      var text = e.sources.length === 1
        ? (e.sources[0].src.description || e.sources[0].src.id || '1 flow')
        : e.sources.length + ' flows';
      var tip = ['<b>' + esc(e.key) + '</b> ' + esc(pairText(e.from, e.to)) + ' · ' +
                 (e.declared ? 'declared' : 'derived')].concat(capped(e.sources, e.key));
      var style = 'html=1;rounded=0;endArrow=block;endFill=1;endSize=8;fontSize=10;labelBackgroundColor=#ffffff;' +
        'strokeWidth=' + e.weight + ';strokeColor=' + (worst ? GP.SEVERITY_STROKE[worst] : '#555555') + ';' +
        (e.declared ? '' : 'dashed=1;') +
        _anchorStyle(rectOf[e.from], rectOf[e.to], two ? (e.from < e.to ? PAIR_OFF : -PAIR_OFF) : 0, e.from < e.to);
      var edge = graph.insertEdge(parent, null, value({
        label: '<b>' + esc(e.key) + '</b> · ' + esc(_shorten(text, 40)),
        tooltip: tip.join('\n'),
      }), cellOf[e.from], cellOf[e.to], style);
      if (two) {
        // Labels near the source, so the two of a pair do not overlap.
        var g = edge.geometry.clone();
        g.x = -0.4;
        gm.setGeometry(edge, g);
      }
      edgeCells.push(edge);
    });

    // Key table.
    var y = TOP + layout.height + TABLE_GAP;
    if (!v.edges.length) {
      graph.insertVertex(parent, null, value({
        label: '<i>' + ((model.flowSources || []).length ? 'No flows at this level.' : 'No flows in this model.') + '</i>',
      }), 0, y, width, 24, GP.TEXT_STYLE);
    } else {
      graph.insertVertex(parent, null, value({
        label: '<b style="font-size:13px">Key</b>' + _row(COLUMNS.map(function(c) { return '<b>' + c[0] + '</b>'; })),
      }), 0, y, TABLE_W, 44, GP.TEXT_STYLE);
      y += 48;
      v.edges.forEach(function(e, i) {
        var head = graph.insertVertex(parent, null, value({
          label: '<b>' + esc(e.key) + '</b>&nbsp;&nbsp;' + esc(pairText(e.from, e.to)) + ' · ' +
                 (e.declared ? 'declared' : 'derived') + ' · ' + e.sources.length + ' flow' +
                 (e.sources.length === 1 ? '' : 's'),
          tooltip: 'Click to select the edge.',
          link: GP.selectLink([edgeCells[i].getId()]),
        }), 0, y, TABLE_W, HEAD_ROW,
          'rounded=0;html=1;whiteSpace=wrap;align=left;verticalAlign=middle;spacingLeft=8;fontSize=11;' +
          'fillColor=#f5f5f5;strokeColor=#cccccc;');
        y += HEAD_ROW;
        e.sources.forEach(function(item) {
          var s = item.src;
          var where = GP.pagesOfRefs(s.refs);
          graph.insertVertex(parent, null, value({
            label: _row([
              esc(pairText(s.from, s.to)),
              esc(level(s.from) + ' → ' + level(s.to)),
              esc(s.id || ''),
              esc(_shorten(s.description || '', DESC_MAX)),
              esc(KIND_LABEL[item.kind]),
              esc(where.map(function(p) { return p.name; }).join(', ')),
            ]),
            tooltip: [s.description ? esc(s.description) : null,
                      where.length ? 'Drawn on: ' + GP.pageLinks(where) : null].filter(Boolean).join('\n') || null,
            link: where.length ? GP.pageLink(where[0]) : null,
          }), 0, y, TABLE_W, ROW,
            'rounded=0;html=1;align=left;verticalAlign=middle;spacingLeft=8;fontSize=11;overflow=hidden;' +
            'fillColor=#ffffff;strokeColor=#e0e0e0;');
          y += ROW;
        });
        y += BLOCK_GAP;
        // The edge links to its block.
        var ev = edgeCells[i].value.cloneNode(true);
        ev.setAttribute('link', GP.selectLink([head.getId()]));
        gm.setValue(edgeCells[i], ev);
      });
    }
  } finally {
    gm.endUpdate();
  }

  graph.clearSelection();
  graph.scrollCellToVisible(title);
  return { page: page, edges: v.edges.length, flows: v.flowCount };
}

/** One key-table row: the cells in the fixed column widths. */
function _row(cells) {
  return '<table style="border-collapse:collapse;table-layout:fixed;width:' + (TABLE_W - 8) + 'px"><tr>' +
    cells.map(function(c, i) {
      return '<td style="width:' + (COLUMNS[i][1] - 8) + 'px;padding:0 8px 0 0;white-space:nowrap;overflow:hidden;' +
             'text-overflow:ellipsis">' + c + '</td>';
    }).join('') + '</tr></table>';
}

function _shorten(s, max) {
  return s.length > max ? s.substring(0, max - 1) + '…' : s;
}

/**
 * Fixed exit / entry points for a straight edge between two rects (absolute
 * page coordinates), moved `off` px to the side of the centre line — the
 * same side for both ends, so the two edges of a pair run in parallel.
 * `canonical` tells whether a → b is the pair's reference direction (the
 * perpendicular is taken from it, so opposite edges get opposite sides).
 * Returns '' when one rect holds the other (an edge between a System
 * container and a box inside it): DrawIO routes those itself.
 */
function _anchorStyle(a, b, off, canonical) {
  if (!a || !b || _contains(a, b) || _contains(b, a)) return '';
  var ax = a.x + a.w / 2, ay = a.y + a.h / 2, bx = b.x + b.w / 2, by = b.y + b.h / 2;
  var dx = bx - ax, dy = by - ay;
  var len = Math.sqrt(dx * dx + dy * dy);
  if (!len) return '';
  var ux = dx / len, uy = dy / len;
  // Perpendicular of the reference direction.
  var nx = canonical ? -uy : uy, ny = canonical ? ux : -ux;
  var sx = nx * off, sy = ny * off;
  var exit = _border(a, ax + sx, ay + sy, ux, uy);
  var entry = _border(b, bx + sx, by + sy, -ux, -uy);
  if (!exit || !entry) return '';
  return 'exitX=' + _r((exit.x - a.x) / a.w) + ';exitY=' + _r((exit.y - a.y) / a.h) + ';exitPerimeter=0;' +
         'entryX=' + _r((entry.x - b.x) / b.w) + ';entryY=' + _r((entry.y - b.y) / b.h) + ';entryPerimeter=0;';
}

// Where the ray from (px, py) in direction (ux, uy) leaves rect r; null when
// the start is outside r.
function _border(r, px, py, ux, uy) {
  if (px < r.x || px > r.x + r.w || py < r.y || py > r.y + r.h) return null;
  var t = Infinity;
  if (ux > 0) t = Math.min(t, (r.x + r.w - px) / ux);
  if (ux < 0) t = Math.min(t, (r.x - px) / ux);
  if (uy > 0) t = Math.min(t, (r.y + r.h - py) / uy);
  if (uy < 0) t = Math.min(t, (r.y - py) / uy);
  return t === Infinity ? null : { x: px + ux * t, y: py + uy * t };
}

function _contains(outer, inner) {
  return inner.x >= outer.x && inner.y >= outer.y &&
         inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

function _r(n) { return Math.round(n * 1000) / 1000; }

module.exports = {
  render: render,
  _anchorStyle: _anchorStyle,
};
