# KDTIME 인수인계(다른 Claude 계정·세션에서 이어서 작업하기)

이 문서와 저장소 맨 위의 `CLAUDE.md`만 읽으면, 새 계정의 Claude도 지금과 같은 방식으로 작업을 이어 갈 수 있어요.
비밀값(비밀번호·키·테스트 계정)은 이 문서에 없어요. 저장소가 공개라서 사람끼리 따로 전해요.

## 1. 사람이 먼저 해 둘 일(새 계정 주인)

| 할 일 | 어디서 | 메모 |
|---|---|---|
| GitHub 쓰기 권한 | (가장 쉬움) 새 Claude 계정에서도 **지금과 같은 GitHub 아이디**로 연결 | 다른 GitHub 아이디를 쓰면 저장소 Settings › Collaborators에서 그 아이디를 초대해요. |
| Claude에 GitHub 연결 | claude.ai › 설정 › 커넥터(GitHub) | 연결 뒤 Claude GitHub 앱이 이 저장소에 설치돼 있는지 확인해요. |
| 클라우드 환경 만들기 | claude.ai/code › 환경(또는 새 세션의 Claude에게 "HANDOFF 1번대로 환경 만들어 줘"라고 하면 승인 창이 떠요) | 이름 `gwangdeok-timetable`, 저장소 `askhimto321-dev/gwangdeok-timetable`, 네트워크는 '제한' + 패키지 저장소 허용 + 아래 주소 허용. |
| (필요할 때) Netlify | Netlify 팀 초대 | main에 머지하면 자동 배포돼요. 환경변수를 바꿀 일이 있을 때만 필요해요. |
| (필요할 때) 실제 사이트 확인용 테스트 계정 | 직접 전달 | 읽기만 해요. 저장소·채팅에 적지 않아요. |

클라우드 환경에 허용할 주소(지금 쓰는 그대로):

```
commons.wikimedia.org
upload.wikimedia.org
boomback.com
www.boomback.com
kdtime.netlify.app
files-scs.pstatic.net
mapleaio.com
www.mapleaio.com
docs.google.com
```

- 학교 사진(Wikimedia), 실제 사이트 읽기(kdtime.netlify.app), 학사 자료(docs.google.com) 등에 써요.
- 설치 스크립트는 없어도 돼요. 세션이 시작될 때 `npm ci`만 하면 돼요.
- 브라우저는 클라우드 환경에 이미 있어요(`/opt/pw-browsers/chromium`, `.mcp.json`의 Playwright).

## 2. 새 세션 첫 메시지 예시

> docs/HANDOFF.md와 CLAUDE.md를 읽고 그 방식대로 이어서 작업해 줘. 오늘 할 일: …

새 Claude는 다음 순서로 일해요(자세한 규칙은 CLAUDE.md).

1. `origin/main`에서 작업 브랜치를 새로 만든다.
2. 디자인 작업이면 스킬을 먼저 부른다(`design-taste-frontend`, `impeccable` 등).
3. 고친 뒤 확인:
   - `npm run build`
   - `npm test`
   - `.claude/skills/impeccable/scripts/impeccable detect --json --changed`
4. `src/patchNotes.js`의 PATCH_NOTES 맨 앞에 한 건 넣는다.
5. 테스트 앱(가짜 자료)으로 화면을 찍어 보여 준다(3장).
6. PR을 하나 올리고 **"PR N을 머지할까요?"라고 묻는다.** 승인을 받은 뒤에만 머지한다.
7. 머지한 뒤 작업 브랜치를 `origin/main`에 맞춰 다시 push한다.

GitHub은 `gh api`(REST)로만 다뤄요. 명령은 CLAUDE.md에 있어요.

## 3. 테스트 앱으로 화면 찍기(가짜 자료만)

```bash
bash tools/harness/setup.sh && (npx vite --config harness.config.js > /tmp/vite.log 2>&1 &)   # 포트 5174
ZONE="성적 산출" LOOK=dashboard CLICKS="3결과" node tools/harness/grade.mjs shots light
ZONE="생기부 작성" CLICKS="봉사활동|나이스" node tools/harness/volunteer.mjs shots dark
ZONE="생기부 작성" node tools/harness/snap.mjs shots light        # 그 밖의 선생님 ZONE 화면
pkill -f "vite --config harness"; rm -rf hz harness.config.js         # 끝나면 정리
```

- 각 스크립트 맨 위 주석에 쓰는 법(W·H·NAME·CSS·SORT·PICK 등)이 있어요.
- 성적 산출 3단계(결과)는 확인 게이트가 있어요. 찍을 때만 `TeacherGradeAnalyzer.jsx`의 `gatePassed`를 잠깐 `true ||`로 바꾸고, 커밋 전에 꼭 되돌려요.
- 학생·교사 이름은 `[학생1]`처럼 가짜예요. 바깥 주소는 막혀 있어요.

## 4. 스킬(저장소 `.claude/skills/`에 들어 있어서 새 계정에도 그대로 있어요)

| 언제 | 스킬 | 메모 |
|---|---|---|
| 모든 디자인 작업 시작 | `design-taste-frontend` | 사용자 지정 기본 스킬. 업무 화면은 `references/system.md`·`copy.md`·`motion.md` 규칙만 적용(글자 13px↑, 읽는 글 16px, 중립색+강조색 하나, 가는 선, 버튼 모양 하나). |
| 다듬기·점검 | `impeccable` | `critique`·`audit`·`polish`·`layout`·`colorize`·`typeset` 등. 커밋 전 `impeccable detect --json --changed`는 필수. |
| 새 화면·방향 잡기 | `frontend-design` | 함께 참고. |
| 움직임 | `emil-design-eng` → 만든 뒤 `review-animations` | 필요하면 `animate`·`choreograph`·`animation-performance`·`remove-animations`. |
| 화면이 밀릴 때 | `fix-layout-shift` | |
| 긴 이름·빈 값 등 극단 자료 | `break-ui` | |
| 디자인 시스템·시안 | `stitch-*`(Google Stitch) | Stitch 서버(MCP)를 쓰는 것은 사용자가 자기 Stitch API 키로 직접 연결해야 해요(키는 저장소에 넣지 않아요). 키 없이: `stitch-extract-design-md`·`stitch-taste-design`·`stitch-enhance-prompt`·`stitch-design-md`. |
| 작업 기록 | `task-observer` | 고친 점·반복 작업을 `.task-observer/`에 기록(git 제외). 실명 금지. |
| 그 밖에 들어 있는 것 | `apple-design`·`gestures`·`mobile-native`·`improve-animations`·`find-animation-opportunities`·`animation-vocabulary`·`ask-emil`·`learn-taste`·`pick-ui-library`·`prototype` | 필요할 때. |

플러그인 `vectorlab-ux-skills`(UX 점검 묶음)는 계정에 설치하는 것이라 새 계정에서 따로 설치해야 써요(없어도 됨).

### 4-1. 사용자가 가져다 준 스킬과 출처

모두 원본 그대로 저장소에 들어 있어서(폴더마다 라이선스 파일) 새 계정에서 따로 설치할 필요가 없어요. 새 버전이 필요할 때만 아래 출처에서 받아 같은 폴더에 덮어써요.

| 스킬(폴더) | 만든 곳 · 출처 | 라이선스 | 저장소에 넣은 때 |
|---|---|---|---|
| `design-taste-frontend` (taste-skill) | github.com/Leonxlnx/taste-skill | 폴더 안 LICENSE | 처음 디자인 작업 때("taste skill 저장소에 넣어줘") |
| `impeccable` | github.com/pbakaus/impeccable | Apache 2.0 | Emil 스킬과 함께 |
| `emil-design-eng`·`review-animations`·`animate`·`choreograph`·`animation-performance`·`animation-vocabulary`·`remove-animations`·`improve-animations`·`find-animation-opportunities`·`fix-layout-shift`·`break-ui`·`apple-design`·`gestures`·`mobile-native`·`ask-emil`·`learn-taste`·`pick-ui-library`·`prototype` | Emil Kowalski(emilkowal.ski) | MIT | Impeccable과 함께 |
| `frontend-design` | Anthropic(공식 frontend-design 스킬) | Apache 2.0 | task-observer와 함께 |
| `task-observer` | github.com/rebelytics/one-skill-to-rule-them-all (Eoghan Henn) | CC BY 4.0 | frontend-design과 함께 |
| `stitch-*` 21개 | github.com/google-labs-code/stitch-skills (Google Labs) | Apache 2.0 | "구글 Stitch 스킬도 추가" 요청 때 |

계정에 설치하는 것(저장소에 없음, 새 계정에서 다시 설치):

| 이름 | 어디서 | 메모 |
|---|---|---|
| 플러그인 `vectorlab-ux-skills` | Claude 앱 › 플러그인(마켓플레이스) | UX 점검 묶음(spacing·typography·anti-slop·forms 등). 없어도 작업은 돼요. |
| Stitch MCP 서버 | 사용자 본인의 Stitch API 키 | `stitch-generate-design` 등 서버를 쓰는 스킬에만 필요. 키는 저장소·채팅에 넣지 않아요. |
| Figma 커넥터 | claude.ai › 커넥터 | Figma 파일을 읽을 때만. |
| Playwright MCP | 저장소 `.mcp.json`에 이미 있음 | 새 계정에서 따로 할 일 없음. |

## 5. 사용자 피드백 모음(지금까지 대화에서 정리)

### 5-1. 매번 지켜야 하는 것
- **머지는 나눠 하지 않는다.** 한 요청(작업 중 추가 요청 포함)은 PR 하나, 승인받고 한 번에. 여러 번 강하게 짚은 점이에요.
- **머지 전에 시안·캡처를 보여 준다.** 크게 바꿀 땐 여러 안(A/B/…)을 실제 화면에 입혀 지금/바꾼 뒤로 비교.
- **스킬을 적극적으로 쓴다**("스킬 다 써", "앞으로 모든 디자인은 스킬 활용").
- **답은 한국어.** 학생·교사 실명은 어디에도 쓰지 않는다.
- 지적한 문제는 **근본 원인을 찾고, 필요하면 틀 자체를 바꾼다**(같은 지적이 되풀이되면 땜질하지 말 것).
- 패치노트는 하나하나 길게 쓰지 않고 요점만.

### 5-2. 화면 공통
- **가로·세로 스크롤 금지.** 세로로 너무 길면 탭·단계 마법사·한 화면 요약으로 나눈다. "세로형으로 너무 길다"가 가장 많이 나온 지적.
- **표:** 칸마다 구분선, 머리줄 옅은 색, 가운데 정렬(왼쪽 쏠림·오른쪽 여백 남는 것 싫어함), 고정폭 숫자, 내용에 맞는 칸 너비(이름·담당교사 칸이 쓸데없이 넓지 않게), 제목이 길면 머리줄을 위아래로 넓힘, 셀 병합이 맞는 곳은 병합. 이름·값 짝 목록과 카드 목록은 표로.
- **줄바꿈 금지:** 버튼·칩·컷 숫자가 두 줄로 꺾이면 바로 지적함.
- **글자:** 작거나 옅은 회색 설명 X, 표 안 글꼴·크기 통일, 딱딱한 글꼴보다 조금 둥근 것, 글자가 상자에 붙지 않게 여백.
- **설명 줄이기:** 숫자·제목 밑 뜻풀이, 카드 부제, "1이 가장 좋아요" 같은 문구 X. 필요하면 title 풀이.
- **용어:** 모호한 말은 전수 점검해 바꾼다(예: 다름→불일치, 걸러보기·확인함·학기말더참여 등). "해당없음"은 빈칸.
- **색:** 무채색+주황 한 가지에 갇히지 말되 알록달록·고채도 X, 자연스러운 스펙트럼, 등급 색은 등급컷 색과 맞춤. 라이트 모드도 다크만큼 단조롭지 않게(그라데이션 띠 등). 다크에서 강조 문구가 잘 보이게.
- **구분:** 탭 안 고른 상태도 구분되게, 탭 버튼과 실행 버튼 모양 다르게, 메뉴 묶음 유지(묶음 없애면 오히려 다운그레이드), 구역마다 색·모양 차이를 과하지 않게.
- **시각 자료:** 숫자·막대로 한눈에, 막대가 무엇을 뜻하는지 보이게, 오해할 수 있는 막대(등급컷이 낮아 길어 보이는 것) 조심.
- **디자인 방향:** AI 티 안 나게, 촌스럽지 않게, 지금 KDTIME 모양(상단 바·사이드바·HUD 머리 띠·주황 강조)과 어울리게. 참고: boomback.com, mapleaio.com, 애플·구글 등 IT 기업 사이트. PC 화면이 휴대폰보다 중요.
- **인쇄·PDF:** 구분선, 학생별 구분, 표지·요약 페이지 읽기 쉽게, 페이지 나눔 깔끔하게, 인쇄 누를 때 창 두 개 뜨지 않게.
- **저장:** 다시 올려도 기존 입력이 날아가지 않게(병합), 같은 내용은 유지하고 새로/바뀜 표시, 지우기 전 경고, 저장 전 표시.

### 5-3. 화면별
- **성적 산출:** 결과 요약 패널 기본 펼침, 석차가 잘 보이게, 수행 칸은 반영 점수만(세부는 마우스 올리면), 지필/수행/환산 뜻 색, 등급컷은 "1등급컷"처럼 표기·등급 색, 중간석차는 동점자 우선순위 쪽, 전출·자퇴 학생은 선택해 인정점 입력, 반 칸 좁게, 정렬은 반·번호순이 요약에도 적용.
- **최성보(출결·예방지도·추가학습):** 미도달은 수업 시수로만 계산, 미도달 과목은 학점×3 시수, 예방지도 인정 60%, 단계 마법사로 흐름이 보이게, 날짜는 미래 X·골고루 분산, 보충과제만이 기본, SLAT 이름 한 번에 바꾸기·최대 8시수, 한글 파일은 검은 글씨·담당교사까지 오른쪽 정렬·총괄표는 학생 수만큼 줄.
- **반편성:** 분리희망·세트(같은 반 희망) 구분 표시, 조합은 1건으로 세기, 이동 가능 반 필터·다중 선택, 원반 되돌리기(처음 엑셀 기준), 수강불가 과목 경고, 맞바꾼 내역이 명단·인쇄에 보이게.
- **생기부(세특):** 세특 문장 규칙은 `src/recordText.js`에 들어 있어요(첫 문장에 탐구 질문·수학 개념, "탐구를 시작함"·"의문을 제기함"·"살펴봄" 금지, 진로 직접 언급 X, 동기→질문→과정→결론→견해→역량 흐름). 날짜는 쓰지 않음, 소감문 분량 설정 가능.
- **봉사활동:** 확인서·나이스에 적힌 그대로 쓰기, 빗금·0시간은 시간 인정 안 함, 불일치는 확인서 칸/나이스 칸 나눠 표시, 확인서 사진+잘못된 부분 메모를 모아 담당 선생님께 넘길 수 있게, 결과 PDF는 학생별 구분.
- **업무 인수인계 탭:** 부서 사람만 배정 목록에, 첨부 지우기 전 경고·파일 이름 정하기, 월별 타임라인, 세부 업무 이동.

## 6. 두 계정이 함께 쓸 때

- 같은 브랜치를 동시에 쓰면 서로 덮어써요. 한 번에 한 계정만 작업하거나, 브랜치 이름을 계정마다 다르게 해요(`claude/<주제>-<계정>`).
- PR은 서로 겹치지 않게 하고, 머지 전에 `origin/main`을 합쳐서 충돌을 풀어요.
- 작업 기록 폴더(`.task-observer/`)는 개인정보 때문에 git에서 빠져 있어서 계정끼리 옮겨지지 않아요. 남길 교훈은 이 문서나 CLAUDE.md에 적어요.
