import React from "react";
import { CircleCheck, CircleX, Minus, CircleHelp, FileQuestion, CalendarX, ClipboardCheck } from "lucide-react";

// 판정 문구를 함께 표시하므로 아이콘은 보조기기에서 중복으로 읽지 않는다.
export function AdmissionStatusIcon({ status }) {
  const Icon = status === "satisfied" ? CircleCheck
    : status === "unsatisfied" ? CircleX
    : status === "no-minimum" ? Minus
    : status === "unavailable" ? CalendarX
    : status === "manual" ? ClipboardCheck
    : status === "unlinked" ? FileQuestion
    : CircleHelp;
  return <Icon className="admission-state-icon" size={16} aria-hidden="true"/>;
}
