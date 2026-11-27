import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeName,
  isSameName,
  splitInput,
  hasSeparator,
  lastToken,
  replaceLastToken,
  clampQuantity,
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
  validateBackup,
  createBackup,
  backupFileName,
  sanitizeItems,
  sanitizeHistory,
  sanitizeSettings,
  migrateItems,
  CATEGORIES,
  categoryLabel,
  itemsInCategory,
  countActiveByCategory,
  pickInitialCategory,
  moveItem,
  undoMove,
  withRo,
  josa,
  HISTORY_LIMIT,
  SCHEMA_VERSION,
} from '../js/logic.js';

const seqId = () => {
  let n = 0;
  return () => `id${++n}`;
};
const item = (id, name, extra = {}) => ({
  id,
  name,
  category: 'emart',
  quantity: 1,
  completed: false,
  createdAt: 0,
  completedAt: null,
  ...extra,
});
const hist = (name, lastCompletedAt, count) => ({ key: normalizeName(name), name, lastCompletedAt, count });

describe('이름 정규화와 중복 판단', () => {
  test('앞뒤 공백 제거 + 대소문자 무시', () => {
    assert.equal(normalizeName('  Milk '), 'milk');
    assert.ok(isSameName(' 우유', '우유  '));
    assert.ok(isSameName('MILK', 'milk'));
    assert.ok(!isSameName('우유', '두유'));
  });
  test('가운데 공백은 유지', () => {
    assert.ok(!isSameName('우유 1L', '우유1L'));
  });
  test('null/undefined는 빈 문자열', () => {
    assert.equal(normalizeName(undefined), '');
    assert.equal(normalizeName(null), '');
  });
  test('자모 분리(NFD) 한글도 같은 이름으로 판단', () => {
    assert.ok(isSameName('우유'.normalize('NFD'), '우유'));
  });
});

describe('쉼표 입력 분리', () => {
  test('반각/전각 쉼표로 분리하고 공백 제거', () => {
    assert.deepEqual(splitInput('우유, 계란，두부'), ['우유', '계란', '두부']);
  });
  test('빈 조각 무시', () => {
    assert.deepEqual(splitInput(' , 우유,, ,계란, '), ['우유', '계란']);
    assert.deepEqual(splitInput('   '), []);
    assert.deepEqual(splitInput(''), []);
  });
  test('한 번에 입력한 목록 안의 중복은 하나만 (처음 표기 유지)', () => {
    assert.deepEqual(splitInput('Milk, milk, 우유, MILK '), ['Milk', '우유']);
  });
  test('마지막 쉼표 뒤 토큰과 자동완성 치환', () => {
    assert.ok(hasSeparator('우유, 계'));
    assert.ok(!hasSeparator('우유'));
    assert.equal(lastToken('우유, 계 '), '계');
    assert.equal(lastToken('우유,'), '');
    assert.equal(replaceLastToken('우유, 계', '계란'), '우유, 계란, ');
    assert.equal(replaceLastToken('우유，계', '계란'), '우유， 계란, ');
    assert.deepEqual(splitInput(replaceLastToken('우유, 계', '계란')), ['우유', '계란']);
  });
});

describe('수량 증감', () => {
  test('기본값 1, 1~99 범위 제한', () => {
    assert.equal(clampQuantity(undefined), 1);
    assert.equal(clampQuantity(null), 1);
    assert.equal(clampQuantity('abc'), 1);
    assert.equal(clampQuantity(0), 1);
    assert.equal(clampQuantity(-5), 1);
    assert.equal(clampQuantity(150), 99);
    assert.equal(clampQuantity('7'), 7);
    assert.equal(clampQuantity(2.4), 2);
    assert.equal(clampQuantity(true), 1);
  });
  test('+1 / -1, 경계에서 멈춤 (− 버튼으로 삭제되지 않음)', () => {
    let items = [item('a', '우유')];
    items = changeQuantity(items, 'a', +1);
    assert.equal(items[0].quantity, 2);
    items = changeQuantity(items, 'a', -1);
    items = changeQuantity(items, 'a', -1);
    assert.equal(items.length, 1);
    assert.equal(items[0].quantity, 1);
    items = [item('a', '우유', { quantity: 99 })];
    assert.equal(changeQuantity(items, 'a', +1)[0].quantity, 99);
  });
  test('다른 항목과 원본 배열은 바뀌지 않음', () => {
    const items = [item('a', '우유'), item('b', '계란', { quantity: 3 })];
    const next = changeQuantity(items, 'a', +1);
    assert.equal(next[1], items[1]);
    assert.equal(items[0].quantity, 1);
  });
});

describe('품목 추가와 중복 방지', () => {
  test('새 품목은 수량 1, 미완료 항목들 중 맨 아래', () => {
    const items = [item('a', '우유'), item('b', '계란', { completed: true, completedAt: 5 }), item('c', '두부')];
    const { items: next, results } = addNames(items, ['사과'], 100, seqId());
    assert.deepEqual(next.map((i) => i.name), ['우유', '계란', '두부', '사과']);
    assert.equal(results[0].action, 'added');
    const added = next[3];
    assert.equal(added.quantity, 1);
    assert.equal(added.completed, false);
    assert.equal(added.createdAt, 100);
  });
  test('완료 항목이 마지막에 있으면 그 앞(마지막 미완료 뒤)에 삽입', () => {
    const items = [item('a', '우유'), item('b', '계란', { completed: true, completedAt: 5 })];
    const { items: next } = addNames(items, ['사과', '배'], 1, seqId());
    assert.deepEqual(next.map((i) => i.name), ['우유', '사과', '배', '계란']);
  });
  test('미완료로 이미 있으면 추가하지 않고 수량도 그대로', () => {
    const items = [item('a', '우유', { quantity: 3 })];
    const { items: next, results } = addNames(items, [' 우유 '], 1, seqId());
    assert.equal(next.length, 1);
    assert.equal(next[0].quantity, 3);
    assert.deepEqual(results, [{ id: 'a', name: '우유', action: 'exists' }]);
  });
  test('완료로 있으면 미완료로 되돌림 (수량 유지)', () => {
    const items = [item('a', 'Milk', { completed: true, completedAt: 9, quantity: 2 })];
    const { items: next, results } = addNames(items, ['milk'], 1, seqId());
    assert.equal(next.length, 1);
    assert.equal(next[0].completed, false);
    assert.equal(next[0].completedAt, null);
    assert.equal(next[0].quantity, 2);
    assert.equal(results[0].action, 'reactivated');
  });
  test('완료 처리', () => {
    const items = setCompleted([item('a', '우유')], 'a', true, 50);
    assert.equal(items[0].completed, true);
    assert.equal(items[0].completedAt, 50);
    const undone = setCompleted(items, 'a', false, 60);
    assert.equal(undone[0].completedAt, null);
  });
});

describe('구매처 탭(카테고리)', () => {
  test('탭 5개: 이마트 / 파머스 / 다이소 / 온라인 / 기타', () => {
    assert.deepEqual(CATEGORIES.map((c) => c.label), ['이마트', '파머스', '다이소', '온라인', '기타']);
    assert.equal(categoryLabel('daiso'), '다이소');
  });
  test('열린 탭으로 추가되고, 다른 탭의 같은 이름은 별개 품목', () => {
    const items = [item('a', '우유', { category: 'farmers', quantity: 2 })];
    const { items: next, results } = addNames(items, ['우유', '건전지'], 1, seqId(), 'daiso');
    assert.equal(next.length, 3);
    assert.deepEqual(results.map((r) => r.action), ['added', 'added']);
    assert.deepEqual(itemsInCategory(next, 'daiso').map((i) => i.name), ['우유', '건전지']);
    assert.equal(next.find((i) => i.id === 'a').quantity, 2); // 다른 탭 품목은 그대로
  });
  test('중복 판단과 완료 되돌리기는 같은 탭 안에서만', () => {
    const items = [
      item('a', '우유', { category: 'emart', completed: true, completedAt: 3 }),
      item('b', '우유', { category: 'farmers' }),
    ];
    const r1 = addNames(items, ['우유'], 1, seqId(), 'farmers');
    assert.equal(r1.results[0].action, 'exists');
    assert.equal(r1.items[0].completed, true); // 이마트의 완료 품목은 건드리지 않음
    const r2 = addNames(items, ['우유'], 1, seqId(), 'emart');
    assert.equal(r2.results[0].action, 'reactivated');
    assert.equal(r2.items.length, 2);
  });
  test('새 품목은 그 탭의 미완료 항목들 중 맨 아래', () => {
    const items = [
      item('a', 'A', { category: 'emart' }),
      item('b', 'B', { category: 'daiso' }),
      item('c', 'C', { category: 'emart', completed: true, completedAt: 1 }),
      item('d', 'D', { category: 'daiso' }),
    ];
    const { items: next } = addNames(items, ['N'], 1, seqId(), 'emart');
    assert.deepEqual(displayOrder(itemsInCategory(next, 'emart'), false).map((i) => i.name), ['A', 'N', 'C']);
  });
  test('탭별 미완료 개수', () => {
    const items = [
      item('a', 'A', { category: 'emart' }),
      item('b', 'B', { category: 'emart', completed: true, completedAt: 1 }),
      item('c', 'C', { category: 'online' }),
      item('d', 'D', { category: 'online' }),
    ];
    assert.deepEqual(countActiveByCategory(items), { emart: 1, farmers: 0, daiso: 0, online: 2, etc: 0 });
  });
  test('처음 열 탭: 미완료가 있는 첫 탭 → 품목이 있는 첫 탭 → 이마트', () => {
    assert.equal(pickInitialCategory([]), 'emart');
    assert.equal(
      pickInitialCategory([
        item('a', 'A', { category: 'farmers', completed: true, completedAt: 1 }),
        item('b', 'B', { category: 'etc' }),
      ]),
      'etc',
    );
    assert.equal(pickInitialCategory([item('a', 'A', { category: 'daiso', completed: true, completedAt: 1 })]), 'daiso');
  });
  test('설정: 저장된 탭이 올바르면 유지, 아니면 처음 열 탭 규칙', () => {
    assert.equal(sanitizeSettings({ activeCategory: 'online' }).activeCategory, 'online');
    assert.equal(sanitizeSettings({ activeCategory: 'nope' }, [item('a', 'A', { category: 'etc' })]).activeCategory, 'etc');
    assert.equal(sanitizeSettings(null).activeCategory, 'emart');
  });
  test('예전(v1) 데이터의 품목은 모두 기타 탭으로', () => {
    const v1 = [{ id: 'a', name: '우유', quantity: 2, completed: false }];
    const items = sanitizeItems(migrateItems(v1, 1), seqId(), 1);
    assert.equal(items[0].category, 'etc');
    assert.equal(items[0].quantity, 2);
    assert.equal(migrateItems(v1, 2), v1); // 현재 버전은 그대로
  });
  test('카테고리 값이 없거나 잘못되면 기타, 같은 이름도 탭이 다르면 둘 다 유지', () => {
    const items = sanitizeItems(
      [
        { id: 'a', name: '우유', category: 'emart' },
        { id: 'b', name: '우유', category: 'farmers' },
        { id: 'c', name: '우유', category: 'emart' },
        { id: 'd', name: '빵', category: 'mart??' },
      ],
      seqId(),
      1,
    );
    assert.deepEqual(items.map((i) => `${i.name}@${i.category}`), ['우유@emart', '우유@farmers', '빵@etc']);
  });
  test('되돌리기: 다른 탭에 같은 이름이 있어도 복원', () => {
    const items = [item('a', '우유', { category: 'emart' }), item('b', '우유', { category: 'farmers' })];
    const { items: left, removed } = removeItems(items, (i) => i.id === 'a');
    assert.deepEqual(restoreItems(left, removed), items);
  });
  test('v1 백업 불러오기: 품목은 기타 탭, 열 탭도 기타', () => {
    const r = validateBackup(
      { app: 'grocery', version: 1, items: [{ id: 'a', name: '우유' }], history: [], settings: { sortCompletedToBottom: true } },
      seqId(),
      1,
    );
    assert.equal(r.ok, true);
    assert.equal(r.data.items[0].category, 'etc');
    assert.equal(r.data.settings.activeCategory, 'etc');
  });
});

describe('다른 탭으로 옮기기', () => {
  const base = () => [
    item('a', '우유', { category: 'emart', quantity: 3 }),
    item('b', '빵', { category: 'emart' }),
    item('c', '건전지', { category: 'daiso' }),
    item('d', '컵', { category: 'daiso', completed: true, completedAt: 5 }),
  ];
  test('옮기면 수량·완료 여부 유지, 옮긴 탭의 미완료 맨 아래', () => {
    const r = moveItem(base(), 'a', 'daiso');
    assert.equal(r.moved, true);
    assert.deepEqual(r.from, { category: 'emart', index: 0 });
    const moved = r.items.find((i) => i.id === 'a');
    assert.equal(moved.category, 'daiso');
    assert.equal(moved.quantity, 3);
    assert.deepEqual(displayOrder(itemsInCategory(r.items, 'daiso'), false).map((i) => i.name), ['건전지', '우유', '컵']);
    assert.deepEqual(itemsInCategory(r.items, 'emart').map((i) => i.name), ['빵']);
  });
  test('완료 항목도 완료 상태 그대로 옮김', () => {
    const r = moveItem(base(), 'd', 'online');
    const moved = r.items.find((i) => i.id === 'd');
    assert.equal(moved.category, 'online');
    assert.equal(moved.completed, true);
    assert.equal(moved.completedAt, 5);
  });
  test('옮길 탭에 같은 이름이 있으면 옮기지 않음', () => {
    const items = [...base(), item('e', ' 우유 ', { category: 'farmers', completed: true, completedAt: 1 })];
    const r = moveItem(items, 'a', 'farmers');
    assert.equal(r.moved, false);
    assert.equal(r.reason, 'duplicate');
    assert.equal(r.items, items);
  });
  test('같은 탭·없는 id·잘못된 탭은 아무것도 안 함', () => {
    const items = base();
    assert.equal(moveItem(items, 'a', 'emart').reason, 'same');
    assert.equal(moveItem(items, 'zz', 'daiso').reason, 'missing');
    assert.equal(moveItem(items, 'a', 'mart??').reason, 'missing');
  });
  test('되돌리기: 원래 탭의 원래 위치로', () => {
    const items = base();
    const r = moveItem(items, 'b', 'online');
    assert.deepEqual(undoMove(r.items, 'b', r.from), items);
  });
  test('되돌리기 전에 원래 탭에 같은 이름이 생겼으면 그대로 둠', () => {
    const r = moveItem(base(), 'b', 'online');
    const withDup = [...r.items, item('z', '빵', { category: 'emart' })];
    assert.equal(undoMove(withDup, 'b', r.from), withDup);
  });
  test('조사: 로/으로, 을/를, 이/가', () => {
    assert.deepEqual(['이마트', '파머스', '다이소', '온라인', '기타'].map(withRo), ['이마트로', '파머스로', '다이소로', '온라인으로', '기타로']);
    assert.equal(withRo('서울'), '서울로');
    assert.equal(josa('우유', '을', '를'), '를');
    assert.equal(josa('계란', '을', '를'), '을');
    assert.equal(josa('두부', '이', '가'), '가');
    assert.equal(josa('Milk', '을', '를'), '을(를)');
  });
});

describe('완료 기록', () => {
  test('같은 이름은 합치고 시각 갱신, 횟수 +1 (수량과 무관)', () => {
    let h = recordCompletion([], ' 우유 ', 10);
    h = recordCompletion(h, 'Banana', 20);
    h = recordCompletion(h, '우유', 30);
    assert.equal(h.length, 2);
    const milk = h.find((x) => x.key === '우유');
    assert.deepEqual(milk, { key: '우유', name: '우유', lastCompletedAt: 30, count: 2 });
    h = recordCompletion(h, 'banana', 40);
    assert.equal(h.find((x) => x.key === 'banana').count, 2);
  });
  test('빈 이름은 무시', () => {
    assert.deepEqual(recordCompletion([], '  ', 1), []);
  });
  test(`최대 ${HISTORY_LIMIT}개, 넘으면 가장 오래된 것부터 정리`, () => {
    let h = [];
    for (let i = 0; i < HISTORY_LIMIT; i++) h = recordCompletion(h, `품목${i}`, 1000 + i);
    assert.equal(h.length, HISTORY_LIMIT);
    h = recordCompletion(h, '품목0', 5000); // 가장 오래된 것을 갱신 → 살아남음
    h = recordCompletion(h, '새 품목', 6000);
    assert.equal(h.length, HISTORY_LIMIT);
    assert.ok(h.some((x) => x.key === '품목0'));
    assert.ok(h.some((x) => x.key === '새 품목'));
    assert.ok(!h.some((x) => x.key === '품목1')); // 그다음으로 오래된 것이 정리됨
  });
  test('"최근": 최신순 최대 30개', () => {
    const h = Array.from({ length: 40 }, (_, i) => hist(`p${i}`, i, 1));
    const r = recentList(h);
    assert.equal(r.length, 30);
    assert.equal(r[0].name, 'p39');
    assert.equal(r[29].name, 'p10');
  });
  test('"자주 산": 횟수순, 같으면 최근순, 최대 30개', () => {
    const h = [hist('a', 1, 3), hist('b', 5, 3), hist('c', 9, 1), hist('d', 2, 7)];
    assert.deepEqual(frequentList(h).map((x) => x.name), ['d', 'b', 'a', 'c']);
    const many = Array.from({ length: 35 }, (_, i) => hist(`p${i}`, i, i));
    assert.equal(frequentList(many).length, 30);
    assert.equal(frequentList(many)[0].name, 'p34');
  });
  test('원본 배열은 정렬로 바뀌지 않음', () => {
    const h = [hist('a', 1, 1), hist('b', 2, 2)];
    recentList(h);
    frequentList(h);
    assert.deepEqual(h.map((x) => x.name), ['a', 'b']);
  });
});

describe('자동완성 추천', () => {
  const history = [
    hist('바나나우유', 10, 9),
    hist('우유', 5, 2),
    hist('우유식빵', 20, 2),
    hist('딸기우유', 1, 1),
    hist('두부', 30, 50),
    hist('우엉', 2, 1),
  ];
  test('포함 검색, 앞부분 일치 먼저 → 많이 산 순(같으면 최근)', () => {
    const r = suggest(history, [], '우유').map((h) => h.name);
    assert.deepEqual(r, ['우유식빵', '우유', '바나나우유', '딸기우유']);
  });
  test('최대 5개', () => {
    const many = Array.from({ length: 8 }, (_, i) => hist(`사과${i}`, i, 1));
    assert.equal(suggest(many, [], '사과').length, 5);
  });
  test('현재 미완료 품목은 제외, 완료 상태 품목은 포함', () => {
    const items = [item('a', '우유'), item('b', '우유식빵', { completed: true, completedAt: 1 })];
    const r = suggest(history, items, '우유').map((h) => h.name);
    assert.deepEqual(r, ['우유식빵', '바나나우유', '딸기우유']);
  });
  test('대소문자 무시, 빈 입력은 추천 없음', () => {
    assert.deepEqual(suggest([hist('Milk', 1, 1)], [], 'MI').map((h) => h.name), ['Milk']);
    assert.deepEqual(suggest(history, [], '  '), []);
  });
});

describe('완료 항목 정렬', () => {
  const items = [
    item('a', 'A', { completed: true, completedAt: 30 }),
    item('b', 'B'),
    item('c', 'C', { completed: true, completedAt: 10 }),
    item('d', 'D'),
  ];
  test('켜짐: 미완료(원래 순서) 다음 완료(완료한 순서)', () => {
    assert.deepEqual(displayOrder(items, true).map((i) => i.id), ['b', 'd', 'c', 'a']);
  });
  test('꺼짐: 원래 자리 그대로', () => {
    assert.deepEqual(displayOrder(items, false).map((i) => i.id), ['a', 'b', 'c', 'd']);
  });
  test('완료를 취소하면 원래 자리로 돌아감', () => {
    const undone = setCompleted(items, 'a', false, 0);
    assert.deepEqual(displayOrder(undone, true).map((i) => i.id), ['a', 'b', 'd', 'c']);
  });
});

describe('되돌리기용 삭제/복원', () => {
  const items = [
    item('a', 'A'),
    item('b', 'B', { completed: true, completedAt: 1, quantity: 4 }),
    item('c', 'C', { quantity: 2 }),
    item('d', 'D', { completed: true, completedAt: 2 }),
    item('e', 'E'),
  ];
  test('하나 삭제 후 복원: 같은 위치·수량', () => {
    const { items: left, removed } = removeItems(items, (i) => i.id === 'c');
    assert.deepEqual(left.map((i) => i.id), ['a', 'b', 'd', 'e']);
    assert.deepEqual(removed, [{ item: items[2], index: 2 }]);
    const back = restoreItems(left, removed);
    assert.deepEqual(back, items);
  });
  test('완료 항목 일괄 정리 후 복원: 위치·완료 여부·수량 유지', () => {
    const { items: left, removed } = removeItems(items, (i) => i.completed);
    assert.deepEqual(left.map((i) => i.id), ['a', 'c', 'e']);
    assert.equal(removed.length, 2);
    assert.deepEqual(restoreItems(left, removed), items);
  });
  test('복원 전에 리스트가 짧아졌으면 끝에 붙임', () => {
    const { removed } = removeItems(items, (i) => i.id === 'e');
    assert.deepEqual(restoreItems([items[0]], removed).map((i) => i.id), ['a', 'e']);
  });
  test('그사이 같은 이름이 다시 추가됐으면 중복 복원하지 않음', () => {
    const { items: left, removed } = removeItems(items, (i) => i.id === 'a');
    const readded = [...left, item('z', ' a ')];
    assert.equal(restoreItems(readded, removed).length, readded.length);
  });
});

describe('백업 파일 검증과 수량 보정', () => {
  const good = () =>
    createBackup(
      {
        items: [item('a', '우유', { quantity: 3 }), item('b', '계란', { completed: true, completedAt: 7 })],
        history: [hist('계란', 7, 2)],
        settings: { sortCompletedToBottom: false },
      },
      Date.UTC(2026, 10, 22),
    );

  test('정상 파일 통과 (내보내기 → 불러오기 왕복)', () => {
    const backup = JSON.parse(JSON.stringify(good()));
    assert.equal(backup.version, SCHEMA_VERSION);
    const r = validateBackup(backup, seqId(), 1);
    assert.equal(r.ok, true);
    assert.equal(r.data.items.length, 2);
    assert.equal(r.data.items[0].quantity, 3);
    assert.equal(r.data.items[1].completed, true);
    assert.equal(r.data.history[0].count, 2);
    assert.equal(r.data.settings.sortCompletedToBottom, false);
  });
  test('형식이 잘못되면 실패 + 한국어 오류', () => {
    for (const bad of [null, 42, 'x', [], {}, { app: 'other', version: 1, items: [], history: [] }]) {
      const r = validateBackup(bad);
      assert.equal(r.ok, false);
      assert.equal(typeof r.error, 'string');
    }
    assert.equal(validateBackup({ ...good(), items: 'nope' }).ok, false);
    assert.equal(validateBackup({ ...good(), history: undefined }).ok, false);
    assert.equal(validateBackup({ ...good(), version: 0 }).ok, false);
    assert.equal(validateBackup({ ...good(), version: SCHEMA_VERSION + 1 }).ok, false);
  });
  test('수량 누락/범위 밖/숫자 아님 → 1~99로 보정', () => {
    const b = good();
    b.items = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B', quantity: 0 },
      { id: 'c', name: 'C', quantity: 500 },
      { id: 'd', name: 'D', quantity: 'many' },
      { id: 'e', name: 'E', quantity: '5' },
    ];
    const r = validateBackup(b, seqId(), 1);
    assert.deepEqual(r.data.items.map((i) => i.quantity), [1, 1, 99, 1, 5]);
  });
  test('이름 없는 항목 제외, 중복 이름 제거, 누락/중복 id 재발급, 설정 기본값', () => {
    const b = good();
    b.items = [
      { name: '  ' },
      { id: 'x', name: '우유' },
      { id: 'x', name: '빵' },
      { name: '사과' },
      { id: 'y', name: ' 우유 ' },
      'garbage',
    ];
    b.settings = 'bad';
    const r = validateBackup(b, seqId(), 1);
    assert.deepEqual(r.data.items.map((i) => i.name), ['우유', '빵', '사과']);
    const ids = r.data.items.map((i) => i.id);
    assert.equal(new Set(ids).size, 3);
    assert.equal(ids[0], 'x');
    assert.equal(r.data.settings.sortCompletedToBottom, true);
  });
  test('완료 시각이 없는 완료 항목은 현재 시각으로, 미완료는 null', () => {
    const items = sanitizeItems(
      [
        { id: 'a', name: 'A', completed: true },
        { id: 'b', name: 'B', completed: 'yes', completedAt: 5 },
      ],
      seqId(),
      777,
    );
    assert.equal(items[0].completedAt, 777);
    assert.equal(items[1].completed, false);
    assert.equal(items[1].completedAt, null);
  });
  test('기록 정규화: 같은 이름 합치기, 잘못된 값 보정', () => {
    const h = sanitizeHistory([
      { name: 'Milk', lastCompletedAt: 5, count: 2 },
      { name: ' milk', lastCompletedAt: 9, count: 1 },
      { name: '', count: 3 },
      { name: '두부', count: -1, lastCompletedAt: 'x' },
    ]);
    assert.equal(h.length, 2);
    const milk = h.find((x) => x.key === 'milk');
    assert.equal(milk.count, 3);
    assert.equal(milk.lastCompletedAt, 9);
    const tofu = h.find((x) => x.key === '두부');
    assert.equal(tofu.count, 1);
    assert.equal(tofu.lastCompletedAt, 0);
  });
  test('파일명 형식', () => {
    assert.equal(backupFileName(new Date(2026, 10, 22)), 'grocery-backup-2026-11-22.json');
  });
});
