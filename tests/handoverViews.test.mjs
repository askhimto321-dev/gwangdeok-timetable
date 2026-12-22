import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTask, schoolYearOf } from '../src/handover.js';
import { findSteps, stepPeriods, stepsForPerson } from '../src/handoverBoard.js';

const {steps} = normalizeTask({steps:[
  {id:'a',month:5,when:'2주',who:'p',done:true,doneYear:schoolYearOf(),files:[{fileName:'이동 안내.pdf'}]},
  {id:'b',month:5,when:'1주',who:'q',result:'인원 확인',caution:'우천 시 변경'},
  {id:'c',month:5,when:'2주',who:'all',done:true,doneYear:schoolYearOf()-1},
  {id:'d',month:0,who:''}, {id:'e',month:1,who:'former'}, {id:'f',month:3,who:'p'},
]});
const ids = rows => rows.map(r=>r.id).join('');
test('화면용 정렬은 학년도와 주차 기준, 미정은 끝으로 보내고 원본 순서는 유지',()=>{
  const rows = findSteps(steps);
  assert.equal(ids(rows),'fbaced');
  assert.equal(ids(steps),'abcdef');
  const group = stepPeriods(rows).find(g=>g.label==='5월 2주');
  assert.equal(ids(group.steps),'ac');
  assert.equal(ids(findSteps(steps,{pending:true})),'fbced');
});
test('담당자로 거르면 함께 하는 단계도 보인다',()=>{
  assert.equal(ids(findSteps(stepsForPerson(steps,'q'))),'bc');
  assert.equal(ids(findSteps(stepsForPerson(steps,'p'))),'fac');
});
test('제목 이외 자료명과 완료 기준, 유의사항 및 담당자 검색',()=>{
  for (const [query,expected] of [['이동안내','a'],['인원확인','b'],['우천 시','b'],['선생님','fa']]) {
    assert.equal(ids(findSteps(steps,{query,whoLabel:id=>id==='p'?'첫 선생님':''})),expected);
  }
});
