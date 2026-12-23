import React,{useState} from "react";
import { Check, Copy, NotebookPen, TriangleAlert } from "lucide-react";
import { areaLimit, checkRecordText, neisBytes } from "./recordText.js";
import { COMPLETE_MINUTES, formatMinutes, studentStats } from "./projectFlow.js";
import { memberRole } from "./projectMembers.js";

function CopyButton({text,label}) {
  const [done,setDone]=useState(false),[failed,setFailed]=useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text);setDone(true);setFailed(false);setTimeout(()=>setDone(false),1500); }
    catch { setFailed(true); }
  }
  const Icon=done?Check:Copy;
  return <button type="button" data-kdn-bare className="vp-btn small" disabled={!text.trim()} onClick={copy}>
    <Icon size={14} aria-hidden="true"/><span aria-live="polite">{done?"복사됨":failed?"복사 권한 필요":label}</span></button>;
}

// 학생 소감과 관찰 기록을 보면서 생활기록부 문구를 쓴다. 이 문구는 출석부와 최종 보고서에 나오지 않는다.
export default function ProjectRecords({project,readOnly,update}) {
  const {records={},reflections={},observations={},year}=project;
  const members=[...project.members].sort((a,b)=>a.sid.localeCompare(b.sid));
  const written=members.filter(m=>records[m.sid]?.trim());
  return <section className="vp-card" data-vp-records>
    <div className="vp-head">
      <h3><NotebookPen size={18}/>생기부 내용 <span className="vpq-count">{written.length} / {members.length}명</span></h3>
      <CopyButton label="전체 복사" text={written.map(m=>m.sid+"\t"+m.name+"\t"+records[m.sid].trim()).join("\n")}/>
    </div>
    <div className="vp-tablewrap"><table className="vpq-table" aria-label="학생별 생기부 내용">
      <colgroup><col style={{width:"150px"}}/><col style={{width:"34%"}}/><col/></colgroup>
      <thead><tr><th scope="col">학생</th><th scope="col">소감 · 관찰 기록</th><th scope="col">생기부 문구</th></tr></thead>
      <tbody>{members.map(m=>{
        const text=records[m.sid] || "",limit=areaLimit("autonomy",m.sid[0],year),bytes=neisBytes(text);
        const {minutes}=studentStats(project,m.sid);
        const role=memberRole(project,m);
        const issues=[...new Set(checkRecordText(text).map(i=>i.kind+(i.match?" “"+i.match+"”":"")))];
        const notes=[["소감",reflections[m.sid] || project.reflection],["관찰",observations[m.sid]]].filter(([,v])=>v?.trim());
        return <tr key={m.sid}>
          <th scope="row"><span>{m.sid}</span><b>{m.name}</b>{role!=="참여" && <small>{role}</small>}
            <small>{formatMinutes(minutes)} · {minutes>=COMPLETE_MINUTES?"이수":"미이수"}</small></th>
          <td className="vpq-notes">{notes.length ? notes.map(([label,value])=><p key={label}><b>{label}</b>{value}</p>) : <span>기록 없음</span>}</td>
          <td className="vpq-entry">
            {readOnly ? <div className="vpf-text">{text || "—"}</div> :
              <textarea rows={4} maxLength={1500} aria-label={m.sid+" "+m.name+" 생기부 문구"} data-vp-record={m.sid} value={text}
                placeholder="탐구 과정에서 드러난 역할과 성장" onChange={e=>update({records:{...records,[m.sid]:e.target.value}})}/>}
            <div className="vpq-foot">
              <span data-over={bytes>limit || undefined}><b>{bytes.toLocaleString()}</b> / {limit.toLocaleString()} byte{bytes>limit?" 초과":""}</span>
              {issues.length>0 && <span className="vpq-issue" title={issues.join("\n")}><TriangleAlert size={14} aria-hidden="true"/>
                {issues[0]}{issues.length>1?" 외 "+(issues.length-1)+"건":""}</span>}
              <CopyButton text={text} label="복사"/>
            </div>
          </td>
        </tr>;
      })}</tbody>
    </table></div>
  </section>;
}
