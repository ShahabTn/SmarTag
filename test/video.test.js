'use strict';

const assert = require('assert');
const V = require('../src/renderer/video.js');

// 1. parseClock & fmtClock
assert.strictEqual(V.parseClock('01:28'), 88);
assert.strictEqual(V.parseClock('1:02:05'), 3725);
assert.strictEqual(V.parseClock('12:75'), null); // invalid seconds
assert.strictEqual(V.parseClock('1:75:00'), null); // invalid minutes with hours
assert.strictEqual(V.parseClock('bad'), null);
assert.strictEqual(V.fmtClock(88), '01:28');
assert.strictEqual(V.fmtClock(3725), '01:02:05');

// 2. parseSkipZones (case-insensitive, dashes, labels, invalid/reversed ignored, overlap merge)
const sampleNote = [
  '00:45 London open bias',
  'skip 02:00-04:00 mic check',
  'SKIP 03:30–05:00 off-topic chat',
  'skip 10:00-08:00 reversed should be ignored',
  'skip 12:75-14:00 invalid clock ignored',
  'skip 01:00:00-01:05:00 Q&A',
  '15:20 PSP confirmation',
].join('\n');

const zones = V.parseSkipZones(sampleNote);
assert.strictEqual(zones.length, 2);
assert.deepStrictEqual(zones[0], { start: 120, end: 300, label: 'mic check · off-topic chat' });
assert.deepStrictEqual(zones[1], { start: 3600, end: 3900, label: 'Q&A' });

const lines = V.parseSkipLines(sampleNote);
assert.strictEqual(lines.length, 3);
assert.strictEqual(lines[0].line, 1);
assert.strictEqual(lines[1].line, 2);
assert.strictEqual(lines[2].line, 5);

// 3. effectiveDuration & formatShortDur
assert.strictEqual(V.effectiveDuration(4000, zones), 4000 - 180 - 300);
assert.strictEqual(V.effectiveDuration(200, zones), 120); // clamped to total duration
assert.strictEqual(V.formatShortDur(45), '45s');
assert.strictEqual(V.formatShortDur(54 * 60), '54m');
assert.strictEqual(V.formatShortDur(72 * 60), '1h 12m');
assert.strictEqual(V.formatShortDur(3600), '1h');

// 4. findSkipTarget (outside, inside, right before end, bypassed via ignoredZoneEnd)
assert.strictEqual(V.findSkipTarget(119, zones, null), null);
const hit = V.findSkipTarget(125, zones, null);
assert.ok(hit);
assert.strictEqual(hit.jumpTo, 300);
assert.strictEqual(V.findSkipTarget(299.9, zones, null), null); // within 0.25s guard
assert.strictEqual(V.findSkipTarget(125, zones, 300), null); // Watch anyway bypass

// 5. parseNoteMarks (excludes skip lines) & nextPrevMark
const marks = V.parseNoteMarks(sampleNote);
assert.strictEqual(marks.length, 2);
assert.strictEqual(marks[0].t, 45);
assert.strictEqual(marks[0].text, 'London open bias');
assert.strictEqual(marks[1].t, 920);
assert.strictEqual(marks[1].text, 'PSP confirmation');

assert.strictEqual(V.nextPrevMark(10, marks, 1).t, 45);
assert.strictEqual(V.nextPrevMark(45, marks, 1).t, 920);
assert.strictEqual(V.nextPrevMark(920, marks, 1), null);
assert.strictEqual(V.nextPrevMark(921, marks, -1).t, 45); // 2s grace window
assert.strictEqual(V.nextPrevMark(40, marks, -1), null);

// 6. appendSkipLine
assert.strictEqual(V.appendSkipLine('', 300, 120, 'chat'), 'skip 02:00-05:00 chat');
assert.strictEqual(V.appendSkipLine('01:00 intro', 120, 180, ''), '01:00 intro\nskip 02:00-03:00');
assert.strictEqual(V.appendSkipLine('keep', 100, 100, 'same'), 'keep');

// 7. matchPlaylistFilter
assert.strictEqual(V.matchPlaylistFilter('all', { watched: true }), true);
assert.strictEqual(V.matchPlaylistFilter('progress', { inProgress: true }), true);
assert.strictEqual(V.matchPlaylistFilter('progress', { inProgress: false }), false);
assert.strictEqual(V.matchPlaylistFilter('unwatched', { watched: false }), true);
assert.strictEqual(V.matchPlaylistFilter('notes', { hasNotes: true }), true);
assert.strictEqual(V.matchPlaylistFilter('star', { star: true }), true);
assert.strictEqual(V.matchPlaylistFilter('ask', { ask: true }), true);

// 8. isTimeLine, extractProse, extractTimeLines, combineProseAndTimes
const mixedNote = [
  'Main lecture takeaway about London open.',
  'Second line of explanation.',
  '01:28 SMT explained',
  'skip 12:00-15:00 off-topic',
  '25:10 PSP entry',
].join('\n');

assert.strictEqual(V.isTimeLine('01:28 SMT explained'), true);
assert.strictEqual(V.isTimeLine('skip 12:00-15:00 off-topic'), true);
assert.strictEqual(V.isTimeLine('Main lecture takeaway'), false);
assert.strictEqual(V.extractProse(mixedNote), 'Main lecture takeaway about London open.\nSecond line of explanation.');
assert.deepStrictEqual(V.extractTimeLines(mixedNote), [
  '01:28 SMT explained',
  'skip 12:00-15:00 off-topic',
  '25:10 PSP entry',
]);
assert.strictEqual(
  V.combineProseAndTimes('Updated explanation', mixedNote),
  'Updated explanation\n01:28 SMT explained\nskip 12:00-15:00 off-topic\n25:10 PSP entry'
);
assert.strictEqual(
  V.combineProseAndTimes('', mixedNote),
  '01:28 SMT explained\nskip 12:00-15:00 off-topic\n25:10 PSP entry'
);

// 9. parseLinkTime & matchVideoSessionName
assert.deepStrictEqual(V.parseLinkTime('37:43'), { t: 2263, timeLabel: '37:43', text: '' });
assert.deepStrictEqual(V.parseLinkTime('01:24:15 · SMT Divergence'), { t: 5055, timeLabel: '01:24:15', text: 'SMT Divergence' });
assert.strictEqual(V.parseLinkTime('same setup'), null);
assert.strictEqual(V.parseLinkTime('12:75'), null);
assert.strictEqual(V.matchVideoSessionName('01_26 0103.mp4', '01_260103'), true);
assert.strictEqual(V.matchVideoSessionName('03_260216_SMT.mov', '03_260216'), true);
assert.strictEqual(V.matchVideoSessionName('abc.mp4', '01_260103'), false);

console.log('video.test.js: all assertions passed');
