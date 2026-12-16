# 나의 서고 — 바코드 스캐너

책 뒤표지의 ISBN 바코드를 휴대폰 크롬 카메라로 비추어 읽고, 구글 시트 「나의 서고 - 도서 DB」에 차곡차곡 모으는 한 장짜리 웹페이지입니다.

- 스캐너 주소: https://thyrod83.github.io/ezer-dashboard/my-library-scanner/
- 도서 DB 시트: https://docs.google.com/spreadsheets/d/160b1zWXZ1bgDX-CAeJivqR8OM3ScX6PT-GoflEW8Dfk/edit

## 파일

- `index.html` — 스캐너 페이지 (단일 파일, 바깥 라이브러리 없음. Pretendard 글꼴만 CDN에서 불러옴)
- `apps-script.gs` — 구글 시트에 붙여 넣는 Apps Script 코드 (ISBN 조회 → 시트 기록, 시트 목록 반환, 미니앱 동기화)

## 처음 한 번만 하는 준비

1. 도서 DB 시트를 엽니다.
2. 확장 프로그램 → Apps Script → 편집기 내용을 모두 지우고 `apps-script.gs` 내용을 붙여넣은 뒤 저장합니다.
3. 배포 → 새 배포 → 웹 앱, 실행: 나, 액세스: 모든 사용자 → 배포 → 나온 `/exec` 주소를 복사합니다.
4. 스캐너 페이지 우측 상단 ⚙ 설정에 `/exec` 주소를 붙여넣고 [저장하고 연결 확인]을 누릅니다.

`https://thyrod83.github.io/ezer-dashboard/my-library-scanner/#url=<인코딩 주소>` 형태로 열어도 주소가 자동 저장됩니다.

## 시트 열 구성 (`도서DB` 탭, 1행)

`id`, `title`, `author`, `publisher`, `genre`, `format`, `heightMm`, `thicknessMm`, `pages`, `status`, `rating`, `memo`, `isbn`, `coverUrl`, `scannedAt`, `synced`

## Apps Script 동작

| 요청 | 하는 일 |
| --- | --- |
| `GET ?action=ping` | 연결 확인 |
| `GET ?action=list` | 시트 전체를 `{ ok, count, books:[...] }` 로 반환 |
| `GET ?action=scan&isbn=978…` | ISBN 도서 정보 조회(알라딘 → Google Books → 알라딘 검색 → Open Library) 후, 시트에 없으면 새 행 추가(`synced`=`대기`), 있으면 그 행 반환 |
| `POST { action:'batch', items:[…] }` | 여러 ISBN 한 번에 처리 |
| `POST { action:'sync', books:[…] }` | 「나의 서고」 미니앱의 [시트로 보내기] — 있으면 갱신, 없으면 추가 |
| `POST { action:'mark', isbns:[…], value:'반영됨' }` | 반영 표시 |
