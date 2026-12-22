import React from "react";
import { ArrowUpRight, ChevronRight, FolderOpen, Lightbulb, NotebookPen, Printer } from "lucide-react";
import { doneNow, dutyBase, dutyPartNo, groupSteps, schoolYearOf } from "./handover.js";
import "./handoverDocument.css";

// 출력 창에는 현재의 인계서 본문만 복제한다. 학교 자료와 입력값은 HTML로 해석하지 않는다.
async function printDocument(article, title, showToast) {
  const page = window.open("", "_blank");
  if (!page) {
    showToast("인계서 인쇄를 위해 팝업을 허용해 주세요.", "error");
    return;
  }
  page.opener = null;
  const doc = page.document;
  doc.documentElement.lang = "ko";
  doc.title = title + " 업무 인계서";
  const style = doc.createElement("style");
  style.textContent = `
    @page{size:A4 portrait;margin:13mm}
    *{box-sizing:border-box}
    body{width:183mm;margin:0 auto;color:#142d40;font:10.5pt/1.6 Pretendard,"Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
    h2,h3,h4,p{margin:0}
    p{white-space:pre-wrap;orphans:3;widows:3}
    h2{font-size:19pt;line-height:1.35}
    h2 span{font-weight:600}
    h3{margin:0 0 6pt;font-size:12pt}
    h3{break-after:avoid}
    .doc-caution+.doc-memo{margin-top:12pt}
    svg,button.doc-print,.doc-badge{display:none}
    .doc-heading{border-bottom:1.5pt solid;padding-bottom:8pt}
    .doc-name{display:flex;align-items:baseline;gap:6pt;justify-content:space-between;flex-wrap:wrap}
    .doc-name>strong{font-size:10pt;color:#4e6474}
    .doc-edition,.doc-month b,.doc-archive{color:#87491f}
    .doc-roles,.doc-columns{display:grid;grid-template-columns:1fr 1fr;gap:14pt}
    .doc-roles{padding:10pt;border:1px solid #d8ccbf;margin:10pt 0 16pt}
    .doc-role{break-inside:avoid}
    .doc-role:only-child{grid-column:1/-1}
    .doc-intro{margin:12pt 0}
    .doc-caution{border-left:3pt solid #ca966b;padding:6pt 10pt;background:#faf5ec;print-color-adjust:exact}
    button{color:inherit;background:none;border:none;font:inherit;text-align:left;padding:0}
    .doc-month,.doc-archive{display:flex;gap:8pt;padding:6pt 0;width:100%;border-top:1px solid #d8ccbf;break-inside:avoid}
    .doc-month b{min-width:41pt}
    .doc-month small{display:block;color:#4e6474;font-size:9pt;font-weight:600}
    .doc-more{white-space:nowrap;font-weight:500}
    .doc-archive{margin-top:10pt}
    .doc-person{font-weight:700}
    .doc-muted{color:#647584}
  `;
  doc.head.append(style);
  const paper = doc.importNode(article, true);
  doc.body.append(paper);
  // 빈 출력 창에서는 상대 경로의 글꼴을 못 불러올 수 있어 원래 창에서 먼저 읽는다.
  try {
    const face = new FontFace("Pretendard", 'url("/fonts/PretendardVariable-1.3.9.woff2")', { weight: "100 750" });
    const loaded = await Promise.race([face.load(), new Promise(resolve => setTimeout(resolve, 3000))]);
    if (loaded && !page.closed) doc.fonts.add(loaded);
  } catch { /* 네트워크가 끊겨도 기기 글꼴로 출력 */ }
  if (page.closed) return;
  // 일반적인 인계서는 한 장으로 맞추고, 긴 원고는 읽을 수 있는 크기에서 다음 장으로 넘긴다.
  doc.body.style.zoom = String(Math.min(1, Math.max(.85, 1010 / Math.max(1, paper.offsetHeight))));
  page.focus();
  page.print();
}

function DocumentField({ label, value, placeholder, rows = 2, onChange, onBlur }) {
  return <label className="doc-field">
    <span>{label}</span>
    <textarea value={value || ""} rows={rows} placeholder={placeholder} onChange={e => onChange(e.target.value)} onBlur={onBlur}/>
  </label>;
}

export default function HandoverDocument({
  task, duty, dept, role, roleLabel, siblings = [], people = [], year, canEdit, canEditOf, editDuty,
  edit, editing, onMonth, onFiles, showToast,
}) {
  const article = React.useRef(null);
  const [parts, setParts] = React.useState({});
  const writing = canEdit && editing;
  const shared = duty.group && siblings.filter(s => s.duty.group === duty.group);
  const entries = shared?.length > 1 ? shared : [{ duty, role }];
  const base = entries.length > 1 ? dutyBase(duty.text) || duty.text : duty.text;
  const split = base.match(/^([^()]+?)\s*\(([^()]+)\)$/);
  const heading = split ? split[1] : base;
  const groups = groupSteps(task.steps);
  const hasCaution = !!task.must?.trim();
  const hasMemo = !!task.changes?.trim();
  const files = task.links.length + task.files.length + task.steps.reduce((n, step) => n + step.files.length + step.links.length, 0);
  const update = key => value => edit(current => ({ ...current, [key]: value }));
  // 역할 설명은 인계서가 아닌 기존 업무분장에 속하므로 본인이 편집할 수 있는 항목에만 쓴다.
  const assignedText = id => {
    const own = task.steps.filter(step => !id || step.who === id);
    if (own.length) return (own[0].title || "제목 없는 단계") + (own.length > 1 ? " 외 " + (own.length - 1) + "건" : "");
    const together = task.steps.filter(step => step.who === "all").length;
    return together ? "함께 맡은 단계 " + together + "건" : "개별 배정된 단계가 없습니다.";
  };
  const roles = entries.map(({ duty: d, role: r }) => {
    const no = entries.length > 1 ? dutyPartNo(d.text) : "";
    const name = r.ownerName || r.title || (d.id === duty.id && roleLabel) || "담당 미정";
    return {
      id: d.id, label: no ? no + "번 · " + name : name,
      part: parts[d.id] ?? d.part, saved: d.part, writable: writing && canEditOf(r, d),
      fallback: assignedText(no ? d.id : people.length ? "t:" + r.ownerId : ""),
    };
  });
  if (!shared && people.length) {
    for (const person of people) {
      if (person.id === "t:" + role.ownerId) continue;
      roles.push({ id: person.id, label: person.label + " · 공동 편집", fallback: assignedText(person.id) });
    }
  }
  const savePart = async item => {
    if (!item.writable || item.part === item.saved) return;
    try {
      if (!await editDuty(item.id, { part: item.part.trim() })) return;
      setParts(previous => {
        if (previous[item.id] !== item.part) return previous;
        const next = { ...previous };
        delete next[item.id];
        return next;
      });
    } catch {
      showToast("담당 업무를 저장하지 못했습니다. 내용을 다시 확인해 주세요.", "error");
    }
  };
  return <section className="ho-document" aria-label="한 장 인계서">
    <div className="doc-layout" data-writing={writing || undefined}>
      {writing && <section className="doc-editor" aria-label="인계서 작성">
        <div className="doc-editor-head"><h3>인계서 작성</h3><span>실시간 미리보기</span></div>
        <DocumentField label="업무 개요" value={task.summary} rows={3} placeholder="무엇을 언제까지 준비해야 하나요?" onChange={update("summary")}/>
        {roles.filter(item => item.writable).map(item =>
          <DocumentField key={item.id} label={"담당 업무 · " + item.label} value={item.part} placeholder="이 담당자가 맡는 일"
            onChange={value => setParts(previous => ({ ...previous, [item.id]: value }))} onBlur={() => savePart(item)}/>
        )}
        <DocumentField label="먼저 확인할 내용" value={task.must} rows={3} placeholder="놓치기 쉬운 절차나 주의사항을 적어 주세요." onChange={update("must")}/>
        <DocumentField label="후임자에게 남길 메모" value={task.changes} rows={3} placeholder="달라진 점과 내년 제안을 적어 주세요." onChange={update("changes")}/>
      </section>}
      <article className="doc-paper" aria-label={writing ? "인계서 미리보기" : "업무 인계서"} ref={article}>
        <div className="doc-heading">
          <div className="doc-edition">
            <span>{year || schoolYearOf()}학년도　/　{dept?.name}</span>
            <button className="doc-print" data-kdn-bare type="button" onClick={() => printDocument(article.current, base, showToast)}>
              <Printer size={15} aria-hidden="true"/> 한 장 인쇄
            </button>
          </div>
          <div className="doc-name"><h2>{heading} <span>업무 인계서</span></h2>{split && <strong>{split[2]}</strong>}</div>
        </div>
        <p className={task.summary ? "doc-intro" : "doc-intro doc-muted"}>{task.summary || "업무 개요가 아직 없습니다."}</p>
        <div className="doc-roles">
          {roles.map(item => <div key={item.id} className="doc-role">
            <div className="doc-person"><span className="doc-badge" aria-hidden="true"/>{item.label}</div>
            <p>{item.part || item.fallback}</p>
          </div>)}
        </div>
        <div className="doc-columns">
          <section className="doc-schedule">
            <h3>연간 진행 순서</h3>
            {!groups.length && <p className="doc-muted">등록된 단계가 없습니다.</p>}
            {groups.map(({ month, label, steps }) => <button key={month} type="button" data-kdn-bare className="doc-month" onClick={() => onMonth(month)}>
              <b>{label}</b>
              <span className="doc-stage">
                <strong>{steps[0].title || "제목 없는 단계"}{steps.length > 1 && <span className="doc-more"> 외 {steps.length - 1}건</span>}</strong>
                <small>{steps.filter(step => doneNow(step)).length} / {steps.length} 완료</small>
              </span>
              <ChevronRight aria-hidden="true" size={15}/>
            </button>)}
          </section>
          <section className="doc-notes">
            {hasCaution && <div className="doc-caution">
              <h3><Lightbulb size={19} aria-hidden="true"/>먼저 확인할 내용</h3>
              <p>{task.must}</p>
            </div>}
            {(hasMemo || !hasCaution) && <div className="doc-memo">
              <h3><NotebookPen size={18} aria-hidden="true"/>후임자 메모</h3>
              <p className={hasMemo ? "" : "doc-muted"}>{hasMemo ? task.changes : "남긴 메모가 없습니다."}</p>
            </div>}
            <button className="doc-archive" type="button" data-kdn-bare onClick={onFiles}>
              <FolderOpen size={17} aria-hidden="true"/> 관련 자료 모아보기 <b>{files}건</b><ArrowUpRight size={16} aria-hidden="true"/>
            </button>
          </section>
        </div>
      </article>
    </div>
  </section>;
}
