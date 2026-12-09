# 페이스 공통 저장 창구

Apps Script 웹 앱을 한 번 배포하고, 해당 `/exec` 주소를 앱의 기본 배포 주소에 연결한다. GitHub Actions 변수 `SHEETS_GATEWAY_URL`로 주소를 교체할 수 있다. 모든 이용자는 업데이트 후 새로고침해야 한다. 기본 주소도 없는 빌드 또는 명시적 관리자 복구 설정 `off`이면 기존 직접 저장 방식이며 잠금은 활성화되지 않는다. 주소가 연결된 이후에는 실패 시 직접 저장으로 우회하지 않는다.

## 배포

1. Google Apps Script에서 새 프로젝트를 만들고 Code.gs를 붙여 넣는다.
2. 프로젝트 설정에서 appsscript.json 표시를 켜고 제공된 manifest를 붙여 넣는다. Google Sheets 고급 서비스도 함께 등록한다. 새 기본 Cloud 프로젝트에서는 API가 자동 활성화된다. 기존 표준 Cloud 프로젝트를 연결한 경우 Sheets API를 별도로 활성화해야 한다.
3. Code.gs 상단 PACE_SETUP에 앱의 공개 OAuth client ID, 권한 시트 ID, 허용할 실적관리 시트 ID들을 설정한다. 실사용 명단·토큰은 저장소에 넣지 않는다. 별도 배포용 파일에는 현재 기본 앱 설정만 채워 전달할 수 있다.
4. 편집기에서 configureGateway를 실행하고 배포 계정의 권한을 승인한다. 이 계정은 권한 시트를 읽을 수 있어야 한다. PACE_ALLOWED_EMAILS를 사용하는 테스트 모드라면 권한 시트를 설정하지 않아도 된다.
5. 배포 > 새 배포 > 웹 앱. 실행 사용자: 나(배포 계정), 액세스: 모든 사용자(익명 요청 허용). 공개 진입점 자체는 Google에서 검증한 호출자 토큰·앱 ID·허용 명단·시트 목록으로 제한한다. 브라우저 쿠키 인증 대신 요청자의 Google 토큰을 POST 본문으로 전달하기 위한 설정이다.
6. `/exec` URL을 전달한다. 기본 주소 또는 GitHub Actions 변수에 설정한 뒤 정식 앱을 다시 빌드·배포한다. 배포 계정 OAuth 토큰은 명단 읽기에만 사용하며, 실제 쓰기는 항상 요청자 토큰을 사용한다.
7. 관리 > 실적관리 시트에서 연결 확인, 서로 다른 두 계정으로 테스트 시트 저장을 검증한다. 운영 시트에 가짜 테스트 자료를 올리지 않는다.

## 보안·정합성 계약

- URL은 `https://script.google.com/macros/s/.../exec`만 허용. 토큰은 POST 본문으로만 보내며 기록·Properties에 저장하지 않는다. ScriptApp.getOAuthToken을 클라이언트에 반환하지 않는다.
- Google tokeninfo에서 앱 audience와 만료 확인, userinfo에서 인증 이메일 확인, 등록된 명단과 시트 allowlist 검사. 시트 접근/쓰기 권한은 요청자의 토큰으로 Google이 검사한다.
- 명단은 권한 시트의 사용자 A:I만 읽는다. 이름/이메일 머리글 순서를 해석하고 비활성 상태가 있으면 제외한다. 가족·주소 등 다른 시트는 읽지 않는다.
- 파일별 120초 임대와 25초 갱신. 단일 스크립트의 LockService는 임대 상태 전환과 쓰기 실행 전체를 보호한다. 만료된 이전 임대로 저장·해제할 수 없다.
- 일반 추진현황 저장은 임대 획득 후 최신 데이터 읽기/기존 칸별 충돌 검사/저장/재확인을 수행한다. 덮어쓰기 대상은 해당 탭의 값·서식·메모 해시를 검사한다. 임대 구간에 직접 수정이 감지되면 저장을 막는다.
- 모든 Sheets mutation은 공통 transport를 통과. createSpreadsheet, 탭 생성/교체, 값 쓰기, append, batchUpdate를 포함. 다중 요청 helper에는 동일 임대를 명시적으로 전달하며 같은 브라우저의 독립 저장 작업도 임대를 공유하지 않는다.
- 응답 유실 시 쓰기를 재전송하지 않는다. 사용자+요청 ID별 6시간 영수증으로 실행 결과만 조회한다. 알 수 없는 쓰기 결과는 5분 격리하고 자동 재시도하지 않는다. 영수증 공간 부족 시 쓰기 전에 거절한다.
- 구글시트 직접 편집, 이전 앱/미리보기 버전, 별도 스크립트는 이 잠금을 따르지 않는다. 직접 편집의 해시 검사와 실제 Google 쓰기 사이까지 원자적으로 막는 기능은 아니다. 보호가 필요한 사용자는 최신 앱으로 저장해야 한다.
- 아직 Apps Script 실배포 전에는 실제 CORS/리디렉션, 계정 정책, 운영 명단을 검증할 수 없다. VM/가상 Google 응답 검증은 실서비스 연결 검증을 대체하지 않는다.

## 설정

Script Properties: PACE_CLIENT_ID, PACE_ACCESS_SHEET_ID, PACE_USERS_TAB(기본 사용자), PACE_ALLOWED_SHEET_IDS(쉼표 구분), PACE_ALLOWED_EMAILS(선택: 초기 테스트 계정). 새로 만든 파일 ID는 서버에서 자동 등록하지만 사용자의 Google 공유 권한을 넓히지는 않는다.

웹 앱 버전을 바꿀 때는 배포 관리에서 새 버전을 연결한다. 사용자별 URL 저장은 지원하지 않는다. 팀 전체가 동일 배포 주소를 사용해야 한다.

참고: [Google 웹 앱 배포](https://developers.google.com/apps-script/guides/web), [LockService](https://developers.google.com/apps-script/reference/lock), [Google 토큰 모델](https://developers.google.com/identity/oauth2/web/guides/use-token-model). 새 탭 생성과 내용 입력은 하나의 batchUpdate로 보내 입력 실패 시 빈 탭만 남는 일을 막는다.
