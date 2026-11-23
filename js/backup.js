// 백업 내보내기 / 불러오기 (파일 입출력 부분). 내용 검증은 logic.js의 validateBackup.
import { createBackup, backupFileName, validateBackup } from './logic.js';

/**
 * 백업 JSON 파일을 만들어 공유 시트(아이폰: "파일에 저장")로 내보냄.
 * 공유가 안 되면 다운로드 링크로 대체.
 * 반환: 'shared' | 'cancelled' | 'downloaded'
 */
export async function exportBackup(data) {
  const json = JSON.stringify(createBackup(data, Date.now()), null, 2);
  const name = backupFileName(new Date());
  let file = null;
  try {
    file = new File([json], name, { type: 'application/json' });
  } catch {
    file = null;
  }

  if (file && navigator.canShare && navigator.share) {
    let canShare = false;
    try {
      canShare = navigator.canShare({ files: [file] });
    } catch {
      canShare = false;
    }
    if (canShare) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
        // 그 밖의 오류는 다운로드로 대체
      }
    }
  }

  download(json, name);
  return 'downloaded';
}

function download(text, name) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** 선택한 파일을 읽고 검증. 반환: { ok: true, data } | { ok: false, error } */
export async function readBackupFile(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: '파일을 읽지 못했어요.' };
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, error: '백업 파일 형식이 올바르지 않아요.' };
  }
  return validateBackup(obj);
}
