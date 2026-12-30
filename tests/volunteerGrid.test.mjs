import test from "node:test";
import assert from "node:assert/strict";
import { locateForm } from "../src/volunteerOcr.js";

// 양단 명단의 가운데 선이 부분적으로 지워지고, 끝 세 줄의 이름 획이 세로로 겹친 경우.
function grid({ centerLength, extraStroke }) {
  const w = 1654, h = 1800;
  const g = new Uint8Array(w * h).fill(255);
  const xs = [170];
  for (const width of [93, 98, 97, 96, 165, 110, 95, 94, 95, 94, 174, 110]) {
    xs.push(xs.at(-1) + width);
  }
  const head = 700, bottom = head + 16 * 50;
  const horizontal = y => g.fill(35, y * w + xs[0], y * w + xs[12] + 1);
  const vertical = (x, from, to) => {
    for (let y = from; y <= to; y++) g[y * w + x] = 35;
  };
  for (let y = 160; y < head; y += 60) horizontal(y);
  for (let y = head; y <= bottom; y += 50) horizontal(y);
  horizontal(1700);
  xs.forEach((x, i) => vertical(x, head, i === 6 ? head + centerLength : bottom));
  if (extraStroke) {
    for (let y = bottom - 150; y < bottom; y += 50) vertical(xs[10] + 65, y + 10, y + 40);
  }
  return { layout: locateForm(g, w, h), xs };
}

test("가운데 선이 60%만 남은 두 단 명단에서 이름 획과 실제 칸선을 구분한다", () => {
  const { layout, xs } = grid({ centerLength: 480, extraStroke: true });
  assert.equal(layout.rows.length, 15);
  assert.deepEqual(layout.V, xs);
});

test("선을 확인할 수 없는 위치에 추정으로 두 단의 경계를 만들지 않는다", () => {
  const { layout } = grid({ centerLength: 0, extraStroke: false });
  assert.equal(layout, null);
});
