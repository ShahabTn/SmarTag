// node test/gsync.test.js — saving SmarTag's own themes file to Google Drive, against a fake Google.
// Checks: it only ever creates the "SmarTag" folder and _SmarTag-themes.json, only updates that same file,
// and everything else that would change Google Drive is refused before it leaves the Mac.
const assert = require('assert');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { GDrive, WRITE_SCOPE, SCOPE } = require('../src/main/gdrive');
const { RemoteSync, SyncSet } = require('../src/main/sync');
const { ThemeStore } = require('../src/main/themes');

function fakeGoogle() {
  const files = new Map(); // id -> { name, parents, appProperties, content }
  files.set('PIC', { name: 'chart.png', parents: ['root'], appProperties: {}, content: 'PNG' }); // a user's picture
  const writes = [];
  let n = 0;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const u = new URL(req.url, 'http://x');
      const json = (code, o) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(o));
      };
      if (req.method === 'POST' && u.pathname === '/token') return json(200, { access_token: 'AT9', expires_in: 3600 });
      if (req.method !== 'GET') writes.push(req.method + ' ' + u.pathname);
      let m;
      if (req.method === 'GET' && u.pathname === '/drive/v3/files') {
        const q = u.searchParams.get('q') || '';
        const kind = /value='(\w+)'/.exec(q);
        const out = [...files.entries()].filter(([, f]) => kind && f.appProperties.smartag === kind[1]).map(([id, f]) => ({ id, parents: f.parents, modifiedTime: f.mt }));
        out.sort((a, b) => b.modifiedTime - a.modifiedTime);
        return json(200, { files: out });
      }
      if (req.method === 'GET' && (m = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/))) {
        const f = files.get(decodeURIComponent(m[1]));
        if (!f) return json(404, { error: { message: 'not found' } });
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(f.content);
      }
      if (req.method === 'POST' && u.pathname === '/drive/v3/files') {
        const meta = JSON.parse(body);
        const id = 'F' + ++n;
        files.set(id, { name: meta.name, parents: ['root'], appProperties: meta.appProperties || {}, content: '', mt: Date.now() + n });
        return json(200, { id });
      }
      if (req.method === 'POST' && u.pathname === '/upload/drive/v3/files') {
        const b = /boundary=(\S+)/.exec(req.headers['content-type'])[1];
        const parts = body.split('--' + b).slice(1, 3).map((p) => p.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, ''));
        const meta = JSON.parse(parts[0]);
        const id = 'T' + ++n;
        files.set(id, { name: meta.name, parents: meta.parents, appProperties: meta.appProperties || {}, content: parts[1], mt: Date.now() + n });
        return json(200, { id });
      }
      if (req.method === 'PATCH' && (m = u.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/))) {
        const f = files.get(decodeURIComponent(m[1]));
        if (!f) return json(404, { error: { message: 'not found' } });
        f.content = body;
        f.mt = Date.now() + ++n;
        return json(200, { id: m[1] });
      }
      json(400, { error: { message: 'unexpected ' + req.method + ' ' + u.pathname } });
    });
  });
  return { server, files, writes };
}

(async () => {
  const G = fakeGoogle();
  await new Promise((r) => G.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${G.server.address().port}`;
  const mk = (scope) =>
    new GDrive({ clientId: 'x.apps.googleusercontent.com', tokens: { access_token: 'AT1', refresh_token: 'RT1', expiry: Date.now() + 3e6, scope }, apiBase: base, tokenUrl: base + '/token' });

  // read-only sign-in: cannot write at all
  const ro = mk(SCOPE);
  assert.strictEqual(ro.canWrite(), false);
  await assert.rejects(ro.saveThemesFile(null, '{}'), /sign in to Google again/i);
  assert.deepStrictEqual(G.writes, []);

  const g = mk(SCOPE + ' ' + WRITE_SCOPE);
  assert.strictEqual(g.canWrite(), true);

  // the lock: nothing else that changes Google Drive gets out
  const H = { 'content-type': 'application/json' };
  await assert.rejects(g._send(base + '/drive/v3/files/PIC', { method: 'DELETE', smartagWrite: true }), /Blocked/);
  await assert.rejects(g._send(base + '/upload/drive/v3/files/PIC?uploadType=media', { method: 'PATCH', body: 'x', smartagWrite: true }), /Blocked/, 'cannot overwrite a picture');
  await assert.rejects(g._send(base + '/drive/v3/files/PIC', { method: 'PATCH', headers: H, body: '{"name":"x"}', smartagWrite: true }), /Blocked/, 'cannot rename');
  await assert.rejects(g._send(base + '/drive/v3/files?fields=id', { method: 'POST', headers: H, body: '{"name":"Other","mimeType":"application/vnd.google-apps.folder"}', smartagWrite: true }), /Blocked/);
  await assert.rejects(g._send(base + '/drive/v3/files?fields=id', { method: 'POST', headers: H, body: JSON.stringify({ name: 'SmarTag', mimeType: 'application/vnd.google-apps.folder', parents: ['PIC'] }), smartagWrite: true }), /Blocked/, 'no extra fields');
  await assert.rejects(g._send(base + '/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: '{"name":"evil.png"}', smartagWrite: true }), /Blocked/);
  await assert.rejects(g._send(base + '/drive/v3/files?x', { method: 'POST', body: JSON.stringify({ name: 'SmarTag', mimeType: 'application/vnd.google-apps.folder' }) }), /Blocked/, 'only through the app’s own save');
  assert.deepStrictEqual(G.writes, [], 'nothing reached Google');

  // sync: first save makes the folder + the file, then only updates that file
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsync-'));
  const store = new ThemeStore({ file: path.join(dir, 'themes.json'), backupDir: path.join(dir, 'b') }).load();
  store.data.themes = [{ id: 1, name: "PSP", color: "#f5b942" }];
  store.data.updatedAt = 1000;
  let info = null;
  const gs = new RemoteSync({ kd: g, store, folderId: null, label: 'Google Drive', getFileInfo: () => info, setFileInfo: (fi) => (info = fi), delayMs: 20 });
  assert.strictEqual(await gs.start(), 'uploaded');
  assert.strictEqual(gs.status.text, 'Themes saved in Google Drive');
  assert.deepStrictEqual(G.writes, ['POST /drive/v3/files', 'POST /upload/drive/v3/files']);
  const t = G.files.get(info.id);
  assert.strictEqual(t.name, '_SmarTag-themes.json');
  assert.deepStrictEqual(t.parents, ['F1'], 'inside My Drive / SmarTag');
  assert.strictEqual(JSON.parse(t.content).themes[0].name, 'PSP');

  const set = new SyncSet(null, gs);
  store.onChange = () => set.schedule();
  store.data.themes.push({ id: 2, name: 'SMT', color: '#5b9cf5' });
  store.data.updatedAt = 2000;
  store.onChange();
  await new Promise((r) => setTimeout(r, 80));
  await set.flush();
  assert.deepStrictEqual(G.writes.slice(2), ['PATCH /upload/drive/v3/files/' + info.id], 'updates the same file');
  assert.strictEqual(JSON.parse(G.files.get(info.id).content).themes.length, 2);
  assert.strictEqual(G.files.get('PIC').content, 'PNG', 'picture untouched');

  // another Mac: finds the file by itself and loads the newer themes
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gsync2-'));
  const store2 = new ThemeStore({ file: path.join(dir2, 'themes.json'), backupDir: path.join(dir2, 'b') }).load();
  let info2 = null;
  const g2 = mk(SCOPE + ' ' + WRITE_SCOPE);
  const gs2 = new RemoteSync({ kd: g2, store: store2, folderId: null, label: 'Google Drive', getFileInfo: () => info2, setFileInfo: (fi) => (info2 = fi) });
  assert.strictEqual(await gs2.start(), 'downloaded');
  assert.strictEqual(info2.id, info.id);
  assert.strictEqual(store2.data.themes.length, 2);
  assert.strictEqual(G.writes.length, 3, 'loading did not write');

  // the remembered file was deleted in Google Drive: a fresh one is made, nothing else touched
  G.files.delete(info.id);
  await g.saveThemesFile(null, '{"updatedAt":3}', info).then((r) => (info = r));
  assert.notStrictEqual(info.id, undefined);
  assert.ok(G.writes.every((w) => /^(POST \/drive\/v3\/files|POST \/upload\/drive\/v3\/files|PATCH \/upload\/drive\/v3\/files\/T\d+)$/.test(w)), G.writes.join(', '));

  G.server.close();
  console.log('google save tests passed — ' + G.writes.length + ' writes, all to SmarTag’s own folder/file');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
