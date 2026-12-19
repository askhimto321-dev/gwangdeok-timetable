import assert from "node:assert/strict";
import test from "node:test";
import { HttpError } from "../netlify/lib/kdServer.mjs";
import { yearLinksHandler } from "../netlify/functions/student-year-links.mjs";
import { archiveHandler } from "../netlify/functions/school-year.mjs";
import { getExistingPair } from "../netlify/lib/studentYearLinks.mjs";
import { chunkId } from "../netlify/lib/snapshot.mjs";

const boundary = new Date("2027-02-28T15:00:00.000Z");
const previous = { "1-sem2": { 10101: { name: "모의 가" }, 10102: { name: "모의 나" }, 10103: { name: "모의 가" } } };
const current = { "2-sem1": { 20101: { name: "모의 가" }, 20102: { name: "모의 나" }, 20103: { name: "모의 가" } } };
const rosterKey = "kd_y2027__kd_roster";
const linksKey = "kd_student_year_links/2027";
const pairs = [[10101, 20101]];
const other = [[10102, 20102]];
const request = (body, method = "POST") => new Request("https://example.invalid/api/school-year/links", {
  method, body: method === "POST" ? JSON.stringify({ session: "demo", year: 2027, ...body }) : undefined,
});

function fixture(overrides = {}) {
  const docs = new Map();
  let version = 0;
  const put = (id, value) => docs.set(id, { value, version: ++version });
  const get = id => {
    const entry = docs.get(id);
    return { id: id.split("/").at(-1), exists: !!entry, data: () => entry?.value,
      updateTime: { seconds: 0, nanoseconds: entry?.version, isEqual(other) { return this.nanoseconds === other.nanoseconds; } } };
  };
  put("kd_timetable_kv/" + rosterKey, current);
  const db = {
    getAll: (...refs) => Promise.all(refs.reverse().map(ref => ref.get())),
    collection: name => ({ doc(id) {
      const path = name + "/" + id;
      return { id, path, get: async () => get(path) };
    } }),
    runTransaction: fn => fn({
      get: ref => ref.get(), getAll: db.getAll, set(ref, value) { assert.match(ref.path, /^kd_student_year_links\/(?:copy-)?202[78]$/); put(ref.path, structuredClone(value)); },
    }),
  };
  const raw = Buffer.from(JSON.stringify(previous));
  const split = raw.indexOf("모의") + 1;
  const parts = [raw.subarray(0, split), raw.subarray(split)];
  const handler = yearLinksHandler({
    clock: () => boundary, store: () => ({ db }), getKey: () => Buffer.alloc(32),
    authenticate: async id => {
      if (!id) throw new HttpError(401, "세션 만료");
      return { kind: "teacher", id, extras: id === "staff" ? [] : [{ kind: "admin", id }] };
    },
    readIndex: async (db, year) => {
      assert.equal(year, 2026);
      return [{ key: "kd_roster", byteLength: raw.length, chunks: parts.length }];
    },
    readPart: async (db, year, key, i) => {
      assert.equal(year, 2026);
      assert.equal(key, "kd_roster");
      return { data: parts[i].toString("base64"), chunks: parts.length };
    },
    readCurrent: async key => { assert.equal(key, rosterKey); return current; },
    ...overrides,
  });
  const call = async (data, status = 200) => {
    const reply = await handler(request(data));
    assert.equal(reply.status, status);
    assert.equal(reply.headers.get("cache-control"), "no-store");
    const result = await reply.json();
    const { confirm, ...summary } = result;
    assert.doesNotMatch(JSON.stringify(summary), /모의|10101|20101|sy2026-|비공개/);
    return result;
  };
  return { docs, call, put, handler, db };
}

test("2026학년도에는 명단을 조회하지 않으며 전환 시각·학년도·관리자 세션을 검증한다", async () => {
  let reads = 0;
  const store = () => { reads++; throw new Error("읽기 금지"); };
  const { call, handler } = fixture({ store });
  assert.equal((await handler(request({}, "GET"))).status, 405);
  await fixture({ store, clock: () => new Date(+boundary - 1) }).call({ year: 2026, op: "status" }, 409);
  await call({ op: "status", year: 2028 }, 409);
  await call({ op: "status", session: null }, 401);
  await call({ op: "preview", session: "staff", kind: "admin", pairs }, 403);
  assert.equal(reads, 0);
});

test("상태·미리보기는 원본을 바꾸지 않고, 확인한 행만 연결하며, 응답에서 학번과 이름을 뺀다", async () => {
  const { docs, call } = fixture();
  assert.deepEqual(await call({ op: "status" }), { ok: true, count: 0, total: 0 });
  const preview = await call({ op: "preview", pairs });
  assert.match(preview.confirm, /^[a-f0-9]{64}$/);
  assert.equal(docs.has(linksKey), false);
  await call({ op: "save", pairs }, 409);
  await call({ op: "save", pairs, confirm: preview.confirm, session: "other" }, 409);
  await call({ op: "save", pairs: other, confirm: preview.confirm }, 409);
  assert.equal(docs.has(linksKey), false);
  const parallel = await call({ op: "preview", pairs: other });
  assert.deepEqual(await call({ op: "save", pairs, confirm: preview.confirm }), { ok: true, count: 1, total: 0 });
  await call({ op: "save", pairs, confirm: preview.confirm }, 409);
  await call({ op: "save", pairs: other, confirm: parallel.confirm }, 409);
  await call({ op: "preview", pairs: [[10101, 20103]] }, 409);
  await call({ op: "preview", pairs: [[10103, 20101]] }, 409);
  const next = await call({ op: "preview", pairs: other });
  assert.deepEqual(await call({ op: "save", pairs: other, confirm: next.confirm }), { ok: true, count: 1, total: 1 });
  assert.deepEqual(await call({ op: "status" }), { ok: true, count: 0, total: 2 });
  assert.deepEqual(JSON.parse(docs.get(linksKey).value.links), [
    { oldSid: "10101", newSid: "20101", studentId: "sy2026-10101" },
    { oldSid: "10102", newSid: "20102", studentId: "sy2026-10102" },
  ]);
  assert.equal(docs.get("kd_timetable_kv/" + rosterKey).version, 1);
});

test("다른 자료를 보낸 행, 손상된 확정본, 이전 명단 누락을 거절한다", async () => {
  const { docs, call } = fixture();
  await call({ op: "preview", pairs: [[10101, 20102]], currentRoster: previous }, 400);
  await call({ op: "preview", pairs: [...pairs, ...pairs] }, 400);
  await call({ op: "preview", pairs: [] }, 400);
  await call({ op: "write", pairs }, 400);
  assert.equal(docs.has(linksKey), false);
  for (const options of [
    { readIndex: async () => [] },
    { readPart: async () => ({ data: "", chunks: 2 }) },
    { readIndex: async () => { throw new Error("비공개 내용"); } },
  ]) {
    const broken = fixture(options);
    await broken.call({ op: "preview", pairs }, 409);
    assert.equal(broken.docs.has(linksKey), false);
  }
});

test("미리보기 이후 동일 내용으로 재등록하거나 명단을 읽는 도중 수정해도 저장을 거절한다", async () => {
  const { docs, call, put } = fixture();
  const { confirm } = await call({ op: "preview", pairs });
  put("kd_timetable_kv/" + rosterKey, current);
  await call({ op: "save", pairs, confirm }, 409);
  assert.equal(docs.has(linksKey), false);
  const changed = fixture({ readCurrent: async key => { changed.put("kd_timetable_kv/" + key, current); return current; } });
  await changed.call({ op: "preview", pairs }, 409);
});

test("2028학년도에는 2027학년도 확정 명단과 이전 연결표에서 학생 ID를 이어받는다", async () => {
  const raw = Buffer.from(JSON.stringify(current));
  const { docs, call, put, db } = fixture({
    clock: () => new Date("2028-02-29T15:00:00.000Z"),
    readIndex: async () => [{ key: rosterKey, chunks: 1, byteLength: raw.length }],
    readPart: async () => ({ data: raw.toString("base64"), chunks: 1 }),
    readCurrent: async () => ({ "3-sem1": { 30102: { name: "모의 가" } } }),
  });
  put(linksKey, { year: 2027, links: JSON.stringify([{ oldSid: "10101", newSid: "20101", studentId: "sy2026-10101" }]) });
  put("kd_timetable_kv/kd_y2028__kd_roster", {});
  const args = { year: 2028, pairs: [[20101, 30102]] };
  const { confirm } = await call({ ...args, op: "preview" });
  assert.match(confirm, /^[a-f0-9]{64}$/);
  await call({ ...args, op: "save", confirm });
  assert.deepEqual(await getExistingPair(db, 2028, "30102"), { oldSid: "20101", newSid: "30102", studentId: "sy2026-10101" });
  assert.equal(await getExistingPair(db, 2028, "30103"), null);
  assert.equal(await getExistingPair(db, 2028, "20101"), null);
  assert.equal(await getExistingPair(db, 2026, "20101"), null);
  assert.equal(docs.get(linksKey).version, 2);
  put(linksKey, { year: 2027, links: JSON.stringify([{ oldSid: "10101", newSid: "20101", studentId: "sy2026-10102" }]) });
  await assert.rejects(getExistingPair(db, 2027, "20101"));
});

test("두 명단 중 한쪽이 미리보기 뒤 바뀌면 연결 대상과 이름이 그대로여도 저장하지 않는다", async () => {
  for (const side of ["previous", "current"]) {
    let changed = false;
    const bytes = () => Buffer.from(JSON.stringify(changed && side === "previous"
      ? { ...previous, "1-sem1":previous["1-sem2"] } : previous));
    const { call, docs } = fixture({
      readCurrent: async () => changed && side === "current" ? { ...current, "2-sem2":current["2-sem1"] } : current,
      readIndex: async () => [{key:"kd_roster", chunks:1, byteLength:bytes().length}],
      readPart: async () => ({chunks:1, data:bytes().toString("base64")}),
    });
    const { confirm } = await call({op:"preview", pairs});
    changed = true;
    await call({op:"save", pairs, confirm},409);
    assert.equal(docs.has(linksKey), false);
  }
});

test("학년도 경계를 사이에 두고 연결을 확인한 경우와 저장 뒤 응답만 사라진 경우 모두 중복 쓰기를 막는다", async () => {
  let now = boundary;
  const first = fixture({ clock:()=>now, readCurrent: async () => {
    if (now !== boundary) now = new Date("2028-02-29T15:00:00.000Z");
    return current;
  } });
  const { confirm } = await first.call({op:"preview", pairs});
  now = new Date("2028-02-29T14:59:59.999Z");
  await first.call({op:"save", pairs, confirm},409);
  assert.equal(first.docs.has(linksKey),false);

  const { db, docs, call } = fixture();
  const ready = await call({op:"preview", pairs});
  const run = db.runTransaction;
  db.runTransaction = async fn => { await run(fn); throw new Error("응답 손실"); };
  const save = {op:"save", pairs, confirm:ready.confirm};
  await call(save,503);
  const committed = docs.get(linksKey);
  assert.equal(committed.value.count,1);
  db.runTransaction = run;
  await call(save,409);
  assert.equal((await call({op:"status"})).total,1);
  assert.equal(docs.get(linksKey),committed);
});

test("행이 빠졌거나 같은 수의 다른 행으로 바뀐 연결표를 조회·연장하지 않는다", async () => {
  const { db, put, call, docs } = fixture();
  const batch = [...pairs, ...other];
  const { confirm } = await call({op:"preview", pairs:batch});
  await call({op:"save", pairs:batch, confirm});
  const doc = docs.get(linksKey).value;
  const rows = JSON.parse(doc.links);
  for (const broken of [
    { ...doc, count:1 },
    { ...doc, links:JSON.stringify(rows.slice(0,1)) },
    { ...doc, links:JSON.stringify([{ ...rows[0], newSid:"20103" }, rows[1]]) },
  ]) {
    put(linksKey, broken);
    await assert.rejects(getExistingPair(db,2027,"20101"));
    await call({op:"status"},409);
    await call({op:"preview", pairs:[[10103,20103]]},409);
    assert.equal(docs.get(linksKey).value,broken);
  }
});

test("두 번 진급한 학생의 최초 ID가 직전 연결표와 다르면 조회하지 않는다", async () => {
  const { db, put } = fixture();
  put(linksKey,{year:2027, links:JSON.stringify([{oldSid:"10101",newSid:"20101",studentId:"sy2026-10101"}])});
  for (const studentId of ["sy2026-10103","sy2027-20101"]) {
    put("kd_student_year_links/2028",{year:2028, links:JSON.stringify([{oldSid:"20101",newSid:"30102",studentId}])});
    await assert.rejects(getExistingPair(db,2028,"30102"));
  }
});

test("현재 명단 조각이 유실되어도 나머지 JSON이 유효한 경우를 검출한다", async () => {
  const { put, call, docs } = fixture({ readCurrent:undefined });
  const scope = "kd_timetable_kv/" + rosterKey;
  const raw = JSON.stringify(current["2-sem1"]);
  const parts = ['{"2-sem1":'+raw, ',"2-sem2":'+raw, '}'];
  put(scope, { chunked:true, chunks:parts.length, batchId:"test", byteLength:Buffer.byteLength(parts.join("")) });
  const keyAt = index => "kd_timetable_kv/"+chunkId(rosterKey,"test",index);
  parts.forEach((text,index) => put(keyAt(index),{data:Buffer.from(text).toString("base64"), index, batchId:"test", key:rosterKey}));
  const { confirm } = await call({op:"preview", pairs});
  docs.delete(keyAt(1));
  assert.deepEqual(JSON.parse(parts[0]+parts[2]),current);
  await call({op:"save", pairs, confirm},503);
  await call({op:"preview", pairs},503);
  assert.equal(docs.has(linksKey),false);
});

test("확정본의 짧은 학기 표기·0점·한글 경계는 보존하고 손상된 학기나 불일치 정보로 부분 내신을 반환하지 않는다", async () => {
  const record = {name:"모의 가", class:1, number:1, subjects:[{subject:"수학",score:0,grade5:2}]};
  const row = {entryYear:2026,students:{"10101":record}};
  const data = {"1-1":row, "2026:1-2":row, "2025:1-2":{students:{"10101":{name:"비공개"}}}};
  const payload = {kd_roster:{"1-2":previous["1-sem2"]}, kd_grades_semesters:data};
  const bytes = key => Buffer.from(JSON.stringify(payload[key]));
  const api = {
    list:async()=>Object.keys(payload).map(key=>({key, byteLength:bytes(key).length, chunks:2})),
    part:async(db,year,key,i)=>{
      const raw=bytes(key), split=raw.indexOf("모의")+1;
      return {data:(i===0 ? raw.subarray(0,split):raw.subarray(split)).toString("base64"), chunks:2};
    },
    pair:async()=>({oldSid:"10101", newSid:"20101"}),
  };
  const {db, put} = fixture();
  put("kd_timetable_kv/"+rosterKey,{value:JSON.stringify({"2-1":current["2-sem1"]})});
  const handler=archiveHandler({clock:()=>boundary, authenticate:async()=>({kind:"admin",id:"mock"}), store:()=>({db}), api});
  const read = () => handler(request({op:"student",workYear:2027,year:2026,sid:"20101"}));
  const ok = await read();
  assert.equal(ok.status,200);
  assert.deepEqual((await ok.json()).subjects.map(r=>[r.term,r.subject,r.score,r.grade]),[
    ["1-1","수학","0","2"],["1-2","수학","0","2"],
  ]);
  for (const corrupted of [
    null, {...row,entryYear:2025}, {students:[]},
    ...[{name:"다른 이름"},{sid:"10102"},{class:2},{number:2},{entryYear:2025},{subjects:null},{subjects:[{}]}]
      .map(patch=>({students:{"10101":{...record,...patch}}})),
  ]) {
    data["2026:1-2"]=corrupted;
    const res = await read();
    assert.equal(res.status,409);
    assert.doesNotMatch(await res.text(),/모의|10101|20101|수학|subjects/);
  }
});

test("동명이인과 반 이동을 섞어 480명씩 20회 진급해도 누락·덮어쓰기·중복이 없다", async () => {
  const sid = (grade,i) => String(grade*10000 + (1+Math.floor(i/24))*100 + (i%24)+1);
  for (let trial=0;trial<20;trial++) {
    const old = {}, now = {}, list = [];
    for (const grade of [1,2]) {
      const before = old[grade+"-sem2"] = {}, after = now[(grade+1)+"-sem1"] = {};
      for (let i=0;i<240;i++) {
        const prev = sid(grade,i), next = sid(grade+1,(i*97+trial*13)%240);
        const name = "모의 "+(i%90);
        before[prev] = {name};
        after[next] = {name};
        list.push([prev,next]);
      }
    }
    const source = Buffer.from(JSON.stringify(old));
    const {put,call,docs} = fixture({
      readIndex:async()=>[{key:"kd_roster",chunks:1,byteLength:source.length}],
      readPart:async()=>({chunks:1,data:source.toString("base64")}),
      readCurrent:undefined,
    });
    const sourceKey = "kd_timetable_kv/"+rosterKey;
    put(sourceKey,{value:JSON.stringify(now)});
    const unchanged = docs.get(sourceKey);
    const first = list.slice(0,240), last = list.slice(240);
    const p1 = await call({op:"preview",pairs:first});
    const p2 = await call({op:"preview",pairs:last});
    await call({op:"save",pairs:first,confirm:p1.confirm});
    await call({op:"save",pairs:last,confirm:p2.confirm},409);
    await call({op:"preview",pairs:[...last,first[trial]]},409);
    assert.equal((await call({op:"status"})).total,240);
    const p3 = await call({op:"preview",pairs:last});
    await call({op:"save",pairs:last,confirm:p3.confirm});
    assert.equal((await call({op:"status"})).total,480);
    const linked = JSON.parse(docs.get(linksKey).value.links);
    assert.deepEqual(linked.map(r=>[r.oldSid,r.newSid]),list);
    assert.equal(new Set(linked.map(r=>r.studentId)).size,480);
    assert.equal(docs.get(sourceKey),unchanged);
  }
});

test("학번 연결표나 사본이 통째로 사라져도 기존 학생을 0명으로 간주하거나 재발급하지 않는다", async () => {
  const backup = "kd_student_year_links/copy-2027";
  for (const affected of [linksKey,backup]) {
    const {call,docs,db} = fixture();
    const {confirm} = await call({op:"preview",pairs});
    await call({op:"save",pairs,confirm});
    assert.deepEqual(docs.get(backup).value,docs.get(linksKey).value);
    const copy = docs.get(affected);
    docs.delete(affected);
    const before = structuredClone(docs);
    await call({op:"status"},409);
    await call({op:"preview",pairs:other},409);
    await assert.rejects(getExistingPair(db,2027,"20101"),/사본/);
    assert.deepEqual(docs,before);
    docs.set(affected,copy);
    assert.equal((await call({op:"status"})).total,1);
    const second = await call({op:"preview",pairs:other});
    await call({op:"save",pairs:other,confirm:second.confirm});
    assert.equal(docs.get(backup).value.count,2);
    assert.deepEqual(docs.get(backup).value,docs.get(linksKey).value);
    docs.set(affected,copy);
    await call({op:"status"},409);
  }
});

test("저장 직전 명단 조각만 바뀌어도 연결표와 사본 모두 만들지 않는다",async()=>{
  const {db,put,call,docs} = fixture({readCurrent:undefined});
  const raw = JSON.stringify(current);
  const partKey = "kd_timetable_kv/"+chunkId(rosterKey,"test",0);
  const writePart = text => put(partKey,{data:Buffer.from(text).toString("base64"),index:0,batchId:"test",key:rosterKey});
  put("kd_timetable_kv/"+rosterKey,{chunked:true,chunks:1,batchId:"test",byteLength:Buffer.byteLength(raw)});
  writePart(raw);
  const {confirm} = await call({op:"preview",pairs});
  const run = db.runTransaction;
  db.runTransaction = fn => {writePart(raw.replace("모의 나","모의 다"));return run(fn);};
  await call({op:"save",pairs,confirm},409);
  assert.equal(docs.has(linksKey),false);
  assert.equal(docs.has("kd_student_year_links/copy-2027"),false);
  db.runTransaction=run;
  writePart(raw);
  await call({op:"save",pairs,confirm});
  assert.equal((await call({op:"status"})).total,1);
});
