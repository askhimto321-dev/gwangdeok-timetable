import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { currentStudentAccount, currentStudentAccounts, placeStudent, visibleAccounts } from "../src/studentAccountYear.js";
import { candidates, checkLoginAll, findAccount, HASHED_PW } from "../netlify/lib/authCore.mjs";
import { authOptions, issueLogin } from "../netlify/lib/kdServer.mjs";
import { checkStudentAccountChanges } from "../netlify/functions/auth-accounts.mjs";
import { publicAccounts } from "../netlify/lib/accountsCore.mjs";

const id = "20101";
const old = { id, name:"예시 A", grade:2, entryYear:2025 };
const fresh = { id, name:"예시 B", grade:2, entryYear:2026 };
const legacy = { id:"20102" };

test("학번·입학연도를 기준으로 학년도별 계정을 표시하고 구계정과 원본 권한을 보존한다", () => {
  const staff = { id:"staff", adminPermissions:["test"] };
  const accounts = {teacher:[staff], students:[old,legacy], monitors:[fresh]};
  const before = structuredClone(accounts);
  assert.deepEqual(visibleAccounts(accounts,2026), {teacher:[staff],students:[old,legacy],monitors:[]});
  assert.deepEqual(visibleAccounts(accounts,2027), {teacher:[staff],students:[],monitors:[fresh]});
  assert.deepEqual(visibleAccounts(accounts,2028), {teacher:[staff],students:[],monitors:[]});
  assert.deepEqual(accounts,before);
  assert.deepEqual(currentStudentAccounts([old,fresh],2027),[]);
  assert.deepEqual(currentStudentAccounts([old,{...fresh,id:Number(id)}],2026),[]);
  for (const invalid of [{...fresh,grade:1},{...fresh,entryYear:" "},{...fresh,id:"abc"},legacy,null]) {
    assert.equal(currentStudentAccount(invalid,2027),false);
  }
});

test("명단에 다른 학생이나 다른 학년을 끼워 넣거나 동시 수정된 반·번호를 덮어쓰지 않는다", () => {
  const scope = "2-sem1";
  const entry = { name:fresh.name, class:1, number:1, retained:3 };
  const all = { [scope]:{[id]:entry}, "1-sem1":{} };
  const clone = structuredClone(all);
  const save = (account, expected=entry, key=scope) => placeStudent(all,key,account,expected,3,4,2027);
  assert.throws(()=>save(old));
  assert.throws(()=>save(fresh,entry,"1-sem1"));
  assert.throws(()=>save({...fresh,name:old.name}));
  assert.throws(()=>save(fresh,{...entry,class:2}));
  assert.throws(()=>save(fresh,{...entry,number:2}));
  assert.throws(()=>save(fresh,null));
  assert.throws(()=>placeStudent({},scope,fresh,entry,3,4,2027));
  assert.deepEqual(save(fresh), { ...all, [scope]:{[id]:{...entry,class:3,number:4}} });
  assert.deepEqual(all,clone);
});

test("입학연도가 맞지 않는 학생이나 교과부장은 비밀번호·간편 로그인·겸임 후보에서 제외한다", async () => {
  const pw = randomUUID();
  const accounts = { students:[{...old,pw}],monitors:[{...old,pw}],teacher:[{id,pw}] };
  for (const workYear of [2026,2027,2028]) {
    const roles = workYear===2026 ? ["teacher","monitors","students"] : ["teacher"];
    assert.deepEqual(candidates(accounts,id,{workYear}).map(r=>r.kind),roles);
    assert.deepEqual((await checkLoginAll(accounts,id,pw,()=>null,{workYear})).map(r=>r.kind),roles);
    for (const kind of ["students","monitors"]) assert.equal(!!findAccount(accounts,kind,id,{workYear}),workYear===2026);
  }
});

test("한국 시각 3월 1일 자정 이후 기존 학생 계정으로 새 세션 발급을 차단한다", async t => {
  const was = process.env.STUDENT_LOGIN_OPEN;
  process.env.STUDENT_LOGIN_OPEN="1";
  t.after(()=>{if (was===undefined) delete process.env.STUDENT_LOGIN_OPEN; else process.env.STUDENT_LOGIN_OPEN=was;});
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2027-02-28T14:59:59.999Z")});
  const accounts = { students:[old] };
  assert.ok(findAccount(accounts,"students",id,authOptions()));
  t.mock.timers.tick(1);
  assert.equal(findAccount(accounts,"students",id,authOptions()),null);
  await assert.rejects(issueLogin("students",id,[],accounts),{status:401});
});

test("서버는 구계정의 학번 재사용·초기화·삭제를 거절하고 같은 목록에서 현 학년도 계정 변경은 허용한다", () => {
  for (const kind of ["students","monitors"]) {
    const who = {kind:kind==="students" ? "admin" : "teacher"};
    const current = {...fresh,id:"20103",pw:HASHED_PW};
    const accounts = { [kind]:[{...old,pw:randomUUID()},current] };
    const shown = publicAccounts(accounts);
    const check = rows=>checkStudentAccountChanges(who,accounts,{[kind]:rows},2027);
    const inactive = shown[kind][0];
    assert.doesNotThrow(()=>check([inactive,{...current,class:2,pw:randomUUID()}]));
    assert.doesNotThrow(()=>check([inactive,current,{...fresh,id:"20104"}]));
    for(const rows of [[current],[fresh,current],[inactive,fresh,current],[{...inactive,pw:randomUUID()},current],[inactive,current,legacy]]) {
      assert.throws(()=>check(rows),{status:409});
    }
  }
});
