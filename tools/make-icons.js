// 장바구니 아이콘 PNG 생성 (외부 패키지 없이 Node 내장 모듈만 사용)
// 실행: node tools/make-icons.js  →  icons/icon-180.png, icon-192.png, icon-512.png
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'icons');

const BG = [26, 127, 69]; // #1a7f45 (앱 강조색)
const FG = [255, 255, 255];

// 512x512 기준 좌표의 장바구니 모양
const STROKE = 15; // 선 두께의 절반
const lines = [
  [[92, 148], [148, 148]], // 손잡이
  [[148, 148], [200, 338]], // 앞쪽 프레임
  [[200, 338], [398, 338]], // 아래 받침
];
const basket = [[160, 192], [424, 192], [394, 300], [190, 300]]; // 바구니(채움)
const wheels = [[[222, 398], 28], [[376, 398], 28]];

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function inConvexPolygon(px, py, poly) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    if (cross !== 0) {
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
  }
  return true;
}

function isCart(x, y) {
  for (const [a, b] of lines) if (distToSegment(x, y, a, b) <= STROKE) return true;
  if (inConvexPolygon(x, y, basket)) {
    // 바구니 안에 가로줄 무늬 두 개 (배경색으로 비움)
    if (Math.abs(y - 228) < 6 || Math.abs(y - 264) < 6) {
      const inset = inConvexPolygon(x, y, [[190, 192], [396, 192], [372, 300], [214, 300]]);
      if (inset) return false;
    }
    return true;
  }
  for (const [[cx, cy], r] of wheels) if (Math.hypot(x - cx, y - cy) <= r) return true;
  return false;
}

function render(size) {
  const SS = 4; // 4x4 슈퍼샘플링으로 가장자리 부드럽게
  const scale = 512 / size;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // 필터 없음
    for (let x = 0; x < size; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = (x + (sx + 0.5) / SS) * scale;
          const py = (y + (sy + 0.5) / SS) * scale;
          if (isCart(px, py)) hit++;
        }
      }
      const a = hit / (SS * SS);
      const o = row + 1 + x * 4;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round(BG[c] * (1 - a) + FG[c] * a);
      raw[o + 3] = 255; // 불투명 (iOS는 투명 영역을 검게 표시)
    }
  }
  return encodePNG(size, size, raw);
}

// ───────── PNG 인코딩 ─────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePNG(w, h, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(outDir, { recursive: true });
for (const size of [180, 192, 512]) {
  const file = join(outDir, `icon-${size}.png`);
  writeFileSync(file, render(size));
  console.log(`생성: icons/icon-${size}.png`);
}
