// 정식 명단은 members에만 둔다. 준비용 구학번으로 실적이나 학생 계정을 조회하지 않는다.
export const projectMembers=p=>p.year===2027 && p.status==="draft" && !p.members?.length && p.previousMembers?.length
  ? p.previousMembers : (p.members || []);

export function memberRole(p,member){
  if(projectMembers(p)[0]?.sid===member.sid) return "대표";
  return p.deputySid===member.sid?"부대표":"참여";
}

// 기존 신청서와 호환되도록 명단의 첫 학생을 대표로 유지한다.
export function setMemberRole(members,deputySid,sid,role){
  const member=members.find(m=>m.sid===sid);
  const first=members[0]?.sid;
  if(!member) return {members,deputySid};
  if(role==="대표" && sid!==first){
    return {members:[member,...members.filter(m=>m!==member)],deputySid:deputySid===sid?first:deputySid};
  }
  if(role==="부대표" && sid!==first) return {members,deputySid:sid};
  if(role==="참여" && sid===deputySid) return {members,deputySid:""};
  return {members,deputySid};
}

export function toggleMember(members,deputySid,member){
  const exists=members.some(m=>m.sid===member.sid);
  const next=exists?members.filter(m=>m.sid!==member.sid):[...members,member];
  // 대표 제외 시 부대표가 우선 승계한다.
  if(exists && members[0]?.sid===member.sid && deputySid){
    return {...setMemberRole(next,"",deputySid,"대표"),deputySid:""};
  }
  return {members:next,deputySid:next.slice(1).some(m=>m.sid===deputySid)?deputySid:""};
}

// 학번이 틀린 까닭. 명단을 주지 않으면 2026학년도 학번으로 보고 새 학년도에 남아 있는 학생인지만 확인한다.
export function sidProblem({sid,name},roster) {
  if (!/^[123]\d{4}$/.test(sid) || !+sid.slice(1,3) || !+sid.slice(3)) return "학번 형식 오류";
  if (!roster) return sid[0]==="3" ? "2026학년도 3학년 · 졸업" : "";
  const listed=roster.find(s=>s.sid===sid);
  if (listed) return listed.name===name ? "" : "명단 이름 "+listed.name;
  const same=roster.filter(s=>s.name===name);
  return same.length===1 ? "명단 학번 "+same[0].sid : "명단에 없음";
}
