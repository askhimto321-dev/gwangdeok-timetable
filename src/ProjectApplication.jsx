import React,{useId,useState} from "react";
import { Ban, Check, ChevronDown, Search, Users, ClipboardList, BookOpen, HandHeart, Microscope, FolderInput, PenLine, Shapes, UserRound } from "lucide-react";
import { memberRole,setMemberRole,sidProblem,toggleMember } from "./projectMembers.js";
import { projectCall } from "./projectClient.js";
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

function Participants({data,project:p,locked,change,original}){
  const [search,setSearch]=useState("");
  const [source,setSource]=useState(p.previousMembers?.length?2026:data.year);
  const [prior,setPrior]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
  const canLoad=data.prepare && data.actor.admin && !locked && (!p.id || p.status==="draft");
  const isPrevious=source===2026;
  const members=isPrevious?p.previousMembers||[]:p.members;
  const roster=isPrevious?prior?.roster||[]:data.roster;
  const excluded=isPrevious?prior?.rosterExcluded:data.rosterExcluded;
  const canDraft=data.prepare && data.actor.admin && !locked && !members.length;
  const chosen=new Set(members.map(s=>s.sid));
  const hits=roster.filter(s=>[s.sid,s.name].some(t=>t.includes(search.trim())));
  const empty=!roster.length && !members.length;
  const editing=!locked && (!isPrevious || canLoad);
  const oldList=original?.previousMembers?.length?original.previousMembers:[];
  async function loadPrevious(){
    if(loading || !canLoad) return;
    setLoading(true);setError("");
    try{
      const result=await projectCall({op:"previousRoster"},{prepare:true});
      if(result.rosterYear!==2026 || !Array.isArray(result.roster))throw new Error("2026학년도 명단을 확인할 수 없습니다.");
      setPrior(result);setSource(2026);setSearch("");
    }catch(e){setError(e.message || "2026학년도 명단을 불러오지 못했습니다.");}
    finally{setLoading(false);}
  }
  function useCurrent(){
    if(!isPrevious) return;
    if(members.length && !window.confirm("2027학년도 명단에서 학생과 역할을 다시 지정할까요? 저장한 2026학년도 명단은 신청 등록을 마치기 전까지 유지됩니다."))return;
    setSearch("");setSource(data.year);setError("");
    if(members.length)change({previousMembers:[],deputySid:""});
  }
  function update({members:list,deputySid}){
    if(!editing)return;
    change(isPrevious?{members:[],previousMembers:list,deputySid}:{members:list,previousMembers:[],deputySid});
  }
  function toggle(s){
    update(toggleMember(members,p.deputySid||"",s));
  }
  function addMatch(e){
    if(e.key!=="Enter" || e.nativeEvent.isComposing || !search.trim()) return;
    e.preventDefault();
    if(!editing || hits.length!==1 || chosen.has(hits[0].sid)) return;
    toggle(hits[0]);
    setSearch("");
  }
  return <section className="vp-card" data-vp-guide="members">
    <div className="vp-head">
      <h3><Users size={18}/>참여 학생 <span className="vpa-count" aria-live="polite">{members.length}명</span></h3>
      {editing && !!members.length && <span className="vp-note">역할 선택 · 대표 1명, 부대표 최대 1명</span>}
    </div>
    {(canLoad || isPrevious || oldList.length>0) && <div className="vpa-source">
      <b>{source}학년도 명단</b>
      {canLoad && (!isPrevious || !prior) && <button type="button" data-kdn-bare className="vp-btn small"
        disabled={loading || !!p.members.length} onClick={loadPrevious}>
        <FolderInput size={16}/>{loading?"불러오는 중…":"2026 명단 불러오기"}</button>}
      {isPrevious && !locked && <button type="button" data-kdn-bare className="vp-btn small" data-vp-convert disabled={loading || !data.roster.length} onClick={useCurrent}>
        2027 명단으로 전환</button>}
      {isPrevious && <span>{data.roster.length?"2026학번은 초안에만 사용":"2027 명단 등록 대기 중"}</span>}
      {canLoad && p.members.length>0 && <span>2027 학생을 모두 제외하면 2026 명단 선택 가능</span>}
      {isPrevious && !prior && !locked && canLoad && <span>추가하려면 명단 불러오기</span>}
      {!isPrevious && oldList.length>0 && <div className="vpa-prior">
        <strong>기존 신청 명단</strong>{oldList.map(m=><span key={m.sid}>{m.sid} {m.name} · {memberRole(original,m)}</span>)}
      </div>}
    </div>}
    {error && <p className="vp-warn" role="alert">{error}</p>}
    {excluded>0 && <p className="vp-warn">학번이나 이름 확인이 필요한 {excluded}명을 제외했습니다. 학교 명단을 먼저 정정하세요.</p>}
    {empty ?
      <div className="vpa-row vpa-empty">
        <strong>학교 명단</strong>
        <div>{isPrevious?<p>불러올 수 있는 2026학년도 학생이 없습니다.</p>:canDraft?<><b>신청·계획 초안 저장 가능</b>
          <p>제출 전 {data.year}학번 확인 필요</p></>:
          <p>{data.year}학년도 학생 명단이 없습니다. {!locked && "학교 명단을 등록한 뒤 참여 학생을 선택하세요."}</p>}</div>
      </div> :
      <div className={"vp-members"+(!editing?" locked":isPrevious && !prior?" reference":"")}>
        {editing && (!isPrevious || !!prior) && <div>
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
            {!hits.length && <p className="vp-note">{roster.length?"일치하는 학생이 없습니다.":"학년도 학생 명단이 필요합니다."}</p>}
            {hits.length>60 && <p className="vp-note">검색하면 더 많은 학생을 찾을 수 있습니다.</p>}
          </div>
        </div>}
        <div className="vpa-roster">
          <div className="vpa-roster-head" aria-hidden="true"><span>순번</span><span>학번</span><span>이름</span><span>역할</span>{editing && <span>제외</span>}</div>
          <div className="vp-picks" role={members.length?"list":"group"} aria-label="선택한 참여 학생">
            {!members.length && <p className="vp-note">학교 명단에서 참여 학생을 선택하세요.</p>}
            {members.map((s,i)=>{
              const wrong=isPrevious?sidProblem(s) || prior && sidProblem(s,prior.roster):sidProblem(s,data.roster);
              return <div key={s.sid} role="listitem" data-order={i+1}>
              <span>{s.sid}</span>
              <span>{s.name}
                {wrong && <b className="vpa-mismatch">{wrong}</b>}
              </span>
              <span>{editing?<select aria-label={s.sid+" "+s.name+" 역할"} className="vpa-role" data-role={memberRole(p,s)}
                value={!i?"대표":s.sid===p.deputySid?"부대표":"참여"}
                onChange={e=>update(setMemberRole(members,p.deputySid||"",s.sid,e.target.value))}
                disabled={!i} title={!i?"다른 학생의 역할을 대표로 선택하면 변경됩니다.":undefined}>
                <option>대표</option><option>부대표</option><option>참여</option>
              </select>:<strong className="vpa-badge" data-role={memberRole(p,s)}>{memberRole(p,s)}</strong>}</span>
              {editing && <span><button type="button" data-kdn-bare aria-label={s.sid+" 제외"} onClick={()=>toggle(s)}>제외</button></span>}
            </div>;})}
          </div>
        </div>
      </div>}
  </section>;
}

export default function ProjectApplication({data,project:p,onChange,readOnly}){
  const [guide,setGuide]=useState(false);
  const guideId=useId();
  const change=patch=>onChange({...p,...patch});
  const locked=readOnly || !!(p.actual.length || p.photoCount || p.result || p.reflection || [p.observations,p.reflections,p.records,p.credits].some(v=>v && Object.keys(v).length));
  const service=p.type==="service";
  return <div className="vp-stack vpa">
    <section className="vp-card" data-vp-guide="application">
      <div className="vp-head">
        <h3><ClipboardList size={18}/>신청 정보</h3>
        <button type="button" data-kdn-bare className="vpp-guide-btn" aria-expanded={guide}
          aria-controls={guide?guideId:undefined} title="프로젝트명 예시와 기재 안내" onClick={()=>setGuide(v=>!v)}>
          <BookOpen size={16}/>작성 예시<ChevronDown size={16} aria-hidden="true"/>
        </button>
      </div>
      {guide && <ApplicationGuide id={guideId} service={service}/>}
      <div className="vpa-row vpa-kind">
        <strong><Shapes size={17} aria-hidden="true"/>프로젝트 유형</strong>
        <div>
          <div className="vp-type" role="group" aria-label="프로젝트 유형">
            {Object.entries(typeLabels).map(([k,name])=>
              <button key={k} type="button" data-kdn-bare disabled={locked} aria-pressed={p.type===k} onClick={()=>{if(p.type!==k) change({type:k});}}>{k==="service"?<HandHeart size={18}/>:<Microscope size={18}/>}{name}</button>)}
          </div>
          <p className="vpa-rules">
            <b data-ok={service}>{service?<Check size={15} aria-hidden="true"/>:<Ban size={15} aria-hidden="true"/>}{service?"봉사시간 인정":"봉사시간 미인정"}</b>
            <span>{service?"자율·자치 / 진로 특기사항 제외":"자율·자치 또는 진로 특기사항 기재"}</span>
            <span>{service?"행발에 활동명 기재 가능":"행발 반영 가능"}</span>
          </p>
        </div>
      </div>
      <div className="vp-basic">
        <label className="vpa-row"><strong><PenLine size={17} aria-hidden="true"/>프로젝트명</strong>
          <input placeholder={service?"봉사 대상과 활동이 드러나는 제목":"탐구 대상과 주제가 드러나는 제목"} maxLength={120} readOnly={readOnly} value={p.title} onChange={e=>change({title:e.target.value})}/>
        </label>
        <label className="vpa-row"><strong><UserRound size={17} aria-hidden="true"/>담당교사</strong>
          <select disabled={locked || !data.actor.reviewer} value={p.teacherId} onChange={e=>{
            const t=data.teachers.find(t=>t.id===e.target.value);
            change({teacherId:t?.id||"",teacherName:t?.name||""});
          }}><option value="">교사 선택</option>{data.teachers.map(t=><option key={t.id} value={t.id}>{t.name}{t.id===data.actor.id?" (나)":""}{data.teachers.some(x=>x.id!==t.id && x.name===t.name)?" · "+t.id:""}</option>)}</select>
        </label>
      </div>
      {locked && !readOnly && <p className="vp-warn">보고서 작성 후 유형·명단·담당교사 변경 불가</p>}
    </section>
    <Participants data={data} project={p} locked={locked} change={change} original={data.projects.find(q=>q.id===p.id)}/>
  </div>;
}
