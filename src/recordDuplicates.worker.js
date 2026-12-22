import { findDuplicateSentences } from "./recordText.js";

// 교사가 입력하는 동안 학급 전체의 문장 비교가 화면 갱신을 막지 않게 한다.
self.onmessage = ({ data: { entries, ignore } }) => {
  self.postMessage(findDuplicateSentences(entries, { ignore }));
};
