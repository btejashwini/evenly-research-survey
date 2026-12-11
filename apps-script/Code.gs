/**
 * Evenly Research Survey: Google Apps Script web app.
 *
 * Receives a finished survey response (JSON) and records it in the spreadsheet:
 *   - research answers   -> "Survey Responses"  (no name, no contact details)
 *   - name + contact     -> "Interview Contacts" (linked by response_id)
 * Test submissions go to the "TEST ..." tabs, live ones to the others.
 *
 * Needs Schema.gs (generated from the survey definition) in the same project.
 * See apps-script/README.md for setup and deployment.
 */

// ---------------------------------------------------------------- constants

var LIMITS = {
  MAX_BODY_CHARS: 40000, // generous; field caps keep real submissions far below this
  NAME: 100,
  DEFAULT_RATE_PER_MIN: 30,
  DEFAULT_DAILY_CAP: 1000,
  FAST_SUBMIT_SECONDS: 45,
  CLOCK_SKEW_MS: 24 * 60 * 60 * 1000,
  LOCK_WAIT_MS: 20000,
  GRID_GROWTH_ROWS: 500
};

var TABS = {
  live: { responses: 'Survey Responses', contacts: 'Interview Contacts' },
  test: { responses: 'TEST Survey Responses', contacts: 'TEST Interview Contacts' },
  codebook: 'Codebook'
};

var LIST_SEPARATOR = ' | ';
var TOP_LEVEL_KEYS = [
  'schema_version', 'survey_id', 'mode', 'response_id',
  'Respondent_Name', 'started_at', 'submitted_at', 'answers'
];
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
var FALLBACK_ID_RE = /^r-[a-z0-9]{6,12}-[a-z0-9]{6,12}$/; // browsers without crypto.randomUUID
var ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
var CONTACT_DETAIL_IDS = ['interview_name', 'interview_contact_method', 'interview_contact_details'];

/** Overridable in tests. */
function now_() {
  return new Date();
}

// ---------------------------------------------------------------- web app entry points

function doPost(e) {
  try {
    var raw = e && e.postData ? e.postData.contents : '';
    if (!raw) return reject_('invalid', 'Empty request body.', false);
    if (raw.length > LIMITS.MAX_BODY_CHARS) return reject_('too_large', 'Request is too large.', false);

    var data;
    try {
      data = JSON.parse(raw);
    } catch (parseError) {
      return reject_('invalid', 'Body is not valid JSON.', false);
    }

    var checked = validatePayload_(data);
    if (!checked.ok) return reject_('invalid', checked.error, false);
    return processSubmission_(checked.clean);
  } catch (err) {
    if (err && err.evenlyCode === 'config') {
      Logger.log('config_error ' + String(err.message).slice(0, 160));
      return respond_({
        ok: false,
        code: 'config',
        retryable: true,
        message: 'The survey server is not set up correctly yet.'
      });
    }
    Logger.log('server_error ' + (err && err.name ? err.name : 'Error'));
    return respond_({ ok: false, code: 'server', retryable: true, message: 'Temporary server problem.' });
  }
}

/** ?action=ping  or  ?action=check&mode=test|live&response_id=... */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'ping') return respond_({ ok: true, service: 'evenly-survey' });
  if (p.action === 'check') {
    var id = String(p.response_id || '').toLowerCase();
    if (!validResponseId_(id) || (p.mode !== 'test' && p.mode !== 'live')) {
      return respond_({ ok: false, code: 'invalid', retryable: false, message: 'Invalid check request.' });
    }
    try {
      var ss = getSpreadsheet_();
      var tabs = TABS[p.mode];
      var inResponses = findRow_(requireSheet_(ss, tabs.responses, SCHEMA.RESPONSE_COLUMNS), id) > 0;
      var inContacts = findRow_(requireSheet_(ss, tabs.contacts, SCHEMA.CONTACT_COLUMNS), id) > 0;
      return respond_({
        ok: true,
        response_id: id,
        recorded: inResponses && inContacts,
        stored: { responses: inResponses, contacts: inContacts }
      });
    } catch (err) {
      return respond_({ ok: false, code: 'config', retryable: true, message: 'Server is not set up correctly yet.' });
    }
  }
  return respond_({ ok: false, code: 'invalid', retryable: false, message: 'Unknown action.' });
}

// ---------------------------------------------------------------- processing

function processSubmission_(clean) {
  var mode = clean.mode;
  if (getProp_('ACCEPTING_' + mode.toUpperCase()) !== 'true') {
    return reject_('closed', 'The survey is not accepting responses right now.', true);
  }

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(LIMITS.LOCK_WAIT_MS);
  } catch (lockError) {
    return reject_('busy', 'The server is busy. Please try again.', true);
  }

  try {
    var ss = getSpreadsheet_();
    var tabs = TABS[mode];
    var respSheet = requireSheet_(ss, tabs.responses, SCHEMA.RESPONSE_COLUMNS);
    var contSheet = requireSheet_(ss, tabs.contacts, SCHEMA.CONTACT_COLUMNS);

    // Each tab is checked on its own, so a half-finished earlier attempt is completed
    // by a retry instead of being mistaken for a finished one.
    var haveResp = findRow_(respSheet, clean.response_id) > 0;
    var haveCont = findRow_(contSheet, clean.response_id) > 0;
    if (haveResp && haveCont) {
      return respond_({
        ok: true,
        response_id: clean.response_id,
        stored: { responses: 'duplicate', contacts: 'duplicate' }
      });
    }

    var limited = limitReached_(mode);
    if (limited) {
      return reject_('busy', 'Too many submissions right now (' + limited + ' limit). Please try again later.', true);
    }

    var received = now_();
    if (!haveResp) appendRow_(respSheet, SCHEMA.RESPONSE_COLUMNS, buildRow_(SCHEMA.RESPONSE_COLUMNS, clean, received));
    if (!haveCont) appendRow_(contSheet, SCHEMA.CONTACT_COLUMNS, buildRow_(SCHEMA.CONTACT_COLUMNS, clean, received));
    if (!haveResp && !haveCont) recordSubmission_(mode);

    return respond_({
      ok: true,
      response_id: clean.response_id,
      stored: {
        responses: haveResp ? 'duplicate' : 'written',
        contacts: haveCont ? 'duplicate' : 'written'
      }
    });
  } finally {
    lock.releaseLock();
  }
}

function buildRow_(columns, clean, received) {
  var q = qualityInfo_(clean, received);
  var source = {
    response_id: clean.response_id,
    mode: clean.mode,
    schema_version: clean.schema_version,
    started_at: clean.started_at,
    submitted_at: clean.submitted_at,
    received_at: received.toISOString(),
    duration_seconds: q.duration,
    quality_flags: q.flags.join(LIST_SEPARATOR),
    Respondent_Name: clean.Respondent_Name
  };
  return columns.map(function (col) {
    var value = Object.prototype.hasOwnProperty.call(source, col) ? source[col] : clean.answers[col];
    return cellValue_(value);
  });
}

/** Arrays become "A | B"; null becomes an empty cell; text is protected against formula injection. */
function cellValue_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  if (Object.prototype.toString.call(value) === '[object Array]') value = value.join(LIST_SEPARATOR);
  return neutralizeFormula_(String(value));
}

/** A leading = + - @ would be run as a formula (in Sheets, or in Excel after a CSV export). */
function neutralizeFormula_(text) {
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function qualityInfo_(clean, received) {
  var flags = [];
  var started = Date.parse(clean.started_at);
  var submitted = Date.parse(clean.submitted_at);
  var duration = Math.round((submitted - started) / 1000);
  if (duration < 0) {
    flags.push('bad_duration');
    duration = '';
  } else if (duration < LIMITS.FAST_SUBMIT_SECONDS) {
    flags.push('fast_submit');
  }
  if (Math.abs(received.getTime() - submitted) > LIMITS.CLOCK_SKEW_MS) flags.push('clock_skew');
  return { duration: duration, flags: flags };
}

// ---------------------------------------------------------------- validation

function validatePayload_(data) {
  if (!isPlainObject_(data)) return bad_('Body must be a JSON object.');

  var keys = Object.keys(data);
  for (var i = 0; i < keys.length; i++) {
    if (TOP_LEVEL_KEYS.indexOf(keys[i]) < 0) return bad_('Unknown field: ' + keyLabel_(keys[i]));
  }
  for (var j = 0; j < TOP_LEVEL_KEYS.length; j++) {
    if (!hasOwn_(data, TOP_LEVEL_KEYS[j])) return bad_('Missing field: ' + TOP_LEVEL_KEYS[j]);
  }

  if (data.schema_version !== SCHEMA.SCHEMA_VERSION) return bad_('Unsupported schema_version.');
  if (data.survey_id !== SCHEMA.SURVEY_ID) return bad_('Unknown survey_id.');
  if (data.mode !== 'test' && data.mode !== 'live') return bad_('mode must be "test" or "live".');

  if (typeof data.response_id !== 'string') return bad_('response_id must be a string.');
  var id = data.response_id.toLowerCase();
  if (!validResponseId_(id)) return bad_('response_id has an invalid format.');

  if (typeof data.Respondent_Name !== 'string') return bad_('Respondent_Name must be a string.');
  var name = sanitizeText_(data.Respondent_Name);
  if (name === '') return bad_('Respondent_Name is required.');
  if (name.length > LIMITS.NAME) return bad_('Respondent_Name is too long.');

  var times = ['started_at', 'submitted_at'];
  for (var t = 0; t < times.length; t++) {
    var ts = data[times[t]];
    if (typeof ts !== 'string' || !ISO_UTC_RE.test(ts) || isNaN(Date.parse(ts))) {
      return bad_(times[t] + ' must be an ISO 8601 UTC timestamp.');
    }
  }

  if (!isPlainObject_(data.answers)) return bad_('answers must be an object.');
  var answerKeys = Object.keys(data.answers);
  var known = {};
  for (var f = 0; f < SCHEMA.FIELDS.length; f++) known[SCHEMA.FIELDS[f].id] = true;
  for (var k = 0; k < answerKeys.length; k++) {
    if (!hasOwn_(known, answerKeys[k])) return bad_('Unknown answer key: ' + keyLabel_(answerKeys[k]));
  }

  var cleanAnswers = {};
  for (var n = 0; n < SCHEMA.FIELDS.length; n++) {
    var field = SCHEMA.FIELDS[n];
    if (!hasOwn_(data.answers, field.id)) return bad_('Missing answer key: ' + field.id);
    var result = validateAnswer_(field, data.answers[field.id]);
    if (!result.ok) return bad_('answers.' + field.id + ': ' + result.error);
    cleanAnswers[field.id] = result.value;
  }

  // Contact details are only collected from people who agreed to a follow-up conversation.
  if (cleanAnswers.interview_open !== 'Yes') {
    for (var c = 0; c < CONTACT_DETAIL_IDS.length; c++) {
      if (cleanAnswers[CONTACT_DETAIL_IDS[c]] !== null) {
        return bad_('Contact details were sent without interview consent.');
      }
    }
  }

  return {
    ok: true,
    clean: {
      schema_version: data.schema_version,
      survey_id: data.survey_id,
      mode: data.mode,
      response_id: id,
      Respondent_Name: name,
      started_at: data.started_at,
      submitted_at: data.submitted_at,
      answers: cleanAnswers
    }
  };
}

function validateAnswer_(field, value) {
  if (value === null) {
    return field.required ? { ok: false, error: 'is required.' } : { ok: true, value: null };
  }

  if (field.type === 'single') {
    if (typeof value !== 'string' || field.options.indexOf(value) < 0) {
      return { ok: false, error: 'is not an allowed option.' };
    }
    return { ok: true, value: value };
  }

  if (field.type === 'multi') {
    if (Object.prototype.toString.call(value) !== '[object Array]' || value.length === 0) {
      return { ok: false, error: 'must be a non-empty list.' };
    }
    if (value.length > field.options.length) return { ok: false, error: 'has too many items.' };
    var seen = {};
    for (var i = 0; i < value.length; i++) {
      if (typeof value[i] !== 'string' || field.options.indexOf(value[i]) < 0) {
        return { ok: false, error: 'contains an option that is not allowed.' };
      }
      if (hasOwn_(seen, value[i])) return { ok: false, error: 'contains a duplicate.' };
      seen[value[i]] = true;
    }
    return { ok: true, value: value.slice() };
  }

  // shortText / longText
  if (typeof value !== 'string') return { ok: false, error: 'must be text.' };
  var text = sanitizeText_(value);
  if (text.length > field.maxLength) return { ok: false, error: 'is too long.' };
  if (text === '') return field.required ? { ok: false, error: 'is required.' } : { ok: true, value: null };
  return { ok: true, value: text };
}

/** Normalises line breaks, removes control characters and text-direction overrides, trims. */
function sanitizeText_(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F​⁠‪-‮⁦-⁩﻿]/g, '')
    .trim();
}

function validResponseId_(id) {
  return id.length <= 64 && (UUID_RE.test(id) || FALLBACK_ID_RE.test(id));
}

function bad_(message) {
  return { ok: false, error: message };
}

function keyLabel_(key) {
  return String(key).slice(0, 40).replace(/[^A-Za-z0-9_.\-]/g, '?');
}

function isPlainObject_(x) {
  return Object.prototype.toString.call(x) === '[object Object]';
}

function hasOwn_(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

// ---------------------------------------------------------------- limits and switches

function limitReached_(mode) {
  var d = now_();
  var perMinute = intProp_('RATE_LIMIT_PER_MIN', LIMITS.DEFAULT_RATE_PER_MIN);
  var dailyCap = intProp_('DAILY_CAP', LIMITS.DEFAULT_DAILY_CAP);

  var minuteKey = 'rl:' + mode + ':' + stamp_(d, 12);
  if (parseInt(CacheService.getScriptCache().get(minuteKey) || '0', 10) >= perMinute) return 'per-minute';

  var dayKey = 'day:' + mode + ':' + stamp_(d, 8);
  if (parseInt(getProp_(dayKey) || '0', 10) >= dailyCap) return 'daily';
  return '';
}

function recordSubmission_(mode) {
  var d = now_();
  var cache = CacheService.getScriptCache();
  var minuteKey = 'rl:' + mode + ':' + stamp_(d, 12);
  cache.put(minuteKey, String(parseInt(cache.get(minuteKey) || '0', 10) + 1), 120);

  var props = PropertiesService.getScriptProperties();
  var today = stamp_(d, 8);
  var dayKey = 'day:' + mode + ':' + today;
  props.setProperty(dayKey, String(parseInt(props.getProperty(dayKey) || '0', 10) + 1));

  var all = props.getProperties();
  Object.keys(all).forEach(function (key) {
    if (key.indexOf('day:') === 0 && key.split(':')[2] !== today) props.deleteProperty(key);
  });
}

/** UTC timestamp digits, e.g. stamp_(d, 8) -> "20261211", stamp_(d, 12) -> "202612111531". */
function stamp_(date, length) {
  return date.toISOString().replace(/[-:T]/g, '').slice(0, length);
}

function getProp_(name) {
  return PropertiesService.getScriptProperties().getProperty(name);
}

function intProp_(name, fallback) {
  var n = parseInt(getProp_(name), 10);
  return isNaN(n) || n < 1 ? fallback : n;
}

// ---------------------------------------------------------------- sheet helpers

function getSpreadsheet_() {
  var id = getProp_('SPREADSHEET_ID');
  var ss = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw configError_('No spreadsheet. Bind the script to a sheet or set SPREADSHEET_ID.');
  return ss;
}

function configError_(message) {
  var err = new Error(message);
  err.evenlyCode = 'config';
  return err;
}

/** Returns the tab if it exists and its header row starts with exactly the expected columns. */
function requireSheet_(ss, name, columns) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) throw configError_('Missing tab: ' + name + '. Run setup().');
  var header = sheet.getRange(1, 1, 1, columns.length).getValues()[0];
  for (var i = 0; i < columns.length; i++) {
    if (header[i] !== columns[i]) {
      throw configError_('Header mismatch in "' + name + '" at column ' + (i + 1) + '. Run setup().');
    }
  }
  return sheet;
}

function findRow_(sheet, responseId) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var values = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === responseId) return i + 2;
  }
  return 0;
}

function columnFormat_(name) {
  return name === 'duration_seconds' ? '0' : '@'; // '@' = plain text, so nothing is ever parsed as a formula or date
}

function appendRow_(sheet, columns, values) {
  var row = sheet.getLastRow() + 1;
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), LIMITS.GRID_GROWTH_ROWS);
  var range = sheet.getRange(row, 1, 1, columns.length);
  range.setNumberFormats([columns.map(columnFormat_)]);
  range.setValues([values]);
}

function respond_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function reject_(code, message, retryable) {
  Logger.log('reject ' + code + ': ' + String(message).slice(0, 140)); // never logs submitted values
  return respond_({ ok: false, code: code, retryable: retryable, message: message });
}

// ---------------------------------------------------------------- setup and admin (run from the editor)

/**
 * Creates the tabs, headers, formats and Codebook, and sets default properties.
 * Safe to run again: it only adds missing columns at the end and never reorders or deletes data.
 */
function setup() {
  var ss = getSpreadsheet_();
  var plan = [
    [TABS.live.responses, SCHEMA.RESPONSE_COLUMNS],
    [TABS.live.contacts, SCHEMA.CONTACT_COLUMNS],
    [TABS.test.responses, SCHEMA.RESPONSE_COLUMNS],
    [TABS.test.contacts, SCHEMA.CONTACT_COLUMNS]
  ];
  plan.forEach(function (item) {
    var sheet = ss.getSheetByName(item[0]) || ss.insertSheet(item[0]);
    ensureHeaders_(sheet, item[1]);
  });
  writeCodebook_(ss);

  var props = PropertiesService.getScriptProperties();
  var defaults = {
    ACCEPTING_TEST: 'true',
    ACCEPTING_LIVE: 'false', // real respondent collection stays OFF until enableLiveCollection() is run
    RATE_LIMIT_PER_MIN: String(LIMITS.DEFAULT_RATE_PER_MIN),
    DAILY_CAP: String(LIMITS.DEFAULT_DAILY_CAP)
  };
  Object.keys(defaults).forEach(function (key) {
    if (props.getProperty(key) === null) props.setProperty(key, defaults[key]);
  });
  Logger.log('Setup complete. Live collection is ' + (props.getProperty('ACCEPTING_LIVE') === 'true' ? 'ON' : 'OFF') + '.');
}

function ensureHeaders_(sheet, columns) {
  var width = sheet.getLastColumn();
  var existing = width ? sheet.getRange(1, 1, 1, width).getValues()[0] : [];
  while (existing.length && existing[existing.length - 1] === '') existing.pop();

  for (var i = 0; i < existing.length && i < columns.length; i++) {
    if (existing[i] !== columns[i]) {
      throw configError_('"' + sheet.getName() + '" has a different header at column ' + (i + 1) + '. Fix or rename that tab.');
    }
  }
  if (existing.length > columns.length) {
    // extra columns the owner added (e.g. analysis) are left alone
  } else if (existing.length < columns.length) {
    sheet.getRange(1, existing.length + 1, 1, columns.length - existing.length)
      .setValues([columns.slice(existing.length)]);
  }
  columns.forEach(function (col, idx) {
    sheet.getRange(1, idx + 1, sheet.getMaxRows(), 1).setNumberFormat(columnFormat_(col));
  });
  sheet.getRange(1, 1, 1, columns.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, columns.length).protect().setWarningOnly(true);
}

function writeCodebook_(ss) {
  var sheet = ss.getSheetByName(TABS.codebook) || ss.insertSheet(TABS.codebook);
  sheet.clear();
  var rows = [SCHEMA.CODEBOOK_HEADER].concat(SCHEMA.CODEBOOK);
  var range = sheet.getRange(1, 1, rows.length, SCHEMA.CODEBOOK_HEADER.length);
  range.setNumberFormat('@');
  range.setValues(rows);
  sheet.getRange(1, 1, 1, SCHEMA.CODEBOOK_HEADER.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
}

function enableLiveCollection() {
  PropertiesService.getScriptProperties().setProperty('ACCEPTING_LIVE', 'true');
  Logger.log('Live collection is ON.');
}

function disableLiveCollection() {
  PropertiesService.getScriptProperties().setProperty('ACCEPTING_LIVE', 'false');
  Logger.log('Live collection is OFF.');
}

function enableTestCollection() {
  PropertiesService.getScriptProperties().setProperty('ACCEPTING_TEST', 'true');
}

function disableTestCollection() {
  PropertiesService.getScriptProperties().setProperty('ACCEPTING_TEST', 'false');
}
