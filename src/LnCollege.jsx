import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Star, ArrowLeft, Columns3 } from "lucide-react";

const isLight = () => typeof document !== "undefined" && document.documentElement.dataset.kdTheme === "light-new";
function subscribe(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes:true, attributeFilter:["data-kd-theme"] });
  return () => observer.disconnect();
}
export function useLightCollege() {
  return useSyncExternalStore(subscribe, isLight, () => false);
}

// Keep all existing controls mounted, including the original printable layout.
export function CollegeFold({ label, children, className="" }) {
  const [expanded, setExpanded] = useState(false);
  const light = useLightCollege();
  if (!light) return children;
  return <div className={`ln-college-fold ${className} ${expanded ? "is-open" : ""}`}>
    <button type="button" className="no-print" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {label}<span aria-hidden="true">{expanded ? "−" : "＋"}</span>
    </button>
    <div>{children}</div>
  </div>;
}

export function useCollegeCompare(context="") {
  const [selected,setSelected] = useState([]);
  const [comparing,setComparing] = useState(false);
  const [differences,setDifferences] = useState(false);
  const reset=()=>{setSelected([]);setComparing(false);setDifferences(false);};
  useEffect(()=>{ reset(); },[context]);
  const value=(item,label)=>item.fields[label] == null || item.fields[label]==="" ? "–" : String(item.fields[label]);
  const labels=Object.keys(selected[0]?.fields || {}).filter(label=>
    !differences || new Set(selected.map(item=>value(item,label))).size>1
  );
  const check = row => {
    const checked = selected.some(item=>item.key===row.key);
    return <input type="checkbox" checked={checked} disabled={!checked && selected.length>=3}
      aria-label={`${row.university} ${row.department} 비교`} onChange={()=>{
        setSelected(items=>checked ? items.filter(item=>item.key!==row.key) : [...items,row].slice(0,3));
      }}/>;
  };
  const actions = <div className="ln-college-actions no-print">
    {comparing && <div role="group" className="ln-diff" aria-label="비교 항목 표시">
      <button type="button" aria-pressed={!differences} onClick={()=>setDifferences(false)}>전체 항목</button>
      <button type="button" aria-pressed={differences} onClick={()=>setDifferences(true)}>차이만 보기</button>
    </div>}
    {selected.length>0 && <button type="button" onClick={reset}>선택 해제</button>}
    <button type="button" className="primary" disabled={selected.length<2} onClick={()=>{setComparing(!comparing);setDifferences(false);}}>
      <Columns3 size={14}/>{comparing ? "목록으로" : `대학 비교 ${selected.length}/3`}
    </button>
  </div>;
  const grid = comparing && <div className="ln-college-scroll ln-compare" tabIndex={0} role="region" aria-label="대학 비교">
    <table><thead><tr><th scope="col">비교 항목</th>{selected.map(item=><th scope="col" key={item.key}>{item.university}</th>)}</tr></thead>
      <tbody>{!labels.length && <tr><td colSpan={selected.length+1} role="status">비교한 항목이 모두 같습니다.</td></tr>}
        {labels.map(label=><tr key={label}><th scope="row">{label}</th>
        {selected.map(item=><td key={item.key}>{value(item,label)}</td>)}</tr>)}</tbody>
    </table>
  </div>;
  return {check,actions,grid};
}

const countPerPage=8;
export function CollegeTable({rows, admission=false, details, onSelect, onFavorite, isFavorite, caption}) {
  const light = useLightCollege();
  const [detail,setDetail] = useState(false);
  const [page,setPage] = useState(0);
  const [query,setQuery] = useState("");
  const compare=useCollegeCompare();
  if (!light || !rows.length) return null;
  const filtered=query ? rows.filter(row=>[row.university,row.department,row.track].join(" ").includes(query.trim())) : rows;
  const index=Math.min(page, Math.max(0,Math.ceil(filtered.length/countPerPage)-1));
  const first=index*countPerPage;
  if (detail) return <div className="ln-college-back no-print"><button type="button" onClick={()=>setDetail(false)}><ArrowLeft size={15}/> {caption} 목록</button></div>;
  return <section className="ln-college no-print" aria-label={caption}>
    <header><b>{caption} <em>{filtered.length.toLocaleString()}건</em></b>
      {!admission && <input type="search" aria-label="관심 대학 검색" placeholder="대학·학과·전형 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/>}
      <div className="ln-college-actions"><button type="button" onClick={()=>setDetail(true)}>목록 + 상세</button>{compare.actions}</div>
    </header>
    {compare.grid || <><div className="ln-college-scroll" tabIndex={0} role="region" aria-label={caption+" 표"}>
      <table><thead><tr><th>비교</th><th>대학</th><th>모집단위</th><th>전형</th>
        {admission ? <><th>지역</th><th>반영 과목</th></> : <><th>50% 컷</th><th>70% 컷</th></>}
        <th>수능 최저</th><th>모의 판정</th>{onFavorite && <th>관심</th>}
      </tr></thead>
      <tbody>{filtered.slice(first,first+countPerPage).map(row=>{
        const item=details(row);
        const chosen=onFavorite && isFavorite(row);
        const open=()=>{onSelect(row);setDetail(true);};
        return <tr key={item.key}><td>{compare.check(item)}</td>
          <td><button type="button" onClick={open}>{row.university}</button></td>
          <td><button type="button" onClick={open}>{row.department || "전체"}</button></td>
          <td>{item.fields["전형"]}</td>
          {admission ? <><td>{row.region || "–"}</td><td>{item.fields["반영 과목"]}</td></> : <><td>{item.fields["50% 컷"]}</td><td>{item.fields["70% 컷"]}</td></>}
          <td>{item.fields["수능 최저"]}</td><td><span className={"ln-judge "+item.status}>{item.fields["모의 판정"]}</span></td>
          {onFavorite && <td><button type="button" aria-label={row.university+" 관심 저장"} aria-pressed={chosen} onClick={()=>onFavorite(row)}><Star size={15} fill={chosen?"currentColor":"none"}/></button></td>}
        </tr>;
      })}</tbody></table>
    </div><footer><span>{filtered.length ? first+1 : 0}–{Math.min(filtered.length,first+countPerPage)} / {filtered.length}건</span>
      {filtered.length>countPerPage && <><button type="button" disabled={!index} onClick={()=>setPage(index-1)}>이전</button>
      <button type="button" disabled={first+countPerPage>=filtered.length} onClick={()=>setPage(index+1)}>다음</button></>}
      <span>대학명이나 모집단위를 눌러 상세 정보를 확인하세요.</span></footer></>}
  </section>;
}
