# KDTIME 인수인계(다른 Claude 계정·세션에서 이어서 작업하기)

이 문서와 저장소 맨 위의 `CLAUDE.md`만 읽으면, 새 계정의 Claude도 지금과 같은 방식으로 작업을 이어 갈 수 있어요.
비밀값(비밀번호·키·테스트 계정)은 이 문서에 없어요. 저장소가 공개라서 사람끼리 따로 전해요.

## 1. 사람이 먼저 해 둘 일(새 계정 주인)

| 할 일 | 어디서 | 메모 |
|---|---|---|
| GitHub 쓰기 권한 | 저장소 Settings › Collaborators | 새 계정이 쓰는 GitHub 아이디를 협업자로 초대해요(같은 GitHub 아이디를 쓰면 필요 없어요). |
| Claude에 GitHub 연결 | claude.ai › 설정 › 커넥터(GitHub) | 연결 뒤 Claude GitHub 앱이 이 저장소에 설치돼 있는지 확인해요. |
| 클라우드 환경 만들기 | claude.ai/code › 환경 | 이름 `gwangdeok-timetable`, 저장소 `askhimto321-dev/gwangdeok-timetable`, 네트워크는 '제한' + 패키지 저장소 허용 + 아래 주소 허용. |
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

## 4. 사용자가 여러 번 짚은 것(작업 기록에서 옮김)

| 짚은 점 | 이렇게 해요 |
|---|---|
| 탭 묶음을 평평한 밑줄 탭으로 바꾸니 묶음이 안 보였어요 | 묶음 구분은 남기고, 모양을 크게 바꿀 땐 시안(지금/바꾼 뒤)을 먼저 보여 줘요. |
| "다시 디자인"을 부탁했는데 조금만 고쳐 왔어요 | 다시 디자인은 방향을 새로 잡아요. 가로 스크롤은 만들지 않아요. |
| 업무 화면이 글자만 빽빽하고 구역이 다 똑같아 보였어요 | 뜻 색, 숫자·막대로 한눈에 보이게, 구역마다 모양을 다르게 해요. |
| 디자인 스킬을 안 불러오고 작업했어요 | 디자인 작업마다 처음에 스킬을 불러와요. |
| 표 구조(칸 구분선·정렬)를 여러 번 고쳐 달라고 했어요 | CLAUDE.md의 표 규칙: 칸마다 1px 선, 옅은 색 머리줄, 가운데 정렬, 고정폭 숫자. |
| 한글 문서 고침이 네 번이나 같은 문제로 돌아왔어요 | 만든 파일을 다시 열어 구조를 자동으로 검사한 뒤 넘겨요. |
| 이름·값 짝 목록을 줄글처럼 늘어놓았어요 | 짝지어 나열되는 것은 표로 만들어요. |

최근 몇 주의 흐름:

- 성적 산출: 결과 보기(대시보드·목록·학생 조회·반별), 수행 반영비율 점검, 요약 표.
- 봉사활동: 확인서 사진 점검, 나이스 누가기록 대조, 결과 PDF.
- 동아리 목록을 다듬었어요.
- 데이터 관리 화면들을 표로 바꿨어요.

`src/patchNotes.js` 맨 앞 몇 건을 보면 최근에 바뀐 내용을 알 수 있어요.

## 5. 두 계정이 함께 쓸 때

- 같은 브랜치를 동시에 쓰면 서로 덮어써요. 한 번에 한 계정만 작업하거나, 브랜치 이름을 계정마다 다르게 해요(`claude/<주제>-<계정>`).
- PR은 서로 겹치지 않게 하고, 머지 전에 `origin/main`을 합쳐서 충돌을 풀어요.
- 작업 기록 폴더(`.task-observer/`)는 개인정보 때문에 git에서 빠져 있어서 계정끼리 옮겨지지 않아요. 남길 교훈은 이 문서나 CLAUDE.md에 적어요.
