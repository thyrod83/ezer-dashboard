# 나의 서고 (공용) — 크롬 웹앱(PWA) + 초보자 설치 가이드

누구나 자기 구글 시트에 연결해 쓸 수 있는 공용 「나의 서고」와 초보자용 설치 가이드입니다.
휴대폰 크롬에서 열어 **홈 화면에 추가**해 앱처럼 씁니다.

- 서고 앱: https://thyrod83.github.io/ezer-dashboard/my-library-app/
- 초보자 설치 가이드: https://thyrod83.github.io/ezer-dashboard/my-library-app/guide.html
- 바코드 스캐너(공용): https://thyrod83.github.io/ezer-dashboard/my-library-scanner/

## 공용 버전의 특징

- **빈 서고(0권)로 시작**합니다. 개인용 `../my-library/`의 72권 시드는 들어 있지 않습니다.
- 브라우저 저장소 키가 `publib.*` 접두사라서, 같은 도메인의 개인용 서고(`lib.*`)와 섞이지 않습니다.
- 시트 주소가 없을 때는 상단에 **안내 배너**(설치 가이드 보기 · 시트 주소 입력)가 나타납니다.
- 시트 주소 자동 설정: 앱 주소 끝에 `#url=<Apps Script 웹앱 주소(…/exec)를 URL 인코딩한 값>`을 붙여 열면 `publib.sheetUrl`에 저장됩니다. (가이드 4단계의 원클릭 생성기가 이 링크를 만들어 줍니다.)
- 설정 모달(⇄)에서 웹앱 URL 입력 · 연결 확인 · 시트에서 불러오기 · 시트로 보내기, 큰 글씨(`가`) · 다크 모드 · 책장/목록/표지 보기.

## 파일

- `index.html` — 서고 앱 (페이지 하나로 동작, 스타일·기능·ISBN 바코드 해독기 포함)
- `guide.html` — 초보자용 5단계 설치 가이드 (Apps Script 코드 내장 + 복사 버튼, 바로가기 링크 생성기)
- `manifest.json` · `sw.js` · `icon-192.png` · `icon-512.png` · `apple-touch-icon.png` — 홈 화면 추가(PWA)
- `README.md`

## 동작

- 책 목록은 `localStorage` 키 `publib.book.*`, 사진은 IndexedDB(`naseogo_public`) + `publib.img.*`에 저장됩니다.
- 구글 시트 연동에는 `../my-library-scanner/apps-script.gs`를 내 구글 시트의 Apps Script에 붙여 **웹 앱**으로 배포한 `/exec` 주소를 씁니다.
- ISBN 조회: 시트에 같은 ISBN이 있으면 시트에서, 없으면 Google Books → Open Library에서 브라우저가 직접 가져옵니다.
- 서비스 워커: 네트워크 우선(온라인이면 늘 최신 파일), 오프라인일 때만 캐시로 엽니다.
