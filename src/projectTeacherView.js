// 검토자가 이미 조회한 자료에서만 담당교사별로 표시한다. 로그인과 요청 주체는 바꾸지 않는다.
export function teacherChoices(data) {
  if (!data?.actor.reviewer || data.actor.student) return [];
  const {actor, projects}=data;
  const names = new Map();
  if (actor.teacher) names.set(actor.id,actor.name);
  for (const p of projects) if (p.teacherId && !names.has(p.teacherId)) names.set(p.teacherId,p.teacherName);
  return [...names].map(([id,name])=>({id,name,own:actor.teacher && actor.id===id}));
}

export function projectTeacherView(data,teacherId) {
  if (!data?.actor.reviewer || data.actor.student || teacherId==null) return data;
  const own=!!data.actor.teacher && data.actor.id===teacherId;
  const projects=[], conflicts=[...(data.conflicts||[])];
  // 목록에서 숨긴 교사의 일정도 학생 중복 활동 검사에 반드시 포함한다.
  for (const p of data.projects) (teacherId && p.teacherId===teacherId ? projects : conflicts).push(p);
  return {...data,projects,conflicts,teacherView:true,viewOnly:!own,
    actor:{...data.actor,teacher:own,reviewer:false,admin:own && data.actor.admin}};
}
