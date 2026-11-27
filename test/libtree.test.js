// node test/libtree.test.js — your folders become groups inside groups, and you can move things
const assert = require('assert');
const G = require('../src/renderer/groups');

const P = 'Private/01_Learning Materials';
const sessions = [
  { id: 1, name: '01_Pictures (1-20)', path: `${P}/01_Level 01/01_Pictures (1-60)/01_Pictures (1-20)` },
  { id: 2, name: '02_Pictures (21-40)', path: `${P}/01_Level 01/01_Pictures (1-60)/02_Pictures (21-40)` },
  { id: 3, name: '01_Lectures (1-20)', path: `${P}/01_Level 01/02_Lectures (1-60)/01_Lectures (1-20)` },
  { id: 4, name: '01_260103', path: `${P}/03_Level 02-B/01_Pictures  (1-30)/01_260103` },
  { id: 5, name: '02_260105', path: `${P}/03_Level 02-B/01_Pictures  (1-30)/02_260105` },
  { id: 6, name: '02_Lectures (1-30)', path: `${P}/03_Level 02-B/02_Lectures (1-30)` },
];

const tree = G.treeFromSessions(sessions);
const names = tree.map((n) => n.name);
assert.deepStrictEqual(names, ['01_Level 01', '03_Level 02-B'], 'one group per level');
const lvl1 = tree[0];
assert.deepStrictEqual(lvl1.kids.map((k) => k.name), ['01_Pictures (1-60)', '02_Lectures (1-60)']);
assert.deepStrictEqual(lvl1.kids[0].sessions, [1, 2], 'the picture folders sit inside their level');
assert.deepStrictEqual(lvl1.kids[1].sessions, [3]);
const lvl2 = tree[1];
assert.deepStrictEqual(lvl2.sessions, [6], 'a session straight in the level stays there');
assert.deepStrictEqual(G.treeSessions(lvl1).sort(), [1, 2, 3]);

// what is not placed anywhere is reported, never lost
const { tree: clean, loose } = G.cleanTree([{ id: 'a', name: 'A', kids: [], sessions: [1, 99] }], sessions);
assert.deepStrictEqual(clean[0].sessions, [1], 'a session that is gone from the library drops out');
assert.deepStrictEqual(loose, [2, 3, 4, 5, 6]);

// the same session can only be in one place
const twice = G.cleanTree([{ id: 'a', name: 'A', kids: [], sessions: [1] }, { id: 'b', name: 'B', kids: [], sessions: [1] }], sessions);
assert.deepStrictEqual(twice.tree[1].sessions, []);

// dragging a session into another group
let t = [{ id: 'a', name: 'A', kids: [], sessions: [1, 2] }, { id: 'b', name: 'B', kids: [], sessions: [] }];
t = G.moveInTree(t, { session: 1 }, 'b');
assert.deepStrictEqual(t[0].sessions, [2]);
assert.deepStrictEqual(t[1].sessions, [1]);
t = G.moveInTree(t, { session: 1 }, '');
assert.deepStrictEqual(t[1].sessions, [], 'dropped outside: in no group');

// dragging a group into another group
t = [{ id: 'a', name: 'A', kids: [], sessions: [1] }, { id: 'b', name: 'B', kids: [], sessions: [2] }];
t = G.moveInTree(t, { group: 'b' }, 'a');
assert.strictEqual(t.length, 1);
assert.strictEqual(t[0].kids[0].name, 'B');
// and back out again
t = G.moveInTree(t, { group: 'b' }, '');
assert.deepStrictEqual(t.map((n) => n.name), ['A', 'B']);
// a group can never be dropped inside itself
const before = JSON.stringify(t);
t = G.moveInTree(t, { group: 'a' }, 'a');
assert.strictEqual(JSON.stringify(t), before);
const nested = G.moveInTree([{ id: 'a', name: 'A', kids: [{ id: 'c', name: 'C', kids: [], sessions: [] }], sessions: [] }], { group: 'a' }, 'c');
assert.strictEqual(nested[0].name, 'A', 'and not inside its own child');

// a group that only holds one other group is folded into one line
const deep = G.treeFromSessions([
  { id: 7, name: 'A', path: 'lib/one/two/three/A' },
  { id: 8, name: 'B', path: 'lib/one/two/three/B' },
]);
assert.deepStrictEqual(deep, [], 'all in one folder: nothing to group by');
const mixed = G.treeFromSessions([
  { id: 7, name: 'A', path: 'lib/one/two/three/A' },
  { id: 8, name: 'B', path: 'lib/one/other/B' },
]);
assert.deepStrictEqual(mixed.map((n) => n.name), ['two / three', 'other'], 'no empty steps in between');

console.log('library tree tests passed');
