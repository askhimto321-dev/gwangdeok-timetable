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
  - 외부 스킬은 Emil Kowalski(MIT)·Impeccable(Apache 2.0) 원본을 그대로 넣었고, 각 폴더에 라이선스가 있다.

## 도구 연결
- 브라우저 자동화: 저장소의 `.mcp.json`에 Playwright MCP(`@playwright/mcp`)가 있다. 클라우드 환경의 Chromium(`/opt/pw-browsers/chromium`)을 쓰고, 다른 컴퓨터에서는 `PLAYWRIGHT_MCP_EXECUTABLE_PATH` 환경변수로 브라우저 경로를 바꾼다.
- 실제 사이트를 확인할 때는 테스트 계정으로 읽기만 하고, 저장(쓰기) 요청은 막는다.
- Figma: claude.ai 커넥터(Figma)로 연결해 디자인 파일을 읽는다.
