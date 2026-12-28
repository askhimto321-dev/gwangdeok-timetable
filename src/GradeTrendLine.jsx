import React from "react";

// 화면에서 구분할 수 있는 소수 둘째 자리 기준으로, 인접한 두 기록만 비교한다.
export function trendDirection(from, to, lowerIsBetter = true) {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  const change = Number(to.toFixed(2)) - Number(from.toFixed(2));
  if (change === 0) return "flat";
  return (lowerIsBetter ? change < 0 : change > 0) ? "up" : "down";
}

// 요약의 마지막 구간만 비교한다. 한쪽 기록이 없으면 유지 인원에서 제외한다.
export function countTrendDirections(rows, stepsOf, fromKey, toKey) {
  const counts = { up:0, flat:0, down:0, missing:0 };
  for (const row of rows) {
    const steps = stepsOf(row);
    const from = steps.find(item => item.key === fromKey);
    const to = steps.find(item => item.key === toKey);
    const direction = trendDirection(from?.value, to?.value);
    counts[direction ?? "missing"]++;
  }
  return counts;
}

// 좁은 화면에서 V자 아래쪽 숫자가 양쪽 선을 가리지 않도록, 축과 남은 간격이 충분할 때만 아래에 둔다.
export function labelBelow(points, i, maxY = 65) {
  const y = points[i]?.y;
  if (!Number.isFinite(y) || y > maxY) return false;
  const neighbors = [points[i-1]?.y, points[i+1]?.y].filter(Number.isFinite);
  return neighbors.some(n => n < y) && neighbors.every(n => n <= y);
}

// 학생 분석은 위아래에 한 줄씩 여유가 있다. 연속 상승·하락 구간에서는 완만한 선 쪽에
// 숫자를 놓고, 그 선의 기울기에 맞춰 좌우로 필요한 만큼만 옮긴다.
export function termLabelPosition(points, i) {
  const prev = points[i-1], point = points[i], next = points[i+1];
  const incoming = point?.y - prev?.y, outgoing = next?.y - point?.y;
  if (!(incoming * outgoing > 0)) return { below:labelBelow(points,i,100) };

  const near = Math.abs(incoming) < Math.abs(outgoing) ? prev : next;
  const below = near.y > point.y;
  // 이웃 숫자가 같은 높이에 붙어 있을 때는 각자 학기 칸 가운데를 지킨다.
  if (Math.max(Math.abs(incoming), Math.abs(outgoing)) < 15) return { below };
  const dx = near.x - point.x;
  // 그래프 높이의 2% 지점(최대 4.5px)에서 선과 점 중심 사이의 가로 거리를 구한다.
  const clearance = 2 * Math.abs(dx / (near.y - point.y));
  return { below, side:dx > 0 ? "left" : "right", clearance };
}

const lines = {
  up:   { label:"상승", shape:"실선", dash:"none", mini:"none" },
  down: { label:"하락", shape:"파선", dash:"7 6", mini:"2 3.6" },
  flat: { label:"유지", shape:"점선", dash:"0.1 5.6", mini:"0.1 3.5" },
};

export const trendKeyText = Object.values(lines).map(({label,shape}) => label+" "+shape).join(" · ");

export function trendSegments(points, lowerIsBetter = true) {
  const segments = [];
  points.forEach((to,i) => {
    const from = points[i-1];
    const direction = trendDirection(from?.value,to?.value,lowerIsBetter);
    if (!direction) return;
    segments.push({ index:i, direction, coordinates:from.x+","+from.y+" "+to.x+","+to.y,
      dash:lines[direction].dash, mini:lines[direction].mini });
  });
  return segments;
}

// 비교 그래프에서 색은 학생·학급을, 선 모양은 각 구간의 방향을 나타낸다.
export function GradeTrendLine({ points, miniature = false, lowerIsBetter = true, className, stroke, strokeWidth }) {
  return trendSegments(points,lowerIsBetter).map(({index,direction,coordinates,dash,mini}) =>
    <polyline key={index} className={className} data-trend={direction}
      points={coordinates} fill="none" stroke={stroke} strokeWidth={strokeWidth}
      vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeDasharray={miniature ? mini : dash}/>);
}

export function TrendLegend({ single = false }) {
  return <span className="kd-trend-key" role="group" aria-label="이전 기록 대비 변화" data-single={single || undefined}>
    {Object.entries(lines).map(([direction,{ label, shape, dash }]) =>
      <span key={direction} title={label+" · "+shape}>
        <svg width="24" height="10" viewBox="0 0 24 10" role="img" aria-label={shape}>
          <line x1="1.5" y1="5" x2="22.5" y2="5" data-trend={direction} stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeDasharray={dash}/>
        </svg>{label}
      </span>)}
  </span>;
}
