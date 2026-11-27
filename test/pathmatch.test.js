// node test/pathmatch.test.js — finding your files again after the drive changes.
// The folders below are the real ones from the library: kDrive, Google Drive and the Mac
// hold the same tree, the Mac without the videos.
const assert = require('assert');
const { parts, suffixScore, match } = require('../src/main/pathmatch');

const K = '01_Learning Materials/03_Level 02-B';
// one file: path, size. The id differs per drive, like in real life.
const LIB = [
  [`${K}/01_Pictures  (1-30)/02_260105/0240.png`, 101],
  [`${K}/01_Pictures  (1-30)/02_260105/0239.png`, 102],
  [`${K}/01_Pictures  (1-30)/02_260105/0238.png`, 103],
  [`${K}/01_Pictures  (1-30)/03_260216/0301.png`, 104],
  [`${K}/01_Pictures  (1-30)/03_260216/0302.png`, 105],
  [`${K}/02_Lectures (1-30)/02_260105.mp4`, 900],
  [`${K}/02_Lectures (1-30)/07_260530.mp4`, 901],
  ['01_Learning Materials/01_Level 01/01_Pictures (1-60)/01_Pictures (1-20)/1700.png', 200],
  ['01_Learning Materials/01_Level 01/01_Pictures (1-60)/17/1700.png', 201], // same name, other folder
];
const drive = (prefix, n, paths) =>
  (paths || LIB).map(([p, size], i) => ({ id: `${prefix}${i + 1}`, path: n === false ? p : p, size, name: p.split('/').pop(), session: p.split('/').slice(-2)[0] }));

// what SmarTag has saved: the tagged pictures, with the path recorded while kDrive was connected
const tagged = (files, which) =>
  files.filter((f, i) => which.includes(i)).map((f) => [f.id, { name: f.name, session: f.session, size: f.size, path: f.path }]);

const kd = drive('k');
const some = [0, 1, 3, 5, 7, 8]; // two pictures of 02_260105, one of 03_260216, a video, both 1700.png
const saved = tagged(kd, some);
const ids = (plan) => plan.map(([fid, f]) => [fid, f.id]);

// --- 1. nothing changed: every tag is still on its file, no work to do
{
  const { plan, report } = match(saved, kd);
  assert.strictEqual(report.live, saved.length);
  assert.strictEqual(plan.length, 0);
  assert.strictEqual(report.missing.length, 0);
}

// --- 2. a new drive: every ID is different, the folders are the same
{
  const g = drive('g');
  const { plan, report } = match(saved, g);
  assert.strictEqual(report.byPath, saved.length, 'all found by their path');
  assert.deepStrictEqual(ids(plan), [['k1', 'g1'], ['k2', 'g2'], ['k4', 'g4'], ['k6', 'g6'], ['k8', 'g8'], ['k9', 'g9']]);
  assert.strictEqual(report.unclear.length + report.missing.length, 0);
}

// --- 3. Google Drive keeps the copy one folder deeper
{
  const g = drive('g', true, LIB.map(([p, s]) => ['SmarTag Backup/My Drive/' + p, s]));
  const { report } = match(saved, g);
  assert.strictEqual(report.byPath, saved.length, 'what sits above does not matter');
}

// --- 4. a parent folder renamed in every account (03_Level 02-B -> 03_Level 2B)
{
  const g = drive('g', true, LIB.map(([p, s]) => [p.replace('03_Level 02-B', '03_Level 2B'), s]));
  const { report } = match(saved, g);
  assert.strictEqual(report.byPath, saved.length, 'the session folder and the name still agree');
}

// --- 5. the session folder itself renamed (02_260105 -> 02_260105_review)
{
  const g = drive('g', true, LIB.map(([p, s]) => [p.replace('/02_260105/', '/02_260105_review/'), s]));
  const { plan, report } = match(saved, g);
  assert.strictEqual(report.missing.length, 0, 'nothing lost');
  assert.strictEqual(report.unclear.length, 0);
  assert.strictEqual(report.byPath + report.bySize + report.byRename, saved.length);
  const got = new Map(ids(plan));
  assert.strictEqual(got.get('k1'), 'g1', '0240.png found in the renamed folder');
  assert.strictEqual(got.get('k2'), 'g2');
  assert.ok(report.renames.some((x) => x.to.endsWith('02_260105_review')), 'the rename is noticed');
}

// --- 6. you connect one session folder on its own, not the whole library
{
  const g = drive('g', true, LIB.filter(([p]) => p.includes('02_260105/')).map(([p, s]) => [p.split('/').slice(-2).join('/'), s]));
  const { report } = match(tagged(kd, [0, 1]), g);
  assert.strictEqual(report.byPath, 2, 'a short path still matches');
}

// --- 7. the Mac copy without the videos: video tags are kept, not deleted
{
  const mac = drive('m', true, LIB.filter(([p]) => !p.endsWith('.mp4')));
  const { report } = match(saved, mac);
  assert.strictEqual(report.byPath, 5);
  assert.strictEqual(report.missing.length, 1, 'the video is only reported as missing');
  assert.strictEqual(report.missing[0].name, '02_260105.mp4');
  assert.strictEqual(report.unclear.length, 0);
}

// --- 8. the same file name in two folders is never mixed up
{
  const g = drive('g');
  const { plan } = match(saved, g);
  const got = new Map(ids(plan));
  assert.strictEqual(got.get('k8'), 'g8', '1700.png of 01_Pictures (1-20)');
  assert.strictEqual(got.get('k9'), 'g9', '1700.png of 17');
}

// --- 9. an old tag from before paths were saved (only session + name)
{
  const g = drive('g');
  const old = [['k1', { name: '0240.png', session: '02_260105', size: 101 }]];
  const { plan, report } = match(old, g);
  assert.strictEqual(report.byPath, 1);
  assert.deepStrictEqual(ids(plan), [['k1', 'g1']]);
}

// --- 10. upper/lower case, double spaces and backslashes do not matter
{
  const g = drive('g', true, LIB.map(([p, s]) => [p.replace(/\//g, '\\').replace('01_Pictures  (1-30)', '01_PICTURES (1-30)'), s]));
  const { report } = match(saved, g);
  assert.strictEqual(report.byPath, saved.length);
}

// --- 11. two tags can never land on the same file
{
  const g = drive('g');
  const { plan } = match(saved, g);
  const used = plan.map(([, f]) => f.id);
  assert.strictEqual(new Set(used).size, used.length);
}

// --- 12. a file renamed as well: not guessed wrongly, reported instead
{
  const g = drive('g', true, LIB.map(([p, s]) => [p.replace('0240.png', '0240_old.png'), s]));
  const { plan, report } = match(saved, g);
  assert.strictEqual(report.missing.length + report.unclear.length, 1);
  assert.ok(!ids(plan).some(([fid]) => fid === 'k1'), 'rather nothing than the wrong picture');
}

// --- 13. same name, same size, two folders, and no path saved: asks instead of guessing
{
  const same = [
    ['01_Pictures (1-20)/1700.png', 200],
    ['17/1700.png', 200],
  ];
  const g = drive('g', true, same);
  const old = [['k8', { name: '1700.png', session: 'somewhere else', size: 200 }]];
  const { report } = match(old, g);
  assert.strictEqual(report.unclear.length, 1, 'two could fit: you decide');
  assert.strictEqual(report.missing.length, 0);
}

// --- 14. a session folder renamed where only one picture is tagged
{
  const g = drive('g', true, LIB.map(([p, s]) => [p.replace('/03_260216/', '/03_260216_b/'), s]));
  const { plan, report } = match(tagged(kd, [3]), g);
  assert.strictEqual(report.missing.length, 0);
  assert.deepStrictEqual(ids(plan), [['k4', 'g4']]);
}

// --- 15. the whole library moved under a new top folder
{
  const g = drive('g', true, LIB.map(([p, s]) => [p.replace('01_Learning Materials', '00_Archive/01_Learning Materials'), s]));
  const { report } = match(saved, g);
  assert.strictEqual(report.byPath, saved.length);
}

// --- 16. a copy of the same session sitting twice in the drive: the better path wins
{
  const g = drive('g', true, LIB.concat([[`${K}/99_Old copy/02_260105/0240.png`, 101]]));
  const { plan } = match(tagged(kd, [0]), g);
  assert.deepStrictEqual(ids(plan), [['k1', 'g1']], 'the longer agreeing path wins');
}

// --- parts and suffixScore
assert.deepStrictEqual(parts('A/ B  C //d.png'), ['a', 'b c', 'd.png']);
assert.strictEqual(suffixScore('x/y/02_260105/0240.png', 'q/w/e/02_260105/0240.png'), 2);
assert.strictEqual(suffixScore('a/0240.png', 'b/0241.png'), 0);

console.log('path matching tests passed');

// --- 17. the name alone is not enough when we know the size: no tag jumps to another folder
{
  const only = drive('g', true, [['02_260105/0204.png', 777]]);
  const elsewhere = [['k1', { name: '0204.png', session: '01_Pictures (1-20)', size: 555, path: '01_Level 01/01_Pictures (1-20)/0204.png' }]];
  const { plan, report } = match(elsewhere, only);
  assert.strictEqual(plan.length, 0, 'same name, other folder, other size: not the same picture');
  assert.strictEqual(report.missing.length, 1);
}

// --- 18. a picture you exported again (same folder and name, new size) is still found
{
  const g = drive('g', true, LIB.map(([p, s], i) => [p, i === 0 ? s + 5000 : s]));
  const { plan } = match(tagged(kd, [0]), g);
  assert.deepStrictEqual(ids(plan), [['k1', 'g1']], 'the path counts more than the size');
}

// --- 19. an old tag without a size: the name alone may be used, when it is the only one
{
  const g = drive('g');
  const old = [['k1', { name: '0240.png', session: 'a folder that no longer exists' }]];
  const { plan } = match(old, g);
  assert.deepStrictEqual(ids(plan), [['k1', 'g1']]);
}
