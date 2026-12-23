// 업무 화면 제목 앞에 붙는 그림표. 왼쪽 메뉴와 같은 그림을 쓰고, 색은 메뉴 묶음(수업·평가, 학생·학년, 내 업무)을 따릅니다.
// SectionMark는 화면 안 구역 제목용으로 조금 작습니다. 둘 다 넓은 업무 화면에서만 보이고 인쇄물에는 나오지 않습니다.
import React from "react";
import { ArrowLeftRight, BarChart3, BookOpen, CalendarDays, CheckCheck, ClipboardList, Clock, FileSpreadsheet, LayoutGrid, Megaphone, Phone, ShieldCheck, Users } from "lucide-react";
import "./sectionHeads.css";

const marks = {
  grades: [FileSpreadsheet, "blue"], stamps: [ClipboardList, "blue"], mock: [BarChart3, "blue"],
  records: [BookOpen, "green"], volunteer: [CheckCheck, "green"], placement: [LayoutGrid, "green"], contacts: [Phone, "green"],
  planner: [CalendarDays, "amber"], notice: [Megaphone, "amber"], club: [Users, "amber"], handover: [ArrowLeftRight, "amber"],
  minimum: [ShieldCheck, "teal"], timetable: [Clock, "violet"],
};

export function SectionMark({ icon: Icon, tone = "blue" }) {
  return <span className="kd-mark is-head" data-tone={tone} aria-hidden="true"><Icon size={16} strokeWidth={2.2}/></span>;
}

export default function ToolMark({ tool }) {
  const [Icon, tone] = marks[tool];
  return <span className="kd-mark" data-tone={tone} aria-hidden="true"><Icon size={19} strokeWidth={2.2}/></span>;
}
