import { researchSheets } from "./researchForms.js";
import { serviceSheets } from "./serviceSheets.js";

// 프봉과 학주프의 학교 양식을 같은 표 모양으로 돌려준다. HWP·HWPX·PDF·인쇄가 함께 쓴다.
export const formSheets=({serviceForm:form,photos=[]})=>
  form.kind.startsWith("research-") ? researchSheets(form,photos) : serviceSheets(form,photos);
