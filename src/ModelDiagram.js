'use strict';

// Generated model page (specs §10.9): draws the merged architecture model as
// a left-to-right hierarchy tree on a dedicated page. The page is wiped and re-created on
// every run; its cells carry PROP_MODEL_VIEW, so the page is skipped by
// forEachPage and never feeds back into the model.
//
// layoutTree() is pure (no DOM, no mxGraph) and testable in Node; render()
// does the DrawIO work; the helpers shared with the flow pages are in
// GeneratedPage.

var GP = require('./GeneratedPage');

var PAGE_NAME = 'Architecture Model';

var BOX_W      = 180;
var BOX_H      = 72;
var COL_GAP    = 60;    // between level columns (the connector trunks run here)
var ROW_GAP    = 14;    // between sibling rows
var SYSTEM_GAP = 30;    // above a Software System (or Organization) that is not first among its siblings
var ORG_GAP    = 70;    // between top-level trees; a separator rule runs in its middle
var LABEL_H    = 24;    // the "Unplaced" heading below its rule
var HEADER_Y   = 72;    // column headings, below the title
var TOP        = 104;   // the tree starts below the column headings

var COL_W = BOX_W + COL_GAP;

/**
 * Lays out the elements (buildModel output) as a left-to-right forest: one
 * column per level rank (Organization, Software System, Workflow / Tier,
 * Service, Node), one row per leaf. A parent is top-aligned with its first
 * child; the other children follow downwards, in export order. A child is
 * never left of or in its parent's column (a wrong-level child moves right).
 *
 * Organizations without a parent form the main section, one tree after the
 * other, separated by an 'org' rule. Every other tree — an element whose
 * parent is missing or unresolved, or a parent cycle — goes into a final
 * 'unplaced' section below an 'unplaced' rule.
 *
 * rankOf(type) gives a level's rank (null when unknown).
 *
 * Returns { boxes: [{el, x, y, w, h, col}], edges: [{from, to, x, y}],
 *           separators: [{y, kind}], columns, width, height }
 * with `from` / `to` being element IDs and (x, y) the edge's waypoint: the
 * connector leaves the parent's right side, runs down a trunk at x and enters
 * the child's left side at y. Coordinates start at (0, 0).
 */
function layoutTree(elements, rankOf) {
  var byId = {};
  elements.forEach(function(el) { byId[el.id] = el; });

  var children = {};
  elements.forEach(function(el) {
    if (el.parent !== undefined && byId[el.parent] && el.parent !== el.id) {
      (children[el.parent] = children[el.parent] || []).push(el);
    }
  });

  // Roots: no parent, or a parent that is not an element.
  var roots = elements.filter(function(el) {
    return el.parent === undefined || !byId[el.parent] || el.parent === el.id;
  });

  // Each element has one parent, so it is reached once; the visited guard
  // stops the walk inside a parent cycle.
  var visited = {};
  function build(el) {
    visited[el.id] = true;
    var kids = (children[el.id] || []).filter(function(c) { return !visited[c.id]; });
    return { el: el, kids: kids.map(build) };
  }
  function isMain(el) { return el.type === 'organization' && el.parent === undefined; }
  var main = roots.filter(isMain).map(build);
  var unplaced = roots.filter(function(el) { return !isMain(el); }).map(build);
  // Elements not reachable from a root sit in a parent cycle: each unplaced
  // one starts a tree of its own, in export order.
  elements.forEach(function(el) {
    if (!visited[el.id]) unplaced.push(build(el));
  });

  function gapAbove(n) {
    var r = rankOf(n.el.type);
    return r !== null && r <= 1 ? SYSTEM_GAP : ROW_GAP;
  }

  var boxes = [], edges = [], columns = 0;
  // Places the subtree with its top at y; returns the subtree's bottom.
  function place(n, col, y) {
    columns = Math.max(columns, col + 1);
    boxes.push({ el: n.el, x: col * COL_W, y: y, w: BOX_W, h: BOX_H, col: col });
    var bottom = y + BOX_H, cy = y;
    n.kids.forEach(function(k, i) {
      if (i > 0) cy = bottom + gapAbove(k);
      var r = rankOf(k.el.type);
      bottom = place(k, Math.max(r === null ? 0 : r, col + 1), cy);
      edges.push({ from: n.el.id, to: k.el.id, x: col * COL_W + BOX_W + COL_GAP / 2, y: cy + BOX_H / 2 });
    });
    return bottom;
  }
  function placeTree(t, y) {
    var r = rankOf(t.el.type);
    return place(t, r === null ? 0 : r, y);
  }

  var separators = [], y = 0;
  main.forEach(function(t, i) {
    if (i > 0) {
      separators.push({ y: y + ORG_GAP / 2, kind: 'org' });
      y += ORG_GAP;
    }
    y = placeTree(t, y);
  });
  unplaced.forEach(function(t, i) {
    if (i === 0) {
      if (main.length) {
        separators.push({ y: y + ORG_GAP / 2, kind: 'unplaced' });
        y += ORG_GAP / 2;
      } else {
        separators.push({ y: 0, kind: 'unplaced' });
      }
      y += LABEL_H;
    } else {
      y += SYSTEM_GAP;
    }
    y = placeTree(t, y);
  });

  return {
    boxes: boxes, edges: edges, separators: separators, columns: columns,
    width: columns ? columns * COL_W - COL_GAP : 0, height: y,
  };
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/**
 * Wipes (or creates) the model page and draws the model on it, as one undo
 * step (plus one for creating the page). Switches to the page.
 * meta: { source, generated } for the title. pagesOf: GP.pagesOfElements,
 * computed before any generated page is created (computed here when absent).
 * Returns { page, title, elements, counts }.
 */
function render(ui, sp, model, meta, pagesOf) {
  var esc = mxUtils.htmlEntities;
  pagesOf = pagesOf || GP.pagesOfElements(ui, sp);

  var issues = GP.findingsByElement(model, sp);
  var layout = layoutTree(model.elements, sp.getLevelRank);

  var page = GP.showPage(ui, sp, sp.MODEL_VIEW_TREE, PAGE_NAME);
  var graph = ui.editor.graph;
  var gm = graph.model;
  var value = GP.valueFactory(sp, sp.MODEL_VIEW_TREE);
  var counts = GP.countFindings(model);

  var title;
  gm.beginUpdate();
  try {
    GP.wipe(graph);
    var parent = graph.getDefaultParent();

    var summary = model.elements.length + ' elements · ' +
      counts.error + ' error' + (counts.error === 1 ? '' : 's') + ' · ' +
      counts.warning + ' warning' + (counts.warning === 1 ? '' : 's');
    title = graph.insertVertex(parent, null, value({
      label: '<b style="font-size:16px">Architecture model</b><br>' +
             esc(meta.source || '') + ' · generated ' + esc(meta.generated || '') + ' · ' + summary +
             '<br><i>Generated page — re-created by “Generate model page”; edits here are lost.</i>',
    }), 0, 0, Math.max(520, layout.width), 60, GP.TEXT_STYLE);

    // Column headings: the level(s) of each rank.
    for (var c = 0; c < layout.columns; c++) {
      graph.insertVertex(parent, null, value({ label: esc(_rankLabel(sp, c)) }),
        c * COL_W, HEADER_Y, BOX_W, 20,
        'text;html=1;align=center;verticalAlign=middle;fontStyle=1;fontSize=11;fontColor=#555555;' +
        'strokeColor=none;fillColor=none;');
    }
    GP.insertRule(graph, value({}), HEADER_Y + 24, layout.width, 'strokeColor=#bbbbbb;');

    // Separator rules between organizations and above the unplaced section.
    layout.separators.forEach(function(sep) {
      GP.insertRule(graph, value({}), TOP + sep.y, layout.width,
        sep.kind === 'org' ? 'strokeColor=#9673a6;strokeWidth=2;' : 'strokeColor=#999999;dashed=1;');
      if (sep.kind === 'unplaced') {
        graph.insertVertex(parent, null, value({
          label: '<b>Unplaced</b> — no parent, an unresolved parent or a parent cycle',
        }), 0, TOP + sep.y + 2, Math.max(520, layout.width), LABEL_H - 4,
          'text;html=1;align=left;verticalAlign=middle;fontSize=11;fontColor=#555555;' +
          'strokeColor=none;fillColor=none;');
      }
    });

    var cellOf = {};
    layout.boxes.forEach(function(b) {
      var box = GP.elementBox(sp, b.el, issues[b.el.id], pagesOf[b.el.id]);
      cellOf[b.el.id] = graph.insertVertex(parent, null, value({
        label: box.label, tooltip: box.tooltip, link: box.link,
      }), b.x, TOP + b.y, b.w, b.h, 'rounded=1;whiteSpace=wrap;html=1;arcSize=12;fontSize=12;' + box.style);
    });

    // Side-to-side elbow through the waypoint: right side of the parent,
    // down the trunk at e.x, into the left side of the child at e.y.
    layout.edges.forEach(function(e) {
      var edge = graph.insertEdge(parent, null, value({}), cellOf[e.from], cellOf[e.to],
        'edgeStyle=elbowEdgeStyle;elbow=horizontal;rounded=0;html=1;endArrow=none;strokeColor=#888888;');
      var g = edge.geometry.clone();
      g.points = [new mxPoint(e.x, TOP + e.y)];
      gm.setGeometry(edge, g);
    });
  } finally {
    gm.endUpdate();
  }

  graph.clearSelection();
  graph.scrollCellToVisible(title);

  return { page: page, title: title, elements: model.elements.length, counts: counts };
}

/** Column heading for a level rank: the group label, or the level's label. */
function _rankLabel(sp, rank) {
  if (sp.RANK_GROUP_LABELS[rank]) return sp.RANK_GROUP_LABELS[rank];
  var def = sp.LEVELS.filter(function(l) { return l.rank === rank; })[0];
  return def ? def.label : '';
}

module.exports = {
  PAGE_NAME: PAGE_NAME,
  layoutTree: layoutTree,
  render: render,
};
