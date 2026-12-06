# KDTIME 작업 규칙

## 머지
- 한 번의 요청에서 나온 작업(작업 도중 추가로 받은 요청 포함)은 PR 하나로 모아 한 번에 머지한다. 중간에 나눠 머지하지 않는다.

## 디자인 작업
- 화면 모양·배치·색·글자·버튼처럼 디자인이 들어가는 작업은 반드시 `design-taste-frontend` 스킬(`.claude/skills/design-taste-frontend`)을 불러와 그 규칙대로 한다.
- 로그인 첫 화면처럼 소개용 페이지는 스킬 전체(히어로, 섹션, 사진, 검사 게이트)를 따른다.
- 로그인 뒤 업무 화면(표, 탭, 입력)은 스킬의 `references/system.md`·`copy.md`·`motion.md` 규칙(글자 13px 이상·읽는 글은 16px, 대비, 중립색 + 강조색 하나, 가는 구분선, 버튼 하나의 모양, 눌림·마우스 올림 반응, 움직임 줄이기 설정 존중)을 적용한다.
- 함께 쓰는 디자인 스킬(기본 규칙은 위 `design-taste-frontend`가 우선):
  - 움직임(애니메이션·전환·드래그)을 만들거나 고칠 때: `emil-design-eng`, 만든 뒤 `review-animations`로 점검. 필요하면 `animate`·`choreograph`·`animation-performance`·`remove-animations`.
  - 화면을 다듬거나 점검할 때: `impeccable`(audit·critique·polish 등). 레이아웃이 밀리면 `fix-layout-shift`, 긴 이름·빈 값 등 극단 데이터 확인은 `break-ui`.
  - 새 화면을 만들거나 모양 방향을 잡을 때: `frontend-design`(Anthropic)도 함께 참고한다.
  - 외부 스킬은 Emil Kowalski(MIT)·Impeccable(Apache 2.0)·frontend-design(Anthropic, Apache 2.0)·task-observer(Eoghan Henn, CC BY 4.0) 원본을 그대로 넣었고, 각 폴더에 라이선스가 있다.
  - 홈페이지를 개선할 때는 위 스킬들을 계속 활용한다.
  - 모든 디자인 작업은 시작할 때 맞는 스킬을 먼저 불러온다(impeccable craft-floor·detect, design-taste-frontend, 움직임은 emil-design-eng·review-animations, 화면 전환·밀림은 fix-layout-shift, 긴 자료는 break-ui). 커밋 전에 `.claude/skills/impeccable/scripts/impeccable detect --json --changed`를 돌려 지적을 고친다.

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
