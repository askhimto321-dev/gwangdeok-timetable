import React,{useId,useState} from "react";
import { BookOpen, Check, ChevronDown, HeartHandshake, Microscope, Plus, Search, UsersRound, X } from "lucide-react";
import { typeLabels } from "./projectFlow.js";
import "./projectApplication.css";

function ApplicationGuide({id,type}){
  const service=type==="service";
  return <dl className="vpa-guide" id={id}>
    <dt>프로젝트명 예시</dt>
    <dd><strong>{service?"쉬운 말로 만드는 도서관 이용 안내서":"교실 환기와 이산화탄소 농도 탐구"}</strong>
      <p>{service?"누구에게 어떤 도움을 줄지 제목에 담으세요.":"무엇을 관찰하고 비교할지 제목에 담으세요."}</p>
    </dd>
    <dt>3월 신청</dt>
    <dd>학생이 주제를 정하고 교사를 섭외하면 담당교사가 명단을 등록합니다.</dd>
    <dt>기록 전 확인</dt>
    <dd>{service?"실제 참여 여부와 봉사시간을 확인하세요. 대학에 따라 봉사활동 내역과 별개로 봉사시간을 학생부종합전형의 정성평가에 활용할 수 있습니다.":"정규 수업에서 다루기 어려운 범교과·융합 탐구에 적합합니다. 학교의 해당 학년도 기재 기준을 확인하세요."}</dd>
  </dl>;
}

export default function ProjectApplication({data,project:p,onChange,readOnly}){
  const [search,setSearch]=useState("");
  const [guide,setGuide]=useState(false);
  const guideId=useId();
  const change=patch=>onChange({...p,...patch});
  const locked=readOnly || !!(p.actual.length || p.result || p.reflection || Object.keys(p.observations).length);
  const chosen=new Set(p.members.map(s=>s.sid));
  const hits=data.roster.filter(s=>[s.sid,s.name].some(t=>t.includes(search.trim())));
  function toggle(s){
    if(locked) return;
    change({members:chosen.has(s.sid)?p.members.filter(m=>m.sid!==s.sid):[...p.members,s]});
  }
  const canDraft=data.prepare && data.actor.admin && !locked && !p.members.length;
  return <div className="vp-stack vpa">
    <section className={"vp-card "+p.type} data-vp-guide="application">
      <div className="vp-head">
        <h3>신청 정보</h3>
        <button type="button" data-kdn-bare className={"vpp-guide-btn "+p.type} aria-expanded={guide}
          aria-controls={guide?guideId:undefined} title="프로젝트명 예시와 기재 안내" onClick={()=>setGuide(v=>!v)}>
          <BookOpen size={17} aria-hidden="true"/>작성 예시<ChevronDown size={16} aria-hidden="true"/>
        </button>
      </div>
      <div className="vp-type" role="group" aria-label="프로젝트 유형">
        {Object.keys(typeLabels).map(k=>{
          const service=k==="service", Icon=service?HeartHandshake:Microscope;
          return <button data-kdn-bare type="button" key={k} disabled={locked} aria-pressed={p.type===k} className={k} onClick={()=>change({type:k})}>
            <b><Icon size={20} aria-hidden="true"/>{typeLabels[k]}<span aria-hidden="true">{p.type===k && <Check size={14} strokeWidth={3}/>}</span></b>
            <strong>{service?"봉사시간 인정":"봉사시간 미인정"}</strong>
            <span>{service?"자율·자치 및 진로활동 특기사항 기재 제외":"자율·자치 또는 진로활동 특기사항 기재"}</span>
            <span>{service?"행동특성 및 종합의견에 활동명 기재 가능":"행동특성 및 종합의견에 반영 가능"}</span>
          </button>;
        })}
      </div>
      {guide && <ApplicationGuide id={guideId} type={p.type}/>}
      <div className="vp-basic">
        <label className="vp-field"><span>프로젝트명</span><input placeholder={p.type==="service"?"봉사 대상과 활동이 드러나는 제목":"탐구 대상과 주제가 드러나는 제목"} maxLength={120} readOnly={readOnly} value={p.title} onChange={e=>change({title:e.target.value})}/></label>
        <label className="vp-field"><span>담당교사</span>
          <select disabled={locked || !data.actor.reviewer} value={p.teacherId} onChange={e=>{
            const t=data.teachers.find(t=>t.id===e.target.value);
            change({teacherId:t?.id||"",teacherName:t?.name||""});
          }}><option value="">교사 선택</option>{data.teachers.map(t=><option key={t.id} value={t.id}>{t.name}{t.id===data.actor.id?" (나)":""}{data.teachers.some(x=>x.id!==t.id && x.name===t.name)?" · "+t.id:""}</option>)}</select>
        </label>
      </div>
      {locked && !readOnly && <p className="vp-warn">보고서 작성 후에는 유형, 명단, 담당교사를 바꿀 수 없습니다. 잘못 등록했다면 신청을 철회하고 다시 신청하세요.</p>}
    </section>
    <section className="vp-card" data-vp-guide="members">
      <div className="vp-head"><h3>참여 학생 <span className="vp-badge">{p.members.length}명</span></h3>
        {!locked && !!data.roster.length && <span className="vp-note">{canDraft?"학생을 선택하지 않아도 초안을 저장할 수 있습니다.":"처음 선택한 학생이 대표가 됩니다."}</span>}</div>
      {data.rosterExcluded>0 && <p className="vp-warn">학번이나 이름 확인이 필요한 {data.rosterExcluded}명을 제외했습니다. 학교 명단을 먼저 정정하세요.</p>}
      {!data.roster.length && !p.members.length ?
        <div className="vpa-empty">
          <UsersRound size={24} aria-hidden="true"/>
          <div><strong>{canDraft?"명단 없이도 신청서와 계획서를 초안으로 저장할 수 있습니다.":data.year+"학년도 학생 명단이 없습니다."}</strong>
          {!locked && <p>{canDraft?data.year+"학년도 학생 명단이 등록되면 이곳에서 참여 학생을 추가한 뒤 계획서를 제출하세요.":"학교 명단을 등록한 뒤 이곳에서 참여 학생을 선택하세요."}</p>}</div>
        </div> :
      <div className={"vp-members"+(locked?" locked":"")}>
        {!locked && <div>
          <label className="vp-search"><Search size={16}/><input value={search} aria-label="학번 또는 이름 검색" placeholder="학번 또는 이름 검색" onChange={e=>setSearch(e.target.value)}/></label>
          <div className="vp-list" aria-label="학교 명단">{hits.slice(0,60).map(s=>
            <button key={s.sid} data-kdn-bare type="button" aria-pressed={chosen.has(s.sid)} onClick={()=>toggle(s)}><span>{s.sid}</span>{s.name}{chosen.has(s.sid)?<Check size={17} aria-hidden="true"/>:<Plus size={17} aria-hidden="true"/>}</button>)}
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
