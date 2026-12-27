import React, { useId, useState } from "react";
import ProjectPhotoEditor from "./ProjectPhotoEditor.jsx";
import { CalendarDays, ChevronDown, BookOpen, Camera, ClipboardCheck, Lightbulb, ListChecks, MessageSquareText, NotebookPen, Target, TrendingUp, Users } from "lucide-react";
import { memberRole } from "./projectMembers.js";
import { slotMinutes } from "./projectRules.js";
import "./projectWriting.css";

export const planFields = [
  ["purpose", "활동 목적"],
  ["method", "운영 방법"],
  ["expected", "기대 효과"],
];
// 학주프 최종 보고서의 소감은 학생별로 따로 적는다.
const reportFields = [["result", "활동 결과"]];
const serviceFields = [
  ["result", "실천 결과"],
  ["reflection", "실천 후 느낀 점"],
];

// 항목 이름은 색 글자 대신 아이콘이 붙은 이름표로 보여 준다. 입력란과 작성 예시가 같은 이름표를 쓴다.
const icons = {purpose:Target, method:ListChecks, expected:TrendingUp, result:ClipboardCheck, reflection:MessageSquareText, sessions:CalendarDays};
export function FieldTag({name, children, htmlFor}) {
  const Icon = icons[name];
  const Tag = htmlFor ? "label" : "b";
  return <Tag className="vp-tag" htmlFor={htmlFor}><Icon size={16} aria-hidden="true"/>{children}</Tag>;
}

// 학교 양식 한 쪽에 들어가는 분량. 넘어도 저장과 제출은 된다.
const SHORT=100;
function Length({value="",limit}) {
  const n=value.trim().length, long=n>limit;
  return <small data-long={long || undefined} title={"최대 3,000자"}>{n.toLocaleString("ko-KR")}자{limit && " · "+(long ? "줄이면 읽기 쉽습니다" : "권장 "+limit+"자")}</small>;
}

// 참고 문장은 화면에서만 보여 주고 프로젝트나 출력 문서에 넣지 않는다.
const guides = {
  service: {
    title: "쉬운 말로 만드는 도서관 이용 안내서",
    purpose: ["대상과 필요성", "신입생이 도서관에서 처음 책을 빌릴 때 겪는 어려움을 줄이고자 한다."],
    method: ["역할과 진행 순서", "조사팀이 자주 받는 질문을 모으면 제작팀이 그림과 쉬운 말로 안내서를 만든다."],
    expected: ["예상 변화", "신입생이 안내서를 보고 스스로 책을 빌리고 반납할 수 있다."],
    plan: "도서관에서 책을 빌리는 순서를 확인하고 각 단계에 맞는 그림을 그린다.",
    result: ["활동 성과와 변화", "대출과 반납 순서를 한 장에 담아 도서관 입구에 비치했다. 신입생의 의견을 듣고 반납함 위치를 추가했다."],
    reflection: ["배운 점과 개선점", "처음에는 그림만 있으면 충분하다고 생각했지만, 신입생과 함께 걸어 보니 방향 표시도 필요하다는 걸 알았다."],
    actual: "신입생이 안내서를 보고 책을 빌리는 과정을 관찰하고 헷갈린 부분을 기록했다.",
    observation: "신입생이 반납함을 찾지 못하는 모습을 보고 입구에서 반납함까지 가는 길을 화살표로 표시함.",
  },
  research: {
    title: "교실 환기와 이산화탄소 농도 탐구",
    purpose: ["탐구 동기와 질문", "쉬는 시간에 창문을 열어 두는 시간에 따라 교실의 이산화탄소 농도가 어떻게 달라지는지 알아본다."],
    method: ["비교 조건과 탐구 절차", "같은 인원이 있는 교실에서 창문을 5분, 10분씩 연다. 측정팀은 농도를 기록하고 분석팀은 변화량을 비교한다."],
    expected: ["예상 결과와 활용 방안", "측정값을 근거로 우리 반에 적합한 쉬는 시간 환기 방법을 제안할 수 있다."],
    plan: "같은 위치에 측정기를 두고 창문을 열기 전과 연 뒤의 농도를 기록한다.",
    result: ["자료 분석과 주요 결과", "교실 인원이 같은 날의 측정값을 비교했다. 창문을 5분 열었을 때보다 10분 열었을 때 농도 감소 폭이 더 컸다."],
    reflection: ["발견한 한계와 후속 과제", "처음 농도가 다르면 환기 후 수치만으로는 비교하기 어렵다는 걸 알았다. 다음에는 바람의 세기도 함께 기록하고 싶다."],
    actual: "환기 전후의 농도 차이를 계산하고 환기 시간별로 그래프를 그렸다.",
    observation: "환기 전 농도가 서로 다르다는 점을 짚고, 환기 전후의 농도 차이를 기준으로 그래프를 다시 그림.",
  },
};

function ExampleButton({type, open, toggle, controls, children}) {
  return <button type="button" data-kdn-bare className={"vpp-guide-btn "+type}
    aria-expanded={open} aria-controls={controls} onClick={toggle}>
    <BookOpen size={16}/>{children}<ChevronDown size={16} aria-hidden="true"/>
  </button>;
}

function Overview({project, readOnly, update, report=false, guided=false, single=false, hidden=false}) {
  const [expanded, setExpanded] = useState(guided);
  const [editing,setEditing]=useState("purpose");
  const open = expanded && !readOnly;
  const id = useId();
  const guide = guides[project.type];
  const serviceReport = report && project.type==="service";
  const fields = serviceReport ? serviceFields : report ? reportFields : planFields;
  return <section hidden={hidden} className={"vp-card vpw "+project.type}>
    <div className="vp-head">
      <h3><NotebookPen size={18}/>{serviceReport ? "실천 결과 및 느낀 점" : report ? "활동 결과" : "계획서 개요"}</h3>
      {!readOnly && !report && <span className="vpw-staff">한 칸에 한두 문장이면 충분합니다.</span>}
      {!readOnly && <ExampleButton type={project.type} open={open} controls={id}
        toggle={()=>setExpanded(!open)}>{open ? "예시 접기" : "작성 예시"}</ExampleButton>}
    </div>
    {single && <div className="vpf-parts" role="group" aria-label="작성할 항목">
      {fields.map(([key,label])=><button type="button" data-kdn-bare key={key}
        data-vp-part={key} aria-pressed={key===editing} onClick={()=>setEditing(key)}>
        {label}{!!project[key]?.trim() && <span aria-label="입력함"> ✓</span>}
      </button>)}
    </div>}
    <div className="vpw-layout" data-single={single || undefined} data-examples={open}>
      <div className="vpf-description">
        {fields.map(([key,label])=>{
          const input = id+"-"+key;
          const reflectionHelp = serviceReport && key==="reflection" && !readOnly;
          return <div key={key} className="vpw-field" hidden={single && key!==editing}>
            <div className="vpw-label"><FieldTag name={key} htmlFor={input}>{label}</FieldTag>
              {!readOnly && <Length value={project[key]} limit={report ? null : SHORT}/>}</div>
            <div className="vpw-entry">
              {reflectionHelp && <p id={input+"-help"}>참여 학생 {project.members.length}명 모두의 느낀 점을 이름과 함께 한 명씩 줄을 바꿔 작성하세요.</p>}
              <textarea id={input} rows={report?3:2} maxLength={3000} required readOnly={readOnly} data-vp-field={key}
                aria-describedby={[reflectionHelp && input+"-help",open && input+"-example"].filter(Boolean).join(" ") || undefined}
                value={project[key] || ""} placeholder={readOnly ? "미작성" : guide[key][0]}
                onChange={e=>update({[key]:e.target.value})}/>
            </div>
          </div>;
        })}
      </div>
      <aside hidden={!open} className="vpw-example" id={id}>
        <div className="vpw-example-head"><b><Lightbulb size={16} aria-hidden="true"/>작성 예시</b><strong>{guide.title}</strong></div>
        {fields.map(([key,label])=><section key={key} hidden={single && key!==editing}><FieldTag name={key}>{label}</FieldTag>
          <p id={id+"-"+key+"-example"}>{guide[key][1]}</p></section>)}
        {!guided && <section><FieldTag name="sessions">회차별 활동</FieldTag><p>{report ? guide.actual : guide.plan}</p></section>}
      </aside>
    </div>
  </section>;
}

function Participation({project, accepted, readOnly, update, duration}) {
  const {members=[], observations={}, type} = project;
  const [open, setOpen] = useState(false);
  const id = useId();
  return <section className={"vp-card vpw "+type}>
    <div className="vp-head">
      <h3><Users size={18}/>학생별 참여 내역</h3>
      {type==="service" && <span className="vpw-staff">개별 관찰 기록은 보고서에 출력되지 않습니다.</span>}
      {!readOnly && <ExampleButton type={type} open={open} controls={id} toggle={()=>setOpen(!open)}>
        관찰 예시
      </ExampleButton>}
    </div>
    {!readOnly && <div hidden={!open} className="vpw-example vpw-observation" id={id}>
      <div className="vpw-example-head"><b><Lightbulb size={16} aria-hidden="true"/>관찰 예시</b><strong>직접 관찰한 행동과 그 결과를 적으세요.</strong></div>
      <section><p>{guides[type].observation}</p></section>
    </div>}
    <div className="vp-tablewrap">
      <table aria-label="학생별 참여 내역" className="vpf-people">
        <thead><tr><th scope="col">학번</th><th scope="col">이름</th><th scope="col">참여</th>
          <th scope="col">활동 시간</th><th scope="col">개별 관찰 기록{!readOnly && " (선택)"}</th></tr></thead>
        <tbody>{members.map(({sid,name})=>{
          const present = accepted.filter(s=>!s.absent?.includes(sid));
          return <tr key={sid}>
            <td>{sid}</td><th scope="row">{name}{memberRole(project,{sid})!=="참여" && <small> {memberRole(project,{sid})}</small>}</th><td>{present.length}회</td>
            <td>{duration(present.reduce((m,s)=>m+slotMinutes(s),0))}</td>
            <td>{readOnly ? <div className="vpf-text">{observations[sid] || "—"}</div> :
              <textarea aria-label={sid+" "+name+" 개별 관찰 기록"} maxLength={1500} rows={1}
                placeholder="관찰한 행동과 변화" aria-describedby={open ? id : undefined}
                value={observations[sid] || ""} onChange={e=>update({observations:{...observations,[sid]:e.target.value}})}/>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </section>;
}

export function PlanOverview(props) {
  return <Overview {...props}/>;
}

export function ReportOverview(props) {
  const {project,update,readOnly,photoState={}}=props;
  const service = project.type==="service";
  return <>
    {!service && <Overview {...props} report/>}
    {(!readOnly || project.photoCount>0 || project.photos?.length>0) && <section data-vp-photos tabIndex={-1}>
      {photoState.awaiting ?
        <div className="vp-head">
          <h3><Camera size={18}/>활동 사진 {project.photoCount}장</h3>
          {photoState.photoError?<><p role="alert" className="vp-warn">{photoState.photoError}</p>
            <button type="button" data-kdn-bare className="vp-btn" onClick={photoState.refreshPhotos}>사진 다시 불러오기</button></>
            :<span role="status">사진 불러오는 중…</span>}
        </div> :
        <ProjectPhotoEditor key={project.id} photos={project.photos || []} readOnly={readOnly} service={service}
          onChange={photos=>update({photos,photoCount:photos.length})} onBusy={photoState.onBusy}/>}
    </section>}
    {service && <Overview {...props} report/>}
    {service && <Participation {...props}/>}
  </>;
}
