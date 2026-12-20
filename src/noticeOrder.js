// 같은 순위는 원래 발행 순서를 유지한다. 늦게 도착한 자료의 등록 순서에는 의존하지 않는다.
const priorities = ["urgent", "prevention", "school", "grade", "planner", "placement", "mock", "updates"];

export function schoolNoticeKind(item) {
  return item.urgent === true || item.priority === "urgent" ||
    /^\s*(?:\[긴급\]|【긴급】|\(긴급\)|긴급(?:\s|[:·!]|$))/.test(item.title || "") ? "urgent" : "school";
}

export function sortNotices(items) {
  return [...items].sort((a,b) => priorities.indexOf(a.kind) - priorities.indexOf(b.kind) || a.order - b.order);
}
