import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { transform } from "esbuild";
import React from "react";
import * as school from "../src/schoolYear.js";
import * as mock from "../src/mockImport.js";
import { saveShared } from "../src/sharedSave.js";

// 파일과 목록은 서로 다른 저장소에 있다. 실제 화면의 업로드·ZIP·삭제 함수를 모의 저장소에서 실행한다.
const source = await readFile(new URL("../src/Grades.jsx",import.meta.url),"utf8");
const {code} = await transform(source.replace("  const accept = documentType", "  return {handleUpload,uploadBatch,removeDoc}; const accept = documentType")
    + "\nexport {AdmissionPdfManager}", {loader:"jsx",format:"cjs"});
const common = {id:"old", targetGrade:2, university:"가상대학교", documentType:"guide", year:"2028",
  fileName:"가상대학교.pdf", url:"https://example.invalid/file", storagePath:"admission-guides/mock.pdf",storageBucket:"mock"};
const docsKey = "kd_grades_admission_docs";
function fixture({list=[], displayed=list, ack=true, after, removed={ok:true}, readError=false}={}) {
  const events=[], notices=[], errors=[];
  const file = {name:"2028학년도 가상대학교 모집요강.pdf"};
  const batch=[{...common,id:"zip",file,fileName:file.name}];
  const records=new Map([[docsKey,list]]);
  const module={exports:{}};
  const imports={
    react:{...React,useEffect(){},useCallback:fn=>fn,useState:v=>[v===null ? batch : v,next=>{
      if (Array.isArray(next)) for (const row of next) if (row.error) errors.push(row.error);
    }],useRef:v=>({current:v})},
    "./storage.js":{
      diagnoseAdmissionFileBackends:async()=>({ok:true}),
      uploadAdmissionDocument:async()=>({path:"admission-guides/new.pdf",fileName:file.name,url:"https://example.invalid/new"}),
      deleteAdmissionPdf:async(id,bucket)=>{events.push(["delete",id,bucket]);return removed;},
      readStorage:async key=>{events.push(["read",key]);if(readError)throw new Error("read");return records.get(key);},
    },
    "./schoolYear.js":school, "./mockImport.js":mock,
  };
  runInNewContext(code,{module,require:key=>imports[key]||{},window:{confirm:()=>true},performance,setInterval,clearInterval});
  const persistGrades=async patch=>{
    events.push(["save"]);
    const {failed}=await saveShared({specs:{},base:{admissionDocs:displayed},patch,byGrade:[["admissionDocs",docsKey]],
      updateGroup:async changes=>{
        const group=new Map(records);
        const values=changes.map(c=>c.updater(group.get(c.key),group));
        changes.forEach((c,i)=>records.set(c.key,values[i]));
        events.push(["commit"]);
        return {ok:true,values};
      }});
    if(failed)return false;
    after?.(records);
    if(ack==="throw")throw new Error("연결 끊김");
    return ack;
  };
  const ui=module.exports.AdmissionPdfManager({gdb:{admissionDocs:displayed},persistGrades,showToast:msg=>notices.push(msg)});
  return {events,notices,errors,docs:()=>records.get(docsKey),upload:()=>ui.handleUpload([file]),zip:ui.uploadBatch,remove:()=>ui.removeDoc(displayed[0])};
}

test("개별·ZIP 등록에서 목록 저장 후 응답만 사라져도 원본 파일을 남긴다",async()=>{
  for(const kind of ["upload","zip"]) for(const ack of [false,"throw"]) {
    const state=fixture({ack});
    await state[kind]();
    assert.equal(state.docs().length,1);
    assert.equal(state.docs()[0].storagePath,"admission-guides/new.pdf");
    assert.deepEqual(state.events.map(e=>e[0]),["save","commit"]);
    assert.match(state.errors.join(" "),/원본.*새로고침/);
  }
});

test("삭제는 목록 반영을 확인한 뒤 원본을 지우고, 응답이 없으면 원본을 남긴다",async()=>{
  for(const ack of [false,"throw",true]) {
    const state=fixture({list:[common],ack});
    await state.remove();
    assert.equal(state.docs().length,0);
    assert.equal(state.events[0][0],"save");
    const deleted=state.events.filter(e=>e[0]==="delete");
    if(ack===true) assert.deepEqual(deleted,[["delete",common.storagePath,common.storageBucket]]);
    else {
      assert.equal(deleted.length,0);
      assert.match(state.notices.at(-1),/원본.*새로고침/);
    }
  }
});

test("개별·ZIP 등록 도중 같은 자료가 먼저 저장돼도 기존 연결을 밀어내지 않는다",async()=>{
  for(const kind of ["upload","zip"]) {
    const success=fixture();
    await success[kind]();
    const winner={...success.docs()[0],id:"winner",storagePath:"admission-guides/winner.pdf"};
    const state=fixture({list:[winner],displayed:[]});
    await state[kind]();
    assert.deepEqual(state.docs(),[winner]);
    assert.deepEqual(state.events,[["save"]]);
    assert.match(state.errors.join(" "),/먼저 등록/);
  }
});

test("삭제 직전에 변경된 대상·사라진 대상·중복 ID는 건드리지 않는다",async()=>{
  for(const list of [[],[common,common],[{...common,storagePath:"replacement"}],[{...common,updatedAt:"new"}]]) {
    const state=fixture({list,displayed:[common]});
    await state.remove();
    assert.deepEqual(state.events,[["save"]]);
    assert.deepEqual(state.docs(),list);
    assert.match(state.notices.at(-1),/원본.*새로고침/);
  }
});

test("다른 학년의 같은 파일·저장 직후 복원된 목록·읽기 실패 시 원본 파일을 남긴다",async()=>{
  const shared={...common,id:"other",url:"",targetGrade:1};
  const alias={...shared,storagePath:"",url:common.url+"?token=next"};
  for(const config of [
    {list:[common,shared]}, {list:[common,alias]},
    {after:records=>records.set(docsKey,[common])},
    {after:records=>records.set(docsKey+"_grade_1",[shared])},
    {readError:true}, {after:records=>records.delete(docsKey+"_grade_2")},
  ]) {
    const state=fixture({list:[common],...config});
    await state.remove();
    assert.equal(state.events[1][0],"commit");
    assert.ok(!state.events.some(e=>e[0]==="delete"));
    assert.match(state.notices.at(-1),/원본 파일/);
  }
});

test("분할 첨부 삭제 실패와 목록 저장 실패를 구분하고 다른 교사의 신규 항목을 남긴다",async()=>{
  const target={...common,dataKey:"kd_admission_document_synthetic",storagePath:"",storageBucket:"",url:""};
  const added={...common,id:"added",university:"새 대학"};
  const state=fixture({list:[target,added],displayed:[target],removed:{ok:false}});
  await state.remove();
  assert.deepEqual(state.events.at(-1),["delete",target.dataKey,""]);
  assert.equal(state.docs().length,1);
  assert.equal(state.docs()[0].id,"added");
  assert.match(state.notices.at(-1),/목록에서 제거.*삭제 여부/);
});
