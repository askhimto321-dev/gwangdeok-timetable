// 비교할 때만 정규화한다. 일정 제목과 화면에 표시할 원문은 그대로 둔다.
export function searchKey(value) {
  return String(value ?? "").normalize("NFC").replace(/\s+/g, "").toLowerCase();
}

export function matchesMenu(item, q) {
  return !q || searchKey(`${item.label}${item.sub || ""}${item.group || ""}`).includes(q)
    || !!item.aliases?.some(alias => searchKey(alias).includes(q));
}

// 학년도 시작 전 실제 프로젝트는 관리자만 이용한다. 열린 화면에서도 같은 기준으로 판별한다.
export function projectMode(year, isAdmin) {
  return year >= 2027 ? "live" : isAdmin ? "prepare" : "practice";
}

export function volunteerMenus(year, isAdmin, openZone) {
  const mode = projectMode(year, isAdmin);
  const open = volunteerTab => () => openZone("records", {recordTab: "volunteer", volunteerTab});
  return [
    {
      key: "z-rec-volunteer", label: "봉사활동", sub: "확인서·나이스 대조",
      aliases: ["봉사활동 확인서 점검", "봉사시간", "인식 확인", "확인 대기", "나이스 엑셀", "NEIS"],
      run: open("check"),
    },
    {
      key: "z-rec-project", label: mode === "practice" ? "프봉·학주프 미리보기" : "프봉·학주프 관리",
      sub: mode === "practice" ? "2027학년도 · 가상 자료 연습" : mode === "prepare" ? "2027학년도 · 관리자 실제 저장" : `${year}학년도 · 신청부터 결과 확인까지`,
      aliases: ["프로젝트 봉사활동", "학생주도성 프로젝트", "학생주도 프로젝트", "프봉 신청", "학주프 신청", "프봉 학주프", "프봉 관리", "학주프 관리", "프로젝트 관리", "봉사활동 프로젝트"],
      run: open("project"),
    },
  ];
}

// 한글 조합을 마치는 Enter는 검색 결과 실행이나 일정 추가에 사용하지 않는다.
export function composing(event) {
  const key = event.nativeEvent ?? event;
  return key.isComposing || key.keyCode === 229;
}

export function moveSelection(list, current, step) {
  const rows = list?.querySelectorAll(".kdn-cmdk-row");
  if (!rows?.length) return 0;
  const next = Math.min(rows.length - 1, Math.max(0, current + step));
  rows[next].scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  return next;
}
