import React,{useLayoutEffect,useRef,useState} from "react";
import { FileDown, FileInput, FileText, Printer, RotateCcw, X } from "lucide-react";
import { certificateDefaults } from "./serviceForms.js";
import { serviceAreas, serviceSource } from "./serviceSources.js";
import { formatMinutes } from "./projectFlow.js";
import "./projectCertificate.css";

const formats=[["hwp","HWP 다운로드",FileDown],["hwpx","HWPX 다운로드",FileDown],["pdf","PDF 다운로드",FileText],["print","인쇄",Printer]];
const asTime=n=>({hour:String(Math.floor(n/60)),minute:String(n%60)});
const readTime=({hour,minute})=>/^\d+$/.test(hour) && /^\d{1,2}$/.test(minute) && +minute<60 ? +hour*60+Number(minute) : NaN;

export default function ProjectCertificate({project,format,onOutput,close}) {
  const modal=useRef(null);
  const [{participants,options,plan}]=useState(()=>certificateDefaults(project));
  const initial=()=>Object.fromEntries(participants.map(m=>[m.sid,asTime(m.limit)]));
  const [values,setValues]=useState(initial);
  const [form,setForm]=useState(options);
  const imported=useRef(options);
  const [sources]=useState(()=>[["plan","계획서"],["actual","보고서"]].map(([field,label])=>
    ({label,details:serviceSource(project,field)})));
  const [running,setRunning]=useState(false);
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
  const reason=bad ? bad.sid+" 학생의 인정 시간을 확인하세요." : !count ? "인정 시간이 있는 학생이 없습니다." :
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
  function adjust(m,k,e){
    setValues({...values,[m.sid]:{...values[m.sid],[k]:e.target.value}});
  }
  async function run(kind){
    if(reason || running)return;
    setRunning(true);setError("");setMessage("");
    try {
      await onOutput(kind,{...form,minutes});
      if(kind!=="print")setMessage("확인서 "+kind.toUpperCase()+" 파일을 만들었습니다.");
    } catch(e){setError(e.message||"확인서를 만들지 못했습니다.");}
    finally{setRunning(false);}
  }
  const review=project.status!=="approved";
  return <dialog className="vp-cert" aria-label="봉사활동 실시 확인서" ref={modal}
    onCancel={e=>{e.preventDefault();if(!running)close();}}
    onChange={()=>{setError("");setMessage("");}}>
    <header className="vp-head">
      <div><h2>봉사활동 실시 확인서</h2><span className="vp-badge">{review?"심의 전 · 검토용":"확정"}</span>
        {project.preview && <span className="vp-badge amber">연습용</span>}</div>
      <button type="button" className="vp-btn small plain" data-kdn-bare onClick={close} disabled={running} aria-label="확인서 닫기"><X size={19}/></button>
    </header>
    <fieldset disabled={running}>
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
      <div className="vp-head">
        <h3>학생별 인정 시간 <b>{count}명</b></h3>
        <button type="button" data-kdn-bare className="vp-btn small" onClick={()=>{setValues(initial());setError("");setMessage("");}}>
          <RotateCcw size={15}/>출결 기준으로 초기화</button>
      </div>
      {capped>0 && <p className="vp-warn">계획 시간을 초과한 {capped}명은 이 확인서에서 최대 {formatMinutes(plan)}까지 인정할 수 있습니다. 기존 실적은 그대로 유지됩니다.</p>}
      <div className="vp-tablewrap">
        <table aria-label="학생별 봉사 인정 시간">
          <colgroup><col style={{width:"16%"}}/><col/><col style={{width:"20%"}}/><col style={{width:"36%"}}/></colgroup>
          <thead><tr><th>학번</th><th>성명</th><th>참여 시간</th><th>인정 시간</th></tr></thead>
          <tbody>{participants.map(m=><tr key={m.sid}>
            <td>{m.sid}</td><th scope="row">{m.name}</th><td>{formatMinutes(m.attendance)}</td>
            <td><div className="vpc-time">
              {[["hour","시간"],["minute","분"]].map(([key,label])=><label key={key}>
                <input type="number" min="0" step="1" inputMode="numeric" max={key==="hour"?Math.floor(m.limit/60):59}
                  aria-label={m.sid+" 인정 "+label} aria-invalid={invalid(m)} value={values[m.sid][key]}
                  onChange={e=>adjust(m,key,e)}/>{label}</label>)}
            </div>
            {invalid(m) ? <strong role="alert">최대 {formatMinutes(m.limit)} · 분은 0~59</strong> :
              minutes[m.sid]===0 ? <small>명단 제외</small> : null}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="vp-note">계획과 실제 참여 시간 범위에서 조정하세요. 0시간인 학생은 명단에서 빠집니다. 입력값은 이 확인서에만 적용됩니다.</p>
    </fieldset>
    <footer className="vp-actions">
      <span role={error?"alert":"status"}>{running?"문서를 만드는 중입니다.":error||reason||message}</span>
      {formats.map(([key,label,Icon])=><button type="button" key={key} data-kdn-bare
        className={"vp-btn"+(key===format?" primary":"")} disabled={!!reason||running} onClick={()=>run(key)}>
        <Icon size={16}/>{label}</button>)}
    </footer>
  </dialog>;
}
