import { WORK_YEAR } from "./yearScope.js";
// 생기부 글 도우미: 나이스 바이트 수, 영역별 기본 한도, 기재요령 점검, 활동별 세특 합치기.
// 기재요령 근거: 광덕고 "한눈으로 파악하는 학교생활기록부 기재 요령 연수"(2026.05.08.) 9~10쪽.

// 나이스 바이트: 한글 등 2바이트 넘는 글자 3, 영문·숫자·공백·기본 기호 1, 줄바꿈(엔터) 2.
export function neisBytes(text = "") {
  let bytes = 0;
  for (const ch of String(text || "").replace(/\r\n?/g, "\n")) {
    if (ch === "\n") bytes += 2;
    else bytes += ch.codePointAt(0) <= 0x7f ? 1 : 3;
  }
  return bytes;
}
export function charCount(text = "") {
  return Array.from(String(text || "").replace(/\r\n?/g, "\n")).length;
}

// 영역별 한도(바이트). 2026학년도 기재요령 기준 글자 수 × 3.
// 진로활동 700자 → 500자(1,500바이트), 행동특성 및 종합의견 500자 → 300자(900바이트).
// 바뀐 한도는 2026.3.1 고1·고2부터, 고3은 2027.3.1부터 적용 → 2026학년도 3학년은 예전 한도(areaLimit).
export const RECORD_AREAS = {
  autonomy: { key: "autonomy", label: "자율·자치활동", short: "자율·자치", limit: 1500 },
  career: { key: "career", label: "진로활동", short: "진로", limit: 1500 },
  behavior: { key: "behavior", label: "행동특성 및 종합의견", short: "행발", limit: 900 },
  subject: { key: "subject", label: "과목별 세부능력 및 특기사항", short: "과세특", limit: 1500 },
};
export const HOMEROOM_AREAS = ["autonomy", "career", "behavior"];
const LEGACY_LIMITS = { career: 2100, behavior: 1500 };
// 학년에 맞는 한도: 3학년은 2027학년도 전까지 예전 한도
export function areaLimit(key, grade = "", year = WORK_YEAR) {
  if (String(grade) === "3" && year < 2027 && LEGACY_LIMITS[key]) return LEGACY_LIMITS[key];
  return RECORD_AREAS[key]?.limit || RECORD_AREAS.subject.limit;
}

// 활동별 세특을 한 덩어리로: 비어 있는 활동은 빼고 활동마다 줄을 바꿉니다.
export function mergeActivities(activities = [], texts = {}) {
  return activities.map(act => String(texts?.[act.id] || "").trim()).filter(Boolean).join("\n");
}

// ── 기재요령 점검 ─────────────────────────────────────────────────────────
// level: "block" = 기재 불가(꼭 고치기) · "warn" = 고치기 권장
const SPECIAL = [
  [/·/g, "가운데점(·)", "쉼표(,)나 '및', '또는'으로"],
  [/[‘’“”]/g, "둥근 따옴표", "작은따옴표(')로"],
  [/[[\]［］【】]/g, "꺽쇠 괄호([ ])", "빼기"],
  [/[~～∼]/g, "물결(~)", "기간은 하이픈(-)으로"],
  [/[★☆●○◎◇◆□■△▲▽▼→←↑↓↔※『』「」《》〈〉♥♡♪◀▶►◁▷…]/g, "특수기호", "한글 문자표 특수기호는 쓰지 않기"],
];
const BRANDS = [
  ["구글 클래스룸|Google Classroom", "학습 플랫폼"], ["구글 문서|Google Docs", "온라인 문서 편집기"], ["구글|Google", "포털사이트"],
  ["네이버|NAVER|Naver", "포털사이트"], ["Daum", "포털사이트"],
  ["유튜버|YouTuber", "동영상 크리에이터"], ["유튜브|YouTube|Youtube", "동영상 플랫폼"], ["넷플릭스|Netflix", "동영상 플랫폼"], ["티빙|TVING", "동영상 플랫폼"], ["왓챠|watcha", "동영상 플랫폼"],
  ["틱톡|TikTok", "엔터테인먼트 플랫폼"], ["인스타그램|Instagram", "소셜네트워크서비스"], ["트위터|Twitter", "소셜네트워크서비스"], ["페이스북|Facebook", "소셜네트워크서비스"],
  ["카카오톡|KakaoTalk", "메신저"], ["카카오|Kakao", "기업명 대신 일반 표현"], ["LINE", "메신저"], ["삼성(?![가-힣]{0,1}분)(?=$|[^가-힣]|전자|그룹|의|에서|에|이|은|을|과|와|처럼)|Samsung", "기업명 대신 일반 표현"],
  ["줌(?=\\s|$|으로|을|를)|Zoom", "화상 회의"], ["EBS 온라인클래스", "온라인 클래스"],
  ["미리캔버스", "디자인 제작 플랫폼"], ["망고보드", "디자인 제작 플랫폼"], ["캔바|Canva", "디자인 제작 플랫폼"],
  ["챗\\s?GPT|챗지피티|Chat\\s?GPT", "대화형 인공지능"], ["제미나이|Gemini", "대화형 인공지능"], ["뤼튼|wrtn", "대화형 인공지능"],
  ["블로(?!그|거|킹|흐|우)|Vllo", "영상 편집 프로그램"], ["프리미어 ?프로|Premiere Pro", "영상 편집 프로그램"], ["파이널 ?컷|Final Cut Pro", "영상 편집 프로그램"],
  ["아이패드|iPad", "태블릿PC"], ["갤럭시 ?탭|Galaxy Tab", "태블릿PC"], ["크롬북|Chromebook", "휴대용 컴퓨터"],
  ["TED", "온라인 강연회"], ["패들렛|Padlet", "협업 플랫폼"], ["띵커벨|ThinkerBell", "협업 플랫폼"],
  ["커리어넷|careernet", "진로정보망"], ["메이저맵|majormap", "진로 정보 사이트"], ["홀랜드|Holland", "직업선호도 검사"], ["MBTI", "성격유형 검사"],
  ["비트코인|Bitcoin", "가상화폐"], ["알트코인|Altcoin", "가상화폐"], ["ESG", "지속 가능 경영"],
];
const AGENCIES = [["유네스코|UNESCO", "국제기구"], ["WTO|OECD|IMF|IAEA|NATO|WHO", "국제기구"], ["UN(?![A-Za-z])|EU(?![A-Za-z])", "국제기구"], ["통계청", "국가 통계 기관"], ["금융감독원", "금융 관리 기관"]];
const BANNED_TERMS = [
  ["대회(?!의)", "교내외 대회 이름·결과는 쓰지 않기(경기·활동 등으로)"], ["(?<![가-힣])수상(?!\\s?(?:안전|스키|레저|구조|생물|가옥|교통|택시|버스|스포츠|활동|훈련|생활|도시))(?=함|하|했|실적|경력|자|작|내역|\\s|$|[.,])|(?:(?<![가-힣])(?:금|은|동|대|최우수|우수|장려|특별|최고|인기|모범|봉사)?상|상장)을\\s?받", "수상 실적은 쓰지 않기"], ["자격증", "자격증은 쓰지 않기"],
  ["소논문|논문", "'학술자료' 등으로"], ["어학\\s?시험|인증\\s?시험|토익|토플|TOEIC|TOEFL|TEPS|HSK|JLPT", "어학·인증시험은 쓰지 않기"],
  ["모의고사|전국연합\\s?학력평가|학력평가", "모의고사·전국연합평가 성적은 쓰지 않기"],
  ["해외\\s?(연수|봉사|활동)|어학연수", "해외 활동은 쓰지 않기"], ["(?:책|도서|저서|시집|소설|동화책|그림책)[을를]?\\s?(?:출판|출간)|도서\\s?출간|출간(?:함|하여|했)", "도서 출간은 쓰지 않기"], ["특허", "특허 등록은 쓰지 않기"],
  ["장학생|장학금", "장학 관련 내용은 쓰지 않기"], ["(?:부모님?|아버지|어머니|친인척)[가-힣]{0,2}\\s?(?:[가-힣]+\\s)?(?:직업|직장|회사|사업|교수|의사|변호사|판사|검사|공무원|대표|사장|임원|근무)", "부모·친인척의 직업·사회·경제적 지위는 쓰지 않기"],
  ["[가-힣A-Za-z]{2,}\\s?재단(?![하해한된되질사])|재단법인", "재단명은 쓰지 않기"], ["(?<!학교|학급|교내|지역|마을|동네|학년|과학|수학|독서|영어|체육|음악|미술|문화|진로|동아리|가을|봄|여름|겨울|작은|한마당)(?<=[가-힣A-Za-z0-9]{2})축제", "학교 축제명은 쓰지 않기('학교 축제'처럼 일반 명칭으로)"],
];
const ALLOWED_EN = new Set(["STEAM", "STEM", "QR", "AED", "CPR", "GPS", "LED", "USB", "PDF", "OTT", "CAD", "SW", "HW", "MRI", "CT", "UV", "OX", "PBL", "LH", "API", "CO", "D",
  "CEO", "PD", "UCC", "IT", "POP", "CF", "TV", "PAPS", "SNS", "PPT", "AI", "km", "m", "kg", "cm", "mm", "g", "mg", "ml", "L", "DNA", "RNA", "PC", "IoT", "VR", "AR", "CO2", "pH"]);

const UNIV_SHORT = "서울|연세|고려|서강|성균관|한양|중앙|경희|한국외|외|서울시립|시립|건국|동국|홍익|국민|숭실|세종|단국|아주|인하|광운|명지|상명|가톨릭|가천|삼육|한성|서경|인천|부산|경북|경상국립|경상|전남|전북|충남|충북|강원|제주|부경|한국교원|교원|서울교|경인교|공주교|청주교|춘천교|서울과기|과기|한국항공|항공|울산|영남|계명|동아|조선|한림|순천향|한동|경기|수원|용인|한신|협성|강남|한국체|한국예술종합|카톨릭|포항공|한국공학|한국기술교육|안양|대진|평택|을지|차의과학|성결|루터|백석|호서|선문|남서울|상지|연세미래|고려세종";
const UNIV_RE = new RegExp(`[가-힣A-Za-z]+대학교|(?<![가-힣])(?:${UNIV_SHORT})대(?![가-힣])|(?<![가-힣])(?:${UNIV_SHORT})대(?=에|의|를|을|로|와|과|에서|생|학생|\\s?[가-힣]+(?:학과|학부|캠퍼스))|[가-힣]{2,}여대(?![가-힣])|[가-힣]{2,}대\\s[가-힣]+(?:학과|학부)|KAIST|카이스트|POSTECH|포스텍|UNIST|유니스트|GIST|지스트|DGIST|디지스트|사관학교|경찰대`, "g");
function findAll(text, re) {
  const out = [];
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m;
  while ((m = g.exec(text))) { if (!m[0]) { g.lastIndex += 1; continue; } out.push({ index: m.index, match: m[0] }); }
  return out;
}

export function checkRecordText(text = "") {
  const value = String(text || "");
  const issues = [];
  const add = (level, kind, match, index, fix) => issues.push({ level, kind, match, index, fix });
  SPECIAL.forEach(([re, name, fix]) => findAll(value, re).forEach(hit => add("block", `특수문자 · ${name}`, hit.match, hit.index, fix)));
  // 대학명: '~대학교', 줄임말 목록(서울대·연세대 등), '~여대', '~대 ~학과'만 잡아요('순서대로', '계획대로'는 대학이 아니에요).
  findAll(value, UNIV_RE)
    .forEach(hit => add("block", "대학명", hit.match, hit.index, "특정 대학명은 쓰지 않기"));
  BRANDS.forEach(([pattern, fix]) => findAll(value, new RegExp(`(?<![A-Za-z가-힣])(?:${pattern})(?![A-Za-z])`, "g")).forEach(hit => add("block", "상호명", hit.match, hit.index, `'${fix}' 등으로`)));
  AGENCIES.forEach(([pattern, fix]) => findAll(value, new RegExp(`(?<![A-Za-z가-힣])(?:${pattern})`, "g")).forEach(hit => add("block", "기관명", hit.match, hit.index, `'${fix}' 등으로`)));
  BANNED_TERMS.forEach(([pattern, fix]) => findAll(value, new RegExp(pattern, "g")).forEach(hit => add("block", "입력 불가 용어", hit.match, hit.index, fix)));
  // 오타 의심: 자음·모음만 있는 글자(ㅇㅇ, ㅏㅇ), 같은 낱말 연달아, 마침표 겹침
  findAll(value, /[\u3131-\u318E]+/g).forEach(hit => add("block", "오타 의심", hit.match, hit.index, "자음·모음만 있는 글자예요. 고치거나 지워 주세요"));
  findAll(value, /(?<![가-힣A-Za-z])([가-힣]{2,})\s+\1(?![가-힣])/g).forEach(hit => add("warn", "오타 의심", hit.match, hit.index, "같은 낱말이 두 번 연달아 있어요"));
  findAll(value, /\.{2,}|,{2,}|\s+[.,](?=\s|$)/g).forEach(hit => add("warn", "오타 의심", hit.match.trim() || hit.match, hit.index, "문장부호를 확인해 주세요"));
  // 문장 끝: 과거·미래형, 학생 입장(셀프 생기부) 표현
  findAll(value, /[가-힣]*(?:했음|하였음|었음|았음|였음|겠음|할 것임|할 예정임)(?=\s*[.\n]|\s*$)/g).forEach(hit => add("warn", "시제", hit.match, hit.index, "현재형 종결어미로(~함, ~임)"));
  findAll(value, /[가-힣]*(?:파악함|이해함|깨달음|다짐함|느낌|배움|고찰함|분석함|알게 됨|알게됨|생각함|결심함|체득함|인식함|살펴봄|되돌아봄|돌아봄)(?=\s*[.\n]|\s*$)/g).forEach(hit => add("warn", "학생 입장 표현", hit.match, hit.index, "교사 관찰로(~하는 모습을 보임, ~이 돋보임)"));
  // 소감문을 그대로 옮긴 표현·인물 직함(교사 관찰 기록에 맞지 않음)
  findAll(value, /소감문|(?:서술|진술|기술)함|(?<![가-힣])강사(?!항|업|진)|강연자|(?<![가-힣])연사(?=[의가를는께])/g).forEach(hit => add("warn", "학생 입장 표현", hit.match, hit.index, /소감/.test(hit.match) || /함$/.test(hit.match) ? "학생이 쓴 글을 옮긴 표현이에요. 활동 사실을 교사 관찰로 바꿔 써 주세요" : "강사·강연자 같은 인물은 쓰지 않아요. '~ 교육(특강)에 참여하여'처럼 활동으로 써 주세요"));
  // 영문: 허용 목록 밖의 영어 낱말
  findAll(value, /(?<![0-9A-Za-z])[A-Za-z][A-Za-z0-9]*/g).forEach(hit => {
    if (ALLOWED_EN.has(hit.match) || issues.some(issue => issue.index <= hit.index && hit.index < issue.index + issue.match.length)) return;
    add("warn", "영문", hit.match, hit.index, "문자는 한글로(부득이한 경우만 영문)");
  });
  // 임원 경력만 적힌 줄(예: '학급자치회 회장(2026.08.13.-2027.02.28.)'): 나이스 임원 칸처럼 이름만 있고 문장이 아니에요.
  String(value).split(/\n/).forEach(line => {
    const t = line.trim();
    if (!t || t.length > 60) return;
    if (/(?:부?회장|부?반장|부?실장|대의원|임원|부?위원장|부?부장|차장|총무|서기|회계|부?대표|기장|조장|팀장)\s*(?:\([^()]*\))?\s*[.。]?$/.test(t) && !/[가-힣](?:함|임|음|됨|봄|짐|김|림|힘|킴|움|줌|춤|름)\s*[.。]?\s*$/.test(t)) {
      add("warn", "임원 문장 완성", t.length > 24 ? `${t.slice(0, 24)}…` : t, value.indexOf(t), "임원 이름·기간만 있어요. '~회장(기간)으로서 ~을 이끎.'처럼 맡은 역할과 활동을 문장으로 완성해 주세요");
    }
  });
  // 기간이 적힌 줄의 학기 표기(예: '1학기 학급자치회 회장(2026.03.02.-2026.08.12.)', '2학기 또래멘토링'): 기간으로 알 수 있어 학기는 빼요.
  let semesterAt = 0;
  value.split("\n").forEach(line => {
    if (/\d{4}\.\s?\d{1,2}\.\s?\d{1,2}/.test(line))
      findAll(line, /(?<![0-9가-힣])(?:1\s?[,·]\s?2|[12])\s?학기/g).forEach(hit => add("warn", "학기 표기", hit.match, semesterAt + hit.index, "기간이 적혀 있어 학기는 쓰지 않아요. 학기 표기를 빼 주세요"));
    semesterAt += line.length + 1;
  });
  // 줄마다 끝맺음: 마침표로 끝나는지, '~함. ~임. ~음. ~이끎.'처럼 명사형(받침 ㅁ·ㄻ)으로 끝나는지
  // (행사 세특을 줄 바꿔 넣으면 줄마다 한 덩어리라, 마지막 줄만 보면 중간 줄의 끊긴 문장을 놓쳐요)
  let offset = 0;
  const lines = String(value).split("\n").map(line => { const at = offset; offset += line.length + 1; return { line, at }; }).filter(({ line }) => line.trim());
  lines.forEach(({ line, at }, index) => {
    const tail = line.trim();
    const last = index === lines.length - 1;
    const where = last ? "마지막 문장" : `${index + 1}번째 줄`;
    // 끝의 괄호(기간 등)는 떼고 봐요: '회장(2026.08.13.-2027.02.28.)'의 괄호 안 마침표를 문장 끝으로 보지 않게
    const end = tail.replace(/\s*\([^()]*\)\s*$/, "").replace(/["'\]]+$/, "");
    const lastHangul = (end.replace(/[.!?]+$/, "").match(/[가-힣]$/) || [])[0];
    const pos = at + line.length - 1;
    if (!/[.!?]$/.test(end)) add("warn", "문장 끝 확인", tail.slice(-12), pos, `${where}이 마침표로 끝나지 않아요. '~함.', '~임.'처럼 끝내 주세요`);
    // 받침 ㅁ(함·임·음) 또는 ㄻ(이끎·만듦·삶)이면 명사형 종결로 봐요.
    else if (lastHangul && ![16, 10].includes((lastHangul.charCodeAt(0) - 0xAC00) % 28)) add("warn", "문장 끝 확인", tail.slice(-12), pos, `${where}이 '~함. ~임. ~음.' 같은 종결어미로 끝나는지 확인해 주세요(낱말로 끝나면 문장이 끊긴 것일 수 있어요)`);
  });
  // 같은 끝맺음 반복: '~돋보임.'처럼 같은 끝말로 끝나는 문장이 3번 넘게 이어지면 알려요
  const endWords = splitSentences(value).map(sentence => (sentence.replace(/[.!?\s]+$/, "").match(/[가-힣]+$/) || [""])[0].slice(-3)).filter(Boolean);
  const endCount = {}; endWords.forEach(w => { endCount[w] = (endCount[w] || 0) + 1; });
  Object.entries(endCount).filter(([, n]) => n >= 3).forEach(([w, n]) => add("warn", "같은 끝맺음 반복", `~${w}. ×${n}`, Math.max(0, value.lastIndexOf(w)), `'~${w}'로 끝나는 문장이 ${n}개예요. 끝맺음을 다양하게 바꿔 보세요(~함, ~을 보임, ~에 기여함 등)`));
  // 태도 표현 반복: 한 단락(줄)에서 '집중함·경청함·성실히 참여함' 같은 태도 문장이 3번 넘게 나오면 분량 채우기용 반복일 수 있어요
  let lineAt = 0;
  value.split("\n").forEach(line => {
    const sentences = splitSentences(line);
    const hits = sentences.filter(sentence => ATTITUDE_RE.test(sentence) && ATTITUDE_END_RE.test(sentence.replace(/[.!?\s]+$/, "")));
    // '~에 참여하여'로 시작한 단락을 '~에 참여함'으로 또 맺으면 같은 말을 두 번 한 셈이에요
    const lastSentence = sentences[sentences.length - 1] || "";
    const endHit = sentences.length && /참여하여|참여해|참가하여|참가해/.test(sentences[0]) ? lastSentence.replace(/[.!?\s]+$/, "").match(/(?<!도\s?)(?:참여|참가)(?:함|하는 모습을 보임)$/) : null;
    if (endHit && (sentences.length > 1 || lastSentence.search(/참여하여|참여해|참가하여|참가해/) < endHit.index)) add("warn", "'참여' 겹침", endHit[0], lineAt + line.lastIndexOf(endHit[0]), "'~에 참여하여'로 시작한 단락을 '참여함'으로 또 맺었어요. 끝은 학생이 한 행동(정리함, 제시함, 실천함 등)으로 바꿔 주세요");
    if (hits.length >= 3) add("warn", "태도 표현 반복", `${(hits[hits.length - 1].match(ATTITUDE_RE) || [""])[0]} 등 ×${hits.length}`, lineAt + Math.max(0, line.lastIndexOf(hits[hits.length - 1])), `한 활동에 '집중함·경청함·성실히 참여함' 같은 태도 문장이 ${hits.length}개예요. 하나만 남기고, 나머지는 학생이 한 구체적인 활동(조사·발표·토의·만든 것)으로 바꿔 주세요`);
    lineAt += line.length + 1;
  });
  // 교사 평가 문장(~이 돋보임, ~시각을 보임 등)이 글 하나에 3개 이상이면 어색해요(여러 활동마다 붙인 경우)
  const evals = splitSentences(value).filter(sentence => EVAL_END_RE.test(sentence.replace(/[.!?\s]+$/, "")));
  if (evals.length >= 3) add("warn", "평가 문장 많음", `~${(evals[evals.length - 1].replace(/[.!?\s]+$/, "").match(EVAL_END_RE) || [""])[0]} 등 ×${evals.length}`, Math.max(0, value.lastIndexOf(evals[evals.length - 1])), `'~이 돋보임'처럼 평가로 끝나는 문장이 ${evals.length}개예요. 역량이 가장 잘 드러난 1-2곳만 남기고, 나머지는 학생이 한 행동이나 의견으로 맺어 주세요`);
  repeatedSentences(value).forEach(sentence => add("warn", "같은 문장 반복", sentence.length > 24 ? `${sentence.slice(0, 24)}…` : sentence, value.lastIndexOf(sentence), "같은 문장을 두 번 썼어요. 하나는 지우거나 다른 관찰 내용으로 바꿔 주세요"));
  return issues.sort((a, b) => a.index - b.index);
}
const EVAL_END_RE = /(?:돋보임|(?:태도|자세|시각|관점|역량|능력|면모|모습|의지|리더십|열정|기획력|사고력|탐구력|표현력|공감\s?능력)[을를이가]?\s?(?:보임|드러냄|드러남|발휘함))$/;
const ATTITUDE_RE = /집중|경청|성실|진지|바른\s*태도|흐트러짐|끝까지|열심히|적극적으로\s*참여|성의\s*있/;
// 문장의 끝(서술어)이 태도뿐인 경우만 세요: '~에 집중함', '~진지하게 임함', '~태도로 참여함', '~모습을 보임'
const ATTITUDE_END_RE = /(?:집중|경청|임|참여|참가|유지|노력)(?:함|하는 모습을 보임)$|(?:태도|자세|모습)[을를이가]?\s?(?:보임|돋보임)$/;
// 한 글 안에서 같은 문장을 두 번 쓴 경우(띄어쓰기·기호 무시, 5자 이상)
function repeatedSentences(text) {
  const seen = new Map(); const out = [];
  splitSentences(text).forEach(sentence => { const key = normSentence(sentence); if (key.length < 5) return; if (seen.has(key) && !out.includes(sentence)) out.push(sentence); else seen.set(key, sentence); });
  return out;
}
export function issueSummary(issues = []) {
  const block = issues.filter(item => item.level === "block").length;
  return { block, warn: issues.length - block, total: issues.length };
}

// 안전한 자동 고치기: 뜻이 바뀌지 않는 것만 바꿉니다(기간이 적힌 줄의 학기 표기 빼기, 가운데점→쉼표, 둥근 따옴표→작은따옴표, 물결→하이픈, 대괄호 빼기, 겹친 띄어쓰기 정리).
export function autoFixRecordText(text = "") {
  return String(text || "")
    // 기간이 적힌 줄의 학기 표기는 기간과 겹쳐 빼요('1학기 학급자치회 회장(2026.03.02.-…)' → '학급자치회 회장(…)').
    .split("\n").map(line => /\d{4}\.\s?\d{1,2}\.\s?\d{1,2}/.test(line) ? line.replace(/(?<![0-9가-힣])(?:1\s?[,·]\s?2|[12])\s?학기\s*/g, "") : line).join("\n")
    .replace(/\s*·\s*/g, ", ")
    .replace(/[‘’“”]/g, "'")
    .replace(/\s*[~～∼]\s*/g, "-")
    .replace(/[[\]［］【】]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ +\n/g, "\n");
}

// 엑셀에서 복사한 '번호(또는 학번) ⇥ 내용' 줄을 학생에게 맞춥니다.
export function parsePastedRows(text = "", students = []) {
  const bySid = new Map(students.map(s => [String(s.sid), s]));
  const byNumber = new Map(students.map(s => [String(Number(s.number)), s]));
  const matched = [], missed = [];
  String(text || "").replace(/\r\n?/g, "\n").split("\n").forEach(line => {
    if (!line.trim()) return;
    const cells = line.split("\t");
    if (cells.length < 2) { missed.push(line); return; }
    const head = cells[0].trim().replace(/번$/, "");
    const content = cells.slice(cells.length >= 3 && !/^\d+$/.test(cells[1].trim()) ? 2 : 1).join(" ").trim().replace(/^"|"$/g, "");
    const student = bySid.get(head) || (/^\d{1,2}$/.test(head) ? byNumber.get(String(Number(head))) : null);
    if (student && content) matched.push({ sid: student.sid, text: content });
    else missed.push(line);
  });
  return { matched, missed };
}

export const RECORD_GUIDE = {
  steps: [
    ["반·과목 고르기", "위에서 담임 반 또는 담당 과목·반(이동수업은 분반)을 골라요."],
    ["활동 만들기(교과)", "수행평가 영역을 활동으로 추가해요. 다른 반 목록을 '가져오기'로 복사할 수 있어요."],
    ["쓰기", "학생을 고르고 칸에 쓰면 1초 뒤 자동 저장돼요. 오른쪽 '자료' 칸에 누가기록을 적거나 활동지를 띄워 보며 쓸 수 있어요."],
    ["점검·출력", "빨간 '기재 불가'는 꼭 고치고, 바이트가 한도를 넘지 않는지 봐요. 다 쓰면 인쇄·PDF·엑셀로 뽑아요."],
  ],
  rules: [
    "교사가 관찰한 사실을 교사 입장에서: ~하는 모습을 보임, ~이 돋보임, ~에 대해 발표함",
    "현재형 종결어미: ~함, ~임 (했음·하였음·알 수 있었음 X)",
    "학생 입장 표현 피하기: 깨달음, 다짐함, 느낌, 배움 X",
    "특수기호 금지: 가운데점(·)→쉼표, 둥근 따옴표→작은따옴표('), 대괄호 X, 기간은 물결(~) 대신 하이픈(-)",
    "대학명·기관명·상호명·강사명 X (유튜브→동영상 플랫폼, 챗GPT→대화형 인공지능, 캔바→디자인 제작 플랫폼)",
    "대회·수상·자격증·논문·어학시험·모의고사 성적·해외활동·부모 사회경제적 지위 X",
  ],
  tips: [
    "AI 도우미 ① 요청문 복사 → 쓰시는 AI에 붙여넣기 → ② 받은 답 붙여넣고 점검 → 칸에 넣기. 요청문에는 학생 이름이 빠지지만, 누가기록에 다른 학생 이름을 적지 않도록 해 주세요.",
    "AI가 써 준 세특 초안은 먼저 '누가기록'에 붙여 두고, 학생 활동에 맞게 고친 문장만 골라 '칸에 넣기'로 옮겨 쓰면 편해요.",
    "엑셀로 미리 써 둔 글은 '영역별 몰아쓰기 → 엑셀에서 붙여넣기'로 반 전체를 한 번에 넣을 수 있어요.",
    "특수기호가 섞이면 '기호 자동 고치기' 버튼이 나와요. 자음·모음만 있는 글자(ㅇㅇ), 같은 낱말 반복 같은 오타도 '오타 의심'으로 알려 줘요.",
    "총합본은 활동마다 줄을 바꿔 합쳐져요. '복사'를 눌러 나이스에 그대로 붙여넣으면 돼요.",
    "다른 반 활동 목록은 '다른 반 활동 가져오기'로 복사해요. 쓴 글은 옮겨지지 않아요.",
    "글은 1초 뒤 자동 저장되고, 저장 전 글은 이 브라우저에도 보관돼요. 반 자료를 따로 보관하려면 '백업 파일'을 받아 두세요.",
  ],
  endings: ["~에 대한 활동지를 작성함", "~에 대해 발표함", "~하는 모습을 보임", "~한 모습이 돋보임", "~하는 능력이 뛰어남", "~에 두각을 보임", "~하는 태도를 지님", "~하여 동료들로부터 좋은 평가를 받음", "~을 비판적 시각에서 재구성하는 능력이 뛰어남", "~하겠다는 실천 계획까지 밝힌 점이 돋보임"],
};

// ── 작성 도우미 ───────────────────────────────────────────────────────────
// 문장 나누기: 마침표·물음표·느낌표·줄바꿈 기준(숫자 사이 마침표는 그대로).
export function splitSentences(text = "") {
  const out = [];
  String(text || "").replace(/\r\n?/g, "\n").split("\n").forEach(line => {
    let buf = "";
    const chars = Array.from(line);
    chars.forEach((ch, i) => {
      buf += ch;
      const next = chars[i + 1] || "";
      if (/[.?!]/.test(ch) && !(/\d/.test(chars[i - 1] || "") && /\d/.test(next)) && (!next || /\s/.test(next))) { if (buf.trim()) out.push(buf.trim()); buf = ""; }
    });
    if (buf.trim()) out.push(buf.trim());
  });
  return out;
}
export const normSentence = text => String(text || "").replace(/[\s.,'"!?·()\-~…‘’“”]/g, "");
const bigrams = text => { const set = new Set(); for (let i = 0; i < text.length - 1; i += 1) set.add(text.slice(i, i + 2)); return set; };
function similarity(x, y) {
  if (!x.size || !y.size) return 0;
  let both = 0; x.forEach(g => { if (y.has(g)) both += 1; });
  return (2 * both) / (x.size + y.size);
}
export const DUP_MIN_CHARS = 5;
export const DUP_SIMILAR_MIN_CHARS = 15;
export const DUP_SIMILAR_RATIO = 0.8;

// 여러 학생에게 겹친 문장 찾기.
// ① 똑같은 문장: 띄어쓰기·기호를 빼고 5자 이상이면 비교
// ② 거의 같은 문장: 15자 이상 문장끼리 글자 짝(2글자) 80% 이상 겹치면 '비슷한 문장'으로 묶음(조사·어미만 바꾼 경우)
// entries: [{ sid, label, text, area?, areaLabel? }] — 영역(자율·진로 등)마다 따로 넣으면 어느 영역에서 겹쳤는지 알려 줘요.
// ignore: 같은 문장이 여러 학생에게 들어가는 게 정상인 글(예: 부서 행사 특기사항 원문). 이 글의 문장과 같거나 비슷한 문장은 빼요.
export function findDuplicateSentences(entries = [], { ignore = [] } = {}) {
  const ignoreKeys = new Set();
  const ignoreLong = [];
  ignore.forEach(text => splitSentences(text).forEach(sentence => {
    const key = normSentence(sentence);
    if (key.length < DUP_MIN_CHARS || ignoreKeys.has(key)) return;
    ignoreKeys.add(key);
    if (key.length >= DUP_SIMILAR_MIN_CHARS) ignoreLong.push({ key, grams: bigrams(key) });
  }));
  const ignored = new Map();
  const isIgnored = key => {
    if (ignoreKeys.has(key)) return true;
    if (key.length < DUP_SIMILAR_MIN_CHARS || !ignoreLong.length) return false;
    if (ignored.has(key)) return ignored.get(key);
    const grams = bigrams(key);
    const hit = ignoreLong.some(other => Math.min(key.length, other.key.length) / Math.max(key.length, other.key.length) >= DUP_SIMILAR_RATIO && similarity(grams, other.grams) >= DUP_SIMILAR_RATIO);
    ignored.set(key, hit);
    return hit;
  };
  const same = (p, q) => p.sid === q.sid && (p.area || "") === (q.area || "");
  const map = new Map();
  entries.forEach(({ sid, label, text, area = "", areaLabel = "" }) => splitSentences(text).forEach(sentence => {
    const key = normSentence(sentence);
    if (key.length < DUP_MIN_CHARS || isIgnored(key)) return;
    const item = map.get(key) || { key, sentence, people: [], variants: [] };
    const person = { sid, label, area, areaLabel };
    if (!item.people.some(p => same(p, person))) item.people.push(person);
    map.set(key, item);
  }));
  const items = Array.from(map.values());
  // 비슷한 문장 묶기: 긴 문장만, 아직 묶이지 않은 것끼리
  const long = items.filter(item => item.key.length >= DUP_SIMILAR_MIN_CHARS).sort((a, b) => b.people.length - a.people.length);
  const grams = new Map(long.map(item => [item, bigrams(item.key)]));
  const merged = new Set();
  long.forEach((base, i) => {
    if (merged.has(base)) return;
    for (let j = i + 1; j < long.length; j += 1) {
      const other = long[j];
      if (merged.has(other)) continue;
      const ratio = Math.min(base.key.length, other.key.length) / Math.max(base.key.length, other.key.length);
      if (ratio < DUP_SIMILAR_RATIO) continue;
      if (similarity(grams.get(base), grams.get(other)) < DUP_SIMILAR_RATIO) continue;
      merged.add(other);
      base.variants.push(other.sentence);
      other.people.forEach(p => { if (!base.people.some(q => same(q, p))) base.people.push({ ...p, similar: true }); });
    }
  });
  // 여러 학생(또는 한 학생의 여러 영역)에 들어간 것만
  return items.filter(item => !merged.has(item) && item.people.length >= 2)
    .map(({ key, ...item }) => {
      const areas = {};
      item.people.forEach(p => { if (p.areaLabel) areas[p.areaLabel] = (areas[p.areaLabel] || 0) + 1; });
      return { ...item, similar: item.variants.length > 0, count: new Set(item.people.map(p => p.sid)).size, areas };
    })
    .sort((a, b) => b.count - a.count || b.people.length - a.people.length);
}

// AI 요청문: 학생 이름은 빼고, 관찰 기록만 근거로 기재요령·바이트 조건을 담아 만듭니다.
// 규칙은 '꼭 지킬 것' 번호 목록으로 맨 앞에 두고, 마지막에 스스로 점검하게 해요(긴 목록 중간 규칙을 AI가 놓치지 않게).
// notes: [[라벨, 글]] — 소감문은 라벨이 '소감문:'으로 시작해요. activities: 여러 활동일 때 활동 이름(줄 시작 어투를 돌려 쓰게)
// 분량: 한도 대비 채울 비율(%). 기본 = 75-90%
export const AI_FILL = { short: { label: "짧게", lo: 50, hi: 65 }, normal: { label: "보통", lo: 75, hi: 90 }, full: { label: "꽉 채워", lo: 88, hi: 95 } };
export const AI_FILL_DEFAULT = "normal";
// 분량 범위: 바이트와, 띄어쓰기를 넣은 실제 글 기준 글자 수(1자 평균 약 2.6바이트)
export function aiFillRange(budget, fill = AI_FILL_DEFAULT) {
  const f = AI_FILL[fill] || AI_FILL[AI_FILL_DEFAULT];
  const loB = Math.floor((budget * f.lo) / 100), hiB = Math.floor((budget * f.hi) / 100);
  const round = n => (n >= 100 ? Math.floor(n / 10) * 10 : Math.floor(n));
  return { loB, hiB, lo: round(loB / 2.6), hi: round(hiB / 2.6) };
}
export function buildAiPrompt({ area = "", subject = "", activity = "", budget = 1500, notes = [], existing = "", studentName = "", standards = [], example = "", frame = true, hope = "", multi = false, activities = [], fill = AI_FILL_DEFAULT }) {
  // activities: 활동 이름 문자열 또는 { name, date }
  const acts = activities.map(item => (typeof item === "string" ? { name: item, date: "" } : { name: String(item?.name || ""), date: String(item?.date || "") })).filter(item => item.name.trim());
  const actNames = acts.map(item => item.name);
  // 자리 채움 문장(예: '(자료가 비어 있어요…)', '여기에 붙여 넣어 주세요')은 자료·지금 쓴 글로 보내지 않아요.
  const filler = text => text.length < 80 && /^\(.*\)$/s.test(text) || text.length < 80 && /(적어|붙여\s?넣어|입력해|넣어)\s?주세요|자료를 (주시면|보내 주시면|알려 주시면)/.test(text);
  const hide = text => { let value = String(text || ""); if (studentName && studentName.length >= 2) value = value.split(studentName).join("학생"); return value.trim(); };
  const noteLines = notes.map(([label, text]) => [label, hide(text)]).filter(([, text]) => text && !filler(text));
  const draft = filler(hide(existing)) ? "" : hide(existing);
  const fromReflection = noteLines.some(([label]) => /소감문/.test(label));
  const chars = Math.floor(budget / 3);
  const behavior = /행동|행발|종합의견/.test(area);
  const f = AI_FILL[fill] || AI_FILL[AI_FILL_DEFAULT];
  const { loB, hiB, lo, hi } = aiFillRange(budget, fill);
  // 교과 세특(구성 틀 켬): 교과 세특 전용 요청문(선생님과 다듬은 완성본 v2 짜임)
  if (subject && frame) return buildSubjectPrompt({ area, subject, activity, budget, fill, noteLines, draft, fromReflection, actNames, standards, example, multi });
  // 규칙은 적을수록 잘 지켜요: 비슷한 것끼리 묶어 10개 안팎으로 유지해요.
  const tight = budget < 400;
  const rules = [
    tight ? `분량: 이 칸에 남은 자리가 나이스 기준 ${budget.toLocaleString()}바이트(띄어쓰기 포함 약 ${Math.floor(budget / 2.6)}자)뿐임. 같은 칸의 다른 활동 글이 자리를 거의 다 쓰고 있으니 이 안에서 한두 문장으로 짧게 쓰고 절대 넘기지 않기(한글 1자 3바이트, 영문·숫자·공백 1바이트)` : `분량: 나이스 기준 ${budget.toLocaleString()}바이트를 절대 넘기지 않기(넘치면 입력되지 않음. 한글 1자 3바이트, 영문·숫자·공백 1바이트, 줄 바꿈 2바이트). 목표는 약 ${loB.toLocaleString()}-${hiB.toLocaleString()}바이트, 띄어쓰기 포함 약 ${lo}-${hi}자${fill === "short" ? "로 간결하게" : ""}. 자료의 사실이 모자라면 목표보다 짧아도 괜찮음`,
    ...(subject && frame
      ? ["구성: 탐구 동기 → 탐구 질문 → 과정과 내용(쓴 교과 개념과 방법) → 결과와 결론 → 학생의 견해 → 드러난 역량(교사 총평)의 큰 흐름이 자연스럽게 읽히게 쓰기. 내용에 따라 순서를 바꾸거나 동기와 질문을 한 문장으로 합쳐도 됨. 단계를 하나씩 나열하지 말고 앞 단계가 다음 단계의 이유가 되도록 이어 하나의 이야기처럼 쓰기"]
      : behavior ? [] : [`구성(활동마다): ① 어떤 활동에서 무엇을 했는지 → ② 학생이 보인 구체적인 행동·생각·의견·제안(자료 속 사실) → ③ 그 과정에서 드러난 역량이나 태도를 교사의 평가로 한 문장(예: '~을 제안하는 포용적 태도가 돋보임', '~을 근거로 비판적 시각을 보임'). ③ 교사 평가 문장은 글 전체에서 1-2번만, 역량이 가장 잘 드러난 활동에 쓰고(활동마다 넣지 않기, 같은 평가 표현을 되풀이하지 않기), 나머지 활동은 ②의 구체적인 행동·의견으로 맺기${fill === "short" ? ". 활동마다 2문장 안팎" : ""}`]),
    "태도 문장으로 분량을 채우지 않기: '집중함', '경청함', '진지하게 임함', '성실히 참여함', '끝까지 흐트러짐 없이'처럼 내용 없는 태도 표현을 되풀이하지 않기(역량을 평가하는 문장과 다름)",
    "교사가 관찰한 기록으로 쓰기: 학생 입장·내면 표현(이해함, 깨달음, 알게 됨, 느낌, 배움, 다짐함, 생각함, 결심함, 인식함, 체득함, 성찰함, 살펴봄, 되돌아봄 등)과 '분석함', '파악함', '고찰함'처럼 머릿속 활동으로 끝나는 문장을 쓰지 않기. 눈에 보이는 행동·결과나 교사의 평가로 끝내기(예: '~을 분석해 개선 방안을 제시함')",
    ...(fromReflection ? ["소감문은 학생이 쓴 글이에요. '소감문', '글', '서술함', '진술함', '기술함', '~라고 밝힘'처럼 글을 썼다는 표현을 쓰지 말고, 소감문에 드러난 활동 사실과 학생의 의견을 교사가 관찰한 기록으로 바꿔 쓰기(느낀 점·다짐은 옮기지 않기)"] : []),
    ...(multi
      ? [`활동이 여러 개예요. 활동마다 줄을 바꿔 한 단락씩 쓰고, 한 단락 안의 문장은 줄 바꾸지 않고 이어 쓰기(문장마다 줄을 바꾸지 않기, 빈 줄 없이). 서로 관련 없는 활동을 '~에서는', '~에서도'처럼 억지로 잇지 않기. 단락 시작 어투는 '~에 참여하여', '~에서', '~을 통해', '~을 맡아' 등을 번갈아 쓰기${actNames.length > 1 ? ` — 예: ${actNames.slice(0, 3).map((name, k) => `${name}${["에 참여하여", "에서", "을 통해"][k]}`).join(" / ")}` : ""}`]
      : ["한 문단으로 쓰되, 서로 관련 없는 내용을 '~에서는', '~에서도'처럼 억지로 잇지 않기. 문장 시작 표현은 '~에 참여하여', '~에서', '~을 통해' 등을 번갈아 다양하게"]),
    "끝맺음: 현재형 명사형(~함, ~임, ~을 보임)으로 쓰고 과거형(했음, 하였음, 였음)은 쓰지 않기. 문장 끝을 다양하게 섞고 같은 끝맺음을 이어 쓰지 않기(글 전체에서 같은 끝맺음 낱말, 예: '냄', '보임', '제시함'을 두 번 넘게 쓰지 않기). '~에 참여하여'로 시작한 단락을 '참여함'으로 다시 맺지 않기",
    "쓰지 않을 것: 학생 이름, 강사·강연자·연사·멘토·교수 같은 인물과 직함, 대학·기관·상호명·작품 제목(동영상 플랫폼·대화형 인공지능·한 영화 등 일반 명칭으로), 대회, 수상, 자격증, 논문, 어학시험, 모의고사 성적, 특수기호(가운데점, 둥근 따옴표, 대괄호, 물결표), 영문(한글로)",
    "날짜·기간·시간은 쓰지 않기(예: '(2026.04.17.)', '(3.30.-6.26.)', '(10시간)'처럼 활동 이름 뒤에 괄호로 붙이지 않기)",
    `자료에 없는 활동·성과는 지어내지 않기. 활동 이름은 ${actNames.length ? "[활동 목록]에" : "자료에"} 적힌 그대로 쓰기(낱말을 바꾸거나 덧붙이지 않기)`,
    ...(hope ? [`학생의 진로희망을 살려 쓰기: 활동마다 진로희망과 이어지는 관심·관점·역량이 자연스럽게 드러나게 하기${/자율|자치/.test(area) ? "(자율·자치활동에서도 진로와 이어지는 부분을 살리기)" : ""}. '~을 희망하는 학생으로서', '~을 꿈꾸는 학생답게'처럼 진로희망을 직접 밝히지 말고 활동 내용과 관점으로 드러내기. 자료에 있는 내용으로만 연결하고 지어내지 않기`] : []),
  ];
  // 교과 세특: 내용을 채우는 원칙 · 문장과 흐름(번호는 [꼭 지킬 것]에 이어서) · 고치기 전/후 예시
  const subj = !!(subject && frame);
  const fillRules = subj ? [
    "교과 개념은 이름만 쓰지 말고 탐구에서 어떻게 쓰였는지 드러내기(예: '평균변화율을 이용해'가 아니라 '두 시점 사이의 증가량을 경과 일수로 나눈 평균변화율로 구간의 증가 속도를 비교함'). '~을 함수로 보고 추이를 조사함'처럼 개념 이름만 붙이고 끝내지 말고, 그 개념으로 무엇을 비교하거나 나누어 보았는지(증가 구간과 감소 구간, 두 양의 증가 속도 비교 등)를 자료에 있는 만큼 구체적으로 쓰기",
    "이 기록은 이 과목의 세특이므로 이 과목의 개념과 방법이 탐구의 중심으로 반드시 드러나야 함. 자료 속 계산·비교·그래프 해석이 교과 개념에 해당하면 학생이 개념 이름을 직접 쓰지 않았더라도 정확한 교과 용어로 옮겨 쓰기(예: 기간별 증가량을 비교함 → 두 시점 사이의 평균변화율로 증가 속도를 비교함, 추이 그래프를 해석함 → 함수의 증가와 감소로 변화를 해석함). 이것은 억지 연결이 아님",
    "억지 연결은 자료에 없는 계산이나 개념을 지어내 덧붙이는 것만 뜻함('~개념과 연결해' 같은 연결어로 꾸미기, 하지 않은 미분 계산을 한 것처럼 쓰기 등). 성취기준이 자료와 다르면 성취기준 문장은 버리고 자료에 실제로 있는 수학적 활동을 교과 용어로 쓰기. 교과 내용을 빼고 다른 과목의 탐구처럼 쓰지 않기",
    "수치와 날짜를 나열하지 않기('1일 차에서 3일 차, 3일 차에서 5일 차…' 금지). 결론의 근거가 되는 대비 하나만 남기기",
    "탐구 내용을 단순히 기술하고 끝나는 문장을 쓰지 않기(예: '~의 두 배를 넘음.'으로 끝내지 않기). 수치나 결과는 그것에 주목해 이끌어 낸 결론과 한 문장으로 잇기",
    "학생의 시각과 의견을 결론과 이어지게 충실히 담기. 결론을 근거로 학생이 내놓은 관점, 그 관점을 다른 개념이나 생활 속 문제·관련 분야로 넓힌 의견을 단계적으로 보여 주기",
    "진로·희망 분야는 넣지 않는 것이 기본이고 꼭 필요하면 글 전체에서 한 번만 쓰기('~에 관심을 두고', 창업·학과·직업 이름, '~를 꿈꾸는' 등). 탐구는 일상에서 본 현상, 수업 중 생긴 의문, 앞선 활동에서 이어진 궁금증처럼 자연스러운 계기에서 출발하게 쓰고, 학생이 스스로 질문을 세우고 방법을 고르고 결론을 넓혀 간 과정을 하나의 이야기처럼 이어 자기주도적인 탐구 태도가 드러나게 하기",
    "한계를 지적하는 부정적 표현(~하지 못함, ~에 머묾)과 발전 가능성·전망 문장(~로 발전할 가능성이 큼)은 쓰지 않기. 전망은 행동특성 및 종합의견의 몫임. 학생이 스스로 밝힌 자료의 한계는 부정적 표현이 아니라 결론의 적용 범위를 스스로 정한 장면으로 쓰기(예: '조사 자료에 일부 연도가 빠져 있다는 점을 스스로 짚어 이 결론을 앞으로의 전망에까지 적용하지 않도록 해석의 범위를 정함')",
    "마지막 두 문장 가운데 적어도 하나는 학생의 구체적이고 실용적인 견해나 탐구 내용으로 채우기('앞선 탐구의 의미를 되새김' 같은 일반적인 말 금지). 교사 평가는 짧게 덧붙이는 정도로 쓰기",
    "근거 없는 평가어(우수함, 참신함, 뛰어남, 모델링 능력이 돋보임 등)를 쓰지 않기. 평가는 학생이 실제로 한 행동을 근거로 쓰기",
    "교사 총평은 '~역량이 드러남' 같은 한 줄로 끝내지 말고 두 가지 이상의 층위로 쓰기(예: 궁금증에서 출발해 탐구 과정을 스스로 설계하고 넓혀 간 자기주도성 + 개념을 현상 해석의 근거로 활용한 수학적 사고)",
  ] : [];
  const flowRules = subj ? [
    "첫머리: 첫 문장은 무엇이 어떻게 변하는지를 묻는 상황부터 쉽고 짧게 쓰고, 탐구에 쓴 교과 개념을 함께 드러내기(예: '운동 시간이 길어질수록 펀치 속도는 어떻게 달라지며 그 변화를 평균변화율과 함수의 증가와 감소로 설명할 수 있는지를 탐구 질문으로 삼음'). 개념이나 대상 이름으로 갑자기 시작하지 않기. 두 겹 질문이나 '우리나라' 같은 군더더기는 빼기. 탐구 질문이 계기를 담고 있으면 계기 문장은 따로 쓰지 않기. 계기는 자료에 있는 것만 쓰고 지어내지 않기. '탐구를 시작함', '탐구가 출발함', '탐구가 이어짐', '의문을 제기함'처럼 시작만 알리거나 뜻이 어긋나는(반박으로 읽히는) 끝맺음은 쓰지 않기",
    "한 문장에 한 단계만 담고 '~함.'으로 툭툭 끊지 않기. 앞 문장의 결과가 다음 문장의 출발점이 되도록 '~라는 결과에 주목하여', '이 결론을 근거로', '같은 시각을 ~으로 옮겨'처럼 연결 고리를 두기",
    "주어, 목적어, 부사를 분명히 써서 무엇이 무엇을 어떻게 했는지 바로 읽히게 쓰기(예: '빠진 연도가 있고'가 아니라 '조사 자료에 일부 연도가 빠져 있고')",
    "모든 문장을 같은 길이와 같은 틀로 쓰지 않기(상황-행동-결과 틀을 문장마다 되풀이하지 않기)",
    "'~가 아닌 ~로', 'A는 ~을, B는 ~을' 같은 대칭 표현을 되풀이하지 않기",
    "쉼표는 필요할 때 과하지 않게 쓰기. 긴 문장에서 단계가 바뀌는 곳에만 쓰고, '~하고자,'처럼 뜻을 더하지 않는 쉼표는 쓰지 않기",
  ] : [];
  const n1 = rules.length, n2 = n1 + fillRules.length, total = n2 + flowRules.length;
  const subjExample = subj ? [
    "",
    "[예시: 다른 학생에게 문장을 그대로 옮기지 말고 차이만 참고하기]",
    "(고치기 전 초안: 피해야 할 예)",
    "미적분에서 함수의 변화를 극한 개념과 연결해 실생활 자료를 수학적으로 해석하는 성취수준이 우수함. … 누적 관객 수를 시간에 대한 함수로 표현한 뒤 평균변화율을 이용해 1일 차에서 3일 차, 3일 차에서 5일 차, 5일 차에서 7일 차까지 구간별 하루 평균 증가량을 각각 약 25만 명, 60만 명, 25만 명으로 계산함. … 실제 자료를 함수와 그래프로 옮겨 구간별 변화율을 비교하는 과정에서 수학적 모델링 능력이 돋보임. 누적값보다 변화의 속도에 주목해 흥행 흐름을 해석하는 관점이 참신한 학생임.",
    "문제점: 근거 없는 극한 연결과 평가어(우수함, 모델링 능력, 참신한), 날짜와 수치 나열, 개념 활용이 드러나지 않음, 학생 견해 부족, 문장마다 끊김. 잘 쓴 예는 이 초안과 다른 학생의 기록이며, 잘 쓴 예의 계기·소재를 이 학생 글에 가져오지 않기",
    "",
    "(잘 쓴 예 1: 다른 학생의 기록이므로 내용은 따라 쓰지 말고 짜임만 참고하기)",
    "헤어미용업 종사자 수가 해마다 같은 속도로 늘어나는지를 탐구 질문으로 삼고 연도별 종사자 수를 함수로 놓아 평균변화율과 증가율로 그 변화를 견줌. 공공 기관 자료에서 네 시점의 종사자 수를 조사해 그래프로 나타낸 뒤 구간마다 증가량을 경과 연수로 나누어 본 결과 한 해 8천여 명이던 증가량이 다음 구간에서 천 명 아래로 떨어지고 증가율도 함께 크게 낮아진 데 주목함. 이를 근거로 종사자 수는 꾸준히 늘어도 증가 속도는 일정하지 않다는 결론을 내리고 처음 세운 가설이 조사 범위에서 성립함을 확인함. 조사 자료에 일부 연도가 빠져 있고 과거 자료만 쓰였다는 점도 스스로 짚어, 이 결론을 현재의 취업 환경이나 앞으로의 전망에까지 적용하지 않도록 해석의 범위를 분명히 정함. 나아가 종사자 수가 늘어나는 것과 증가 속도가 빨라지는 것은 별개라는 관점을 제시하며 업계의 흐름을 읽으려면 미용실 수와 채용 현황 같은 지표를 함께 보아야 한다는 의견을 덧붙임. 평균변화율과 증가율이라는 두 지표로 같은 변화를 교차 확인하고 자료의 범위까지 따져 결론을 다듬는 모습에서 변화율을 근거로 신중하게 판단하는 수학적 사고를 보여 줌.",
    "",
    "(잘 쓴 예 2: 앞선 활동에서 이어진 탐구)",
    "난민 수용국과 이동을 다룬 앞선 탐구에서 인접국에 보호 부담이 몰리는 문제를 확인하고, 국가 간 분담 비율에 따라 총지원비용이 어떻게 변하는지를 후속 탐구 질문으로 삼음. 국제기구 자료로 두 나라의 지원 여건이 같다고 가정하고 한 나라가 맡는 인원에 대한 총지원비용을 함수로 나타낸 뒤, 세 구간의 평균변화율로 비용의 증감을 비교함. 평균변화율의 부호가 음수에서 양수로 바뀌는 데 주목하여 도함수의 부호 변화로 총비용이 감소하다가 증가함을 설명하고, 같은 인원을 나누어 맡을 때 총비용이 최솟값을 가진다는 결론을 이끌어 냄. 이 결론을 근거로 설정한 조건에서는 균등 분담이 비용 절감에 유리하다는 관점을 제시하면서도 실제 정책에서는 국가별 역량과 수용 지역의 부담을 함께 따져야 한다는 의견을 덧붙임. 나아가 비용이 가장 적은 방식과 사회가 받아들이는 방식이 다를 수 있다는 점을 들어 난민 문제를 찬반으로만 가르기보다 국내 수용과 다른 수용국에 대한 재정 지원을 구분해 사람들이 동의할 수 있는 분담 방식을 찾아야 한다는 견해로 논의를 넓힘. 수학적 최솟값과 현실의 수용 가능성을 함께 저울질하며 해법을 다듬어 가는 모습이 돋보임.",
  ] : [];
  return [
    `당신은 고등학교 교사의 학교생활기록부 '${area}' 초안을 쓰는 도우미입니다.`,
    "아래 [자료]만 근거로, 교사가 학생을 관찰해 쓴 기록처럼 작성해 주세요.",
    "",
    "[꼭 지킬 것]",
    ...rules.map((rule, k) => `${k + 1}. ${rule}`),
    ...(fillRules.length ? ["", "[내용을 채우는 원칙]", ...fillRules.map((rule, k) => `${n1 + k + 1}. ${rule}`)] : []),
    ...(flowRules.length ? ["", "[문장과 흐름]", ...flowRules.map((rule, k) => `${n2 + k + 1}. ${rule}`)] : []),
    ...subjExample,
    "",
    `[과목·영역] ${[subject, activity].filter(Boolean).join(" / ") || area}`,
    ...(hope ? [`[학생 진로희망] ${hide(hope)}`] : []),
    ...(acts.length ? [`[활동 목록] ${actNames.join(", ")}`] : []),
    ...(standards.length ? [`[이 활동의 성취기준: 활동이 겨냥한 목표예요. 문장을 그대로 옮기지 말고, 자료 가운데 이 목표와 이어지는 학생의 구체적인 행동·성장을 드러내 주세요${subj ? ". 성취기준 문장이 자료와 다르면 그 문장은 버리되, 자료 속 계산·비교·해석은 이 과목의 개념으로 써 주세요" : ""}]`, ...standards.map(line => `- ${line}`)] : []),
    ...(example ? ["[문체·구성 참고 예시: 다른 학생의 기록이에요. 문장 길이와 구성만 참고하고 내용·표현은 따라 쓰지 마세요]", example] : []),
    "",
    "[자료]",
    ...(noteLines.length ? noteLines.map(([label, text]) => `(${label})\n${text}`) : ["없음"]),
    ...(draft ? ["", "[지금까지 쓴 글: 이 글을 위 조건에 맞게 다듬어 주세요]", draft] : []),
    ...(!noteLines.length && !draft ? ["", "[자료]가 비어 있으니 글을 지어내지 말고, 쓸 활동 내용을 알려 달라고만 답해 주세요."] : []),
    "",
    `[출력 전 스스로 점검] 위 1~${total}번을 하나씩 확인하세요. 특히 ${behavior || subject ? "" : "교사 평가 문장('~이 돋보임', '~시각을 보임', '~관점을 드러냄' 등)이 글 전체에서 2개를 넘으면 줄이고, "}바이트가 한도를 넘지 않는지 다시 세어 보세요. 어긋난 문장은 고친 뒤 생기부에 바로 붙여 넣을 본문만 출력해 주세요(제목·설명·머리말 없이).`,
  ].join("\n");
}

// 교과 세특 요청문: [꼭 지킬 것] · [내용을 채우는 원칙] · [첫 문장] · [문장과 흐름] · 잘 쓴 예 · 자료 · 출력
// 수학 과목이면 수학 표현으로, 미적분Ⅰ이면 교육과정 범위 예시까지 넣어요. 본문 아래 '---' 뒤의 확인할 점은 '답 점검'에서 칸에 넣지 않아요.
export function subjectFillRange(budget, fill = AI_FILL_DEFAULT) {
  // 교과 세특 기본(보통)은 한도의 88-95%(1,500바이트면 약 1,320-1,425바이트, 500-590자)
  const pct = fill === "short" ? [60, 72] : fill === "full" ? [92, 97] : [88, 95];
  const loB = Math.floor((budget * pct[0]) / 100), hiB = Math.floor((budget * pct[1]) / 100);
  return { loB, hiB, lo: Math.floor(loB / 2.64 / 10) * 10, hi: Math.floor(hiB / 2.415 / 10) * 10 };
}
function buildSubjectPrompt({ area, subject, activity, budget, fill, noteLines, draft, fromReflection, actNames, standards, example, multi }) {
  const isMath = /수학|미적분|대수|기하|확률|통계/.test(subject);
  const isCalc1 = /미적분\s*(Ⅰ|I|1)(?!I)/.test(subject) || (/미적분/.test(subject) && !/Ⅱ|II|2/.test(subject));
  const subjWord = isMath ? "수학" : "이 과목";
  const { loB, hiB, lo, hi } = subjectFillRange(budget, fill);
  const tight = budget < 400;
  const must = [
    tight ? `분량: 이 칸에 남은 자리가 나이스 기준 ${budget.toLocaleString()}바이트(띄어쓰기 포함 약 ${Math.floor(budget / 2.6)}자)뿐임. 같은 칸의 다른 활동 글이 자리를 거의 다 쓰고 있으니 이 안에서 한두 문장으로 짧게 쓰고 절대 넘기지 않기`
      : `분량: 나이스 기준 ${budget.toLocaleString()}바이트를 절대 넘기지 않기(넘치면 입력되지 않음. 한글 1자 3바이트, 영문·숫자·공백 1바이트, 줄 바꿈 2바이트). 목표는 약 ${loB.toLocaleString()}-${hiB.toLocaleString()}바이트, 띄어쓰기 포함 약 ${lo}-${hi}자. 자료의 사실이 모자라면 목표보다 짧아도 괜찮음`,
    "구성: 동기와 탐구 질문 → 과정(쓴 교과 개념과 방법) → 결과와 학생의 해석 → 결론 → 학생의 견해 → 교사 총평의 흐름을 하나의 이야기처럼 잇기. 단계를 나열하지 말고 앞 문장의 결과가 다음 문장의 이유가 되게 쓰기",
    "태도 문장으로 분량을 채우지 않기('집중함', '경청함', '성실히 참여함' 등)",
    "교사가 관찰한 기록으로 쓰기: 학생 내면 표현(이해함, 깨달음, 알게 됨, 느낌, 배움, 다짐함, 생각함, 결심함, 인식함, 성찰함, 살펴봄 등)과 '분석함', '파악함', '고찰함'처럼 머릿속 활동으로 끝나는 문장을 쓰지 않기. 눈에 보이는 행동, 결과, 교사의 평가로 끝내기",
    ...(fromReflection ? ["소감문은 학생이 쓴 글이에요. '소감문', '글', '서술함', '진술함', '기술함', '~라고 밝힘'을 쓰지 말고, 활동 사실과 학생의 의견을 교사가 관찰한 기록으로 바꾸기(느낀 점과 다짐은 옮기지 않기. 학생이 밝힌 후속 과제는 '다음 탐구 과제로 제안함' 정도로 짧게만)"] : []),
    multi ? "활동이 여러 개면 활동마다 줄을 바꿔 한 단락씩 쓰고, 한 단락 안의 문장은 줄 바꾸지 않기" : "한 문단으로 쓰기",
    "끝맺음: 현재형 명사형(~함, ~임, ~을 보임)으로 쓰고 과거형은 쓰지 않기. 같은 끝맺음 낱말을 글 전체에서 두 번 넘게 쓰지 않기",
    "쓰지 않을 것: 학생 이름, 인물과 직함, 대학, 기관, 상호, 언론사, 사이트, 작품 이름(일반 명칭으로: 공공 데이터, 연구 자료, 언론 보도 자료, 한 영화, 한 커피 전문 기업 등), 논문(연구 자료로), 대회, 수상, 자격증, 특수기호(가운데점, 둥근 따옴표, 대괄호, 물결표, ℃ 같은 단위 기호), 영문 기호(f(t), x, e 등). 단 DNA, mRNA처럼 교과에서 그대로 쓰는 과학 용어는 영문 그대로 써도 됨",
    "날짜, 기간, 시간을 활동 이름 뒤 괄호로 붙이지 않기",
    `자료에 없는 활동, 계산, 성과, 계기는 지어내지 않기${actNames.length ? ". 활동 이름은 [활동 목록]에 적힌 그대로 쓰기" : ""}`,
  ];
  const content = [
    "교과 개념은 이름만 쓰지 말고 어떻게 쓰였는지 드러내기(예: '평균변화율을 이용해'가 아니라 '구간마다 증가량을 경과 연수로 나누어 비교함', '하루 동안 비율이 얼마나 변하는지를 나타내는 평균변화율'). 학생이 개념 이름을 쓰지 않았어도 자료 속 계산, 비교, 그래프 해석은 정확한 교과 용어로 옮기기",
    `이 과목의 세특이므로 이 과목의 개념이 탐구의 중심이어야 함. 성취기준이 자료와 다르면 성취기준 문장은 버리고 자료에 실제로 있는 ${isMath ? "수학 활동" : "이 과목의 활동"}을 쓰기`,
    "지어내지 않기: 학생이 하지 않은 계산 과정(예: 학생은 '미분했다'고만 했는데 '도함수가 0이 되는 지점을 찾아'라고 쓰기)을 덧붙이지 않기. 교사가 따로 확인해 준 내용은 반영하기",
    isCalc1 ? "교육과정 범위: 미적분Ⅰ 범위를 넘는 용어(변곡점, 이계도함수, 지수함수와 삼각함수의 미분 등)는 쓰지 않기. 같은 내용을 미적분Ⅰ 표현으로 바꿔 쓰기(예: 변곡점 → 증가 속도인 도함수의 값이 가장 큰 지점, 삼각함수 → 주기적으로 변하는 함수)"
      : `교육과정 범위: ${subject} 교육과정 범위를 넘는 용어는 쓰지 않고, 같은 내용을 이 과목에서 배우는 표현으로 바꿔 쓰기`,
    isMath ? "수학적 정확성: 학생이 개념을 잘못 쓴 곳은 바로잡아 쓰기(예: 구간 끝점은 극소가 아니라 최솟값, '평균변화율(도함수)'처럼 두 개념을 섞은 표현은 구분). 학생의 계산은 다시 계산해 확인하기"
      : "정확성: 학생이 개념을 잘못 쓴 곳은 바로잡아 쓰고, 학생의 계산이나 사실은 다시 확인하기",
    "수치: 수치는 대비만 보여 줄 뿐 깊이를 드러내지 않으므로 꼭 필요할 때만 쓰기. 비교할 값이 없는 수치 하나는 쓰지 않기. 수치 대신 학생이 그 값을 무엇으로 해석했는지(값의 부호, 크기의 변화, 뜻)를 쓰기. 탐구 질문의 답인 값(예: 최적 가격)은 남겨도 됨. 날짜와 구간을 나열하지 않기",
    "학생의 해석과 결론: 탐구 내용만 쭉 나열하지 말고, 결과를 학생이 어떻게 읽었는지(예: 기술이 발전했는데도 도착 시간이 오히려 늘었다는 점, 함숫값이 0인 순간에 변화율은 가장 크다는 점)를 결론과 이어 드러내기. '~의 두 배를 넘음.'처럼 사실만 적고 끝나는 문장은 쓰지 않기",
    "학생의 견해: 마지막 두 문장 가운데 적어도 하나는 학생의 구체적이고 실용적인 견해로 채우기. 결론을 근거로 한 관점, 그 관점을 생활이나 관련 분야로 넓힌 의견",
    "진로와 희망 학과, 직업은 쓰지 않기. 탐구 소재(예: 헤어미용업, 군인의 훈련)는 써도 됨",
    "부정적 표현(~하지 못함, ~에 머묾)과 발전 가능성, 전망 문장은 쓰지 않기. 학생이 스스로 밝힌 한계는 '~라는 점을 스스로 짚어 결론을 ~ 안에서 해석함'처럼 적용 범위를 정한 장면으로 쓰기. 가설이 틀린 결과는 자료에 근거해 결론을 고친 장면으로 쓰기",
    "근거 없는 평가어(우수함, 참신함, 뛰어남, 모델링 능력이 돋보임, 입증, 증명, 필연성 등)를 쓰지 않기",
    "교사 총평은 짧게, 이 학생이 실제로 한 일에 근거해 쓰기",
  ];
  const first = [
    `첫 문장에 동기, 질문, 쓴 개념이 자연스럽게 함께 드러나야 함. ${subjWord} 세특이라는 것이 첫 줄에서 읽히게 쓰기(왜 이 궁금증이 ${subjWord} 탐구가 되었는지)`,
    `짜임: '무엇에 주목해 + 무엇을 함수로 나타내고 + 어떤 개념으로 무엇을 비교함' 또는 '~에 주목해 ~를 ${isMath ? "수학적으로" : "이 과목의 개념으로"} 비교할 수 있는지를 탐구 질문으로 삼음'`,
    ["피할 것:",
      "   - 개념이나 대상 이름으로 갑자기 시작하기(예: '펀치 속도를 함수로 보고…')",
      "   - 개념 이름 나열하기(예: '함수의 증가와 감소, 극대로 ~을 찾음')",
      "   - 한 문장에 관심, 계기, 관찰, 질문, 방법, 출처, 지역을 몰아넣기(출처와 지역은 둘째 문장으로)",
      "   - 두 겹 질문, '우리나라' 같은 군더더기",
      "   - 다른 과목 활동 소개로 시작하기(앞선 탐구와의 연결은 마지막 문장으로 옮겨도 됨)",
      "   - 탐구 질문과 같은 내용을 되풀이하는 계기 문장",
      "   - '탐구를 시작함', '탐구가 출발함', '탐구가 이어짐', '의문을 제기함', '따져 봄', '알아봄', '~에 닿느냐에 달려 있다' 같은 끝맺음과 표현"].join("\n"),
    "계기는 자료에 있는 것만 쓰기. 학생의 질문과 실제로 한 탐구가 다르면 실제로 한 탐구에 맞춰 쓰기",
  ];
  const flow = [
    "툭툭 끊지 않기: 앞 문장의 결과가 다음 문장의 출발점이 되게 '~라는 결과에 주목하여', '이를 근거로', '~점도 스스로 짚어'처럼 잇기",
    "주어, 목적어, 부사를 분명히 써서 무엇이 무엇을 어떻게 했는지 바로 읽히게 쓰기. 꾸밈말이 뭉쳐 뜻이 흐린 표현을 쓰지 않기(예: '도함수가 0이 되는 가격' → '수익 함수를 미분해 도함수의 값이 0이 되는 지점에서')",
    "같은 낱말을 되풀이하지 않기(주목, 해석, 비교, 효과, 확인 등이 글 안에서 두 번 넘게 나오지 않게)",
    "마지막 문장 틀을 학생마다 바꾸기. '~하는 모습에서 ~하는 수학적 사고를 보여 줌'을 매번 쓰지 않기(예: '~하는 데서 ~하는 시선이 드러남', '~하는 과정이 돋보임', '~하는 탐구 태도를 보임')",
    "'~가 아닌 ~로', 'A는 ~을, B는 ~을' 같은 대칭 표현은 한 번까지만",
    "쉼표는 긴 문장에서 단계가 바뀌는 곳에만, 과하지 않게",
  ];
  const sections = [["꼭 지킬 것", must], ["내용을 채우는 원칙", content], ["첫 문장: 가장 중요함", first], ["문장과 흐름", flow]];
  let n = 0;
  const numbered = sections.flatMap(([title, list], i) => [...(i ? [""] : []), `[${title}]`, ...list.map(rule => `${++n}. ${rule}`)]);
  const total = n;
  return [
    `당신은 고등학교 교사의 학교생활기록부 '${area}' 초안을 쓰는 도우미입니다.`,
    "아래 [자료]만 근거로, 교사가 학생을 관찰해 쓴 기록처럼 작성해 주세요.",
    "",
    ...numbered,
    "",
    "[잘 쓴 예: 다른 학생의 기록이므로 문장과 소재는 가져오지 말고 짜임만 참고하기]",
    "(예 1: 사회 자료의 증감에서 학생의 해석을 끌어낸 예)",
    "긴급신고 뒤 경찰이 현장에 빨리 도착하는 것이 시민의 안전을 지키는 데 중요하다는 문제의식으로 연도별 평균 현장 도착 시간을 함수의 그래프로 나타내고 증가 구간과 감소 구간을 나누어 비교함. 공공 데이터로 그래프를 그린 결과 기술이 발전한 몇 해 동안에도 도착 시간이 오히려 늘어나는 증가 구간이 나타나고 최댓값을 지난 뒤에야 다시 줄어드는 흐름에 주목함. 이를 근거로 도착 시간은 시간이 흐를수록 꾸준히 줄어드는 감소함수의 모습을 띠지 않으며 기술의 발전이 곧바로 경찰 대응의 효율 향상으로 이어지지는 않는다는 결론을 이끌어 냄. 도착 시간에 영향을 주는 교통 상황과 신고 내용, 현장까지의 거리가 이번 분석에 포함되지 않았다는 점도 스스로 짚어, 연도별 평균값만으로 대응 효율을 단정하지 않도록 해석의 범위를 정함. 나아가 수치 자료를 읽을 때는 자료가 만들어진 당시의 상황까지 함께 고려해야 한다는 견해를 제시함. 치안이라는 사회 문제를 함수의 증감으로 옮겨 나타내고 자료의 한계까지 따져 결론을 다듬는 모습에서 수치를 신중하게 해석하는 수학적 태도를 보여 줌.",
    "",
    "(예 2: 과학 실험 자료에서 개념의 뜻을 풀어 쓴 예)",
    "mRNA가 쉽게 분해되어 지질나노입자로 안정성을 높인다는 점에 주목해 보관 온도에 따라 mRNA가 시간이 지나며 얼마나 빠르게 분해되는지를 수학적으로 비교할 수 있는지를 탐구 질문으로 삼음. 연구 자료에서 4도와 25도, 45도의 온전한 mRNA 비율을 시간에 대한 함수로 놓고, 하루 동안 비율이 얼마나 변하는지를 나타내는 평균변화율을 세 구간에서 구해 온도별 분해 속도를 견줌. 온도가 높을수록 첫 구간의 평균변화율이 큰 음수로 나타나 초기 감소가 훨씬 가파르다는 결과에 주목하여 보관 온도가 높을수록 초기 안정성이 크게 떨어진다는 결론을 이끌어 냄. 그래프의 접선 기울기를 특정 시점의 안정성 변화 속도로, 그래프와 시간축 사이의 넓이를 일정 기간 유지된 비율의 누적으로 해석하며 미분과 정적분의 의미를 실험 결과에 맞게 풀어냄. 생명과학의 현상도 수치와 그래프로 변화의 원인을 따져야 한다는 견해를 제시하고, 안정성이 낮아질 때 번역 과정에 미치는 영향을 다음 탐구 과제로 제안함. DNA에서 mRNA로 이어 온 관심을 변화율의 문제로 옮겨 다시 묻고 순간의 변화와 누적된 양을 나누어 읽어 내는 데서 미적분 개념을 실험 자료 해석의 틀로 쓰는 힘이 드러남.",
    "",
    "(피해야 할 예)",
    "미적분에서 함수의 변화를 극한 개념과 연결해 실생활 자료를 수학적으로 해석하는 성취수준이 우수함. … 평균변화율을 이용해 1일 차에서 3일 차, 3일 차에서 5일 차, 5일 차에서 7일 차까지 구간별 하루 평균 증가량을 각각 약 25만 명, 60만 명, 25만 명으로 계산함. … 수학적 모델링 능력이 돋보임. … 관점이 참신한 학생임.",
    "문제점: 근거 없는 극한 연결, 평가어(우수함, 모델링 능력, 참신한), 날짜와 수치 나열, 개념 활용이 드러나지 않음, 학생 해석과 견해 부족, 문장마다 끊김",
    "",
    `[과목·영역] ${[subject, activity].filter(Boolean).join(" / ") || area}`,
    ...(actNames.length ? [`[활동 목록] ${actNames.join(", ")}`] : []),
    ...(standards.length ? ["[이 활동의 성취기준: 활동이 겨냥한 목표예요. 문장을 그대로 옮기지 말고, 성취기준 문장이 자료와 다르면 버리고 자료 속 활동을 이 과목의 개념으로 써 주세요]", ...standards.map(line => `- ${line}`)] : []),
    ...(example ? ["[문체·구성 참고 예시: 다른 학생의 기록이에요. 문장 길이와 구성만 참고하고 내용·표현은 따라 쓰지 마세요]", example] : []),
    "",
    "[자료]",
    ...(noteLines.length ? noteLines.map(([label, text]) => `(${label})\n${text}`) : ["없음"]),
    ...(draft ? ["", "[지금까지 쓴 글: 이 글을 위 조건에 맞게 다듬어 주세요]", draft] : []),
    "",
    "[출력]",
    `1. 위 1~${total}번을 하나씩 확인하고, 특히 바이트를 다시 세어 ${budget.toLocaleString()}바이트를 넘지 않게 하기`,
    "2. 생기부에 바로 붙여 넣을 본문을 먼저 출력하기(제목, 머리말 없이)",
    `3. 본문 아래에 구분선(---)을 두고 바이트 수, 그리고 교사가 확인할 점(뺀 진로 내용, 다시 계산한 결과, 학생의 개념 오류, 교육과정 범위를 넘는 내용, 자료 출처나 ${isMath ? "함수식" : "근거"}이 없는 점, 질문과 실제 탐구가 어긋난 점)만 짧게 적기`,
    "4. [자료]가 비었거나 탐구 내용이 거의 없으면 지어내지 말고, 쓸 수 있는 만큼만 쓰거나 교사에게 확인할 내용을 묻기",
  ].join("\n");
}

// 점검 화면에는 선택한 명단의 글과 인정 표시만 넘긴다. 누가기록·소감문·삭제한 활동은 제외한다.
export function recordCheckRows(scope, doc, year) {
  const columns = scope.columns.map(({ key, label }) => ({ label, limit: areaLimit(key, scope.grade, year) }));
  const activities = (doc?.activities || []).filter(act => !act.removed);
  const rows = scope.students.map(({ sid, name, number }) => {
    const fields = doc?.students?.[sid] || {};
    const texts = scope.columns.map(({ key }) => key === "subject"
      ? mergeActivities(activities, Object.fromEntries(activities.map(act => [act.id, fields[act.id]?.t])))
      : fields[key]?.t || "");
    return { sid, name, no: String(number), texts, accepted: fields.ok?.t };
  });
  return { columns, rows };
}

// 점검 탭: 엑셀 첫 시트(2차원 배열)에서 학생 줄과 글 칸 찾기
const ID_HEADERS = ["번호", "학번", "이름", "학년", "반", "학급", "성명"];
const headerKey = label => String(label ?? "").replace(/\s+/g, "");
const numericId = value => String(value ?? "").trim().replace(/^(\d+)\.0+$/, "$1");
const gradeFromSid = sid => /^[1-3]\d{4}$/.test(sid) ? sid[0] : "";
const areaForHeader = label => {
  const v = headerKey(label);
  if (/자율|자치/.test(v)) return "autonomy";
  if (/진로/.test(v)) return "career";
  if (/행동|행발|종합의견/.test(v)) return "behavior";
  return "subject";
};
export function parseCheckSheet(aoa = [], { grade = "", year } = {}) {
  const headerRow = aoa.findIndex(row => (row || []).some(cell => ["이름", "성명", "학번"].includes(headerKey(cell))));
  if (headerRow < 0) return { error: "첫 줄(머리글)에 '이름' 또는 '학번' 칸이 있어야 해요. 양식을 받아 써 주세요." };
  const header = aoa[headerRow].map(cell => String(cell ?? "").trim());
  const keys = header.map(headerKey);
  const identifiers = keys.filter(label => ID_HEADERS.includes(label)).map(label => ({ 성명: "이름", 학급: "반" }[label] || label));
  if (new Set(identifiers).size !== identifiers.length) return { error: "학생 정보 열이 중복됩니다. 학년·반·번호·학번·이름은 각각 한 열만 남겨 주세요." };
  const textCols = header.map((label, col) => ({ label, col, area: areaForHeader(label) })).filter(({ label, col }) =>
    label && !ID_HEADERS.includes(keys[col]) && !/바이트|글자|점검|^겹친문장$/.test(keys[col]));
  if (!textCols.length) return { error: "점검할 글 칸(예: 과세특, 자율·자치활동)을 찾지 못했어요." };
  const counts = new Map();
  const rows = aoa.slice(headerRow + 1).map((row, i) => {
    const field = key => String(row?.[keys.indexOf(key)] ?? "").trim();
    const sid = numericId(field("학번"));
    const sheetGrade = field("학년").replace(/학년$/, "").trim();
    const studentGrade = gradeFromSid(sid) || (/^[1-3]$/.test(sheetGrade) ? sheetGrade : String(grade || ""));
    if (sid) counts.set(sid, (counts.get(sid) || 0) + 1);
    return {
      sheetRow: headerRow + i + 2, sid, name: field("이름") || field("성명"), no: field("번호"),
      cls: field("반") || field("학급"), sheetGrade, grade: studentGrade,
      gradeMismatch: Boolean(studentGrade && ((grade && String(grade) !== studentGrade) || (sheetGrade && sheetGrade !== studentGrade))),
      limits: textCols.map(({ area }) => areaLimit(area, studentGrade, year)),
      // 공백과 줄바꿈도 나이스 바이트에 포함한다.
      texts: textCols.map(({ col }) => String(row?.[col] ?? "").replace(/\r\n?/g, "\n")),
    };
  }).filter(row => row.name || row.sid || row.texts.some(text => text.trim()));
  rows.forEach(row => { row.duplicateSid = counts.get(row.sid) > 1; });
  const columns = textCols.map(({ label, area }, i) => {
    const limit = rows[0]?.limits[i] ?? areaLimit(area, grade, year);
    return { label, limit, mixed: rows.some(row => row.limits[i] !== limit) };
  });
  return { columns, rows };
}

// 학번이 있으면 이름이나 번호로 대체하지 않는다. 이름만 있으면 명단에서 유일해야 한다.
export function matchSubjectSheetRows(parsedRows, students) {
  const nameKey = value => String(value || "").normalize("NFC").replace(/\s+/g, "");
  const bySid = new Map(), byName = new Map();
  const add = (index, key, st) => { if (key) index.set(key, index.has(key) ? null : st); };
  students.forEach(st => { add(bySid, numericId(st.sid), st); add(byName, nameKey(st.name), st); });
  const agrees = (value, expected, suffix) => {
    if (!value) return true;
    const digits = numericId(value.replace(suffix, ""));
    return /^\d+$/.test(digits) && Number(digits) === Number(expected);
  };
  const candidates = [], conflicts = [], seen = new Set(), repeated = new Set();
  for (const row of parsedRows) {
    if (!row.texts.some(text => text.trim())) continue;
    const st = row.sid ? bySid.get(row.sid) : byName.get(nameKey(row.name));
    const sid = numericId(st?.sid);
    const validSid = gradeFromSid(sid);
    let reason = "";
    if (!st || !sid) reason = row.sid ? "학번 불일치 또는 중복" : "이름 누락·불일치 또는 동명이인";
    else if (row.name && nameKey(row.name) !== nameKey(st.name)) reason = "이름 불일치";
    else if (!agrees(row.sheetGrade, st.grade || validSid, /학년$/)) reason = "학년 불일치";
    else if (!agrees(row.cls, st.class || (validSid && sid.slice(1, 3)), /반$/)) reason = "반 불일치";
    else if (!agrees(row.no, st.number || (validSid && sid.slice(-2)), /번$/)) reason = "번호 불일치";
    else if (row.duplicateSid) reason = "학번 중복";
    if (reason) { conflicts.push({ sheetRow: row.sheetRow, reason }); continue; }
    if (seen.has(sid)) repeated.add(sid);
    seen.add(sid);
    candidates.push({ st, texts: row.texts, sheetRow: row.sheetRow });
  }
  const rows = candidates.filter(row => {
    if (!repeated.has(numericId(row.st.sid))) return true;
    conflicts.push({ sheetRow: row.sheetRow, reason: "같은 학생 중복" });
    return false;
  });
  return { rows, conflicts: conflicts.sort((a, b) => a.sheetRow - b.sheetRow) };
}

export function recordFileDate(date = new Date()) {
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}


// ── 학교 행사 특기사항 취합 파일(부서별 시트) 읽기 ─────────────────────────
// sheets: [{ name, rows(aoa) }] → { items: [{ sid, area, event, text, eventKey }], skipped: { noArea, otherArea, merged } }
// 머리글 줄에 '학번'과 '특기사항'이 있는 시트만 읽어요(봉사·학적·제출 확인 시트는 건너뜀).
// 생기부 영역: '자율'/'자치' → autonomy, '진로' → career. 그 밖(동아리 등)은 건너뛰어요.
export function eventAreaOf(value) {
  const v = String(value ?? "").replace(/\s+/g, "");
  if (/진로/.test(v)) return "career";
  if (/자율|자치/.test(v)) return "autonomy";
  return "";
}
export const eventKeyOf = (area, event) => `${area}:${String(event ?? "").normalize("NFC").replace(/\s+/g, " ").trim()}`;
const cellText = value => String(value ?? "").replace(/\r/g, "").trim();
const sidOf = value => { const digits = String(value ?? "").replace(/\.0+$/, "").replace(/\D/g, ""); return /^\d{5}$/.test(digits) ? digits : ""; };
// 부서 시트를 학생별로 모아 둔 시트(예: '전체취합본', '학번순' — 머리글에 '자동입력')는 같은 내용이 행사 이름을 합친 채로
// 또 들어 있어서 읽지 않아요. 부서명도 담지 않아요(행사명·영역·특기사항만).
export function parseEventSheets(sheets = []) {
  const merged = sheets.filter(sheet => isMergedEventSheet(sheet)).map(sheet => sheet.name);
  const result = parseEventSheetsOnce(sheets.filter(sheet => !isMergedEventSheet(sheet)));
  return { items: result.items, skipped: { ...result.skipped, merged: merged.join(", ") } };
}
function eventHeaderOf(rows = []) {
  const headerRow = rows.slice(0, 8).findIndex(row => (row || []).some(cell => /학번/.test(cellText(cell))) && (row || []).some(cell => /^특기\s*사항/.test(cellText(cell))));
  return headerRow < 0 ? null : { headerRow, header: rows[headerRow].map(cell => cellText(cell).replace(/\s+/g, " ")) };
}
function isMergedEventSheet({ name = "", rows = [] }) {
  const head = eventHeaderOf(rows);
  if (!head) return false;
  return /취합|학번순/.test(name) || head.header.some(h => /^특기\s*사항/.test(h) && /자동\s*입력/.test(h));
}
function parseEventSheetsOnce(sheets = []) {
  const best = new Map();
  const skipped = { noArea: 0, otherArea: 0 };
  sheets.forEach(({ name = "", rows = [] }) => {
    const headerRow = rows.slice(0, 8).findIndex(row => (row || []).some(cell => /학번/.test(cellText(cell))) && (row || []).some(cell => /^특기\s*사항/.test(cellText(cell))));
    if (headerRow < 0) return;
    const header = rows[headerRow].map(cell => cellText(cell).replace(/\s+/g, " "));
    const find = test => header.findIndex(test);
    const sidCol = find(h => /학번/.test(h));
    const textCol = find(h => /^특기\s*사항/.test(h) && !/점검|바이트|제출|필터/.test(h));
    const areaCol = find(h => /영역/.test(h));
    const eventCol = find(h => /행사명|특강명|활동명/.test(h));
    if (sidCol < 0 || textCol < 0) return;
    rows.slice(headerRow + 1).forEach(row => {
      const sid = sidOf(row?.[sidCol]);
      const text = cellText(row?.[textCol]);
      if (!sid || !text) return;
      const rawArea = areaCol >= 0 ? cellText(row[areaCol]) : "";
      const area = eventAreaOf(rawArea);
      if (!area) { skipped[rawArea ? "otherArea" : "noArea"] += 1; return; }
      const event = (eventCol >= 0 ? cellText(row[eventCol]) : "") || String(name).replace(/특기\s*사항.*$/, "").replace(/[()]/g, " ").trim() || "학교 행사";
      const eventKey = eventKeyOf(area, event);
      const key = `${sid}|${eventKey}`;
      const prev = best.get(key);
      if (!prev || text.length > prev.text.length) best.set(key, { sid, area, event, text, eventKey });
    });
  });
  return { items: Array.from(best.values()), skipped };
}

// ── 나이스에서 내려받은 생기부 엑셀(영역 구분·학년도·학년·반·번호·성명·특기사항) 읽기 ─────────
// 영역 구분: '자율·자치활동_특기사항' → autonomy, '진로활동_특기사항' → career, '행동특성 및 종합의견' → behavior
export function neisAreaOf(value) {
  const v = String(value ?? "").replace(/\s+/g, "");
  if (/행동|종합의견/.test(v)) return "behavior";
  if (/진로/.test(v)) return "career";
  if (/자율|자치/.test(v)) return "autonomy";
  return "";
}
// sheets: [{ name, rows(aoa) }] → { rows: [{ sid, grade, cls, no, area, text }], skipped: { otherArea, noStudent } }
export function parseNeisRecordSheets(sheets = []) {
  const out = []; const skipped = { otherArea: 0, noStudent: 0 };
  sheets.forEach(({ name = "", rows = [] }) => {
    const headerRow = rows.slice(0, 8).findIndex(row => { const cells = (row || []).map(cell => cellText(cell).replace(/\s+/g, "")); return cells.includes("반") && cells.includes("번호") && cells.some(c => /^특기사항$|^종합의견$|특기사항/.test(c)); });
    if (headerRow < 0) return;
    const header = rows[headerRow].map(cell => cellText(cell).replace(/\s+/g, ""));
    const col = test => header.findIndex(test);
    const areaCol = col(h => /영역/.test(h));
    const gradeCol = col(h => h === "학년");
    const classCol = col(h => h === "반");
    const noCol = col(h => h === "번호");
    const textCol = col(h => /특기사항|종합의견/.test(h) && !/영역/.test(h));
    const hopeCol = col(h => /희망분야|진로희망|희망/.test(h));
    if (classCol < 0 || noCol < 0 || textCol < 0) return;
    rows.slice(headerRow + 1).forEach(row => {
      const area = neisAreaOf(areaCol >= 0 ? row?.[areaCol] : name) || neisAreaOf(name);
      if (!area) { if ((row || []).some(cell => cellText(cell))) skipped.otherArea += 1; return; }
      const grade = parseInt(String(gradeCol >= 0 ? row?.[gradeCol] : "").replace(/\D/g, ""), 10);
      const cls = parseInt(String(row?.[classCol] ?? "").replace(/\D/g, ""), 10);
      const no = parseInt(String(row?.[noCol] ?? "").replace(/\.0+$/, "").replace(/\D/g, ""), 10);
      if (!grade || !cls || !no) { if ((row || []).some(cell => cellText(cell))) skipped.noStudent += 1; return; }
      const sid = `${grade}${String(cls).padStart(2, "0")}${String(no).padStart(2, "0")}`;
      out.push({ sid, grade: String(grade), cls: String(cls), no, area, text: cellText(row?.[textCol]).replace(/\r\n?/g, "\n"), hope: hopeCol >= 0 ? cellText(row?.[hopeCol]) : "" });
    });
  });
  return { rows: out, skipped };
}

// 칸 안의 행사 특기사항 원문을 행사마다 한 줄로(앞뒤에 줄 바꿈). 원문이 그대로 들어 있는 경우만 고쳐요.
export function lineBreakEvents(field = "", texts = []) {
  let out = String(field || "");
  Array.from(new Set(texts.map(t => String(t || "").trim()).filter(t => t.length >= 5))).forEach(t => {
    const idx = out.indexOf(t);
    if (idx < 0) return;
    const before = out.slice(0, idx).replace(/[ \t]+$/, "");
    const after = out.slice(idx + t.length).replace(/^[ \t]+/, "");
    out = `${before}${before && !before.endsWith("\n") ? "\n" : ""}${t}${after && !after.startsWith("\n") ? "\n" : ""}${after}`;
  });
  return out;
}

// 칸에 행사 글이 (고쳐 썼더라도) 남아 있는지: 원문 그대로이거나, 원문 문장 중 하나가 거의 그대로 있거나, 글자 조각이 절반 넘게 겹치면 '있음'
export function eventInField(field = "", text = "") {
  const f = String(field || ""); const t = String(text || "").trim();
  if (!t || !f.trim()) return false;
  if (f.includes(t)) return true;
  const nf = normSentence(f);
  if (splitSentences(t).some(sentence => { const k = normSentence(sentence); return k.length >= 10 && nf.includes(k); })) return true;
  const gt = bigrams(normSentence(t)); const gf = bigrams(nf);
  if (!gt.size) return false;
  let hit = 0; gt.forEach(g => { if (gf.has(g)) hit += 1; });
  return hit / gt.size >= 0.5;
}

// ── 교과 소감문(구글 설문 응답 등) 엑셀 읽기 ──────────────────────────────
// 학번 열이 있고 글 응답 열이 있는 시트를 찾아, 학생마다 '질문: 답'으로 묶어요. 같은 학번이 여러 번이면 마지막(최근) 응답을 써요.
const REFL_SKIP_RE = /타임\s*스탬프|timestamp|학번|이름|성명|번호|이메일|e-?mail|점수|총점|^\s*반\b|반을\s*(쓰|적)/i;
export function cleanQuestion(header) {
  return String(header || "").replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*예\)[^)]*\)/g, " ").replace(/\s+/g, " ").trim()
    .replace(/\s*(을|를)?\s*(쓰세요|적으세요|작성하세요|써\s*주세요|적어\s*주세요|쓰시오|적으시오)[.!]?$/, "").replace(/[\s.:?]+$/, "").trim() || "응답";
}
const reflDate = value => {
  if (typeof value === "number" && value > 30000) { const d = new Date(Math.round((value - 25569) * 86400000)); return `${d.getUTCMonth() + 1}.${d.getUTCDate()}`; }
  const text = String(value || "");
  const m = text.match(/(\d{4})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/);
  if (m) return `${Number(m[2])}.${Number(m[3])}`;
  const us = text.match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4}/); // 11/16/2026 (엑셀 미국식 표시)
  return us ? `${Number(us[1])}.${Number(us[2])}` : "";
};
export function parseReflectionSheets(sheets = []) {
  const out = [];
  sheets.forEach(({ name, rows = [] }) => {
    const hi = rows.slice(0, 6).findIndex(row => (row || []).some(cell => /학번/.test(String(cell))));
    if (hi < 0) return;
    const header = rows[hi].map(cell => String(cell ?? "").trim());
    const sidCol = header.findIndex(h => /학번/.test(h));
    const tsCol = header.findIndex(h => /타임\s*스탬프|timestamp|제출\s*(시각|일시)/i.test(h));
    const data = rows.slice(hi + 1).filter(row => /^\d{4,6}$/.test(String(row?.[sidCol] ?? "").replace(/\D/g, "")) && String(row?.[sidCol] ?? "").replace(/[\d\s]/g, "").length === 0);
    if (!data.length) return;
    const textCols = header.map((h, c) => c).filter(c => {
      if (c === sidCol || c === tsCol || !header[c] || REFL_SKIP_RE.test(header[c])) return false;
      const vals = data.map(row => String(row[c] ?? "").trim()).filter(Boolean);
      return vals.length > 0 && vals.filter(v => v.length >= 8 && !/^[\d.\s]+$/.test(v)).length >= Math.max(1, vals.length * 0.3);
    });
    if (!textCols.length) return;
    const bySid = new Map();
    let dupes = 0;
    data.forEach(row => {
      const sid = String(row[sidCol]).replace(/\D/g, "");
      const answers = textCols.map(c => String(row[c] ?? "").replace(/\r/g, "").trim());
      if (!answers.some(Boolean)) return;
      if (bySid.has(sid)) dupes += 1;
      bySid.set(sid, { sid, answers, date: tsCol >= 0 ? reflDate(row[tsCol]) : "" });
    });
    if (bySid.size) out.push({ name: String(name || "").trim(), questions: textCols.map(c => cleanQuestion(header[c])), items: Array.from(bySid.values()), dupes });
  });
  return out.sort((a, b) => b.items.length - a.items.length);
}
export const reflectionResponse = (questions = [], answers = []) => questions.map((q, i) => (answers[i] ? `${q}: ${answers[i]}` : "")).filter(Boolean).join("\n");

// 행사 세특 파일을 다시 올릴 때 합치기: 같은 학생·같은 행사(파일 이름이 달라도)는 한 건으로,
// 글이 같으면 그대로(확인 표시 유지), 새 행사는 newAt(다시 올린 경우만), 글이 바뀌면 changedAt + prevText.
const evNorm = text => String(text || "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
export function mergeEventItems(currentItems = [], list = [], fileId = "", at = new Date().toISOString()) {
  const k = it => `${it.sid}|${it.eventKey}`;
  const prev = new Map(currentItems.map(it => [k(it), it]));
  const keys = new Set(list.map(k)); const had = prev.size > 0;
  const tally = { add: 0, chg: 0, same: 0 };
  const merged = list.map(item => {
    const old = prev.get(k(item));
    if (!old) { tally.add += 1; return { ...item, fileId, addedAt: at, ...(had ? { newAt: at } : {}) }; }
    const keep = { addedAt: old.addedAt || at, ...(old.newAt ? { newAt: old.newAt } : {}) };
    if (evNorm(old.text) === evNorm(item.text)) { tally.same += 1; return { ...item, fileId, ...keep, ...(old.changedAt ? { changedAt: old.changedAt, prevText: old.prevText } : {}) }; }
    tally.chg += 1; return { ...item, fileId, ...keep, changedAt: at, prevText: old.text };
  });
  return { items: [...currentItems.filter(it => it.fileId !== fileId && !keys.has(k(it))), ...merged], tally };
}
