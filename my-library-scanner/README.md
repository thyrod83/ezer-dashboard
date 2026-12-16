# 나의 서고 — 바코드 스캐너

책 뒤표지의 ISBN 바코드를 휴대폰 크롬 카메라로 비추어 읽고, 내 구글 시트에 차곡차곡 모으는 한 장짜리 웹페이지입니다. 누구나 자기 구글 시트에 연결해 쓸 수 있습니다.

- 스캐너 주소: https://thyrod83.github.io/ezer-dashboard/my-library-scanner/
- 초보자 설치 가이드: https://thyrod83.github.io/ezer-dashboard/my-library-app/guide.html
- 공용 「나의 서고」 앱: https://thyrod83.github.io/ezer-dashboard/my-library-app/

## 파일

- `index.html` — 스캐너 페이지 (단일 파일, 바깥 라이브러리 없음)
- `apps-script.gs` — 구글 시트에 붙여 넣는 Apps Script 코드 (ISBN 조회 → 시트 기록, 시트 목록 반환, 「나의 서고」 동기화). 이 파일의 전체 코드가 설치 가이드(`../my-library-app/guide.html`)에도 내장되어 있습니다.

## 처음 한 번만 하는 준비

자세한 순서는 [초보자 설치 가이드](https://thyrod83.github.io/ezer-dashboard/my-library-app/guide.html)에 그림처럼 단계별로 적혀 있습니다. 요약하면:

1. 내 구글 시트를 만듭니다.
2. 확장 프로그램 → Apps Script → 편집기 내용을 모두 지우고 `apps-script.gs` 내용을 붙여넣은 뒤 저장합니다.
3. 배포 → 새 배포 → 웹 앱, 실행: 나, 액세스: 모든 사용자 → 배포 → 나온 `/exec` 주소를 복사합니다.
4. 스캐너 페이지 우측 상단 ⚙ 설정에 `/exec` 주소를 붙여넣고 [저장하고 연결 확인]을 누릅니다.

`https://thyrod83.github.io/ezer-dashboard/my-library-scanner/#url=<인코딩 주소>` 형태로 열어도 주소가 자동 저장됩니다. (설치 가이드 4단계가 이 링크를 만들어 줍니다.)

## 시트 열 구성 (`도서DB` 탭, 1행 — 탭 이름이 달라도 첫 번째 시트를 자동으로 씁니다)

`id`, `title`, `author`, `publisher`, `genre`, `format`, `heightMm`, `thicknessMm`, `pages`, `status`, `rating`, `memo`, `isbn`, `coverUrl`, `scannedAt`, `synced`

## Apps Script 동작

| 요청 | 하는 일 |
| --- | --- |
| `GET ?action=ping` | 연결 확인 |
| `GET ?action=list` | 시트 전체를 `{ ok, count, books:[...] }` 로 반환 |
| `GET ?action=scan&isbn=978…` | ISBN 도서 정보 조회(알라딘 → Google Books → 알라딘 검색 → Open Library) 후, 시트에 없으면 새 행 추가(`synced`=`대기`), 있으면 그 행 반환 |
| `POST { action:'batch', items:[…] }` | 여러 ISBN 한 번에 처리 |
| `POST { action:'sync', books:[…] }` | 「나의 서고」 앱의 [시트로 보내기] — 있으면 갱신, 없으면 추가 |
| `POST { action:'mark', isbns:[…], value:'반영됨' }` | 반영 표시 |
