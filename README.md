# 장보기

아이폰 Safari에서 "홈 화면에 추가"해서 앱처럼 쓰는 장보기 리스트 웹앱(PWA)입니다.
순수 HTML/CSS/JavaScript로 만들었고, 빌드 과정·외부 라이브러리·서버·로그인이 없습니다. 데이터는 아이폰 안(localStorage)에만 저장됩니다.

## 기능 요약

- **구매처 탭**: `이마트` `파머스` `다이소` `온라인` `기타`. 탭을 연 상태에서 입력하면 그 탭에 들어갑니다. 탭마다 남은(미완료) 품목 수가 표시되고, 마지막으로 연 탭은 다시 열어도 유지됩니다. 아래 기능은 모두 **현재 탭 기준**으로 동작합니다.
- **다른 탭으로 옮기기**: 카드의 품목 이름을 누르면 "구매처 옮기기" 창이 열리고, 탭을 고르면 그 탭으로 옮겨집니다 (수량·완료 여부 유지, 되돌리기 가능). 옮길 탭에 같은 품목이 있으면 옮기지 않습니다.
- **품목 추가**: 입력 후 return 또는 "추가". 쉼표(`,` `，`)로 여러 개를 한 번에 추가 (예: `우유, 계란, 두부`). 추가 후에도 키보드가 유지됩니다.
- **중복 방지**: 같은 탭에 이미 있는 품목은 새로 추가하지 않고 기존 카드를 강조합니다. 완료된 품목이면 미완료로 되돌립니다. (다른 탭에 같은 이름이 있어도 별개 품목으로 추가됩니다.)
- **자동완성**: 입력 중에 예전에 완료한 품목을 입력창 위에 칩으로 추천합니다 (최대 5개).
- **카드**: 완료 버튼 / 품목 이름 / 수량 −·+ (1~99) / 삭제 버튼.
- **스와이프**: 오른쪽으로 밀면 완료·완료 취소, 왼쪽으로 밀면 삭제 (모두 버튼으로도 가능).
- **되돌리기**: 삭제, 다른 탭으로 옮기기, "새로운 장보기" 후 약 4초 동안 하단 알림에서 "되돌리기".
- **새로운 장보기**: 현재 탭의 완료한 카드만 한 번에 정리 (다른 탭, 미완료 카드, 완료 기록은 그대로).
- **최근 항목**: 완료한 품목 기록을 "최근" / "자주 산" 탭으로 보고 탭 한 번으로 현재 구매처 탭에 다시 추가. (기록은 구매처와 상관없이 하나로 모입니다.)
- **⋯ 메뉴**: 완료 항목 아래로 정렬 켜기/끄기, 백업 내보내기, 백업 불러오기.
- 오프라인 동작, 라이트/다크 모드 자동 전환.

## 파일 구조

```
index.html          화면
manifest.json       PWA 설정 (이름, 아이콘, standalone)
sw.js               서비스 워커 (오프라인/업데이트) ← 배포할 때 CACHE_VERSION 올리기
css/style.css       스타일
js/app.js           화면 동작 (진입점)
js/logic.js         화면과 분리된 순수 로직 (테스트 대상)
js/storage.js       localStorage 저장/불러오기
js/swipe.js         카드 스와이프
js/backup.js        백업 내보내기/불러오기
icons/              앱 아이콘 (tools/make-icons.js로 생성)
tools/make-icons.js 아이콘 PNG 생성 스크립트 (외부 패키지 없음)
tests/logic.test.js 로직 테스트 (node --test)
```

## 로컬 테스트 (Windows PowerShell)

필요한 것: [Node.js](https://nodejs.org/) (LTS)

```powershell
# 1) 로직 테스트
node --test

# 2) 같은 Wi-Fi의 아이폰에서 접속할 수 있게 로컬 서버 실행 (Ctrl+C로 종료)
npx --yes http-server . -a 0.0.0.0 -p 8080 -c-1

# 3) PC의 사설 IP 확인 → 아이폰 Safari에서 http://<IP>:8080 접속
Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*' -or $_.IPAddress -like '172.*' } | Select-Object InterfaceAlias, IPAddress
```

- 로컬(http) 접속에서는 보안 정책상 **서비스 워커(오프라인)와 공유 시트 저장이 동작하지 않습니다**. 앱의 나머지 기능은 정상 동작합니다. 오프라인·업데이트·"파일에 저장"은 GitHub Pages(https)에 배포한 뒤 확인하세요.
- 아이폰에서 접속이 안 되면:
  - 서버를 처음 실행할 때 뜨는 Windows 방화벽 창에서 **"개인 네트워크"를 허용**했는지 확인
  - 설정 → 네트워크 및 인터넷 → Wi-Fi → 현재 네트워크의 프로필이 **"개인 네트워크"**인지 확인
  - 그래도 안 되면 **관리자 권한** PowerShell에서 포트 열기:
    `New-NetFirewallRule -DisplayName "장보기 로컬 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private`
    (테스트 후 삭제: `Remove-NetFirewallRule -DisplayName "장보기 로컬 8080"`)
  - PC와 아이폰이 **같은 Wi-Fi**인지 (게스트 Wi-Fi, 공유기의 "AP 격리" 기능은 기기 간 접속을 막음)
  - VPN이 켜져 있으면 끄고 다시 시도

## GitHub Pages 배포

1. GitHub에서 새 저장소를 만듭니다 (예: `grocery`). 공개(Public) 저장소여야 무료 Pages를 쓸 수 있습니다.
2. 이 폴더에서:
   ```powershell
   git init
   git add .
   git commit -m "장보기 앱"
   git branch -M main
   git remote add origin https://github.com/<아이디>/<저장소이름>.git
   git push -u origin main
   ```
3. 저장소 **Settings → Pages → Build and deployment**에서 Source: **Deploy from a branch**, Branch: **main** / **/(root)** 선택 후 Save.
4. 1~2분 뒤 `https://<아이디>.github.io/<저장소이름>/` 에서 열립니다. 모든 경로가 상대 경로라 하위 경로에서도 그대로 동작합니다.

> 참고: `tools/`, `tests/`, `package.json`도 함께 공개되지만 앱 동작과는 무관하며 개인 데이터는 포함되지 않습니다.

## 아이폰에서 "홈 화면에 추가"

1. 아이폰 **Safari**로 `https://<아이디>.github.io/<저장소이름>/` 접속
2. 하단(또는 상단)의 **공유 버튼**(네모에 위쪽 화살표) 탭
3. **"홈 화면에 추가"** 선택 → 이름이 "장보기"인지 확인 → **추가**
4. 홈 화면의 장바구니 아이콘으로 실행하면 주소창 없는 앱 화면으로 열립니다.

> 홈 화면 앱과 Safari 탭은 저장 공간이 따로입니다. 실제로 쓸 데이터는 홈 화면 앱에서 입력하세요.

## 수정 후 다시 배포

1. 파일을 수정합니다.
2. **`sw.js` 맨 위의 `CACHE_VERSION` 값을 올립니다** (예: `'v1'` → `'v2'`).
3. 커밋하고 푸시합니다.
   ```powershell
   git add .
   git commit -m "수정 내용"
   git push
   ```
4. 1~2분 뒤 아이폰에서 앱을 완전히 닫았다가 다시 엽니다. 새 버전을 받으면 앱이 한 번 자동으로 새로고침됩니다. (바로 반영되지 않으면 한 번 더 닫았다 열어 주세요.)

- HTML은 항상 네트워크에서 먼저 받아오고(network-first), JS/CSS/아이콘은 캐시로 먼저 열고 뒤에서 새 파일을 받아둡니다. 그래서 `CACHE_VERSION`을 깜빡해도 다음 실행 때는 반영되지만, 확실하게 바로 반영하려면 버전을 올리세요.
- 새 파일(JS 등)을 추가했다면 `sw.js`의 `APP_SHELL` 목록에도 추가하세요.
- 구매처 탭 이름이나 순서를 바꾸려면 `js/logic.js`의 `CATEGORIES`를 수정하세요. (`id`를 바꾸거나 지우면 그 탭의 기존 품목은 '기타'로 옮겨집니다.)
- 아이콘을 바꾸려면 `tools/make-icons.js`를 수정하고 `node tools/make-icons.js` 실행. (이미 홈 화면에 추가한 아이콘은 지우고 다시 추가해야 바뀝니다.)
- 저장 데이터 구조를 바꿀 때는 `js/logic.js`의 `SCHEMA_VERSION`을 올리고 `js/storage.js`의 `migrate`, `js/logic.js`의 `migrateBackup`에 변환을 추가하세요.

## 백업 / 복원

데이터는 아이폰 안에만 있으므로, 가끔 백업해두면 안전합니다.

- **백업 내보내기**: ⋯ 메뉴 → "백업 내보내기" → 공유 시트에서 **"파일에 저장"** → iCloud Drive 등 원하는 위치에 저장.
  파일명 예: `grocery-backup-2026-11-22.json` (현재 리스트·수량·구매처, 완료 기록, 설정 포함)
  구매처 탭이 생기기 전에 만든 백업을 불러오면 품목은 모두 '기타' 탭에 들어갑니다.
- **백업 불러오기**: ⋯ 메뉴 → "백업 불러오기" → 파일 앱에서 백업 파일 선택 → "현재 데이터를 백업 내용으로 바꿀까요?"에서 확인.
  현재 데이터가 백업 내용으로 **교체**됩니다 (되돌릴 수 없음). 형식이 잘못된 파일이면 기존 데이터는 그대로 두고 안내만 표시합니다.
