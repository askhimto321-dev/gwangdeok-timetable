import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTask, schoolYearOf } from '../src/handover.js';
import { findSteps, stepPeriods, stepLanes, stepsForPerson } from '../src/handoverBoard.js';

const {steps} = normalizeTask({steps:[
  {id:'a',month:5,when:'2주',who:'p',done:true,doneYear:schoolYearOf(),files:[{fileName:'이동 안내.pdf'}]},
  {id:'b',month:5,when:'1주',who:'q',result:'인원 확인',caution:'우천 시 변경'},
  {id:'c',month:5,when:'2주',who:'all',done:true,doneYear:schoolYearOf()-1},
  {id:'d',month:0,who:''}, {id:'e',month:1,who:'former'}, {id:'f',month:3,who:'p'},
]});
const ids = rows => rows.map(r=>r.id).join('');
const people = [{id:'p',label:'담당 1'},{id:'q',label:'담당 2'}];
test('화면용 정렬은 학년도와 주차 기준, 미정은 끝으로 보내고 원본 순서는 유지',()=>{
  const rows = findSteps(steps);
  assert.equal(ids(rows),'fbaced');
  assert.equal(ids(steps),'abcdef');
  const group = stepPeriods(rows).find(g=>g.label==='5월 2주');
  assert.equal(ids(group.steps),'ac');
  assert.equal(ids(findSteps(steps,{pending:true})),'fbced');
});
test('담당자 보드에서 공동·미정·이전 담당 단계도 한 번씩만 표시',()=>{
  const lanes=stepLanes(steps,people);
  assert.equal(lanes.length,5);
  assert.equal(lanes.flatMap(g=>g.steps).length,steps.length);
  assert.equal(new Set(lanes.flatMap(g=>g.steps)).size,steps.length);
  assert.equal(ids(stepLanes(stepsForPerson(steps,'q'),people,'','q').flatMap(g=>g.steps)),'bc');
  assert.equal(stepLanes([steps[3]],[],'단독 담당')[0].label,'단독 담당');
});
test('제목 이외 자료명과 완료 기준, 유의사항 및 담당자 검색',()=>{
  for (const [query,expected] of [['이동안내','a'],['인원확인','b'],['우천 시','b'],['선생님','fa']]) {
    assert.equal(ids(findSteps(steps,{query,whoLabel:id=>id==='p'?'첫 선생님':''})),expected);
  }
});
