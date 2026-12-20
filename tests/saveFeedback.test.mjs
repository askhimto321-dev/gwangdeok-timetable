import {test} from "node:test";
import assert from "node:assert/strict";
import {saveFeedback,feedbackLabel} from "../src/saveFeedback.js";
const send=(map,key,state,requestId)=>saveFeedback(map,{key,state,requestId});
test("한 문서 실패를 다른 문서 성공이나 늦은 이전 응답으로 지우지 않는다",()=>{
 let m=new Map();
 for(const args of [["a","start",1],["b","start",2],["a","start",3],["a","error",3],["b","ok",2],["a","ok",1]])m=send(m,...args);
 assert.equal(feedbackLabel(m),"저장 실패");
 m=send(m,"a","start",4);
 assert.equal(feedbackLabel(m),"저장 실패");
 assert.equal(feedbackLabel(send(m,"a","ok",4)),"");
});
test("두 문서 중 성공한 재시도만 해제하고 생기부는 자체 상태를 쓴다",()=>{
 let m=new Map();
 for(const k of ["a","b","kd_rec_hr_v1:2026:2-1","kd_y2027__kd_rec_sj_v1:2027:a"])m=send(m,k,"error");
 assert.equal(feedbackLabel(m),"저장 실패 2건");
 m=send(send(m,"a","start",4),"a","ok",4);
 assert.equal(feedbackLabel(m),"저장 실패");
 assert.equal(feedbackLabel(send(new Map(),"abc","start",1)),"저장 중…");
});
