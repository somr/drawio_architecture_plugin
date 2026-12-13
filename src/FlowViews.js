'use strict';

// Flow pages (specs §10.10): projects the model's underlying flows onto one
// abstraction level and lays the result out. Pure — no DOM, no mxGraph —
// so it is testable in Node; FlowDiagram does the DrawIO work.

var VIEWS = {
  system: { rank: 1, prefix: 'S', label: 'Software Systems' },
  tier:   { rank: 2, prefix: 'W', label: 'Workflow / Tier' },
};

var KIND_ORDER = { declared: 0, lifted: 1, projected: 2 };

/**
 * Builds one flow view of the model (buildModel output: elements and
 * flowSources).
 *
 * view: 'system' or 'tier'. rankOf(type) gives a level's rank (null when
 * unknown).
 *
 * Returns {
 *   view, rank, prefix,
 *   boxes:      [element]                        — every element of the view level, export order
 *   containers: [{system: element | null, boxes: [element]}]
 *                                                — tier view only: one per Software System
 *                                                  (export order), then null = Unplaced if needed
 *   edges:      [{key, from, to, sources: [{src, kind}], declared, weight}]
 *   internal:   {elementId: [{src, kind}]}       — flows inside one box (or System container)
 *   notPlaced:  [src]                            — an end could not climb to the view level
 *   flowCount:  sources on edges + internal
 * }
 * kind is 'declared', 'lifted' or 'projected' (specs §10.10.1).
 */
function buildView(model, view, rankOf) {
  var def = VIEWS[view];
  var viewRank = def.rank;
  var byId = {};
  model.elements.forEach(function(el) { byId[el.id] = el; });
  function rank(id) { var r = rankOf(byId[id].type); return r === null ? -1 : r; }

  // Climbs an end to the view level: {id}, {id, attached} (a Node directly in
  // a System, tier view), {above} or {stuck}.
  function climb(id) {
    if (!byId[id]) return { stuck: true };
    var r = rank(id);
    if (r < viewRank) return { above: true };
    var seen = {};
    while (r > viewRank) {
      seen[id] = true;
      var p = byId[id].parent;
      if (p === undefined || !byId[p] || seen[p]) return { stuck: true };
      id = p;
      r = rank(id);
    }
    if (r === viewRank) return { id: id };
    // Overshoot: only a System on the tier view is a place to attach to.
    if (view === 'tier' && byId[id].type === 'software-system') return { id: id, attached: true };
    return { stuck: true };
  }

  var edgeMap = {}, internal = {}, notPlaced = [];
  (model.flowSources || []).forEach(function(src) {
    var a = climb(src.from), b = climb(src.to);
    if (a.above || b.above) return;
    if (a.stuck || b.stuck) { notPlaced.push(src); return; }
    var kind = src.kind === 'lifted' ? 'lifted'
      : (byId[src.from] && byId[src.to] && rank(src.from) === viewRank && rank(src.to) === viewRank ? 'declared' : 'projected');
    var item = { src: src, kind: kind };
    if (a.id === b.id) {
      (internal[a.id] = internal[a.id] || []).push(item);
      return;
    }
    var k = a.id + '\0' + b.id;
    (edgeMap[k] = edgeMap[k] || { from: a.id, to: b.id, sources: [] }).sources.push(item);
  });

  var edges = Object.keys(edgeMap).map(function(k) { return edgeMap[k]; });
  edges.sort(function(x, y) { return _cmp(x.from, y.from) || _cmp(x.to, y.to); });
  var flowCount = 0;
  edges.forEach(function(e, i) {
    e.key = def.prefix + (i + 1);
    e.sources.sort(_bySource);
    e.declared = e.sources.some(function(s) { return s.kind === 'declared'; });
    var n = e.sources.length;
    e.weight = n === 1 ? 1 : (n <= 4 ? 2 : 3);
    flowCount += n;
  });
  Object.keys(internal).forEach(function(id) {
    internal[id].sort(_bySource);
    flowCount += internal[id].length;
  });

  var boxes = model.elements.filter(function(el) { return rankOf(el.type) === viewRank; });
  var out = {
    view: view, rank: viewRank, prefix: def.prefix,
    boxes: boxes, edges: edges, internal: internal, notPlaced: notPlaced, flowCount: flowCount,
  };

  if (view === 'tier') {
    var containers = [], bySystem = {}, unplaced = [];
    model.elements.forEach(function(el) {
      if (el.type !== 'software-system') return;
      bySystem[el.id] = { system: el, boxes: [] };
      containers.push(bySystem[el.id]);
    });
    boxes.forEach(function(el) {
      var c = el.parent !== undefined && bySystem[el.parent];
      if (c) c.boxes.push(el); else unplaced.push(el);
    });
    if (unplaced.length) containers.push({ system: null, boxes: unplaced });
    out.containers = containers;
  }
  return out;
}

function _bySource(a, b) {
  return (KIND_ORDER[a.kind] - KIND_ORDER[b.kind]) || _cmp(a.src.from, b.src.from) || _cmp(a.src.to, b.src.to);
}

function _cmp(a, b) { return a < b ? -1 : (a > b ? 1 : 0); }

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

var BOX_W       = 180;
var BOX_H       = 80;
var LAYER_GAP   = 160;   // between layers: room for the edge labels
var ROW_GAP     = 40;    // between boxes of one layer
var ISO_GAP     = 60;    // above the row of boxes without edges
var PAD         = 20;    // inside a System container
var HEAD_H      = 44;    // a System container's heading
var UNPLACED_GAP = 60;   // above the Unplaced container

/**
 * Layered left-to-right layout. ids: the nodes, in a stable order; edges:
 * [{from, to}] between them (others are ignored); sizeOf(id) → {w, h}.
 *
 * Cycles are broken by reversing depth-first back edges; layers come from the
 * longest path, so most edges point right; boxes in a layer are ordered by a
 * few barycenter sweeps and centred on the tallest layer. Nodes without any
 * edge go into rows below, wrapping at the width of the layered part (at
 * least four boxes).
 *
 * Returns { pos: {id: {x, y, w, h}}, layers: [[id]], isolated: [id], width, height }.
 */
function layoutLayered(ids, edges, sizeOf) {
  var known = {};
  ids.forEach(function(id) { known[id] = true; });
  var out = {}, inn = {};
  ids.forEach(function(id) { out[id] = []; inn[id] = []; });
  var linked = {};
  edges.forEach(function(e) {
    if (!known[e.from] || !known[e.to] || e.from === e.to) return;
    if (out[e.from].indexOf(e.to) === -1) out[e.from].push(e.to);
    linked[e.from] = linked[e.to] = true;
  });
  var nodes = ids.filter(function(id) { return linked[id]; });
  var isolated = ids.filter(function(id) { return !linked[id]; });

  // Break cycles: depth-first, in input order; a back edge is reversed.
  var state = {}, dag = {};
  nodes.forEach(function(id) { dag[id] = []; });
  function dfs(v) {
    state[v] = 1;
    out[v].forEach(function(w) {
      if (state[w] === 1) { if (dag[w].indexOf(v) === -1) dag[w].push(v); return; }
      if (dag[v].indexOf(w) === -1) dag[v].push(w);
      if (!state[w]) dfs(w);
    });
    state[v] = 2;
  }
  nodes.forEach(function(v) { if (!state[v]) dfs(v); });
  nodes.forEach(function(v) { dag[v].forEach(function(w) { inn[w].push(v); }); });

  // Longest-path layers, in topological order.
  var layerOf = {}, indeg = {}, queue = [];
  nodes.forEach(function(v) { indeg[v] = inn[v].length; if (!indeg[v]) { layerOf[v] = 0; queue.push(v); } });
  for (var qi = 0; qi < queue.length; qi++) {
    var v = queue[qi];
    dag[v].forEach(function(w) {
      layerOf[w] = Math.max(layerOf[w] || 0, layerOf[v] + 1);
      if (--indeg[w] === 0) queue.push(w);
    });
  }
  var layers = [];
  nodes.forEach(function(v) { (layers[layerOf[v]] = layers[layerOf[v]] || []).push(v); });

  // Barycenter ordering: neighbours in any other layer, both directions.
  var nb = {};
  nodes.forEach(function(v) { nb[v] = dag[v].concat(inn[v]); });
  var idx = {};
  function index() { layers.forEach(function(l) { l.forEach(function(v, i) { idx[v] = i; }); }); }
  index();
  for (var sweep = 0; sweep < 4; sweep++) {
    var order = sweep % 2 === 0 ? layers : layers.slice().reverse();
    order.forEach(function(l) {
      var bc = {};
      l.forEach(function(v) {
        var ns = nb[v];
        bc[v] = ns.length ? ns.reduce(function(s, w) { return s + idx[w]; }, 0) / ns.length : idx[v];
      });
      l.sort(function(a, b) { return (bc[a] - bc[b]) || (idx[a] - idx[b]); });
      l.forEach(function(v, i) { idx[v] = i; });
    });
  }

  // Coordinates: columns as wide as their widest box, layers centred.
  var pos = {}, x = 0, heights = [];
  layers.forEach(function(l) {
    heights.push(l.reduce(function(h, v, i) { return h + sizeOf(v).h + (i ? ROW_GAP : 0); }, 0));
  });
  var mainH = heights.length ? Math.max.apply(null, heights) : 0;
  layers.forEach(function(l, li) {
    var colW = Math.max.apply(null, l.map(function(v) { return sizeOf(v).w; }));
    var y = (mainH - heights[li]) / 2;
    l.forEach(function(v) {
      var s = sizeOf(v);
      pos[v] = { x: x + (colW - s.w) / 2, y: y, w: s.w, h: s.h };
      y += s.h + ROW_GAP;
    });
    x += colW + LAYER_GAP;
  });
  var mainW = layers.length ? x - LAYER_GAP : 0;

  // Boxes without edges: rows below, wrapping.
  var width = mainW, height = mainH;
  if (isolated.length) {
    var wrap = Math.max(mainW, 4 * BOX_W + 3 * ROW_GAP);
    var rx = 0, ry = mainH ? mainH + ISO_GAP : 0, rowH = 0;
    isolated.forEach(function(v) {
      var s = sizeOf(v);
      if (rx > 0 && rx + s.w > wrap) { rx = 0; ry += rowH + ROW_GAP; rowH = 0; }
      pos[v] = { x: rx, y: ry, w: s.w, h: s.h };
      rx += s.w + ROW_GAP;
      rowH = Math.max(rowH, s.h);
      width = Math.max(width, rx - ROW_GAP);
    });
    height = ry + rowH;
  }
  return { pos: pos, layers: layers, isolated: isolated, width: width, height: height };
}

/**
 * Lays out the Software System view: one box per System.
 * Returns { boxes: {id: {x, y, w, h}}, width, height }.
 */
function layoutSystemView(sv) {
  var l = layoutLayered(sv.boxes.map(function(el) { return el.id; }), sv.edges,
                        function() { return { w: BOX_W, h: BOX_H }; });
  return { boxes: l.pos, width: l.width, height: l.height };
}

/**
 * Lays out the Workflow / Tier view: each System container holds its
 * Workflow / Tier boxes, laid out by the edges between them; the containers
 * follow the layers and order of the Software System view sv (same graph, so
 * both pages look alike), the Unplaced container goes below.
 *
 * Returns { boxes: {id: {x, y, w, h}}, containers: [{system, x, y, w, h}],
 *           width, height } — absolute coordinates; containers in tv order.
 */
function layoutTierView(tv, sv) {
  var inner = [], sizes = {};
  tv.containers.forEach(function(c, i) {
    var ids = c.boxes.map(function(el) { return el.id; });
    var mine = {};
    ids.forEach(function(id) { mine[id] = true; });
    var l = layoutLayered(ids, tv.edges.filter(function(e) { return mine[e.from] && mine[e.to]; }),
                          function() { return { w: BOX_W, h: BOX_H }; });
    inner[i] = l;
    sizes[i] = { w: Math.max(BOX_W, l.width) + 2 * PAD, h: HEAD_H + (ids.length ? l.height : BOX_H / 2) + PAD };
  });

  // Containers keyed by system ID, the same graph as the system page.
  var cKey = {}, ids = [];
  tv.containers.forEach(function(c, i) { if (c.system) { cKey[c.system.id] = i; ids.push(c.system.id); } });
  var outer = layoutLayered(ids, sv.edges, function(id) { return sizes[cKey[id]]; });

  var boxes = {}, containers = [];
  var width = outer.width, height = outer.height;
  tv.containers.forEach(function(c, i) {
    var at;
    if (c.system) {
      at = outer.pos[c.system.id];
    } else {
      at = { x: 0, y: height ? height + UNPLACED_GAP : 0, w: sizes[i].w, h: sizes[i].h };
      width = Math.max(width, at.w);
      height = at.y + at.h;
    }
    containers.push({ system: c.system, x: at.x, y: at.y, w: at.w, h: at.h });
    Object.keys(inner[i].pos).forEach(function(id) {
      var p = inner[i].pos[id];
      boxes[id] = { x: at.x + PAD + p.x, y: at.y + HEAD_H + p.y, w: p.w, h: p.h };
    });
  });
  return { boxes: boxes, containers: containers, width: width, height: height };
}

module.exports = {
  VIEWS: VIEWS,
  BOX_W: BOX_W,
  BOX_H: BOX_H,
  HEAD_H: HEAD_H,
  buildView: buildView,
  layoutLayered: layoutLayered,
  layoutSystemView: layoutSystemView,
  layoutTierView: layoutTierView,
};
