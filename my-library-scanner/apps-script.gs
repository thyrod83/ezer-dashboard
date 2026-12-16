/**
 * 나의 서고 — 바코드 스캐너 → 도서 DB 웹앱 (Google Apps Script)
 * ─────────────────────────────────────────────────────────────
 * 사용법 (처음 한 번만):
 *   1. 구글 시트 「나의 서고 - 도서 DB」를 엽니다.
 *   2. 메뉴: 확장 프로그램 → Apps Script
 *   3. 편집기의 내용을 모두 지우고 이 코드를 그대로 붙여넣은 뒤 저장(💾)합니다.
 *   4. 배포 → 새 배포 → 유형: 웹 앱
 *        - 실행: 나
 *        - 액세스: 모든 사용자
 *      로 배포하고, 나온 …/exec 주소를 스캐너 페이지의 [설정]에 붙여넣습니다.
 *
 * 지원하는 요청 (GET 쿼리 또는 POST JSON, 모두 e.parameter / 본문에서 읽음):
 *   - action=ping                         연결 확인
 *   - action=list (기본값)                시트 전체를 {ok, books:[...]} 로 반환
 *   - action=scan&isbn=978…              ISBN 조회 → 시트에 없으면 새 행 추가, 있으면 그 행 반환
 *   - action=batch  {items:[…]}           여러 ISBN 한 번에 처리
 *   - action=sync   {books:[…]}           미니앱 「나의 서고」의 [시트로 보내기] 전체 동기화(있으면 갱신, 없으면 추가)
 *   - action=mark   {isbns:[…] or ids:[…], value:'반영됨'}  반영 표시
 */

var SHEET_NAME = '도서DB';
var SPREADSHEET_ID = ''; // 이 시트에 붙여 넣은(컨테이너 바인딩) 스크립트면 비워 두세요.

var HEAD = ['id', 'title', 'author', 'publisher', 'genre', 'format', 'heightMm', 'thicknessMm',
            'pages', 'status', 'rating', 'memo', 'isbn', 'coverUrl', 'scannedAt', 'synced'];

var UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';
var ALADIN_PRODUCT = 'https://www.aladin.co.kr/shop/wproduct.aspx?ISBN=';
var ALADIN_SEARCH = 'https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=All&SearchWord=';
var GOOGLE_BOOKS = 'https://www.googleapis.com/books/v1/volumes?q=isbn:';
var OPEN_LIBRARY = 'https://openlibrary.org/api/books?bibkeys=ISBN:';

/* ─────────────────────────── 요청 진입점 ─────────────────────────── */

function doGet(e) {
  return handle_(e, 'GET');
}

function doPost(e) {
  return handle_(e, 'POST');
}

function handle_(e, method) {
  e = e || {};
  var p = e.parameter || {};
  var body = {};
  if (method === 'POST' && e.postData && e.postData.contents) {
    try { body = JSON.parse(e.postData.contents); } catch (err) { body = {}; }
  }
  var data = {};
  for (var k in p) data[k] = p[k];
  for (var k2 in body) data[k2] = body[k2];

  var action = String(data.action || '').toLowerCase();
  if (!action) action = (method === 'POST' && data.books) ? 'sync' : 'list';

  var out;
  try {
    if (action === 'ping') {
      out = { ok: true, service: 'my-library-scanner', sheet: getSheet_().getName(), time: nowKst_() };
    } else if (action === 'list') {
      out = list_();
    } else if (action === 'scan') {
      out = withLock_(function () { return scanCore_(String(data.isbn || '')); });
    } else if (action === 'batch') {
      out = batch_(data.items || data.isbns || []);
    } else if (action === 'sync') {
      out = withLock_(function () { return sync_(data.books || []); });
    } else if (action === 'mark') {
      out = withLock_(function () { return mark_(data.isbns || [], data.ids || [], String(data.value || '반영됨')); });
    } else {
      out = { ok: false, error: '알 수 없는 action 입니다: ' + action };
    }
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return reply_(out, p.callback);
}

function reply_(obj, callback) {
  var json = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][\w$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try { return fn(); } finally { try { lock.releaseLock(); } catch (e) {} }
}

/* ─────────────────────────── 시트 읽기/쓰기 ─────────────────────────── */

function spreadsheet_() {
  if (SPREADSHEET_ID) return SpreadsheetApp.openById(SPREADSHEET_ID);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('시트를 찾을 수 없습니다. 시트의 [확장 프로그램 → Apps Script]에서 만든 스크립트인지 확인해 주세요.');
  return ss;
}

function getSheet_() {
  var ss = spreadsheet_();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    var all = ss.getSheets();
    sh = (all && all.length) ? all[0] : ss.insertSheet(SHEET_NAME);
  }
  var first = sh.getRange(1, 1, 1, HEAD.length).getValues()[0];
  if (String(first[0] || '').trim() !== 'id') {
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]);
  }
  return sh;
}

function readRows_() {
  var sh = getSheet_();
  var last = sh.getLastRow();
  if (last < 2) return { sh: sh, rows: [], startRow: 2 };
  var raw = sh.getRange(2, 1, last - 1, HEAD.length).getValues();
  var rows = [];
  for (var i = 0; i < raw.length; i++) {
    var o = {};
    for (var j = 0; j < HEAD.length; j++) o[HEAD[j]] = cellOut_(raw[i][j]);
    if (String(o.isbn || '').replace(/\D/g, '').length || String(o.title || '').trim() || String(o.id || '').trim()) {
      o._row = i + 2;
      rows.push(o);
    }
  }
  return { sh: sh, rows: rows, startRow: 2 };
}

function cellOut_(v) {
  if (v === null || v === undefined) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    try { return Utilities.formatDate(v, 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ssXXX"); } catch (e) { return v.toISOString(); }
  }
  return v;
}

function publicRow_(row) {
  var o = {};
  for (var i = 0; i < HEAD.length; i++) {
    var k = HEAD[i];
    var v = row[k];
    if (v === null || v === undefined) v = '';
    o[k] = v;
  }
  return o;
}

function list_() {
  var r = readRows_();
  var books = [];
  for (var i = 0; i < r.rows.length; i++) books.push(publicRow_(r.rows[i]));
  return { ok: true, action: 'list', count: books.length, books: books, time: nowKst_() };
}

/* ─────────────────────────── ISBN 스캔 ─────────────────────────── */

function scanCore_(rawIsbn) {
  var isbn = normalizeIsbn13_(rawIsbn);
  if (!isbn) return { ok: false, action: 'scan', isbn: String(rawIsbn || ''), error: 'ISBN 13자리(또는 10자리)가 아닙니다. 숫자를 다시 확인해 주세요.' };

  var r = readRows_();
  for (var i = 0; i < r.rows.length; i++) {
    if (digits_(r.rows[i].isbn) === isbn) {
      var ex = publicRow_(r.rows[i]);
      return {
        ok: true, action: 'scan', isbn: isbn, status: 'duplicate', found: !!String(ex.title || '').trim(),
        book: ex, source: 'sheet', message: '이미 시트에 있는 책입니다.'
      };
    }
  }

  var meta = lookupBook_(isbn) || {};
  var book = {
    id: newId_(),
    title: meta.title || '',
    author: meta.author || '',
    publisher: meta.publisher || '',
    genre: meta.genre || '',
    format: meta.format || 'paper',
    heightMm: meta.heightMm || '',
    thicknessMm: '',
    pages: meta.pages || '',
    status: 'todo',
    rating: '',
    memo: '',
    isbn: isbn,
    coverUrl: meta.cover || '',
    scannedAt: nowKst_(),
    synced: '대기'
  };
  r.sh.appendRow(HEAD.map(function (h) { return book[h]; }));
  return {
    ok: true, action: 'scan', isbn: isbn, status: 'added', found: !!book.title,
    book: book, source: meta.source || 'none',
    message: book.title ? '시트에 새 책으로 저장했습니다.' : '책 정보를 찾지 못해 ISBN만 시트에 기록했습니다.'
  };
}

function batch_(items) {
  var out = withLock_(function () {
    var results = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var isbn = (it && typeof it === 'object') ? (it.isbn || it.code || '') : it;
      try { results.push(scanCore_(isbn)); }
      catch (err) { results.push({ ok: false, isbn: String(isbn || ''), error: String((err && err.message) || err) }); }
    }
    var added = 0, dup = 0;
    for (var j = 0; j < results.length; j++) {
      if (results[j].status === 'added') added++;
      if (results[j].status === 'duplicate') dup++;
    }
    return { ok: true, action: 'batch', count: results.length, added: added, duplicates: dup, results: results };
  });
  return out;
}

/* 미니앱 「나의 서고」 [시트로 보내기] / 전체 동기화: 있는 책은 갱신, 없는 책은 추가 */
function sync_(books) {
  if (!books || !books.length) return { ok: true, action: 'sync', count: 0, added: 0, updated: 0 };
  var r = readRows_();
  var byIsbn = {}, byId = {};
  for (var i = 0; i < r.rows.length; i++) {
    var d = digits_(r.rows[i].isbn);
    if (d) byIsbn[d] = r.rows[i];
    var id = String(r.rows[i].id || '').trim();
    if (id) byId[id] = r.rows[i];
  }
  var addedRows = [], added = 0, updated = 0, now = nowKst_();

  for (var k = 0; k < books.length; k++) {
    var b = books[k] || {};
    var isbn = normalizeIsbn13_(b.isbn || b.ISBN || b.ISBN13 || '') || digits_(b.isbn || '');
    var id = String(b.id || '').trim();
    var existing = (isbn && byIsbn[isbn]) || (id && byId[id]) || null;

    var merged = {
      id: existing ? existing.id : (id || newId_()),
      title: pick_(b.title, existing && existing.title, ''),
      author: pick_(b.author, existing && existing.author, ''),
      publisher: pick_(b.publisher, existing && existing.publisher, ''),
      genre: pick_(b.genre, existing && existing.genre, ''),
      format: pick_(b.format, existing && existing.format, 'paper'),
      heightMm: pickFirst_(b, ['heightMm', 'height_mm', 'height'], existing && existing.heightMm, ''),
      thicknessMm: pickFirst_(b, ['thicknessMm', 'thickness_mm', 'thickness'], existing && existing.thicknessMm, ''),
      pages: pick_(b.pages, existing && existing.pages, ''),
      status: pick_(b.status, existing && existing.status, 'todo'),
      rating: pick_(b.rating, existing && existing.rating, ''),
      memo: pick_(b.memo, existing && existing.memo, ''),
      isbn: isbn || (existing && existing.isbn) || '',
      coverUrl: pick_(b.coverUrl || b.cover_url, existing && existing.coverUrl, ''),
      scannedAt: existing && existing.scannedAt ? existing.scannedAt : now,
      synced: '동기화'
    };
    merged.format = normFormat_(merged.format);
    merged.status = normStatus_(merged.status);

    if (existing) {
      var rowValues = HEAD.map(function (h) { return merged[h] === undefined ? '' : merged[h]; });
      r.sh.getRange(existing._row, 1, 1, HEAD.length).setValues([rowValues]);
      existing._merged = merged;
      updated++;
    } else {
      addedRows.push(HEAD.map(function (h) { return merged[h] === undefined ? '' : merged[h]; }));
      if (isbn) byIsbn[isbn] = { isbn: isbn, id: merged.id };
      added++;
    }
  }
  if (addedRows.length) {
    r.sh.getRange(r.sh.getLastRow() + 1, 1, addedRows.length, HEAD.length).setValues(addedRows);
  }
  return { ok: true, action: 'sync', count: books.length, added: added, updated: updated };
}

function mark_(isbns, ids, value) {
  var r = readRows_();
  var setI = {}, setD = {};
  for (var i = 0; i < isbns.length; i++) setI[digits_(isbns[i])] = true;
  for (var j = 0; j < ids.length; j++) setD[String(ids[j] || '').trim()] = true;
  var n = 0, col = HEAD.indexOf('synced') + 1;
  for (var k = 0; k < r.rows.length; k++) {
    var row = r.rows[k];
    if (setI[digits_(row.isbn)] || setD[String(row.id || '').trim()]) {
      r.sh.getRange(row._row, col).setValue(value);
      n++;
    }
  }
  return { ok: true, action: 'mark', updated: n, value: value };
}

/* ─────────────────────────── 도서 정보 조회 ─────────────────────────── */

function lookupBook_(isbn13) {
  var book = null;
  try { book = aladinDetail_(isbn13); } catch (e) { book = null; }
  if (book && book.title) { book.source = 'aladin'; return book; }

  try { book = googleBooks_(isbn13); } catch (e2) { book = null; }
  if (book && book.title) { book.source = 'googlebooks'; return book; }

  try { book = aladinSearch_(isbn13); } catch (e3) { book = null; }
  if (book && book.title) { book.source = 'aladin'; return book; }

  try { book = openLibrary_(isbn13); } catch (e4) { book = null; }
  if (book && book.title) { book.source = 'openlibrary'; return book; }

  return null;
}

function fetch_(url) {
  var res = UrlFetchApp.fetch(url, {
    muteHttpExceptions: true,
    followRedirects: true,
    validateHttpsCertificates: true,
    headers: {
      'User-Agent': UA,
      'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.6'
    }
  });
  return { code: res.getResponseCode(), text: res.getContentText('UTF-8') };
}

function unescapeHtml_(s) {
  return String(s || '')
    .replace(/&quot;/g, '"').replace(/&#34;/g, '"')
    .replace(/&#39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function meta_(html, prop) {
  var re = new RegExp('<meta[^>]+(?:property|name)=["\'](?:og:)?' + prop + '["\'][^>]+content=["\']([^"\']*)["\']', 'i');
  var m = html.match(re);
  if (m) return unescapeHtml_(m[1]);
  re = new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\'](?:og:)?' + prop + '["\']', 'i');
  m = html.match(re);
  return m ? unescapeHtml_(m[1]) : '';
}

function bookLd_(html) {
  var re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi, m;
  while ((m = re.exec(html))) {
    var raw = String(m[1] || '').replace(/^\s+|\s+$/g, '');
    var data = null;
    try { data = JSON.parse(raw); } catch (e) { continue; }
    var items = (data && data['@graph']) ? data['@graph'] : (Array.isArray(data) ? data : [data]);
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it) continue;
      var tp = it['@type'];
      if (tp === 'Book' || (Array.isArray(tp) && tp.indexOf('Book') >= 0)) return it;
    }
  }
  return {};
}

function personName_(node) {
  if (!node) return '';
  if (Array.isArray(node)) return node.length ? personName_(node[0]) : '';
  if (typeof node === 'object') return String(node.name || '').trim();
  return String(node).trim();
}

function mapGenre_(raw) {
  var s = String(raw || '');
  var rules = [
    ['성경', '성경/주석'], ['기독교', '신학/목회'], ['종교', '신학/목회'], ['신학', '신학/목회'],
    ['소설', '에세이/문학'], ['시/', '에세이/문학'], ['희곡', '에세이/문학'], ['에세이', '에세이/문학'], ['문학', '에세이/문학'],
    ['인문', '인문/역사'], ['역사', '인문/역사'], ['철학', '인문/역사'], ['사회', '인문/역사'], ['과학', '인문/역사'], ['예술', '인문/역사'],
    ['컴퓨터', '실용/IT'], ['경제', '실용/IT'], ['자기계발', '실용/IT'], ['요리', '실용/IT'], ['건강', '실용/IT'], ['여행', '실용/IT']
  ];
  for (var i = 0; i < rules.length; i++) {
    if (s.indexOf(rules[i][0]) >= 0) return rules[i][1];
  }
  return '';
}

function parseAladin_(html, isbn13) {
  var ld = bookLd_(html);
  var title = String(ld.name || '').trim();
  if (!title) {
    var ogt = meta_(html, 'title');
    title = String(ogt).split('|')[0].replace(/^\s+|\s+$/g, '');
  }
  if (!title) return null;

  var barcode = meta_(html, 'barcode');
  if (barcode && digits_(barcode) && digits_(barcode) !== isbn13) {
    // 알라딘은 없는 ISBN에 비슷한 책을 돌려줄 때가 있습니다. 그건 버립니다.
    return null;
  }

  var author = personName_(ld.author) || meta_(html, 'author');
  author = author.replace(/\s+,/g, ',').replace(/^\s+|\s+$/g, '');

  var publisher = personName_(ld.publisher);
  if (!publisher) {
    var pm = html.match(/"publisher"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"/);
    publisher = pm ? unescapeHtml_(pm[1]) : '';
  }

  var genreRaw = String(ld.genre || '').trim();
  if (!genreRaw) {
    var gm = html.match(/"genre"\s*:\s*"([^"]*)"/);
    genreRaw = gm ? unescapeHtml_(gm[1]) : '';
  }

  var pages = '';
  var info = html.match(/conts_info_list1["']?[^>]*>([\s\S]*?)<\/div>/);
  var scope = info ? info[1] : '';
  var pg = scope.match(/<li>\s*(\d{1,5})\s*쪽/);
  if (!pg) pg = html.match(/(\d{1,5})\s*쪽/);
  if (pg) pages = Number(pg[1]);

  var heightMm = '';
  var mm = html.match(/(\d{2,3})\s*[*x×]\s*(\d{2,3})\s*mm/);
  if (mm) heightMm = Number(mm[2]);

  var cover = meta_(html, 'image');
  if (cover) cover = cover.replace(/\/cover\d+\//, '/cover200/');

  var fmt = 'paper';
  if (/\[전자책\]/.test(title) || /EBook/i.test(String(ld.bookFormat || '')) || /"bookFormat"[^}]*EBook/i.test(html)) fmt = 'ebook';

  return {
    title: title,
    author: author,
    publisher: publisher,
    genre: mapGenre_(genreRaw) || genreRaw.slice(0, 24),
    pages: pages,
    heightMm: heightMm,
    cover: cover,
    format: fmt
  };
}

function aladinDetail_(isbn13) {
  var r = fetch_(ALADIN_PRODUCT + isbn13);
  if (r.code !== 200) return null;
  return parseAladin_(r.text, isbn13);
}

function aladinSearch_(isbn13) {
  var r = fetch_(ALADIN_SEARCH + isbn13);
  if (r.code !== 200) return null;
  var html = r.text || '';
  var re = /wproduct\.aspx\?ItemId=(\d+)/g, m, ids = [];
  while ((m = re.exec(html)) && ids.length < 6) {
    if (ids.indexOf(m[1]) < 0) ids.push(m[1]);
  }
  for (var i = 0; i < ids.length && i < 3; i++) {
    try {
      var r2 = fetch_('https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=' + ids[i]);
      if (r2.code !== 200) continue;
      var book = parseAladin_(r2.text, isbn13);
      if (book && book.title) return book;
    } catch (e) { /* 다음 후보 */ }
  }
  return null;
}

function googleBooks_(isbn13) {
  var r = fetch_(GOOGLE_BOOKS + isbn13);
  if (r.code !== 200) return null;
  var data = null;
  try { data = JSON.parse(r.text || '{}'); } catch (e) { return null; }
  var items = (data && data.items) || [];
  for (var i = 0; i < items.length; i++) {
    var vi = (items[i] && items[i].volumeInfo) || {};
    var ids = vi.industryIdentifiers || [];
    var match = false;
    for (var j = 0; j < ids.length; j++) {
      if (digits_(ids[j].identifier) === isbn13) { match = true; break; }
    }
    if (!match && ids.length) continue;
    var title = String(vi.title || '').trim();
    if (!title) continue;
    var subtitle = String(vi.subtitle || '').trim();
    if (subtitle) title = title + ': ' + subtitle;
    var authors = (vi.authors || []).join(', ');
    var genreRaw = (vi.categories || []).join(', ');
    var cover = (vi.imageLinks && (vi.imageLinks.thumbnail || vi.imageLinks.smallThumbnail)) || '';
    cover = String(cover).replace(/^http:/i, 'https:').replace(/&zoom=\d+/, '&zoom=1');
    return {
      title: title,
      author: authors,
      publisher: String(vi.publisher || ''),
      genre: mapGenre_(genreRaw) || genreRaw.slice(0, 24),
      pages: vi.pageCount || '',
      heightMm: vi.dimensions ? (parseInt(String(vi.dimensions.height || '').replace(/[^0-9]/g, ''), 10) || '') : '',
      cover: cover,
      format: /EBook/i.test(String(vi.saleInfo && vi.saleInfo.listPrice && '')) ? 'ebook' : 'paper'
    };
  }
  return null;
}

function openLibrary_(isbn13) {
  var r = fetch_(OPEN_LIBRARY + isbn13 + '&format=json&jscmd=data');
  if (r.code !== 200) return null;
  var data = null;
  try { data = JSON.parse(r.text || '{}'); } catch (e) { return null; }
  var rec = data && data['ISBN:' + isbn13];
  if (!rec) return null;
  var authors = (rec.authors || []).map(function (a) { return a.name || ''; }).filter(Boolean).join(', ');
  var publishers = (rec.publishers || []).map(function (p) { return p.name || ''; }).filter(Boolean).join(', ');
  var subjects = (rec.subjects || []).slice(0, 3).map(function (s) { return s.name || ''; }).filter(Boolean).join(', ');
  var covers = rec.cover || {};
  return {
    title: String(rec.title || '').trim(),
    author: authors,
    publisher: publishers,
    genre: mapGenre_(subjects) || subjects.slice(0, 24),
    pages: rec.number_of_pages || '',
    heightMm: '',
    cover: covers.medium || covers.small || '',
    format: 'paper'
  };
}

/* ─────────────────────────── 작은 도우미 ─────────────────────────── */

function digits_(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[^0-9]/g, '');
}

function digitsX_(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[^0-9Xx]/g, '').toUpperCase();
}

function check13_(code) {
  if (!/^\d{13}$/.test(code)) return false;
  var total = 0;
  for (var i = 0; i < 12; i++) total += Number(code.charAt(i)) * (i % 2 === 0 ? 1 : 3);
  return (10 - total % 10) % 10 === Number(code.charAt(12));
}

function normalizeIsbn13_(raw) {
  var s = digitsX_(raw);
  if (s.length === 10 && /^\d{9}[\dX]$/.test(s)) {
    var sum = 0;
    for (var i = 0; i < 10; i++) sum += (s.charAt(i) === 'X' ? 10 : Number(s.charAt(i))) * (10 - i);
    if (sum % 11 !== 0) return '';
    var core = '978' + s.slice(0, 9);
    var t = 0;
    for (var j = 0; j < 12; j++) t += Number(core.charAt(j)) * (j % 2 === 0 ? 1 : 3);
    return core + ((10 - t % 10) % 10);
  }
  var d = digits_(raw);
  if (d.length === 12) d = '0' + d; // UPC-A
  if (d.length === 13) {
    if (check13_(d) && (d.indexOf('978') === 0 || d.indexOf('979') === 0)) return d;
    return '';
  }
  return '';
}

function normFormat_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
  if (s.indexOf('전자') >= 0 || s === 'ebook' || s === 'e-book' || s === 'e') return 'ebook';
  return 'paper';
}

function normStatus_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
  if (!s) return 'todo';
  if (s.indexOf('완') === 0 || s === 'done' || s.indexOf('읽음') === 0 || s === 'read') return 'done';
  if (s.indexOf('읽는') === 0 || s === 'reading' || s === 'ing' || s.indexOf('중') === 0) return 'reading';
  return 'todo';
}

function pick_(v, fallback, def) {
  if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  if (fallback !== undefined && fallback !== null && String(fallback).trim() !== '') return fallback;
  return def;
}

function pickFirst_(obj, keys, fallback, def) {
  for (var i = 0; i < keys.length; i++) {
    var v = obj[keys[i]];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  if (fallback !== undefined && fallback !== null && String(fallback).trim() !== '') return fallback;
  return def;
}

function newId_() {
  return 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function nowKst_() {
  return Utilities.formatDate(new Date(), 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ssXXX");
}
