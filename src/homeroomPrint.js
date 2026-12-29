// 학급담임 팝업 전용. A4 인쇄 가능 영역(184 × 270mm)보다 약간 작게 두고,
// 미리보기와 인쇄에서 같은 폭으로 줄을 바꿔서 실제 글꼴로 잰 쪽 경계를 유지한다.
export const homeroomPrintStyle = `
  body{-webkit-text-size-adjust:100%;text-size-adjust:100%}
  .page{width:183mm;min-height:268mm;padding:0;gap:8px;margin-inline:auto;overflow-wrap:anywhere}
  @media screen{.page{margin:12mm auto 24mm;box-shadow:0 0 0 10mm white}}
  .who{padding:7px 12px}.who strong{display:inline;margin-right:10px;font-size:13pt}
  .area{padding:8px 10px}.ah{padding-bottom:4px;margin-bottom:4px;break-after:avoid}
  .ah h3{font-size:10.5pt}.tx p{orphans:3;widows:3}
  .memo{min-height:14mm}.cover table.ov td{padding-block:3px}
  .compact{gap:6px;line-height:1.5}
  .compact .area{padding:6px 10px}.compact .tx p{margin-bottom:2px}
  .compact .ah{padding-bottom:3px;margin-bottom:3px}
  .compact ul.iss{margin-top:4px;padding:3px 7px;list-style:none}
  .compact ul.iss li{display:inline;margin:0}.compact ul.iss li+li:before{content:" · "}
  .compact .memo{min-height:10mm;padding:3px 10px}
  .dense{font-size:10pt;line-height:1.4;gap:5px}
  .dense .tx p{word-break:normal;margin:0}
  .dense .area{padding:5px 8px}
`;

// 한 문단이 빈 한 쪽보다 긴 경우에만 사용한다. 줄 끝에 가까운 문장·어절을 우선한다.
export function paragraphCut(chars, fits) {
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(chars.slice(0, mid).join(""))) lo = mid;
    else hi = mid - 1;
  }
  if (lo === 0 || lo === chars.length) return lo;
  // 다음 쪽에 몇 글자만 남지 않도록 두 줄 정도의 여유를 둔다.
  const max = Math.min(lo, chars.length - Math.min(100, Math.floor(chars.length / 3)));
  const min = Math.max(1, max - 60, Math.floor(max / 2));
  for (let end = max; end >= min; end--) {
    if (/[.!?。]/.test(chars[end - 1]) && /\s/.test(chars[end])) return end;
  }
  for (let end = max; end >= min; end--) {
    if (/\s/.test(chars[end - 1])) return end;
  }
  return max;
}

// 진로활동 등 하나의 영역도 한 쪽에 들어가지 않을 때만 나눈다.
// 도중에 점검 문구가 끼지 않게 마지막 본문 뒤에 한 번만 붙인다.
function splitArea(area, fits) {
  const rest = area.cloneNode(false);
  const heading = area.querySelector(".ah").cloneNode(true);
  const label = heading.querySelector("h3");
  if (!label.textContent.endsWith(" (계속)")) label.append(" (계속)");
  rest.append(heading);

  const body = area.querySelector(".tx");
  const checks = area.querySelector(".iss");
  const source = body || checks;
  const tail = source.cloneNode(false);
  rest.append(tail);
  if (body && checks) {
    rest.append(checks);
    if (fits()) {
      // 점검만으로도 한 쪽을 넘을 수 있다. 본문을 다시 쪼개지 않는다.
      tail.remove();
      return rest;
    }
  }
  // 점검 목록 첫 항목은 제목이다. 뒤쪽 항목부터 옮기고 제목은 두 쪽에 모두 둔다.
  const title = body ? null : source.firstElementChild;
  const first = title ? title.nextElementSibling : source.firstElementChild;
  while (source.lastElementChild !== first && !fits()) tail.prepend(source.lastElementChild);
  if (!fits()) {
    const chars = Array.from(first.textContent);
    const cut = paragraphCut(chars, text => {
      first.textContent = text;
      return fits();
    });
    if (!cut || cut === chars.length) {
      // 출력 환경에서 한 글자도 놓을 수 없다면 원문을 유지하고 브라우저가 나누도록 한다.
      first.textContent = chars.join("");
      source.append(...tail.children);
      if (body && checks) area.append(checks);
      return null;
    }
    first.textContent = chars.slice(0, cut).join("");
    const next = first.cloneNode(false);
    next.textContent = chars.slice(cut).join("");
    tail.prepend(next);
  }
  if (title) tail.prepend(title.cloneNode(true));
  return rest;
}

function arrangeStudent(first, fits) {
  if (fits(first)) return;
  first.classList.add("compact");
  if (fits(first)) return;
  first.classList.add("dense");
  if (fits(first)) return;

  // 학생이 바뀔 때는 항상 새 쪽. 한 장을 넘으면 글자를 더 줄이지 않고 영역째 옮긴다.
  const areas = Array.from(first.querySelectorAll(".area"));
  const memo = first.querySelector(".memo");
  for (const area of areas) area.remove();
  memo.remove();
  let page = first;
  const nextPage = () => {
    const next = first.cloneNode(false);
    const header = first.querySelector(".top").cloneNode(true);
    header.firstElementChild.append(" (계속)");
    const who = first.querySelector(".who").cloneNode(true);
    who.querySelector(".sign").remove();
    next.append(header, who);
    page.after(next);
    page = next;
  };
  for (const [index, area] of areas.entries()) {
    page.append(area);
    if (index === areas.length - 1) page.append(memo);
    if (!fits(page) && page.querySelector(".area") !== area) {
      nextPage();
      page.append(area);
      if (index === areas.length - 1) page.append(memo);
    }
    let current = area;
    while (!fits(page)) {
      const rest = splitArea(current, () => fits(page));
      if (!rest) break;
      nextPage();
      page.append(rest);
      if (index === areas.length - 1) page.append(memo);
      current = rest;
    }
  }
}

export function layoutHomeroomPrint(doc) {
  const firstPages = doc.querySelectorAll(".page:not(.cover)");
  const ruler = doc.createElement("section");
  ruler.className = "page";
  doc.body.append(ruler);
  const height = ruler.getBoundingClientRect().height;
  ruler.remove();
  const fits = page => page.getBoundingClientRect().height <= height + 0.5;
  for (const page of firstPages) arrangeStudent(page, fits);

  // 반 전체의 요약표도 여러 장이 될 수 있으므로 배치 후 각 학생의 실제 첫 쪽을 기록한다.
  let cover = doc.querySelector(".cover");
  if (!cover) return;
  const rows = [...cover.querySelectorAll("tbody tr")];
  if (!fits(cover)) {
    for (const row of rows) row.remove();
    for (const row of rows) {
      const body = cover.querySelector("tbody");
      body.append(row);
      if (body.childElementCount > 1 && !fits(cover)) {
        const next = cover.cloneNode(true);
        next.querySelector("tbody").replaceChildren(row);
        cover.after(next);
        cover = next;
      }
    }
  }
  const pages = [...doc.querySelectorAll(".page")];
  rows.forEach((row, i) => { row.lastElementChild.textContent = pages.indexOf(firstPages[i]) + 1; });
}
