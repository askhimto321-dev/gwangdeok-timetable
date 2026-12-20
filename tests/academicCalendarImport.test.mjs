import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCalendarDraft, parseCalendarRows, normalizeCalendarDate, semesterStartsFromEvents } from '../src/academicCalendarImport.js';

test('날짜 형식', () => {
  assert.equal(normalizeCalendarDate('2026-03-03'), '2026-03-03');
  assert.equal(normalizeCalendarDate('2026.4.21'), '2026-04-21');
  assert.equal(normalizeCalendarDate('2026년 10월 12일'), '2026-10-12');
  assert.equal(normalizeCalendarDate(46084), '2026-03-03');
  assert.equal(normalizeCalendarDate('2026-02-30'), '');
});
test('머리글 찾기·종료일·오류 행', () => {
  const { events, errors } = parseCalendarRows([['2026학년도 학사일정'], ['날짜', '종료일', '일정', '구분'], ['2026-04-21', '2026-04-23', '1학기 1차 정기시험', '시험'], ['2026-03-03', '', '입학식/개학식', '행사'], ['', '', '', ''], ['3월', '', '잘못된 행', '']]);
  assert.equal(events.length, 2); assert.equal(events[0].date, '2026-03-03'); assert.equal(events[1].endDate, '2026-04-23'); assert.equal(events[1].kind, '시험');
  assert.equal(errors.length, 1);
});
test('개학일 추정', () => {
  assert.deepEqual(semesterStartsFromEvents([{ date: '2026-03-03', label: '입학식/개학식' }, { date: '2026-08-13', label: '2학기 개학식' }]), { sem1Start: '2026-03-03', sem2Start: '2026-08-13' });
});
test('머리글 없으면 오류', () => { assert.equal(parseCalendarRows([['a', 'b']]).errors.length, 1); });
test('한국 시간대 엑셀 날짜 하루 당김 보정', () => {
  // 2026-10-12 자정이 옛 표준시 보정으로 전날 23:59:08이 된 값
  const shifted = new Date(new Date(2026, 9, 12).getTime() - 52 * 1000);
  assert.equal(normalizeCalendarDate(shifted), '2026-10-12');
  assert.equal(normalizeCalendarDate(new Date(2026, 9, 12)), '2026-10-12');
  assert.equal(normalizeCalendarDate(46307), '2026-10-12');
});

test("학사일정 가져오기는 초안과 같은 날 별도 행사를 보존하고 재가져오기에도 식별자가 겹치지 않는다", () => {
  const draft = {id:"draft", date:"", label:"일자 협의 중"};
  const saved = {id:"ev-2027-04-01-0", date:"2027-04-01", label:"행사"};
  const old = {id:"plan", date:"2027-04-01", label:"연수"};
  const current = [draft, saved, old];
  const {events} = parseCalendarRows([["일정","날짜","종료일"], ["체험","2027.4.1",""], ["연수","2027.4.1","2027.4.2"]]);
  const merged = mergeCalendarDraft(current, events);
  assert.equal(new Set(merged.map(item => item.id)).size, 4);
  assert.deepEqual(merged, [draft, saved, {...events[0], id:"ev-2027-04-01-0-1"}, {...events[1], id:old.id}]);
  assert.deepEqual(mergeCalendarDraft(merged,events), merged);
  assert.deepEqual(current, [draft,saved,old]);
  assert.equal(old.endDate, undefined);
});
