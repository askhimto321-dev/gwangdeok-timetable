import test from "node:test";
import { sidProblem } from "../src/projectMembers.js";
import assert from "node:assert/strict";
import { applyProjectAction, blankProject, projectIssues } from "../src/projectFlow.js";
import { contentIssues, defaultRules, isFiller, orderIssues, slotNotices, validateSlots } from "../src/projectRules.js";
import { emptySession, sortSessions } from "../src/projectSessionRows.js";
import { projectOutputDocument } from "../src/projectDocuments.js";
import { formSheets } from "../src/projectSheets.js";
import { measure } from "../src/formSheet.js";

const year=2027, teacher={id:"t",name:"예시교사",teacher:true};
const members=[{sid:"10101",name:"예시학생"}];
const slot=(date,patch={})=>({date,start:"16:30",end:"17:30",place:"도서관",content:"안내문 만들기",absent:[],...patch});
const plan=(patch={})=>({...blankProject(year),id:"p",title:"도서관 길잡이",teacherId:"t",teacherName:teacher.name,members,
  purpose:"신입생을 돕는다.",method:"안내문을 만든다.",expected:"스스로 책을 찾는다.",planArea:"이웃돕기활동",
  plan:[slot("2027-04-06"),slot("2027-04-13")],...patch});
const ctx=(patch={})=>({year,actor:teacher,roster:members,teachers:[teacher],events:[],projects:[],rules:defaultRules(),
  now:"2027-03-10T00:00:00.000Z",...patch});
const issues=patch=>projectIssues(plan(patch),"plan",ctx());

test("뒤 회차가 앞 회차보다 이른 날이면 알려 주고 날짜순으로 다시 놓는다",()=>{
  const rows=[slot("2027-04-06"),slot("2027-04-20"),slot("2027-04-13")];
  assert.deepEqual(orderIssues(rows).map(v=>[v.index,v.code]),[[2,"order"]]);
  assert.deepEqual(issues({plan:rows}),["3회차 · 2회차(4월 20일)보다 날짜가 빠릅니다. 날짜순으로 정렬하세요."]);
  const undated={...emptySession(),content:"정리"};
  const sorted=sortSessions([emptySession(),undated,...rows]);
  assert.deepEqual(sorted.map(s=>s.date),["2027-04-06","2027-04-13","2027-04-20","",""]);
  assert.equal(sorted[3],undated);
  assert.deepEqual(orderIssues(sorted),[]);
  assert.deepEqual(issues({plan:sorted.slice(0,3)}),[]);
});

test("봉사 영역·장소·활동 내용이 비었거나 칸만 채운 글이면 제출 전에 찾아낸다",()=>{
  assert.deepEqual(["ㅇㅇ","ㅋㅋㅋ","...","-","가가","11"].map(isFiller),Array(6).fill(true));
  assert.deepEqual(["","숲","301호","분류","ㅇㅇ 정리"].map(isFiller),Array(5).fill(false));
  assert.deepEqual(contentIssues([slot("",{place:"",content:" "}),slot("",{place:""}),slot("",{content:"ㅇㅇ"})]).map(v=>v.message),
    ["장소와 활동 내용을 입력하세요.","장소를 입력하세요.","활동 내용을 구체적으로 적으세요."]);
  assert.deepEqual(issues({planArea:"",purpose:"ㅇㅇ",plan:[slot("2027-04-06",{content:"ㅇㅇ"})]}),
    ["활동 목적을 구체적으로 적으세요.","봉사 영역을 선택하세요.","1회차 · 활동 내용을 구체적으로 적으세요."]);
});

test("새 점검은 작성 중일 때만 하고 임시 저장과 이미 제출한 문서를 막지 않는다",()=>{
  const wrong=plan({planArea:"",plan:[slot("2027-04-13",{content:"ㅇㅇ"}),slot("2027-04-06")]});
  assert.equal(projectIssues(wrong,"plan",ctx()).length,3);
  for(const status of ["planSubmitted","planned","approved"])
    assert.deepEqual(projectIssues({...wrong,status},"plan",ctx()),[]);
  const state={year,rules:defaultRules(),rulesRevision:0,projects:[plan()]};
  const run=op=>applyProjectAction(state,ctx(),{op,project:{...wrong,revision:0}});
  assert.deepEqual(run("savePlan").projects[0].plan.map(s=>s.date),["2027-04-13","2027-04-06"]);
  assert.throws(()=>run("submitPlan"),/봉사 영역/);
});

test("위원회 증빙 기준 여덟 가지를 계획과 실제 활동 모두에서 찾아낸다",()=>{
  const block=(kind,patch={})=>({id:kind,kind,date:"2027-04-06",endDate:"",start:"16:30",end:"17:30",...patch});
  const codes=(patch,context={},type="service")=>["plan","actual"].map(field=>validateSlots(
    {...plan({type}),[field]:[slot("2027-04-06",patch)]},field,ctx(context)).map(v=>v.code));
  const both=(...list)=>[list,list];
  const rules=(...blocks)=>({rules:{...defaultRules(),blocks}});
  assert.deepEqual(codes({start:"15:30",end:"16:30"}),both("class"));
  assert.deepEqual(codes({start:"12:30",end:"13:30"},{},"research"),both("lunch"));
  assert.deepEqual(codes({start:"12:30",end:"13:30"}),both());
  assert.deepEqual(codes({end:"18:00"},{},"research"),both("unit"));
  assert.deepEqual(codes({end:"17:00"},{},"research"),both("unit"));
  assert.deepEqual(codes({end:"17:00"}),both());
  assert.deepEqual(codes({},{events:[{date:"2027-04-06",label:"전학공 16:20~17:20"}]}),both("meeting"));
  for(const kind of ["meeting","supplement","joint","other"]) assert.deepEqual(codes({},rules(block(kind))),both(kind));
  assert.deepEqual(codes({},rules(block("leave",{teacherId:"t"}))),both("leave"));
  assert.deepEqual(codes({},rules(block("leave",{teacherId:"u"}))),both());
  assert.deepEqual(codes({},{projects:[plan({id:"q",status:"planned",plan:[slot("2027-04-06")]})]}),both("teacher","student"));
});

test("자동으로 판단할 수 없는 회차는 제출을 막지 않고 확인을 부탁한다",()=>{
  const events=[{date:"2027-04-06",label:"전학공"},{date:"2027-04-13",label:"교직원회의 15:30~16:00"}];
  assert.deepEqual(slotNotices([slot("2027-04-06"),slot("2027-04-13"),slot("2027-04-14",{start:"04:30",end:"05:30"})],events),[
    {index:0,message:"전학공 있는 날 · 활동 시간과 겹치는지 확인하세요."},
    {index:2,message:"04:30~05:30 · 오전과 오후를 확인하세요."}]);
  assert.deepEqual(projectIssues(plan({plan:[slot("2027-04-06")]}),"plan",ctx({events})),[]);
});

test("계획서는 한 쪽을 넘으면 회차 사이에서 나누고 서명란에 여백과 마지막 회차를 함께 둔다",()=>{
  const dates=Array.from({length:60},(_,i)=>new Date(Date.UTC(2027,2,2)+i*86400000).toISOString().slice(0,10));
  const long="도서 위치를 살펴보고 낯선 용어를 쉬운 말로 바꾸어 안내문을 쓴 뒤 친구와 함께 읽어 보며 고친다.";
  for(const [count,content,pages] of [[10,"정리",1],[12,"정리",1],[30,"정리",2],[60,"정리",4],[20,long,3]]) {
    const sheets=formSheets(projectOutputDocument(plan({status:"planned",plan:dates.slice(0,count).map(d=>slot(d,{content}))}),"plan"));
    assert.equal(sheets.length,pages,count+"회");
    const numbers=[];
    sheets.forEach((sheet,i)=>{
      const {grid,height,limit}=measure(sheet);
      assert.ok(height<=limit);
      const rows=grid.map(r=>r.cells.map(c=>c.content.map(p=>p.runs.map(v=>v.text).join("")).join("\n")));
      const head=rows.findIndex(r=>r[0]==="차시");
      assert.ok(head>0);
      if(i)assert.equal(rows[0][0],"프로젝트명");
      const sessions=rows.slice(head+1).filter(r=>r.length===6);
      assert.ok(sessions.length>0);
      numbers.push(...sessions.map(r=>Number(r[0])));
      if(i<sheets.length-1)return;
      const sign=grid.at(-1);
      assert.match(rows.at(-1)[0],/^위와 같이.*광덕고등학교장 귀하$/s);
      assert.ok(sign.cells[0].pad[2]>=800 && sign.cells[0].pad[3]>=600);
      assert.ok(sign.height>=sign.cells[0].needed);
    });
    assert.deepEqual(numbers,Array.from({length:count},(_,i)=>i+1));
    const session=measure(sheets[0]).grid.at(-2).cells;
    assert.ok(session.every(c=>c.content.every(p=>p.align==="center")));
  }
});

test("학번이 틀린 학생과 까닭을 함께 알려 준다",()=>{
  const roster=[{sid:"10101",name:"예시학생"},{sid:"20105",name:"예시둘"}];
  for (const [member,why] of [[{sid:"10101",name:"예시학생"},""],[{sid:"10199",name:"예시학생"},"명단 학번 10101"],
      [{sid:"20105",name:"예시학생"},"명단 이름 예시둘"],[{sid:"10133",name:"다른이"},"명단에 없음"],
      [{sid:"40101",name:"예시학생"},"학번 형식 오류"],[{sid:"10100",name:"예시학생"},"학번 형식 오류"]])
    assert.equal(sidProblem(member,roster),why);
  assert.equal(sidProblem({sid:"20301",name:"예시학생"}),"");
  assert.equal(sidProblem({sid:"30301",name:"예시학생"}),"2026학년도 3학년 · 졸업");
});

test("같은 낱말만 되풀이한 글은 빈 내용으로 보고 실제 활동 내용은 통과시킨다",()=>{
  for (const text of ["저쩌고 저쩌고","어쩌고저쩌고","활동 활동 활동","테스트테스트"]) assert.equal(isFiller(text),true,text);
  for (const text of ["토의","자료 조사 및 자료 정리","도서관","3층 303호","발표 자료 만들기"]) assert.equal(isFiller(text),false,text);
});
