import React,{useState} from "react";
import { Check, HeartHandshake, Microscope, Search, X } from "lucide-react";
import { typeLabels } from "./projectFlow.js";

export default function ProjectApplication({data,project:p,onChange,readOnly}){
  const [search,setSearch]=useState("");
  const change=patch=>onChange({...p,...patch});
  const locked=readOnly || !!(p.actual.length || p.result || p.reflection || Object.keys(p.observations).length);
  const chosen=new Set(p.members.map(s=>s.sid));
  const hits=data.roster.filter(s=>[s.sid,s.name].some(t=>t.includes(search.trim())));
  function toggle(s){
    if(locked) return;
    change({members:chosen.has(s.sid)?p.members.filter(m=>m.sid!==s.sid):[...p.members,s]});
  }
  return <div className="vp-stack">
    <section className="vp-card">
      <div className="vp-head"><h3>신청 정보</h3>{!p.id && <span className="vp-note">담당교사가 신청합니다</span>}</div>
      <div className="vp-type" role="group" aria-label="프로젝트 유형">
        {Object.keys(typeLabels).map(k=>{
          const service=k==="service", Icon=service?HeartHandshake:Microscope;
          return <button data-kdn-bare type="button" key={k} disabled={locked} aria-pressed={p.type===k} className={k} onClick={()=>change({type:k})}>
            <b><Icon size={19}/>{typeLabels[k]}{p.type===k && <Check size={16}/>}</b>
            <strong>{service?"봉사시간 인정":"자율·자치 또는 진로활동 기록"}</strong>
            <span>{service?"자율·자치 및 진로 특기사항 제외 · 행발에 활동명 기재 가능":"교과를 넘나드는 심화 탐구 · 행발 반영 가능 · 봉사시간 제외"}</span>
          </button>;
        })}
      </div>
      <div className="vp-basic">
        <label className="vp-field"><span>프로젝트명</span><input placeholder="활동 내용을 알 수 있는 이름" maxLength={120} readOnly={readOnly} value={p.title} onChange={e=>change({title:e.target.value})}/></label>
        <label className="vp-field"><span>담당교사</span>
          <select disabled={locked || !data.actor.reviewer} value={p.teacherId} onChange={e=>{
            const t=data.teachers.find(t=>t.id===e.target.value);
            change({teacherId:t?.id||"",teacherName:t?.name||""});
          }}><option value="">교사 선택</option>{data.teachers.map(t=><option key={t.id} value={t.id}>{t.name}{t.id===data.actor.id?" (나)":""}{data.teachers.some(x=>x.id!==t.id && x.name===t.name)?" · "+t.id:""}</option>)}</select>
        </label>
      </div>
      {locked && !readOnly && <p className="vp-warn">작성한 보고서가 있어 명단이나 담당교사를 바꿀 수 없습니다. 잘못 등록한 경우 기존 신청을 철회하고 다시 신청하세요.</p>}
      <details className="vp-guide"><summary>프로젝트 선택과 기재 안내</summary>
        <p>3월에 학생들이 주제를 정하고 담당교사를 섭외하면 교사가 신청 명단을 등록합니다. 프봉은 봉사활동 내역과 별개로 봉사시간이 학생부종합전형의 정성평가에 활용될 수 있어 시간과 실제 참여 여부를 확인합니다. 대학별 기준을 따르세요.</p>
        <p>학주프는 정규 교과에서 다루기 어려운 범교과·융합 탐구에 적합합니다. 기록은 학교의 해당 학년도 기재 기준을 확인한 뒤 작성하세요.</p>
      </details>
    </section>
    <section className="vp-card" data-vp-guide="members">
      <div className="vp-head"><h3>참여 학생 <span className="vp-badge">{p.members.length}명</span></h3>
        {!locked && <span className="vp-note">{data.prepare && !p.members.length?"명단 없이 초안 저장 가능":"학교 명단에서 선택 · 첫 학생이 대표"}</span>}</div>
      {data.rosterExcluded>0 && <p className="vp-warn">학번이나 이름 확인이 필요한 {data.rosterExcluded}명을 제외했습니다. 학교 명단을 먼저 정정하세요.</p>}
      {data.prepare && !data.roster.length && !p.members.length ?
        <p className="vp-note">2027학년도 학생 명단을 등록한 뒤 이곳에서 참여 학생을 추가하세요. 지금은 신청 내용과 계획서를 초안으로 저장할 수 있습니다.</p> :
      <div className={"vp-members"+(locked?" locked":"")}>
        {!locked && <div>
          <label className="vp-search"><Search size={16}/><input value={search} aria-label="학번 또는 이름 검색" placeholder="학번 또는 이름 검색" onChange={e=>setSearch(e.target.value)}/></label>
          <div className="vp-list" aria-label="학교 명단">{hits.slice(0,60).map(s=>
            <button key={s.sid} data-kdn-bare type="button" aria-pressed={chosen.has(s.sid)} onClick={()=>toggle(s)}><span>{s.sid}</span>{s.name}{chosen.has(s.sid)?<Check size={16}/>:""}</button>)}
            {!hits.length && <p className="vp-note">{data.roster.length?"일치하는 학생이 없습니다.":"학년도 학생 명단이 필요합니다."}</p>}
            {hits.length>60 && <p className="vp-note">검색하면 더 많은 학생을 찾을 수 있습니다.</p>}</div>
        </div>}
        <div className="vp-picks">
          {!p.members.length && <p className="vp-note">선택한 학생이 여기에 표시됩니다.</p>}
          {p.members.map((s,i)=><div key={s.sid}><span><b>{s.sid}</b> {s.name}</span>
            {!data.roster.some(r=>r.sid===s.sid && r.name===s.name) && <b className="vp-badge amber">명단 불일치</b>}
            {!i?<span className="vp-badge">대표</span>:!locked && <button type="button" className="vp-btn small plain" data-kdn-bare onClick={()=>change({members:[s,...p.members.filter(m=>m!==s)]})}>대표 지정</button>}
            {!locked && <button type="button" className="vp-btn small plain" data-kdn-bare aria-label={s.sid+" 제외"} onClick={()=>toggle(s)}><X size={15}/></button>}</div>)}
        </div>
      </div>}
    </section>
  </div>;
}
