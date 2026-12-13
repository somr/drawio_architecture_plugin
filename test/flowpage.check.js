'use strict';
// Checks for the flow pages (specs §10.10): projection onto a view level,
// keys, internal flows, containers and the layered layout (FlowViews).
var assert = require('assert');
var path = require('path');
var SRC = process.argv[2] || path.join(__dirname, '..', 'src');

var fv = require(SRC + '/FlowViews');
var sp = require(SRC + '/ShapeProperties');

// o > {x, y, z}; x > {wx1 > {xa > na, xb}, wx2 > xc, tx, sh, sh2 (Nodes in the System)};
// y > {ty > ya > nb, shy}; z empty; lost Service (parent missing);
// ow Workflow without parent; w1 <-> w2 Workflow cycle with Service cyc in w1.
var elements = [
  { id: 'o', type: 'organization' },
  { id: 'x', type: 'software-system', parent: 'o' },
  { id: 'wx1', type: 'workflow', parent: 'x' },
  { id: 'xa', type: 'service', parent: 'wx1' },
  { id: 'na', type: 'node', parent: 'xa' },
  { id: 'xb', type: 'service', parent: 'wx1' },
  { id: 'wx2', type: 'workflow', parent: 'x' },
  { id: 'xc', type: 'service', parent: 'wx2' },
  { id: 'tx', type: 'tier', parent: 'x' },
  { id: 'sh', type: 'node', parent: 'x' },
  { id: 'sh2', type: 'node', parent: 'x' },
  { id: 'y', type: 'software-system', parent: 'o' },
  { id: 'ty', type: 'tier', parent: 'y' },
  { id: 'ya', type: 'service', parent: 'ty' },
  { id: 'nb', type: 'node', parent: 'ya' },
  { id: 'shy', type: 'node', parent: 'y' },
  { id: 'z', type: 'software-system', parent: 'o' },
  { id: 'lost', type: 'service', parent: 'missing' },
  { id: 'ow', type: 'workflow' },
  { id: 'w1', type: 'workflow', parent: 'w2' },
  { id: 'w2', type: 'workflow', parent: 'w1' },
  { id: 'cyc', type: 'service', parent: 'w1' },
];
function src(kind, from, to, extra) {
  return Object.assign({ kind: kind, from: from, to: to, refs: [] }, extra || {});
}
var flowSources = [
  src('direct', 'x', 'y', { id: 'x-to-y' }),   // declared on the system page
  src('direct', 'xa', 'ya'),
  src('lifted', 'xb', 'y'),
  src('direct', 'na', 'nb'),
  src('direct', 'xa', 'xb'),                   // inside wx1
  src('direct', 'xa', 'xc'),                   // wx1 -> wx2, inside x
  src('direct', 'sh', 'ya'),                   // shared Node -> attaches to x on the tier page
  src('direct', 'sh', 'shy'),                  // both shared -> x -> y on both pages
  src('direct', 'ya', 'xa'),                   // the other direction
  src('direct', 'lost', 'ya'),                 // no parent: not placed
  src('direct', 'wx1', 'wx2'),                 // declared on the tier page
  src('direct', 'cyc', 'ya'),                  // cycle: stuck on the system page only
  src('direct', 'sh', 'sh2'),                  // inside x on both pages
];
var model = { elements: elements, flowSources: flowSources };

function pair(s) { return s.from + '>' + s.to; }
function summary(e) { return e.sources.map(function(s) { return s.kind + ' ' + pair(s.src); }); }
function edge(v, from, to) { return v.edges.filter(function(e) { return e.from === from && e.to === to; })[0]; }

// ---------------------------------------------------------------------------
// Software System page
// ---------------------------------------------------------------------------
var sv = fv.buildView(model, 'system', sp.getLevelRank);
assert.deepStrictEqual(sv.boxes.map(function(b) { return b.id; }), ['x', 'y', 'z'], 'all Systems, export order');
assert.strictEqual(sv.containers, undefined);
assert.deepStrictEqual(sv.edges.map(function(e) { return e.key + ' ' + e.from + '>' + e.to; }), ['S1 x>y', 'S2 y>x']);
var xy = edge(sv, 'x', 'y');
assert.deepStrictEqual(summary(xy), [
  'declared x>y', 'lifted xb>y',
  'projected na>nb', 'projected sh>shy', 'projected sh>ya', 'projected xa>ya',
], 'declared, lifted, projected; each by original from, to');
assert.strictEqual(xy.declared, true);
assert.strictEqual(xy.weight, 3, '6 flows');
var yx = edge(sv, 'y', 'x');
assert.deepStrictEqual(summary(yx), ['projected ya>xa']);
assert.strictEqual(yx.declared, false, 'only projected: dashed');
assert.strictEqual(yx.weight, 1);
assert.deepStrictEqual(Object.keys(sv.internal), ['x']);
assert.deepStrictEqual(sv.internal.x.map(function(s) { return s.kind + ' ' + pair(s.src); }),
  ['projected sh>sh2', 'projected wx1>wx2', 'projected xa>xb', 'projected xa>xc']);
assert.deepStrictEqual(sv.notPlaced.map(pair), ['lost>ya', 'cyc>ya']);
assert.strictEqual(sv.flowCount, 7 + 4);

// ---------------------------------------------------------------------------
// Workflow / Tier page
// ---------------------------------------------------------------------------
var tv = fv.buildView(model, 'tier', sp.getLevelRank);
assert.deepStrictEqual(tv.boxes.map(function(b) { return b.id; }), ['wx1', 'wx2', 'tx', 'ty', 'ow', 'w1', 'w2']);
assert.deepStrictEqual(tv.containers.map(function(c) {
  return (c.system ? c.system.id : '(unplaced)') + ':' + c.boxes.map(function(b) { return b.id; }).join(',');
}), ['x:wx1,wx2,tx', 'y:ty', 'z:', '(unplaced):ow,w1,w2'], 'every System, also empty; Unplaced last');

var tEdges = {};
tv.edges.forEach(function(e) { tEdges[e.from + '>' + e.to] = summary(e); });
assert.deepStrictEqual(tEdges, {
  'w1>ty':  ['projected cyc>ya'],                         // climbs to w1, which is at the view level
  'wx1>ty': ['projected na>nb', 'projected xa>ya'],
  'wx1>wx2': ['declared wx1>wx2', 'projected xa>xc'],
  'x>ty':   ['projected sh>ya'],                          // shared Node attaches to its System
  'x>y':    ['projected sh>shy'],
  'ty>wx1': ['projected ya>xa'],
});
assert.deepStrictEqual(tv.edges.map(function(e) { return e.key; }), ['W1', 'W2', 'W3', 'W4', 'W5', 'W6']);
assert.deepStrictEqual(tv.edges.map(function(e) { return e.from + '>' + e.to; }),
  ['ty>wx1', 'w1>ty', 'wx1>ty', 'wx1>wx2', 'x>ty', 'x>y'], 'keys by from, then to');
assert.strictEqual(edge(tv, 'wx1', 'wx2').declared, true);
assert.strictEqual(edge(tv, 'wx1', 'wx2').weight, 2);
assert.strictEqual(edge(tv, 'x', 'ty').declared, false, 'an attached end never counts as declared');
assert.deepStrictEqual(Object.keys(tv.internal).sort(), ['wx1', 'x']);
assert.deepStrictEqual(tv.internal.wx1.map(function(s) { return pair(s.src); }), ['xa>xb']);
assert.deepStrictEqual(tv.internal.x.map(function(s) { return pair(s.src); }), ['sh>sh2']);
assert.deepStrictEqual(tv.notPlaced.map(pair), ['lost>ya']);
// x>y (declared) and xb>y (lifted to y) have an end above the view: not counted anywhere.
assert.strictEqual(tv.flowCount, 8 + 2);

// No flows at all: every box still there, no edges.
var empty = fv.buildView({ elements: elements, flowSources: [] }, 'system', sp.getLevelRank);
assert.strictEqual(empty.boxes.length, 3);
assert.strictEqual(empty.edges.length, 0);
assert.strictEqual(empty.flowCount, 0);

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
function noOverlaps(rects, what) {
  var ids = Object.keys(rects);
  for (var i = 0; i < ids.length; i++)
    for (var j = i + 1; j < ids.length; j++)
      assert(!overlaps(rects[ids[i]], rects[ids[j]]), what + ' overlap ' + ids[i] + ' / ' + ids[j]);
}
function inside(r, c) { return r.x >= c.x && r.y >= c.y && r.x + r.w <= c.x + c.w && r.y + r.h <= c.y + c.h; }

// Chain with a back edge and an isolated node.
var sz = function() { return { w: 100, h: 50 }; };
var l = fv.layoutLayered(['a', 'b', 'c', 'd'],
  [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'c', to: 'a' }, { from: 'a', to: 'zz' }], sz);
assert.deepStrictEqual(l.layers, [['a'], ['b'], ['c']], 'cycle broken, longest path');
assert.deepStrictEqual(l.isolated, ['d']);
assert(l.pos.a.x < l.pos.b.x && l.pos.b.x < l.pos.c.x);
assert(l.pos.d.y >= l.pos.a.y + 50, 'isolated below');
noOverlaps(l.pos, 'chain');
assert.strictEqual(l.height, l.pos.d.y + 50);

// Diamond: two boxes in the middle layer, centred around the single ones.
l = fv.layoutLayered(['s', 'm1', 'm2', 't'],
  [{ from: 's', to: 'm1' }, { from: 's', to: 'm2' }, { from: 'm1', to: 't' }, { from: 'm2', to: 't' }], sz);
assert.deepStrictEqual(l.layers.map(function(x) { return x.length; }), [1, 2, 1]);
assert.strictEqual(l.pos.s.y + 25, (l.pos.m1.y + l.pos.m2.y + 50) / 2, 'single box centred on the layer');
noOverlaps(l.pos, 'diamond');

var sl = fv.layoutSystemView(sv);
noOverlaps(sl.boxes, 'system page');
assert(sl.boxes.x.x < sl.boxes.y.x, 'x before y');
assert(sl.boxes.z.y > sl.boxes.x.y + fv.BOX_H, 'z has no flows: row below');

var tl = fv.layoutTierView(tv, sv);
assert.deepStrictEqual(tl.containers.map(function(c) { return c.system ? c.system.id : null; }), ['x', 'y', 'z', null]);
var cRects = {};
tl.containers.forEach(function(c, i) { cRects[i] = c; });
noOverlaps(cRects, 'containers');
noOverlaps(tl.boxes, 'tier boxes');
tv.containers.forEach(function(c, i) {
  c.boxes.forEach(function(b) { assert(inside(tl.boxes[b.id], tl.containers[i]), b.id + ' inside its container'); });
});
assert.strictEqual(Object.keys(tl.boxes).length, tv.boxes.length, 'every box placed');
assert(tl.containers[0].x < tl.containers[1].x, 'containers follow the system page');
assert(tl.containers[3].y > Math.max(tl.containers[0].y + tl.containers[0].h, tl.containers[1].y + tl.containers[1].h,
                                     tl.containers[2].y + tl.containers[2].h), 'Unplaced last');
assert(tl.boxes.wx1.x < tl.boxes.wx2.x, 'wx1 -> wx2 left to right inside x');
assert(tl.width >= Math.max.apply(null, tl.containers.map(function(c) { return c.x + c.w; })));
assert.strictEqual(tl.height, Math.max.apply(null, tl.containers.map(function(c) { return c.y + c.h; })));

// Edge anchors: the two directions of a pair run on opposite sides of the
// centre line, parallel; an edge into a box inside its container is left to DrawIO.
var fd = require(SRC + '/FlowDiagram');
var A = { x: 0, y: 0, w: 180, h: 80 }, B = { x: 400, y: 0, w: 180, h: 80 };
assert.strictEqual(fd._anchorStyle(A, B, 10, true),
  'exitX=1;exitY=0.625;exitPerimeter=0;entryX=0;entryY=0.625;entryPerimeter=0;');
assert.strictEqual(fd._anchorStyle(B, A, -10, false),
  'exitX=0;exitY=0.375;exitPerimeter=0;entryX=1;entryY=0.375;entryPerimeter=0;');
assert.strictEqual(fd._anchorStyle(A, B, 0, true),
  'exitX=1;exitY=0.5;exitPerimeter=0;entryX=0;entryY=0.5;entryPerimeter=0;');
assert.strictEqual(fd._anchorStyle({ x: 0, y: 0, w: 600, h: 400 }, { x: 20, y: 50, w: 180, h: 80 }, 0, true), '');

console.log('all flow page checks passed');
