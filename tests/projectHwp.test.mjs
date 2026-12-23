import test from "node:test";
import assert from "node:assert/strict";
import {CFB} from "xlsx/xlsx.mjs";
import {buildProjectHwp} from "../src/projectHwp.js";
import {projectOutputDocument} from "../src/projectDocuments.js";
import {certificateDefaults} from "../src/serviceForms.js";
import {photo} from "./projectPhotoFixture.mjs";

const slot={date:"2027-03-14",start:"10:00",end:"12:00",place:"도서관",content:"안내문 배부\n서가 정리"};
const sample={year:2027,type:"service",status:"approved",teacherName:"담당자",planArea:"캠페인활동",reportArea:"이웃돕기활동",
  title:"학교 길잡이",plan:[slot],actual:[slot],result:"자료 정리",reflection:"독서 소감",
  members:[{sid:"10101",name:"예시학생가"},{sid:"10102",name:"예시학생나"}],
  observations:{"10101":"관찰 기록"},photos:[photo(4,5,"준비 사진"),photo(7,3,"완료 사진")]};

// 내려받은 파일의 CFB 스트림과 확장 길이 레코드를 다시 읽는다.
function records(data){
  const result=[];
  for(let pos=0;pos<data.length;){
    const h=data.readUInt32LE(pos);
    pos+=4;
    let len=h>>>20;
    if(len===4095){len=data.readUInt32LE(pos);pos+=4;}
    assert.ok(pos+len<=data.length);
    result.push({tag:h&1023,level:h>>>10&1023,data:data.subarray(pos,pos+len)});
    pos+=len;
  }
  return result;
}
function read(record,kind,options){
  const output=buildProjectHwp(projectOutputDocument(record,kind,options));
  const raw=Buffer.from(output);
  assert.equal(raw.subarray(0,8).toString("hex"),"d0cf11e0a1b11ae1");
  const file=CFB.read(raw,{type:"buffer"});
  const get=name=>Buffer.from(CFB.find(file,"/"+name).content);
  const header=get("FileHeader");
  assert.equal(header.length,256);
  assert.equal(header.toString("ascii",0,17),"HWP Document File");
  assert.equal(header.readUInt32LE(32),0x05010100);
  assert.equal(header.readUInt32LE(36),0);
  const info=records(get("DocInfo")),body=records(get("BodyText/Section0"));
  const map=info[1].data;
  assert.equal(map.readUInt32LE(0),info.filter(r=>r.tag===18).length);
  for(const tag of [20,21,22,25,26])
    assert.equal(map.readUInt32LE(4*(tag-12)),info.filter(r=>r.tag===tag).length);
  for(const {tag,data} of body){
    if(tag===66) assert.ok(data.readUInt16LE(8)<map.readUInt32LE(52));
    if(tag===68) for(let j=4;j<data.length;j+=8) assert.ok(data.readUInt32LE(j)<map.readUInt32LE(36));
    if(tag===72) assert.ok(data.readUInt16LE(32)>0 && data.readUInt16LE(32)<=map.readUInt32LE(32));
  }
  const text=body.filter(r=>r.tag===67).map(r=>r.data.toString("utf16le")).join("");
  const tables=body.filter(r=>r.tag===77).map(({data})=>[data.readUInt16LE(4),data.readUInt16LE(6)]);
  return {get,body,tables,text,preview:get("PrvText").toString("utf16le")};
}

test("다섯 빈 HWP 양식에는 현재 문서의 학생, 활동, 사진, 여백 표시와 선택한 영역이 들어가지 않는다",()=>{
  for(const type of ["service","research"]) for(const kind of type==="service"?["plan","report","certificate"]:["plan","attendance","report"]){
    const {text,preview,body,tables}=read({...sample,blank:true,type},kind);
    assert.doesNotMatch(text+preview,/예시학생|학교 길잡이|담당자|이하여백|여\r백|안내문 배부|준비 사진|\( ○ \)/);
    assert.ok(!body.some(r=>r.tag===85));
    if(kind==="plan"&&type==="research")assert.ok(tables.some(([n,m])=>n===5&&m===4));
    // 프봉 계획서는 학교 양식과 같은 23줄 16칸짜리 표 하나다.
    if(kind==="plan"&&type==="service")assert.deepEqual(tables,[[23,16]]);
    if(kind==="certificate")assert.deepEqual(tables,[[26,15]]);
  }
});

test("한글 5 보고서의 내장 그림과 설명, 빈 줄, 긴 문단 및 한글·숫자가 유지된다",()=>{
  const result="한글 문단".repeat(510)+"끝";
  const {text,body,get}=read({...sample,result},"report");
  assert.ok(text.includes(result));
  assert.match(text,/안내문 배부\r +서가 정리/);
  assert.match(text,/준비 사진.*완료 사진/s);
  assert.doesNotMatch(text,/관찰 기록/);
  assert.deepEqual(body.filter(r=>r.tag===85).map(r=>r.data.readUInt16LE(71)),[1,2]);
  sample.photos.forEach((img,i)=>assert.deepEqual(get("BinData/BIN000"+(i+1)+".jpg"),Buffer.from(img.dataUrl.split(",")[1],"base64")));
  assert.match(read(sample,"plan").text,/봉사활동 영역.*캠페인활동/s);
});

test("확인서의 첫 빈 성명 칸은 15명 단위로 이어지고 가득 찼을 때는 표시하지 않는다",()=>{
  for(const n of [1,14,15,16,29,30,31,45,60]){
    const project={...sample,members:Array.from({length:n},(_,i)=>({sid:String(10101+i),name:"참여자"+(i+1)}))};
    const {options}=certificateDefaults(project);
    options.minutes["10101"]=90;
    const {text,tables}=read(project,"certificate",options);
    assert.equal(tables.length,Math.ceil(n/30));
    assert.match(text,/이웃돕기활동 \( ○ \).*안내문 배부\r서가 정리.*1시간 30분/s);
    assert.equal(text.match(/이\r하\r여\r백/g)?.length||0,n%30?1:0);
    assert.doesNotMatch(text,/관찰 기록|독서 소감/);
    const {rows}=projectOutputDocument(project,"certificate",options).serviceForm;
    assert.equal(rows.findIndex(row=>row.slice(1,5).join("")==="이하여백"),n%30?n:-1);
  }
  const draft={...sample,status:"reportSubmitted"};
  assert.throws(()=>read(draft,"certificate"),/심의/);
  const check=read(draft,"certificate",{...certificateDefaults(draft).options,review:true});
  assert.match(check.text,/검토용/);
  assert.doesNotMatch(check.text,/직인/);
});

test("학주프 계획서 HWP에도 HWPX·PDF처럼 서명일 줄이 서명란 위에 있다",()=>{
  for(const blank of [false,true])
    assert.match(read({...sample,type:"research",blank},"plan").text,/20 {7}년 {6}월 {6}일\r담당교사/);
});

test("학주프 출석부와 최종 보고서 HWP는 학교 양식의 칸 이름과 순서를 따르고 시각을 적는다",()=>{
  const forms={
    attendance:["학생 주도성 프로젝트 활동 출석부","프로젝트명","지도교사","활동내용","출석 및 확인","순서","학번","이름","시간계","날짜","시간","확인"],
    report:["학생 주도성 프로젝트 활동 최종 보고서","활동명","지도교사","활동내용","순서","학번","이름","비고","활동 기간","세부 활동 내용 및 결과","· 장소","· 내용","소감 및 느낀점"],
  };
  for(const [kind,labels] of Object.entries(forms)) for(const blank of [false,true]){
    const {text}=read({...sample,type:"research",blank},kind);
    let from=0;
    for(const label of labels){const at=text.indexOf(label,from);assert.ok(at>=0,kind+" "+label);from=at+1;}
    if(!blank)assert.match(text,/10:00\r?~\r?12:00|10:00\r~12:00/);
    assert.doesNotMatch(text,/관찰 기록|봉사/);
  }
});

test("프봉 계획서 HWP는 학교 양식의 칸 이름과 순서를 그대로 쓴다",()=>{
  const labels=["학생주도 프로젝트 봉사활동 계획서","(모둠형･융합형)","담당교사","부장","프로젝트명","인적사항","순서","학번","성명","비고",
    "활동 기간 및 시간","활동 동기 및","활동 목표","차시","활동일시","봉사활동 영역","봉사활동 내용","봉사주관기관","봉사장소",
    "위와 같이 학생주도 프로젝트형 봉사활동 계획서를 제출합니다.","대표학생 성명","광덕고등학교장 귀하"];
  for(const blank of [false,true]){
    const {text}=read({...sample,blank},"plan");
    let from=0;
    for(const label of labels){const at=text.indexOf(label,from);assert.ok(at>=0,label);from=at+1;}
  }
});
