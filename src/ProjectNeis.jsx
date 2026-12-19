import React, { useMemo, useRef, useState } from "react";
import { Files, FileSpreadsheet, ListChecks } from "lucide-react";
import { assertWorkYear } from "./schoolYear.js";
import { compareProjects, neisLabels, projectLedger, readProjectSheets } from "./projectNeis.js";
import "./projectNeis.css";

const groups={check:"확인 필요",unchecked:"반 자료 미등록",ok:"일치",other:"그 밖의 활동",all:"전체"};
const sampleRows=ledger=>ledger.flatMap(s=>s.items.map(({name,start,end,area,content,hours})=>
  ({name,start,end,area,content,hours,grade:s.grade,cls:s.cls,no:s.no})))
  .map((r,i)=>i===0?{...r,hours:r.hours+1}:r);
const count=(list,group)=>list.filter(r=>group==="all" || r.group===group).length;
const fields=[["name","성명"],["start","시작일"],["end","종료일"],["content","활동명"],["area","영역"],["hours","시간"]];
function display(item,key) {
  if (!item) return "—";
  if (key==="hours") {
    const n=item.minutes ?? item.hours*60;
    if (Number.isInteger(n) || Math.abs(n-Math.round(n))<1e-8) {
      const m=Math.round(n);
      return [m>=60 && Math.floor(m/60)+"시간",m%60!==0 && (m%60)+"분"].filter(Boolean).join(" ") || "0시간";
    }
    return item.hours+"시간";
  }
  return item[key] || (key==="area" ? "해당 없음" : "—");
}
async function openExcel(files,year,fallback) {
  const mod=await import("xlsx"), XLSX=mod.default?.utils ? mod.default : mod;
  const sheets=[];
  for (const file of files) {
    let workbook;
    try { workbook=XLSX.read(await file.arrayBuffer(),{type:"array",cellDates:true}); }
    catch { throw new Error("엑셀 형식과 암호 설정을 확인하세요."); }
    for (const name of workbook.SheetNames) {
      const source=XLSX.utils.sheet_to_json(workbook.Sheets[name],{header:1,defval:""});
      const cells=source.map(row=>row.map(value=>value instanceof Date ?
        [value.getFullYear(),value.getMonth()+1,value.getDate()].join("-") : value));
      sheets.push({file:file.name,cells});
    }
  }
  return readProjectSheets(sheets,year,fallback);
}

export default function ProjectNeis({data}) {
  if (!data?.actor?.reviewer || data.actor.student) return null;
  return <Comparison key={[data.actor.id,data.year,!!data.preview].join("-")} data={data}/>;
}

function Comparison({data}) {
  const [source,setSource]=useState(null), [message,setMessage]=useState(""), [busy,setBusy]=useState(false);
  const [fallback,setFallback]=useState("");
  const [group,setGroup]=useState("check"), [query,setQuery]=useState(""), [page,setPage]=useState(0);
  const input=useRef(null);
  const ledger=useMemo(()=>{
    try {return projectLedger(data.projects,data.year);}
    catch {return null;}
  },[data.projects,data.year]);
  const list=useMemo(()=>source && ledger ? compareProjects(ledger,source.rows) : [],[ledger,source]);
  if (!ledger) return <p className="vp-warn" role="alert">승인된 프봉의 학번·이름·활동시간을 확인한 뒤 다시 대조하세요.</p>;
  const classes=[...new Set(data.roster.map(s=>s.sid[0]+"-"+Number(s.sid.slice(1,3))))].sort((a,b)=>a.localeCompare(b,"ko",{numeric:true}));
  const search=query.trim().toLowerCase();
  const rows=list.filter(r=>(group==="all" || r.group===group) &&
    [r.sid,r.name,r.neis?.name,r.form?.content,r.neis?.content,...r.issues.map(k=>neisLabels[k])].join(" ").toLowerCase().includes(search));
  const pages=Math.max(1,Math.ceil(rows.length/12)), index=Math.min(page,pages-1);
  async function load(kind,files) {
    if (busy || !data.actor.reviewer || data.actor.student) return;
    setBusy(true);setMessage("");setSource(null);setQuery("");setPage(0);
    try {
      let payload;
      if (kind==="sample" && data.preview) {
        payload={title:"예시 자료 · 첫 행의 시간을 1시간 늘린 예시입니다.",rows:sampleRows(ledger)};
      } else if (kind==="saved" && !data.preview) {
        assertWorkYear(data.year);
        const {readStorage}=await import("./storage.js");
        const stored=await readStorage("kd_volunteer_v1:"+data.year,null,{throwOnError:true});
        assertWorkYear(data.year);
        payload={title:"봉사활동 탭에 저장한 나이스 자료",rows:stored?.neis?.rows};
      } else if (kind==="excel" && !data.preview) {
        const [grade,cls]=fallback.split("-");
        payload={title:"선택한 엑셀",...await openExcel(files,data.year,{grade,cls})};
      }
      if (!Array.isArray(payload?.rows) || !payload.rows.length) {
        setMessage("대조할 나이스 자료가 없습니다. 누가기록 엑셀을 선택하세요.");
        return;
      }
      const result=compareProjects(ledger,payload.rows);
      setSource(payload);
      setGroup(["check","unchecked","ok","other"].find(k=>count(result,k))||"all");
    } catch (error) {
      setMessage(kind==="excel" && error.name==="ProjectSheetError" ? error.message :
        kind==="excel" ? "엑셀 형식과 암호 설정을 확인하세요." : "저장된 나이스 자료를 불러오지 못했습니다.");
    } finally {setBusy(false);}
  }
  return <section className="vp-card vpn" aria-label="프봉 나이스 대조">
    <div className="vp-head">
      <h3>프봉 나이스 대조 <span className="vp-badge">승인 {ledger.length}명</span></h3>
      <div className="vp-actions">
        {data.preview ? <button type="button" className="vp-btn" disabled={busy || !ledger.length} onClick={()=>load("sample")}><ListChecks size={16}/>예시 대조</button> :
          <button type="button" className="vp-btn" disabled={busy || !ledger.length} onClick={()=>load("saved")}><Files size={16}/>저장된 누가기록 대조</button>}
        {!data.preview && <><button type="button" className="vp-btn" disabled={busy || !ledger.length} onClick={()=>input.current?.click()}><FileSpreadsheet size={16}/>나이스 엑셀 선택</button>
        <input ref={input} type="file" hidden accept=".xls,.xlsx" aria-label="나이스 누가기록 엑셀" multiple
          onChange={event=>{const files=[...event.target.files];event.target.value="";if (files.length) load("excel",files);}}/></>}
      </div>
    </div>
    {ledger.length===0 ? <p className="vp-note">심의가 끝난 프봉의 실제 참여 내역이 있으면 나이스와 대조할 수 있습니다.</p> :
      <div className="vpn-options">
        <p className="vp-note">실제 참여일과 누적 시간을 대조합니다. 프봉의 영역은 ‘해당 없음’입니다.{!data.preview && " 엑셀은 이 화면에서만 사용합니다."}</p>
        {!data.preview && <label>반 표시가 없을 때 <select aria-label="반 표시가 없는 엑셀의 학급" value={fallback} disabled={busy} onChange={e=>setFallback(e.target.value)}>
          <option value="">자동 인식</option>{classes.map(c=><option key={c} value={c}>{c.replace("-","학년 ")}반</option>)}
        </select></label>}
      </div>}
    {busy && <p role="status">누가기록을 대조하고 있습니다.</p>}
    {!!message && <p className="vp-warn" role="alert">{message}</p>}
    {source && <>
      <div className="vpn-options">
        <p className="vp-note" role="status">{source.title} · {source.rows.length}건
          {source.duplicates>0 && " · 중복 파일·시트 "+source.duplicates+"건 제외"}
          {source.split?.length>0 && " · 분산 자료 합침 ("+source.split.join(", ")+")"}</p>
        <button type="button" className="vp-btn small" onClick={()=>{setSource(null);setQuery("");}}>대조 종료</button>
      </div>
      <div className="vpn-options">
        {Object.entries(groups).map(([key,label])=><button type="button" className="vp-btn small" key={key}
          aria-pressed={group===key} onClick={()=>{setGroup(key);setPage(0);}}>{label} {count(list,key)}</button>)}
        <input type="search" aria-label="프봉 대조 결과 검색" placeholder="학번·이름·활동명·오류" value={query}
          onChange={e=>{setQuery(e.target.value);setPage(0);}}/>
      </div>
      {group==="other" && <p className="vp-note">프봉 이외의 활동일 수 있어 확인 필요 건수에서 제외했습니다.</p>}
      {group==="unchecked" && <p className="vp-note">이 반의 나이스 파일을 불러오면 누락 여부를 확인할 수 있습니다.</p>}
      {rows.length ? <div className="vp-tablewrap">
        <table aria-label="승인된 프봉과 나이스 비교">
          <thead><tr><th>학번</th><th>자료</th>{fields.map(([k,v])=><th key={k}>{v}</th>)}<th>점검 결과</th></tr></thead>
          {rows.slice(index*12,index*12+12).map((r,i)=><tbody key={i}><tr>
            <th rowSpan={2}>{r.sid}</th><th scope="row">프봉</th>
            {fields.map(([k])=><td key={k}>{display(r.form,k)}</td>)}
            <td rowSpan={2}><span className={"vp-badge"+(r.group==="check"?" amber":"")}>{r.issues.map(k=>neisLabels[k]).join(" · ") || "일치"}</span>
              {r.candidate && <div>대조 후보 {r.candidate}</div>}</td>
          </tr><tr><th scope="row">나이스</th>{fields.map(([k])=><td key={k} className={r.issues.includes(k)?"vpn-diff":""}>{display(r.neis,k)}</td>)}</tr></tbody>)}
        </table>
      </div> : <p className="vp-note">해당하는 대조 결과가 없습니다.</p>}
      {pages>1 && <div className="vp-actions">
        <button type="button" className="vp-btn small" disabled={index===0} onClick={()=>setPage(index-1)}>이전</button>
        <span>{index+1} / {pages}</span>
        <button type="button" className="vp-btn small" disabled={index+1===pages} onClick={()=>setPage(index+1)}>다음</button>
      </div>}
    </>}
  </section>;
}
