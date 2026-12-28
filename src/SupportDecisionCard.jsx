import PlanActions, { planUniversityLabel } from './PlanActions.jsx';
import React from 'react';
import { gradeGapLabel, validGrade, supportBandClassName, trackChipClassName, trackAccentKey, SUPPORT_BAND_META } from './admissionMetrics.js';
import { minimumDisplay, minimumYearLabel, studentMockChips, shortSubjectName } from './naviMinimum.js';
import { recommendedCourseDisplayName } from './recommendationPresentation.js';
import './supportDecision.css';
import { isNewUi } from './uiMode.js';
import { NaviTypeBadge, NaviBandBadge } from './NaviBadges.jsx';
import MinimumCalcStrip from './MinimumCalcStrip.jsx';

const fmt=value=>validGrade(value)==null?'—':Number(value).toFixed(2);
export function RecommendedCourseDetails({progress, status='ready', printMode=false, compactPrint=false, defaultOpen=false}) {
  const matched=progress?.matchedCourses || [], missing=progress?.missingCourses || [];
  const matchedKeys=new Set(matched);
  const canCheck=!!progress?.studentCourseCount;
  const groups=progress?.courseGroups || [];
  const loading=!progress?.total && (status==='idle' || status==='loading');
  const loadFailed=!progress?.total && status==='error';
  const unregistered=!progress?.total && status==='empty';
  const statusLabel=loading?'자료 연결 중':loadFailed?'자료 연결 실패':unregistered?'공용 자료 미등록':!progress?.total?'권장과목 자료 없음':!canCheck?'학생 과목자료 없음':`${progress.matched}/${progress.total}과목`;
  // 3번 요청: 인쇄본에는 클릭할 수 없으니 <details>를 항상 펼친 채로 찍습니다.
  const universityFieldEstimate=progress?.estimateKind==='university-field';
  return <details className="kd-course-details" open={printMode || defaultOpen || undefined}><summary><span>{universityFieldEstimate?'핵심·권장과목 이수 확인 (동일 대학 계열 참고)':progress?.estimated ? '권장과목 이수 확인 (추정)' : '핵심·권장과목 이수 확인'}</span><strong>{statusLabel}</strong></summary>
    {/* 동일 대학·동일 계열의 공식 행으로 보완한 경우와 타 대학 통계 추정을 분명히 나눕니다. */}
    {universityFieldEstimate ? <p className="kd-course-source-note"><small>해당 학과의 직접 발표 행은 없지만, 이 대학이 발표한 ‘{progress.officialFieldLabel || '동일 계열'}’ {progress.referenceCount || 0}개 모집단위에서 과반 반복된 과목입니다. 해당 학과의 필수 기준으로 단정하지 않습니다.</small></p>
      : progress?.estimated && <p className="kd-course-source-note"><small>{progress.estimatedFrom?.length ? progress.estimatedFrom.join(', ') : '같은 학과·계열의 다른 대학'} 등 {progress.referenceCount || progress.estimatedFrom?.length || ''}개 대학 자료 중 최소 {progress.consensusThreshold || 2}개 대학·25% 이상 반복된 과목입니다. 이 대학이 직접 발표한 자료가 아닙니다.</small></p>}
    {progress?.total ? <>
      {groups.map(([label,courses])=><React.Fragment key={label}>
        <p className="kd-course-group-title"><b>{label} {canCheck ? courses.filter(course=>matchedKeys.has(course)).length+'/' : ''}{courses.length}과목</b></p>
        <div className="kd-course-chips">{(compactPrint?courses.slice(0,4):courses).map(course=>{
          const checked=canCheck && matchedKeys.has(course);
          return <span key={course} className={checked?'is-matched':canCheck?'is-unconfirmed':''}>
            {canCheck && (checked?'✓ ':'○ ')}{progress.commonCourses?.includes(course)?'★ ':''}{recommendedCourseDisplayName(course)}
          </span>;
        })}{compactPrint&&courses.length>4&&<span className="kd-course-overflow">외 {courses.length-4}과목</span>}</div>
      </React.Fragment>)}
      {!canCheck ? <small>성적·시간표 과목자료가 없어 이수 여부를 확인할 수 없습니다.</small>
        : !matched.length ? <small>○ 미확인 · 저장된 성적·시간표에 일치하는 과목이 없습니다.</small>
        : !missing.length ? <small>✓ 표시된 모든 과목의 이수·수강이 확인되었습니다.</small>
        : <small>✓ 이수·수강 확인　○ 미확인</small>}
      {progress.estimated && !!progress.commonCourses?.length && <small>★ 표시는 {universityFieldEstimate ? '같은 대학·계열 모집단위' : '표본 대학'}의 과반이 공통으로 제시한 과목입니다.</small>}
      <small>2028 권장과목은 필수 지원자격과 다릅니다.{canCheck && " 성적·시간표에 있는 수강 중인 과목도 포함합니다."}{canCheck && !!missing.length && " 미확인 과목은 학생부에서 확인하세요."}</small>
    </> : loading ? <p>대학별 권장과목 자료를 연결하고 있습니다. 연결이 끝난 뒤 이수 여부를 표시합니다.</p> : loadFailed ? <p>권장과목 자료 연결에 실패했습니다. NAVI 화면에서 다시 연결해주세요.</p> : unregistered ? <p>학교 공용 권장과목 자료가 아직 등록되지 않았습니다.</p> : <p>해당 대학·모집단위에 연결된 권장과목 자료가 없거나 과목 목록이 비어 있습니다.</p>}
  </details>;
}

// 카드 안 '수능최저' 상자: 예전에는 판정 문구·반영 영역·모평 라벨·안내문 4~5줄이 항상 다 보여서
// 글자만 줄줄이 나열된 느낌이었고, "조건 확인 필요" 상태에서는 원문 조각(예: 그냥 숫자 "5")만
// 뚝 떨어져 나와서 오히려 더 헷갈렸습니다. 이제는:
// - 충족/미충족처럼 실제로 계산된 경우, 문장 대신 학생의 최근 모평 등급을 칩(표)으로 보여주고
//   "N합M"(예: 2합5) + 충족/미충족 배지로 한눈에 보이게 합니다.
// - "조건 확인 필요" 상태는 원문 조각을 그대로 노출하지 않고, 왜 확인이 필요한지 이유 한 줄만
//   기본으로 보여줍니다. 반영 영역·비고처럼 실제 내용이 있을 때만 "자세히"를 둡니다.
// "A전형: 미적용 / B전형: 국,수,영 중 3개 합 6" 같은 원문을 전형별 줄로 나눕니다.
function minimumRuleOptions(ruleText) {
  const parts = String(ruleText || '').split(/\s+\/\s+/).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  return parts.map(part => {
    const at = part.indexOf(':');
    const name = at > 0 ? part.slice(0, at).trim() : '';
    const rule = (at > 0 ? part.slice(at + 1) : part).trim();
    return { name, rule, none: /미적용|없음/.test(rule) && rule.length < 8 };
  });
}

// 새 UI: 판정된 최저는 계산 줄, 전형마다 다른 최저는 전형별 목록, 그 아래 내 모의고사 등급.
function MinimumFactsNew({ minimum, ev, student }) {
  const hasEvidence = !!ev && !['unlinked','not-listed','source-pending'].includes(minimum.status);
  const decided = hasEvidence && ['satisfied','unsatisfied'].includes(minimum.status) && (ev.selectedSubjects || []).length > 0 && ev.threshold != null;
  const options = hasEvidence && !decided ? minimumRuleOptions(ev.ruleText) : null;
  const chips = decided ? null : studentMockChips(student);
  const rule = ev?.count && ev?.threshold != null ? (ev.ruleType === 'each' ? `${ev.count}개 각 ${ev.threshold}등급` : `${ev.count}합 ${ev.threshold}`) : '';
  const meta = [ev?.source && String(ev.source).match(/\d+쪽/)?.[0] ? `요강 ${String(ev.source).match(/\d+쪽/)[0]}` : '', student?.latestMockLabel ? `${student.latestMockLabel} 기준` : ''].filter(Boolean);
  return <div className="kd-minx">
    <div className="kd-minx-head"><span className={`kd-minx-verdict is-${minimum.status}`}>{options ? '전형마다 다름' : minimum.label}</span>{rule && !decided && <span className="kd-minx-need"><small>대학 기준</small><b>{rule}</b></span>}</div>
    {decided && <MinimumCalcStrip className="is-compact" grades={student?.latestMockGrades || null} result={ev} />}
    {options && <ul className="kd-minx-opts">{options.map((option, index) => <li key={index} className={option.none ? 'is-none' : ''}>{option.name && <b>{option.name}</b>}<span>{option.none ? '최저 없음' : option.rule}</span></li>)}</ul>}
    {!decided && !options && hasEvidence && ev.ruleText && <p className="kd-minx-rule"><small>요강 원문</small>{ev.ruleText}</p>}
    {!hasEvidence && <small className="kd-minx-note">{minimum.reason}</small>}
    {chips && <div className="kd-minx-mock"><small>내 모의고사</small>{chips.map(([label, value]) => <span key={label}>{label} <b>{value}</b></span>)}</div>}
    {(ev?.note || meta.length > 0) && <div className="kd-minx-meta">{meta.map(text => <span key={text}>{text}</span>)}{ev?.note && <span title={ev.note}>비고 있음</span>}</div>}
  </div>;
}

// 해당 전형의 원문을 따로 표시하는 경우에만 사유 끝에 붙은 동일한 조건을 덜어낸다.
function minimumGuidance(reason, ruleText) {
  if (!ruleText || typeof reason !== 'string') return reason;
  if (reason === ruleText) return '';
  return reason.endsWith(' ' + ruleText) ? reason.slice(0,-ruleText.length).trim() : reason;
}

export function MinimumFacts({ minimum, ev, student, printMode=false }) {
  if (isNewUi() && !printMode) return <MinimumFactsNew minimum={minimum} ev={ev} student={student} />;
  const hasEvidence = !!ev && !['unlinked','not-listed','source-pending'].includes(minimum.status);
  const isManual = minimum.status === 'manual';
  const needsScore = minimum.status === 'unavailable';
  const decided = hasEvidence && ev.studentSum != null && (minimum.status === 'satisfied' || minimum.status === 'unsatisfied');
  const chips = (!hasEvidence || isManual || needsScore) ? studentMockChips(student) : null;
  const hasDetail = !isManual || ev?.subjectsText || ev?.note || ev?.reason || ev?.source;
  const topReason = ['manual','unlinked','not-listed','source-pending'].includes(minimum.status);
  const guidance = printMode && isManual && hasEvidence ? minimumGuidance(minimum.reason,ev.ruleText) : minimum.reason;
  return <>
    <strong className="kd-decision-verdict">{minimum.label}</strong>
    {ev?.typeGrouped && <small className="kd-decision-reason">{ev.year}학년도 {ev.admissionType || '같은 유형'} 전형의 공통 기준 참고</small>}
    {topReason && guidance && <small className="kd-decision-reason">{guidance}</small>}
    {ev?.historyInSum && <span className="kd-history-policy">한국사 합산 허용 · 해당 전형 기준</span>}
    {ev?.historyMax != null && <span className="kd-history-policy">한국사 별도 {ev.historyMax}등급 이내 · 학생 {ev.historyGrade ?? '미입력'}{ev.historyInSum ? '' : ' · 합산 제외'}</span>}
    {decided ? <>
      <div className="kd-minimum-grade-block"><small>반영 과목 등급</small><div className="kd-mock-chips">{(ev.selectedSubjects || []).map(x => <span key={x.name} className="kd-mock-chip">{shortSubjectName(x.name)} <b>{x.grade}</b></span>)}</div></div>
      <div className="kd-minimum-rule-grid">
        <div className="kd-minimum-fact is-result"><small>학생 판정값</small><b>{ev.ruleType === 'each' ? '과목별 판정' : `${ev.count}합 ${ev.studentSum}`}</b></div>
        <div className="kd-minimum-fact is-target"><small>대학 기준</small><b>{ev.ruleType === 'each' ? `${ev.count}개 각각 ${ev.threshold}등급 이내` : `${ev.count}합 ${ev.threshold} 이내`}</b></div>
      </div>
      <span className={`kd-status-pill kd-minimum-status is-${minimum.status}`}>{minimum.status === 'satisfied' ? '모평 기준 충족' : '모평 기준 미충족'}</span>
    </> : hasEvidence && needsScore ? <>
      {chips && <div className="kd-minimum-grade-block"><small>입력된 학생 모평 등급</small><div className="kd-mock-chips">{chips.map(([label, value]) => <span key={label} className="kd-mock-chip">{label} <b>{value}</b></span>)}</div></div>}
      {ev?.count && ev?.threshold != null && <div className="kd-minimum-rule-grid is-single"><div className="kd-minimum-fact is-target"><small>대학 기준</small><b>{ev.ruleType === 'each' ? `${ev.count}개 각각 ${ev.threshold}등급 이내` : `${ev.count}합 ${ev.threshold} 이내`}</b></div></div>}
      <p className="kd-decision-rule">{ev.ruleText || '연결 조건 없음'}</p>
    </> : hasEvidence && !isManual ? <>
      <p className="kd-decision-rule">{ev.ruleText || '연결 조건 없음'}</p>
    </> : hasEvidence && isManual ? <><div className="kd-minimum-source-rule"><small>확인할 원문 기준</small><b>{ev?.ruleText || '연결된 원문 조건'}</b></div>{chips && <div className="kd-minimum-grade-block"><small>학생 모평 등급</small><div className="kd-mock-chips">{chips.map(([label, value]) => <span key={label} className="kd-mock-chip">{label} <b>{value}</b></span>)}</div></div>}</>
    : chips ? <div className="kd-mock-chips">
      {student?.latestMockLabel && <span className="kd-mock-chips-label">{student.latestMockLabel}</span>}
      {chips.map(([label, value]) => <span key={label} className="kd-mock-chip">{label} {value}</span>)}
    </div> : (!printMode || !topReason) && <small className="kd-decision-reason">{minimum.reason}</small>}
    {hasDetail && <details className="kd-decision-min-detail" open={printMode || undefined}><summary>자세히</summary>
      {(!printMode || !topReason) && <small className="kd-decision-reason">{minimum.reason}</small>}
      {hasEvidence && ev.subjectsText && <small className="kd-decision-reason">반영 영역 {ev.subjectsText}</small>}
      {ev?.note && <small className="kd-decision-reason">비고: {ev.note}</small>}
      {!isManual && hasEvidence && <small className="kd-decision-reason">{ev.source || 'NAVI 수능최저 자료'}</small>}
      {!isManual && <small className="kd-decision-reason">{student?.latestMockLabel ? `${student.latestMockLabel} 기준 판정` : '판정 기준 모평 미선택'}</small>}
    </details>}
  </>;
}

// 화면용 지원 조건. 인쇄는 SupportDecisionCard의 인쇄용 요약을 사용한다.
const planAreas = ['국어','수학','영어','통합사회','통합과학','한국사'];
export function PlanMinimum({ ev, student, minimum, className="kdn-pv-dbox" }) {
  const {status,label,reason} = minimum;
  const graded = ['satisfied','unsatisfied'].includes(status);
  const selected = graded ? ev?.selectedSubjects || [] : [];
  const counted = new Set(selected.flatMap(x=>/평균/.test(x.name)?['통합사회','통합과학']:[x.name]));
  const mock = new Map(studentMockChips(student) || []);
  const each = ev?.ruleType === 'each';
  const rule = ev?.count && ev?.threshold!=null && (graded || status==='unavailable')
    ? each ? `${ev.count}개 각 ${ev.threshold}등급 이내` : `${ev.count}합 ${ev.threshold} 이내`
    : '';
  const mine = !graded ? '' : each ? selected.map(x=>x.grade+'등급').join(' · ')
    : ev?.count && ev?.studentSum!=null ? `${ev.count}합 ${ev.studentSum}` : '';
  const options = !graded && status!=='no-minimum' && minimumRuleOptions(ev?.ruleText);
  const guidance = options ? minimumGuidance(reason,ev.ruleText) : reason===ev?.ruleText ? '' : reason;
  const source = [ev?.subjectsText && '반영 영역 '+ev.subjectsText,ev?.note,ev?.source].filter(Boolean);
  if (graded && ev?.reason && ev.reason!==ev.ruleText) source.unshift(ev.reason);
  return <section className={`${className} pc-min`}>
    <div className="pc-head"><h5>수능 최저 모의 판정</h5><span>{minimumYearLabel(ev,student)}</span></div>
    <div className="pc-verdict">
      <b data-state={status}>{options?'전형별 조건':label.replace(/^모평 기준 /,'')}</b>
      {rule && <span>대학 기준 <strong>{rule}</strong></span>}
      {mine && <span>학생 성적 <strong>{mine}</strong></span>}
      {options && guidance && <span className="pc-guidance">{guidance}</span>}
    </div>
    {options ? <ul className="pc-rules">{options.map(({name,rule},i)=><li key={i}>
      {name && <b>{name}</b>}<span>{/^(미적용|없음)$/.test(rule)?'최저 없음':rule}</span>
    </li>)}</ul>
      : ev?.ruleText && status!=='no-minimum' && <p>{ev.ruleText}</p>}
    {!graded && !options && status!=='no-minimum' && guidance && <p>{guidance}</p>}
    {mock.size ? <div className="pc-mock">
      <div className="pc-meta"><span>{student?.latestMockLabel || '최근 모의고사'}</span>{!!counted.size && <b>● 반영 영역</b>}</div>
      <dl>{planAreas.map(name=>{
        const value=mock.get(shortSubjectName(name));
        return <div key={name} data-counted={counted.has(name)}>
          <dt>{counted.has(name) && '● '}{name}</dt>
          <dd>{value==null?'—':value+'등급'}</dd>
        </div>;
      })}</dl>
    </div> : <p>연결된 모의고사 성적이 없습니다.</p>}
    {!!source.length && <details><summary>판정 근거와 출처</summary>{source.map((text,i)=><p key={i}>{text}</p>)}</details>}
  </section>;
}

export function PlanCourses({progress,status,className="kdn-pv-dbox"}) {
  const groups=(progress?.courseGroups || []).filter(([,names])=>names.length);
  const matched=new Set(progress?.matchedCourses || []);
  const common=new Set(progress?.commonCourses || []);
  const canCheck=!!progress?.studentCourseCount;
  const subjects=groups.flatMap(([,names])=>names);
  const count=subjects.length;
  const confirmed=subjects.filter(name=>matched.has(name)).length;
  const same=progress?.estimateKind==='university-field';
  const source=same?'동일 대학·계열 공통 과목 추정':progress?.estimated?'여러 대학 공통 과목 추정':'대학별 자료';
  const empty=['idle','loading'].includes(status)?'권장과목을 불러오는 중입니다.'
    : status==='error'?'권장과목을 불러오지 못했습니다. NAVI에서 다시 연결하세요.'
    : status==='empty'?'학교 공용 권장과목 자료가 아직 등록되지 않았습니다.':'연결된 권장과목 정보가 없습니다.';
  const columns=canCheck?[
    {title:'이수·수강 확인',state:'yes',count:confirmed,filter:name=>matched.has(name)},
    {title:'미확인',state:'unknown',count:count-confirmed,filter:name=>!matched.has(name)}
  ]:[{title:'과목명',count}];
  return <section className={`${className} pc-courses`}>
    <div className="pc-head"><h5>핵심·권장과목 이수 확인</h5>{!!count && <span>{source}</span>}</div>
    {!count ? <p role="status">{empty}</p> : <>
      <table data-checkable={canCheck} aria-label="핵심 및 권장과목 이수 대조">
        <thead><tr><th scope="col">구분</th>{columns.map(col=><th scope="col" data-state={col.state} key={col.title}>
          {col.state==='yes'?'✓ ':col.state==='unknown'?'○ ':''}{col.title} <b>{col.count}과목</b>
        </th>)}</tr></thead>
        <tbody>{groups.map(([label,names])=><tr key={label}>
          <th scope="row">{label.replace(/^(동일 대학·계열|여러 대학) 공통 /,'')}</th>
          {columns.map(col=>{
            const items=col.filter?names.filter(col.filter):names;
            return <td key={col.title} data-state={col.state}>{items.length ? items.map(name=><span key={name}>{common.has(name)?'★ ':''}{recommendedCourseDisplayName(name)}</span>) : '—'}</td>;
          })}
        </tr>)}</tbody>
      </table>
      <p>{!canCheck?'성적·시간표가 연결되지 않아 이수 여부를 확인할 수 없습니다.':'성적·시간표에 있는 수강 중인 과목도 포함합니다.'}
        {canCheck && count>confirmed && ' 미확인 과목은 학생부에서 확인하세요.'}</p>
      {(same || progress.estimated || common.size>0) && <details><summary>추정 기준과 출처</summary>
        {same ? <p>해당 대학의 {progress.officialFieldLabel || '동일 계열'} {progress.referenceCount}개 모집단위에서 과반이 제시한 과목입니다.</p>
          : <p>{progress.estimatedFrom?.length?progress.estimatedFrom.join(', ')+' 등 ':''}같은 학과·계열 {progress.referenceCount}개 대학 중 {progress.consensusThreshold || 2}개 대학 이상, 25% 이상에서 제시한 과목입니다.</p>}
        <p>{!!common.size && '★ 표시는 과반에서 공통으로 제시한 과목입니다. '}대학 발표 자료에서 실제 지원자격을 확인하세요.</p>
      </details>}
    </>}
  </section>;
}

// 3번 요청: 인쇄 카드가 화면의 SupportDecisionCard와 동일한 UI로 보이게, 이 컴포넌트를
// 그대로 재사용합니다. printMode=true면 (1) 접힌 <details>를 전부 펼쳐서 종이에서도 안 눌러도
// 다 보이게 하고, (2) 삭제/사례보기처럼 화면에서만 의미 있는 버튼은 찍지 않습니다.
export default function SupportDecisionCard({item,index,studentGrade,cutoffBasis,student,busy,onRemove,onOpenCases,printMode=false,compactPrint=false}) {
  const cutIndex=cutoffBasis==='50'?1:2, altIndex=cutoffBasis==='50'?2:1;
  const cut=item.admissionItem?.[cutIndex];
  const altCut=item.admissionItem?.[altIndex];
  const ev=item.comparisonEvidence?.minimumEvaluation || item.minimumEvaluation;
  const minimum=minimumDisplay(ev,item.minimumStatus);
  const difference=validGrade(studentGrade)!=null && validGrade(cut)!=null ? Number(studentGrade)-Number(cut) : null;
  return <article className={`susi-beta-plan-card kd-decision-card is-band-${SUPPORT_BAND_META[item.support?.label]?.key || 'none'}`}>
    <header><div><h4>{planUniversityLabel(item.stored)}</h4><p>{item.stored.department}</p>{printMode ? <span className={trackChipClassName(item.stored.admissionType)}>{item.stored.admissionType || '전형 확인'} · {item.stored.track}</span> : <span className="pc-track"><NaviTypeBadge kind={item.stored.admissionType}/>{item.stored.track}</span>}</div><span className={`kd-decision-number is-${trackAccentKey(item.stored.admissionType)}`}>{index+1}</span></header>
    <div className="kd-decision-primary">
      {/* 학생 등급과 컷을 각각 색이 다른 상자로 분리해, 두 숫자를 문장처럼 줄줄이 읽지 않고
          한눈에 비교할 수 있게 했습니다. 아래 참고 줄도 이미 위에서 보여준 컷을 다시 적지 않고
          '다른 쪽 컷' 하나만 보조로 붙입니다(예전에는 50%·70%를 위아래로 중복 표시했습니다). */}
      <section className="kd-decision-grade"><h5>내신 컷 비교 <span>2026 공개 결과</span></h5><div className="kd-decision-numbers"><div className="kd-decision-num-box is-student"><small>내 환산등급</small><b>{fmt(studentGrade)}</b></div><span aria-hidden="true">↔</span><div className="kd-decision-num-box"><small>{cutoffBasis}%컷</small><b>{fmt(cut)}</b></div></div><div className="kd-decision-band-row">{!printMode && item.support?.label ? <NaviBandBadge label={item.support.label}/> : item.support?.label ? <span className={supportBandClassName(item.support.label)}>{item.support.label}</span> : <span className={supportBandClassName()}>판정 자료 없음</span>}{difference!=null && <span className="kd-decision-diff">{gradeGapLabel(difference)}</span>}</div><small className="kd-decision-subref">{altIndex===1?'50':'70'}%컷 참고 {fmt(altCut)}</small></section>
      {printMode ? <section className={`kd-decision-minimum is-${minimum.status}`}><h5>수능최저 <span className={`kd-minimum-year ${ev?.yearMismatch||(student?.admissionYear&&ev?.year&&Number(student.admissionYear)!==Number(ev.year))?'is-reference':'is-current'}`}>{minimumYearLabel(ev,student)}</span></h5><MinimumFacts minimum={minimum} ev={ev} student={student} printMode={printMode}/></section>
        : <PlanMinimum className="kd-decision-minimum" ev={ev} student={student} minimum={minimum}/>}
    </div>
    {item.trackMissing && <p className="kd-decision-warning">NAVI 전형 미연결 · 다른 전형의 컷을 대신 사용하지 않습니다.</p>}
    {printMode ? <RecommendedCourseDetails progress={item.recommendationProgress} status={item.recommendationStatus} printMode={printMode} compactPrint={compactPrint}/>
      : <PlanCourses className="" progress={item.recommendationProgress} status={item.recommendationStatus}/>}
    <details className="kd-decision-evidence" open={printMode || undefined}><summary>출처·사례 근거</summary>
      <div className="kd-evidence-row"><b>담은 경로</b><span>{item.stored.source || '미제공'}</span></div>
      <div className="kd-evidence-row"><b>NAVI 통합 사례</b><span>{item.naviCaseCount!=null?`${item.naviCaseCount}건`:'미연결/미제공'}</span></div>
      <div className="kd-evidence-row"><b>광덕고 대입결과</b><span>{item.schoolMatch?.total?`${item.schoolMatch.tier} ${item.schoolMatch.label} · 지원 ${item.schoolMatch.total} · 합격 ${item.schoolMatch.accepted}${item.schoolMatch.acceptedGrade?` · 합격자 전교과 평균 ${fmt(item.schoolMatch.acceptedGrade.avg)}`:''}`:item.schoolTrend?.total?`지원 ${item.schoolTrend.total} · 합격 ${item.schoolTrend.accepted}`:(item.schoolMatch?.label||'연결 없음')}</span></div>
      <small>NAVI 사례는 대학·전형·계열 기준이며 학과 합격자 수가 아닙니다. 공개 컷 2026 · 최저 {ev?.year || '연도 확인'} · 사례 연도 미제공. 실제 지원연도 모집요강을 우선 확인하세요.</small>
    </details>
    {!printMode && <footer><PlanActions item={item} busy={busy} onOpenCases={onOpenCases} onRemove={onRemove}/></footer>}
  </article>;
}
