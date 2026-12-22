export const MAX_SESSIONS = 60;

// 날짜와 출결은 매 회차 새로 확인한다. 원래 행은 변경하지 않는다.
export function copySessionRow(rows, index) {
  if (rows.length >= MAX_SESSIONS || !Number.isInteger(index) || !rows[index]) return rows;
  const { start, end, place, content } = rows[index];
  const copy = { date:"", start, end, place, content, absent:[] };
  return [...rows.slice(0, index + 1), copy, ...rows.slice(index + 1)];
}

export const hasSessionData = row => !!(row.date || row.start || row.end ||
  row.place?.trim() || row.content?.trim() || row.absent?.length);

export const emptySession = () => ({date:"",start:"",end:"",place:"",content:"",absent:[]});

// 바로 앞 회차를 먼저 보고, 없으면 뒤에서 가장 가까운 회차를 쓴다.
export function previousSession(rows,index,key) {
  const filled=row=>!!row?.[key]?.trim();
  return rows.slice(0,index).findLast(filled) || rows.slice(index+1).find(filled);
}

// 정규 수업이 끝난 뒤의 한 시간. 앞서 적은 회차가 하나도 없을 때만 쓴다.
export const USUAL_TIME = {start:"16:30",end:"17:30"};
export function withUsualTime(rows,index,row) {
  const next={...row};
  if (!next.start && !next.end) {
    const {start,end}=previousSession(rows.map(r=>r.start && r.end ? r : null),index,"start") || USUAL_TIME;
    Object.assign(next,{start,end});
  }
  if (!next.place?.trim()) next.place=previousSession(rows,index,"place")?.place || "";
  return next;
}

// 빈 줄은 편집 화면에만 둔다. 실제 참여 회차와 출력·저장할 회차 번호는 입력된 순서로 매긴다.
export function initialSessionRows(project,field,readOnly) {
  const rows=project[field] || [];
  const minimum=!readOnly && field==="plan" && project.type==="service" ? 8 : 0;
  return [...rows,...Array.from({length:Math.max(0,minimum-rows.length)},emptySession)];
}

export function activeSessionRows(rows,field) {
  return field==="plan" ? rows.filter(hasSessionData) : rows;
}

// 반복 일정은 이미 작성한 줄을 그대로 두고 마지막 기록 다음의 빈 줄부터 채운다.
export function appendSessions(rows,additional) {
  const kept=rows.slice(0,rows.findLastIndex(hasSessionData)+1);
  if (kept.length+additional.length>MAX_SESSIONS) {
    return [...kept.filter(hasSessionData),...additional];
  }
  return [...kept,...additional,...rows.slice(kept.length+additional.length)];
}
