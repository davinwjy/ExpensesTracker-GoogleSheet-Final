import { Account, Transaction, Investment, CategoryBudget } from '../types';
import { getLocalDateString } from './formatters';
import { normalizeCategoryName } from './reconcile';
import { normalizeCurrency } from './currency';
import { RECEIPT_PROMPT_TEMPLATE, RECEIPT_SCAN_MODELS, DEFAULT_EXPENSE_CATEGORIES, buildReceiptResponseSchema } from './receiptPrompt';

export const APPS_SCRIPT_URL_STORAGE_KEY = 'wealthtrack_apps_script_url';

export const APPS_SCRIPT_TEMPLATE_CODE = `/**
 * WealthTrack Pro - Google Apps Script Backend Sync Engine (anti-duplikat + cepat)
 *
 * Dibangun di atas versi anti-duplikat sebelumnya (LockService, upsert berbasis ID,
 * UUID di server, ID selalu teks, dedup saat baca). Yang berubah adalah KECEPATAN:
 *
 * 1. Pembacaan (readAll) TIDAK memakai kunci lagi. Hanya permintaan tulis yang
 *    diantre, jadi membaca tidak lagi menunggu menulis dan sebaliknya.
 * 2. ensureTabs tidak dijalankan di setiap permintaan. Hasilnya diingat 6 jam
 *    (CacheService) dan dijalankan ulang otomatis kalau sebuah tab hilang.
 * 3. Tidak ada setNumberFormat per baris baru. Format teks hanya dipasang kalau
 *    ID-nya berupa angka (ID normal seperti tx_... tidak membutuhkannya).
 * 4. Aksi baru "batch": banyak operasi (create/update/delete) dalam SATU permintaan,
 *    satu kunci, satu pembacaan kolom ID per tab, satu penulisan untuk semua baris
 *    baru, dan satu flush. Aplikasi memakainya otomatis; kalau skrip ini belum
 *    diperbarui, aplikasi kembali ke mode satu per satu.
 * 5. readAll membaca setiap tab dengan satu panggilan (getDataRange).
 * 6. removeAllDuplicates() tersedia (jalankan manual sekali dari editor).
 * 7. Aksi "scanReceipt": Scan Bill memakai AI Gemini. API key disimpan di sini,
 *    tidak di aplikasi. Cara mengaktifkan:
 *      - Buat API key gratis di https://aistudio.google.com/apikey
 *      - Di editor Apps Script: Project Settings (ikon roda gigi) ->
 *        Script Properties -> Add script property
 *        Property: GEMINI_API_KEY   Value: <API key Anda>
 *      - Model default: gemini-3.5-flash-lite (cadangan gemini-3.1-flash-lite),
 *        thinking "minimal", output JSON ketat (Structured Output).
 *      - (Opsional) Property GEMINI_MODEL untuk memakai model lain,
 *        misalnya gemini-3.8-flash (lebih teliti, tetapi lebih lambat).
 *      - Jalankan fungsi testGeminiKey() sekali dari editor untuk mengecek
 *        key dan memberi izin akses internet (UrlFetchApp).
 *    Tanpa key, aplikasi tetap bisa scan memakai OCR di perangkat (kurang akurat).
 *
 * MEMPERBARUI SKRIP YANG SUDAH TERPASANG (URL tetap sama):
 *   a. Paste kode ini menimpa kode lama, lalu klik "Save".
 *   b. Deploy -> Manage deployments -> ikon pensil (Edit).
 *   c. Version: "New version", lalu "Deploy".
 */

const SHEET_TABS = {
  EXPENSES: 'Expenses',
  ACCOUNTS: 'Accounts',
  INVESTMENTS: 'Investments',
  BUDGETS: 'Budgets'
};

const HEADERS = {
  Expenses: ['ID', 'Date', 'Amount', 'Category', 'Description', 'AccountID', 'Type', 'ToAccountID', 'ToInvestmentID', 'CreatedAt', 'UpdatedAt'],
  Accounts: ['ID', 'Name', 'Type', 'Balance', 'Currency', 'AccountNumber', 'CreditLimit', 'BillingDate', 'DueDate', 'CardNetwork', 'Last4Digits', 'CreatedAt', 'UpdatedAt'],
  Investments: ['ID', 'Name', 'Category', 'Units', 'AmountInvested', 'CurrentValue', 'Currency', 'CustomExchangeRate', 'Platform', 'Notes', 'CreatedAt', 'UpdatedAt'],
  Budgets: ['ID', 'Category', 'MonthlyLimit', 'Month', 'CreatedAt', 'UpdatedAt']
};

const LOCK_TIMEOUT_MS = 30000;
const TABS_READY_KEY = 'wt_tabs_ready_v2';
const TABS_READY_TTL_SECONDS = 21600; // 6 jam
const MAX_BATCH_OPS = 200;

// Hanya aksi tulis yang diantre dengan kunci. readAll tidak.
const WRITE_ACTIONS = {
  init: true,
  bulkUpload: true,
  create: true,
  append: true,
  update: true,
  'delete': true,
  batch: true
};

function doGet(e) {
  return handleRequest(e ? e.parameter : {});
}

function doPost(e) {
  let body = {};
  try {
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
  } catch (err) {
    return jsonOut({ success: false, error: 'Invalid JSON body' });
  }
  return handleRequest(body);
}

function handleRequest(params) {
  const action = params.action || 'readAll';
  const needsLock = WRITE_ACTIONS[action] === true;

  let lock = null;
  if (needsLock) {
    lock = LockService.getScriptLock();
    try {
      lock.waitLock(LOCK_TIMEOUT_MS);
    } catch (err) {
      return jsonOut({ success: false, retryable: true, error: 'Server is busy, try again.' });
    }
  }

  const result = { success: true };

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tabName = params.tabName || SHEET_TABS.EXPENSES;

    if (action === 'init') {
      ensureTabs(ss);
      Object.keys(HEADERS).forEach(function (name) {
        setIdColumnAsText(ss.getSheetByName(name));
      });
      markTabsReady();
      result.message = 'Structure initialized successfully.';

    } else if (action === 'readAll') {
      ensureTabsOnce(ss, false);
      result.data = {
        expenses: getTabData(ss, SHEET_TABS.EXPENSES),
        accounts: getTabData(ss, SHEET_TABS.ACCOUNTS),
        investments: getTabData(ss, SHEET_TABS.INVESTMENTS),
        budgets: getTabData(ss, SHEET_TABS.BUDGETS)
      };

    } else if (action === 'bulkUpload') {
      ensureTabsOnce(ss, true);
      if (params.data) {
        if (params.data.expenses) replaceSheetData(ss, SHEET_TABS.EXPENSES, HEADERS.Expenses, params.data.expenses);
        if (params.data.accounts) replaceSheetData(ss, SHEET_TABS.ACCOUNTS, HEADERS.Accounts, params.data.accounts);
        if (params.data.investments) replaceSheetData(ss, SHEET_TABS.INVESTMENTS, HEADERS.Investments, params.data.investments);
        if (params.data.budgets) replaceSheetData(ss, SHEET_TABS.BUDGETS, HEADERS.Budgets, params.data.budgets);
        result.message = 'Bulk upload completed successfully.';
      }

    } else if (action === 'batch') {
      ensureTabsOnce(ss, true);
      if (!Array.isArray(params.ops)) throw new Error('ops must be an array');
      if (params.ops.length > MAX_BATCH_OPS) throw new Error('Terlalu banyak operasi dalam satu batch (maks ' + MAX_BATCH_OPS + ')');
      // Hasil per operasi: yang gagal dilaporkan satu per satu, tidak menggagalkan yang lain.
      result.results = applyOperations(ss, params.ops);

    } else if (action === 'scanReceipt') {
      // Tidak menyentuh sheet, jadi tidak butuh kunci.
      result.result = scanReceiptWithGemini(params);

    } else if (action === 'create' || action === 'append' || action === 'update' || action === 'delete') {
      ensureTabsOnce(ss, true);
      const single = applyOperations(ss, [{
        action: action,
        tabName: tabName,
        id: params.id,
        values: params.values
      }])[0];
      if (!single.success) throw new Error(single.error);
      result.id = single.id;
      result.status = single.status;

    } else {
      throw new Error('Unknown action: ' + action);
    }

    // Dibutuhkan agar perubahan sudah tertulis sebelum kunci dilepas.
    if (needsLock) SpreadsheetApp.flush();
  } catch (err) {
    result.success = false;
    result.error = String(err && err.message ? err.message : err);
  } finally {
    if (lock) lock.releaseLock();
  }

  return jsonOut(result);
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function normalizeId(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

/** ID yang terlihat seperti angka rawan diubah Sheets (00123 -> 123, 1.7E+12). Hanya itu yang perlu format teks. */
function looksNumeric(id) {
  return /^[0-9.eE+\\-]+$/.test(id);
}

function setIdColumnAsText(sheet) {
  if (!sheet) return;
  sheet.getRange(1, 1, sheet.getMaxRows(), 1).setNumberFormat('@');
}

function markTabsReady() {
  try {
    CacheService.getScriptCache().put(TABS_READY_KEY, '1', TABS_READY_TTL_SECONDS);
  } catch (err) { /* cache hanya optimasi */ }
}

function tabsAreReady() {
  try {
    return CacheService.getScriptCache().get(TABS_READY_KEY) === '1';
  } catch (err) {
    return false;
  }
}

/**
 * Menjamin 4 tab + header ada, tapi hanya sekali per 6 jam.
 * Kalau dipanggil dari jalur baca (tanpa kunci) dan perlu menulis, kunci diambil sebentar.
 */
function ensureTabsOnce(ss, alreadyLocked) {
  if (tabsAreReady()) return;
  if (alreadyLocked) {
    ensureTabs(ss);
    markTabsReady();
    return;
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(LOCK_TIMEOUT_MS);
  try {
    ensureTabs(ss);
    markTabsReady();
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function ensureTabs(ss) {
  Object.keys(HEADERS).forEach(function (tabName) {
    let sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
      setIdColumnAsText(sheet);
    }
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS[tabName]);
    }
  });
}

function getKnownSheet(ss, tabName) {
  if (!HEADERS[tabName]) throw new Error('Unknown tabName: ' + tabName);
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    // Tab dihapus setelah cache terisi: buat ulang lalu lanjut.
    ensureTabs(ss);
    markTabsReady();
    sheet = ss.getSheetByName(tabName);
  }
  return sheet;
}

function getTabData(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues(); // satu panggilan
  if (values.length <= 1) return [];
  const tz = ss.getSpreadsheetTimeZone();

  // Kalau masih ada duplikat lama di sheet, client hanya menerima satu per ID.
  const byId = {};
  const order = [];
  for (let r = 1; r < values.length; r++) {
    const row = values[r];
    const id = normalizeId(row[0]);
    if (!id) continue;
    const cleaned = row.map(function (cell) {
      if (cell instanceof Date) return Utilities.formatDate(cell, tz, 'yyyy-MM-dd');
      return cell === null || cell === undefined ? '' : String(cell);
    });
    cleaned[0] = id;
    if (!(id in byId)) order.push(id);
    byId[id] = cleaned; // baris paling bawah dianggap versi terbaru
  }
  return order.map(function (id) { return byId[id]; });
}

/**
 * Menjalankan banyak operasi create/update/delete dengan seminimal mungkin panggilan Sheets.
 * Mengembalikan array hasil sepanjang ops: { success, id, status } atau { success:false, error }.
 * Harus dipanggil saat kunci dipegang.
 */
function applyOperations(ss, ops) {
  const results = new Array(ops.length);
  const byTab = {};

  ops.forEach(function (op, idx) {
    const tab = (op && op.tabName) || SHEET_TABS.EXPENSES;
    if (!byTab[tab]) byTab[tab] = [];
    byTab[tab].push({ op: op || {}, idx: idx });
  });

  Object.keys(byTab).forEach(function (tabName) {
    let sheet;
    try {
      sheet = getKnownSheet(ss, tabName);
    } catch (err) {
      byTab[tabName].forEach(function (entry) {
        results[entry.idx] = { success: false, error: String(err && err.message ? err.message : err) };
      });
      return;
    }
    applyOperationsToSheet(sheet, byTab[tabName], results);
  });

  return results;
}

function applyOperationsToSheet(sheet, entries, results) {
  const lastRow = sheet.getLastRow();

  // Satu pembacaan kolom ID untuk seluruh batch pada tab ini.
  const idRows = {};
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      const id = normalizeId(ids[i][0]);
      if (!id) continue;
      if (!idRows[id]) idRows[id] = [];
      idRows[id].push(i + 2);
    }
  }

  const updates = [];        // { row, values }
  const creates = [];        // { id, values } (null kalau dibatalkan oleh delete di batch yang sama)
  const createIndex = {};    // id -> posisi di creates
  const rowsToDelete = {};   // nomor baris -> true

  entries.forEach(function (entry) {
    const op = entry.op;
    const kind = String(op.action || '').toLowerCase();
    try {
      if (kind === 'delete') {
        const delId = normalizeId(op.id);
        if (!delId) throw new Error('delete requires an id');
        if (createIndex[delId] !== undefined) {
          creates[createIndex[delId]] = null;
          delete createIndex[delId];
        }
        (idRows[delId] || []).forEach(function (r) { rowsToDelete[r] = true; });
        delete idRows[delId];
        results[entry.idx] = { success: true, id: delId, status: 'deleted' };

      } else if (kind === 'create' || kind === 'append' || kind === 'update') {
        if (!Array.isArray(op.values) || op.values.length === 0) {
          throw new Error('values must be an array');
        }
        const values = op.values.slice();
        let id = normalizeId(op.id) || normalizeId(values[0]);
        if (!id) {
          if (kind === 'update') throw new Error('update requires an id');
          id = Utilities.getUuid();
        }
        values[0] = id;

        let status;
        if (createIndex[id] !== undefined) {
          creates[createIndex[id]].values = values;
          status = 'updated';
        } else if (idRows[id] && idRows[id].length > 0) {
          updates.push({ row: idRows[id][0], values: values });
          // Duplikat lama untuk ID yang sama ikut dibuang.
          idRows[id].slice(1).forEach(function (r) { rowsToDelete[r] = true; });
          idRows[id] = [idRows[id][0]];
          status = 'updated';
        } else {
          createIndex[id] = creates.length;
          creates.push({ id: id, values: values });
          status = 'created';
        }
        results[entry.idx] = { success: true, id: id, status: status };

      } else {
        throw new Error('Unknown action: ' + kind);
      }
    } catch (err) {
      results[entry.idx] = { success: false, error: String(err && err.message ? err.message : err) };
    }
  });

  // 1) update baris yang sudah ada
  updates.forEach(function (u) {
    sheet.getRange(u.row, 1, 1, u.values.length).setValues([u.values]);
  });

  // 2) semua baris baru ditulis dalam SATU panggilan
  const liveCreates = creates.filter(function (c) { return c !== null; });
  if (liveCreates.length > 0) {
    let width = 0;
    liveCreates.forEach(function (c) { if (c.values.length > width) width = c.values.length; });
    const rows = liveCreates.map(function (c) {
      const r = c.values.slice();
      while (r.length < width) r.push('');
      return r;
    });
    const startRow = lastRow + 1;
    if (liveCreates.some(function (c) { return looksNumeric(c.id); })) {
      sheet.getRange(startRow, 1, rows.length, 1).setNumberFormat('@');
    }
    sheet.getRange(startRow, 1, rows.length, width).setValues(rows);
  }

  // 3) hapus baris dari bawah ke atas (nomor baris di atasnya tidak bergeser)
  Object.keys(rowsToDelete)
    .map(Number)
    .sort(function (a, b) { return b - a; })
    .forEach(function (r) { sheet.deleteRow(r); });
}

function replaceSheetData(ss, tabName, headers, rowArray) {
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) sheet = ss.insertSheet(tabName);

  // Buang baris tanpa ID dan baris ber-ID sama (yang terakhir menang).
  const byId = {};
  const order = [];
  (rowArray || []).forEach(function (row) {
    if (!Array.isArray(row)) return;
    const id = normalizeId(row[0]);
    if (!id) return;
    const fixed = headers.map(function (_, c) {
      return row[c] === undefined || row[c] === null ? '' : row[c];
    });
    fixed[0] = id;
    if (!(id in byId)) order.push(id);
    byId[id] = fixed;
  });
  const rows = order.map(function (id) { return byId[id]; });

  sheet.clearContents(); // clear() juga menghapus format teks kolom ID
  setIdColumnAsText(sheet);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

/**
 * Jalankan SEKALI secara manual (pilih fungsi ini di editor lalu klik Run)
 * untuk menghapus baris ganda (ID sama) di semua tab. Baris pertama dipertahankan.
 * Transaksi berbeda yang kebetulan isinya sama (ID berbeda) TIDAK disentuh.
 */
function removeAllDuplicates() {
  const lock = LockService.getScriptLock();
  lock.waitLock(LOCK_TIMEOUT_MS);
  let removed = 0;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    Object.keys(HEADERS).forEach(function (tabName) {
      const sheet = ss.getSheetByName(tabName);
      if (!sheet) return;
      const data = sheet.getDataRange().getValues();
      const seen = {};
      const toDelete = [];
      for (let i = 1; i < data.length; i++) {
        const id = normalizeId(data[i][0]);
        if (!id) continue;
        if (seen[id]) {
          toDelete.push(i + 1);
        } else {
          seen[id] = true;
        }
      }
      for (let d = toDelete.length - 1; d >= 0; d--) {
        sheet.deleteRow(toDelete[d]);
        removed++;
      }
    });
    Logger.log('Duplicate rows removed: ' + removed);
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
  return removed;
}

// Nama lama dari versi sebelumnya tetap berfungsi.
function removeDuplicateRows() {
  return removeAllDuplicates();
}

/* ------------------------------------------------------------------ */
/* AI Scan Bill (Gemini)                                               */
/* ------------------------------------------------------------------ */

const RECEIPT_PROMPT_TEMPLATE = ${JSON.stringify(RECEIPT_PROMPT_TEMPLATE)};
const RECEIPT_SCAN_MODELS = ${JSON.stringify(RECEIPT_SCAN_MODELS)};
const DEFAULT_EXPENSE_CATEGORIES = ${JSON.stringify(DEFAULT_EXPENSE_CATEGORIES)};
// Structured Output: Gemini hanya boleh menjawab JSON dengan field ini (enum kategori diisi per permintaan).
const RECEIPT_SCHEMA_TEMPLATE = ${JSON.stringify(buildReceiptResponseSchema(['Other Expense']))};
const MAX_RECEIPT_BASE64_LENGTH = 8000000; // kira-kira 6 MB gambar

function isIsoDate(value) {
  const parts = String(value || '').split('-');
  return parts.length === 3 && parts[0].length === 4 && parts[1].length === 2 && parts[2].length === 2 &&
    !isNaN(Number(parts[0])) && !isNaN(Number(parts[1])) && !isNaN(Number(parts[2]));
}

function receiptSchema(categories) {
  const schema = JSON.parse(JSON.stringify(RECEIPT_SCHEMA_TEMPLATE));
  schema.properties.category.enum = categories;
  return schema;
}

function callGemini(apiKey, model, body) {
  const res = UrlFetchApp.fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
    {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify(body),
      muteHttpExceptions: true
    }
  );
  let json = null;
  try { json = JSON.parse(res.getContentText()); } catch (e) { json = null; }
  return { code: res.getResponseCode(), json: json };
}

// 503/500/502/504 dari Gemini biasanya sementara (server penuh): coba lagi dengan jeda.
const GEMINI_RETRY_DELAYS_MS = [1500, 4000];

function callGeminiWithRetry(apiKey, model, body) {
  let res = callGemini(apiKey, model, body);
  for (let i = 0; i < GEMINI_RETRY_DELAYS_MS.length && res.code >= 500; i++) {
    Utilities.sleep(GEMINI_RETRY_DELAYS_MS[i]);
    res = callGemini(apiKey, model, body);
  }
  return res;
}

function scanReceiptWithGemini(params) {
  const props = PropertiesService.getScriptProperties();
  const apiKey = String(props.getProperty('GEMINI_API_KEY') || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set in the Apps Script Script Properties.');
  }

  let image = String(params.imageBase64 || '').trim();
  if (image.indexOf('data:') === 0 && image.indexOf(',') > 0) {
    image = image.slice(image.indexOf(',') + 1);
  }
  if (!image) throw new Error('Receipt image is empty.');
  if (image.length > MAX_RECEIPT_BASE64_LENGTH) throw new Error('Receipt image is too large.');

  const mimeType = String(params.mimeType || '').indexOf('image/') === 0 ? String(params.mimeType) : 'image/jpeg';

  let categories = Array.isArray(params.categories) ? params.categories : [];
  categories = categories
    .map(function (c) { return String(c || '').trim(); })
    .filter(function (c, i, arr) { return c && arr.indexOf(c) === i; })
    .slice(0, 80);
  if (categories.length === 0) categories = DEFAULT_EXPENSE_CATEGORIES.slice();

  const today = isIsoDate(params.todayDate)
    ? String(params.todayDate)
    : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

  const prompt = RECEIPT_PROMPT_TEMPLATE
    .split('{{TODAY}}').join(today)
    .split('{{CATEGORIES}}').join(JSON.stringify(categories));

  const customModel = String(props.getProperty('GEMINI_MODEL') || '').trim();
  const models = customModel ? [customModel].concat(RECEIPT_SCAN_MODELS) : RECEIPT_SCAN_MODELS;

  let lastError = 'Gemini did not respond.';
  for (let m = 0; m < models.length; m++) {
    const body = {
      contents: [{ role: 'user', parts: [
        { inlineData: { mimeType: mimeType, data: image } },
        { text: prompt }
      ] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 512,
        responseMimeType: 'application/json',
        responseSchema: receiptSchema(categories),
        // Gemini 3.x: "minimal" = thinking praktis mati, latensi terendah.
        thinkingConfig: { thinkingLevel: 'minimal' }
      }
    };

    let res = callGeminiWithRetry(apiKey, models[m], body);
    // Model lama (2.5) memakai thinkingBudget: 0 untuk mematikan thinking.
    if (res.code === 400 && JSON.stringify(res.json || '').toLowerCase().indexOf('thinking') >= 0) {
      body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
      res = callGeminiWithRetry(apiKey, models[m], body);
    }
    // Model yang tidak menerima keduanya: kirim tanpa thinkingConfig.
    if (res.code === 400 && JSON.stringify(res.json || '').toLowerCase().indexOf('thinking') >= 0) {
      delete body.generationConfig.thinkingConfig;
      res = callGeminiWithRetry(apiKey, models[m], body);
    }

    const apiMessage = res.json && res.json.error && res.json.error.message ? String(res.json.error.message) : '';
    if (res.code === 404) { lastError = 'Model ' + models[m] + ' is not available.'; continue; }
    if (res.code === 400 && apiMessage.toLowerCase().indexOf('api key') >= 0) {
      throw new Error('GEMINI_API_KEY is invalid. Check Script Properties.');
    }
    if (res.code === 403) throw new Error('GEMINI_API_KEY was rejected by Google (403). Check the key and its access.');
    // Quota and outages are per model: try the next model.
    if (res.code === 429) { lastError = 'Gemini quota is used up. Try again in a little while.'; continue; }
    if (res.code >= 500) { lastError = 'Gemini is busy or down (HTTP ' + res.code + '). Try again shortly.'; continue; }
    if (res.code !== 200) throw new Error('Gemini error ' + res.code + (apiMessage ? ': ' + apiMessage : ''));

    const candidate = res.json && res.json.candidates && res.json.candidates[0];
    const parts = candidate && candidate.content && candidate.content.parts ? candidate.content.parts : [];
    const text = parts
      .filter(function (p) { return p && typeof p.text === 'string' && !p.thought; })
      .map(function (p) { return p.text; })
      .join('')
      .trim();
    if (!text) { lastError = 'Gemini returned an empty answer.'; continue; }

    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { lastError = 'Gemini answer format was not recognized.'; continue; }
    parsed.model = models[m];
    return parsed;
  }
  throw new Error(lastError);
}

/** Run once from the editor to check the API key and grant UrlFetchApp permission. */
function testGeminiKey() {
  const props = PropertiesService.getScriptProperties();
  const apiKey = String(props.getProperty('GEMINI_API_KEY') || '').trim();
  if (!apiKey) throw new Error('GEMINI_API_KEY is not set in Script Properties.');
  const customModel = String(props.getProperty('GEMINI_MODEL') || '').trim();
  const models = customModel ? [customModel].concat(RECEIPT_SCAN_MODELS) : RECEIPT_SCAN_MODELS;
  const body = { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }] };

  let keyRejected = false;
  for (let m = 0; m < models.length; m++) {
    const res = callGeminiWithRetry(apiKey, models[m], body);
    const message = res.json && res.json.error && res.json.error.message ? String(res.json.error.message) : '';
    Logger.log(models[m] + ' -> HTTP ' + res.code + (message ? ': ' + message : ''));
    if (res.code === 200) {
      Logger.log('GEMINI_API_KEY works (model ' + models[m] + ').');
      return;
    }
    if (res.code === 400 || res.code === 401 || res.code === 403) keyRejected = true;
  }
  if (keyRejected) throw new Error('GEMINI_API_KEY was rejected. Check the key in Script Properties. See the log.');
  throw new Error('The key was not rejected, but the Gemini server is busy. Run it again in a few minutes. See the log.');
}
`;

/**
 * Jaring pengaman saat membaca dari Sheets: satu ID hanya satu data.
 * Baris ganda (ID sama) yang terlanjur ada di Sheet tidak lagi tampil dobel. Baris pertama dipertahankan.
 */
export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = String(item.id);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function parseSheetDate(rawDate: any): string {
  if (!rawDate) return getLocalDateString();
  const str = String(rawDate).trim();

  // If clean YYYY-MM-DD string
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  // Parse ISO timestamps or formatted date strings into local YYYY-MM-DD
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // Fallback if string starts with YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }

  return str;
}

/**
 * Normalizes a budget Month cell from Google Sheets into 'YYYY-MM' or undefined (for recurring budgets).
 * Protects against Google Sheets automatically coercing '2026-11' into a Date ('2026-11-01').
 */
export function parseSheetMonth(rawMonth: any, recordId?: any): string | undefined {
  if (recordId) {
    const idStr = String(recordId).trim();
    const idMatch = idStr.match(/_(\d{4})-(\d{2})$/);
    if (idMatch) {
      return `${idMatch[1]}-${idMatch[2]}`;
    }
    if (idStr.endsWith('_recurring')) {
      return undefined;
    }
  }

  if (rawMonth === null || rawMonth === undefined) return undefined;
  const str = String(rawMonth).trim().replace(/^'+/, '');
  if (!str || str.toLowerCase() === 'recurring' || str.toLowerCase() === 'all') {
    return undefined;
  }

  // Match ONLY exact YYYY-MM or YYYY-MM-DD strings (must NOT match ISO strings with 'T' like 2026-10-31T17:00:00.000Z)
  const exactYmMatch = str.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (exactYmMatch) {
    return `${exactYmMatch[1]}-${exactYmMatch[2].padStart(2, '0')}`;
  }

  // Parse Date string or UTC ISO timestamp from Google Apps Script JSON.stringify.
  // When Google Sheets converts '2026-11' into a Date cell, it creates YYYY-MM-01 00:00:00 in the sheet's timezone
  // (e.g. 2026-11-01 00:00 GMT+7 serializes to '2026-10-31T17:00:00.000Z').
  // Adding 14 hours ensures midnight on the 1st in any timezone (UTC-10 to UTC+14) lands in the exact intended month in UTC.
  const d = new Date(str);
  if (!isNaN(d.getTime())) {
    const shifted = new Date(d.getTime() + 14 * 3600 * 1000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  return undefined;
}

/**
 * Pre-filled Google Apps Script Web App URLs by account email.
 * Whenever an account (e.g. davinwijaya16@gmail.com) logs in on a new device or browser,
 * the Web App URL will automatically be pre-filled so they don't have to re-enter it.
 *
 * 👉 PASTE YOUR GOOGLE APPS SCRIPT WEB APP URL HERE:
 */
export const APPS_SCRIPT_URLS_BY_EMAIL_KEY = 'wealthtrack_apps_script_urls_by_email';

export const PREFILLED_APPS_SCRIPT_URLS: Record<string, string> = {
  // Example: 'davinwijaya16@gmail.com': 'https://script.google.com/macros/s/AKfycb.../exec',
  'davinwijaya16@gmail.com': '',
};

function getEmailUrlMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(APPS_SCRIPT_URLS_BY_EMAIL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function saveEmailUrlMap(map: Record<string, string>) {
  try {
    localStorage.setItem(APPS_SCRIPT_URLS_BY_EMAIL_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function isEmailExplicitlyDisconnected(email?: string): boolean {
  if (!email) return false;
  try {
    const clean = email.toLowerCase().trim();
    return localStorage.getItem(`wealthtrack_disconnected_${clean}`) === 'true';
  } catch {
    return false;
  }
}

function markEmailDisconnected(email: string) {
  try {
    const clean = email.toLowerCase().trim();
    localStorage.setItem(`wealthtrack_disconnected_${clean}`, 'true');
  } catch {}
}

function clearEmailDisconnected(email: string) {
  try {
    const clean = email.toLowerCase().trim();
    localStorage.removeItem(`wealthtrack_disconnected_${clean}`);
  } catch {}
}

export function getStoredAppsScriptUrl(userEmail?: string): string {
  const normalizedEmail = userEmail ? userEmail.toLowerCase().trim() : '';

  // Demo account or explicitly disconnected accounts should never inherit or keep a personal Google Sheet URL
  if (normalizedEmail === 'demo@wealthtrack.pro' || isEmailExplicitlyDisconnected(normalizedEmail)) {
    return '';
  }

  // 1. Check per-email persistent storage first if userEmail is known
  if (normalizedEmail) {
    const map = getEmailUrlMap();
    const byEmail = map[normalizedEmail];
    if (byEmail && byEmail.trim().startsWith('https://script.google.com')) {
      try {
        localStorage.setItem(APPS_SCRIPT_URL_STORAGE_KEY, byEmail.trim());
      } catch {}
      return byEmail.trim();
    }

    // 2. Check static pre-filled configuration for the user
    const prefilled = PREFILLED_APPS_SCRIPT_URLS[normalizedEmail];
    if (prefilled && prefilled.trim()) {
      const clean = prefilled.trim();
      try {
        localStorage.setItem(APPS_SCRIPT_URL_STORAGE_KEY, clean);
        const map = getEmailUrlMap();
        map[normalizedEmail] = clean;
        saveEmailUrlMap(map);
      } catch {
        // ignore
      }
      return clean;
    }

    // For any other authenticated/registered user without an explicit URL saved, return blank.
    return '';
  }

  // 3. Check active storage key only when userEmail is not provided (guest/anonymous mode)
  try {
    const saved = localStorage.getItem(APPS_SCRIPT_URL_STORAGE_KEY);
    if (saved && saved.trim().startsWith('https://script.google.com')) {
      return saved.trim();
    }
  } catch {
    // ignore
  }

  return '';
}

export function saveAppsScriptUrl(url: string, userEmail?: string): string {
  const trimmed = url.trim();
  const normalizedEmail = userEmail ? userEmail.toLowerCase().trim() : '';
  try {
    if (trimmed) {
      if (normalizedEmail) {
        clearEmailDisconnected(normalizedEmail);
      }
      localStorage.setItem(APPS_SCRIPT_URL_STORAGE_KEY, trimmed);
      if (normalizedEmail && normalizedEmail !== 'demo@wealthtrack.pro') {
        const map = getEmailUrlMap();
        map[normalizedEmail] = trimmed;
        saveEmailUrlMap(map);
      }
    } else {
      localStorage.removeItem(APPS_SCRIPT_URL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  return trimmed;
}

export function removeAppsScriptUrl(userEmail?: string, explicitDisconnect = false) {
  try {
    localStorage.removeItem(APPS_SCRIPT_URL_STORAGE_KEY);
    if (userEmail) {
      const normalizedEmail = userEmail.toLowerCase().trim();
      if (explicitDisconnect) {
        markEmailDisconnected(normalizedEmail);
      }
      const map = getEmailUrlMap();
      delete map[normalizedEmail];
      saveEmailUrlMap(map);
    }
    // Also clean local snapshot cache if it holds an old appsScriptUrl
    try {
      const rawSnap = localStorage.getItem('wealthtrack_financial_snapshot_v1');
      if (rawSnap) {
        const snap = JSON.parse(rawSnap);
        if (snap?.settings?.appsScriptUrl) {
          snap.settings.appsScriptUrl = '';
          localStorage.setItem('wealthtrack_financial_snapshot_v1', JSON.stringify(snap));
        }
      }
    } catch {}
  } catch {}
}

export async function saveServerAppsScriptUrl(userEmail?: string, url?: string): Promise<void> {
  if (!userEmail) return;
  const normalizedEmail = userEmail.toLowerCase().trim();
  if (!normalizedEmail || normalizedEmail === 'demo@wealthtrack.pro') return;
  try {
    await fetch('/api/user/apps-script-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: normalizedEmail, url: (url || '').trim() }),
    });
  } catch {
    // ignore offline/network errors
  }
}

export async function fetchServerAppsScriptUrl(userEmail?: string): Promise<string> {
  if (!userEmail) return '';
  const normalizedEmail = userEmail.toLowerCase().trim();
  if (!normalizedEmail || normalizedEmail === 'demo@wealthtrack.pro') return '';
  try {
    const res = await fetch(`/api/user/apps-script-url?email=${encodeURIComponent(normalizedEmail)}`);
    if (!res.ok) return '';
    const data = await res.json();
    const url = (data?.url || '').trim();
    if (url && url.startsWith('https://script.google.com')) {
      return url;
    }
  } catch {
    // ignore
  }
  return '';
}

export interface AppsScriptQueueItem {
  id: string;
  scriptUrl: string;
  tabName: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  recordId: string;
  values?: any[];
  attempts: number;
  createdAt: number;
}

const APPS_SCRIPT_QUEUE_KEY = 'wealthtrack_apps_script_queue_v1';

export class AppsScriptService {
  private isFlushing = false;
  private flushPromise: Promise<void> | null = null;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private budgetsTabSupportedByScript = new Map<string, boolean>();
  // true = skrip mendukung aksi 'batch', false = skrip lama (kirim satu per satu), undefined = belum diketahui
  private batchSupportedByScript = new Map<string, boolean>();
  // ID item antrean yang sedang dalam perjalanan ke server (tidak boleh digabung/dibatalkan)
  private inFlightQueueIds = new Set<string>();
  private static readonly BATCH_SIZE = 25;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        void this.flushQueue();
      });
      // Flush any leftover queued items from a previous session after startup
      setTimeout(() => {
        void this.flushQueue();
      }, 1500);
    }
  }

  public isBudgetsTabSupported(scriptUrl: string): boolean {
    if (!scriptUrl) return true;
    const known = this.budgetsTabSupportedByScript.get(scriptUrl);
    return known !== false;
  }

  private getQueue(): AppsScriptQueueItem[] {
    try {
      const raw = localStorage.getItem(APPS_SCRIPT_QUEUE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveQueue(queue: AppsScriptQueueItem[]): void {
    try {
      localStorage.setItem(APPS_SCRIPT_QUEUE_KEY, JSON.stringify(queue));
    } catch {
      // ignore storage quota errors
    }
  }

  public getPendingCount(): number {
    return this.getQueue().length;
  }

  private scheduleFlush(delayMs = 50): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
    }
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      void this.flushQueue();
    }, delayMs);
  }

  private enqueueSingleItem(
    scriptUrl: string,
    tabName: string,
    action: 'CREATE' | 'UPDATE' | 'DELETE',
    recordId: string,
    values?: any[]
  ): void {
    const queue = this.getQueue();
    const freshQueueId = `asq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // Do not coalesce into queue[0] if queue[0] is currently in-flight over HTTP
    const searchStartIdx = this.isFlushing ? 1 : 0;
    let existingIdx = -1;
    for (let i = searchStartIdx; i < queue.length; i++) {
      const item = queue[i];
      if (this.inFlightQueueIds.has(item.id)) continue;
      if (item.scriptUrl === scriptUrl && item.tabName === tabName && item.recordId === recordId) {
        existingIdx = i;
        break;
      }
    }

    if (existingIdx >= 0) {
      const existing = queue[existingIdx];
      if (action === 'DELETE') {
        if (existing.action === 'CREATE') {
          // Created then deleted before flushing -> cancel out both
          queue.splice(existingIdx, 1);
          this.saveQueue(queue);
          return;
        } else {
          queue[existingIdx] = {
            ...existing,
            id: freshQueueId,
            action: 'DELETE',
            values: undefined,
            attempts: 0,
          };
        }
      } else if (action === 'UPDATE' && values) {
        queue[existingIdx] = {
          ...existing,
          id: freshQueueId,
          values,
          attempts: 0,
        };
      } else if (action === 'CREATE' && values) {
        queue[existingIdx] = {
          ...existing,
          id: freshQueueId,
          action: 'CREATE',
          values,
          attempts: 0,
        };
      }
    } else {
      queue.push({
        id: freshQueueId,
        scriptUrl,
        tabName,
        action,
        recordId,
        values,
        attempts: 0,
        createdAt: Date.now(),
      });
    }

    this.saveQueue(queue);
  }

  /**
   * Zero-latency background queue for Google Apps Script CRUD mutations.
   * Coalesces consecutive updates to the same record ID so rapid UI edits
   * or smart-budget batch operations complete in 0ms on the main thread.
   */
  public enqueueSync(
    scriptUrl: string,
    tabName: string,
    action: 'CREATE' | 'UPDATE' | 'DELETE',
    recordId: string,
    values?: any[]
  ): void {
    if (!scriptUrl || !scriptUrl.startsWith('https://script.google.com')) return;

    this.enqueueSingleItem(scriptUrl, tabName, action, recordId, values);

    // Unless we have confirmed that the remote script's dedicated 'Budgets' tab is storing rows,
    // also mirror budget records into 'Expenses' with Type='budget' so they are 100% persisted in the sheet.
    if (tabName === 'Budgets' && this.budgetsTabSupportedByScript.get(scriptUrl) !== true) {
      const fallbackValues =
        values && values.length >= 4
          ? [
              values[0], // ID (bgt_...)
              values[3] ? `${values[3]}-01` : 'recurring', // Date column holds month
              values[2] || 0, // Amount column holds monthlyLimit
              values[1] || 'General', // Category
              values[3] || 'recurring', // Description holds raw month
              'SYSTEM_BUDGET', // AccountID marker
              'budget', // Type marker
              '',
              '',
              values[4] || new Date().toISOString(),
              values[5] || new Date().toISOString(),
            ]
          : undefined;
      this.enqueueSingleItem(scriptUrl, 'Expenses', action, recordId, fallbackValues);
    }

    // Jeda singkat agar operasi yang berdekatan (transaksi + saldo akun, dst.) ikut satu batch.
    this.scheduleFlush(150);
  }

  public async flushQueue(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.flushPromise) {
      return this.flushPromise;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const queue = this.getQueue();
    if (queue.length === 0) return;

    this.isFlushing = true;
    this.flushPromise = (async () => {
      try {
        while (true) {
          const currentQueue = this.getQueue();
          if (currentQueue.length === 0) break;
          if (typeof navigator !== 'undefined' && !navigator.onLine) break;

          // Banyak item dalam SATU permintaan: jauh lebih cepat daripada satu per satu.
          if (currentQueue.length > 1 && this.batchSupportedByScript.get(currentQueue[0].scriptUrl) !== false) {
            const outcome = await this.flushBatch(currentQueue);
            if (outcome === 'done') continue;
            if (outcome === 'retry') break;
            // 'fallback': skrip belum diperbarui -> lanjut kirim satu per satu di bawah
          }

          const item = currentQueue[0];
          try {
            if (item.action === 'CREATE' && item.values) {
              await this.createRecord(item.scriptUrl, item.tabName, item.values);
            } else if (item.action === 'UPDATE' && item.values) {
              await this.updateRecord(item.scriptUrl, item.tabName, item.recordId, item.values);
            } else if (item.action === 'DELETE') {
              await this.deleteRecord(item.scriptUrl, item.tabName, item.recordId);
            }
            // Remove processed head item by its exact queue entry ID
            const updated = this.getQueue().filter((q) => q.id !== item.id);
            this.saveQueue(updated);
          } catch (err) {
            const nextAttempts = (item.attempts || 0) + 1;
            const updated = this.getQueue();
            const idx = updated.findIndex((q) => q.id === item.id);
            if (idx >= 0) {
              if (nextAttempts >= 3) {
                // Drop after 3 failed attempts to avoid blocking queue forever
                updated.splice(idx, 1);
              } else {
                updated[idx].attempts = nextAttempts;
              }
              this.saveQueue(updated);
            }
            // Exponential backoff pause before next retry
            await new Promise((r) => setTimeout(r, Math.min(4000, 600 * Math.pow(2, nextAttempts))));
            break;
          }
        }
      } finally {
        this.isFlushing = false;
        this.flushPromise = null;
      }
    })();

    return this.flushPromise;
  }

  private backoff(attempts: number): Promise<void> {
    return new Promise((r) => setTimeout(r, Math.min(4000, 600 * Math.pow(2, attempts))));
  }

  /** Tambah hitungan gagal satu item antrean; dibuang setelah 3 kali (sama seperti jalur satu-per-satu). */
  private bumpAttempts(queueItemId: string): number {
    const updated = this.getQueue();
    const idx = updated.findIndex((q) => q.id === queueItemId);
    let nextAttempts = 1;
    if (idx >= 0) {
      nextAttempts = (updated[idx].attempts || 0) + 1;
      if (nextAttempts >= 3) {
        updated.splice(idx, 1);
      } else {
        updated[idx].attempts = nextAttempts;
      }
      this.saveQueue(updated);
    }
    return nextAttempts;
  }

  /**
   * Kirim sampai BATCH_SIZE item antrean sekaligus (aksi 'batch').
   * 'done'     = semua berhasil, lanjut loop
   * 'retry'    = ada yang gagal (sudah dihitung & ditunda), hentikan loop
   * 'fallback' = skrip belum mendukung batch, pakai jalur satu per satu
   */
  private async flushBatch(currentQueue: AppsScriptQueueItem[]): Promise<'done' | 'retry' | 'fallback'> {
    const scriptUrl = currentQueue[0].scriptUrl;
    const chunk = currentQueue
      .filter((q) => q.scriptUrl === scriptUrl)
      .slice(0, AppsScriptService.BATCH_SIZE);
    const sendable = chunk.filter((q) => q.action === 'DELETE' || (q.values && q.values.length > 0));
    const invalid = chunk.filter((q) => !sendable.includes(q));
    if (sendable.length < 2) return 'fallback';

    const ops = sendable.map((q) => ({
      action: q.action === 'CREATE' ? 'create' : q.action === 'UPDATE' ? 'update' : 'delete',
      tabName: q.tabName,
      id: q.recordId,
      values: q.action === 'DELETE' ? undefined : q.values,
    }));

    let res: any;
    sendable.forEach((q) => this.inFlightQueueIds.add(q.id));
    try {
      res = await this.sendRequest(scriptUrl, { action: 'batch', ops });
    } catch {
      // Gangguan jaringan: hitung hanya item terdepan (seperti jalur lama) agar antrean tidak terbuang.
      const n = this.bumpAttempts(currentQueue[0].id);
      await this.backoff(n);
      return 'retry';
    } finally {
      this.inFlightQueueIds.clear();
    }

    const results: any[] | null = res && Array.isArray(res.results) ? res.results : null;
    if (!results || results.length !== sendable.length) {
      if (res && res.success === false && !/unknown action/i.test(String(res.error || ''))) {
        // Skrip mendukung batch tapi sedang sibuk/error sementara -> coba lagi nanti.
        const n = this.bumpAttempts(currentQueue[0].id);
        await this.backoff(n);
        return 'retry';
      }
      this.batchSupportedByScript.set(scriptUrl, false);
      return 'fallback';
    }

    const doneIds = new Set<string>(invalid.map((q) => q.id));
    const failedIds: string[] = [];
    sendable.forEach((q, i) => {
      const r = results[i];
      if (r && r.success !== false) doneIds.add(q.id);
      else failedIds.push(q.id);
    });
    this.saveQueue(this.getQueue().filter((q) => !doneIds.has(q.id)));
    this.batchSupportedByScript.set(scriptUrl, true);

    if (failedIds.length === 0) return 'done';
    let worst = 1;
    failedIds.forEach((id) => {
      worst = Math.max(worst, this.bumpAttempts(id));
    });
    await this.backoff(worst);
    return 'retry';
  }

  private async sendRequest(scriptUrl: string, payload: any): Promise<any> {
    if (!scriptUrl) {
      throw new Error('Google Apps Script URL is not set.');
    }

    const res = await fetch(scriptUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Apps Script HTTP Error (${res.status})`);
    }

    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { success: true, text };
    }
  }

  /** Ask the user's Apps Script to read a receipt with Gemini. Returns the raw model JSON. */
  async scanReceipt(
    scriptUrl: string,
    payload: { imageBase64: string; mimeType: string; categories: string[]; todayDate: string }
  ): Promise<any> {
    const res = await this.sendRequest(scriptUrl, { action: 'scanReceipt', ...payload });
    if (!res || res.success === false) {
      throw new Error(String(res?.error || 'Apps Script could not process the scan.'));
    }
    if (!res.result || typeof res.result !== 'object') {
      // An older script ignores unknown fields and may answer with something else.
      throw new Error('Unknown action: scanReceipt');
    }
    return res.result;
  }

  async initStructure(scriptUrl: string): Promise<boolean> {
    const res = await this.sendRequest(scriptUrl, { action: 'init' });
    return res.success !== false;
  }

  async readAllData(scriptUrl: string): Promise<{
    accounts: Account[];
    transactions: Transaction[];
    investments: Investment[];
    budgets: CategoryBudget[];
  }> {
    // Ensure any pending or in-flight local mutations are flushed before reading remote sheet state
    await this.flushQueue();

    const res = await this.sendRequest(scriptUrl, { action: 'readAll' });
    const data = res.data || {};
    const hasConfirmedBudgetsRows = Boolean(
      res.data && Array.isArray(res.data.budgets) && res.data.budgets.length > 0
    );
    if (hasConfirmedBudgetsRows) {
      this.budgetsTabSupportedByScript.set(scriptUrl, true);
    } else if (!res.data || !('budgets' in res.data)) {
      this.budgetsTabSupportedByScript.set(scriptUrl, false);
    }

    const applyPendingRows = (rows: any[], tabName: string): any[] => {
      const pending = this.getQueue().filter((q) => q.scriptUrl === scriptUrl && q.tabName === tabName);
      if (pending.length === 0) return rows;
      const result = [...rows];
      for (const item of pending) {
        const idx = result.findIndex((r) => r && String(r[0]) === String(item.recordId));
        if (item.action === 'DELETE') {
          if (idx >= 0) result.splice(idx, 1);
        } else if ((item.action === 'CREATE' || item.action === 'UPDATE') && item.values) {
          if (idx >= 0) {
            result[idx] = item.values;
          } else {
            result.push(item.values);
          }
        }
      }
      return result;
    };

    const rawExpensesRows: any[] = applyPendingRows(data.expenses || [], 'Expenses');
    const accountsRows: any[] = applyPendingRows(data.accounts || [], 'Accounts');
    const investmentsRows: any[] = applyPendingRows(data.investments || [], 'Investments');
    const budgetsRows: any[] = applyPendingRows(data.budgets || [], 'Budgets');

    const isBudgetFallbackRow = (row: any[]) =>
      row &&
      (String(row[0] || '').startsWith('bgt_') ||
        String(row[6] || '').toLowerCase() === 'budget' ||
        String(row[5] || '') === 'SYSTEM_BUDGET');

    const expensesRows = rawExpensesRows.filter((row) => !isBudgetFallbackRow(row));
    const fallbackBudgetRows = rawExpensesRows.filter((row) => isBudgetFallbackRow(row));

    // Map Expenses / Transactions
    const transactions: Transaction[] = expensesRows
      .filter((row) => row && row[0])
      .map((row) => ({
        id: String(row[0]),
        date: parseSheetDate(row[1]),
        amount: Number(row[2]) || 0,
        category: normalizeCategoryName(String(row[3] || 'General')),
        notes: String(row[4] || ''),
        accountId: String(row[5] || ''),
        type: (row[6] || 'expense') as any,
        toAccountId: row[7] ? String(row[7]) : undefined,
        toInvestmentId: row[8] ? String(row[8]) : undefined,
        createdAt: String(row[9] || new Date().toISOString()),
        userId: 'usr_script',
        idempotencyKey: row[11] ? String(row[11]) : undefined,
      }));

    // Map Accounts
    const accounts: Account[] = accountsRows
      .filter((row) => row && row[0])
      .map((row) => ({
        id: String(row[0]),
        name: String(row[1] || 'Account'),
        type: String(row[2] || 'bank') as any,
        balance: Number(row[3]) || 0,
        currency: (row[4] || 'IDR') as string,
        accountNumber: row[5] ? String(row[5]) : undefined,
        creditLimit: row[6] ? Number(row[6]) : undefined,
        billingDate: row[7] ? Number(row[7]) : undefined,
        dueDate: row[8] ? Number(row[8]) : undefined,
        cardNetwork: row[9] ? String(row[9]) : undefined,
        last4Digits: row[10] ? String(row[10]) : undefined,
        createdAt: String(row[11] || new Date().toISOString()),
        updatedAt: String(row[12] || new Date().toISOString()),
        userId: 'usr_script',
      }));

    // Map Investments
    const investments: Investment[] = investmentsRows
      .filter((row) => row && row[0])
      .map((row) => ({
        id: String(row[0]),
        name: String(row[1] || 'Investment'),
        category: String(row[2] || 'Saham') as any,
        units: Number(row[3]) || 1,
        amountInvested: Number(row[4]) || 0,
        currentValue: Number(row[5]) || Number(row[4]) || 0,
        currency: normalizeCurrency(row[6]),
        customExchangeRate: row[7] ? Number(row[7]) : undefined,
        platform: row[8] ? String(row[8]) : undefined,
        notes: row[9] ? String(row[9]) : undefined,
        createdAt: String(row[10] || new Date().toISOString()),
        updatedAt: String(row[11] || new Date().toISOString()),
        userId: 'usr_script',
      }));

    // Map Budgets (combine dedicated Budgets tab + any fallback budget rows in Expenses, deduplicated by category + month)
    const budgetByCatMonth = new Map<string, CategoryBudget>();

    const upsertParsedBudget = (bgt: CategoryBudget) => {
      if (!bgt.category || bgt.monthlyLimit <= 0) return;
      const key = `${bgt.category.trim().toLowerCase()}__${bgt.month || 'recurring'}`;
      budgetByCatMonth.set(key, bgt);
    };

    for (const row of fallbackBudgetRows) {
      if (!row || !row[0]) continue;
      const rawId = String(row[0]);
      const cleanCategory = String(row[3] || 'General').trim();
      const parsedMonth = parseSheetMonth(row[4] || row[1], rawId);
      const bgt: CategoryBudget = {
        id: rawId,
        category: cleanCategory,
        monthlyLimit: Number(row[2]) || 0,
        month: parsedMonth,
        createdAt: String(row[9] || new Date().toISOString()),
        updatedAt: String(row[10] || new Date().toISOString()),
        userId: 'usr_script',
      };
      upsertParsedBudget(bgt);
    }

    for (const row of budgetsRows) {
      if (!row || !row[0]) continue;
      const rawId = String(row[0]);
      const cleanCategory = String(row[1] || 'General').trim();
      const parsedMonth = parseSheetMonth(row[3], rawId);
      const bgt: CategoryBudget = {
        id: rawId,
        category: cleanCategory,
        monthlyLimit: Number(row[2]) || 0,
        month: parsedMonth,
        createdAt: String(row[4] || new Date().toISOString()),
        updatedAt: String(row[5] || new Date().toISOString()),
        userId: 'usr_script',
      };
      upsertParsedBudget(bgt);
    }

    const budgets: CategoryBudget[] = Array.from(budgetByCatMonth.values());

    return {
      accounts: dedupeById(accounts),
      transactions: dedupeById(transactions),
      investments: dedupeById(investments),
      budgets,
    };
  }

  /** Balasan { success: false } dari skrip dianggap gagal agar antrean mengirim ulang (aman: skrip upsert + terkunci). */
  private assertScriptSuccess(res: any): void {
    if (res && res.success === false) {
      throw new Error(String(res.error || 'Apps Script rejected the request'));
    }
  }

  async createRecord(scriptUrl: string, tabName: string, values: any[]): Promise<void> {
    const recordId = values && values[0] ? String(values[0]) : undefined;
    const res = await this.sendRequest(scriptUrl, {
      action: 'create',
      tabName,
      id: recordId,
      values,
    });
    this.assertScriptSuccess(res);
  }

  async updateRecord(scriptUrl: string, tabName: string, id: string, values: any[]): Promise<void> {
    const res = await this.sendRequest(scriptUrl, {
      action: 'update',
      tabName,
      id,
      values,
    });
    this.assertScriptSuccess(res);
  }

  async deleteRecord(scriptUrl: string, tabName: string, id: string): Promise<void> {
    const res = await this.sendRequest(scriptUrl, {
      action: 'delete',
      tabName,
      id,
    });
    this.assertScriptSuccess(res);
  }

  async bulkUploadData(
    scriptUrl: string,
    payload: {
      expenses?: any[][];
      accounts?: any[][];
      investments?: any[][];
      budgets?: any[][];
    }
  ): Promise<void> {
    await this.sendRequest(scriptUrl, {
      action: 'bulkUpload',
      data: payload,
    });
  }

  /**
   * Pushes all current budget targets to the connected Google Sheet via Apps Script,
   * verifies remote persistence, and falls back to storing SYSTEM_BUDGET rows in Expenses
   * if the user's deployed Apps Script predates the dedicated Budgets tab.
   */
  async syncBudgetsToSheet(scriptUrl: string, budgets: CategoryBudget[]): Promise<void> {
    if (!scriptUrl || !scriptUrl.startsWith('https://script.google.com')) return;

    // Remove any pending budget mutations from local queue to prevent race conditions
    const cleanedQueue = this.getQueue().filter(
      (q) =>
        !(
          q.scriptUrl === scriptUrl &&
          (q.tabName === 'Budgets' || String(q.recordId || '').startsWith('bgt_'))
        )
    );
    this.saveQueue(cleanedQueue);

    if (this.flushPromise) {
      try {
        await this.flushPromise;
      } catch {
        // ignore
      }
    }

    const now = new Date().toISOString();
    const budgetRows = budgets.map((b) => [
      b.id,
      b.category,
      b.monthlyLimit,
      b.month || '',
      b.createdAt || now,
      b.updatedAt || now,
    ]);

    try {
      await this.bulkUploadData(scriptUrl, { budgets: budgetRows });
    } catch (err) {
      console.warn('bulkUploadData budgets warning:', err);
    }

    // Verify if the remote Budgets tab stored the rows
    let verifiedInBudgetsTab = false;
    try {
      const checkRes = await this.sendRequest(scriptUrl, { action: 'readAll' });
      const remoteBudgets = checkRes?.data?.budgets;
      if (Array.isArray(remoteBudgets) && (budgets.length === 0 || remoteBudgets.length >= budgets.length)) {
        verifiedInBudgetsTab = true;
        this.budgetsTabSupportedByScript.set(scriptUrl, true);
      }
    } catch {
      // ignore
    }

    if (!verifiedInBudgetsTab && budgets.length > 0) {
      this.budgetsTabSupportedByScript.set(scriptUrl, false);
      for (const b of budgets) {
        const rowValues = [
          b.id,
          b.category,
          b.monthlyLimit,
          b.month || '',
          b.createdAt || now,
          b.updatedAt || now,
        ];
        try {
          await this.createRecord(scriptUrl, 'Budgets', rowValues);
        } catch {
          // ignore
        }
        const fallbackRow = [
          b.id,
          b.month ? `${b.month}-01` : 'recurring',
          b.monthlyLimit,
          b.category,
          b.month || 'recurring',
          'SYSTEM_BUDGET',
          'budget',
          '',
          '',
          b.createdAt || now,
          b.updatedAt || now,
        ];
        await this.createRecord(scriptUrl, 'Expenses', fallbackRow);
      }
    }
  }
}

export const appsScriptService = new AppsScriptService();
