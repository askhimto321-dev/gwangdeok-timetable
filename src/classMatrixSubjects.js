// 학번·이름·학기/누적 내신에 필요한 폭을 먼저 확보한다. 좁은 표는 두 칸씩 세로로 묶는다.
export function matrixSubjectWindow(width, total, anchor = 0) {
  const compact = width < 416;
  const reserved = compact ? 172 : 336;
  const capacity = Math.max(1, Math.floor((width - reserved - 1) / 76));
  // 마지막 화면에 한 과목만 남지 않도록 묶음 크기를 고르게 맞춘다.
  const pages = Math.max(1, Math.ceil(total / capacity));
  const size = Math.max(1, Math.ceil(total / pages));
  const page = Math.min(pages - 1, Math.max(0, Math.floor(anchor / size)));
  const start = page * size;
  return {compact, pages, page, size, start, end:Math.min(total, start + size)};
}
