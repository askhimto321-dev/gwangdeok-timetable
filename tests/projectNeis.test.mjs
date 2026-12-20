import test from "node:test";
import assert from "node:assert/strict";
import { projectLedger,compareProjects,readProjectSheets,openNeisExcel } from "../src/projectNeis.js";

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

test("누가기록은 명시한 학년도와 3월~다음 해 2월의 실제 활동일을 모두 검사한다",()=>{
  const ordinary={file:"가상.xlsx",cells:[header,[1,"가상가","2026. 03. 01.(일)","2027년 2월 28일","","2028학년도 진학 행사 지원","1시간 30분"]]};
  const target={grade:1,cls:1};
  const result=readProjectSheets([{file:"표지",cells:[["2025학년도"]] },ordinary],2026,target);
  const [row]=result.rows;
  assert.deepEqual([row.start,row.end,row.hours],["2026-03-01","2027-02-28",1.5]);
  for (const override of [
    {file:"자료_2025학년도.xlsx"},
    {name:"2025학년도 봉사활동"},
    {cells:[["2025 학 년 도"],...ordinary.cells]},
    {cells:[header,[1,"가상가","2026.02.28","","","봉사","2"]]},
    {cells:[header,[1,"가상가","2027.02.10","2027.03.01","","봉사","2"]]},
  ]) {
    assert.throws(()=>readProjectSheets([ordinary,{...ordinary,...override}],2026,target),/학년도/);
  }
});

test("시간·분과 숫자 시간을 구분하고 읽을 수 없는 활동이 있으면 반 전체 교체를 중단한다",()=>{
  for (const [raw,hours] of [["1시간 30분",1.5],["1:30",1.5],["90분",1.5],[1.5,1.5],["30분",0.5],[0,0]]) {
    const [r]=readProjectSheets([sheet([...a.slice(0,-1),raw])],2027).rows;
    assert.equal(r.hours,hours);
  }
  for (const [col,raw] of [[6,"1:80"],[6,""],[6,"오류"],[2,"2027.04.31"],[2,""],[3,"2027.03.15"],[5,""]]) {
    const bad=[...b];bad[col]=raw;
    assert.throws(()=>readProjectSheets([sheet(a,bad)],2027),/인정시간|시작일|종료일|활동 내용/);
  }
});

test("엑셀 원본의 자정과 시간 서식은 시간대 및 1904년 날짜 기준에 관계없이 유지한다",async()=>{
  const mod=await import("xlsx"), XLSX=mod.default?.utils ? mod.default : mod;
  for (const date1904 of [false,true]) {
    const wb=XLSX.utils.book_new();
    wb.Workbook={WBProps:{date1904}};
    const ws=XLSX.utils.aoa_to_sheet([["2026학년도 1학년 1반"],header,[1,"가상가",46085-(date1904?1462:0),"","","도서관 안내",1.5/24]]);
    ws.C3.z="yyyy-mm-dd hh:mm:ss";
    ws.G3.z="[h]:mm";
    XLSX.utils.book_append_sheet(wb,ws,"나이스");
    const file={name:"가상.xlsx",arrayBuffer:async()=>XLSX.write(wb,{type:"array",bookType:"xlsx"})};
    const [r]=(await openNeisExcel([file],2026)).rows;
    assert.deepEqual([r.start,r.hours],["2026-03-04",1.5]);
  }
});

test("세로 병합한 학년과 반은 선택한 다른 학급을 덮지 않고, 출력 시각은 인정시간 검사에서 제외한다",async()=>{
  const {utils,write}=await import("xlsx");
  for (const bookType of ["xlsx","xls"]) {
    const wb=utils.book_new();
    const cover=utils.aoa_to_sheet([["작성 시각",(12*3600+7)/86400]]);
    cover.B1.z="hh:mm:ss";
    utils.book_append_sheet(wb,cover,"표지");
    const ws=utils.aoa_to_sheet([["학년","반",...header,"출력 시각"],[2,"03반",...a,0.56789],["","",...b]],{origin:"C3"});
    ws.L4.z="hh:mm:ss";
    ws["!merges"]=["C4:C5","D4:D5"].map(range=>utils.decode_range(range));
    utils.book_append_sheet(wb,ws,"나이스");
    const file={name:"누가기록."+bookType,arrayBuffer:async()=>write(wb,{type:"array",bookType})};
    const read=()=>openNeisExcel([file],2027,{grade:1,cls:4});
    assert.deepEqual((await read()).rows.map(r=>[r.grade,r.cls,r.no,r.hours]),[[2,3,1,2.75],[2,3,2,1]]);
    ws.K4={t:"n",v:0.56789,z:"[h]:mm:ss"};
    await assert.rejects(read(),/분 단위/);
    ws.K4={t:"n",v:1};
    ws["!merges"]=[];
    await assert.rejects(read(),/학급|학년/);
  }
});
