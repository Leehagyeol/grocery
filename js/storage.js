// localStorage 저장/불러오기. 각 키는 { version, data } 형태로 저장합니다.
// 완료 기록(history)은 리스트(items)와 별도 키라서 카드 삭제·새로운 장보기와 무관하게 유지됩니다.
import {
  SCHEMA_VERSION,
  makeId,
  migrateItems,
  sanitizeItems,
  sanitizeHistory,
  sanitizeSettings,
} from './logic.js';

const KEYS = {
  items: 'grocery.items',
  history: 'grocery.history',
  settings: 'grocery.settings',
};

/** 저장된 옛 구조를 현재 구조로 변환. SCHEMA_VERSION을 올리면 여기에 단계별 변환을 추가 */
function migrate(name, data, version) {
  if (name === 'items') return migrateItems(data, version); // v1 → v2: 카테고리 없는 품목은 '기타'
  return data;
}

function read(name) {
  try {
    const raw = localStorage.getItem(KEYS[name]);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const version = Number.isInteger(parsed.version) ? parsed.version : 1;
    return migrate(name, parsed.data, version);
  } catch {
    return null; // 손상된 값이면 기본값으로 시작
  }
}

function write(name, data) {
  try {
    localStorage.setItem(KEYS[name], JSON.stringify({ version: SCHEMA_VERSION, data }));
    return true;
  } catch (err) {
    console.warn('저장 실패', err);
    return false;
  }
}

export function loadAll() {
  const items = sanitizeItems(read('items'), makeId, Date.now());
  return {
    items,
    history: sanitizeHistory(read('history')),
    settings: sanitizeSettings(read('settings'), items),
  };
}

export const saveItems = (items) => write('items', items);
export const saveHistory = (history) => write('history', history);
export const saveSettings = (settings) => write('settings', settings);

export function saveAll({ items, history, settings }) {
  const results = [saveItems(items), saveHistory(history), saveSettings(settings)];
  return results.every(Boolean);
}

/** 브라우저가 저장 공간을 임의로 비우지 않도록 영구 저장 요청 (지원 안 되면 조용히 무시) */
export async function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      if (!already) await navigator.storage.persist();
    }
  } catch {
    /* 무시 */
  }
}
