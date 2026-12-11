// Minimal in-memory stand-ins for the Google services Code.gs uses, so the script's
// logic can be tested without a Google account. (A real-sheet check is done separately.)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => fs.readFileSync(path.join(here, '..', f), 'utf8');

class FakeRange {
  constructor(sheet, row, col, nrows, ncols) { Object.assign(this, { sheet, row, col, nrows, ncols }); }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nrows; r++) {
      const line = [];
      for (let c = 0; c < this.ncols; c++) line.push(this.sheet.cell(this.row + r, this.col + c));
      out.push(line);
    }
    return out;
  }
  setValues(values) {
    // Real Sheets throws when the data's shape differs from the target range.
    if (values.length !== this.nrows || values.some((line) => line.length !== this.ncols)) {
      throw new Error(`Data shape ${values.length}x${values[0]?.length} does not match range ${this.nrows}x${this.ncols}`);
    }
    values.forEach((line, r) => line.forEach((v, c) => this.sheet.setCell(this.row + r, this.col + c, v)));
    return this;
  }
  setNumberFormat(fmt) {
    for (let r = 0; r < this.nrows; r++) for (let c = 0; c < this.ncols; c++) this.sheet.formats.set(`${this.row + r},${this.col + c}`, fmt);
    return this;
  }
  setNumberFormats(grid) {
    if (grid.length !== this.nrows || grid.some((line) => line.length !== this.ncols)) {
      throw new Error('Format grid shape does not match range');
    }
    grid.forEach((line, r) => line.forEach((f, c) => this.sheet.formats.set(`${this.row + r},${this.col + c}`, f)));
    return this;
  }
  setFontWeight() { return this; }
  protect() { return { setWarningOnly() { return this; } }; }
}

export class FakeSheet {
  constructor(name, maxRows = 1000) {
    this.name = name; this.maxRows = maxRows; this.cells = new Map(); this.formats = new Map(); this.frozen = 0;
  }
  getName() { return this.name; }
  cell(r, c) { const v = this.cells.get(`${r},${c}`); return v === undefined ? '' : v; }
  setCell(r, c, v) {
    if (r > this.maxRows) throw new Error('range outside sheet dimensions');
    this.cells.set(`${r},${c}`, v);
  }
  getLastRow() { let m = 0; for (const k of this.cells.keys()) { const [r, c] = k.split(',').map(Number); if (this.cells.get(k) !== '' && r > m) m = r; } return m; }
  getLastColumn() { let m = 0; for (const k of this.cells.keys()) { const [, c] = k.split(',').map(Number); if (this.cells.get(k) !== '' && c > m) m = c; } return m; }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_after, n) { this.maxRows += n; }
  getRange(r, c, nr = 1, nc = 1) { return new FakeRange(this, r, c, nr, nc); }
  setFrozenRows(n) { this.frozen = n; }
  clear() { this.cells.clear(); this.formats.clear(); }
  rowValues(r, ncols) { return Array.from({ length: ncols }, (_, i) => this.cell(r, i + 1)); }
  /** Rows below the header as arrays. */
  dataRows(ncols) { const out = []; for (let r = 2; r <= this.getLastRow(); r++) out.push(this.rowValues(r, ncols)); return out; }
}

class FakeSpreadsheet {
  constructor() { this.sheets = new Map(); }
  getSheetByName(n) { return this.sheets.get(n) || null; }
  insertSheet(n) { const s = new FakeSheet(n); this.sheets.set(n, s); return s; }
}

export function loadScript({ lockFails = false } = {}) {
  const ss = new FakeSpreadsheet();
  const props = new Map();
  const cache = new Map();
  const logs = [];
  let lockHeld = false;

  const sandbox = {
    console,
    Logger: { log: (m) => logs.push(String(m)) },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => props.set(k, String(v)),
        deleteProperty: (k) => props.delete(k),
        getProperties: () => Object.fromEntries(props),
      }),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => (cache.has(k) ? cache.get(k) : null), put: (k, v) => cache.set(k, String(v)) }) },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { if (lockFails) throw new Error('Could not obtain lock'); lockHeld = true; },
        releaseLock: () => { lockHeld = false; },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; }, getContent() { return text; } }),
    },
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(read('Schema.gs') + '\n' + read('Code.gs'), ctx, { filename: 'apps-script' });

  const parse = (out) => JSON.parse(out.getContent());
  return {
    ctx, ss, props, cache, logs,
    get lockHeld() { return lockHeld; },
    post: (body) => parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } })),
    get: (params) => parse(ctx.doGet({ parameter: params })),
    setClock: (iso) => { ctx.now_ = () => new Date(iso); },
    setup: () => ctx.setup(),
    sheet: (name) => ss.getSheetByName(name),
    schema: JSON.parse(JSON.stringify(ctx.SCHEMA)),
  };
}
