// 화면 렌더링과 이벤트 연결 (진입점)
import {
  QTY_MIN,
  QTY_MAX,
  normalizeName,
  splitInput,
  hasSeparator,
  lastToken,
  replaceLastToken,
  changeQuantity,
  addNames,
  setCompleted,
  recordCompletion,
  recentList,
  frequentList,
  suggest,
  displayOrder,
  removeItems,
  restoreItems,
  CATEGORIES,
  categoryLabel,
  itemsInCategory,
  countActiveByCategory,
  moveItem,
  undoMove,
  withRo,
  josa,
} from './logic.js';
import { loadAll, saveItems, saveHistory, saveSettings, saveAll, requestPersist } from './storage.js';
import { attachSwipe } from './swipe.js';
import { exportBackup, readBackupFile } from './backup.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const listEl = $('list');
const listWrap = $('listWrap');
const emptyEl = $('empty');
const newTripBtn = $('newTripBtn');
const menuBtn = $('menuBtn');
const menuEl = $('menu');
const sortToggle = $('sortToggle');
const input = $('input');
const addBtn = $('addBtn');
const suggestEl = $('suggest');
const toastEl = $('toast');
const toastMsg = $('toastMsg');
const toastUndo = $('toastUndo');
const recentBtn = $('recentBtn');
const sheetEl = $('sheet');
const sheetBackdrop = $('sheetBackdrop');
const sheetList = $('sheetList');
const sheetEmpty = $('sheetEmpty');
const sheetClose = $('sheetClose');
const tabRecent = $('tabRecent');
const tabFreq = $('tabFreq');
const fileInput = $('fileInput');
const srEl = $('sr');
const cardTpl = $('cardTpl');
const catTabsEl = $('catTabs');
const sheetDest = $('sheetDest');
const moveSheet = $('moveSheet');
const moveName = $('moveName');
const moveList = $('moveList');
const moveClose = $('moveClose');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionOK = () => !reducedMotion.matches;

let state = loadAll();
const rows = new Map(); // id → <li>

// 현재 열린 구매처 탭
const activeCat = () => state.settings.activeCategory;
const currentItems = () => itemsInCategory(state.items, activeCat());

// ───────── 상태 변경 ─────────

function setItems(items) {
  state.items = items;
  saveItems(items);
}

function addFromNames(names) {
  if (!names.length) return [];
  const { items, results } = addNames(state.items, names, Date.now(), undefined, activeCat());
  setItems(items);
  render();
  const dup = results.filter((r) => r.action !== 'added');
  const added = results.filter((r) => r.action === 'added');
  // 중복: 기존 카드로 스크롤 + 강조 / 새 카드: 보이도록 스크롤
  requestAnimationFrame(() => {
    if (dup.length) {
      scrollToRow(dup[0].id);
      dup.forEach((r) => flashRow(r.id));
    } else if (added.length) {
      scrollToRow(added[added.length - 1].id);
    }
  });
  return results;
}

function toggleItem(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  const now = Date.now();
  const completing = !item.completed;
  if (completing) {
    state.history = recordCompletion(state.history, item.name, now);
    saveHistory(state.history);
  }
  setItems(setCompleted(state.items, id, completing, now));
  render();
}

function changeQty(id, delta) {
  setItems(changeQuantity(state.items, id, delta));
  render({ animate: false });
  const item = state.items.find((i) => i.id === id);
  if (item) announce(`${item.name} 수량 ${item.quantity}개`);
}

function deleteItem(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  const { items, removed } = removeItems(state.items, (i) => i.id === id);
  setItems(items);
  render();
  showToast(`‘${item.name}’ 삭제했어요`, () => restoreItems(state.items, removed));
}

function moveToCategory(id, category) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  const r = moveItem(state.items, id, category);
  if (!r.moved) {
    if (r.reason === 'duplicate') {
      showToast(`${categoryLabel(category)}에 이미 ‘${item.name}’${josa(item.name, '이', '가')} 있어요`);
    }
    return;
  }
  setItems(r.items);
  render();
  showToast(`‘${item.name}’ → ${withRo(categoryLabel(category))} 옮겼어요`, () => undoMove(state.items, id, r.from));
}

// 현재 탭의 완료 항목만 정리 (다른 탭은 그대로)
function newTrip() {
  const cat = activeCat();
  const { items, removed } = removeItems(state.items, (i) => i.completed && i.category === cat);
  if (!removed.length) return;
  setItems(items);
  render();
  showToast(`${categoryLabel(cat)}에서 완료한 품목 ${removed.length}개를 정리했어요`, () =>
    restoreItems(state.items, removed),
  );
}

// ───────── 구매처 탭 ─────────

const catTabs = new Map(); // id → { btn, count }

function buildCategoryTabs() {
  for (const c of CATEGORIES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-tab';
    btn.id = `cat-${c.id}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-controls', 'list');
    btn.dataset.cat = c.id;
    const label = document.createElement('span');
    label.textContent = c.label;
    const count = document.createElement('span');
    count.className = 'cat-count';
    btn.append(label, count);
    catTabsEl.append(btn);
    catTabs.set(c.id, { btn, count, label: c.label });
  }
}

function updateCategoryTabs() {
  const counts = countActiveByCategory(state.items);
  for (const [id, t] of catTabs) {
    const selected = id === activeCat();
    t.btn.setAttribute('aria-selected', String(selected));
    t.btn.tabIndex = selected ? 0 : -1;
    t.count.textContent = counts[id] ? String(counts[id]) : '';
    t.btn.setAttribute('aria-label', counts[id] ? `${t.label}, 남은 품목 ${counts[id]}개` : t.label);
  }
  listEl.setAttribute('aria-labelledby', `cat-${activeCat()}`);
  const label = categoryLabel(activeCat());
  input.placeholder = `${label}에 추가 (쉼표로 여러 개)`;
  input.setAttribute('aria-label', `${label}에 추가할 품목 입력`);
  emptyEl.textContent = `${label}에서 살 품목을 추가해보세요`;
}

function setCategory(id) {
  if (id === activeCat() || !catTabs.has(id)) return;
  state.settings = { ...state.settings, activeCategory: id };
  saveSettings(state.settings);
  listWrap.scrollTop = 0;
  render({ animate: false }); // 탭 전환은 애니메이션 없이 즉시
  updateSuggest();
}

catTabsEl.addEventListener('click', (e) => {
  const btn = e.target.closest('.cat-tab');
  if (btn) setCategory(btn.dataset.cat);
});

// 입력 중에 탭을 바꿔도 키보드가 내려가지 않게
catTabsEl.addEventListener('pointerdown', (e) => {
  if (document.activeElement === input) e.preventDefault();
});

// ───────── 리스트 렌더링 ─────────

function createRow(item) {
  const el = cardTpl.content.firstElementChild.cloneNode(true);
  el.dataset.id = item.id;
  el._r = {
    check: el.querySelector('.check'),
    nameBtn: el.querySelector('.name-btn'),
    name: el.querySelector('.name'),
    minus: el.querySelector('.minus'),
    plus: el.querySelector('.plus'),
    num: el.querySelector('.qty-num'),
    done: el.querySelector('.qty-done'),
    del: el.querySelector('.del'),
  };
  return el;
}

function updateRow(el, item) {
  const r = el._r;
  const key = `${item.name}|${item.quantity}|${item.completed}`;
  if (el._key === key) return;
  el._key = key;
  el.classList.toggle('done', item.completed);
  r.name.textContent = item.name;
  r.nameBtn.setAttribute('aria-label', `${item.name}, 다른 구매처로 옮기기`);
  r.check.setAttribute('aria-checked', String(item.completed));
  r.check.setAttribute('aria-label', `${item.name} 완료`);
  r.num.textContent = String(item.quantity);
  r.minus.disabled = item.quantity <= QTY_MIN;
  r.plus.disabled = item.quantity >= QTY_MAX;
  r.minus.setAttribute('aria-label', `${item.name} 수량 줄이기`);
  r.plus.setAttribute('aria-label', `${item.name} 수량 늘리기`);
  r.done.textContent = `${item.quantity}개`;
  r.del.setAttribute('aria-label', `${item.name} 삭제`);
}

function leaveRow(el, animate) {
  el.classList.add('leaving');
  el.style.pointerEvents = 'none';
  if (!animate || !el.animate) {
    el.remove();
    return;
  }
  const h = el.offsetHeight;
  const anim = el.animate(
    [
      { height: `${h}px`, marginBottom: '8px', opacity: 1 },
      { height: '0px', marginBottom: '0px', opacity: 0 },
    ],
    { duration: 220, easing: 'ease-in', fill: 'forwards' },
  );
  const done = () => el.remove();
  anim.onfinish = done;
  setTimeout(done, 400); // onfinish가 오지 않는 경우 대비
}

function render({ animate = true } = {}) {
  const visible = currentItems();
  const order = displayOrder(visible, state.settings.sortCompletedToBottom);
  const flip = animate && motionOK() && !!listEl.animate;

  // FLIP: 바뀌기 전 위치 기록
  const before = new Map();
  if (flip) for (const [id, el] of rows) before.set(id, el.getBoundingClientRect().top);

  const ids = new Set(order.map((i) => i.id));
  for (const [id, el] of rows) {
    if (!ids.has(id)) {
      rows.delete(id);
      leaveRow(el, flip);
    }
  }

  const entering = [];
  for (const item of order) {
    let el = rows.get(item.id);
    if (!el) {
      el = createRow(item);
      rows.set(item.id, el);
      entering.push(el);
    }
    updateRow(el, item);
  }

  // DOM 순서 맞추기 (사라지는 중인 카드는 건너뜀)
  let cursor = listEl.firstElementChild;
  for (const item of order) {
    const el = rows.get(item.id);
    while (cursor && cursor.classList.contains('leaving')) cursor = cursor.nextElementSibling;
    if (cursor === el) {
      cursor = el.nextElementSibling;
      continue;
    }
    listEl.insertBefore(el, cursor);
  }

  if (flip) {
    for (const [id, top] of before) {
      const el = rows.get(id);
      if (!el) continue;
      const dy = top - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) {
        el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], {
          duration: 260,
          easing: 'cubic-bezier(.2,.8,.2,1)',
        });
      }
    }
    for (const el of entering) {
      el.animate(
        [
          { opacity: 0, transform: 'translateY(8px) scale(.98)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'ease-out' },
      );
    }
  }

  emptyEl.hidden = order.length > 0;
  newTripBtn.disabled = !visible.some((i) => i.completed);
  sortToggle.setAttribute('aria-checked', String(state.settings.sortCompletedToBottom));
  updateCategoryTabs();
  if (sheetOpen) renderSheet();
}

function scrollToRow(id) {
  const el = rows.get(id);
  if (!el) return;
  el.scrollIntoView({ block: 'nearest', behavior: motionOK() ? 'smooth' : 'auto' });
}

function flashRow(id) {
  const card = rows.get(id)?.querySelector('.card');
  if (!card) return;
  card.classList.remove('flash');
  void card.offsetWidth; // 애니메이션 다시 시작
  card.classList.add('flash');
  card.addEventListener('animationend', () => card.classList.remove('flash'), { once: true });
}

function announce(text) {
  srEl.textContent = '';
  requestAnimationFrame(() => {
    srEl.textContent = text;
  });
}

// 카드 버튼 (이벤트 위임)
listEl.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  const row = e.target.closest('.card-row');
  if (!btn || !row || row.classList.contains('leaving')) return;
  const id = row.dataset.id;
  if (btn.classList.contains('check')) toggleItem(id);
  else if (btn.classList.contains('plus')) changeQty(id, +1);
  else if (btn.classList.contains('minus')) changeQty(id, -1);
  else if (btn.classList.contains('del')) deleteItem(id);
  else if (btn.classList.contains('name-btn')) openMoveSheet(id);
});

attachSwipe(listEl, {
  onSwipeRight: (id) => toggleItem(id),
  onSwipeLeft: (id) => deleteItem(id),
});

// ───────── 입력 (한글 조합 처리 포함) ─────────

let composing = false;
let pendingEnter = false;

function submitInput() {
  const names = splitInput(input.value);
  input.value = '';
  updateSuggest();
  if (names.length) addFromNames(names);
}

// 조합 중이면 조합을 확정한 뒤(다음 틱) 실행
function runAfterComposition(fn) {
  if (!composing) {
    fn();
    return;
  }
  // blur로 조합을 확정하고 같은 탭 동작 안에서 다시 focus → 키보드 유지
  input.blur();
  input.focus({ preventScroll: true });
  setTimeout(fn, 0);
}

input.addEventListener('compositionstart', () => {
  composing = true;
});

input.addEventListener('compositionend', () => {
  composing = false;
  if (pendingEnter) {
    setTimeout(() => {
      if (!pendingEnter) return;
      pendingEnter = false;
      submitInput();
    }, 0);
  }
});

input.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.keyCode !== 13) return;
  e.preventDefault();
  if (e.isComposing || composing || e.keyCode === 229) {
    // 조합 중 return: compositionend 이후 한 번만 제출
    pendingEnter = true;
    setTimeout(() => {
      if (pendingEnter && !composing) {
        pendingEnter = false;
        submitInput();
      }
    }, 50);
    return;
  }
  pendingEnter = false;
  submitInput();
});

input.addEventListener('input', updateSuggest);
input.addEventListener('focus', updateSuggest);
input.addEventListener('blur', () => {
  setTimeout(() => {
    if (document.activeElement !== input) suggestEl.hidden = true;
  }, 0);
});

// 버튼을 눌러도 입력창 포커스(키보드)가 유지되도록:
// 누르는 순간 입력창에 포커스가 있었는지 기억하고, 포커스 이동을 막은 뒤 click에서 다시 focus
let inputHadFocus = false;
const keepFocus = (e) => {
  if (e.type === 'pointerdown') inputHadFocus = document.activeElement === input;
  if (document.activeElement === input) e.preventDefault();
};
for (const el of [addBtn, suggestEl, toastUndo]) {
  el.addEventListener('pointerdown', keepFocus);
  el.addEventListener('mousedown', keepFocus);
}
const refocusInput = () => {
  if (inputHadFocus || document.activeElement === input) input.focus({ preventScroll: true });
};

addBtn.addEventListener('click', () => {
  refocusInput();
  runAfterComposition(() => {
    submitInput();
    refocusInput();
  });
});

function updateSuggest() {
  const value = input.value;
  const query = hasSeparator(value) ? lastToken(value) : value.trim();
  const list = document.activeElement === input && query ? suggest(state.history, currentItems(), query) : [];
  if (!list.length) {
    suggestEl.hidden = true;
    suggestEl.replaceChildren();
    return;
  }
  const chips = list.map((h) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = h.name;
    b.dataset.name = h.name;
    b.setAttribute('aria-label', `${h.name} 추가`);
    return b;
  });
  suggestEl.replaceChildren(...chips);
  suggestEl.hidden = false;
  suggestEl.scrollLeft = 0;
}

suggestEl.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const name = chip.dataset.name;
  refocusInput();
  runAfterComposition(() => {
    if (hasSeparator(input.value)) {
      // 여러 개 입력 중: 마지막 조각만 완성
      input.value = replaceLastToken(input.value, name);
      const end = input.value.length;
      try { input.setSelectionRange(end, end); } catch { /* 무시 */ }
      updateSuggest();
    } else {
      input.value = '';
      updateSuggest();
      addFromNames([name]);
    }
    refocusInput();
  });
});

// ───────── 되돌리기 알림 ─────────

let toastTimer = 0;
let undoAction = null; // 되돌리기: 현재 items를 받아 되돌린 items를 돌려주는 함수

function showToast(message, undo = null) {
  clearTimeout(toastTimer);
  undoAction = undo;
  toastMsg.textContent = message;
  toastUndo.hidden = !undo;
  toastEl.classList.add('show');
  toastTimer = setTimeout(hideToast, 4000);
}

function hideToast() {
  clearTimeout(toastTimer);
  toastEl.classList.remove('show');
  undoAction = null;
}

toastUndo.addEventListener('click', () => {
  if (!undoAction) return;
  const undo = undoAction;
  hideToast();
  setItems(undo());
  render();
});

// ───────── 헤더 / 메뉴 ─────────

newTripBtn.addEventListener('click', newTrip);

function setMenu(open) {
  menuEl.classList.toggle('open', open);
  menuBtn.setAttribute('aria-expanded', String(open));
}

menuBtn.addEventListener('click', () => setMenu(!menuEl.classList.contains('open')));

document.addEventListener(
  'pointerdown',
  (e) => {
    if (menuEl.classList.contains('open') && !menuEl.contains(e.target) && !menuBtn.contains(e.target)) {
      setMenu(false);
    }
  },
  true,
);

sortToggle.addEventListener('click', () => {
  state.settings = { ...state.settings, sortCompletedToBottom: !state.settings.sortCompletedToBottom };
  saveSettings(state.settings);
  render();
});

$('exportBtn').addEventListener('click', async () => {
  setMenu(false);
  try {
    const result = await exportBackup(state);
    if (result === 'downloaded') showToast('백업 파일을 내보냈어요');
  } catch {
    showToast('백업을 내보내지 못했어요');
  }
});

$('importBtn').addEventListener('click', () => {
  setMenu(false);
  fileInput.value = '';
  fileInput.click();
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  const result = await readBackupFile(file);
  if (!result.ok) {
    showToast(result.error);
    return;
  }
  if (!window.confirm('현재 데이터를 백업 내용으로 바꿀까요?')) return;
  state = result.data;
  saveAll(state);
  hideToast();
  render({ animate: false });
  showToast(`백업을 불러왔어요 (품목 ${state.items.length}개)`);
});

// ───────── 최근 항목 시트 ─────────

let sheetOpen = false;
let sheetTab = 'recent';
let addedInSheet = new Set();

function openSheet() {
  setMenu(false);
  sheetOpen = true;
  addedInSheet = new Set();
  app.classList.add('sheet-open');
  sheetEl.classList.add('open');
  renderSheet();
  sheetList.scrollTop = 0;
  sheetClose.focus({ preventScroll: true });
}

function closeSheet() {
  if (!sheetOpen) return;
  sheetOpen = false;
  app.classList.remove('sheet-open');
  sheetEl.classList.remove('open');
  recentBtn.focus({ preventScroll: true });
}

function setTab(tab) {
  sheetTab = tab;
  tabRecent.setAttribute('aria-selected', String(tab === 'recent'));
  tabFreq.setAttribute('aria-selected', String(tab === 'freq'));
  sheetList.setAttribute('aria-labelledby', tab === 'recent' ? 'tabRecent' : 'tabFreq');
  renderSheet();
  sheetList.scrollTop = 0;
}

function renderSheet() {
  const entries = sheetTab === 'recent' ? recentList(state.history) : frequentList(state.history);
  sheetEmpty.hidden = entries.length > 0;
  sheetList.hidden = entries.length === 0;
  sheetDest.textContent = `누르면 ${categoryLabel(activeCat())}에 추가돼요`;
  // "목록에 있음"은 현재 탭 기준
  const active = new Set(currentItems().filter((i) => !i.completed).map((i) => normalizeName(i.name)));
  const rowsHtml = entries.map((h) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sheet-row';
    b.dataset.key = h.key;
    const name = document.createElement('span');
    name.className = 'sr-name';
    name.textContent = h.name;
    b.append(name);
    if (sheetTab === 'freq') {
      const c = document.createElement('span');
      c.className = 'sr-count';
      c.textContent = `${h.count}회`;
      b.append(c);
    }
    let status = '';
    if (addedInSheet.has(h.key) && active.has(h.key)) status = '추가됨';
    else if (active.has(h.key)) status = '목록에 있음';
    if (status) {
      const s = document.createElement('span');
      s.className = `sr-status${status === '추가됨' ? ' added' : ''}`;
      s.textContent = status;
      b.append(s);
      b.disabled = true;
    }
    li.append(b);
    return li;
  });
  sheetList.replaceChildren(...rowsHtml);
}

recentBtn.addEventListener('click', openSheet);
sheetClose.addEventListener('click', closeSheet);
sheetBackdrop.addEventListener('click', () => {
  closeSheet();
  closeMoveSheet();
});
tabRecent.addEventListener('click', () => setTab('recent'));
tabFreq.addEventListener('click', () => setTab('freq'));

sheetList.addEventListener('click', (e) => {
  const b = e.target.closest('.sheet-row');
  if (!b || b.disabled) return;
  const entry = state.history.find((h) => h.key === b.dataset.key);
  if (!entry) return;
  addedInSheet.add(entry.key);
  addFromNames([entry.name]); // render()가 시트도 다시 그림
});

// ───────── 구매처 옮기기 시트 ─────────

let moveId = null;

function openMoveSheet(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  setMenu(false);
  moveId = id;
  moveName.textContent = `‘${item.name}’${josa(item.name, '을', '를')} 옮길 곳을 고르세요`;
  const rowsEls = CATEGORIES.map((c) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sheet-row';
    b.dataset.cat = c.id;
    const name = document.createElement('span');
    name.className = 'sr-name';
    name.textContent = c.label;
    b.append(name);
    if (c.id === item.category) {
      const s = document.createElement('span');
      s.className = 'sr-status';
      s.textContent = '지금 여기';
      b.append(s);
      b.disabled = true;
    }
    li.append(b);
    return li;
  });
  moveList.replaceChildren(...rowsEls);
  app.classList.add('sheet-open');
  moveSheet.classList.add('open');
  moveClose.focus({ preventScroll: true });
}

function closeMoveSheet({ restoreFocus = true } = {}) {
  if (moveId === null) return;
  const id = moveId;
  moveId = null;
  moveSheet.classList.remove('open');
  if (!sheetOpen) app.classList.remove('sheet-open');
  // 취소했으면 포커스를 원래 카드의 이름 버튼으로 돌려줌
  if (restoreFocus) rows.get(id)?.querySelector('.name-btn')?.focus({ preventScroll: true });
}

moveClose.addEventListener('click', () => closeMoveSheet());

moveList.addEventListener('click', (e) => {
  const b = e.target.closest('.sheet-row');
  if (!b || b.disabled || moveId === null) return;
  const id = moveId;
  closeMoveSheet({ restoreFocus: false }); // 옮긴 카드는 이 탭에서 사라짐
  moveToCategory(id, b.dataset.cat);
});

// 시트가 열려 있을 때 배경이 끌려 움직이지 않게
sheetBackdrop.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

// ───────── 키보드 대응 (visualViewport) ─────────

function setupViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    if (Math.abs(vv.scale - 1) > 0.01) {
      // 확대 중이면 레이아웃을 건드리지 않음
      app.style.removeProperty('--vv-h');
      app.style.removeProperty('--vv-top');
      return;
    }
    app.style.setProperty('--vv-h', `${vv.height}px`);
    app.style.setProperty('--vv-top', `${vv.offsetTop}px`);
    app.classList.toggle('kb-open', window.innerHeight - vv.height > 120);
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  window.addEventListener('orientationchange', () => setTimeout(update, 300));
  update();
}

// iOS에서 :active 탭 반응이 즉시 보이도록
document.addEventListener('touchstart', () => {}, { passive: true });

// ───────── 서비스 워커 (https에서만, 실패해도 앱은 정상 동작) ─────────

function registerServiceWorker() {
  try {
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    const hadController = !!navigator.serviceWorker.controller;
    let reloadPending = false;
    const reloadNow = () => {
      if (reloadPending) return;
      reloadPending = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return; // 첫 설치 때는 새로고침 불필요
      // 입력 중이거나 시트를 보고 있으면 앱이 백그라운드로 갈 때 새로고침
      if (!input.value && !sheetOpen && moveId === null) reloadNow();
      else {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') reloadNow();
        });
      }
    });
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  } catch {
    /* 무시 */
  }
}

// ───────── 시작 ─────────

setupViewport();
buildCategoryTabs();
render({ animate: false });
requestPersist();
registerServiceWorker();
