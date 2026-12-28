import { universityIdentityKey } from './universityIdentity.js';
import Actions, { planUniversityLabel } from './PlanActions.jsx';
import { ChevronDown, ChevronUp, Landmark, List } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { gradeGapLabel, validGrade, SUPPORT_BAND_META } from './admissionMetrics.js';
import { minimumDisplay, shortSubjectName } from './naviMinimum.js';
import { NaviTypeBadge, NaviBandBadge } from './NaviBadges.jsx';
import { PlanMinimum, PlanCourses } from './SupportDecisionCard.jsx';

// 새 UI 수시 지원 구성의 판정 카드 보기 3종(A 컴팩트 카드 · B 한 줄 표 · C 목록+상세).
// 예전 큰 카드(SupportDecisionCard)는 한 장이 화면 반을 차지해 6장을 훑기 어려웠습니다.
// 세 보기 모두 같은 요약 값(planFacts)과 같은 상세(PlanDetail)를 써서 숫자가 어긋나지 않게 합니다.

const fmt = value => validGrade(value) == null ? '—' : Number(value).toFixed(2);
const signed = value => value == null ? '' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`;
const keyOf = item => [universityIdentityKey(item.stored.university, item.stored.region || ""), item.stored.department, item.stored.admissionType, item.stored.track].join('|');

export const PLAN_VIEWS = [['compact', '컴팩트'], ['table', '한 줄 표'], ['split', '목록+상세'], ['card', '큰 카드']];

function minimumShort(ev, minimum) {
  const rule = ev?.count && ev?.threshold != null ? (ev.ruleType === 'each' ? `${ev.count}개 각 ${ev.threshold}` : `${ev.count}합 ${ev.threshold}`) : '';
  if (minimum.status === 'satisfied') return { tone: 'ok', text: rule ? `충족 · ${rule}` : '충족' };
  if (minimum.status === 'unsatisfied') return { tone: 'ng', text: rule ? `미충족 · ${rule}` : '미충족' };
  if (minimum.status === 'no-minimum') return { tone: 'none', text: '최저 없음' };
  if (minimum.status === 'unavailable') return { tone: 'warn', text: '모평 성적 필요' };
  if (minimum.status === 'manual') return { tone: 'warn', text: '원문 확인' };
  return { tone: 'none', text: minimum.label };
}

function courseShort(progress, status) {
  if (progress?.total && !progress.studentCourseCount) return "확인 불가";
  if (progress?.total) return `${progress.matched}/${progress.total}${progress.estimated ? ' (추정)' : ''}`;
  if (status === 'idle' || status === 'loading') return '연결 중';
  return '자료 없음';
}

export function planFacts(item, studentGrade, cutoffBasis) {
  const cutIndex = cutoffBasis === '50' ? 1 : 2, altIndex = cutoffBasis === '50' ? 2 : 1;
  const cut = item.admissionItem?.[cutIndex];
  const altCut = item.admissionItem?.[altIndex];
  const ev = item.comparisonEvidence?.minimumEvaluation || item.minimumEvaluation;
  const minimum = minimumDisplay(ev, item.minimumStatus);
  const diff = validGrade(studentGrade) != null && validGrade(cut) != null ? Number(studentGrade) - Number(cut) : null;
  const band = item.support?.label || '';
  const studentMin = (minimum.status === 'satisfied' || minimum.status === 'unsatisfied') && ev?.studentSum != null && ev?.ruleType !== 'each'
    ? `학생 ${ev.count}합 ${ev.studentSum}${(ev.selectedSubjects || []).length ? ` (${ev.selectedSubjects.map(x => `${shortSubjectName(x.name)}${x.grade}`).join(' ')})` : ''}` : '';
  return {
    cut, altCut, altLabel: altIndex === 1 ? '50' : '70', diff, band, bandKey: SUPPORT_BAND_META[band]?.key || 'none',
    ev, minimum, min: minimumShort(ev, minimum), studentMin, course: courseShort(item.recommendationProgress, item.recommendationStatus),
  };
}

function Track({ stored }) {
  return <span className="pc-track"><NaviTypeBadge kind={stored.admissionType}/>{stored.track}</span>;
}
function Band({ facts, withDiff = true }) {
  const badge = facts.band ? <NaviBandBadge label={facts.band}/> : <span className="kdn-pv-band is-none">판정 없음</span>;
  return withDiff && facts.diff != null ? <span className="pc-band-gap">{badge}<span>{gradeGapLabel(facts.diff)}</span></span> : badge;
}
function MinChip({ facts }) {
  return <span className={`kdn-pv-min is-${facts.min.tone}`}>{facts.min.text}</span>;
}

function PlanEvidence({ item, school, facts, studentGrade, cutoffBasis }) {
  const grade = school?.acceptedGrade;
  const compare = validGrade(studentGrade) != null && validGrade(grade?.avg) != null;
  return <section className="kdn-pv-dbox kdn-pv-evidence kpe">
    <h5>공개 결과와 학교 사례 <span>담은 경로 · {item.stored.source || '미제공'}</span></h5>
    <div className="kpe-sources">
      <div>
        <table>
          <caption><b>NAVI 공개 결과</b><span>2026년</span></caption>
          <tbody>
            <tr><th scope="row">전형</th><td>{item.stored.admissionType || item.stored.track ? <Track stored={item.stored}/> : '미제공'}</td></tr>
            <tr className="kpe-basis"><th scope="row">{cutoffBasis}% 컷 <em>기준</em></th><td><strong>{fmt(facts.cut)}</strong></td></tr>
            <tr><th scope="row">{facts.altLabel}% 컷</th><td>{fmt(facts.altCut)}</td></tr>
            <tr><th scope="row">통합 사례</th><td>{item.naviCaseCount != null ? `${item.naviCaseCount}건` : (item.comparisonEvidence?.naviReason || '미연결')}</td></tr>
          </tbody>
        </table>
        <small>대학·전형·계열별 통합 건수로, 해당 학과의 합격자 수와 다릅니다.</small>
      </div>
      <div>
        <table>
          <caption><b>광덕고 대입결과</b>{school?.years && <span>{school.years}</span>}</caption>
          <tbody>
            <tr><th scope="row">비교 범위</th><td>{school?.tier && <b>{school.tier} · </b>}{school?.label || '연결 자료 없음'}</td></tr>
            {school?.total > 0 && <tr><th scope="row">지원 / 합격</th><td>{school.total}건 / <strong>{school.accepted}건</strong></td></tr>}
            {grade && <tr><th scope="row">합격자 전교과</th><td>평균 <strong>{fmt(grade.avg)}</strong><span className="kpe-sub">{fmt(grade.min)}~{fmt(grade.max)} · {grade.n}명</span></td></tr>}
            {compare && <tr><th scope="row">내 환산등급</th><td>{fmt(studentGrade)}<span className="kpe-sub">합격자 평균 대비 {signed(Number(studentGrade) - grade.avg)}</span></td></tr>}
            {school?.tier && school.tier !== 'A' && school.units?.length > 0 &&
              <tr><th scope="row">사례 모집단위</th><td>{school.units.join(', ')}</td></tr>}
          </tbody>
        </table>
        {school?.tier && <small>비교 범위가 A에 가까울수록 지원 전형과 유사합니다.</small>}
      </div>
    </div>
    <div className="kpe-note">최종 판단은 실제 지원 연도의 모집요강을 우선하세요.</div>
  </section>;
}

// 세 보기가 함께 쓰는 상세: 수능최저(판정 근거) · 권장과목(열 때 자동으로 펼침) · 출처·사례 근거.
export function PlanDetail({ item, facts, student, studentGrade, cutoffBasis = '70' }) {
  const { ev, minimum } = facts;
  const school = item.schoolMatch || (item.schoolTrend?.total ? { tier: null, label: '광덕고 별도 사례', total: item.schoolTrend.total, accepted: item.schoolTrend.accepted } : null);
  return <div className="kdn-pv-detail">
    <PlanMinimum minimum={minimum} ev={ev} student={student} />
    <PlanCourses progress={item.recommendationProgress} status={item.recommendationStatus} />
    <PlanEvidence item={item} school={school} facts={facts} studentGrade={studentGrade} cutoffBasis={cutoffBasis} />
    {item.trackMissing && <p className="kdn-pv-warn">NAVI 전형 미연결 · 다른 전형의 컷을 대신 사용하지 않습니다.</p>}
  </div>;
}

// A · 컴팩트 카드: 3열 그리드, 카드 한 장에 비교·최저·권장과목을 한 줄씩.
function CompactView({ entries, studentGrade, cutoffBasis, student, busy, onRemove, onOpenCases }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = key => setOpen(current => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });
  return <div className="kdn-pv-grid">{entries.map(({ item, index }) => {
    const facts = planFacts(item, studentGrade, cutoffBasis), key = keyOf(item), expanded = open.has(key);
    return <article key={key} className={`kdn-pv-tile is-${facts.bandKey}${expanded ? ' is-open' : ''}`}>
      <span className="kdn-pv-no">{index + 1}</span>
      <div className="kdn-pv-name"><b>{planUniversityLabel(item.stored)}</b><small>{item.stored.department}</small></div>
      <div><Track stored={item.stored} /></div>
      <div className="kdn-pv-cmp">
        <span className="v me"><small>내 환산</small><b>{fmt(studentGrade)}</b></span><i>vs</i>
        <span className="v"><small>{cutoffBasis}%컷</small><b>{fmt(facts.cut)}</b></span>
        <span className="r"><Band facts={facts} /><small>{facts.altLabel}%컷 {fmt(facts.altCut)}</small></span>
      </div>
      <div className="kdn-pv-line"><MinChip facts={facts} />{facts.studentMin && <small>{facts.studentMin}</small>}</div>
      <div className="kdn-pv-foot"><span>권장과목 <b>{facts.course}</b></span><Actions item={item} busy={busy} onRemove={onRemove} onOpenCases={onOpenCases} extra={<button type="button" data-kdn-bare aria-expanded={expanded} onClick={() => toggle(key)}>{expanded ? <>접기<ChevronUp size={14}/></> : <>상세<ChevronDown size={14}/></>}</button>} /></div>
      {expanded && <PlanDetail item={item} facts={facts} student={student} studentGrade={studentGrade} cutoffBasis={cutoffBasis} />}
    </article>;
  })}</div>;
}

// 컷 위치 막대: 내 환산(●, 위 라벨)과 컷(|, 아래 라벨) 사이를 색 띠로 이어 차이를 한눈에 보이게 합니다.
// 등급은 낮을수록 좋으므로 내 값이 컷보다 왼쪽이면 초록(여유), 오른쪽이면 빨강(부족)입니다.
function CutScale({ me, cut, pos, label }) {
  const hasMe = validGrade(me) != null, hasCut = validGrade(cut) != null;
  const pm = hasMe ? parseFloat(pos(me)) : null, pc = hasCut ? parseFloat(pos(cut)) : null;
  const ok = hasMe && hasCut && Number(me) <= Number(cut);
  return <div className="kdn-pv-scale" title={label}>
    <span className="ln" />
    {hasMe && hasCut && <span className={`gap ${ok ? 'ok' : 'bad'}`} style={{ left: `${Math.min(pm, pc)}%`, width: `${Math.abs(pm - pc)}%` }} />}
    {hasCut && <span className="cut" style={{ left: `${pc}%` }}><em>컷 {fmt(cut)}</em></span>}
    {hasMe && <span className={`me ${hasCut ? (ok ? 'ok' : 'bad') : ''}`} style={{ left: `${pm}%` }}><em>나 {fmt(me)}</em></span>}
  </div>;
}

// B · 한 줄 표: 컷 위치 막대(● 내 환산 · | 컷)로 6개 전형을 한 번에 비교, 행을 펼치면 상세.
function TableView({ entries, studentGrade, cutoffBasis, student, busy, onRemove, onOpenCases }) {
  const [openKey, setOpenKey] = useState('');
  const rows = entries.map(entry => ({ ...entry, facts: planFacts(entry.item, studentGrade, cutoffBasis) }));
  const values = [studentGrade, ...rows.map(row => row.facts.cut)].filter(value => validGrade(value) != null).map(Number);
  const lo = values.length ? Math.max(1, Math.floor(Math.min(...values) - 0.3)) : 1;
  const hi = values.length ? Math.ceil(Math.max(...values) + 0.3) : 5;
  const pos = value => `${Math.max(0, Math.min(100, ((Number(value) - lo) / Math.max(0.5, hi - lo)) * 100))}%`;
  return <div className="kdn-pv-tablewrap"><table className="kdn-pv-table">
    <thead><tr><th className="c">#</th><th>대학 · 모집단위</th><th>전형</th><th className="n">내 환산 / {cutoffBasis}%컷</th><th>컷 위치 <small>({lo} ← 등급 → {hi})</small></th><th>구간</th><th>수능최저</th><th>권장과목</th><th /></tr></thead>
    <tbody>{rows.map(({ item, index, facts }) => {
      const key = keyOf(item), open = openKey === key;
      return <React.Fragment key={key}>
        <tr className={open ? 'is-open' : ''}>
          <td className="c"><span className={`kdn-pv-no is-${facts.bandKey}`}>{index + 1}</span></td>
          <td><b className="u">{planUniversityLabel(item.stored)}</b><small className="d">{item.stored.department}</small></td>
          <td><Track stored={item.stored} /></td>
          <td className="n"><b className="me">{fmt(studentGrade)}</b> <span className="sl">/</span> <b>{fmt(facts.cut)}</b><small className="d">{facts.altLabel}%컷 {fmt(facts.altCut)}</small></td>
          <td><CutScale me={studentGrade} cut={facts.cut} pos={pos} label={`내 환산 ${fmt(studentGrade)} · ${cutoffBasis}%컷 ${fmt(facts.cut)}`} /></td>
          <td className="nw"><Band facts={facts} withDiff={false} />{facts.diff != null && <small className="df">{gradeGapLabel(facts.diff)}</small>}</td>
          <td><MinChip facts={facts} /></td>
          <td className="nw">{facts.course}</td>
          <td className="nw"><button type="button" data-kdn-bare className="kdn-pv-more" aria-expanded={open} onClick={() => setOpenKey(open ? '' : key)}>{open ? <>접기<ChevronUp size={14}/></> : <>상세<ChevronDown size={14}/></>}</button></td>
        </tr>
        {open && <tr className="kdn-pv-detailrow"><td colSpan={9}><div className="kdn-pv-rowacts"><b>{planUniversityLabel(item.stored)} {item.stored.department} · 상세</b><Actions item={item} busy={busy} onRemove={onRemove} onOpenCases={onOpenCases} /></div><PlanDetail item={item} facts={facts} student={student} studentGrade={studentGrade} cutoffBasis={cutoffBasis} /></td></tr>}
      </React.Fragment>;
    })}</tbody>
  </table></div>;
}

// C · 목록 + 상세: 왼쪽에서 6장을 짧게 훑고, 고른 전형 하나만 오른쪽에 크게.
function SplitView({ entries, studentGrade, cutoffBasis, student, busy, onRemove, onOpenCases }) {
  const [selected, setSelected] = useState('');
  const active = entries.find(entry => keyOf(entry.item) === selected) || entries[0];
  const facts = active ? planFacts(active.item, studentGrade, cutoffBasis) : null;
  const list=React.useRef(null);
  const pane=React.useRef(null);
  const paneId=React.useId();
  const showDetail=key=>{
    setSelected(key);
    // When stacked, keep the selected item reachable from the detail header.
    if (pane.current.getBoundingClientRect().top>=list.current.getBoundingClientRect().bottom-1) {
      pane.current.focus({preventScroll:true});
      pane.current.scrollIntoView({block:"start",behavior:"instant"});
    }
  };
  const move=event=>{
    const options=Array.from(list.current.querySelectorAll('[role="option"]'));
    const i=options.indexOf(event.target);
    const end=options.length-1;
    const next={ArrowDown:Math.min(end,i+1),ArrowRight:Math.min(end,i+1),ArrowUp:Math.max(0,i-1),ArrowLeft:Math.max(0,i-1),Home:0,End:end}[event.key];
    if (next==null || !entries[next] || i<0) return;
    event.preventDefault();
    setSelected(keyOf(entries[next].item));
    options[next].focus();
  };
  return <div className="kdn-pv-split">
    <div className="kdn-pv-list" ref={list} onKeyDown={move} role="listbox" aria-label="지원 구성 목록">{entries.map(({ item, index }) => {
      const f = planFacts(item, studentGrade, cutoffBasis), key = keyOf(item), on = active && keyOf(active.item) === key;
      return <button key={key} type="button" data-kdn-bare role="option" aria-selected={on} aria-controls={paneId} tabIndex={on?0:-1}
        className={`kdn-pv-item${on ? ' is-on' : ''}`} onClick={() => showDetail(key)}>
        <span className={`kdn-pv-no is-${f.bandKey}`}>{index + 1}</span>
        <span className="t"><b>{planUniversityLabel(item.stored)}</b><small>{item.stored.department}<span className="pv-route"><Track stored={item.stored}/></span></small></span>
        <span className="r"><Band facts={f} withDiff={false} /><span className={`kdn-pv-min is-${f.min.tone}`}>{f.min.text.split(' · ')[0]}</span></span>
      </button>;
    })}</div>
    {active && <section ref={pane} id={paneId} tabIndex={-1} aria-labelledby={paneId+'-title'} className={`kdn-pv-pane is-${facts.bandKey}`}>
      <div className="kdn-pv-panehead">
        <div className="pc-id">
          <span className="pc-building"><Landmark size={21} aria-hidden="true"/></span>
          <div>
            <h3 id={paneId+'-title'}>{planUniversityLabel(active.item.stored)} <span>{active.item.stored.department}</span></h3>
            <div className="sub"><Track stored={active.item.stored}/><span>2026 공개 결과</span></div>
          </div>
        </div>
        <button data-kdn-bare type="button" className="pc-to-list" onClick={()=>{
          const selected=list.current.querySelector('[aria-selected="true"]');
          selected?.focus({preventScroll:true});
          selected?.scrollIntoView({block:"center",behavior:"instant"});
        }}><List size={15}/>목록</button>
        <Actions item={active.item} busy={busy} onRemove={onRemove} onOpenCases={onOpenCases}/>
      </div>
      <dl className="pc-comparison">
        <div className="pc-grade"><dt>내 환산등급</dt><dd>{fmt(studentGrade)}</dd></div>
        <div className="pc-cut"><dt>{cutoffBasis}% 컷 <em>기준</em></dt><dd>{fmt(facts.cut)}</dd></div>
        <div><dt>{facts.altLabel}% 컷</dt><dd>{fmt(facts.altCut)}</dd></div>
        <div className="pc-result" data-band={facts.bandKey}>
          <dt>지원 구간</dt><dd><Band facts={facts} withDiff={false}/>
          {facts.diff!=null && <span>{gradeGapLabel(facts.diff)}</span>}</dd>
        </div>
      </dl>
      <PlanDetail key={keyOf(active.item)} item={active.item} facts={facts} student={student} studentGrade={studentGrade} cutoffBasis={cutoffBasis} />
    </section>}
  </div>;
}

export default function SupportPlanViews({ view, planItems = [], studentGrade, cutoffBasis, student, busy, onRemove, onOpenCases }) {
  const entries = useMemo(() => planItems.map((item, index) => item ? { item, index } : null).filter(Boolean), [planItems]);
  if (!entries.length) return <div className="kdn-pv-empty">아직 담은 전형이 없습니다. NAVI 대학 상세나 광덕고 대입결과에서 ‘수시지원 추가’를 눌러 담으세요.</div>;
  const props = { entries, studentGrade, cutoffBasis, student, busy, onRemove, onOpenCases };
  if (view === 'table') return <TableView {...props} />;
  if (view === 'split') return <SplitView {...props} />;
  return <CompactView {...props} />;
}
