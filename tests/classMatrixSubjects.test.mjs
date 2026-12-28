import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixSubjectWindow } from '../src/classMatrixSubjects.js';

test('유효 폭 안에서 과목 묶음을 나누고 마지막까지 모든 과목을 한 번씩 보여 준다',()=>{
  for (const width of [214,270,320,351,415,416,760,984,1196,1440,1920]) {
    for (const count of [0,1,4,19,23,47]) {
      const window=matrixSubjectWindow(width,count);
      const subjects=[];
      for(let page=0;page<window.pages;page++){
        const group=matrixSubjectWindow(width,count,page*window.size);
        assert.equal(group.page,page);
        assert.ok(group.end-group.start<=Math.max(1,Math.floor((width-(group.compact?172:336)-1)/76)));
        for(let col=group.start;col<group.end;col++)subjects.push(col);
      }
      assert.deepEqual(subjects,Array.from({length:count},(_,i)=>i));
    }
  }
});

test('폭이 바뀌어도 선택한 과목은 남고 검색으로 사라지면 첫 묶음으로 돌아온다',()=>{
  const wide=matrixSubjectWindow(1300,19,17);
  assert.deepEqual([wide.pages,wide.start,wide.end],[2,10,19]);
  const narrow=matrixSubjectWindow(344,19,wide.start);
  assert.ok(narrow.compact && narrow.start<=wide.start && narrow.end>wide.start);
  assert.equal(matrixSubjectWindow(740,19,-1).page,0);
  assert.equal(matrixSubjectWindow(1900,19,17).pages,1);
  assert.equal(matrixSubjectWindow(880,0,9).end,0);
});
