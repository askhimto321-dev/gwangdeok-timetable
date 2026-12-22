import React from "react";
import { ArrowDown, ArrowUp, Check, CircleAlert, CopyPlus, Plus, Trash2, X } from "lucide-react";
import { doneNow, SCHOOL_MONTHS, toggleDonePatch } from "./handover.js";
import "./handoverStepForm.css";

const headings = { A: "진행 단계 편집", B: "담당과 준비 자료 편집", C: "일정과 완료 기준 편집" };

function StepMaterials({ step, onChange, onUpload, showToast, Chips, AddMaterial }) {
  const [adding, setAdding] = React.useState(false);
  const { links, files } = step;
  const count = links.length + files.length;
  return <div className="hsf-materials">
    <div className="hsf-row">
      <span className="hsf-label">관련 자료 <b>{count}</b></span>
      <button type="button" data-kdn-bare className="hsf-action" aria-expanded={adding} onClick={() => setAdding(v => !v)}>
        {adding ? <><X size={15}/>추가 닫기</> : <><Plus size={15}/>자료 추가</>}
      </button>
    </div>
    {count > 0 && <Chips links={links} files={files} showToast={showToast}
      onRemoveLink={id => onChange({ links: links.filter(link => link.id !== id) })}
      onRemoveFile={i => onChange({ files: files.filter((_, k) => k !== i) })}
      onRenameLink={(id, label) => onChange({ links: links.map(link => link.id === id ? { ...link, label } : link) })}
      onRenameFile={(i, label) => onChange({ files: files.map((file, k) => k === i ? { ...file, label } : file) })}/>}
    {adding && <AddMaterial showToast={showToast}
      onLink={link => { onChange({ links: [...links, link] }); setAdding(false); }}
      onUpload={(list, labels) => { onUpload(list, labels); setAdding(false); }}/>}
  </div>;
}

export default function HandoverStepForm({
  mode, step, people = [], onChange, onMove, onDup, onRemove, onUpload, showToast,
  onFinish, DetailEditor, Chips, AddMaterial,
}) {
  const group = React.useId();
  const done = doneNow(step);
  const assign = mode === "B";
  const options = [...people, { id: "all", label: "함께" }, { id: "", label: "담당 미정" }];
  // 이전에 배정된 사람이 현재 명단에 없어도 다른 칸을 편집할 때 담당을 바꾸지 않는다.
  if (step.who && !options.some(p => p.id === step.who)) options.push({ id: step.who, label: "이전 담당자" });
  const showOwner = people.length > 0 || !!step.who;
  const chooseOwner = e => onChange({ who: e.target.value });
  const materials = <StepMaterials key={step.id} {...{ step, onChange, onUpload, showToast, Chips, AddMaterial }}/>;
  return <section className="ho-step-form" data-mode={mode} aria-label={headings[mode]}>
    <div className="hsf-grid">
      <div className="hsf-row hsf-heading">
        <h3>{headings[mode]}</h3>
        <button type="button" data-kdn-bare className="hsf-action hsf-check" aria-pressed={done}
          aria-label={`${step.title || "단계"} 올해 완료`} onClick={() => onChange(toggleDonePatch(step))}>
          <span>{done && <Check size={14}/>}</span>올해 완료
        </button>
      </div>
      <label className="hsf-field hsf-name"><span>할 일</span>
        <input value={step.title} placeholder="업무 제목을 입력하세요" onChange={e => onChange({ title: e.target.value })}/>
      </label>
      {assign && showOwner && <fieldset className="hsf-owners">
        <legend className="hsf-label">담당자 선택</legend>
        <div>{options.map(person => <label key={person.id}>
          <input type="radio" name={group} value={person.id} checked={step.who === person.id} onChange={chooseOwner}/>
          <span>{person.label}</span>
        </label>)}</div>
      </fieldset>}
      <div className="hsf-when">
        {!assign && showOwner && <label className="hsf-field"><span>담당자</span>
          <select value={step.who} onChange={chooseOwner}>
            {options.map(person => <option key={person.id} value={person.id}>{person.label}</option>)}
          </select>
        </label>}
        <label className="hsf-field"><span>시기</span>
          <select value={step.month || 0} onChange={e => onChange({ month: Number(e.target.value) })}>
            <option value={0}>시기 미정</option>
            {SCHOOL_MONTHS.map(m => <option key={m} value={m}>{m}월</option>)}
          </select>
        </label>
        <label className="hsf-field"><span>주차·날짜</span>
          <input value={step.when} placeholder="2주 또는 15일" onChange={e => onChange({ when: e.target.value })}/>
        </label>
      </div>
      {assign && materials}
      <div className="hsf-procedure">
        <span className="hsf-label">진행 순서</span>
        <DetailEditor key={step.id} value={step.detail} onChange={detail => onChange({ detail })}/>
      </div>
      <div className="hsf-notes">
        <label className="hsf-field hsf-warning"><span><CircleAlert size={15}/>유의사항</span>
          <textarea rows={2} value={step.caution ?? ""} placeholder="주의할 점이나 예외 상황" onChange={e => onChange({ caution: e.target.value })}/>
        </label>
        <label className="hsf-field"><span>완료 기준</span>
          <textarea rows={1} value={step.result ?? ""} placeholder="예) 모든 조의 출결표와 귀가 확인표 수합" onChange={e => onChange({ result: e.target.value })}/>
        </label>
      </div>
      {!assign && materials}
      <div className="hsf-row hsf-footer">
        <div role="group" aria-label="단계 관리">
          <button type="button" data-kdn-bare className="hsf-action" aria-label="이 단계 복제" title="이 단계 복제" onClick={onDup}><CopyPlus size={16}/></button>
          <button type="button" data-kdn-bare className="hsf-action" aria-label="단계 위로" title="단계 위로" onClick={() => onMove(-1)}><ArrowUp size={16}/></button>
          <button type="button" data-kdn-bare className="hsf-action" aria-label="단계 아래로" title="단계 아래로" onClick={() => onMove(1)}><ArrowDown size={16}/></button>
          <button type="button" data-kdn-bare className="hsf-action hsf-delete" aria-label="이 단계 지우기" title="이 단계 지우기" onClick={onRemove}><Trash2 size={16}/></button>
        </div>
        <button type="button" data-kdn-bare className="hsf-action hsf-save" onClick={onFinish}><Check size={16}/>편집 완료</button>
      </div>
    </div>
  </section>;
}
