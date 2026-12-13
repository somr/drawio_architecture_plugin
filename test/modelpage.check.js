'use strict';
// Checks for the generated model page (specs §10.9): left-to-right tree layout and the
// model page being skipped by forEachPage.
var assert = require('assert');
var path = require('path');
var SRC = process.argv[2] || path.join(__dirname, '..', 'src');

var md = require(SRC + '/ModelDiagram');
var sp = require(SRC + '/ShapeProperties');

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
function box(l, id) { return l.boxes.filter(function(b) { return b.el.id === id; })[0]; }

// org > sys > {wf > {svc1 > {n1, n2}, svc2}, n3}; org2 > sys2;
// orphan svc; cycle a <-> b
var els = [
  { id: 'org', type: 'organization' },
  { id: 'sys', type: 'software-system', parent: 'org' },
  { id: 'wf', type: 'workflow', parent: 'sys' },
  { id: 'svc1', type: 'service', parent: 'wf' },
  { id: 'n1', type: 'node', parent: 'svc1' },
  { id: 'n2', type: 'node', parent: 'svc1' },
  { id: 'svc2', type: 'service', parent: 'wf' },
  { id: 'n3', type: 'node', parent: 'sys' },
  { id: 'lost', type: 'service', parent: 'missing' },
  { id: 'org2', type: 'organization' },
  { id: 'sys2', type: 'software-system', parent: 'org2' },
  { id: 'a', type: 'workflow', parent: 'b' },
  { id: 'b', type: 'workflow', parent: 'a' },
];
var l = md.layoutTree(els, sp.getLevelRank);

assert.strictEqual(l.boxes.length, els.length, 'every element drawn once');
var ids = l.boxes.map(function(b) { return b.el.id; }).sort();
assert.deepStrictEqual(ids, els.map(function(e) { return e.id; }).sort());
for (var i = 0; i < l.boxes.length; i++)
  for (var j = i + 1; j < l.boxes.length; j++)
    assert(!overlaps(l.boxes[i], l.boxes[j]), 'overlap ' + l.boxes[i].el.id + ' / ' + l.boxes[j].el.id);

// Edges: one per drawn parent link (the cycle contributes one).
assert.strictEqual(l.edges.length, 9);

// One column per rank; a Node directly in a System still sits in the Node column.
['org', 'org2'].forEach(function(id) { assert.strictEqual(box(l, id).col, 0, id); });
['sys', 'sys2'].forEach(function(id) { assert.strictEqual(box(l, id).col, 1, id); });
assert.strictEqual(box(l, 'wf').col, 2);
assert.strictEqual(box(l, 'svc1').col, 3);
['n1', 'n2', 'n3'].forEach(function(id) { assert.strictEqual(box(l, id).col, 4, id); });
assert.strictEqual(l.columns, 5);
assert(l.width <= 5 * 240, 'width bounded by the columns');
l.boxes.forEach(function(b) { assert(b.x + b.w <= l.width, 'inside width ' + b.el.id); });

// Children right of parents; parent top-aligned with its first child; siblings downwards.
l.edges.forEach(function(e) {
  assert(box(l, e.to).x > box(l, e.from).x, 'child right of parent ' + e.to);
  assert(e.x > box(l, e.from).x + box(l, e.from).w && e.x < box(l, e.to).x, 'trunk between ' + e.from + ' and ' + e.to);
  assert.strictEqual(e.y, box(l, e.to).y + box(l, e.to).h / 2, 'enters child mid ' + e.to);
});
assert.strictEqual(box(l, 'sys').y, box(l, 'org').y);
assert.strictEqual(box(l, 'n1').y, box(l, 'svc1').y);
assert(box(l, 'n2').y > box(l, 'n1').y && box(l, 'svc2').y > box(l, 'n2').y && box(l, 'n3').y > box(l, 'svc2').y);
// Rows are exclusive: the long System -> Node connector crosses no box at its row.
l.boxes.forEach(function(b) {
  if (b.el.id === 'n3' || b.el.id === 'sys') return;
  var row = box(l, 'n3');
  assert(!(b.y < row.y + row.h && row.y < b.y + b.h && b.x < row.x), 'row of n3 free: ' + b.el.id);
});

// Organizations one below the other, a rule between them; orphan and cycle
// in the unplaced section below.
var org2 = box(l, 'org2'), lost = box(l, 'lost');
assert.deepStrictEqual(l.separators.map(function(s) { return s.kind; }), ['org', 'unplaced']);
assert(l.separators[0].y > box(l, 'n3').y + 72 && l.separators[0].y < org2.y);
assert(l.separators[1].y > box(l, 'sys2').y + 72 && l.separators[1].y < lost.y);
assert.strictEqual(lost.col, 3, 'orphan Service in the Service column');
assert(box(l, 'a').y > lost.y && box(l, 'b').col > box(l, 'a').col, 'cycle unplaced, child to the right');
assert.strictEqual(l.height, Math.max.apply(null, l.boxes.map(function(b) { return b.y + b.h; })));

// Only unplaced trees: the section starts at the top.
var u = md.layoutTree([{ id: 's', type: 'software-system' }], sp.getLevelRank);
assert.deepStrictEqual(u.separators, [{ y: 0, kind: 'unplaced' }]);
assert(u.boxes[0].y > 0 && u.boxes[0].col === 1);
var e = md.layoutTree([], sp.getLevelRank);
assert.strictEqual(e.boxes.length, 0);
assert.strictEqual(e.width, 0);

// forEachPage skips the generated page.
function El(a) { this.a = a; }
El.prototype.getAttribute = function(k) { return this.a[k] === undefined ? null : this.a[k]; };
function page(name, marker) {
  var layer = { children: [{ vertex: true, value: new El(marker ? { pp_model_view: marker } : { prop_id: 'x' }) }] };
  return { getName: function() { return name; }, root: { children: [layer] } };
}
var p1 = page('A'), p2 = page('Model', '1'), p3 = page('C'),
    p4 = page('Flows S', 'flows-system'), p5 = page('Flows W', 'flows-tier');
var fakeUi = { pages: [p1, p2, p3, p4, p5], currentPage: p1, editor: { graph: { model: { root: p1.root } } } };
var seen = [];
sp.forEachPage(fakeUi, function(pg, name) { seen.push(name); });
assert.deepStrictEqual(seen, ['A', 'C'], 'model and flow pages skipped');
assert(sp.isModelViewPage(fakeUi, p2) && sp.isModelViewPage(fakeUi, p4) && !sp.isModelViewPage(fakeUi, p1));
assert.deepStrictEqual([p1, p2, p4, p5].map(function(p) { return sp.getModelViewKind(fakeUi, p); }),
  [null, sp.MODEL_VIEW_TREE, sp.MODEL_VIEW_FLOWS_SYSTEM, sp.MODEL_VIEW_FLOWS_TIER]);
assert(sp.isModelViewCell(p5.root.children[0].children[0]), 'flow page cells are generated cells');

console.log('all model page checks passed');
