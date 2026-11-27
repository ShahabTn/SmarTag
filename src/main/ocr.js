// Reading the text in pictures (on this Mac only) and suggesting themes from it.
// Nothing is written to kDrive and no picture is changed: the text is kept in a file on this Mac.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { findHits, textHas, candidateWords, persianSpelling } = require('./textnorm');

const MAX_TEXT = 6000; // letters kept per picture

// ----- what was read, kept on this Mac -----
class OcrStore {
  constructor(file) {
    this.file = file;
    this.data = { v: 1, items: {}, no: {} }; // items[id] = { t: text, at }, no[id] = [themeIds you dismissed]
    this._timer = null;
  }

  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (d && d.items && typeof d.items === 'object') this.data = { v: 1, items: d.items, no: d.no && typeof d.no === 'object' ? d.no : {} };
    } catch (e) {
      /* nothing read yet */
    }
    return this;
  }

  has(id) {
    return !!this.data.items[id];
  }

  text(id) {
    const x = this.data.items[id];
    return x ? x.t : '';
  }

  set(id, text) {
    this.data.items[id] = { t: String(text || '').slice(0, MAX_TEXT), at: Date.now() };
    this._later();
  }

  dismiss(id, themeId) {
    const l = this.data.no[id] || (this.data.no[id] = []);
    if (l.indexOf(themeId) < 0) l.push(themeId);
    this._later();
  }

  dismissed(id) {
    return this.data.no[id] || [];
  }

  ids() {
    return Object.keys(this.data.items);
  }

  count() {
    return this.ids().length;
  }

  clear() {
    this.data = { v: 1, items: {}, no: {} };
    this.flush();
  }

  _later() {
    clearTimeout(this._timer);
    this._timer = setTimeout(() => this.flush(), 1500);
  }

  flush() {
    clearTimeout(this._timer);
    this._timer = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    } catch (e) {
      /* the text can always be read again */
    }
  }
}

// ----- engines: a picture goes in, text comes out -----

// the Tesseract program, when it is installed on this Mac (e.g. brew install tesseract tesseract-lang)
class CliEngine {
  constructor(bin, langs) {
    this.bin = bin;
    this.langs = langs;
    this.label = `Tesseract on this Mac (${langs})`;
  }

  static async detect(extraPaths) {
    const cands = (extraPaths || []).concat(['tesseract', '/opt/homebrew/bin/tesseract', '/usr/local/bin/tesseract']);
    for (const bin of cands) {
      const out = await new Promise((resolve) => {
        let s = '';
        let p;
        try {
          p = spawn(bin, ['--list-langs']);
        } catch (e) {
          return resolve(null);
        }
        p.stdout.on('data', (d) => (s += d));
        p.stderr.on('data', (d) => (s += d));
        p.on('error', () => resolve(null));
        p.on('close', (code) => resolve(code === 0 ? s : null));
      });
      if (!out) continue;
      const have = new Set(out.split(/\s+/));
      const langs = have.has('fas') ? (have.has('eng') ? 'fas+eng' : 'fas') : have.has('ara') ? (have.has('eng') ? 'ara+eng' : 'ara') : 'eng';
      return new CliEngine(bin, langs);
    }
    return null;
  }

  recognize(buf) {
    return new Promise((resolve, reject) => {
      const p = spawn(this.bin, ['stdin', 'stdout', '-l', this.langs, '--psm', '11']);
      let out = '';
      let err = '';
      const t = setTimeout(() => {
        p.kill();
        reject(new Error('Reading took too long.'));
      }, 90000);
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (err += d));
      p.on('error', (e) => {
        clearTimeout(t);
        reject(e);
      });
      p.on('close', (code) => {
        clearTimeout(t);
        if (code === 0 || out.trim()) resolve(out);
        else reject(new Error(err.trim().split('\n').pop() || 'Tesseract failed'));
      });
      p.stdin.on('error', () => {});
      p.stdin.end(buf);
    });
  }

  async close() {}
}

// tesseract.js (comes with the app); loads the Persian language file the first time (needs internet once)
class JsEngine {
  constructor(cacheDir) {
    this.cacheDir = cacheDir;
    this.label = 'Built-in Tesseract (Persian + English)';
    this.worker = null;
  }

  static available() {
    try {
      require.resolve('tesseract.js');
      return true;
    } catch (e) {
      return false;
    }
  }

  async _init() {
    if (this.worker) return this.worker;
    const { createWorker } = require('tesseract.js');
    const un = (p) => p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    const opts = { cachePath: this.cacheDir, logger: () => {}, errorHandler: (e) => { this.lastError = e; } };
    try {
      opts.workerPath = un(require.resolve('tesseract.js/src/worker-script/node/index.js'));
      opts.corePath = un(path.dirname(require.resolve('tesseract.js-core/package.json')));
    } catch (e) {
      delete opts.workerPath;
      delete opts.corePath;
    }
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.worker = await createWorker(['fas', 'eng'], 1, opts);
    // charts are labels scattered over a picture, not a page of text
    await this.worker.setParameters({ tessedit_pageseg_mode: '11' }).catch(() => {});
    return this.worker;
  }

  async recognize(buf) {
    const w = await this._init();
    const r = await w.recognize(buf);
    return (r && r.data && r.data.text) || '';
  }

  async close() {
    if (this.worker) await this.worker.terminate().catch(() => {});
    this.worker = null;
  }
}

// ----- the reader: a queue of pictures, one at a time -----
class OcrManager {
  // store: OcrStore · getImage(id) -> Buffer · getWords() -> [{themeId,word,n}] · onUpdate(payload)
  constructor({ store, getImage, getThemes, onUpdate, makeEngine, isBusy }) {
    this.isBusy = isBusy || (() => false);
    this.starting = false;
    this.store = store;
    this.getImage = getImage;
    this.getThemes = getThemes;
    this.onUpdate = onUpdate || (() => {});
    this.makeEngine = makeEngine;
    this.engine = null;
    this.error = '';
    this.queue = [];
    this.queued = new Set();
    this.running = false;
    this.done = 0;
    this.total = 0;
    this.failed = 0;
    this._push = null;
  }

  // the dictionary: theme names, the words you added, and a Persian spelling guess for abbreviations
  words() {
    const out = [];
    for (const t of this.getThemes()) {
      out.push({ themeId: t.id, word: t.name, n: 1 });
      const guess = (t.noSpell ? "" : persianSpelling(t.name));
      if (guess) out.push({ themeId: t.id, word: guess, n: 1 });
      for (const w of t.words || []) out.push({ themeId: t.id, word: w.w, n: w.n === 2 ? 2 : 1 });
    }
    return out;
  }

  // suggestions for one picture, without the themes you dismissed
  suggest(id, words) {
    const text = this.store.text(id);
    if (!text) return [];
    const no = this.store.dismissed(id);
    return findHits(text, words || this.words()).filter((h) => no.indexOf(h.themeId) < 0);
  }

  allSuggestions() {
    const words = this.words();
    const out = {};
    for (const id of this.store.ids()) {
      const s = this.suggest(id, words);
      if (s.length) out[id] = s.map((h) => ({ themeId: h.themeId, hits: h.hits }));
    }
    return out;
  }

  search(q) {
    if (String(q || '').trim().length < 2) return []; // an empty box finds nothing, not everything
    return this.store.ids().filter((id) => textHas(this.store.text(id), q));
  }

  candidates(id, limit) {
    const known = this.words().map((w) => w.word);
    return candidateWords(this.store.text(id), known, limit);
  }

  status() {
    return { running: this.running, starting: this.starting, left: this.queue.length + (this.running ? 1 : 0), done: this.done, total: this.total, failed: this.failed, engine: this.engine ? this.engine.label : '', error: this.error, count: this.store.count() };
  }

  enqueue(ids, first) {
    const fresh = [];
    for (const id of ids) {
      if (this.store.has(id) || this.queued.has(id)) continue;
      this.queued.add(id);
      fresh.push(id);
    }
    if (!fresh.length) return;
    if (first) this.queue.unshift(...fresh);
    else this.queue.push(...fresh);
    this.total += fresh.length;
    this._go();
  }

  cancel() {
    this.queue = [];
    this.queued.clear();
    this.total = this.done = this.failed = 0;
    this._notify(true);
  }

  async ensureEngine() {
    if (this.engine) return this.engine;
    this.starting = true;
    this._notify(true);
    try {
      this.engine = await this.makeEngine();
    } finally {
      this.starting = false;
    }
    if (!this.engine) throw new Error('No text reader is available. Install it once with: brew install tesseract tesseract-lang');
    return this.engine;
  }

  // read one picture right now (also when it was read before)
  async readNow(id) {
    const eng = await this.ensureEngine();
    const text = await eng.recognize(await this.getImage(id));
    this.store.set(id, text);
    this._notify(false, id);
    return text;
  }

  async _go() {
    if (this.running) return;
    this.running = true;
    this.error = '';
    try {
      await this.ensureEngine();
    } catch (e) {
      this.error = e.message;
      this.queue = [];
      this.queued.clear();
      this.running = false;
      this.total = this.done = 0;
      return this._notify(true);
    }
    while (this.queue.length) {
      // the app comes first: wait while pictures are being loaded for the window
      let waited = 0;
      while (this.isBusy() && waited < 60000) {
        await new Promise((r) => setTimeout(r, 300));
        waited += 300;
      }
      if (!this.queue.length) break;
      const id = this.queue.shift();
      try {
        const buf = await this.getImage(id);
        const text = await Promise.race([
          this.engine.recognize(buf),
          new Promise((_, rej) => setTimeout(() => rej(new Error('Reading this picture took too long.')), 120000)),
        ]);
        this.store.set(id, text);
      } catch (e) {
        this.failed++;
        this.error = e.message;
      }
      this.queued.delete(id);
      this.done++;
      this._notify(false, id);
    }
    this.running = false;
    this.total = this.done = 0;
    this.failed = 0;
    this.store.flush();
    this._notify(true);
  }

  // tell the window; at most about 2 times a second while reading (always right away when finished)
  _notify(now, id) {
    if (!this._pendingIds) this._pendingIds = new Set();
    if (id) this._pendingIds.add(id);
    const send = () => {
      clearTimeout(this._push);
      this._push = null;
      const ids = [...this._pendingIds];
      this._pendingIds.clear();
      const words = this.words();
      const sugg = {};
      for (const i of ids) sugg[i] = this.suggest(i, words).map((h) => ({ themeId: h.themeId, hits: h.hits }));
      this.onUpdate({ status: this.status(), sugg });
    };
    if (now) return send();
    if (!this._push) this._push = setTimeout(send, 400);
  }

  async close() {
    if (this.engine && this.engine.close) await this.engine.close();
  }
}

module.exports = { OcrStore, OcrManager, CliEngine, JsEngine };
