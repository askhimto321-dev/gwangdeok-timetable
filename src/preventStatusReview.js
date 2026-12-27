// 출결 판정과 같은 나이스 자료만 사용한다. 부족은 남은 수업까지 모두 출석했을 때가 아닌 현재 기준.
export const currentShortage = st => st.status==="check" ? null : Math.max(0, st.need-st.att);
const quote = value => {
  const text=String(value ?? "");
  return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"','""') + '"';
};
export function statusCsv(rows,nameOf,attendanceTag,year,sem) {
  const lines=[["학기","과목","나이스 등록일","학번","이름","나이스 출석","기준","현재 부족","예상 추가","남은 수업","출석 판정","교수부 프로그램","예방지도 출석부"]];
  for(const {sid,row,st} of rows) {
    const valid=st.status!=="check";
    lines.push([year+"-"+sem,row.subject,st.registered,sid,nameOf(sid),valid?st.att:null,st.need||null,currentShortage(st),
      valid&&st.registered?st.projected:null,valid?st.remaining:null,attendanceTag(st),st.prog,st.sess]);
  }
  return "\ufeff"+lines.map(line=>line.map(quote).join(",")).join("\r\n");
}
