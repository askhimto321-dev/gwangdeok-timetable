import React, { useId, useState } from "react";
import { ChevronDown, CircleAlert, Info, RotateCcw, Search } from "lucide-react";
import "./gradeIssueNotice.css";

const reasons = {
  roster: "명단 차이", missing: "결시·미입력", range: "범위 초과", identity: "학번·이름",
  upload: "원본 파일", waiting: "파일 대기", excluded: "학적 제외",
};
const reference = issue => issue.kind === "excluded" || issue.kind === "waiting";
const normalize = text => text.normalize("NFKC").replace(/\s/g, "").toLowerCase();

export default function GradeIssueNotice({ pendingOnly, onClosePending, entries, counts, activeView, onEdit, nameControls, onRefresh, refreshing }) {
  const id = useId();
  const [opened, setOpened] = useState(pendingOnly);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  if (!entries.length) return null;
  const people = entries.filter(entry => entry.sid);
  const needsCheck = entry => entry.issues.some(issue => !reference(issue));
  const inView = issue => activeView && issue.examId === activeView;
  const recognition = issue => issue.kind === "missing" && issue.reason === "인정결";
  const matching = entries.filter(entry => entry.issues.some(recognition));
  const unresolved = entries.find(needsCheck);
  const sample = entries.find(entry => entry.issues.some(inView)) || matching[0] || unresolved || entries[0];
  const issue = sample.issues.find(inView) || sample.issues.find(recognition) || sample.issues.find(i => !reference(i)) || sample.issues[0];
  const prompt = recognition(issue);
  const recognitionOnly = prompt && entries.every(entry => entry.sid && entry.issues.every(item => reference(item) || recognition(item)));
  const head = [sample.sid, sample.name, issue.label, issue.reason, prompt && !recognitionOnly && "인정점 미입력"].filter(Boolean).join(" · ");
  const options = Object.entries(reasons).filter(([key]) => entries.some(entry => entry.issues.some(i => i.kind === key)));
  const selection = options.some(([key]) => key === category) ? category : "";
  const visible = opened ? entries.filter(entry => {
    if (selection && !entry.issues.some(item => item.kind === selection)) return false;
    return !query || normalize([entry.sid, entry.name, ...entry.issues.flatMap(i => [i.label, i.reason])].join(" ")).includes(normalize(query));
  }) : [];
  const Icon = unresolved ? CircleAlert : Info;
  const actionable = people.filter(needsCheck).length;
  const others = people.filter(entry => !needsCheck(entry));
  const excluded = others.filter(entry => entry.issues.some(i => i.kind === "excluded")).length;
  const waiting = others.length - excluded;
  const countText = [actionable ? actionable + "명" : "",
    entries.length > people.length ? "학번 확인 " + entries.find(e => !e.sid).issues.length + "건" : "",
    excluded ? "학적 제외 " + excluded + "명" : "", waiting ? "파일 대기 " + waiting + "명" : ""].filter(Boolean).join(" · ");
  const hasNames = entries.some(entry => entry.issues.some(item => item.kind === "identity" && item.label === "명단"));
  return <section className="tg-issues no-print no-minimum-print" data-note={!unresolved || undefined} aria-label="과목별 학생 점검">
    <div className="gi-bar">
      <button data-kdn-bare type="button" className="gi-trigger" aria-controls={id} aria-expanded={opened}
        onClick={() => { if (pendingOnly) { onClosePending(); return; } setOpened(!opened); setCategory(""); setQuery(""); }}>
        <Icon size={17} aria-hidden="true"/>
        <strong>{pendingOnly ? "미산출 " + people.length + "명" : (recognitionOnly ? "인정점 입력 필요 " : unresolved ? "성적 점검 " : "산출 안내 ") + countText}</strong>
        <span role="status" className="gi-sample" title={head}>{head}</span>
        <b>{opened ? "내역 접기" : "학생별 내역"}<ChevronDown size={16} aria-hidden="true"/></b>
      </button>
      {prompt && onEdit && sample.editable && !opened && <button type="button" data-kdn-bare className="gi-recognize"
        aria-label={sample.sid + " " + issue.label + " 인정점 입력"} onClick={() => onEdit(sample.sid, issue.examId)}>인정점 입력</button>}
      {hasNames && <div className="gi-names">
        {nameControls && <button type="button" data-kdn-bare className="tg-enter-names" onClick={() => nameControls.open("")}>이름 입력</button>}
        <button type="button" data-kdn-bare disabled={refreshing} onClick={onRefresh}>
          <RotateCcw size={14} aria-hidden="true"/>{refreshing ? "확인 중…" : "이름 다시 확인"}
        </button>
      </div>}
    </div>
    <div id={id} hidden={!opened}>
      {opened && <>
        {(entries.length > 1 || query) && <div className="gi-tools">
          <strong className="gi-counts">학생별 산출 여부</strong>
          {options.length > 1 && <select aria-label="점검 사유" value={selection} onChange={e => setCategory(e.target.value)}>
            <option value="">모든 사유</option>
            {options.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select>}
          <label><Search size={15} aria-hidden="true"/><input type="search" autoComplete="off" placeholder="학번·이름·사유" aria-label="점검 학생 검색"
            value={query} onChange={e => setQuery(e.target.value)}/></label>
        </div>}
        <div className="gi-scroll">
          <table aria-label="성적 점검 학생별 내역" style={{ minWidth: 490 + counts.length * 106 }}>
            <thead><tr><th scope="col">학번</th><th scope="col">이름</th>
              {counts.map(item => <th key={item.id} scope="col" className="gi-exam">{item.label}<small>산출 {item.count}명</small></th>)}
              <th scope="col">확인할 항목</th>{onEdit && <th scope="col" className="gi-action">바로가기</th>}</tr></thead>
            <tbody>{visible.map(entry => <tr key={entry.sid || "unknown"}>
              <td>{entry.sid || "미확인"}</td><td>{entry.name || (entry.editable ? "이름 미연결" : "—")}</td>
              {counts.map(item => {
                const status = item.status.get(entry.sid) || (entry.sid ? "명단 없음" : "—");
                return <td key={item.id} data-result={status}>{status}</td>;
              })}
              <td>{entry.issues.map(({kind,label,reason,examId},index) => <div className="gi-reason" key={index}>
                <b data-info={reference({kind}) || undefined}>{label}</b> {reason}
                {recognition({kind,reason}) && (entry.editable && onEdit
                  ? <button type="button" data-kdn-bare aria-label={entry.sid + " " + label + " 인정점 입력"}
                      onClick={() => onEdit(entry.sid, examId)}>인정점 입력</button>
                  : " · 인정점 미입력")}
              </div>)}</td>
              {onEdit && <td>{entry.editable && nameControls?.ids.has(entry.sid)
                ? <button type="button" data-kdn-bare aria-label={entry.sid + " 이름 직접 입력"}
                    onClick={() => nameControls.open(entry.sid)}>이름 입력</button>
                : entry.editable ? <button type="button" data-kdn-bare onClick={() => onEdit(entry.sid)}
                aria-label={entry.sid + " 성적 확인"}>성적 확인</button> : "—"}</td>}
            </tr>)}</tbody>
          </table>
          {!visible.length && <p>조건에 맞는 학생이 없습니다. <button type="button" data-kdn-bare onClick={() => { setQuery(""); setCategory(""); }}>전체 보기</button></p>}
        </div>
      </>}
    </div>
  </section>;
}
