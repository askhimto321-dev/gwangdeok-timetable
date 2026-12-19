import React,{useId,useState} from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { typeLabels } from "./projectFlow.js";
import "./projectApplication.css";

function ApplicationGuide({id,service}){
  return <dl className="vpa-guide" id={id}>
    <dt>프로젝트명 예시</dt>
    <dd><strong>{service?"쉬운 말로 만드는 도서관 이용 안내서":"교실 환기와 이산화탄소 농도 탐구"}</strong>
      <span>{service?"누구에게 어떤 도움을 줄지 제목에 담으세요.":"무엇을 관찰하고 비교할지 제목에 담으세요."}</span>
    </dd>
    <dt>3월 신청</dt>
    <dd>학생이 주제를 정하고 교사를 섭외하면 담당교사가 명단을 등록합니다.</dd>
    <dt>기록 전 확인</dt>
    <dd>{service?"실제 참여 여부와 봉사시간을 확인하세요. 대학에 따라 봉사활동 내역과 별개로 봉사시간을 학생부종합전형 정성평가에 활용할 수 있습니다.":"정규 수업에서 다루기 어려운 범교과·융합 탐구에 적합합니다. 학교의 해당 학년도 기재 기준을 확인하세요."}</dd>
  </dl>;
}

function Participants({data,members,locked,update}){
  const [search,setSearch]=useState("");
  const canDraft=data.prepare && data.actor.admin && !locked && !members.length;
  const chosen=new Set(members.map(s=>s.sid));
  const hits=data.roster.filter(s=>[s.sid,s.name].some(t=>t.includes(search.trim())));
  const empty=!data.roster.length && !members.length;
  function toggle(s){
    if(locked) return;
    update(chosen.has(s.sid)?members.filter(m=>m.sid!==s.sid):[...members,s]);
  }
  function addMatch(e){
    if(e.key!=="Enter" || e.nativeEvent.isComposing || !search.trim()) return;
    e.preventDefault();
    if(locked || hits.length!==1 || chosen.has(hits[0].sid)) return;
    toggle(hits[0]);
    setSearch("");
  }
  return <section className="vp-card" data-vp-guide="members">
    <div className="vp-head">
      <h3>참여 학생 <span className="vpa-count" aria-live="polite">{members.length}명</span></h3>
      {!locked && !empty && <span className="vp-note">{canDraft?"학생을 선택하지 않아도 초안을 저장할 수 있습니다.":members.length?"검색 결과가 한 명이면 Enter로 추가할 수 있습니다.":"처음 선택한 학생이 대표가 됩니다."}</span>}
    </div>
    {data.rosterExcluded>0 && <p className="vp-warn">학번이나 이름 확인이 필요한 {data.rosterExcluded}명을 제외했습니다. 학교 명단을 먼저 정정하세요.</p>}
    {empty ?
      <div className="vpa-row vpa-empty">
        <strong>학교 명단</strong>
        <div>{canDraft?<><b>신청서와 계획서는 초안으로 저장할 수 있습니다.</b>
          <p>{data.year}학년도 명단이 등록되면 참여 학생을 추가한 뒤 계획서를 제출하세요.</p></>:
          <p>{data.year}학년도 학생 명단이 없습니다. {!locked && "학교 명단을 등록한 뒤 참여 학생을 선택하세요."}</p>}</div>
      </div> :
      <div className={"vp-members"+(locked?" locked":"")}>
        {!locked && <div>
          <label className="vpa-search"><Search size={16} aria-hidden="true"/>
            <input type="search" value={search} aria-label="학번 또는 이름 검색" placeholder="학번 또는 이름 검색"
              onChange={e=>setSearch(e.target.value)} onKeyDown={addMatch}/>
          </label>
          <div className="vp-list" role="group" aria-label="학교 명단">
            {hits.slice(0,60).map(s=>
              <button key={s.sid} data-kdn-bare type="button" aria-pressed={chosen.has(s.sid)} onClick={()=>toggle(s)}>
                <span>{s.sid}</span><span>{s.name}</span>
                {chosen.has(s.sid)?<Check size={16} aria-hidden="true"/>:<span>추가</span>}
              </button>)}
            {!hits.length && <p className="vp-note">{data.roster.length?"일치하는 학생이 없습니다.":"학년도 학생 명단이 필요합니다."}</p>}
            {hits.length>60 && <p className="vp-note">검색하면 더 많은 학생을 찾을 수 있습니다.</p>}
          </div>
        </div>}
        <div>
          <div className="vpa-roster-head" aria-hidden="true"><span>순번</span><span>학번</span><span>이름</span><span>역할</span>{!locked && <span>제외</span>}</div>
          <div className="vp-picks" role={members.length?"list":"group"} aria-label="선택한 참여 학생">
            {!members.length && <p className="vp-note">학교 명단에서 참여 학생을 선택하세요.</p>}
            {members.map((s,i)=><div key={s.sid} role="listitem" data-order={i+1}>
              <span>{s.sid}</span>
              <span>{s.name}
                {!data.roster.some(r=>r.sid===s.sid && r.name===s.name) && <b className="vpa-mismatch">명단 불일치</b>}
              </span>
              {!i?<strong>대표</strong>:locked?<span>참여</span>:
                <button type="button" data-kdn-bare onClick={()=>update([s,...members.filter(m=>m!==s)])}>대표 지정</button>}
              {!locked && <button type="button" data-kdn-bare aria-label={s.sid+" 제외"} onClick={()=>toggle(s)}>제외</button>}
            </div>)}
          </div>
        </div>
      </div>}
  </section>;
}

export default function ProjectApplication({data,project:p,onChange,readOnly}){
  const [guide,setGuide]=useState(false);
  const guideId=useId();
  const change=patch=>onChange({...p,...patch});
  const locked=readOnly || !!(p.actual.length || p.result || p.reflection || Object.keys(p.observations).length);
  const service=p.type==="service";
  return <div className="vp-stack vpa">
    <section className="vp-card" data-vp-guide="application">
      <div className="vp-head">
        <h3>신청 정보</h3>
        <button type="button" data-kdn-bare className="vpp-guide-btn" aria-expanded={guide}
          aria-controls={guide?guideId:undefined} title="프로젝트명 예시와 기재 안내" onClick={()=>setGuide(v=>!v)}>
          작성 예시<ChevronDown size={16} aria-hidden="true"/>
        </button>
      </div>
      {guide && <ApplicationGuide id={guideId} service={service}/>}
      <div className="vpa-row vpa-kind">
        <strong>프로젝트 유형</strong>
        <div>
          <div className="vp-type" role="group" aria-label="프로젝트 유형">
            {Object.entries(typeLabels).map(([k,name])=>
              <button key={k} type="button" data-kdn-bare disabled={locked} aria-pressed={p.type===k} onClick={()=>{if(p.type!==k) change({type:k});}}>{name}</button>)}
          </div>
          <p className="vpa-rules">
            <b>{service?"봉사시간 인정":"봉사시간 미인정"}</b>
            <span>{service?"자율·자치 및 진로활동 특기사항 기재 제외":"자율·자치 또는 진로활동 특기사항 기재"}</span>
            <span>{service?"행발에 활동명 기재 가능":"행발 반영 가능"}</span>
          </p>
        </div>
      </div>
      <div className="vp-basic">
        <label className="vpa-row"><strong>프로젝트명</strong>
          <input placeholder={service?"봉사 대상과 활동이 드러나는 제목":"탐구 대상과 주제가 드러나는 제목"} maxLength={120} readOnly={readOnly} value={p.title} onChange={e=>change({title:e.target.value})}/>
        </label>
        <label className="vpa-row"><strong>담당교사</strong>
          <select disabled={locked || !data.actor.reviewer} value={p.teacherId} onChange={e=>{
            const t=data.teachers.find(t=>t.id===e.target.value);
            change({teacherId:t?.id||"",teacherName:t?.name||""});
          }}><option value="">교사 선택</option>{data.teachers.map(t=><option key={t.id} value={t.id}>{t.name}{t.id===data.actor.id?" (나)":""}{data.teachers.some(x=>x.id!==t.id && x.name===t.name)?" · "+t.id:""}</option>)}</select>
        </label>
      </div>
      {locked && !readOnly && <p className="vp-warn">보고서 작성 후에는 유형, 명단, 담당교사를 바꿀 수 없습니다. 잘못 등록했다면 신청을 철회하고 다시 신청하세요.</p>}
    </section>
    <Participants data={data} members={p.members} locked={locked} update={members=>change({members})}/>
  </div>;
}
