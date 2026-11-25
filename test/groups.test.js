// node test/groups.test.js — session grouping rules
const assert = require('assert');
const G = require('../src/renderer/groups');

const S = (id, name, count = 10, videos = 0, rootId = 1) => ({ id, name, count, videos, rootId });
const sessions = [
  S(1, '01_260103'), S(2, '02_260105'), S(10, '10_260609'), S(11, '11_260614'), S(20, '20_260720'), S(21, '21_260801'),
  S(50, '02_Lectures (1-30)', 90, 90, 2), S(60, 'Extra notes'),
];

assert.strictEqual(G.sessionNumber('07_260530'), 7);
assert.strictEqual(G.sessionNumber('Extra'), null);

// default: groups of 10, videos separate, no number -> Other
let g = G.buildGroups(sessions, null);
assert.deepStrictEqual(g.map((x) => x.name), ['Sessions 01–10', 'Sessions 11–20', 'Sessions 21–30', 'Videos', 'Other']);
assert.deepStrictEqual(g[0].sessions.map((s) => s.id), [1, 2, 10]);
assert.deepStrictEqual(g[1].sessions.map((s) => s.id), [11, 20]);
assert.deepStrictEqual(g[3].sessions.map((s) => s.id), [50]);
assert.deepStrictEqual(g[4].sessions.map((s) => s.id), [60]);

// custom: first matching rule wins, the rest -> Other
const rules = {
  mode: 'custom',
  groups: [
    { id: 1, name: 'Lectures', type: 'contains', text: 'lectures' },
    { id: 2, name: 'Start', type: 'range', from: 1, to: 2 },
    { id: 3, name: 'Picked', type: 'manual', ids: [21, 2] },
  ],
};
g = G.buildGroups(sessions, rules);
assert.deepStrictEqual(g.map((x) => [x.name, x.sessions.map((s) => s.id)]), [
  ['Lectures', [50]],
  ['Start', [1, 2]],
  ['Picked', [21]],
  ['Other', [10, 11, 20, 60]],
]);

// per library folder
g = G.buildGroups(sessions, { mode: 'custom', groups: G.perFolder([{ id: 1, name: '01_Pictures (1-30)' }, { id: 2, name: '02_Lectures (1-30)' }]) });
assert.deepStrictEqual(g.map((x) => [x.name, x.sessions.length]), [['01_Pictures (1-30)', 7], ['02_Lectures (1-30)', 1]]);

// automatic groups written out as editable rules give the same result
g = G.buildGroups(sessions, { mode: 'custom', groups: G.tensAsRules(sessions) });
assert.deepStrictEqual(g.map((x) => x.name), ['Videos', 'Sessions 01–10', 'Sessions 11–20', 'Sessions 21–30', 'Other']);
assert.strictEqual(G.describe({ type: 'range', from: 1, to: 10 }), 'number 1 to 10');

console.log('group tests passed');
