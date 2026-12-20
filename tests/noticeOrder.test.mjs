import test from 'node:test';
import assert from 'node:assert/strict';
import { sortNotices, schoolNoticeKind } from '../src/noticeOrder.js';

test('긴급 공지와 예방지도 요청을 먼저 정렬하고 같은 종류는 원래 순서를 유지한다', () => {
  const items = ['updates','school','placement','mock','grade','school','urgent','planner','prevention'].map((kind, order) => ({kind,order}));
  const sorted = sortNotices([...items].reverse());
  assert.deepEqual(sorted.map(v=>v.order), [6,8,1,5,4,7,2,3,0]);
  assert.equal(items[0].kind, 'updates');
});
test('제목 첫머리의 긴급 표지와 명시된 긴급 여부만 인식한다', () => {
  for(const title of ['[긴급] 휴업', '긴급 공지', ' (긴급) 일정 변경', '【긴급】변경', '긴급']) assert.equal(schoolNoticeKind({title}), 'urgent');
  for(const title of ['긴급연락망', '대응 훈련 (긴급)', '']) assert.equal(schoolNoticeKind({title}), 'school');
  assert.equal(schoolNoticeKind({urgent:true}), 'urgent');
});
