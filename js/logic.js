// 화면(DOM)과 분리된 순수 함수 모음.
// 브라우저(app.js)와 Node 테스트(tests/logic.test.js)에서 같이 사용합니다.
// 모든 함수는 입력 배열을 직접 바꾸지 않고 새 배열/객체를 돌려줍니다.

/** 저장 데이터·백업 파일 구조 버전. 구조를 바꾸면 올리고 storage.js의 migrate에 변환을 추가하세요. */
export const SCHEMA_VERSION = 2; // v2: 품목에 category(구매처) 추가
export const QTY_MIN = 1;
export const QTY_MAX = 99;
export const HISTORY_LIMIT = 200;
export const SHEET_LIMIT = 30;
export const SUGGEST_LIMIT = 5;
export const BACKUP_APP_ID = 'grocery';

const SEPARATOR = /[,，]/;

// ───────── 구매처(카테고리) 탭 ─────────

export const CATEGORIES = [
  { id: 'emart', label: '이마트' },
  { id: 'farmers', label: '파머스' },
  { id: 'daiso', label: '다이소' },
  { id: 'online', label: '온라인' },
  { id: 'etc', label: '기타' },
];
export const DEFAULT_CATEGORY = 'emart';
/** 카테고리가 없던 예전 데이터(v1)나 잘못된 값은 '기타'로 */
export const FALLBACK_CATEGORY = 'etc';

export function isCategory(id) {
  return CATEGORIES.some((c) => c.id === id);
}

export function categoryLabel(id) {
  return (CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1]).label;
}

export function itemsInCategory(items, category) {
  return items.filter((i) => i.category === category);
}

/** 탭에 표시할 카테고리별 미완료 개수 */
export function countActiveByCategory(items) {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, 0]));
  for (const i of items) if (!i.completed && i.category in counts) counts[i.category]++;
  return counts;
}

/** 마지막 글자의 받침 번호 (0: 받침 없음, 8: ㄹ). 한글이 아니면 -1 */
function lastJong(word) {
  const s = String(word ?? '');
  const code = s.charCodeAt(s.length - 1);
  return code >= 0xac00 && code <= 0xd7a3 ? (code - 0xac00) % 28 : -1;
}

/** 받침에 맞는 조사: josa('우유', '을', '를') → '를'. 한글이 아니면 '을(를)' */
export function josa(word, withBatchim, withoutBatchim) {
  const j = lastJong(word);
  if (j < 0) return `${withBatchim}(${withoutBatchim})`;
  return j === 0 ? withoutBatchim : withBatchim;
}

/** "다이소로", "온라인으로" — 받침 유무에 맞춰 로/으로 (ㄹ 받침은 '로') */
export function withRo(word) {
  const s = String(word ?? '');
  const j = lastJong(s);
  if (j < 0) return `${s}(으)로`;
  return s + (j === 0 || j === 8 ? '로' : '으로');
}

/**
 * 품목을 다른 구매처 탭으로 옮김. 수량·완료 여부는 그대로.
 * 옮긴 탭에서는 (미완료면) 미완료 항목들 중 맨 아래, (완료면) 맨 뒤에 놓임.
 * 반환: { items, moved: true, from: { category, index } }
 *     | { items, moved: false, reason: 'same' | 'missing' | 'duplicate' }
 */
export function moveItem(items, id, category) {
  const index = items.findIndex((i) => i.id === id);
  if (index < 0 || !isCategory(category)) return { items, moved: false, reason: 'missing' };
  const item = items[index];
  if (item.category === category) return { items, moved: false, reason: 'same' };
  if (items.some((i) => i.category === category && isSameName(i.name, item.name))) {
    return { items, moved: false, reason: 'duplicate' };
  }
  const next = items.slice();
  next.splice(index, 1);
  const movedItem = { ...item, category };
  const at = item.completed ? next.length : lastIncompleteIndex(next, category) + 1;
  next.splice(at, 0, movedItem);
  return { items: next, moved: true, from: { category: item.category, index } };
}

/** moveItem 되돌리기: 원래 탭의 원래 위치로 (그사이 원래 탭에 같은 이름이 생겼으면 그대로 둠) */
export function undoMove(items, id, from) {
  const index = items.findIndex((i) => i.id === id);
  if (index < 0) return items;
  const item = items[index];
  if (items.some((i) => i.id !== id && i.category === from.category && isSameName(i.name, item.name))) {
    return items;
  }
  const next = items.slice();
  next.splice(index, 1);
  next.splice(Math.min(from.index, next.length), 0, { ...item, category: from.category });
  return next;
}

/** 저장된 탭이 없을 때 처음 열 탭: 미완료 품목이 있는 첫 탭 → 품목이 있는 첫 탭 → 이마트 */
export function pickInitialCategory(items) {
  const withActive = CATEGORIES.find((c) => items.some((i) => i.category === c.id && !i.completed));
  if (withActive) return withActive.id;
  const withAny = CATEGORIES.find((c) => items.some((i) => i.category === c.id));
  return withAny ? withAny.id : DEFAULT_CATEGORY;
}

// ───────── 이름 ─────────

/** 화면에 보여줄 이름: 앞뒤 공백 제거 */
export function cleanName(name) {
  return String(name ?? '').normalize('NFC').trim();
}

/** 비교용 키: 앞뒤 공백 제거 + 대소문자 무시 */
export function normalizeName(name) {
  return cleanName(name).toLocaleLowerCase();
}

export function isSameName(a, b) {
  return normalizeName(a) === normalizeName(b);
}

// ───────── 입력 분리 ─────────

/** "우유, 계란，두부" → ["우유", "계란", "두부"] (빈 조각·목록 내 중복 제거) */
export function splitInput(text) {
  const seen = new Set();
  const out = [];
  for (const part of String(text ?? '').split(SEPARATOR)) {
    const name = cleanName(part);
    if (!name) continue;
    const key = normalizeName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function hasSeparator(text) {
  return SEPARATOR.test(String(text ?? ''));
}

/** 마지막 쉼표 뒤 텍스트(앞뒤 공백 제거) */
export function lastToken(text) {
  const parts = String(text ?? '').split(SEPARATOR);
  return cleanName(parts[parts.length - 1]);
}

/** 마지막 쉼표 뒤 부분만 name으로 바꾸고 ", "를 붙임. "우유, 계" + "계란" → "우유, 계란, " */
export function replaceLastToken(text, name) {
  const s = String(text ?? '');
  let cut = -1;
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === ',' || s[i] === '，') { cut = i; break; }
  }
  const prefix = cut >= 0 ? s.slice(0, cut + 1) + ' ' : '';
  return `${prefix}${cleanName(name)}, `;
}

// ───────── 수량 ─────────

/** 1~99 정수로 보정. 숫자가 아니면 1 */
export function clampQuantity(n) {
  if (n === null || n === undefined || n === '' || typeof n === 'boolean') return QTY_MIN;
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return QTY_MIN;
  return Math.min(QTY_MAX, Math.max(QTY_MIN, v));
}

export function changeQuantity(items, id, delta) {
  return items.map((it) =>
    it.id === id ? { ...it, quantity: clampQuantity(clampQuantity(it.quantity) + delta) } : it,
  );
}

// ───────── 품목 추가 / 완료 ─────────

export function makeId() {
  // crypto.randomUUID는 http(사설 IP) 접속에서는 없으므로 직접 생성
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function lastIncompleteIndex(items, category) {
  for (let i = items.length - 1; i >= 0; i--) {
    if (!items[i].completed && items[i].category === category) return i;
  }
  return -1;
}

/**
 * 이름 목록을 해당 카테고리(탭)에 추가. 중복 판단은 같은 카테고리 안에서만.
 * - 미완료로 이미 있으면: 그대로 두고 action 'exists'
 * - 완료로 있으면: 미완료로 되돌리고 action 'reactivated' (수량 유지)
 * - 없으면: 그 탭의 미완료 항목들 중 맨 아래에 수량 1로 추가, action 'added'
 */
export function addNames(items, names, now, genId = makeId, category = DEFAULT_CATEGORY) {
  const next = items.slice();
  const results = [];
  for (const raw of names) {
    const name = cleanName(raw);
    if (!name) continue;
    const key = normalizeName(name);
    const idx = next.findIndex((it) => it.category === category && normalizeName(it.name) === key);
    if (idx >= 0) {
      const it = next[idx];
      if (it.completed) {
        next[idx] = { ...it, completed: false, completedAt: null };
        results.push({ id: it.id, name: it.name, action: 'reactivated' });
      } else {
        results.push({ id: it.id, name: it.name, action: 'exists' });
      }
      continue;
    }
    const item = { id: genId(), name, category, quantity: 1, completed: false, createdAt: now, completedAt: null };
    next.splice(lastIncompleteIndex(next, category) + 1, 0, item);
    results.push({ id: item.id, name, action: 'added' });
  }
  return { items: next, results };
}

export function setCompleted(items, id, completed, now) {
  return items.map((it) =>
    it.id === id ? { ...it, completed: !!completed, completedAt: completed ? now : null } : it,
  );
}

// ───────── 완료 기록 ─────────

function trimHistory(history) {
  if (history.length <= HISTORY_LIMIT) return history;
  return history
    .slice()
    .sort((a, b) => b.lastCompletedAt - a.lastCompletedAt)
    .slice(0, HISTORY_LIMIT);
}

/** 완료 1번 = 1회. 같은 이름은 합치고 시각 갱신, 200개 넘으면 오래된 것부터 정리 */
export function recordCompletion(history, name, now) {
  const display = cleanName(name);
  const key = normalizeName(name);
  if (!key) return history;
  const idx = history.findIndex((h) => h.key === key);
  let next;
  if (idx >= 0) {
    next = history.slice();
    const h = next[idx];
    next[idx] = { ...h, name: display, lastCompletedAt: now, count: h.count + 1 };
  } else {
    next = [...history, { key, name: display, lastCompletedAt: now, count: 1 }];
  }
  return trimHistory(next);
}

export function recentList(history, limit = SHEET_LIMIT) {
  return history
    .slice()
    .sort((a, b) => b.lastCompletedAt - a.lastCompletedAt)
    .slice(0, limit);
}

export function frequentList(history, limit = SHEET_LIMIT) {
  return history
    .slice()
    .sort((a, b) => b.count - a.count || b.lastCompletedAt - a.lastCompletedAt)
    .slice(0, limit);
}

// ───────── 자동완성 ─────────

/** query가 포함된 기록 중 앞부분 일치 우선 → 많이 산 순(같으면 최근 순). 현재 미완료 품목은 제외 */
export function suggest(history, items, query, limit = SUGGEST_LIMIT) {
  const q = normalizeName(query);
  if (!q) return [];
  const active = new Set(items.filter((i) => !i.completed).map((i) => normalizeName(i.name)));
  return history
    .filter((h) => h.key.includes(q) && !active.has(h.key))
    .sort(
      (a, b) =>
        Number(b.key.startsWith(q)) - Number(a.key.startsWith(q)) ||
        b.count - a.count ||
        b.lastCompletedAt - a.lastCompletedAt,
    )
    .slice(0, limit);
}

// ───────── 화면 순서 ─────────

/** 정렬 켜짐: 미완료(원래 순서) + 완료(완료한 순서). 꺼짐: 원래 순서 그대로 */
export function displayOrder(items, sortCompletedToBottom) {
  if (!sortCompletedToBottom) return items.slice();
  const active = items.filter((i) => !i.completed);
  const done = items
    .filter((i) => i.completed)
    .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0));
  return [...active, ...done];
}

// ───────── 삭제 / 되돌리기 ─────────

/** predicate에 맞는 항목 제거. 되돌리기용으로 원래 인덱스를 함께 돌려줌 */
export function removeItems(items, predicate) {
  const kept = [];
  const removed = [];
  items.forEach((item, index) => {
    if (predicate(item)) removed.push({ item, index });
    else kept.push(item);
  });
  return { items: kept, removed };
}

/** removeItems로 지운 항목을 원래 위치·상태·수량 그대로 복원 */
export function restoreItems(items, removed) {
  const next = items.slice();
  const sorted = removed.slice().sort((a, b) => a.index - b.index);
  for (const { item, index } of sorted) {
    // 그사이 같은 id나, 같은 탭에 같은 이름이 다시 생겼으면 중복을 만들지 않음
    const dup = (i) => i.id === item.id || (i.category === item.category && isSameName(i.name, item.name));
    if (next.some(dup)) continue;
    next.splice(Math.min(index, next.length), 0, item);
  }
  return next;
}

// ───────── 데이터 정규화 (저장값 로드·백업 불러오기 공용) ─────────

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;

export function sanitizeItems(list, genId = makeId, now = Date.now()) {
  if (!Array.isArray(list)) return [];
  const ids = new Set();
  const names = new Set();
  const out = [];
  for (const raw of list) {
    if (!isObj(raw)) continue;
    const name = cleanName(typeof raw.name === 'string' ? raw.name : '');
    if (!name) continue;
    const category = isCategory(raw.category) ? raw.category : FALLBACK_CATEGORY;
    const key = `${category}|${normalizeName(name)}`; // 같은 탭 안에서만 중복 제거
    if (names.has(key)) continue;
    names.add(key);
    let id = typeof raw.id === 'string' && raw.id ? raw.id : '';
    if (!id || ids.has(id)) id = genId();
    ids.add(id);
    const completed = raw.completed === true;
    out.push({
      id,
      name,
      category,
      quantity: clampQuantity(raw.quantity),
      completed,
      createdAt: isTime(raw.createdAt) ? raw.createdAt : now,
      completedAt: completed ? (isTime(raw.completedAt) ? raw.completedAt : now) : null,
    });
  }
  return out;
}

export function sanitizeHistory(list) {
  if (!Array.isArray(list)) return [];
  const map = new Map();
  for (const raw of list) {
    if (!isObj(raw)) continue;
    const name = cleanName(typeof raw.name === 'string' ? raw.name : '');
    if (!name) continue;
    const key = normalizeName(name);
    const entry = {
      key,
      name,
      lastCompletedAt: isTime(raw.lastCompletedAt) ? raw.lastCompletedAt : 0,
      count: Number.isInteger(raw.count) && raw.count > 0 ? raw.count : 1,
    };
    const prev = map.get(key);
    if (prev) {
      const newer = entry.lastCompletedAt > prev.lastCompletedAt ? entry : prev;
      map.set(key, { ...newer, count: prev.count + entry.count });
    } else {
      map.set(key, entry);
    }
  }
  return trimHistory([...map.values()]);
}

export function defaultSettings() {
  return { sortCompletedToBottom: true, activeCategory: DEFAULT_CATEGORY };
}

/** items: 저장된 탭이 없을 때 처음 열 탭을 고르는 데 사용 */
export function sanitizeSettings(raw, items = []) {
  const s = defaultSettings();
  if (isObj(raw) && typeof raw.sortCompletedToBottom === 'boolean') {
    s.sortCompletedToBottom = raw.sortCompletedToBottom;
  }
  s.activeCategory = isObj(raw) && isCategory(raw.activeCategory) ? raw.activeCategory : pickInitialCategory(items);
  return s;
}

// ───────── 백업 ─────────

export function createBackup({ items, history, settings }, now = Date.now()) {
  return {
    app: BACKUP_APP_ID,
    version: SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    items,
    history,
    settings,
  };
}

/** grocery-backup-2026-11-22.json (로컬 날짜 기준) */
export function backupFileName(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `grocery-backup-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}.json`;
}

/**
 * 백업 파일 내용 검증. 성공 시 정규화된 데이터를, 실패 시 한국어 오류 메시지를 돌려줌.
 * 수량이 없거나 범위를 벗어나면 1~99로 보정.
 */
export function validateBackup(obj, genId = makeId, now = Date.now()) {
  const fail = (error) => ({ ok: false, error });
  if (!isObj(obj) || obj.app !== BACKUP_APP_ID) return fail('장보기 백업 파일이 아니에요.');
  if (!Number.isInteger(obj.version) || obj.version < 1) return fail('백업 파일의 버전 정보가 올바르지 않아요.');
  if (obj.version > SCHEMA_VERSION) return fail('더 새로운 버전의 앱에서 만든 백업이에요. 앱을 업데이트한 뒤 다시 시도해 주세요.');
  if (!Array.isArray(obj.items) || !Array.isArray(obj.history)) {
    return fail('백업 파일의 내용이 올바르지 않아요.');
  }
  const items = sanitizeItems(migrateItems(obj.items, obj.version), genId, now);
  return {
    ok: true,
    data: {
      items,
      history: sanitizeHistory(obj.history),
      settings: sanitizeSettings(obj.settings, items),
    },
  };
}

/**
 * 예전 구조의 품목 배열을 현재 구조로 변환 (저장값 로드·백업 불러오기 공용).
 * 구조가 바뀌면 여기에 단계별 변환을 추가하세요.
 */
export function migrateItems(items, fromVersion) {
  if (!Array.isArray(items)) return items;
  let out = items;
  if (fromVersion < 2) {
    // v1 → v2: 카테고리가 없던 품목은 '기타' 탭으로
    out = out.map((i) => (isObj(i) ? { ...i, category: FALLBACK_CATEGORY } : i));
  }
  return out;
}
