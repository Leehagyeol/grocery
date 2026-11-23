// 카드 스와이프 (Pointer Events).
// - 처음 움직임이 가로일 때만 스와이프로 인식 (세로면 브라우저 스크롤에 맡김)
// - 카드 너비의 35% 이상 밀고 떼면 실행, 아니면 제자리
// - 수량 +/− 영역에서 시작한 터치는 스와이프로 인식하지 않음
// - 한 번에 한 카드만

const START_SLOP = 8; // 방향 판정 전 허용 이동(px)
const THRESHOLD = 0.35;

export function attachSwipe(list, { onSwipeRight, onSwipeLeft }) {
  let active = null;
  let suppressClickUntil = 0;

  const reset = (s) => {
    s.row.classList.remove('swiping', 'armed');
    delete s.row.dataset.dir;
  };

  const slideTo = (s, x, done) => {
    s.card.style.transition = 'transform 180ms cubic-bezier(.2,.8,.2,1)';
    s.card.style.transform = x ? `translateX(${x}px)` : '';
    setTimeout(() => {
      s.card.style.transition = '';
      done?.();
    }, 190);
  };

  list.addEventListener('pointerdown', (e) => {
    if (active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const row = e.target.closest('.card-row');
    if (!row || row.classList.contains('leaving') || row.dataset.busy) return;
    if (e.target.closest('.qty')) return; // 수량 버튼은 스와이프 제외
    active = {
      row,
      card: row.querySelector('.card'),
      id: row.dataset.id,
      pointerId: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      dx: 0,
      width: row.offsetWidth,
      mode: 'pending',
    };
  });

  list.addEventListener('pointermove', (e) => {
    const s = active;
    if (!s || e.pointerId !== s.pointerId) return;
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    if (s.mode === 'pending') {
      if (Math.abs(dx) < START_SLOP && Math.abs(dy) < START_SLOP) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        active = null; // 세로 스크롤
        return;
      }
      s.mode = 'swipe';
      s.x0 = e.clientX; // 판정 구간만큼 튀지 않게 기준점 재설정
      try { s.row.setPointerCapture(e.pointerId); } catch { /* 무시 */ }
      s.row.classList.add('swiping');
      return;
    }
    e.preventDefault();
    s.dx = dx;
    s.card.style.transform = `translateX(${dx}px)`;
    s.row.dataset.dir = dx >= 0 ? 'right' : 'left';
    s.row.classList.toggle('armed', Math.abs(dx) >= s.width * THRESHOLD);
  });

  const finish = (e, cancelled) => {
    const s = active;
    if (!s || e.pointerId !== s.pointerId) return;
    active = null;
    if (s.mode !== 'swipe') return;
    suppressClickUntil = Date.now() + 350;
    const fired = !cancelled && Math.abs(s.dx) >= s.width * THRESHOLD;
    if (!fired) {
      slideTo(s, 0, () => reset(s));
      return;
    }
    s.row.dataset.busy = '1';
    if (s.dx > 0) {
      // 오른쪽: 완료/완료 취소 → 카드는 제자리로 돌아옴
      slideTo(s, 0, () => {
        reset(s);
        delete s.row.dataset.busy;
        onSwipeRight(s.id);
      });
    } else {
      // 왼쪽: 삭제 → 화면 밖으로 밀어낸 뒤 삭제
      slideTo(s, -s.width, () => {
        delete s.row.dataset.busy;
        onSwipeLeft(s.id);
      });
    }
  };

  list.addEventListener('pointerup', (e) => finish(e, false));
  list.addEventListener('pointercancel', (e) => finish(e, true));

  // 스와이프 직후 손을 뗄 때 생기는 click이 버튼을 누르지 않도록 막음
  list.addEventListener(
    'click',
    (e) => {
      if (Date.now() < suppressClickUntil) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true,
  );
}
