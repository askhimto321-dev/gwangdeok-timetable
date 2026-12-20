import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTask } from '../src/handover.js';
import { handoverUpdate, createTaskEditor } from '../src/handoverEdit.js';
import { cancelAssignment, markAssigned, saveAssignment } from '../src/plannerEdit.js';
import { createAdmissionSync, addConsultation, changeFavorite, newConsultationId, removeConsultation } from '../src/admissionEdits.js';

const original = { id: 'x', title: '기존', from: { owner: 'sender' }, to: ['a','b','c'], doneBy: {} };

test('발신자의 이전 화면에서 일정을 저장해도 수신자별 완료는 그대로다', () => {
  let list = [original];
  for (const id of original.to) list = markAssigned(list, id, original, id);
  list = markAssigned(list, 'a', original, 'again');
  const [updated] = saveAssignment(list, original, { ...original, title: '수정' }, 'sender');
  assert.equal(updated.title, '수정');
  assert.deepEqual(updated.doneBy, { a:'a', b:'b', c:'c' });
  assert.deepEqual(markAssigned([updated], 'b', {id:'x',done:true})[0].doneBy, {a:'a',c:'c'});
  assert.deepEqual(original.doneBy, {});
});

test('다른 발신자, 변경되거나 취소된 일정은 오래된 내용으로 덮거나 되살리지 않는다', () => {
  const updated = { ...original, title: '수정' };
  assert.throws(() => saveAssignment([original], original, updated, 'a'));
  assert.throws(() => saveAssignment([], original, updated, 'sender'));
  assert.throws(() => saveAssignment([updated], original, {...original, title: '다른 수정'}, 'sender'));
  assert.throws(() => cancelAssignment([updated], original, 'sender'));
  assert.throws(() => cancelAssignment([original], original, 'a'));
  assert.deepEqual(cancelAssignment([original], original, 'sender'), []);
});

test('인수인계는 서로 다른 항목과 타임라인 변경, 코멘트를 함께 보존한다', () => {
  const task = normalizeTask({steps: [{id:'one'}, {id:'two'}]});
  const local = {...task, summary:'요약', steps:[{...task.steps[0], title:'제목'}, task.steps[1]]};
  const remote = {...task, must:'필수', comments:[{text:'댓글'}], steps:[task.steps[0], {...task.steps[1], detail:'내용'}]};
  const {merged, conflicts} = handoverUpdate(task, local, remote);
  assert.equal(conflicts, null);
  assert.equal(merged.summary, '요약');
  assert.equal(merged.must, '필수');
  assert.deepEqual(merged.comments, remote.comments);
  assert.equal(merged.steps[0].title, '제목');
  assert.equal(merged.steps[1].detail, '내용');
});

function makeEditor(write) {
  let view;
  const editor = createTaskEditor({initial:normalizeTask({}),write,onSaved(){},onError(){}});
  editor.subscribe(value => {view = value});
  return {...editor, view: () => view};
}

test('인수인계 저장 대기 중 추가한 입력은 다음 저장에 포함된다', async () => {
  let stored = normalizeTask({});
  const writes = [];
  const editor = makeEditor(async fn => {
    await Promise.resolve();
    stored = fn(stored);
    writes.push(stored.summary);
    return stored;
  });
  editor.edit(v => ({ ...v, summary:'처음' }));
  const saving = editor.save();
  editor.edit(v => ({ ...v, summary:'추가' }));
  assert.equal(editor.save(), saving);
  assert.equal(await saving, true);
  assert.deepEqual(writes, ['처음','추가']);
  assert.equal(editor.view().task.summary, '추가');
  assert.equal(editor.dirty(), false);
});

test('인수인계 동일 항목 충돌은 선택 전까지 저장을 멈추고 선택 이후 변경도 재확인한다', async () => {
  let stored = normalizeTask({summary:'상대'});
  const editor = makeEditor(async fn => (stored = fn(stored)));
  editor.edit(v => ({...v, summary:'나', must:'중요'}));
  assert.equal(await editor.save(), false);
  assert.equal(editor.view().conflicts.summary, '상대');
  assert.equal(editor.view().task.summary, '나');
  assert.equal(stored.summary, '상대');
  editor.resolve('summary', true);
  stored = {...stored, summary:'상대2'};
  assert.equal(await editor.save(), false);
  editor.resolve('summary', false);
  assert.equal(await editor.save(), true);
  assert.equal(stored.summary, '상대2');
  assert.equal(stored.must, '중요');
});

test('인수인계 저장 실패 후 재시도까지 작성한 내용이 남는다', async () => {
  let online = false;
  const editor = makeEditor(async fn => online ? fn(normalizeTask({})) : null);
  editor.edit(v => ({...v, changes:'초안'}));
  assert.equal(await editor.save(), false);
  assert.equal(editor.dirty(), true);
  online = true;
  assert.equal(await editor.save(), true);
  assert.equal(editor.view().task.changes, '초안');
});

test('같은 시각의 상담 기록은 별도 식별자를 갖고 같은 요청의 재시도는 중복 저장되지 않는다', t => {
  t.mock.method(Date, 'now', () => 123);
  const a = {id:newConsultationId(), text:'내용1'};
  const b = {id:newConsultationId(), text:'내용2'};
  assert.notEqual(a.id,b.id);
  const all = addConsultation(addConsultation({},'s',a),'s',b);
  assert.equal(addConsultation(all, 's', a), all);
  assert.throws(() => addConsultation(all, 's', {...a,text:'다른 기록'}));
  assert.deepEqual(all.s, [b,a]);
});

test('과거에 겹친 상담 ID는 본문까지 대조해 한 건만 지우고 사용 중인 첨부는 남긴다', () => {
  const a = {id:'same',text:'A',attachments:[{path:'common'},{path:'a'}]};
  const b = {id:'same',text:'B',attachments:[{path:'common'}]};
  const { next, unused } = removeConsultation({s:[a,b]},'s',{...a});
  assert.deepEqual(next.s,[b]);
  assert.deepEqual(unused,['a']);
  assert.throws(() => removeConsultation({s:[a,a]},'s',a));
  assert.throws(() => removeConsultation(next,'s',a));
});

test('같은 관심 대학을 추가한 경우 첫 등록 정보를 유지하고 재등록한 항목의 삭제를 막는다', () => {
  const a = {id:'x', addedAt:1}, b = {id:'x', addedAt:2};
  const key = v => v.id;
  const first = changeFavorite({},'s',a,[],key);
  assert.equal(changeFavorite(first,'s',b,[],key), first);
  assert.throws(() => changeFavorite({s:[b]},'s',a,[a],key));
  assert.deepEqual(changeFavorite({s:[a,{id:'y'}]},'s',a,[a],key).s,[{id:'y'}]);
});

test('구독이 없는 학생이 두 대학을 빠르게 담아도 두 응답 모두 화면에 반영된다', async () => {
  const sync = createAdmissionSync();
  let server = {}, screen = {};
  const pick = async id => {
    const result = await sync.save({admissionFavorites:true}, async () => {
      server = changeFavorite(server,'s',{id},[],v => v.id);
      const saved = {admissionFavorites:server};
      if (id === 'a') await new Promise(resolve => setTimeout(resolve, 10));
      return {failed:null, saved};
    });
    screen = {...screen, ...result.saved};
  };
  await Promise.all([pick('a'),pick('b')]);
  assert.deepEqual(server.s, [{id:'a'},{id:'b'}]);
  assert.deepEqual(screen.admissionFavorites, server);
});

test('구독으로 받은 새 값은 뒤늦게 도착한 이전 저장 응답으로 덮지 않는다', async () => {
  const sync = createAdmissionSync();
  const result = await sync.save({admissionCounseling:true}, async () => {
    sync.observed('admissionCounseling');
    return {saved:{admissionCounseling:{s:[]},other:true}};
  });
  assert.deepEqual(result.saved,{other:true});
});
