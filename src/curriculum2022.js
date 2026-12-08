// 2022 개정 교육과정 과목별 내용 영역(대단원) 참고 목록: 추가학습 '보충과제' 주제를 채울 때 씁니다.
// 확실한 과목만 넣었어요. 학교 교과서 단원과 다를 수 있으니 화면의 '단원 목록'에서 고쳐 쓰고, 없는 과목은 직접 적어요(과목마다 저장).
const UNITS = {
  "공통국어1": ["듣기·말하기", "읽기", "쓰기", "문법", "문학", "매체"],
  "공통국어2": ["듣기·말하기", "읽기", "쓰기", "문법", "문학", "매체"],
  "공통수학1": ["다항식의 연산", "방정식과 부등식", "경우의 수", "행렬"],
  "공통수학2": ["도형의 방정식", "집합과 명제", "함수와 그래프"],
  "대수": ["지수함수와 로그함수", "삼각함수", "수열"],
  "미적분1": ["함수의 극한과 연속", "미분", "적분"],
  "확률과통계": ["경우의 수", "확률", "통계"],
  "미적분2": ["수열의 극한", "미분법", "적분법"],
  "기하": ["이차곡선", "평면벡터", "공간도형과 공간좌표"],
  "통합사회1": ["통합적 관점", "인간, 사회, 환경과 행복", "자연환경과 인간", "문화와 다양성", "생활공간과 사회"],
  "통합사회2": ["인권 보장과 헌법", "사회정의와 불평등", "시장경제와 지속가능발전", "세계화와 평화", "미래와 지속가능한 삶"],
  "통합과학1": ["과학의 기초", "물질과 규칙성", "시스템과 상호작용"],
  "통합과학2": ["변화와 다양성", "환경과 에너지", "과학과 미래 사회"],
};
// 과목 이름 맞추기: 띄어쓰기·로마 숫자(Ⅰ·Ⅱ, I·II) 차이를 없애요
export const subjectKey = name => String(name || "").replace(/\s+/g, "").replace(/Ⅱ|II$/g, "2").replace(/Ⅰ|I$/g, "1");
export function builtInUnits(subject) { return UNITS[subjectKey(subject)] || []; }

// 보충과제 줄마다 단원을 차례로 붙여 주제를 만들어요. 단원보다 줄이 많으면 한 바퀴 돌 때마다 다른 활동으로.
const ROUNDS = ["핵심 개념 정리", "기본 문제 풀이", "오답 정리와 종합 복습"];
export function fillTaskTopics(rows = [], units = [], { overwrite = false } = {}) {
  const list = units.map(u => String(u).trim()).filter(Boolean);
  if (!list.length) return rows;
  let i = 0;
  return rows.map(row => {
    if (row.method !== "task") return row;
    const n = i; i += 1;
    if (!overwrite && String(row.topic || "").trim()) return row;
    return { ...row, topic: `${list[n % list.length]} ${ROUNDS[Math.floor(n / list.length) % ROUNDS.length]}` };
  });
}
