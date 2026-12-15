# KDTIME 작업 규칙

## 머지
- 한 번의 요청에서 나온 작업(작업 도중 추가로 받은 요청 포함)은 PR 하나로 모아 한 번에 머지한다. 중간에 나눠 머지하지 않는다.
- 같은 화면을 이어서 고치는 요청(색·크기·순서 등 연속 피드백)은 사용자가 끝났다고 할 때까지 같은 브랜치에 커밋만 쌓고 한 PR로 모은다. 중간 확인은 테스트 앱 캡처로 보여 주고, 끝인지 애매하면 머지 전에 묻는다.

## 디자인 작업
- 화면 모양·배치·색·글자·버튼처럼 디자인이 들어가는 작업은 반드시 `design-taste-frontend` 스킬(`.claude/skills/design-taste-frontend`)을 불러와 그 규칙대로 한다.
- 로그인 첫 화면처럼 소개용 페이지는 스킬 전체(히어로, 섹션, 사진, 검사 게이트)를 따른다.
- 업무 화면의 표(사용자가 여러 번 요청한 규칙): 칸마다 1px 테두리, 머리줄은 내용의 뜻 색으로 옅게 칠하고, 칸 안은 모두 가운데 정렬 + 숫자는 고정폭 숫자. 이름·값·입력칸이 짝지어 나열되는 곳(반영비율 등)은 줄 나열이 아니라 표로 만든다. 선택지가 두세 개인 고르기는 내용 너비만큼만 차지하게(가로로 늘이지 않기).
- 글자 줄이기(사용자 규칙): 숫자·제목 밑에 뜻풀이(예: "(1등급 최저 점수)", "점 이상", "막대 = 실제 인원…")를 덧붙이지 않는다. 꼭 필요한 설명은 마우스를 올리면 나오는 풀이(title)나 한 곳의 짧은 안내로만. 카드 머리에 부제 문장을 붙이지 않는다.
- 뜻 색(성적 화면): 지필=파랑, 수행=초록, 환산·결과·등급=주황, 최성보=청록, 주의=호박색. 흰 바탕+검정+회색만으로 화면을 채우지 않는다.
- 로그인 뒤 업무 화면(표, 탭, 입력)은 스킬의 `references/system.md`·`copy.md`·`motion.md` 규칙(글자 13px 이상·읽는 글은 16px, 대비, 중립색 + 강조색 하나, 가는 구분선, 버튼 하나의 모양, 눌림·마우스 올림 반응, 움직임 줄이기 설정 존중)을 적용한다.
- 함께 쓰는 디자인 스킬(기본 규칙은 위 `design-taste-frontend`가 우선):
  - 움직임(애니메이션·전환·드래그)을 만들거나 고칠 때: `emil-design-eng`, 만든 뒤 `review-animations`로 점검. 필요하면 `animate`·`choreograph`·`animation-performance`·`remove-animations`.
  - 화면을 다듬거나 점검할 때: `impeccable`(audit·critique·polish 등). 레이아웃이 밀리면 `fix-layout-shift`, 긴 이름·빈 값 등 극단 데이터 확인은 `break-ui`.
  - 새 화면을 만들거나 모양 방향을 잡을 때: `frontend-design`(Anthropic)도 함께 참고한다.
  - 구글 Stitch 스킬(`.claude/skills/stitch-*`, Google Labs stitch-skills, Apache 2.0): 디자인 시스템(DESIGN.md) 뽑기·시안 만들기·코드→디자인 변환에 쓴다. Stitch 서버(MCP)를 쓰는 스킬은 사용자가 자기 Stitch API 키로 MCP를 직접 연결해야 하고, 키는 저장소에 넣지 않는다. 키 없이도 쓸 수 있는 것: `stitch-extract-design-md`, `stitch-taste-design`, `stitch-enhance-prompt`, `stitch-design-md`(읽기 위주).
  - 외부 스킬은 Emil Kowalski(MIT)·Impeccable(Apache 2.0)·frontend-design(Anthropic, Apache 2.0)·task-observer(Eoghan Henn, CC BY 4.0)·Google Stitch(Apache 2.0) 원본을 그대로 넣었고, 각 폴더에 라이선스가 있다.
  - 홈페이지를 개선할 때는 위 스킬들을 계속 활용한다.
  - 모든 디자인 작업은 시작할 때 맞는 스킬을 먼저 불러온다(impeccable craft-floor·detect, design-taste-frontend, 움직임은 emil-design-eng·review-animations, 화면 전환·밀림은 fix-layout-shift, 긴 자료는 break-ui). 커밋 전에 `.claude/skills/impeccable/scripts/impeccable detect --json --changed`를 돌려 지적을 고친다.

## 작업 흐름(이전 대화에서 굳어진 방식)
- 다른 계정·새 세션이 이어받을 때는 `docs/HANDOFF.md`(사람이 할 준비, 테스트 앱, 사용자가 짚은 점)를 먼저 읽는다.
- 답은 한국어로. 학생·선생님 실명은 답·커밋·PR·기록 어디에도 쓰지 않는다(스크린숏에 보여도). 저장소는 공개라 비밀값·보안 취약점 내용을 커밋·PR에 넣지 않는다. 모델 이름도 커밋·PR에 넣지 않는다.
- 브랜치: 작업 브랜치를 `origin/main`에서 새로 만들고, 끝나면 PR 하나로 올려 머지까지 한다(위 '머지' 규칙). 머지 뒤 작업 브랜치를 `origin/main`에 맞춰 다시 push한다.
- GitHub은 `gh api`(REST)로: PR 만들기 `gh api repos/askhimto321-dev/gwangdeok-timetable/pulls -X POST -f title=… -f head=… -f base=main -f body=…`, 머지 `gh api repos/askhimto321-dev/gwangdeok-timetable/pulls/<번호>/merge -X PUT -f merge_method=merge`.
- 커밋 전 확인: `npm run build`, `npm test`, `.claude/skills/impeccable/scripts/impeccable detect --json --changed`(알려진 오탐: uiMode.js 1878·3844·4568 근처, PreventAttendance.jsx 1958 근처, RecordWriter.jsx 243 근처의 탭 밑줄·격자 — 원래 있던 것). vite 빌드는 빠진 import를 못 잡으니 아이콘을 새로 쓰면 import를 꼭 확인한다.
- 바뀐 점은 `src/patchNotes.js`의 PATCH_NOTES 맨 앞에 한 건 넣는다(id는 날짜-영문자, audience staff/all/student).
- 화면 확인: `bash tools/harness/setup.sh && npx vite --config harness.config.js`(포트 5174) 뒤 `ZONE="성적 산출" node tools/harness/snap.mjs <폴더> light|dark`(성적 산출 결과는 `tools/harness/grade.mjs`, 봉사활동은 `tools/harness/volunteer.mjs`). 가짜 자료로만 돌고 바깥 주소는 막는다. 끝나면 `pkill -f "vite --config harness"; rm -rf hz harness.config.js`.
- 다크 모드: uiMode.js가 다른 스타일시트의 색을 바꿔 칠하므로, 다크에서 꼭 지켜야 할 색은 uiMode.js 기본 시트에 `[data-kd-ui="dark"] …{…!important}`로 넣는다. 밝은 HUD는 `:root:not([data-kd-ui="dark"])[data-kd-hero="hud"]` 앞머리.
- 저장: 여러 선생님이 같은 자료를 고치므로 통째 덮어쓰기(`writeStorage`) 대신 `updateStorage(key, fallback, cur => …)`로 저장소의 최신 값에 고쳐 넣는다. 못 읽은 상태(읽기 실패)에서는 저장하지 않는다.
- 백업: 자료를 덮어쓸 때마다 이전 값이 30분 간격으로 자동 백업되고(관리자 › 백업·복원), 서버가 매일 12:00·18:00 전체 스냅샷을 14일치 남긴다(netlify/functions/backup-scheduled.mjs, '시각 기준 되돌리기').
- 디자인 방향(사용자 피드백): 지금 KDTIME 모양(상단 바·사이드바·HUD 머리 띠·주황 강조)을 유지하면서 덜어낸다. 필요한 정보(파일 경로 등)는 지우지 말고 읽기 쉽게, 상태는 숫자·막대로 한눈에, 촌스럽거나 알록달록하지 않게, 시안은 실제 화면에 스타일을 입혀 지금/바꾼 뒤로 비교해 보여 준다.

## 도구 연결
- 브라우저 자동화: 저장소의 `.mcp.json`에 Playwright MCP(`@playwright/mcp`)가 있다. 클라우드 환경의 Chromium(`/opt/pw-browsers/chromium`)을 쓰고, 다른 컴퓨터에서는 `PLAYWRIGHT_MCP_EXECUTABLE_PATH` 환경변수로 브라우저 경로를 바꾼다.
- 실제 사이트를 확인할 때는 테스트 계정으로 읽기만 하고, 저장(쓰기) 요청은 막는다.
- Figma: claude.ai 커넥터(Figma)로 연결해 디자인 파일을 읽는다.

## 작업 관찰(task-observer)
- `task-observer` 스킬로 작업 중 고친 점·반복 작업을 기록해 스킬 개선안으로 모은다. 기록 폴더 `.task-observer/`는 git에서 빼 두었다(학생 이름 등 개인정보가 공개 저장소에 올라가지 않게). 기록에도 학생·선생님 실명은 적지 않는다.
- 클라우드 세션은 끝나면 기록이 지워질 수 있으니, 남길 만한 개선안은 사용자에게 보여 주고 승인받은 것만 스킬·이 파일에 반영한다.

(task-observer activation block — template of v3.13.0)
Before the first tool call of any session, the first turn after a
compaction included, and before writing or proposing a plan, invoke the
task-observer skill AND run its Session Start Protocol: loading alone
activates nothing, and a harness note not to re-execute earlier skills does
not cover this protocol. The first call is one batch: an `ls` of the
workspace path below, the skill load and its per-skill lookup. A host that
requires its plan call first puts it in that batch, the protocol as its
first item, revised after the scan. Every turn with a tool call counts,
however simple it looks. Report a step you did not run in one line before
the answer when the user can act on it; every skipped step is recorded in
skill-observations/session-starts.log for the user. If the skill does not
resolve, tell the user in your first reply, never only in a log, naming the
probe (the skill listing, or the directory on disk); re-check the listing
on every later turn with a tool call and run the protocol the first time it
resolves. On disk but unlisted, or refused ("Unknown skill"): read its
SKILL.md directly and run the protocol; that is the activation, said once.

After each task, list this session's observation records and append, in the
same turn, a one-line summary of it to skill-observations/checkpoints.log
(ids and titles, or "none logged" plus one line per user correction and per
incident, each with why it is not an observation), never from memory. The
reply names what was logged, or that nothing was, in one line; details are
in that file. It catches a skill that never ran.

The task-observer workspace for this project is:
  /home/user/gwangdeok-timetable/.task-observer
Every path the skill uses derives from that root, never from the working
directory. A subagent dispatched by a session that runs this protocol does
not run it and does not write to the log; it reports its findings to its
caller.
