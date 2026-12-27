import { createContext, useContext, useEffect } from "react";

// 현재 로그인·학기에서 직접 연 업무의 마지막 표시값만 보관한다. 학교 자료를 추가로 읽거나 쓰지 않는다.
export const WorkSummary = createContext(null);
export function useWorkSummary(key, text) {
  const memory = useContext(WorkSummary);
  useEffect(() => {
    if (memory && text) memory.set(key, text);
  }, [memory, key, text]);
}
