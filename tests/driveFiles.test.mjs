import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { driveFiles } from "../netlify/lib/driveFiles.mjs";

const folderType="application/vnd.google-apps.folder";
const api="/drive/v3/files";
const uploadPath="/upload"+api;
const digest=(bytes,algo)=>createHash(algo).update(bytes).digest("hex");
const year=2026, snapId="20270228-2359-59999-abcdef012345";
const sample={year,snapId,kind:"backup",bytes:Buffer.from([0,1,255,128,5])};
const token="test-token-never-log";

// 외부 연결을 만들지 않는다. 반환한 파일과 세션을 보관해 실제 REST 요청 순서와 전송 바이트를 대조한다.
function fixture() {
  const root={id:"chosen",name:"학교 보관함",trashed:false,mimeType:folderType,
    appProperties:{kdtime:"v1",kind:"root"},ownedByMe:true,shared:false,
    capabilities:{canAddChildren:true,canListChildren:true}};
  const files=new Map([[root.id,root]]), bodies=new Map(), grants=new Map(), sessions=new Map();
  const calls=[];
  const state={root,files,bodies,grants,sessions,calls};
  const permissions=id=>grants.get(id)??[{type:"user",role:"owner"}];
  function page(data,property,params) {
    const start=Number(params.get("pageToken")||0);
    return Response.json({[property]:data.slice(start,start+1),
      ...(start+1<data.length ? {nextPageToken:String(start+1)} : {})});
  }
  async function request(address,{method,headers,body,redirect,signal}) {
    const {origin,pathname:path,searchParams:q}=new URL(address);
    assert.equal(origin,"https://www.googleapis.com");
    assert.equal(headers.Authorization,"Bearer "+token);
    assert.equal(redirect,"manual");
    assert.ok(signal);
    if(method!=="PUT") assert.equal(q.get("supportsAllDrives"),"true");
    const id=path.split("/")[4];
    const call={method,path,q,id,headers,body};
    calls.push(call);
    const override=await state.before?.(call);
    if(override) return override;
    if(method==="GET") {
      if(path.endsWith("/permissions")) {
        assert.equal(q.get("includePermissionsForView"),"published");
        return page(permissions(id),"permissions",q);
      }
      if(path===api) {
        assert.equal(q.get("includeItemsFromAllDrives"),"false");
        assert.equal(q.get("corpora"),"user");
        assert.equal(q.get("driveId"),null);
        assert.equal(q.get("includePermissionsForView"),"published");
        assert.match(q.get("fields"),/permissions\(type,role\)/);
        const query=q.get("q");
        const parent=/^'([^']+)' in parents and trashed = false/.exec(query)[1];
        let data=[...files.values()].filter(f=>!f.trashed && f.parents?.includes(parent));
        const name=/name = '([^']+)'/.exec(query)?.[1];
        if(name) data=data.filter(f=>f.name===name && f.mimeType===folderType);
        for(const [,key,value] of query.matchAll(/appProperties has \{ key='(\w+)' and value='([^']+)' \}/g))
          data=data.filter(f=>f.appProperties?.[key]===value);
        return page(data.map(f=>({...f,permissions:permissions(f.id)})),"files",q);
      }
      if(!files.has(id)) return new Response(null,{status:404});
      if(q.get("alt")==="media") return new Response(bodies.get(id));
      assert.equal(q.get("includePermissionsForView"),"published");
      assert.match(q.get("fields"),/permissions\(type,role\)/);
      return Response.json(state.omitPermissions?files.get(id):{...files.get(id),permissions:permissions(id)});
    }
    if(method==="POST") {
      assert.equal(q.get("ignoreDefaultVisibility"),"true");
      const meta={...JSON.parse(body),id:"item-"+files.size,trashed:false,driveId:root.driveId,ownedByMe:true,shared:false};
      if(path===api) {
        assert.equal(meta.mimeType,folderType);
        const folder={...meta,capabilities:{canAddChildren:true,canListChildren:true}};
        files.set(meta.id,folder);
        return Response.json(folder);
      }
      assert.equal(path,uploadPath);
      assert.equal(q.get("uploadType"),"resumable");
      assert.equal(headers["X-Upload-Content-Type"],meta.mimeType);
      const session="session-"+sessions.size;
      sessions.set(session,{meta,raw:Buffer.alloc(0),size:Number(headers["X-Upload-Content-Length"])});
      return new Response(null,{headers:{Location:origin+path+"?uploadType=resumable&upload_id="+session}});
    }
    assert.equal(method,"PUT");
    assert.equal(path,uploadPath);
    const current=sessions.get(q.get("upload_id"));
    assert.ok(current);
    const range=headers["Content-Range"];
    if(range!=="bytes */"+current.size) {
      assert.equal(range,"bytes "+current.raw.length+"-"+(current.raw.length+body.length-1)+"/"+current.size);
      current.raw=Buffer.concat([current.raw,body]);
    } else assert.equal(body.length,0);
    const {meta,raw,size}=current;
    if(raw.length<size) return new Response(null,{status:308,headers:raw.length?{Range:"bytes=0-"+(raw.length-1)}:{}});
    const row={...meta,capabilities:{canDownload:true},size:String(size),
      sha256Checksum:digest(raw,"sha256"),md5Checksum:digest(raw,"md5")};
    if(state.md5Only) delete row.sha256Checksum;
    files.set(row.id,row);
    bodies.set(row.id,raw);
    if(state.after) return state.after(row);
    return Response.json(row);
  }
  state.drive=driveFiles({token,folderId:root.id,request});
  return state;
}

test("개인 내 드라이브에서 학년도별 폴더와 복구본·엑셀을 구별하고 재시도해도 새 사본을 만들지 않는다",async()=>{
  const {drive,files,bodies,sessions,calls}=fixture();
  assert.deepEqual(await drive.check(),{name:"학교 보관함",shared:false});
  assert.deepEqual(await drive.list(year),{files:[],skipped:0});
  assert.equal(files.size,1);
  const [first,again,excel]=await Promise.all([
    drive.upload(sample),drive.upload({...sample,bytes:Buffer.from("다시 암호화")}),
    drive.upload({...sample,kind:"excel",bytes:Buffer.from("엑셀 모의 원문")}),
  ]);
  assert.deepEqual(first,again);
  assert.match(first.name,/2026학년도_20270228_235959_999_abcdef012345\.kdt$/);
  assert.match(excel.name,/\.xlsx$/);
  assert.equal(first.size,sample.bytes.length);
  assert.equal(sessions.size,2);
  assert.deepEqual(bodies.get(first.id),sample.bytes);
  const folder=files.get(files.get(first.id).parents[0]);
  assert.equal(folder.name,"KDTIME_2026학년도");
  assert.deepEqual(folder.parents,["chosen"]);
  const earlier=await drive.upload({...sample,snapId:"20260301-0000-00000-111111111111"});
  const later=await drive.upload({...sample,year:2027,snapId:"20280229-2359-59999-aabbccddeeff"});
  assert.deepEqual(await drive.list(2026),{files:[first,earlier],skipped:0});
  assert.deepEqual(await drive.list(2027),{files:[later],skipped:0});
  assert.deepEqual(await drive.read({year,id:first.id,snapId}),sample.bytes);
  await assert.rejects(drive.read({year,id:first.id,snapId:earlier.snapId}),/회차/);
  await assert.rejects(drive.read({year,id:excel.id}));
  await assert.rejects(drive.read({year:2027,id:first.id}));
  assert.equal(calls.filter(c=>c.q.get("alt")==="media").length,1);
  assert.ok(calls.every(c=>!["PATCH","DELETE"].includes(c.method)));
});

test("공유 드라이브·다른 소유자·공유 중인 폴더·KDTIME 전용 태그가 없는 폴더는 차단한다",async()=>{
  for (const change of [{driveId:"shared"},{ownedByMe:false},{ownedByMe:undefined},{shared:true},{shared:undefined},
    {appProperties:{}},{appProperties:{kdtime:"v1",kind:"folder"}},{appProperties:{kdtime:"other",kind:"root"}}]) {
    const {root,drive,calls}=fixture();
    Object.assign(root,change);
    await assert.rejects(drive.check());
    await assert.rejects(drive.upload(sample));
    await assert.rejects(drive.list(year));
    await assert.rejects(drive.read({year,id:"any"}));
    assert.ok(calls.every(c=>c.method==="GET" && c.id===root.id));
  }
});

test("폴더 및 회차 검증 실패 시 네트워크 요청이나 파일 생성을 하지 않는다",async()=>{
  const {drive,calls}=fixture();
  for(const folderId of ["../folder","item' or 'x",null,"a?alt=media"]) {
    assert.throws(()=>driveFiles({token,folderId,request:()=>assert.fail()}));
  }
  for(const extra of [{year:"2026"},{year:2027},{snapId:"20270229-1259-00000-aabbccddeeff"},
    {snapId:"20270101-2560-00000-aabbccddeeff"},{snapId:"x"},{bytes:Buffer.alloc(0)},
    {bytes:Buffer.alloc(64*1024*1024+1)},{kind:"__proto__"},{kind:["backup"]}])
    await assert.rejects(drive.upload({...sample,...extra}));
  await assert.rejects(drive.read({year,id:"../../other"}));
  assert.equal(calls.length,0);
});

test("다음 권한 페이지까지 확인하며 소유자 한 명 이외의 모든 권한과 불완전한 응답을 거부한다",async()=>{
  const state=fixture();
  state.omitPermissions=true;
  const {drive,root,grants,calls}=state;
  for(const type of ["user","group","anyone","domain",undefined]) {
    grants.set(root.id,[{type:"user",role:"owner"},{type,role:"reader"}]);
    await assert.rejects(drive.check(),/공개/);
    await assert.rejects(drive.upload(sample),/공개/);
  }
  for(const roles of [[],[{type:"user",role:"writer"}],[{type:"group",role:"owner"}]]) {
    grants.set(root.id,roles);
    await assert.rejects(drive.check());
  }
  grants.delete(root.id);
  root.capabilities.canAddChildren=false;
  await assert.rejects(drive.check(),/권한/);
  root.capabilities.canAddChildren=true;
  root.trashed=true;
  await assert.rejects(drive.check());
  assert.ok(calls.every(c=>c.method==="GET"));
});

test("전송 중 소유자 이외의 권한 추가나 학년도 폴더 이동 시 성공 처리하지 않는다",async()=>{
  const state=fixture();
  state.after=row=>{
    state.grants.set(row.id,[{type:"user",role:"owner"},{type:"user",role:"writer"}]);
    return Response.json(row);
  };
  await assert.rejects(state.drive.upload(sample),/공개/);
  state.grants.clear();
  const {id}=await state.drive.upload(sample);
  const folder=state.files.get(state.files.get(id).parents[0]);
  state.before=call=>{
    if(call.q.get("alt")==="media") state.root.shared=true;
  };
  await assert.rejects(state.drive.read({year,id}),/공개/);
  state.root.shared=false;
  state.before=call=>{
    if(call.q.get("alt")==="media") folder.parents=["elsewhere"];
  };
  await assert.rejects(state.drive.read({year,id}),/폴더/);
  assert.equal(state.sessions.size,1);
});

test("공유된 파일·손상된 파일·중복 회차를 제외하고 나머지 정상 백업은 목록과 복구에 유지한다",async()=>{
  const {drive,files,grants,calls}=fixture();
  const first=await drive.upload(sample);
  const second=await drive.upload({...sample,snapId:"20260301-0000-00000-111111111111"});
  const source=files.get(first.id);
  assert.equal((await drive.list(year)).skipped,0);
  files.set(first.id,{...source,size:"1234"});
  assert.deepEqual(await drive.list(year),{files:[second],skipped:1});
  files.set(first.id,source);
  grants.set(first.id,[{type:"user",role:"owner"},{type:"user",role:"reader"}]);
  assert.deepEqual(await drive.list(year),{files:[second],skipped:1});
  await assert.rejects(drive.read({year,id:first.id}),/공개/);
  grants.delete(first.id);
  files.set("duplicate",{...source,id:"duplicate"});
  assert.deepEqual(await drive.list(year),{files:[second],skipped:2});
  await assert.rejects(drive.upload(sample),/여러 개/);
  assert.deepEqual(await drive.read({year,id:second.id}),sample.bytes);
  assert.equal(calls.filter(c=>c.q.get("alt")==="media").length,1);
});

test("학년도 폴더의 권한·중복·위치 변경과 개별 파일의 공개 링크를 확인한다",async()=>{
  const {drive,files,grants,calls,sessions}=fixture();
  const {id}=await drive.upload(sample);
  const folder=files.get(files.get(id).parents[0]);
  grants.set(id,[{type:"anyone",role:"reader"}]);
  await assert.rejects(drive.read({year,id}),/공개/);
  await assert.rejects(drive.upload(sample),/공개/);
  grants.delete(id);
  grants.set(folder.id,[{type:"domain",role:"writer"}]);
  await assert.rejects(drive.list(year),/공개/);
  await assert.rejects(drive.upload({...sample,kind:"excel"}),/공개/);
  grants.delete(folder.id);
  files.set("copy",{...folder,id:"copy"});
  await assert.rejects(drive.upload(sample),/여러 개/);
  files.delete("copy");
  folder.appProperties={};
  await assert.rejects(drive.upload(sample));
  folder.parents=["other"];
  await assert.rejects(drive.read({year,id}));
  assert.equal(sessions.size,1);
  assert.ok(!calls.some(c=>c.q.get("alt")==="media"));
});

test("파일 ID를 알아도 부모·파일명·종류·검증값·다운로드 권한이 다르면 본문을 받지 않는다",async()=>{
  const {drive,files,calls}=fixture();
  const {id}=await drive.upload(sample);
  const source=files.get(id);
  for(const change of [{parents:["elsewhere"]},{driveId:"other"},{trashed:true},{name:"다른 파일.kdt"},
    {mimeType:folderType},{appProperties:{}},{size:"100"},{sha256Checksum:"0".repeat(64)},
    {sha256Checksum:undefined,md5Checksum:undefined},{capabilities:{canDownload:false}},
    {appProperties:{...source.appProperties,year:"2027"}},{id:"other"}]) {
    files.set(id,{...source,...change});
    await assert.rejects(drive.read({year,id}));
  }
  assert.ok(!calls.some(c=>c.q.get("alt")==="media"));
});

test("업로드 응답이 비어 있거나 서버의 크기 또는 검증값이 다르면 성공으로 기록하지 않는다",async()=>{
  for(const after of [()=>new Response(null,{status:200}),row=>Response.json({...row,size:"999"}),
    row=>Response.json({...row,md5Checksum:"0".repeat(32)}),row=>Response.json({...row,sha256Checksum:"f".repeat(64)})]) {
    const state=fixture();
    state.after=after;
    await assert.rejects(state.drive.upload(sample));
    const saved=await state.drive.upload(sample);
    assert.equal(state.sessions.size,1);
    assert.deepEqual(await state.drive.read({year,id:saved.id}),sample.bytes);
  }
});

test("다운로드 중 크기 변경·같은 길이의 변조·파일 이동을 검출한다",async()=>{
  const state=fixture();
  state.md5Only=true;
  const {id}=await state.drive.upload(sample);
  for(const bytes of [Buffer.alloc(2),Buffer.alloc(6),Buffer.alloc(5)]) {
    state.bodies.set(id,bytes);
    await assert.rejects(state.drive.read({year,id}));
  }
  state.bodies.set(id,sample.bytes);
  state.before=call=>{
    if (call.q.get("alt")==="media") state.files.get(id).parents=["missing"];
  };
  await assert.rejects(state.drive.read({year,id}));
});

test("8 MiB가 넘는 자료의 전송 중단 뒤 서버가 확인한 위치부터 이어서 보낸다",async()=>{
  const state=fixture();
  const bytes=Buffer.alloc(8*1024*1024+19,37);
  let failed=false;
  state.before=({method,body})=>{
    if(method==="PUT" && !failed){
      failed=true;
      state.sessions.get("session-0").raw=body.subarray(0,256*1024);
      throw new Error("전송 응답 유실");
    }
  };
  const {id}=await state.drive.upload({...sample,bytes});
  assert.deepEqual(state.calls.filter(c=>c.method==="PUT").map(c=>c.headers["Content-Range"]),
    ["bytes 0-8388607/8388627","bytes */8388627","bytes 262144-8388626/8388627"]);
  assert.ok((await state.drive.read({year,id})).equals(bytes));
});

test("외부 주소·기존 파일 변경 주소·잘못된 전송 범위로 본문을 보내지 않는다",async()=>{
  for(const location of ["https://example.invalid/steal","https://www.googleapis.com/upload/drive/v3/files/existing?upload_id=example",null]) {
    const state=fixture();
    state.before=({path})=>path===uploadPath?new Response(null,{headers:location?{location}:{}}):null;
    await assert.rejects(state.drive.upload(sample),/주소/);
    assert.ok(!state.calls.some(c=>c.method==="PUT"));
  }
  const state=fixture();
  state.before=({method})=>method==="PUT"?new Response(null,{status:308,headers:{Range:"bytes=0-999"}}):null;
  await assert.rejects(state.drive.upload(sample));
  assert.equal(state.calls.filter(c=>c.method==="PUT").length,1);
});

test("빈 응답·권한 거부·끊긴 목록·중복 페이지에서 업로드하지 않고 토큰과 서버 오류를 숨긴다",async()=>{
  for(const response of [()=>new Response(null),()=>new Response("내부:"+token,{status:403}),
    ()=>{throw new Error("내부:"+token);},
    ()=>Response.json({files:[null]}),()=>Response.json({incompleteSearch:true,files:[]}),()=>Response.json({nextPageToken:"same",files:[]})]) {
    const state=fixture();
    state.before=({path})=>path===api?response():null;
    await assert.rejects(state.drive.upload(sample),err=>!err.message.includes(token) && !err.message.includes("내부"));
    assert.ok(state.calls.every(c=>c.method==="GET"));
  }
});
