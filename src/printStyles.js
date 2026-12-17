// 출력 전용 규칙에는 화면용 색·글꼴 변환을 적용하지 않는다.
// 'print, screen'이나 'not print'는 화면에도 적용되므로 제외 대상이 아니다.
export function isPrintOnly(query) {
  return !!query && query.split(",").every(part => /^\s*(?:only\s+)?print(?:\s|$)/i.test(part));
}

// JSX의 <style>에는 화면과 용지 규칙이 섞인다. 주석, 따옴표 속 중괄호와
// @page 내부의 여백 상자까지 한 묶음으로 보존한다.
export function mapScreenBlocks(css, transform) {
  if (!/@(?:media|page)\b/i.test(css)) return transform(css);
  const tokens = /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\.|@(media|page)\b([^{};]*)\{|[{}]/gi;
  let match, start = 0, depth = 0, result = "";
  while ((match = tokens.exec(css))) {
    const [token, kind, query] = match;
    if (depth) {
      if (kind || token === "{") depth++;
      if (token === "}" && --depth === 0) {
        result += css.slice(start, tokens.lastIndex);
        start = tokens.lastIndex;
      }
    } else if (kind && (kind.toLowerCase() === "page" || isPrintOnly(query))) {
      result += transform(css.slice(start, match.index));
      start = match.index;
      depth = 1;
    }
  }
  return result + (depth ? css.slice(start) : transform(css.slice(start)));
}
