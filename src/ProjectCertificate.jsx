import React,{useLayoutEffect,useRef,useState} from "react";
import { FileDown, FileInput, FileText, Printer, Save, X } from "lucide-react";
import { certificateDefaults } from "./serviceForms.js";
import { serviceAreas, serviceSource } from "./serviceSources.js";
import { formatMinutes } from "./projectFlow.js";
import { HoursEditor, asTime, readTime } from "./ProjectHours.jsx";
import "./projectCertificate.css";

const formats=[["hwp","HWP 다운로드",FileDown],["hwpx","HWPX 다운로드",FileDown],["pdf","PDF 다운로드",FileText],["print","인쇄",Printer]];

const hoursNote={
  free:"여기서 고친 시간은 이 확인서에만 적용됩니다. 계속 쓸 시간은 봉사시간 탭에서 저장하세요.",
  edit:"저장하면 확정 기록과 학생 실적에도 반영됩니다.",
  tab:"확정된 시간은 봉사시간 탭에서 고칩니다.",
  locked:"확정된 시간은 관리자나 검토 담당자가 고칩니다.",
};

export default function ProjectCertificate({project,format,onOutput,close,hours="free",saveHours}) {
  const modal=useRef(null);
  const [{participants,options,plan}]=useState(()=>certificateDefaults(project));
  const [values,setValues]=useState(()=>Object.fromEntries(participants.map(m=>[m.sid,asTime(options.minutes[m.sid])])));
  const [form,setForm]=useState(options);
  const imported=useRef(options);
  const [sources]=useState(()=>[["plan","계획서"],["actual","보고서"]].map(([field,label])=>
    ({label,details:serviceSource(project,field)})));
  const [running,setRunning]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  useLayoutEffect(()=>{
    const el=modal.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  const minutes=Object.fromEntries(participants.map(m=>[m.sid,readTime(values[m.sid])]));
  const invalid=m=>!Number.isInteger(minutes[m.sid]) || minutes[m.sid]>m.limit;
  const capped=participants.filter(m=>m.attendance>m.limit).length;
  const count=participants.filter(m=>!invalid(m) && minutes[m.sid]>0).length;
  const bad=participants.find(invalid);
  const last=project.actual.map(s=>s.date).sort().at(-1);
  const recorded=certificateDefaults(project).options.minutes;
  const unsaved=hours==="edit" && participants.some(m=>minutes[m.sid]!==recorded[m.sid]);
  const reason=bad ? bad.sid+" 학생의 인정 시간을 확인하세요." : unsaved ? "고친 인정 시간을 먼저 저장하세요." : !count ? "인정 시간이 있는 학생이 없습니다." :
    !form.area ? "봉사 영역을 선택하세요." : !form.date || form.date<last ? "마지막 활동일 당일이나 그 이후를 선택하세요." :
    !form.place.trim() || !form.content.trim() ? "장소와 활동 내용을 입력하세요." : "";
  const field=key=>({value:form[key],onChange:e=>setForm({...form,[key]:e.target.value})});
  function loadDetails({label,details}){
    // 원문에 없는 항목은 유지한다. 수기로 수정한 값이 바뀔 때만 확인한다.
    const entries=Object.entries(details).filter(([,value])=>value);
    if(entries.some(([key,value])=>form[key]!==imported.current[key] && form[key]!==value) &&
      !window.confirm("직접 수정한 항목을 "+label+"의 내용으로 바꿀까요?"))return;
    const patch=Object.fromEntries(entries);
    setForm({...form,...patch});
    imported.current={...imported.current,...patch};
    setError("");
    setMessage(label+"에서 불러왔습니다."+(entries.length<3?" 빈 항목은 기존 값을 유지합니다.":""));
  }
  async function run(kind){
    if(reason || running)return;
    setRunning("문서를 만드는 중입니다.");setError("");setMessage("");
    try {
      await onOutput(kind,{...form,minutes});
      if(kind!=="print")setMessage("확인서 "+kind.toUpperCase()+" 파일을 만들었습니다.");
    } catch(e){setError(e.message||"확인서를 만들지 못했습니다.");}
    finally{setRunning("");}
  }
  async function save(){
    if(bad || !unsaved || running)return;
    setRunning("인정 시간을 저장하는 중입니다.");setError("");setMessage("");
    try {
      await saveHours(minutes);
      setMessage("인정 시간을 저장했습니다.");
    } catch(e){setError(e.message||"인정 시간을 저장하지 못했습니다.");}
    finally{setRunning("");}
  }
  const leave=()=>{
    if(!running && (!unsaved || window.confirm("저장하지 않은 인정 시간이 있습니다. 저장하지 않고 닫을까요?")))close();
  };
  const review=project.status!=="approved";
  return <dialog className="vp-cert" aria-label="봉사활동 실시 확인서" ref={modal}
    onCancel={e=>{e.preventDefault();leave();}}
    onChange={()=>{setError("");setMessage("");}}>
    <header className="vp-head">
      <div><h2>봉사활동 실시 확인서</h2><span className="vp-badge">{review?"심의 전 · 검토용":"확정"}</span>
        {project.preview && <span className="vp-badge amber">연습용</span>}</div>
      <button type="button" className="vp-btn small plain" data-kdn-bare onClick={leave} disabled={!!running} aria-label="확인서 닫기"><X size={19}/></button>
    </header>
    <fieldset disabled={!!running}>
      <div className="vpc-meta"><strong>{project.title}</strong><span>{project.teacherName} 선생님</span>
        {!!plan && <span>계획 {formatMinutes(plan)}</span>}</div>
      <div className="vpc-import" role="group" aria-label="확인서에 불러올 문서">
        <strong>봉사 영역·장소·내용</strong>
        {sources.map(source=><button key={source.label} type="button" className="vp-btn small" data-kdn-bare
          disabled={!Object.values(source.details).some(Boolean)} onClick={()=>loadDetails(source)}>
          <FileInput size={15} aria-hidden="true"/>{source.label}에서 불러오기</button>)}
      </div>
      <div className="vpc-settings">
        <label>단체 봉사 구분<select {...field("curriculum")}><option value="outside">학교 교육과정 외</option><option value="inside">정규 교육과정 내</option></select></label>
        <label>봉사 영역<select {...field("area")} required><option value="">영역 선택</option>
          {serviceAreas.map(a=><option key={a}>{a}</option>)}</select></label>
        <label>확인일<input type="date" min={last} {...field("date")} required/></label>
        <label>활동 장소<textarea rows={2} {...field("place")} required/></label>
        <label className="vpc-content">활동 내용<textarea rows={2} {...field("content")} required/></label>
      </div>
      <div className="vpc-hours"><h3>학생별 인정 시간 <b>{count}명</b></h3>
        {hours==="edit" && <button type="button" className="vp-btn small primary" data-kdn-bare disabled={!unsaved||!!bad} onClick={save}>
          <Save size={15} aria-hidden="true"/>인정 시간 저장</button>}</div>
      <HoursEditor rows={participants} values={values} readOnly={hours==="tab"||hours==="locked"} setValues={next=>{setValues(next);setError("");setMessage("");}}>
        {capped>0 && <p className="vp-warn">계획 시간을 넘긴 {capped}명은 최대 {formatMinutes(plan)}까지 인정됩니다.</p>}
      </HoursEditor>
      <p className="vp-note">{hoursNote[hours]}</p>
    </fieldset>
    <footer className="vp-actions">
      <span role={error?"alert":"status"}>{running||error||reason||message}</span>
      {formats.map(([key,label,Icon])=><button type="button" key={key} data-kdn-bare
        className={"vp-btn"+(key===format?" primary":"")} disabled={!!reason||!!running} onClick={()=>run(key)}>
        <Icon size={16}/>{label}</button>)}
    </footer>
  </dialog>;
}
