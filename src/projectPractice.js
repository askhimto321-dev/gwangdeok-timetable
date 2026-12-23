import {applyProjectAction,blankProject} from "./projectFlow.js";

// 연습 화면에서만 생성한다. 계획, 제출, 승인과 확정도 담당자 화면과 같은 검사 절차를 거친다.
const examples = [
  {
    title:"하천 생태 지도 만들기", type:"service", area:"환경보호활동", last:"savePlan", from:0, place:"학교 앞 산책로",
    purpose:"산책로 이용자가 하천 주변의 생물과 쓰레기 취약 구간을 쉽게 찾을 수 있도록 안내 지도를 만든다.",
    method:"세 구간으로 나누어 생물과 쓰레기를 기록하고 위치를 지도에 표시한다. 학생회와 함께 안내판에 게시한다.",
    expected:"산책로 이용자가 쓰레기를 버리기 쉬운 구간을 알고 주변 생물을 보호할 수 있다.",
    dates:["09-07","09-21","09-28"],tasks:["현장 확인과 안전 수칙 점검","생물 분포와 정리할 구간 조사","탐방 안내 지도 제작 및 게시"]
  },
  {
    title:"수학으로 읽는 등굣길",type:"research", last:"submitPlan",from:10,place:"수학 교실",
    purpose:"평균 통행량이 비슷해도 정체가 달라지는 이유를 시간대별 자료로 알아본다.",
    method:"개인을 식별하지 않고 5분 간격으로 통행량을 센다. 도수분포와 중앙값을 비교해 혼잡도를 분석한다.",
    expected:"자료를 묶는 시간 간격에 따라 해석이 달라지는 이유를 설명할 수 있다.",
    dates:["06-08","06-15","06-22"],tasks:["관측 지점과 기록 단위 합의","혼잡도 그래프와 중앙값 비교","도착 시간 분산 방안 발표"]
  },
  {
    title:"쉬운 말로 만든 도서관 안내서",type:"service",area:"캠페인활동",last:"acceptPlan",from:3,place:"학교 도서관",
    purpose:"신입생이 혼자서도 도서 위치를 찾고 대출할 수 있도록 안내한다.",
    method:"도서 검색부터 대출까지 직접 따라 해 보고 낯선 용어를 쉬운 표현으로 바꿔 안내서를 배포한다.",
    expected:"청구기호와 서가 위치를 연결해 처음 찾는 책도 스스로 꺼낼 수 있다.",
    dates:["05-04","05-11","05-18","05-25"],tasks:["대출 절차와 어려운 용어 조사","서가 배치도와 대출 안내문 작성","신입생과 함께 안내문 검토","안내서 인쇄 및 대출대 비치"],
  },
  {
    title:"교실 환기와 이산화탄소 농도",type:"research",last:"submitReport",from:20,place:"과학실",
    purpose:"창문을 여는 방식에 따른 이산화탄소 농도 변화를 확인한다.",
    method:"측정 위치를 고정하고 한쪽 창과 맞은편 창을 함께 열었을 때의 분당 농도 변화량을 비교한다.",
    expected:"측정 조건을 통제하고 변화율을 근거로 환기 방법을 제안할 수 있다.",
    dates:["04-07","04-14","04-21"],hours:3,tasks:["센서 위치와 측정 간격 설정","환기 방식별 측정 자료 대조","변화율 그래프 발표 및 오차 검토"],
    result:"두 방식의 농도 변화를 한 좌표평면에 표시하고 시작 농도가 비슷한 구간을 골라 비교했다.",
    reflections:[
      "시작 농도가 다른 두 실험으로는 단정하기 어려워 반복 측정이 필요하다는 점을 배웠다.",
      "측정 간격을 줄이자 변화가 빠른 구간이 보여 그래프의 모양을 다시 해석했다.",
      "센서를 창가에 두면 값이 낮게 나온다는 걸 확인하고 위치를 고정하는 이유를 이해했다."]
  },
  {
    title:"지역 아동 수학 멘토링",type:"service",area:"이웃돕기활동",last:"approve",from:6,place:"지역 아동센터",
    purpose:"분수의 크기 비교가 낯선 아동이 그림을 이용해 자신의 생각을 설명하도록 돕는다.",
    method:"같은 크기의 종이를 나눠 분수 띠를 만들고 짝을 지어 크기 비교 놀이를 한다.",
    expected:"분모가 달라도 기준이 되는 전체를 맞춰 크기를 비교할 수 있다.",
    dates:["04-15","04-22"],tasks:["분수 띠 만들기와 일대일 지도","분수 카드 놀이 및 풀이 피드백"],
    result:"분수 띠 12세트를 제작하고 참여 아동이 크기를 비교하는 과정을 말로 설명하도록 도왔다.",
    reflection:"답부터 알려 주기보다 아동이 직접 두 띠를 포개 보도록 했을 때 설명이 더 구체적이었다."
  },
  {
    title:"빛의 파장과 색의 인식",type:"research",last:"approve",from:13,place:"융합과학실",
    purpose:"같은 색종이가 조명에 따라 달리 보이는 원인을 물리와 미술의 관점에서 설명한다.",
    method:"조명 색만 바꾸어 색표를 비교하고 반사되는 빛의 차이를 기록한다.",
    expected:"관찰 결과와 빛의 반사 원리를 연결하고 전시 조명의 영향을 설명할 수 있다.",
    dates:["04-09","04-16"],hours:4,tasks:["조명별 색표 비교 실험","반사 원리와 전시 조명 사례 발표"],
    result:"세 가지 조명 아래에서 달라진 색표를 정리하고 전시 공간의 조명 선택안을 제시했다.",
    reflections:[
      "관찰한 색을 말로만 표현하기 어려워 명도와 채도 기준을 정한 뒤 기록을 다시 비교했다.",
      "같은 색종이도 조명에 따라 달라 보이는 까닭을 반사되는 빛으로 설명할 수 있었다.",
      "전시 조명 사례를 찾아 실험 결과와 연결하면서 발표 순서를 새로 짰다."]
  }
];

export function makePracticeState({year,roster,teachers,events,rules}) {
  let state={year,projects:[],rules,rulesRevision:0};
  const teacher=teachers[0];
  for(const [i,e] of examples.entries()){
    const members=roster.slice(e.from,e.from+3);
    if(i===5)members[1]=roster[6]; // 학생 보기에서 봉사시간이 있는 활동과 없는 활동을 함께 확인한다.
    const plan=e.dates.map((date,k)=>({date:year+"-"+date,start:"16:30",end:(16+(e.hours||1))+":30",place:e.place,content:e.tasks[k],absent:[]}));
    const actual=plan.map((row,j)=>({...row,absent:j===1?[members[2].sid]:[]}));
    let p={...blankProject(year),title:e.title,type:e.type,teacherId:teacher.id,members,deputySid:members[1].sid};
    const steps=["apply",e.last==="savePlan"?"savePlan":"submitPlan","acceptPlan","submitReport","review","approve"];
    for(const [index,op] of steps.entries()){
      const review=["acceptPlan","review","approve"].includes(op);
      const actor={...(review?teachers[1]:teacher),teacher:true,reviewer:review};
      const date=index<3?"03-"+String(10+index):e.dates.at(-1);
      const now=year+"-"+date+"T09:0"+index+":00.000Z";
      const ctx={year,roster,teachers,events,actor,now,id:"practice-"+i};
      const project={...p,planArea:e.area,reportArea:e.area,purpose:e.purpose,method:e.method,expected:e.expected,plan,actual,result:e.result,reflection:e.reflection||"",
        reflections:Object.fromEntries(members.flatMap((m,j)=>e.reflections?.[j]?[[m.sid,e.reflections[j]]]:[]))};
      state=applyProjectAction(state,ctx,{op,project});
      p=state.projects[0];
      if(op===e.last)break;
    }
  }
  return {...state,savedId:""};
}
