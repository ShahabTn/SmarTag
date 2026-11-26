// A tiny fake kDrive API used only for tests (shapes follow developer.infomaniak.com).
const http = require('http');

function makeFake(opts = {}) {
  const pageSize = opts.pageSize || 2; // tiny pages by default, to test paging
  const files = new Map();
  const add = (id, parent, name, type, extra = {}) =>
    files.set(id, Object.assign({ id, parent_id: parent, name, type, mime_type: type === 'dir' ? '' : 'image/png', last_modified_at: 1000, has_thumbnail: true, cats: [] }, extra));
  add(1, 0, 'root', 'dir');
  add(100, 1, '01_Pictures (1-30)', 'dir');
  add(201, 100, '01_260103', 'dir');
  add(202, 100, '02_260105', 'dir');
  add(203, 100, '06_260227', 'dir');
  for (let i = 1; i <= 5; i++) add(300 + i, 201, `01${String(i).padStart(2, '0')}.png`, 'file');
  for (let i = 1; i <= 3; i++) add(310 + i, 202, `02${String(i).padStart(2, '0')}.png`, 'file');
  add(320, 202, 'notes.txt', 'file', { mime_type: 'text/plain' });
  add(321, 202, 'lesson.mp4', 'file', { mime_type: 'video/mp4', content: '0123456789' });
  add(600, 1, '02_Videos', 'dir');
  add(601, 600, 'Lesson 01.mov', 'file', { mime_type: 'video/quicktime', content: 'MOVDATA' });
  add(330, 203, '0601.png', 'file');
  add(331, 203, 'extra', 'dir');
  add(332, 331, '0602.jpg', 'file', { mime_type: 'image/jpeg' });
  if (opts.build) opts.build(add); // stress tests: add a big library
  const kidsOf = new Map(); // parent id -> children (rebuilt when files change)
  let kidsSize = -1;
  const children = (pid) => {
    if (kidsSize !== files.size) {
      kidsOf.clear();
      for (const f of files.values()) (kidsOf.get(f.parent_id) || kidsOf.set(f.parent_id, []).get(f.parent_id)).push(f);
      kidsSize = files.size;
    }
    return kidsOf.get(pid) || [];
  };
  const cats = new Map([[1, { id: 1, name: 'Invoices', color: '#ff0000', is_predefined: true }]]);
  let nextCat = 10;
  let thumb429 = true;
  const log = [];

  const ok = (res, data, extra = {}) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(Object.assign({ result: 'success', data }, extra)));
  };
  const fail = (res, status, code) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ result: 'error', error: { code, description: code } }));
  };
  const out = (f) => ({ id: f.id, name: f.name, type: f.type, mime_type: f.mime_type, last_modified_at: f.last_modified_at, has_thumbnail: f.has_thumbnail, size: f.size || 0, categories: f.cats.map((c) => ({ category_id: c, user_id: 1 })) });

  const server = http.createServer((req, res) => {
    let body = '';
    let rawBody = '';
    req.on('data', (c) => {
      body += c;
      rawBody += c.toString('binary');
    });
    req.on('end', () => {
      const u = new URL(req.url, 'http://x');
      log.push(req.method + ' ' + u.pathname + u.search);
      if (req.headers.authorization !== 'Bearer TOKEN') return fail(res, 401, 'not_authorized');
      let json = {};
      try {
        json = body && req.headers['content-type'] === 'application/json' ? JSON.parse(body) : {};
      } catch (e) {
        json = {};
      }
      let m;
      if (req.method === 'GET' && u.pathname === '/2/drive/init') return ok(res, { drives: [{ id: 7, name: 'Shahab kDrive' }] });
      if (req.method === 'GET' && (m = u.pathname.match(/^\/2\/drive\/7$/))) return ok(res, { id: 7, name: 'Shahab kDrive' });
      if (req.method === 'GET' && (m = u.pathname.match(/^\/3\/drive\/7\/files\/(\d+)\/files$/))) {
        const pid = +m[1];
        let kids = opts.build ? children(pid) : [...files.values()].filter((f) => f.parent_id === pid);
        if (u.searchParams.get('type[]') === 'dir') kids = kids.filter((f) => f.type === 'dir');
        const start = +(u.searchParams.get('cursor') || 0);
        const size = Math.min(pageSize, Number(u.searchParams.get('limit')) || pageSize);
        const page = kids.slice(start, start + size);
        const more = start + size < kids.length;
        return ok(res, page.map(out), { has_more: more, cursor: more ? String(start + size) : null });
      }
      if (req.method === 'GET' && (m = u.pathname.match(/^\/3\/drive\/7\/files\/(\d+)$/))) {
        const f = files.get(+m[1]);
        if (!f) return fail(res, 404, 'object_not_found');
        const names = [];
        for (let x = f; x && x.id !== 1; x = files.get(x.parent_id)) names.unshift(x.name);
        return ok(res, Object.assign(out(f), { path: '/' + names.join('/') }));
      }
      if (req.method === 'GET' && u.pathname === '/2/drive/7/categories') return ok(res, [...cats.values()]);
      if (req.method === 'POST' && u.pathname === '/2/drive/7/categories') {
        const c = { id: nextCat++, name: json.name, color: json.color, is_predefined: false };
        cats.set(c.id, c);
        return ok(res, c);
      }
      if ((m = u.pathname.match(/^\/2\/drive\/7\/categories\/(\d+)$/))) {
        const c = cats.get(+m[1]);
        if (!c) return fail(res, 404, 'not_found');
        if (req.method === 'PUT') { Object.assign(c, json); return ok(res, true); }
        if (req.method === 'DELETE') { cats.delete(c.id); files.forEach((f) => (f.cats = f.cats.filter((x) => x !== c.id))); return ok(res, true); }
      }
      if ((m = u.pathname.match(/^\/2\/drive\/7\/files\/categories\/(\d+)$/))) {
        const cid = +m[1];
        (json.file_ids || []).forEach((id) => {
          const f = files.get(id);
          if (!f) return;
          if (req.method === 'POST' && !f.cats.includes(cid)) f.cats.push(cid);
          if (req.method === 'DELETE') f.cats = f.cats.filter((x) => x !== cid);
        });
        return ok(res, true);
      }
      if (req.method === 'POST' && u.pathname === '/3/drive/7/upload') {
        const dir = +u.searchParams.get('directory_id');
        const name = u.searchParams.get('file_name');
        const conflict = u.searchParams.get('conflict');
        let f = [...files.values()].find((x) => x.parent_id === dir && x.name === name);
        if (f && conflict === 'version') {
          f.versions = (f.versions || 0) + 1;
        } else {
          const id = 900 + files.size;
          f = { id, parent_id: dir, name, type: 'file', mime_type: 'application/json', last_modified_at: Date.now(), has_thumbnail: false, cats: [] };
          files.set(id, f);
        }
        f.content = Buffer.from(rawBody, 'binary').toString('utf8');
        f.last_modified_at = Date.now();
        return ok(res, { id: f.id, name: f.name });
      }
      if (req.method === 'GET' && (m = u.pathname.match(/^\/2\/drive\/7\/files\/(\d+)\/download$/))) {
        const f = files.get(+m[1]);
        if (!f || f.content === undefined) return fail(res, 404, 'object_not_found');
        const range = req.headers.range && /bytes=(\d+)-(\d*)/.exec(req.headers.range);
        if (range) {
          const a = +range[1];
          const b = range[2] ? +range[2] : f.content.length - 1;
          res.writeHead(206, { 'content-type': f.mime_type || 'application/octet-stream', 'content-range': `bytes ${a}-${b}/${f.content.length}`, 'accept-ranges': 'bytes' });
          return res.end(f.content.slice(a, b + 1));
        }
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        return res.end(f.content);
      }
      if (req.method === 'GET' && u.pathname === '/3/drive/7/files/search') {
        const q = u.searchParams.get('query');
        const hits = [...files.values()].filter((f) => f.name.includes(q));
        return ok(res, hits.map((f) => Object.assign(out(f), { parent_id: f.parent_id })));
      }
      if (req.method === 'GET' && (m = u.pathname.match(/^\/2\/drive\/7\/files\/(\d+)\/(thumbnail|preview)$/))) {
        if (thumb429 && m[2] === 'thumbnail') {
          thumb429 = false;
          res.writeHead(429, { 'retry-after': '1' });
          return res.end('{}');
        }
        res.writeHead(200, { 'content-type': 'image/png' });
        return res.end(Buffer.from(m[2] + ':' + m[1]));
      }
      fail(res, 404, 'no_route');
    });
  });
  return { server, files, cats, log, add };
}

module.exports = { makeFake };
