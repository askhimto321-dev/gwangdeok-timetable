import { useCallback, useRef } from "react";

/* 표가 화면 아래로 삐져나가지 않게, 표가 시작하는 높이를 --fit-top 으로 알려 준다.
   위쪽 안내 줄이 생기거나 사라져도 다시 잰다. 돌려받은 값을 ref 로 붙이면 된다. */
export function useFitTop() {
  const stop = useRef(null);
  return useCallback(element => {
    stop.current?.();
    stop.current = null;
    if (!element || !window.ResizeObserver) return;
    let last = -1;
    const measure = () => {
      if (!element.offsetHeight) return;
      const top = Math.round(element.getBoundingClientRect().top + window.scrollY);
      if (top === last) return;
      last = top;
      element.style.setProperty("--fit-top", `${top}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    for (const part of element.parentElement?.children || []) if (part !== element) observer.observe(part);
    stop.current = () => observer.disconnect();
  }, []);
}
