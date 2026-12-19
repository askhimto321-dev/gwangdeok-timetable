import test from "node:test";
import assert from "node:assert/strict";
import { projectLedger,compareProjects,readProjectSheets } from "../src/projectNeis.js";

const project={id:"demo",year:2027,status:"approved",type:"service",title:"도서관 자료 정리",
  members:[{sid:"10101",name:"가상가"},{sid:"10102",name:"가상나"},{sid:"20201",name:"가상다"}],
  actual:[
    {date:"2027-04-06",start:"16:30",end:"17:00",absent:["10102"]},
    {date:"2027-03-30",start:"16:30",end:"17:30",absent:["20201"]},
    {date:"2027-04-13",start:"16:30",end:"17:45",absent:["10102","20201"]},
  ]};
const one={...project,members:project.members.slice(0,1)};
const rows=[{grade:1,cls:1,no:1,name:"가상가",start:"2027-03-30",end:"2027-04-13",area:"",content:"도서관 자료 정리",hours:2.75},
  {grade:1,cls:1,no:2,name:"가상나",start:"2027-03-30",end:"",area:"",content:"도서관 자료 정리",hours:1}];
const ledger=projectLedger([project],2027),solo=projectLedger([one],2027);

test("승인 프봉의 참여자별 첫날·마지막 날과 분 단위 시간만 대조한다",()=>{
  assert.deepEqual(ledger.map(s=>s.items.map(i=>[i.start,i.end,i.minutes,i.hours])),[
    [["2027-03-30","2027-04-13",165,2.75]],[["2027-03-30","",60,1]],[["2027-04-06","",30,0.5]],
  ]);
  assert.deepEqual(projectLedger([{...one,type:"research"},{...one,year:2026},{...one,status:"reviewed"},
    {...one,actual:one.actual.map(s=>({...s,absent:["10101"]}))}],2027),[]);
  const check=compareProjects(ledger,[{...rows[0],name:" 가상가 ",content:"도서관자료정리"},{...rows[1],end:rows[1].start}]);
  assert.deepEqual(check.map(r=>r.group),["ok","ok","unchecked"]);
  assert.deepEqual(check[2].issues,["unchecked"]);
});

test("성명·시작일·종료일·영역·활동명·시간이 함께 틀리면 빠짐없이 알린다",()=>{
  const [line]=compareProjects(solo,[{...rows[0],name:"가상나",start:"2027-04-01",end:"2027-04-15",
    area:"자율·자치활동",content:"도서관 자료 정리 활동",hours:3}]);
  assert.deepEqual(line.issues.sort(),["area","content","end","hours","name","start"]);
  assert.equal(line.group,"check");
  assert.ok(compareProjects(solo,[{...rows[0],name:""}])[0].issues.includes("name"));
});

test("누락·추가·학번 오류 후보를 분리하고 원문과 동명이인 번호를 바꾸지 않는다",()=>{
  const wrong={...rows[0],no:7}, before=structuredClone(wrong);
  const results=compareProjects(solo,[wrong,{...rows[0],no:5,content:"별도 봉사활동"}]);
  assert.equal(results[0].candidate,"10107");
  assert.deepEqual(results[0].issues.sort(),["id","missing"]);
  assert.equal(results[1].group,"other");
  assert.deepEqual(results[2].issues.sort(),["extra","id"]);
  const sameName=projectLedger([{...one,members:[...one.members,{sid:"10201",name:wrong.name}]}],2027);
  assert.ok(compareProjects(sameName,[wrong]).every(r=>!r.candidate));
  assert.deepEqual(wrong,before);
});

test("승인 중복과 나이스 원본 내 중복은 줄을 지우지 않고 별도 표시한다",()=>{
  const duplicates=projectLedger([one,{...one,id:"two"}],2027);
  assert.equal(duplicates[0].items.length,2);
  const out=compareProjects(duplicates,[rows[0],rows[0]]);
  assert.equal(out.length,2);
  assert.ok(out.every(r=>r.issues.includes("duplicate") && r.issues.includes("projectDuplicate")));
  const altered=compareProjects(solo,[rows[0],{...rows[0],hours:1}]);
  assert.ok(altered.every(r=>r.issues.includes("duplicate")));
});

const header=["번호","성명","시작일","종료일","영역구분","봉사활동 내용","시간"];
const a=[1,"가상가","2027.03.30.","2027.04.13.","",project.title,"2시간 45분"];
const b=[2,"가상나","2027.03.30.","","",project.title,"1:00"];
const sheet=(...list)=>({file:"가상.xlsx",cells:[["2027학년도 1학년 1반"],header,...list]});
test("나이스 엑셀은 학년도·반·분을 구분하고 같은 시트와 일부 겹친 파일을 다르게 처리한다",()=>{
  const out=readProjectSheets([sheet(a,b),sheet(b,a)],2027);
  assert.equal(out.duplicates,1);
  assert.deepEqual(out.rows.map(r=>r.hours),[2.75,1]);
  assert.deepEqual(compareProjects(ledger,out.rows).map(r=>r.group),["ok","ok","unchecked"]);
  assert.throws(()=>readProjectSheets([sheet(a)],2028),/학년도/);
  assert.throws(()=>readProjectSheets([sheet(a,b),sheet(a)],2027),/겹칩니다/);
  assert.throws(()=>readProjectSheets([{file:"A",cells:[header,a]}],2027),/학년/);
  assert.equal(readProjectSheets([{file:"A",cells:[header,a]}],2027,{grade:1,cls:1}).rows[0].grade,1);
  assert.throws(()=>readProjectSheets([sheet([...a.slice(0,-1),"미기재"])],2027),/인정시간/);
});

test("같은 학생이 서로 다른 승인 내역에 동시에 있으면 겹친 시간은 한 번만 누적한다",()=>{
  const projects=[{...one,actual:[{date:"2027-03-30",start:"16:30",end:"17:30"}]},
    {...one,id:"extra",title:"분리배출 안내",actual:[{date:"2027-03-30",start:"17:15",end:"18:00"}]}];
  const check=projectLedger(projects,2027);
  assert.equal(check[0].total,1.5);
  assert.deepEqual(check[0].items.map(i=>i.minutes),[60,45]);
  assert.ok(compareProjects(check,rows).filter(r=>r.form).every(r=>r.issues.includes("overlap")));
});

test("같은 학번을 쓴 다른 이름의 승인 내역은 한 사람의 실적으로 합치지 않는다",()=>{
  const changed={...one,id:"another",members:[{sid:one.members[0].sid,name:"가상라"}]};
  assert.throws(()=>projectLedger([one,changed],2027),/이름/);
});
