'use strict';

// Generated model page (specs §10.9): draws the merged architecture model as
// a left-to-right hierarchy tree on a dedicated page. The page is wiped and re-created on
// every run; its cells carry PROP_MODEL_VIEW, so the page is skipped by
// forEachPage and never feeds back into the model.
//
// layoutTree() is pure (no DOM, no mxGraph) and testable in Node; render()
// does the DrawIO work.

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

/**
 * Findings per element ID: a finding counts for an element when one of its
 * refs is a shape carrying that element's ID. Flow findings (connectors) are
 * left out. Returns { id: [finding] }.
 */
function findingsByElement(model, sp) {
  var ids = {};
  model.elements.forEach(function(el) { ids[el.id] = true; });
  var out = {};
  model.findings.forEach(function(f) {
    var seen = {};
    (f.refs || []).forEach(function(r) {
      if (!r.cell || !r.cell.vertex) return;
      var id = sp.getProperty(r.cell, sp.PROP_ID);
      if (!id || !ids[id] || seen[id]) return;
      seen[id] = true;
      (out[id] = out[id] || []).push(f);
    });
  });
  return out;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

var LEVEL_FILL = {
  'organization':    '#e1d5e7',
  'software-system': '#dae8fc',
  'workflow':        '#d5e8d4',
  'tier':            '#fff2cc',
  'service':         '#ffe6cc',
  'node':            '#f5f5f5',
};

var SEVERITY_STROKE = { error: '#d32f2f', warning: '#f57c00', advisory: '#1976d2' };
var SEVERITY_RANK   = { error: 0, warning: 1, advisory: 2 };

/**
 * Wipes (or creates) the model page and draws the model on it, as one undo
 * step (plus one for creating the page). Switches to the page.
 * meta: { source, generated } for the title.
 */
function render(ui, sp, model, meta) {
  var esc = mxUtils.htmlEntities;

  // Pages (and shape cell ids) the elements are drawn on, for links and
  // tooltips (before the model page exists, so it is not among them).
  var pagesOf = {};
  sp.forEachPage(ui, function(page, pageName, root) {
    sp.walkCells(root, function(c) {
      if (!c.vertex || sp.isIgnored(c)) return;
      var id = sp.getProperty(c, sp.PROP_ID);
      if (!id) return;
      var list = pagesOf[id] = pagesOf[id] || [];
      var entry = list.filter(function(p) { return p.page === page; })[0];
      if (!entry) list.push(entry = { page: page, name: pageName, cells: [] });
      entry.cells.push(c.getId());
    });
  });

  var issues = findingsByElement(model, sp);
  var layout = layoutTree(model.elements, sp.getLevelRank);

  var page = _findModelPage(ui, sp);
  if (!page) page = ui.insertPage(ui.createPage(PAGE_NAME, ui.createPageId()));
  if (ui.currentPage !== page) ui.selectPage(page);

  var graph = ui.editor.graph;
  var gm = graph.model;
  var doc = mxUtils.createXmlDocument();
  function value(attrs) {
    var node = doc.createElement('object');
    node.setAttribute('label', '');
    Object.keys(attrs).forEach(function(k) { if (attrs[k] != null) node.setAttribute(k, attrs[k]); });
    node.setAttribute(sp.PROP_MODEL_VIEW, '1');
    return node;
  }

  var counts = { error: 0, warning: 0, advisory: 0 };
  model.findings.forEach(function(f) { counts[f.severity]++; });

  var title;
  gm.beginUpdate();
  try {
    // Wipe every layer.
    (gm.root.children || []).forEach(function(layer) {
      var cells = (layer.children || []).slice();
      if (cells.length) graph.removeCells(cells, true);
    });
    var parent = graph.getDefaultParent();

    var summary = model.elements.length + ' elements · ' +
      counts.error + ' error' + (counts.error === 1 ? '' : 's') + ' · ' +
      counts.warning + ' warning' + (counts.warning === 1 ? '' : 's');
    title = graph.insertVertex(parent, null, value({
      label: '<b style="font-size:16px">Architecture model</b><br>' +
             esc(meta.source || '') + ' · generated ' + esc(meta.generated || '') + ' · ' + summary +
             '<br><i>Generated page — re-created by “Generate model page”; edits here are lost.</i>',
    }), 0, 0, Math.max(520, layout.width), 60,
      'text;html=1;align=left;verticalAlign=top;whiteSpace=wrap;fontColor=#555555;fontSize=11;');

    // Column headings: the level(s) of each rank.
    for (var c = 0; c < layout.columns; c++) {
      graph.insertVertex(parent, null, value({ label: esc(_rankLabel(sp, c)) }),
        c * COL_W, HEADER_Y, BOX_W, 20,
        'text;html=1;align=center;verticalAlign=middle;fontStyle=1;fontSize=11;fontColor=#555555;' +
        'strokeColor=none;fillColor=none;');
    }
    _insertRule(graph, value({}), HEADER_Y + 24, layout.width, 'strokeColor=#bbbbbb;');

    // Separator rules between organizations and above the unplaced section.
    layout.separators.forEach(function(sep) {
      _insertRule(graph, value({}), TOP + sep.y, layout.width,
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
      var el = b.el;
      var found = (issues[el.id] || []).slice().sort(function(a, c) {
        return SEVERITY_RANK[a.severity] - SEVERITY_RANK[c.severity];
      });
      var worst = found.length ? found[0].severity : null;
      var where = pagesOf[el.id] || [];

      var lines = ['<b>' + esc(el.name) + '</b>',
                   '<font style="font-size:10px">' + esc(sp.getLevelLabel(el.type)) + ' · ' + esc(el.id) + '</font>'];
      var tech = [el.technology, el.provisioning].filter(Boolean).join(' · ');
      if (tech) lines.push('<font style="font-size:10px"><i>' + esc(tech) + '</i></font>');
      if (worst) {
        var n = found.filter(function(f) { return f.severity === worst; }).length;
        lines.push('<font style="font-size:10px" color="' + SEVERITY_STROKE[worst] + '">● ' + n + ' ' +
                   worst + (n === 1 ? '' : 's') + '</font>');
      }

      // Tooltip is HTML (DrawIO sanitises it; newlines are kept). Page names
      // are links that open the page with the element's shapes selected.
      var tip = [];
      if (el.description) tip.push(esc(el.description));
      if (where.length) tip.push('Drawn on: ' + where.map(function(p) {
        return '<a href="' + esc(pageLink(p)) + '">' + esc(p.name) + '</a>';
      }).join(', '));
      found.forEach(function(f) { tip.push(esc(f.severity.toUpperCase() + ' ' + f.code + ': ' + f.message)); });

      var style = 'rounded=1;whiteSpace=wrap;html=1;arcSize=12;fontSize=12;' +
        'fillColor=' + (LEVEL_FILL[el.type] || '#ffffff') + ';' +
        (worst ? 'strokeColor=' + SEVERITY_STROKE[worst] + ';strokeWidth=3;'
               : 'strokeColor=#666666;');

      cellOf[el.id] = graph.insertVertex(parent, null, value({
        label:   lines.join('<br>'),
        tooltip: tip.join('\n') || null,
        link:    where.length ? pageLink(where[0]) : null,
      }), b.x, TOP + b.y, b.w, b.h, style);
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

  return { page: page, elements: model.elements.length, counts: counts };
}

/**
 * DrawIO custom link that opens the page and selects (and scrolls to) the
 * given shapes: { page, cells: [cell id] }.
 */
function pageLink(where) {
  return 'data:action/json,' + JSON.stringify({ actions: [
    { open: 'data:page/id,' + where.page.getId() },
    { select: { cells: where.cells } },
    { scroll: { cells: where.cells } },
  ] });
}

/** Inserts a free-standing horizontal rule across the page at y. */
function _insertRule(graph, value, y, width, style) {
  var line = new mxCell(value, new mxGeometry(), 'endArrow=none;html=1;' + style);
  line.edge = true;
  line.geometry.relative = true;
  line.geometry.setTerminalPoint(new mxPoint(0, y), true);
  line.geometry.setTerminalPoint(new mxPoint(Math.max(520, width), y), false);
  graph.addCell(line, graph.getDefaultParent());
}

/** Column heading for a level rank: the group label, or the level's label. */
function _rankLabel(sp, rank) {
  if (sp.RANK_GROUP_LABELS[rank]) return sp.RANK_GROUP_LABELS[rank];
  var def = sp.LEVELS.filter(function(l) { return l.rank === rank; })[0];
  return def ? def.label : '';
}

/** The existing model page, or null. */
function _findModelPage(ui, sp) {
  var pages = ui.pages || [];
  for (var i = 0; i < pages.length; i++) {
    if (pages[i].root == null && ui.updatePageRoot) {
      try { ui.updatePageRoot(pages[i]); } catch (e) { continue; }
    }
    if (sp.isModelViewPage(ui, pages[i])) return pages[i];
  }
  return null;
}

module.exports = {
  PAGE_NAME: PAGE_NAME,
  layoutTree: layoutTree,
  findingsByElement: findingsByElement,
  render: render,
};
