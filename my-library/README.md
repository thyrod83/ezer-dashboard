# 나의 서고 — 크롬 웹앱(PWA)

휴대폰 크롬에서 열어 **홈 화면에 추가**해 앱처럼 쓰는 「나의 서고」 정적 웹페이지입니다.

- 주소: https://thyrod83.github.io/ezer-dashboard/my-library/
- 시트 주소 자동 설정: 위 주소 끝에 `#url=<Apps Script 웹앱 주소(…/exec)를 URL 인코딩한 값>`을 붙여 열면 주소가 브라우저에 저장됩니다. (실제 주소는 소스에 적지 않습니다.)

## 파일

- `index.html` — 페이지 하나로 동작 (스타일·기능·ISBN 바코드 해독기 포함)
- `books-seed.js` — 첫 배포 시점의 서고 72권. 첫 방문 때 브라우저 저장소에 깔립니다
- `covers-seed.js` — 첫 배포 시점의 표지 55장 (JPEG dataURL). 첫 방문 때 함께 깔립니다
- `manifest.json` · `sw.js` · `icon-192.png` · `icon-512.png` · `apple-touch-icon.png` — 홈 화면 추가(PWA)
- `README.md`

## 동작

- **첫 방문**: 72권과 표지가 바로 보입니다. 이후 수정·추가·삭제 ·표지 촬영은 그 브라우저에 저장됩니다(책 `localStorage` 키 `lib.book.*`, 사진 IndexedDB + `lib.img.*`).
- **보기**: 책장(실제 판형 높이·두께 비율) · 목록 · 표지 그리드, 장르·판형 필터, 띄어쓰기 무시 통합 검색, 상세(사진·메모·상태·별점), 라이트/다크, 큰 글씨(상단 **가** 단추).
- **구글 시트 연동**: 상단 ⇄ 단추 → Apps Script 웹앱 주소(…/exec) 입력 → **연결 확인** · **시트에서 불러오기**(ISBN 기준 중복 제외 병합) · **시트로 보내기**. 설정 화면의 안내대로 시트의 Apps Script에 `../my-library-scanner/apps-script.gs`를 붙여 웹 앱으로 배포합니다.
- **ISBN 조회**: 시트에 같은 ISBN이 있으면 시트에서, 없으면 Google Books → Open Library에서 브라우저가 직접 가져옵니다.
- **서비스 워커**: 네트워크 우선(온라인이면 늘 최신 파일), 오프라인일 때만 캐시로 엽니다.
