// node test/google.test.js — Google Drive client (read-only) against fakes.
const assert = require('assert');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { GDrive } = require('../src/main/gdrive');

let base = () => '';
function fakeGoogle() {
  // tree: root > 02_Lectures (G1) > Lecture 01.mp4, Lecture 02.mp4 (wrong size), Week 2 (G2) > Lecture 03.mp4 ; extra old.mp4
  const items = [
    { id: 'G1', parent: 'root', name: '02_Lectures (1-30)', folder: true },
    { id: 'g1', parent: 'G1', name: 'Lecture 01.mp4', size: 100 },
    { id: 'g2', parent: 'G1', name: 'Lecture 02.mp4', size: 50 },
    { id: 'g3', parent: 'G1', name: 'old.mp4', size: 7 },
    { id: 'G2', parent: 'G1', name: 'Week 2', folder: true },
    { id: 'g4', parent: 'G2', name: 'Lecture 03.mp4', size: 300 },
  ];
  for (let i = 0; i < 5; i++) items.push({ id: 'p' + i, parent: 'G2', name: `page${i}.png`, size: 10 });
  // a library copy: folder "01_260103" with two pictures, like on kDrive
  items.push({ id: 'L1', parent: 'root', name: '01_Pictures (1-30)', folder: true });
  items.push({ id: 'L2', parent: 'L1', name: '01_260103', folder: true });
  items.push({ id: 'img1', parent: 'L2', name: '0101.png', size: 4, mime: 'image/png', thumb: 'THUMB/img1=s220' });
  items.push({ id: 'img2', parent: 'L2', name: '0102.png', size: 4, mime: 'image/png' });
  items.push({ id: 'vid1', parent: 'L2', name: 'talk.mp4', size: 10, mime: 'video/mp4' });
  const log = [];
  let refreshes = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const u = new URL(req.url, 'http://x');
      log.push(req.method + ' ' + u.pathname);
      const json = (code, o) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(o));
      };
      if (req.method === 'POST' && u.pathname === '/token') {
        const f = new URLSearchParams(body);
        if (f.get('grant_type') === 'authorization_code') {
          if (f.get('code') !== 'CODE123' || !f.get('code_verifier')) return json(400, { error: 'invalid_grant' });
          return json(200, { access_token: 'AT1', refresh_token: 'RT1', expires_in: 3600 });
        }
        if (f.get('grant_type') === 'refresh_token') {
          if (f.get('refresh_token') !== 'RT1') return json(400, { error: 'invalid_grant' });
          refreshes++;
          return json(200, { access_token: 'AT' + (refreshes + 1), expires_in: 3600 });
        }
      }
      if (!/^Bearer AT\d+$/.test(req.headers.authorization || '')) return json(401, { error: { message: 'unauth' } });
      if (req.method === 'GET' && u.pathname === '/drive/v3/about') return json(200, { user: { emailAddress: 'me@gmail.com', displayName: 'Me' } });
      let mm;
      if (req.method === 'GET' && (mm = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/)) && u.searchParams.get('alt') === 'media') {
        const it = items.find((x) => x.id === decodeURIComponent(mm[1]));
        const data = Buffer.from('DATA:' + it.id + ':0123456789');
        const rg = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
        if (rg) {
          const a = +rg[1];
          const b2 = rg[2] ? +rg[2] : data.length - 1;
          res.writeHead(206, { 'content-type': it.mime || 'video/mp4', 'content-range': `bytes ${a}-${b2}/${data.length}` });
          return res.end(data.slice(a, b2 + 1));
        }
        res.writeHead(200, { 'content-type': it.mime || 'application/octet-stream' });
        return res.end(data);
      }
      if (req.method === 'GET' && u.pathname.startsWith('/THUMB/')) {
        res.writeHead(200, { 'content-type': 'image/jpeg' });
        return res.end('THUMB:' + u.pathname);
      }
      if (req.method === 'GET' && (mm = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/))) {
        const it = items.find((x) => x.id === decodeURIComponent(mm[1]));
        return json(200, { name: it ? it.name : '' });
      }
      if (req.method === 'GET' && u.pathname === '/drive/v3/files' && /^name = /.test(u.searchParams.get('q') || '')) {
        const nm = /^name = '(.*)' and mimeType/.exec(u.searchParams.get('q'))[1].replace(/\\'/g, "'");
        return json(200, { files: items.filter((x) => x.folder && x.name === nm).map((x) => ({ id: x.id, name: x.name, parents: [x.parent] })) });
      }
      if (req.method === 'GET' && u.pathname === '/drive/v3/files') {
        const m = /'([^']+)' in parents/.exec(u.searchParams.get('q'));
        const onlyDirs = /mimeType = 'application\/vnd.google-apps.folder'/.test(u.searchParams.get('q'));
        let kids = items.filter((x) => x.parent === m[1] && (!onlyDirs || x.folder));
        const start = Number(u.searchParams.get('pageToken') || 0);
        const page = kids.slice(start, start + 3); // small pages to test paging
        return json(200, {
          files: page.map((x) => ({ id: x.id, name: x.name, mimeType: x.folder ? 'application/vnd.google-apps.folder' : x.mime || 'video/mp4', size: x.folder ? undefined : String(x.size), thumbnailLink: x.thumb ? base() + '/' + x.thumb : undefined })),
          nextPageToken: start + 3 < kids.length ? String(start + 3) : undefined,
        });
      }
      json(404, { error: { message: 'no route' } });
    });
  });
  return { server, log };
}

(async () => {
  const g = fakeGoogle();
  await new Promise((r) => g.server.listen(0, r));
  const baseUrl = 'http://127.0.0.1:' + g.server.address().port;
  base = () => baseUrl;
  const B = baseUrl;
  let saved = null;
  const gd = new GDrive({ clientId: 'x.apps.googleusercontent.com', clientSecret: 's', apiBase: B, tokenUrl: B + '/token', authUrl: B + '/auth', thumbHosts: new RegExp('^' + B.replace(/[.]/g, '\\.') + '/THUMB/'), cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gc-')), resize: (b) => Buffer.concat([Buffer.from('SMALL:'), b]), onTokens: (t) => (saved = t) });

  // ---- write lock ----
  await assert.rejects(gd._send(B + '/drive/v3/files/abc', { method: 'DELETE' }), /only reads/);
  await assert.rejects(gd._send(B + '/drive/v3/files', { method: 'POST' }), /only reads/);
  await assert.rejects(gd._send(B + '/drive/v3/files/abc', { method: 'PATCH' }), /only reads/);
  await assert.rejects(gd._send('https://evil.example/drive/v3/files'), /only reads/);
  await assert.rejects(gd._send(B + '/upload/drive/v3/files', { method: 'GET' }), /only reads/);

  // ---- sign-in: the "browser" follows Google's redirect back to the app ----
  const me = await gd.login(async (url) => {
    const u = new URL(url);
    assert.strictEqual(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.readonly', 'read-only permission only');
    assert.strictEqual(u.searchParams.get('code_challenge_method'), 'S256');
    assert.strictEqual(u.searchParams.get('access_type'), 'offline');
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.searchParams.set('code', 'CODE123');
    back.searchParams.set('state', u.searchParams.get('state'));
    const r = await fetch(back);
    assert.match(await r.text(), /connected/);
  });
  assert.strictEqual(me.email, 'me@gmail.com');
  assert.strictEqual(saved.refresh_token, 'RT1');

  // wrong state is refused
  const gd2 = new GDrive({ clientId: 'x', apiBase: B, tokenUrl: B + '/token', authUrl: B + '/auth' });
  await assert.rejects(
    gd2.login(async (url) => {
      const back = new URL(new URL(url).searchParams.get('redirect_uri'));
      back.searchParams.set('code', 'CODE123');
      back.searchParams.set('state', 'forged');
      await fetch(back);
    }),
    /failed/
  );

  // ---- expired access token is renewed with the refresh token ----
  gd.tokens.expiry = 0;
  const dirs = await gd.listChildren('root', { onlyDirs: true });
  assert.deepStrictEqual(dirs.map((d) => d.name), ['02_Lectures (1-30)', '01_Pictures (1-30)']);
  assert.ok(g.log.filter((l) => l === 'POST /token').length >= 2, 'refreshed');

  // ---- browsing gives Google's real IDs; old broken folders are found again by path ----
  assert.deepStrictEqual(dirs.map((d) => d.gid), ['G1', 'L1'], 'real Google folder IDs');
  assert.strictEqual(await gd.resolvePath('My Drive / 02_Lectures (1-30)'), 'G1');
  assert.strictEqual(await gd.resolvePath('My Drive / 02_Lectures (1-30) / Week 2'), 'G2');
  await assert.rejects(gd.resolvePath('My Drive / Nope'), /not found/);
  // ---- Google Drive as library source: same themes by folder + name ----
  const { ThemeStore } = require('../src/main/themes');
  const { Library } = require('../src/main/library');
  const { numId } = require('../src/main/gdrive');
  const tdir = fs.mkdtempSync(path.join(os.tmpdir(), 'gl-'));
  const store = new ThemeStore({ file: path.join(tdir, 'themes.json'), backupDir: path.join(tdir, 'Backups') }).load();
  const psp = store.create('PSP', '#f5b942');
  const smt = store.create('SMT', '#5b9cf5');
  // tagged earlier on kDrive (kDrive ID 301 = 0101.png in session 01_260103)
  store.set(psp.id, [{ id: 301, name: '0101.png', session: '01_260103' }], true);
  store.setNote({ id: 301, name: '0101.png', session: '01_260103' }, 'Asia open rule');
  const rootId = numId('L1');
  gd.idmap.set(rootId, { gid: 'L1' });
  const glib = new Library({ kd: gd, store, roots: [{ id: rootId, gid: 'L1', name: '01_Pictures (1-30)' }], matchByName: true, indexFile: path.join(tdir, 'index-google.json') });
  let gs = await glib.refresh();
  assert.deepStrictEqual(gs.sessions.map((x) => x.name), ['01_260103']);
  const gfiles = gs.files[gs.sessions[0].id];
  assert.deepStrictEqual(gfiles.map((f) => f.name + ':' + f.kind), ['0101.png:image', '0102.png:image', 'talk.mp4:video']);
  const g0101 = gfiles.find((f) => f.name === '0101.png');
  assert.ok(g0101.id < 0, 'Google files get negative numbers');
  assert.deepStrictEqual(g0101.categories, [psp.id], 'kDrive tags show on the Google copy');
  assert.strictEqual(g0101.note, 'Asia open rule');
  // tag on the Google copy -> goes to the same entry (kDrive ID 301)
  gs = glib.setTheme(smt.id, [g0101.id], true);
  assert.deepStrictEqual(store.tagsOf(301), [psp.id, smt.id]);
  // tag a file that had nothing yet -> new entry, found again later by name
  const g0102 = gfiles.find((f) => f.name === '0102.png');
  glib.setTheme(psp.id, [g0102.id], true);
  assert.deepStrictEqual(store.tagsOf(g0102.id), [psp.id]);
  // back on kDrive: the new entry moves to the kDrive ID of 0102.png (302)
  assert.strictEqual(store.relink([{ id: 301, name: '0101.png', session: '01_260103' }, { id: 302, name: '0102.png', session: '01_260103' }]), 1);
  assert.deepStrictEqual(store.tagsOf(302), [psp.id]);
  assert.deepStrictEqual(store.tagsOf(g0102.id), []);
  // tagged in both places -> merged
  store.set(smt.id, [{ id: numId('x'), name: '0102.png', session: '01_260103' }], true);
  store.relink([{ id: 302, name: '0102.png', session: '01_260103' }]);
  assert.deepStrictEqual(store.tagsOf(302), [psp.id, smt.id], 'merged');

  // pictures and video from Google
  const t1 = await gd.image('grid', g0101.id, 1);
  assert.match(t1.buffer.toString(), /THUMB:\/THUMB\/img1=s640/, 'Google thumbnail asked at 640 px');
  const t2 = await gd.image('grid', g0102.id, 1);
  assert.strictEqual(t2.buffer.toString(), 'SMALL:DATA:img2:0123456789', 'no thumbnail: downloaded and made small');
  const big = await gd.image('preview', g0102.id, 1);
  assert.strictEqual(big.buffer.toString(), 'DATA:img2:0123456789');
  const vr = await gd.streamVideo(gfiles.find((f) => f.kind === 'video').id, 'bytes=0-8');
  assert.strictEqual(vr.status, 206);
  assert.strictEqual(await vr.text(), 'DATA:vid1');

  // index reload after restart knows the Google files again
  const gd3 = new GDrive({ clientId: 'x', apiBase: B, tokenUrl: B + '/token', tokens: gd.tokens });
  const glib2 = new Library({ kd: gd3, store, roots: [{ id: rootId, gid: 'L1', name: '01_Pictures (1-30)' }], matchByName: true, indexFile: path.join(tdir, 'index-google.json') });
  glib2.load();
  assert.strictEqual(gd3._gid(g0101.id), 'img1');
  // nothing but reads went to Google
  assert.ok(g.log.every((l) => l.startsWith('GET ') || l === 'POST /token'));
  console.log('google tests passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
