'use strict';

// Shared by the generated pages — the model tree (ModelDiagram, specs §10.9)
// and the flow pages (FlowDiagram, specs §10.10): finding / creating the
// page, wiping it, marked cell values, links, element boxes and findings.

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

var TOOLTIP_ROWS = 25;   // longest list in a tooltip (specs §10.10.2)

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

/** DrawIO custom link that selects (and scrolls to) cells of the current page. */
function selectLink(cellIds) {
  return 'data:action/json,' + JSON.stringify({ actions: [
    { select: { cells: cellIds } },
    { scroll: { cells: cellIds } },
  ] });
}

/** The generated page of the given kind (sp.MODEL_VIEW_*), or null. */
function findPage(ui, sp, kind) {
  var pages = ui.pages || [];
  for (var i = 0; i < pages.length; i++) {
    if (pages[i].root == null && ui.updatePageRoot) {
      try { ui.updatePageRoot(pages[i]); } catch (e) { continue; }
    }
    if (sp.getModelViewKind(ui, pages[i]) === kind) return pages[i];
  }
  return null;
}

/**
 * Finds the generated page of the given kind, or inserts it named `name` at
 * `index` (the end when undefined), and makes it the current page.
 */
function showPage(ui, sp, kind, name, index) {
  var page = findPage(ui, sp, kind);
  if (!page) page = ui.insertPage(ui.createPage(name, ui.createPageId()), index);
  if (ui.currentPage !== page) ui.selectPage(page);
  return page;
}

/** Removes every cell of every layer of the current page. */
function wipe(graph) {
  (graph.model.root.children || []).forEach(function(layer) {
    var cells = (layer.children || []).slice();
    if (cells.length) graph.removeCells(cells, true);
  });
}

/**
 * Returns value(attrs): a new cell value (<object>) with the given attributes
 * (null / undefined ones left out) and the page's marker.
 */
function valueFactory(sp, kind) {
  var doc = mxUtils.createXmlDocument();
  return function(attrs) {
    var node = doc.createElement('object');
    node.setAttribute('label', '');
    Object.keys(attrs || {}).forEach(function(k) { if (attrs[k] != null) node.setAttribute(k, attrs[k]); });
    node.setAttribute(sp.PROP_MODEL_VIEW, kind);
    return node;
  };
}

/**
 * Pages (and shape cell ids) each element is drawn on, for links and
 * tooltips: { id: [{page, name, cells: [cell id]}] }. Call it before a
 * generated page is created, so that page is not among them.
 */
function pagesOfElements(ui, sp) {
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
  return pagesOf;
}

/** refs ([{page, pageName, cell}]) grouped by page: [{page, name, cells: [cell id]}]. */
function pagesOfRefs(refs) {
  var out = [];
  (refs || []).forEach(function(r) {
    var entry = out.filter(function(p) { return p.page === r.page; })[0];
    if (!entry) out.push(entry = { page: r.page, name: r.pageName, cells: [] });
    entry.cells.push(_cellId(r.cell));
  });
  return out;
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

/**
 * Error and warning findings per connector cell id (advisories left out:
 * every lifted connector has PP-010). Returns { cellId: [finding] }.
 */
function findingsByConnector(model) {
  var out = {};
  model.findings.forEach(function(f) {
    if (f.severity === 'advisory') return;
    (f.refs || []).forEach(function(r) {
      if (!r.cell || !r.cell.edge) return;
      var id = _cellId(r.cell);
      var list = out[id] = out[id] || [];
      if (list.indexOf(f) === -1) list.push(f);
    });
  });
  return out;
}

/** Findings sorted worst first. */
function sortedBySeverity(findings) {
  return (findings || []).slice().sort(function(a, b) {
    return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  });
}

/** { error, warning, advisory } counts of the model's findings. */
function countFindings(model) {
  var counts = { error: 0, warning: 0, advisory: 0 };
  model.findings.forEach(function(f) { counts[f.severity]++; });
  return counts;
}

/**
 * An element's box: { label, tooltip, link, style }. found: its findings;
 * where: pagesOfElements entry. extra: { lines: [html] } added to the label,
 * { tip: [html] } to the tooltip.
 */
function elementBox(sp, el, found, where, extra) {
  var esc = mxUtils.htmlEntities;
  extra = extra || {};
  found = sortedBySeverity(found);
  where = where || [];
  var worst = found.length ? found[0].severity : null;

  var lines = ['<b>' + esc(el.name) + '</b>',
               '<font style="font-size:10px">' + esc(sp.getLevelLabel(el.type)) + ' · ' + esc(el.id) + '</font>'];
  var tech = [el.technology, el.provisioning].filter(Boolean).join(' · ');
  if (tech) lines.push('<font style="font-size:10px"><i>' + esc(tech) + '</i></font>');
  (extra.lines || []).forEach(function(l) { lines.push(l); });
  if (worst) {
    var n = found.filter(function(f) { return f.severity === worst; }).length;
    lines.push('<font style="font-size:10px" color="' + SEVERITY_STROKE[worst] + '">● ' + n + ' ' +
               worst + (n === 1 ? '' : 's') + '</font>');
  }

  // Tooltip is HTML (DrawIO sanitises it; newlines are kept). Page names
  // are links that open the page with the element's shapes selected.
  var tip = [];
  if (el.description) tip.push(esc(el.description));
  if (where.length) tip.push('Drawn on: ' + pageLinks(where));
  found.forEach(function(f) { tip.push(esc(f.severity.toUpperCase() + ' ' + f.code + ': ' + f.message)); });
  (extra.tip || []).forEach(function(t) { tip.push(t); });

  return {
    label:   lines.join('<br>'),
    tooltip: tip.join('\n') || null,
    link:    where.length ? pageLink(where[0]) : null,
    style:   'fillColor=' + (LEVEL_FILL[el.type] || '#ffffff') + ';' +
             (worst ? 'strokeColor=' + SEVERITY_STROKE[worst] + ';strokeWidth=3;' : 'strokeColor=#666666;'),
  };
}

/** "A, B" as tooltip links: [{page, name, cells}]. */
function pageLinks(where) {
  var esc = mxUtils.htmlEntities;
  return where.map(function(p) {
    return '<a href="' + esc(pageLink(p)) + '">' + esc(p.name) + '</a>';
  }).join(', ');
}

/** Inserts a free-standing horizontal rule across the page at y. */
function insertRule(graph, value, y, width, style) {
  var line = new mxCell(value, new mxGeometry(), 'endArrow=none;html=1;' + style);
  line.edge = true;
  line.geometry.relative = true;
  line.geometry.setTerminalPoint(new mxPoint(0, y), true);
  line.geometry.setTerminalPoint(new mxPoint(Math.max(520, width), y), false);
  graph.addCell(line, graph.getDefaultParent());
}

/** Style of a free text cell. */
var TEXT_STYLE = 'text;html=1;align=left;verticalAlign=top;whiteSpace=wrap;fontColor=#555555;fontSize=11;' +
                 'strokeColor=none;fillColor=none;';

function _cellId(cell) {
  return cell.getId ? cell.getId() : cell.id;
}

module.exports = {
  LEVEL_FILL: LEVEL_FILL,
  SEVERITY_STROKE: SEVERITY_STROKE,
  SEVERITY_RANK: SEVERITY_RANK,
  TOOLTIP_ROWS: TOOLTIP_ROWS,
  TEXT_STYLE: TEXT_STYLE,
  pageLink: pageLink,
  pageLinks: pageLinks,
  selectLink: selectLink,
  findPage: findPage,
  showPage: showPage,
  wipe: wipe,
  valueFactory: valueFactory,
  pagesOfElements: pagesOfElements,
  pagesOfRefs: pagesOfRefs,
  findingsByElement: findingsByElement,
  findingsByConnector: findingsByConnector,
  sortedBySeverity: sortedBySeverity,
  countFindings: countFindings,
  elementBox: elementBox,
  insertRule: insertRule,
};
