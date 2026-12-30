import ToolMark from "./ToolMark.jsx";
import { WORK_YEAR, localYearKey } from "./schoolYear.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import NeisRecordHelper from "./NeisRecordHelper.jsx";
import { getUiMode } from "./uiMode.js";
import StartPanel from "./StartPanel.jsx";
import { useIsMobile } from "./useMobile.js";
import {
  Upload, Search, Copy, ExternalLink, UsersRound, BookOpenCheck, ClipboardCheck,
  CalendarDays, Link2, FileSpreadsheet, Check, AlertTriangle, X, GraduationCap,
  ListChecks, Database, Save, RefreshCw, Trash2, Pencil, MessageSquareText,
  FileText, UserRound, Filter, CheckCircle2, CircleDashed, Printer, Phone, MessageSquare,
} from "lucide-react";

const FONT = '"KDRound","Pretendard","SUIT","Noto Sans KR","Malgun Gothic",sans-serif';
const IAM_TEACHER_URL = "https://id.iamservice.net/login";
const ACADEMIC_STATUS_OPTIONS = ["재학", "전입", "전출", "자퇴"];
const LEADERSHIP_ROLE_OPTIONS = [
  "없음",
  "1학기 학급자치회장", "1학기 학급자치부회장",
  "2학기 학급자치회장", "2학기 학급자치부회장",
  "학급자치회장", "학급자치부회장",
  "학생자치회장", "학생자치부회장",
];
const LEADERSHIP_ROLE_FILTERS = [
  ["전체", "전체 자치 역할"],
  ["1학기 학급자치회장", "1학기 학급자치회장"],
  ["1학기 학급자치부회장", "1학기 학급자치부회장"],
  ["2학기 학급자치회장", "2학기 학급자치회장"],
  ["2학기 학급자치부회장", "2학기 학급자치부회장"],
  ["학급자치회장", "학기 미지정 학급자치회장"],
  ["학급자치부회장", "학기 미지정 학급자치부회장"],
  ["학생자치회장", "학생자치회장"],
  ["학생자치부회장", "학생자치부회장"],
  ["없음", "자치 역할 없음"],
];

function cleanText(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function cleanMultiline(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.replace(/[\t ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function normalizePhone(value) {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10 && digits.startsWith("10")) digits = `0${digits}`;
  if (digits.length === 9 && !digits.startsWith("0")) digits = `0${digits}`;
  return digits;
}

function formatPhone(value) {
  const digits = normalizePhone(value);
  if (/^010\d{8}$/.test(digits)) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  if (/^0\d{9,10}$/.test(digits)) {
    if (digits.startsWith("02")) return `${digits.slice(0, 2)}-${digits.slice(2, digits.length - 4)}-${digits.slice(-4)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, digits.length - 4)}-${digits.slice(-4)}`;
  }
  return digits;
}

function workbookRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: "" });
}

function sheetCell(workbook, sheetName, rowIndex, colIndex) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet || rowIndex < 0 || colIndex < 0) return null;
  return sheet[XLSX.utils.encode_cell({ r: rowIndex, c: colIndex })] || null;
}

function displayCell(workbook, sheetName, rowIndex, colIndex) {
  const cell = sheetCell(workbook, sheetName, rowIndex, colIndex);
  return cleanText(cell?.w ?? cell?.v ?? "");
}

function cellUrl(workbook, sheetName, rowIndex, colIndex) {
  const cell = sheetCell(workbook, sheetName, rowIndex, colIndex);
  const target = cleanText(cell?.l?.Target || "");
  if (target) return target;
  const raw = cleanText(cell?.v || "");
  return /^https?:\/\//i.test(raw) ? raw : "";
}

function findHeaderRow(rows, required) {
  return rows.findIndex(row => required.every(label => row.some(cell => cleanText(cell).includes(label))));
}

function columnIndex(header, candidates) {
  return header.findIndex(cell => candidates.some(candidate => cleanText(cell).replace(/\s/g, "").includes(candidate.replace(/\s/g, ""))));
}

function normalizeSid(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return /^\d{5}$/.test(digits) ? digits : "";
}

function normalizeAcademicStatus(value) {
  const text = cleanText(value);
  if (text.includes("자퇴")) return "자퇴";
  if (text.includes("전출")) return "전출";
  if (text.includes("전입")) return "전입";
  return "재학";
}

function normalizeLeadershipRole(value) {
  const raw = cleanText(value);
  if (!raw || raw === "없음") return "없음";
  const text = raw.replace(/\s/g, "");
  const roles = [];
  const add = role => { if (role && !roles.includes(role)) roles.push(role); };
  if (/1학기.*학급자치.*부회장/.test(text)) add("1학기 학급자치부회장");
  else if (/1학기.*학급자치.*회장/.test(text)) add("1학기 학급자치회장");
  if (/2학기.*학급자치.*부회장/.test(text)) add("2학기 학급자치부회장");
  else if (/2학기.*학급자치.*회장/.test(text)) add("2학기 학급자치회장");
  if (/학생자치.*부회장/.test(text)) add("학생자치부회장");
  else if (/학생자치.*회장/.test(text)) add("학생자치회장");
  if (!roles.length && (/학급자치.*부회장/.test(text) || /학급.*부회장/.test(text))) add("학급자치부회장");
  else if (!roles.length && (/학급자치.*회장/.test(text) || /학급.*회장/.test(text))) add("학급자치회장");
  return roles.length ? roles.join(" · ") : raw;
}

function leadershipRoleOptionLabel(value) {
  return value === "없음" ? "-" : value;
}

function leadershipOptionsFor(value) {
  const normalized = normalizeLeadershipRole(value);
  return normalized !== "없음" && !LEADERSHIP_ROLE_OPTIONS.includes(normalized)
    ? [normalized, ...LEADERSHIP_ROLE_OPTIONS]
    : LEADERSHIP_ROLE_OPTIONS;
}

function leadershipRoleTokens(value) {
  return normalizeLeadershipRole(value).split("·").map(cleanText).filter(Boolean);
}

function leadershipRoleMatches(value, filter) {
  if (!filter || filter === "전체") return true;
  const tokens = leadershipRoleTokens(value);
  return filter === "없음" ? tokens.length === 1 && tokens[0] === "없음" : tokens.includes(filter);
}

function leadershipRoleTone(value) {
  const text = normalizeLeadershipRole(value);
  if (text === "없음") return "none";
  if (/학생자치.*부회장/.test(text)) return "student-vice";
  if (/학생자치.*회장/.test(text)) return "student-chair";
  if (/학급자치.*부회장/.test(text)) return "class-vice";
  if (/학급자치.*회장/.test(text)) return "class-chair";
  return "other";
}

function parseClassAutonomyRoles(rows) {
  const roleBySid = new Map();
  const appendRole = (sid, role) => {
    if (!sid || !role) return;
    const current = roleBySid.get(sid);
    roleBySid.set(sid, current ? normalizeLeadershipRole(`${current} · ${role}`) : normalizeLeadershipRole(role));
  };
  rows.forEach((row, headerIndex) => {
    const labels = row.map(cleanText);
    const chairIndex = labels.findIndex(value => value.includes("학급자치회장"));
    const viceIndex = labels.findIndex(value => value.includes("학급자치부회장"));
    if (chairIndex < 0 && viceIndex < 0) return;
    const classIndex = labels.findIndex(value => value === "반");
    let semester = "";
    // 해당 표의 바로 위쪽에서 가장 가까운 학기 제목을 우선 사용합니다.
    // 같은 시트에 1·2학기 자치회 표가 연속으로 있어도 뒤쪽 제목이 앞 표를 덮어쓰지 않습니다.
    for (let index = headerIndex - 1; index >= Math.max(0, headerIndex - 10); index -= 1) {
      const title = (rows[index] || []).map(cleanText).join(" ");
      // 표 제목의 연도-학기 표기를 정확히 읽습니다. 2026-1을 2학기로 잘못
      // 판정하거나, 아래쪽 2학기 제목이 위쪽 1학기 표에 섞이지 않게 합니다.
      const explicit = /학급자치|자치회|학기\s*조직/.test(title)
        ? title.match(/20\d{2}\s*(?:[-./]\s*([12])|년\s*([12])\s*학기)/)
        : null;
      const semesterNumber = explicit?.[1] || explicit?.[2];
      if (semesterNumber) { semester = semesterNumber === "1" ? "1학기" : "2학기"; break; }
      if (/(?:^|\s)1학기(?:\s|$)/.test(title)) { semester = "1학기"; break; }
      if (/(?:^|\s)2학기(?:\s|$)/.test(title)) { semester = "2학기"; break; }
    }
    let blankCount = 0;
    for (let rowIndex = headerIndex + 1; rowIndex < Math.min(rows.length, headerIndex + 18); rowIndex += 1) {
      const dataRow = rows[rowIndex] || [];
      const classNumber = classIndex >= 0 ? Number(dataRow[classIndex]) : 0;
      const chairSid = chairIndex >= 0 ? normalizeSid(dataRow[chairIndex]) : "";
      const viceSid = viceIndex >= 0 ? normalizeSid(dataRow[viceIndex]) : "";
      if (!classNumber && !chairSid && !viceSid) {
        blankCount += 1;
        if (blankCount >= 3) break;
        continue;
      }
      blankCount = 0;
      if (chairSid) appendRole(chairSid, `${semester ? `${semester} ` : ""}학급자치회장`);
      if (viceSid) appendRole(viceSid, `${semester ? `${semester} ` : ""}학급자치부회장`);
    }
  });
  return roleBySid;
}

function studentPlacementFromSid(value) {
  const sid = normalizeSid(value);
  if (!/^\d{5}$/.test(sid)) return { classNumber: null, number: null };
  const classNumber = Number(sid.slice(1, 3));
  const number = Number(sid.slice(3, 5));
  return {
    classNumber: classNumber >= 1 && classNumber <= 20 ? classNumber : null,
    number: number >= 1 && number <= 60 ? number : null,
  };
}

function normalizeContactItem(item) {
  const sid = normalizeSid(item?.sid);
  const sidPlacement = studentPlacementFromSid(sid);
  const rawClass = Number(item?.classNumber);
  const rawNumber = Number(item?.number);
  return {
    ...item,
    sid,
    name: cleanText(item?.name),
    classNumber: sidPlacement.classNumber || (rawClass >= 1 && rawClass <= 20 ? rawClass : null),
    number: sidPlacement.number || (rawNumber >= 1 && rawNumber <= 60 ? rawNumber : null),
    studentPhone: normalizePhone(item?.studentPhone),
    guardianPhone: normalizePhone(item?.guardianPhone),
    note: cleanText(item?.note),
    enrollmentStatus: normalizeAcademicStatus(item?.enrollmentStatus),
    leadershipRole: normalizeLeadershipRole(item?.leadershipRole),
    leadershipRoleSource: cleanText(item?.leadershipRoleSource),
    leadershipRoleEditedAt: cleanText(item?.leadershipRoleEditedAt),
  };
}

function parseContacts(workbook) {
  const sheetName = workbook.SheetNames.find(name => cleanText(name) === "2학년명렬") || workbook.SheetNames.find(name => /2학년.*명렬/.test(name));
  if (!sheetName) return [];
  const rows = workbookRows(workbook, sheetName);
  const headerIndex = findHeaderRow(rows, ["학번", "이름"]);
  if (headerIndex < 0) return [];
  const header = rows[headerIndex];
  const sidIndex = columnIndex(header, ["학번"]);
  const nameIndex = columnIndex(header, ["이름"]);
  const classIndex = header.findIndex(cell => cleanText(cell) === "반");
  const numberIndex = header.findIndex(cell => cleanText(cell) === "번호");
  const studentPhoneIndex = columnIndex(header, ["휴대폰(학생)", "학생휴대폰", "학생전화"]);
  const guardianPhoneIndex = columnIndex(header, ["휴대폰(학부모)", "학부모휴대폰", "보호자휴대폰", "보호자전화"]);
  const noteIndex = columnIndex(header, ["비고(특이사항)", "특이사항", "비고"]);
  const statusIndex = columnIndex(header, ["학적 상태", "학적", "재학 상태"]);
  const roleIndex = columnIndex(header, ["학급/학생 자치", "학생회 역할", "자치회 역할", "역할"]);
  const autonomyRoles = parseClassAutonomyRoles(rows);
  const seen = new Set();
  return rows.slice(headerIndex + 1).map(row => {
    const sid = normalizeSid(row[sidIndex]);
    const name = cleanText(row[nameIndex]);
    if (!sid || !name || seen.has(sid)) return null;
    seen.add(sid);
    const sidPlacement = studentPlacementFromSid(sid);
    return normalizeContactItem({
      sid,
      name,
      classNumber: sidPlacement.classNumber || Number(row[classIndex]) || null,
      number: sidPlacement.number || Number(row[numberIndex]) || null,
      studentPhone: row[studentPhoneIndex],
      guardianPhone: row[guardianPhoneIndex],
      note: row[noteIndex],
      enrollmentStatus: statusIndex >= 0 ? row[statusIndex] : "재학",
      leadershipRole: roleIndex >= 0 && cleanText(row[roleIndex]) ? row[roleIndex] : (autonomyRoles.get(sid) || "없음"),
      leadershipRoleSource: "excel",
    });
  }).filter(Boolean).sort((a, b) => Number(a.classNumber) - Number(b.classNumber) || Number(a.number) - Number(b.number) || Number(a.sid) - Number(b.sid));
}

function parseActivitySheet(workbook, sheetName, category) {
  const rows = workbookRows(workbook, sheetName);
  if (!rows.length) return [];
  const headerIndex = findHeaderRow(rows, ["일자", "누가기록"]);
  if (headerIndex < 0) return [];
  const header = rows[headerIndex];
  const dateIndex = columnIndex(header, ["일자"]);
  const periodIndex = columnIndex(header, ["교시"]);
  const recordIndex = columnIndex(header, ["누가기록"]);
  const hoursIndex = header.findIndex(cell => cleanText(cell) === "이수시간");
  const formIndex = columnIndex(header, ["구글 폼 링크", "학급 공유용"]);
  const responseIndex = columnIndex(header, ["구글 답변 링크", "선생님 확인용"]);
  const separateLinkHeader = rows.findIndex((row, index) => index > headerIndex && row.some(cell => cleanText(cell).includes("구글 폼 링크")) && row.some(cell => cleanText(cell).includes("구글 답변 링크")));
  return rows.slice(headerIndex + 1).map((row, offset) => {
    const rowIndex = headerIndex + 1 + offset;
    if (separateLinkHeader >= 0 && rowIndex >= separateLinkHeader) return null;
    const record = cleanText(row[recordIndex]);
    const date = displayCell(workbook, sheetName, rowIndex, dateIndex);
    if (!record || /구글\s*폼\s*링크|구글\s*답변\s*링크/.test(record) || (!date && !row[periodIndex] && !row[hoursIndex])) return null;
    return {
      id: `${category}-${sheetName}-${rowIndex}`,
      category,
      date,
      period: displayCell(workbook, sheetName, rowIndex, periodIndex),
      record,
      hours: displayCell(workbook, sheetName, rowIndex, hoursIndex),
      formUrl: formIndex >= 0 ? cellUrl(workbook, sheetName, rowIndex, formIndex) : "",
      responseUrl: responseIndex >= 0 ? cellUrl(workbook, sheetName, rowIndex, responseIndex) : "",
    };
  }).filter(Boolean);
}

function parseCareerLessons(workbook) {
  const sheetName = workbook.SheetNames.find(name => cleanText(name) === "생기부(진로-수업)");
  if (!sheetName) return [];
  const rows = workbookRows(workbook, sheetName);
  const headerIndex = findHeaderRow(rows, ["누가기록", "진로 특기"]);
  if (headerIndex < 0) return [];
  const header = rows[headerIndex];
  const lessonIndex = columnIndex(header, ["일자"]);
  const recordIndex = columnIndex(header, ["누가기록"]);
  const hoursIndex = header.findIndex(cell => cleanText(cell) === "이수시간");
  return rows.slice(headerIndex + 1).map((row, offset) => {
    const rowIndex = headerIndex + 1 + offset;
    const record = cleanText(row[recordIndex]);
    if (!record) return null;
    return {
      id: `진로수업-${rowIndex}`,
      category: "진로 수업",
      date: displayCell(workbook, sheetName, rowIndex, lessonIndex),
      period: "",
      record,
      hours: displayCell(workbook, sheetName, rowIndex, hoursIndex),
      formUrl: "",
      responseUrl: "",
    };
  }).filter(Boolean);
}

function parseCareerActivityLinks(workbook) {
  const sheetName = workbook.SheetNames.find(name => cleanText(name) === "생기부(진로-활동)");
  if (!sheetName) return [];
  const rows = workbookRows(workbook, sheetName);
  const headerIndex = rows.findIndex(row => row.some(cell => cleanText(cell).includes("구글 폼 링크")) && row.some(cell => cleanText(cell).includes("구글 답변 링크")));
  if (headerIndex < 0) return [];
  const header = rows[headerIndex];
  const formIndex = columnIndex(header, ["구글 폼 링크", "학급 공유용"]);
  const responseIndex = columnIndex(header, ["구글 답변 링크", "선생님 확인용"]);
  const output = [];
  for (let rowIndex = headerIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const title = cleanText(rows[rowIndex]?.[0]);
    const formLabel = displayCell(workbook, sheetName, rowIndex, formIndex);
    const responseLabel = displayCell(workbook, sheetName, rowIndex, responseIndex);
    const formUrl = cellUrl(workbook, sheetName, rowIndex, formIndex);
    const responseUrl = cellUrl(workbook, sheetName, rowIndex, responseIndex);
    if (!title || (!formLabel && !responseLabel && !formUrl && !responseUrl)) continue;
    output.push({
      id: `진로활동링크-${rowIndex}`,
      category: "진로 활동",
      title,
      formLabel,
      responseLabel,
      formUrl,
      responseUrl,
    });
  }
  return output;
}

function parseAssignments(workbook) {
  const sheetName = workbook.SheetNames.find(name => /생기부\(동아리/.test(name));
  if (!sheetName) return [];
  const rows = workbookRows(workbook, sheetName);
  const headerIndex = findHeaderRow(rows, ["학번", "이름", "동아리"]);
  if (headerIndex < 0) return [];
  const header = rows[headerIndex];
  const classIndex = columnIndex(header, ["반"]);
  const sidIndex = columnIndex(header, ["학번"]);
  const nameIndex = columnIndex(header, ["이름"]);
  const clubIndex = header.findIndex((cell, index) => index < 10 && cleanText(cell) === "동아리");
  const serviceIndex = header.findIndex((cell, index) => index < 10 && cleanText(cell).includes("프로젝트 봉사활동"));
  const studentProjectIndex = header.findIndex((cell, index) => index < 10 && cleanText(cell).includes("학생주도 프로젝트"));
  return rows.slice(headerIndex + 1).map(row => {
    const sid = normalizeSid(row[sidIndex]);
    if (!sid || !sid.startsWith("2")) return null;
    return {
      sid,
      name: cleanText(row[nameIndex]),
      classNumber: Number(row[classIndex]) || Number(sid.slice(1, 3)) || null,
      number: Number(sid.slice(3, 5)) || null,
      club: cleanText(row[clubIndex]),
      clubTeacher: cleanText(row[clubIndex + 1]),
      service: cleanText(row[serviceIndex]),
      serviceTeacher: cleanText(row[serviceIndex + 1]),
      studentProject: cleanText(row[studentProjectIndex]),
      studentProjectTeacher: cleanText(row[studentProjectIndex + 1]),
    };
  }).filter(Boolean);
}

function parseGradeDepartmentWorkbook(arrayBuffer, fileName) {
  const workbook = XLSX.read(arrayBuffer, { type: "array", cellDates: false, cellStyles: true });
  const contacts = parseContacts(workbook);
  const activities = [
    ...parseActivitySheet(workbook, "생기부(자율)", "자율/자치"),
    ...parseActivitySheet(workbook, "생기부(진로-활동)", "진로 활동"),
    ...parseCareerLessons(workbook),
  ];
  const assignments = parseAssignments(workbook);
  const activityLinks = parseCareerActivityLinks(workbook);
  const checklistSheet = workbook.SheetNames.find(name => cleanText(name) === "생기부 점검");
  const checklistRows = checklistSheet ? workbookRows(workbook, checklistSheet) : [];
  const checklistTitle = cleanText(checklistRows?.[0]?.[0]);
  return {
    contacts,
    records: {
      activities,
      activityLinks,
      assignments,
      reflections: [],
      reflectionSources: [],
      checklistAvailable: /2학년/.test(checklistTitle),
      checklistTitle,
    },
    sourceName: fileName,
    importedAt: new Date().toISOString(),
  };
}

function reflectionActivityName(sheetName) {
  return cleanText(sheetName).replace(/\((\d{3,4})\)$/, "").replace(/[_-]+/g, " ").trim();
}

function reflectionDate(sheetName) {
  const match = cleanText(sheetName).match(/\((\d{3,4})\)$/);
  if (!match) return "";
  const digits = match[1];
  return digits.length === 3 ? `${digits[0]}/${digits.slice(1)}` : `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function normalizeReflectionItem(item) {
  const sid = normalizeSid(item?.sid);
  const sourceSheet = cleanText(item?.sourceSheet || "");
  const rawActivity = cleanText(item?.activity || "");
  return {
    ...item,
    sid,
    activity: reflectionActivityName(rawActivity || sourceSheet),
    date: cleanText(item?.date) || reflectionDate(sourceSheet) || reflectionDate(rawActivity),
    // Google Forms의 반 응답에는 오입력이 있을 수 있어 학번의 반·번호를 우선 사용합니다.
    classNumber: Number(sid.slice(1, 3)) || Number(item?.classNumber) || null,
    number: Number(sid.slice(3, 5)) || Number(item?.number) || null,
    name: cleanText(item?.name),
    response: cleanMultiline(item?.response),
  };
}

export function parseReflectionWorkbook(arrayBuffer, fileName) {
  const workbook = XLSX.read(arrayBuffer, { type: "array", cellDates: false });
  const sourceId = `reflection-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const reflections = [];
  workbook.SheetNames.forEach(sheetName => {
    if (/학적|학생별\s*소감문\s*확인|특기\s*사항|봉사/.test(cleanText(sheetName))) return; // 행사 특기사항 취합 파일은 생기부 업무 '행사 세특'에서 올려요
    const rows = workbookRows(workbook, sheetName);
    const headerIndex = rows.slice(0, 12).findIndex(row => row.some(cell => cleanText(cell).includes("학번")) && row.some(cell => cleanText(cell).includes("이름")));
    if (headerIndex < 0) return;
    const header = rows[headerIndex];
    const classIndex = columnIndex(header, ["반?", "반", "학급"]);
    const sidIndex = columnIndex(header, ["학번?", "학번"]);
    const nameIndex = columnIndex(header, ["이름?", "이름"]);
    const excluded = new Set([classIndex, sidIndex, nameIndex]);
    let responseIndex = header.findIndex((cell, index) => !excluded.has(index) && /소감|느낀점|작성하세요|응답|의견/.test(cleanText(cell)));
    if (responseIndex < 0) {
      responseIndex = header.reduce((best, cell, index) => (!excluded.has(index) && cleanText(cell).length > cleanText(header[best] || "").length ? index : best), -1);
    }
    if (responseIndex < 0) return;
    rows.slice(headerIndex + 1).forEach(row => {
      const sid = normalizeSid(row[sidIndex]);
      const name = cleanText(row[nameIndex]);
      const response = cleanMultiline(row[responseIndex]);
      if (!sid || !name || !response) return;
      reflections.push({
        id: `${sourceId}-${sheetName}-${sid}`,
        sourceId,
        sourceName: fileName,
        sourceSheet: sheetName,
        activity: reflectionActivityName(sheetName),
        date: reflectionDate(sheetName),
        classNumber: Number(row[classIndex]) || Number(sid.slice(1, 3)) || null,
        number: Number(sid.slice(3, 5)) || null,
        sid,
        name,
        response,
      });
    });
  });
  return {
    source: { id: sourceId, name: fileName, importedAt: new Date().toISOString(), count: reflections.length },
    reflections,
  };
}

async function copyText(text) {
  const value = String(text || "");
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function openPrintDocument({ title, subtitle = "", headers, rows, columnWidths = [] }) {
  const popup = window.open("", "_blank", "width=1280,height=900");
  if (!popup) return false;
  const colgroup = columnWidths.length
    ? `<colgroup>${columnWidths.map(width => `<col style="width:${escapeHtml(width)}">`).join("")}</colgroup>`
    : "";
  popup.document.open();
  popup.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    @page{size:A4 landscape;margin:8mm}
    *{box-sizing:border-box}html,body{margin:0;padding:0;color:#23364d;font-family:"KDRound","Pretendard","SUIT","Noto Sans KR","Malgun Gothic",sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{padding:4mm;background:#fff}.print-head{display:flex;justify-content:space-between;align-items:flex-end;gap:12px;padding-bottom:8px;margin-bottom:10px;border-bottom:2px solid #456f9b}.print-head h1{margin:0;font-size:18px}.print-head p{margin:4px 0 0;color:#687b90;font-size:10px;line-height:1.5}.print-head small{color:#7d8b9b;font-size:9px;white-space:nowrap}
    table{width:100%;border-collapse:collapse;table-layout:fixed}th{background:#edf4fb;color:#3d5875;font-size:9px;font-weight:900;text-align:center;padding:6px 5px;border:1px solid #cbd8e5}td{font-size:8.8px;line-height:1.45;padding:6px 5px;border:1px solid #d8e1eb;text-align:center;vertical-align:top;overflow-wrap:anywhere;word-break:break-word;white-space:normal}td.text{text-align:left;white-space:pre-wrap}.status{display:inline-block;padding:2px 6px;border-radius:999px;font-weight:900}.submitted{background:#e9f6ee;color:#24704c}.missing{background:#fff0ed;color:#aa493f}
    tr{break-inside:avoid;page-break-inside:avoid}thead{display:table-header-group}
    @media print{body{padding:0}.no-print{display:none!important}}
  </style></head><body><header class="print-head"><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p></div><small>${new Date().toLocaleString("ko-KR")}</small></header><table>${colgroup}<thead><tr>${headers.map(header => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td class="${cell?.className || ""}">${cell?.html ?? escapeHtml(cell?.value ?? cell ?? "-")}</td>`).join("")}</tr>`).join("")}</tbody></table><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),180));<\/script></body></html>`);
  popup.document.close();
  return true;
}

function EmptyState({ title, description }) {
  return <div className="gdt-empty"><FileSpreadsheet size={34}/><b>{title}</b><span>{description}</span></div>;
}

function countSummary(data) {
  return {
    contacts: data?.contacts?.length || 0,
    activities: data?.records?.activities?.length || 0,
    links: data?.records?.activityLinks?.length || 0,
    assignments: data?.records?.assignments?.length || 0,
    reflections: data?.records?.reflections?.length || 0,
    reflectionFiles: data?.records?.reflectionSources?.length || 0,
  };
}

function DataManagementWorkspace({ appliedData, draft, setDraft, canManage, actor, persist, db, showToast, draftKey }) {
  const mainFileRef = useRef(null);
  const reflectionFileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const appliedSummary = countSummary(appliedData);
  const draftSummary = countSummary(draft);

  const importMain = async event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const parsed = parseGradeDepartmentWorkbook(await file.arrayBuffer(), file.name);
      if (!parsed.contacts.length) throw new Error("'2학년명렬' 시트에서 학생 비상연락망을 찾지 못했습니다.");
      const previousSource = draft || appliedData || {};
      const previousRecords = previousSource.records || {};
      // 파일 재업로드 시 엑셀에서 읽은 학기별 역할은 새로 계산하되,
      // 홈페이지에서 교사가 직접 수정해 저장한 역할만 우선 유지합니다.
      const manualRoles = new Map((previousSource.contacts || [])
        .filter(item => item?.leadershipRoleSource === "manual" || item?.leadershipRoleEditedAt)
        .map(item => [normalizeSid(item.sid), item]));
      parsed.contacts = parsed.contacts.map(item => {
        const manual = manualRoles.get(item.sid);
        return manual ? normalizeContactItem({
          ...item,
          leadershipRole: manual.leadershipRole,
          leadershipRoleSource: "manual",
          leadershipRoleEditedAt: manual.leadershipRoleEditedAt || new Date().toISOString(),
        }) : item;
      });
      parsed.records.reflections = previousRecords.reflections || [];
      parsed.records.reflectionSources = previousRecords.reflectionSources || [];
      parsed.updatedBy = actor?.name || actor?.id || "관리자";
      setDraft(parsed);
      showToast(`2학년부 파일을 임시 작업본으로 불러왔습니다. 연락망 ${parsed.contacts.length}명 · 활동 ${parsed.records.activities.length}건`, "success");
    } catch (error) {
      showToast(`파일을 불러오지 못했습니다. ${error.message}`, "error");
    } finally { setBusy(false); }
  };

  const importReflections = async event => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    setBusy(true);
    try {
      let working = draft || appliedData || { contacts: [], records: { activities: [], activityLinks: [], assignments: [], reflections: [], reflectionSources: [] } };
      const existingSources = [...(working.records?.reflectionSources || [])];
      const existingReflections = [...(working.records?.reflections || [])];
      let importedCount = 0;
      for (const file of files) {
        const parsed = parseReflectionWorkbook(await file.arrayBuffer(), file.name);
        if (!parsed.reflections.length) continue;
        const oldSourceIds = existingSources.filter(source => source.name === file.name).map(source => source.id);
        const cleanReflections = existingReflections.filter(item => !oldSourceIds.includes(item.sourceId));
        existingReflections.splice(0, existingReflections.length, ...cleanReflections, ...parsed.reflections);
        const cleanSources = existingSources.filter(source => source.name !== file.name);
        existingSources.splice(0, existingSources.length, ...cleanSources, parsed.source);
        importedCount += parsed.reflections.length;
      }
      working = {
        ...working,
        records: { ...(working.records || {}), reflections: existingReflections, reflectionSources: existingSources },
        updatedBy: actor?.name || actor?.id || "관리자",
      };
      setDraft(working);
      showToast(`소감문 ${importedCount}건을 임시 작업본에 불러왔습니다.`, importedCount ? "success" : "error");
    } catch (error) {
      showToast(`소감문 파일을 불러오지 못했습니다. ${error.message}`, "error");
    } finally { setBusy(false); }
  };

  const saveDraft = () => {
    if (!draft) return showToast("저장할 임시 작업본이 없습니다.", "error");
    try {
      localStorage.setItem(draftKey, JSON.stringify(draft));
      showToast("업로드 자료를 현재 브라우저 임시본으로 저장했습니다.", "success");
    } catch {
      showToast("임시 저장 공간이 부족합니다. 소감문 파일 수를 줄이거나 학교 자료에 바로 반영해주세요.", "error");
    }
  };

  const applyDraft = async () => {
    if (!draft) return showToast("반영할 임시 작업본이 없습니다.", "error");
    setBusy(true);
    const applied = { ...draft, appliedAt: new Date().toISOString(), updatedBy: actor?.name || actor?.id || "관리자" };
    const next = { ...(db.gradeDepartmentData || {}), "2": applied };
    const ok = await persist({ gradeDepartmentData: next });
    if (ok) {
      try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
      setDraft(null); // 합쳐진 학교 자료로 다시 채워요(아래 useEffect)
      showToast("2학년부 자료를 학교 공용 화면에 반영했습니다.", "success");
    }
    setBusy(false);
  };

  const clearDraft = () => {
    if (!window.confirm("현재 브라우저의 임시 작업본을 초기화할까요? 학교 반영본은 삭제되지 않습니다.")) return;
    try { localStorage.removeItem(draftKey); } catch { /* ignore */ }
    setDraft(appliedData || null);
    showToast("임시 작업본을 초기화했습니다.", "success");
  };

  const removeReflectionSource = sourceId => {
    if (!draft) return;
    setDraft({
      ...draft,
      records: {
        ...(draft.records || {}),
        reflectionSources: (draft.records?.reflectionSources || []).filter(source => source.id !== sourceId),
        reflections: (draft.records?.reflections || []).filter(item => item.sourceId !== sourceId),
      },
    });
  };

  const removeMainSource = () => {
    if (!draft?.sourceName) return;
    if (!window.confirm("현재 임시 작업본에서 2학년부 기본 파일 자료를 삭제할까요? 소감문 파일은 유지됩니다.")) return;
    setDraft({
      ...draft,
      contacts: [],
      sourceName: "",
      importedAt: null,
      records: {
        ...(draft.records || {}),
        activities: [],
        activityLinks: [],
        assignments: [],
        checklistAvailable: false,
        checklistTitle: "",
      },
      updatedBy: actor?.name || actor?.id || "관리자",
    });
    showToast("임시 작업본에서 2학년부 기본 파일 자료를 삭제했습니다. 학교 반영본은 다시 반영하기 전까지 유지됩니다.", "success");
  };

  return <div className="gdt-data-workspace">
    <div className="gdt-data-grid">
      <article className="gdt-data-card applied"><header><span className="gdt-data-icon"><Database size={18}/></span><div><span className="gdt-data-eyebrow">학교 공용 자료</span><b>학교 반영본</b><span>담임과 2학년부 교사가 실제로 조회합니다.</span></div><em className="gdt-data-state">{appliedData ? "반영 완료" : "미반영"}</em></header><dl><div><dt>비상연락망</dt><dd>{appliedSummary.contacts}<small>명</small></dd></div><div><dt>생기부 활동</dt><dd>{appliedSummary.activities}<small>건</small></dd></div><div><dt>소감문</dt><dd>{appliedSummary.reflections}<small>건</small></dd></div></dl><footer><b>{appliedData?.sourceName || "반영된 기본 파일 없음"}</b><span>{appliedData?.appliedAt ? new Date(appliedData.appliedAt).toLocaleString("ko-KR") : "아직 학교 자료에 반영되지 않았습니다."}</span></footer></article>
      <article className="gdt-data-card draft"><header><span className="gdt-data-icon"><FileSpreadsheet size={18}/></span><div><span className="gdt-data-eyebrow">현재 브라우저 작업</span><b>현재 임시 작업본</b><span>검토·수정한 뒤 학교 자료에 반영합니다.</span></div><em className="gdt-data-state">편집 중</em></header><dl><div><dt>비상연락망</dt><dd>{draftSummary.contacts}<small>명</small></dd></div><div><dt>생기부 활동</dt><dd>{draftSummary.activities}<small>건</small></dd></div><div><dt>소감문</dt><dd>{draftSummary.reflections}<small>건</small></dd></div></dl><footer><b>{draft?.sourceName || "불러온 기본 파일 없음"}</b><span>학교 반영 전 임시 작업 상태입니다.</span></footer></article>
    </div>
    {!canManage ? <div className="gdt-info"><AlertTriangle size={15}/><span>자료 등록·교체는 2학년부장, 부서 계정 또는 관리자만 할 수 있습니다.</span></div> : <>
      <div className="gdt-upload-grid">
        <button type="button" onClick={()=>mainFileRef.current?.click()} disabled={busy}><Upload size={18}/><span><b>2학년부 업무 파일</b><small>명렬·자율/진로·활동 배정 자료</small></span></button>
        <button type="button" onClick={()=>reflectionFileRef.current?.click()} disabled={busy}><MessageSquareText size={18}/><span><b>학생 소감문 파일</b><small>현재 양식과 향후 Google Forms 응답 XLSX 복수 선택</small></span></button>
        <input ref={mainFileRef} hidden type="file" accept=".xlsx,.xls" onChange={importMain}/>
        <input ref={reflectionFileRef} hidden multiple type="file" accept=".xlsx,.xls" onChange={importReflections}/>
      </div>
      <div className="gdt-source-list">
        <div><b>업로드 파일 관리</b><span>같은 이름의 소감문 파일을 다시 올리면 해당 파일 자료를 교체합니다.</span></div>
        {draft?.sourceName && <article className="main-source"><FileSpreadsheet size={15}/><span><b>{draft.sourceName}</b><small>2학년부 기본 업무 파일 · 연락망·활동·배정 자료</small></span><button type="button" onClick={removeMainSource}><Trash2 size={14}/>삭제</button></article>}
        {(draft?.records?.reflectionSources || []).map(source=><article key={source.id}><FileText size={15}/><span><b>{source.name}</b><small>소감문 {source.count}건 · {new Date(source.importedAt).toLocaleString("ko-KR")}</small></span><button type="button" onClick={()=>removeReflectionSource(source.id)}><Trash2 size={14}/>삭제</button></article>)}
        {!draft?.sourceName && !(draft?.records?.reflectionSources || []).length && <em>등록된 임시 파일이 없습니다.</em>}
      </div>
      <div className="gdt-save-actions"><button type="button" className="secondary" onClick={clearDraft}><RefreshCw size={15}/>임시본 초기화</button><button type="button" className="secondary" onClick={saveDraft}><Save size={15}/>임시 저장</button><button type="button" className="primary" onClick={applyDraft} disabled={busy}><CheckCircle2 size={15}/>학교 자료에 반영</button></div>
    </>}
  </div>;
}

function ContactWorkspace({ data, accessRole, homeroomClass, showToast, onUpdateData, actor }) {
  const contacts = useMemo(() => {
    const normalized = (data?.contacts || []).map(normalizeContactItem).filter(item => item.sid && item.name);
    // Ver26~32에서 2026-1 표가 2학기로 저장된 기존 자료를 화면에서 자동 복구합니다.
    // 새 파서로 다시 올린 자료나 교사가 직접 수정한 값은 건드리지 않습니다.
    const hasFirstSemesterRole = normalized.some(item => /1학기 학급자치/.test(item.leadershipRole));
    const hasSecondSemesterRole = normalized.some(item => /2학기 학급자치/.test(item.leadershipRole));
    const repairLegacySemester = !hasFirstSemesterRole && hasSecondSemesterRole;
    return repairLegacySemester ? normalized.map(item => {
      if (item.leadershipRoleSource === "manual" || item.leadershipRoleEditedAt) return item;
      return normalizeContactItem({ ...item, leadershipRole: item.leadershipRole.replace(/2학기 학급자치/g, "1학기 학급자치"), leadershipRoleSource: "excel" });
    }) : normalized;
  }, [data?.contacts]);
  const canViewAll = ["admin", "department", "gradeHead"].includes(accessRole);
  const lockedClass = !canViewAll ? String(homeroomClass || "") : "";
  const [classFilter, setClassFilter] = useState(lockedClass || "전체");
  const [roleFilter, setRoleFilter] = useState("전체");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState([]);
  const [editingSid, setEditingSid] = useState("");
  const [editRow, setEditRow] = useState(null);
  const [bulkLeadershipRole, setBulkLeadershipRole] = useState("없음");
  const mobile = useIsMobile();
  const dataRevision = cleanText(data?.appliedAt || data?.updatedAt || data?.sourceName || "shared").replace(/[^0-9A-Za-z가-힣_-]/g, "_").slice(-48);
  const roleDraftKey = localYearKey(`kd_contact_role_draft_v32_${actor?.id || actor?.name || "shared"}_${dataRevision}`);
  const [leadershipDraft, setLeadershipDraft] = useState(() => {
    try { return JSON.parse(localStorage.getItem(roleDraftKey) || "{}"); }
    catch { return {}; }
  });
  useEffect(() => {
    try { setLeadershipDraft(JSON.parse(localStorage.getItem(roleDraftKey) || "{}")); }
    catch { setLeadershipDraft({}); }
  }, [roleDraftKey]);
  const classes = useMemo(() => Array.from(new Set(contacts.map(item=>String(item.classNumber)).filter(Boolean))).sort((a,b)=>Number(a)-Number(b)), [contacts]);
  const storedRoleBySid = useMemo(() => new Map((data?.contacts || []).map(item => [normalizeSid(item.sid), normalizeLeadershipRole(item.leadershipRole)])), [data?.contacts]);
  const roleValue = item => leadershipDraft[item.sid] ?? item.leadershipRole ?? "없음";
  const effectiveClass = lockedClass || classFilter;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return contacts.filter(item =>
      (effectiveClass === "전체" || String(item.classNumber) === String(effectiveClass))
      && leadershipRoleMatches(roleValue(item), roleFilter)
      && (!q || item.sid.includes(q) || item.name.toLowerCase().includes(q) || formatPhone(item.studentPhone).includes(q) || formatPhone(item.guardianPhone).includes(q) || item.enrollmentStatus.includes(q) || roleValue(item).includes(q))
    ).sort((a,b) => Number(a.sid) - Number(b.sid) || Number(a.classNumber) - Number(b.classNumber) || Number(a.number) - Number(b.number));
  }, [contacts, effectiveClass, query, roleFilter, leadershipDraft]);
  // 화면에서만 명단을 나누고 전체 선택, 복사와 인쇄는 기존 조회 범위를 유지한다.
  const compact = getUiMode() === "light-new";
  const [pageIndex, setPageIndex] = useState(0);
  const pageSize = mobile ? 5 : 8;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(pageIndex, pageCount - 1);
  const offset = page * pageSize;
  const visibleRows = compact ? filtered.slice(offset, offset + pageSize) : filtered;
  const tableRef = useRef(null);
  useEffect(() => { setPageIndex(0); }, [effectiveClass, query, roleFilter, mobile]);
  useEffect(() => { if (compact && tableRef.current) tableRef.current.scrollTop = 0; }, [compact, page, effectiveClass, query, roleFilter]);
  const permitted = contacts.filter(item => canViewAll || String(item.classNumber) === lockedClass);
  const selectedRows = permitted.filter(item => selected.includes(item.sid));
  const filteredIds = new Set(filtered.map(item => item.sid));
  const hiddenCount = rows => rows.filter(item => !filteredIds.has(item.sid)).length;
  const confirmScope = (rows, action) => {
    const count = hiddenCount(rows);
    return !count || window.confirm(`조회 결과 밖 ${count}명을 포함해 총 ${rows.length}명입니다.\n${action}을 진행할까요?`);
  };
  const toggle = sid => setSelected(prev => prev.includes(sid) ? prev.filter(value=>value!==sid) : [...prev,sid]);
  const copyRows = selectedRows.filter(row => filteredIds.has(row.sid));
  const copySelectedGuardians = async () => {
    const values = copyRows.map(item=>formatPhone(item.guardianPhone)).filter(Boolean);
    if (!values.length) return showToast("선택 학생의 보호자 연락처가 없습니다.", "error");
    const excluded = selectedRows.length - copyRows.length;
    if (excluded && !window.confirm(`조회 결과 밖 ${excluded}명을 제외하고 현재 조회한 선택 학생 ${copyRows.length}명의 보호자 번호 ${values.length}개만 복사할까요?`)) return;
    try { if (!await copyText(values.join("\n"))) throw new Error("copy"); }
    catch { return showToast("번호를 복사하지 못했습니다. 클립보드 권한을 확인해 주세요.", "error"); }
    showToast(`${values.length}개 보호자 연락처를 복사했습니다.`, "success");
  };
  const setRoleValue = (sid, value) => setLeadershipDraft(current => ({ ...current, [sid]: value }));
  const dirtyRows = permitted.filter(item => Object.hasOwn(leadershipDraft, item.sid)
    && roleValue(item) !== (storedRoleBySid.get(item.sid) || "없음"));
  const dirtyRoleCount = dirtyRows.length;
  const applyRoleToSelected = () => {
    if (!selectedRows.length) return showToast("학급/학생 자치 역할을 적용할 학생을 먼저 선택해주세요.", "error");
    if (!confirmScope(selectedRows, "자치 역할 적용")) return;
    setLeadershipDraft(current => {
      const next = { ...current };
      selectedRows.forEach(item => { next[item.sid] = bulkLeadershipRole; });
      return next;
    });
    showToast(`${selectedRows.length}명에게 '${bulkLeadershipRole}' 역할을 화면에 적용했습니다.`, "success");
  };
  const saveRoleDraft = () => {
    if (!confirmScope(dirtyRows, "임시 저장")) return;
    try {
      localStorage.setItem(roleDraftKey, JSON.stringify(leadershipDraft));
      showToast(`학급/학생 자치 변경 ${dirtyRoleCount}건을 임시 저장했습니다.`, "success");
    } catch {
      showToast("학급/학생 자치 임시 저장에 실패했습니다.", "error");
    }
  };
  const applyRoleDraft = async () => {
    if (!dirtyRoleCount) return showToast("학교에 반영할 학급/학생 자치 변경사항이 없습니다.", "error");
    if (!confirmScope(dirtyRows, "학교 자료 저장")) return;
    const changes = new Map(dirtyRows.map(item => [item.sid, roleValue(item)]));
    const editedAt = new Date().toISOString();
    const nextContacts = data.contacts.map(item => {
      const sid = normalizeSid(item.sid);
      if (!changes.has(sid)) return item;
      return { ...item, leadershipRole: changes.get(sid), leadershipRoleSource: "manual", leadershipRoleEditedAt: editedAt };
    });
    const ok = await onUpdateData({ ...data, contacts: nextContacts }, `학급/학생 자치 ${dirtyRoleCount}건을 학교 자료에 반영했습니다.`);
    if (ok) {
      try { localStorage.removeItem(roleDraftKey); } catch { /* ignore */ }
      setLeadershipDraft({});
    }
  };
  const printContacts = () => {
    const ok = openPrintDocument({
      title: "2학년 학생 비상연락망",
      subtitle: `${effectiveClass === "전체" ? "전체 학급" : `${effectiveClass}반`} · ${roleFilter === "전체" ? "전체 자치 역할" : (LEADERSHIP_ROLE_FILTERS.find(([value])=>value===roleFilter)?.[1] || roleFilter)} · 조회 ${filtered.length}명`,
      headers: ["반", "번호", "학번", "성명", "학적", "학급/학생 자치", "학생 연락처", "보호자 연락처"],
      columnWidths: ["7%", "7%", "11%", "15%", "9%", "17%", "17%", "17%"],
      rows: filtered.map(item => [
        `${item.classNumber}반`, `${item.number}번`, item.sid, item.name,
        item.enrollmentStatus,
        item.leadershipRole === "없음" ? "-" : item.leadershipRole,
        formatPhone(item.studentPhone) || "미등록",
        formatPhone(item.guardianPhone) || "미등록",
      ]),
    });
    if (!ok) showToast("인쇄 창을 열지 못했습니다. 브라우저의 팝업 차단을 확인해주세요.", "error");
  };
  const emptyRow = () => ({
    sid: "",
    name: "",
    classNumber: lockedClass || (classFilter !== "전체" ? classFilter : ""),
    number: "",
    studentPhone: "",
    guardianPhone: "",
    note: "",
    enrollmentStatus: "전입",
    leadershipRole: "없음",
  });
  const startAdd = () => { setEditingSid("__new__"); setEditRow(emptyRow()); };
  const startEdit = item => { setEditingSid(item.sid); setEditRow({ ...item }); };
  const cancelEdit = () => { setEditingSid(""); setEditRow(null); };
  const saveEdit = async () => {
    const sid = normalizeSid(editRow?.sid);
    if (!sid || !cleanText(editRow?.name)) return showToast("학번과 성명을 확인해주세요.", "error");
    const adding = editingSid === "__new__";
    const duplicate = contacts.some(item => item.sid === sid && (adding || item.sid !== editingSid));
    if (duplicate) return showToast("이미 등록된 학번입니다.", "error");
    const sidPlacement = studentPlacementFromSid(sid);
    const nextContact = normalizeContactItem({
      ...editRow,
      sid,
      name: cleanText(editRow.name),
      classNumber: sidPlacement.classNumber || Number(editRow.classNumber),
      number: sidPlacement.number || Number(editRow.number),
      studentPhone: editRow.studentPhone,
      guardianPhone: editRow.guardianPhone,
      note: editRow.note,
      enrollmentStatus: editRow.enrollmentStatus,
      leadershipRole: editRow.leadershipRole,
      leadershipRoleSource: "manual",
      leadershipRoleEditedAt: new Date().toISOString(),
    });
    const nextContacts = (adding ? [...contacts, nextContact] : contacts.map(item => item.sid === editingSid ? nextContact : item))
      .sort((a,b)=>Number(a.classNumber)-Number(b.classNumber)||Number(a.number)-Number(b.number)||Number(a.sid)-Number(b.sid));
    const ok = await onUpdateData({ ...data, contacts: nextContacts }, adding ? "전입·추가 학생을 등록했습니다." : "학생 비상연락망을 수정했습니다.");
    if (ok) cancelEdit();
  };
  const renderEditorCells = () => <>
    <td data-title="신규"><span className="gdt-muted">신규</span></td>
    <td data-title="반"><input aria-label="반" className="mini" value={editRow.classNumber ?? ""} onChange={event=>setEditRow({...editRow,classNumber:event.target.value})}/></td>
    <td data-title="번호"><input aria-label="번호" className="mini" value={editRow.number ?? ""} onChange={event=>setEditRow({...editRow,number:event.target.value})}/></td>
    <td data-title="학번"><input aria-label="학번" value={editRow.sid} onChange={event=>setEditRow({...editRow,sid:event.target.value})} placeholder="20101"/></td>
    <td data-title="성명"><input aria-label="성명" value={editRow.name} onChange={event=>setEditRow({...editRow,name:event.target.value})} placeholder="성명"/></td>
    <td data-title="학적"><select aria-label="학적" value={editRow.enrollmentStatus || "재학"} onChange={event=>setEditRow({...editRow,enrollmentStatus:event.target.value})}>{ACADEMIC_STATUS_OPTIONS.map(value=><option key={value}>{value}</option>)}</select></td>
    <td data-title="학급·학생 자치"><select aria-label="학급·학생 자치" value={editRow.leadershipRole || "없음"} onChange={event=>setEditRow({...editRow,leadershipRole:event.target.value})}>{leadershipOptionsFor(editRow.leadershipRole).map(value=><option key={value} value={value}>{leadershipRoleOptionLabel(value)}</option>)}</select></td>
    <td data-title="학생 연락처"><input aria-label="학생 연락처" value={formatPhone(editRow.studentPhone)} onChange={event=>setEditRow({...editRow,studentPhone:event.target.value})} placeholder="학생 연락처"/></td>
    <td data-title="보호자 연락처"><input aria-label="보호자 연락처" value={formatPhone(editRow.guardianPhone)} onChange={event=>setEditRow({...editRow,guardianPhone:event.target.value})} placeholder="보호자 연락처"/></td>
    <td data-title="비고" className="gdt-note"><textarea aria-label="비고" value={editRow.note || ""} onChange={event=>setEditRow({...editRow,note:event.target.value})} placeholder="비고"/></td>
    <td><div className="gdt-edit-actions"><button type="button" onClick={saveEdit}><Save size={12}/>저장</button><button type="button" aria-label="추가 취소" onClick={cancelEdit}><X size={12}/></button></div></td>
  </>;
  if (!canViewAll && !lockedClass) return <EmptyState title="담임 학급이 지정되지 않았습니다." description="내 정보 수정 또는 관리자 계정관리에서 담당 학급을 먼저 지정해주세요."/>;
  return <div className="gdt-contact-workspace">
    <header className="gdx-head">
      <div className="t"><b><ToolMark tool="contacts"/>학생 비상연락망</b><small>학적·학급자치 정보를 함께 보고, 연락처는 칸을 눌러 바로 복사합니다.</small></div>
      <div className="stats"><span><small>조회</small><b>{filtered.length}</b>명</span><span><small>선택</small><b>{selectedRows.length}</b>명</span>{dirtyRoleCount > 0 && <span className="warn"><small>자치 변경</small><b>{dirtyRoleCount}</b>건</span>}</div>
      <div className="acts"><button type="button" onClick={startAdd} disabled={Boolean(editingSid)}><UsersRound size={15}/>학생 추가</button><button type="button" onClick={printContacts}><Printer size={15}/>인쇄·PDF</button><a href={IAM_TEACHER_URL} target="_blank" rel="noreferrer"><ExternalLink size={15}/>아이엠티처</a></div>
    </header>
    <section className="gdx-filter">
      {compact && canViewAll && <select className="gdx-class" aria-label="학급 선택" value={classFilter} onChange={e=>{setClassFilter(e.target.value);setSelected([])}}>
        <option value="전체">전체 학급</option>{classes.map(c=><option key={c} value={c}>{c}반</option>)}
      </select>}
      <label className="gdx-search"><Search size={16}/><input value={query} onChange={event=>setQuery(event.target.value)} aria-label="학번·이름·전화번호·학적·자치 역할로 찾기" placeholder={compact ? "학번·이름·연락처 검색" : "학번·이름·전화번호·학적·자치 역할로 찾기"}/></label>
      <select className="gdx-select" value={roleFilter} onChange={event=>{setRoleFilter(event.target.value);setSelected([])}} aria-label="학기별 학급·학생 자치 필터">{LEADERSHIP_ROLE_FILTERS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
      {canViewAll && <div className="gdx-pills" role="group" aria-label="학급 선택"><button type="button" aria-pressed={classFilter==="전체"} className={classFilter==="전체"?"is-on":""} onClick={()=>{setClassFilter("전체");setSelected([])}}>전체</button>{classes.map(value=><button key={value} type="button" aria-pressed={classFilter===value} className={classFilter===value?"is-on":""} onClick={()=>{setClassFilter(value);setSelected([])}}>{value}반</button>)}</div>}
      {!canViewAll && lockedClass && <span className="gdx-lock">{lockedClass}반 (담임 학급)</span>}
    </section>
    <section className={`gdx-bulk${selectedRows.length || dirtyRoleCount ? " is-active" : ""}`} aria-label="선택 학생 작업">
      <div className="sel"><button type="button" onClick={()=>setSelected(filtered.map(item=>item.sid))}><Check size={14}/>조회한 {filtered.length}명 모두 선택</button>{selectedRows.length > 0 && <button type="button" onClick={()=>setSelected([])}><X size={14}/>선택 해제</button>}<button type="button" onClick={copySelectedGuardians} disabled={!copyRows.length}><Copy size={14}/>조회 중 선택 {copyRows.length}명 보호자 번호 복사</button></div>
      <div className="role"><span>자치 역할</span><select value={bulkLeadershipRole} onChange={event=>setBulkLeadershipRole(event.target.value)}>{LEADERSHIP_ROLE_OPTIONS.map(value=><option key={value} value={value}>{leadershipRoleOptionLabel(value)}</option>)}</select><button type="button" onClick={applyRoleToSelected} disabled={!selectedRows.length}><Check size={14}/>선택 {selectedRows.length}명에 적용</button>
        <button type="button" onClick={saveRoleDraft} disabled={!dirtyRoleCount}><Save size={14}/>임시 저장{dirtyRoleCount ? ` ${dirtyRoleCount}` : ""}</button><button type="button" className="pri" onClick={applyRoleDraft} disabled={!dirtyRoleCount}><Save size={14}/>학교 자료에 저장{dirtyRoleCount ? ` ${dirtyRoleCount}` : ""}</button></div>
      {hiddenCount(selectedRows) > 0 && <small role="status" className="note">선택 {selectedRows.length}명 중 조회 결과 밖 {hiddenCount(selectedRows)}명</small>}
      {roleFilter !== "전체" && <small className="note">필터: {LEADERSHIP_ROLE_FILTERS.find(([value])=>value===roleFilter)?.[1]}</small>}
    </section>
    {mobile && !(compact && editingSid === "__new__") ? <MobileContactList items={visibleRows}/> : <>
    <div ref={tableRef} className="gdt-table-wrap"><table className="gdt-table contacts"><thead><tr><th>선택</th><th>반</th><th>번호</th><th>학번</th><th>성명</th><th>학적</th><th>학급/학생 자치</th><th>학생 연락처</th><th>보호자 연락처</th><th>비고</th><th>수정</th></tr></thead><tbody>
      {editingSid === "__new__" && editRow && <tr className="editing add-row">{renderEditorCells()}</tr>}
      {!(mobile && compact) && visibleRows.map(item => {
        const editing = editingSid === item.sid && editRow;
        return <tr key={item.sid} className={editing ? "editing" : compact && selected.includes(item.sid) ? "gdx-picked" : ""}>
          {editing ? <>
            <td><input type="checkbox" aria-label={`${item.name} ${item.sid} 선택`} checked={selected.includes(item.sid)} onChange={()=>toggle(item.sid)}/></td>
            <td><input className="mini" value={editRow.classNumber ?? ""} onChange={event=>setEditRow({...editRow,classNumber:event.target.value})}/></td>
            <td><input className="mini" value={editRow.number ?? ""} onChange={event=>setEditRow({...editRow,number:event.target.value})}/></td>
            <td><input value={editRow.sid} onChange={event=>setEditRow({...editRow,sid:event.target.value})}/></td>
            <td><input value={editRow.name} onChange={event=>setEditRow({...editRow,name:event.target.value})}/></td>
            <td><select value={editRow.enrollmentStatus || "재학"} onChange={event=>setEditRow({...editRow,enrollmentStatus:event.target.value})}>{ACADEMIC_STATUS_OPTIONS.map(value=><option key={value}>{value}</option>)}</select></td>
            <td><select value={editRow.leadershipRole || "없음"} onChange={event=>setEditRow({...editRow,leadershipRole:event.target.value})}>{leadershipOptionsFor(editRow.leadershipRole).map(value=><option key={value} value={value}>{leadershipRoleOptionLabel(value)}</option>)}</select></td>
            <td><input value={formatPhone(editRow.studentPhone)} onChange={event=>setEditRow({...editRow,studentPhone:event.target.value})}/></td>
            <td><input value={formatPhone(editRow.guardianPhone)} onChange={event=>setEditRow({...editRow,guardianPhone:event.target.value})}/></td>
            <td className="gdt-note"><textarea value={editRow.note || ""} onChange={event=>setEditRow({...editRow,note:event.target.value})}/></td>
            <td><div className="gdt-edit-actions"><button type="button" onClick={saveEdit}><Save size={12}/>저장</button><button type="button" aria-label="수정 취소" onClick={cancelEdit}><X size={12}/></button></div></td>
          </> : <>
            <td><input type="checkbox" aria-label={`${item.name} ${item.sid} 선택`} checked={selected.includes(item.sid)} onChange={()=>toggle(item.sid)}/></td>
            <td><b>{item.classNumber}반</b></td><td><b>{item.number}번</b></td><td>{item.sid}</td><td><strong>{item.name}</strong></td>
            <td><span className={`gdt-academic-status ${item.enrollmentStatus}`}>{item.enrollmentStatus}</span></td>
            <td><select className={`gdt-role-select ${leadershipRoleTone(roleValue(item))}`} value={roleValue(item)} onChange={event=>setRoleValue(item.sid,event.target.value)}>{leadershipOptionsFor(roleValue(item)).map(value=><option key={value} value={value}>{leadershipRoleOptionLabel(value)}</option>)}</select></td>
            <td><ContactCell value={item.studentPhone} label="학생" showToast={showToast}/></td>
            <td><ContactCell value={item.guardianPhone} label="보호자" showToast={showToast}/></td>
            <td className="gdt-note">{item.note || "-"}</td>
            <td><button type="button" className="gdt-icon-button" aria-label={`${item.name} 연락처 수정`} onClick={()=>startEdit(item)} disabled={Boolean(editingSid)}><Pencil size={13}/></button></td>
          </>}
        </tr>;
      })}
    </tbody></table></div></>}
    {compact && !(mobile && editingSid === "__new__") && <footer className="gdx-pages">
      <span>{mobile ? "" : "연락처 일부 가림"}</span>
      <strong aria-live="polite">{filtered.length ? `${offset + 1} – ${offset + visibleRows.length} / ${filtered.length}명` : "검색 결과 없음"}</strong>
      {pageCount > 1 && <nav aria-label="연락망 페이지">
        <button type="button" aria-label="이전 페이지" disabled={!page || !!editingSid} onClick={()=>setPageIndex(page - 1)}>‹</button>
        {Array.from({length: Math.min(5, pageCount)}, (_, i) => i + Math.min(Math.max(0,page - 2), Math.max(0,pageCount - 5))).map(i =>
          <button key={i} type="button" aria-current={i === page ? "page" : undefined} disabled={!!editingSid} onClick={()=>setPageIndex(i)}>{i+1}</button>)}
        <button type="button" aria-label="다음 페이지" disabled={page + 1 >= pageCount || !!editingSid} onClick={()=>setPageIndex(page + 1)}>›</button>
      </nav>}
    </footer>}
  </div>;
}

// 휴대폰 비상연락망: 번호는 가려 두고, 전화·문자 버튼을 누를 때만 실제 번호로 연결합니다.
function maskPhone(value) {
  const formatted = formatPhone(value);
  if (!formatted) return "";
  const parts = formatted.split("-");
  if (parts.length !== 3) return formatted.replace(/\d(?=\d{2})/g, "•");
  return `${parts[0]}-${"•".repeat(parts[1].length)}-••${parts[2].slice(-2)}`;
}
function MobileContactList({ items }) {
  if (!items.length) return <p className="gdm-empty">조건에 맞는 학생이 없어요.</p>;
  return <>
    <p className="gdm-lock">번호는 가려져 있어요 · 전화·문자 버튼을 누를 때만 연결돼요</p>
    <ul className="gdm-contacts">{items.map(item => {
      const guardian = normalizePhone(item.guardianPhone), student = normalizePhone(item.studentPhone);
      return <li key={item.sid}>
        <span className="no">{item.number}</span>
        <div className="who"><b>{item.name}</b><small>{item.classNumber}반 · {guardian ? `보호자 ${maskPhone(guardian)}` : "보호자 연락처 미입력"}</small></div>
        {student && <a className="st" href={`tel:${student}`} aria-label={`${item.name} 학생에게 전화`}>학생</a>}
        {guardian && <a className="sms" href={`sms:${guardian}`} aria-label={`${item.name} 보호자에게 문자`}><MessageSquare size={18}/></a>}
        {guardian && <a className="call" href={`tel:${guardian}`} aria-label={`${item.name} 보호자에게 전화`}><Phone size={18}/></a>}
      </li>;
    })}</ul>
    <p className="gdm-empty">수정·자치 역할 바꾸기는 PC나 휴대폰 가로 화면에서 할 수 있어요.</p>
  </>;
}

function ContactCell({ value, label, showToast }) {
  const formatted = formatPhone(value);
  if (!formatted) return <span className="gdt-muted">미등록</span>;
  return <div className="gdt-contact-cell"><span>{maskPhone(value)}</span><button type="button" title={`${label} 연락처 복사`} onClick={async()=>{if (!await copyText(formatted)) return showToast("연락처를 복사하지 못했습니다.", "error");showToast(`${label} 연락처를 복사했습니다.`,"success")}}><Copy size={11}/></button></div>;
}

function RecordsWorkspace({ data, showToast, canManage, onUpdateData, section = "" }) {
  const activities = data?.records?.activities || [];
  const activityLinks = data?.records?.activityLinks || [];
  const assignments = data?.records?.assignments || [];
  const contacts = useMemo(
    () => (data?.contacts || []).map(normalizeContactItem).filter(item => item.sid && item.name),
    [data?.contacts],
  );
  const contactBySid = useMemo(() => new Map(contacts.map(item => [item.sid, item])), [contacts]);
  const reflections = useMemo(() => {
    const deduped = new Map();
    (data?.records?.reflections || []).map(normalizeReflectionItem).forEach(item => {
      if (!item.sid || !item.activity) return;
      const roster = contactBySid.get(item.sid);
      const normalized = {
        ...item,
        name: roster?.name || item.name,
        classNumber: roster?.classNumber || item.classNumber,
        number: roster?.number || item.number,
      };
      const key = `${normalized.activity}::${normalized.sid}`;
      const previous = deduped.get(key);
      if (!previous || normalized.response.length >= previous.response.length) deduped.set(key, normalized);
    });
    return Array.from(deduped.values());
  }, [data?.records?.reflections, contactBySid]);
  const [tabState, setTab] = useState("activities");
  const tab = section || tabState; // 생기부 작성 › 학년 자료에서는 바깥 메뉴(section)가 탭을 정해요
  const [category, setCategory] = useState("전체");
  const [neisOpen, setNeisOpen] = useState(false);
  const [activityQuery, setActivityQuery] = useState("");
  const [query, setQuery] = useState("");
  const [reflectionQuery, setReflectionQuery] = useState("");
  const [classFilter, setClassFilter] = useState("전체");
  const [reflectionActivity, setReflectionActivity] = useState("전체");
  const [reflectionStatus, setReflectionStatus] = useState("전체");
  const [editingLinkId, setEditingLinkId] = useState("");
  const [linkDraft, setLinkDraft] = useState(null);
  const [editingActivityId, setEditingActivityId] = useState("");
  const [activityLinkDraft, setActivityLinkDraft] = useState(null);
  const categories = useMemo(()=>Array.from(new Set(activities.map(item=>item.category))),[activities]);
  const classes = useMemo(()=>Array.from(new Set([
    ...contacts.map(item=>String(item.classNumber)),
    ...assignments.map(item=>String(item.classNumber)),
    ...reflections.map(item=>String(item.classNumber)),
  ].filter(value => value && value !== "null"))).sort((a,b)=>Number(a)-Number(b)),[contacts,assignments,reflections]);
  const reflectionActivities = useMemo(()=>Array.from(new Set(reflections.map(item=>item.activity))).filter(Boolean).sort(),[reflections]);
  const filteredActivities = activities.filter(item=>(category==="전체"||item.category===category)&&(!activityQuery.trim()||item.record.includes(activityQuery.trim())));
  const filteredAssignments = assignments.filter(item=>(classFilter==="전체"||String(item.classNumber)===classFilter)&&(!query.trim()||item.sid.includes(query.trim())||item.name.includes(query.trim())));

  const reflectionRows = useMemo(() => {
    const q = reflectionQuery.trim().toLowerCase();
    const selectedClass = classFilter === "전체" ? null : Number(classFilter);
    const selectedActivities = reflectionActivity === "전체" ? reflectionActivities : [reflectionActivity];
    const activityMeta = new Map();
    reflections.forEach(item => {
      const previous = activityMeta.get(item.activity);
      if (!previous || (!previous.date && item.date)) activityMeta.set(item.activity, { date: item.date || "" });
    });
    const submittedByKey = new Map(reflections.map(item => [`${item.activity}::${item.sid}`, item]));
    const activeContacts = contacts.filter(item => !["전출", "자퇴"].includes(item.enrollmentStatus));
    const fallbackStudents = Array.from(new Map(reflections.map(item => [item.sid, { sid:item.sid, name:item.name, classNumber:item.classNumber, number:item.number, enrollmentStatus:"재학" }])).values());
    const students = activeContacts.length ? activeContacts : fallbackStudents;
    const rows = [];
    selectedActivities.forEach(activity => {
      students.forEach(student => {
        const submitted = submittedByKey.get(`${activity}::${student.sid}`);
        rows.push(submitted ? { ...submitted, submitted: true } : {
          id: `missing-${activity}-${student.sid}`,
          activity,
          date: activityMeta.get(activity)?.date || "",
          classNumber: student.classNumber,
          number: student.number,
          sid: student.sid,
          name: student.name,
          response: "",
          submitted: false,
        });
      });
    });
    return rows.filter(item => {
      const matchesClass = selectedClass == null || Number(item.classNumber) === selectedClass;
      const matchesQuery = !q || item.sid.includes(q) || item.name.toLowerCase().includes(q) || item.activity.toLowerCase().includes(q) || item.response.toLowerCase().includes(q);
      const matchesStatus = reflectionStatus === "전체" || (reflectionStatus === "제출" ? item.submitted : !item.submitted);
      return matchesClass && matchesQuery && matchesStatus;
    }).sort((a,b)=>Number(a.classNumber)-Number(b.classNumber)||Number(a.number)-Number(b.number)||a.activity.localeCompare(b.activity,"ko"));
  }, [reflections, contacts, reflectionActivities, reflectionActivity, reflectionStatus, classFilter, reflectionQuery]);

  const startLinkEdit = item => { setEditingLinkId(item.id); setLinkDraft({ ...item }); };
  const saveLinkEdit = async () => {
    const nextLinks = activityLinks.map(item => item.id === editingLinkId ? { ...linkDraft, title: cleanText(linkDraft.title), formUrl: cleanText(linkDraft.formUrl), responseUrl: cleanText(linkDraft.responseUrl) } : item);
    const ok = await onUpdateData({ ...data, records: { ...(data.records || {}), activityLinks: nextLinks } }, "진로활동 링크를 수정했습니다.");
    if (ok) { setEditingLinkId(""); setLinkDraft(null); }
  };

  const startActivityLinkEdit = item => {
    setEditingActivityId(item.id);
    setActivityLinkDraft({ id: item.id, record: item.record, formUrl: item.formUrl || "", responseUrl: item.responseUrl || "" });
  };
  const saveActivityLinkEdit = async () => {
    if (!activityLinkDraft || !editingActivityId) return;
    const nextActivities = activities.map(item => item.id === editingActivityId ? {
      ...item,
      formUrl: cleanText(activityLinkDraft.formUrl),
      responseUrl: cleanText(activityLinkDraft.responseUrl),
    } : item);
    const ok = await onUpdateData({ ...data, records: { ...(data.records || {}), activities: nextActivities } }, "활동의 학생용 폼·응답시트 링크를 수정했습니다.");
    if (ok) { setEditingActivityId(""); setActivityLinkDraft(null); }
  };

  const printReflections = () => {
    const activityLabel = reflectionActivity === "전체" ? "전체 활동" : reflectionActivity;
    const classLabel = classFilter === "전체" ? "전체 학급" : `${classFilter}반`;
    const statusLabel = reflectionStatus === "전체" ? "제출·미제출 전체" : reflectionStatus;
    const ok = openPrintDocument({
      title: "2학년 학생 활동 소감문",
      subtitle: `${classLabel} · ${activityLabel} · ${statusLabel} · ${reflectionRows.length}건`,
      headers: ["반", "번호", "학번", "성명", "활동·일자", "상태", "소감문"],
      columnWidths: ["5%", "5%", "8%", "9%", "15%", "7%", "51%"],
      rows: reflectionRows.map(item => [
        `${item.classNumber}반`, `${item.number}번`, item.sid, item.name,
        { html: `<b>${escapeHtml(item.activity)}</b>${item.date ? `<br><small>${escapeHtml(item.date)}</small>` : ""}` },
        { html: `<span class="status ${item.submitted ? "submitted" : "missing"}">${item.submitted ? "제출" : "미제출"}</span>` },
        { value: item.submitted ? item.response : "소감문 미제출", className: "text" },
      ]),
    });
    if (!ok) showToast("인쇄 창을 열지 못했습니다. 브라우저의 팝업 차단을 확인해주세요.", "error");
  };

  return <div className={`gdt-records-workspace${section ? " is-embedded" : ""}`}>
    {!section && <><header className="gdx-head">
      <div className="t"><b>생기부 업무 <em>Beta</em></b><small>진로·자율 활동 누가기록, 학생 소감문 제출 현황, 학생별 활동 배정을 한곳에서 봅니다.</small></div>
    </header>
    <div className="gdx-tabs" role="tablist" aria-label="생기부 업무">
      {[["activities", <CalendarDays size={17}/>, "활동·누가기록", `${activities.length}건`], ["reflections", <MessageSquareText size={17}/>, "학생 소감문", `${reflections.length}건`], ["assignments", <GraduationCap size={17}/>, "학생별 활동 배정", `${assignments.length}명`], ["guide", <ListChecks size={17}/>, "활용 안내", ""]].map(([key, icon, label, count]) => <button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?"is-on":""} onClick={()=>setTab(key)}>{icon}<b>{label}</b>{count && <span>{count}</span>}</button>)}
    </div></>}
    {tab === "activities" && <>
      <div className="gdt-toolbar"><select value={category} onChange={event=>setCategory(event.target.value)}><option value="전체">전체 영역</option>{categories.map(value=><option key={value}>{value}</option>)}</select><div className="gdt-search"><Search size={16}/><span>누가기록 검색</span><input value={activityQuery} onChange={event=>setActivityQuery(event.target.value)} placeholder="활동명 입력"/></div><button type="button" className="gdt-neis-btn" onClick={()=>setNeisOpen(true)} title="나이스 누가기록 일괄등록 창 옆에 띄워 두는 작은 창: 한 활동씩 크게 보고 복사 · 입력함 표시"><ExternalLink size={15}/>나이스 입력 도우미</button></div>
      {neisOpen && <NeisRecordHelper items={filteredActivities} schoolYear={WORK_YEAR} onClose={why=>{ setNeisOpen(false); if (why==="blocked") showToast("새 창을 열지 못했어요. 브라우저의 팝업 차단을 풀어 주세요.", "error"); }}/>}
      <div className="gdt-table-wrap"><table className="gdt-table activities"><thead><tr><th>영역</th><th>일자</th><th>교시</th><th>이수시간</th><th>누가기록</th><th>학생용 폼</th><th>응답시트</th><th>링크 관리</th><th>복사</th></tr></thead><tbody>{filteredActivities.map(item=><tr key={item.id}><td data-key="영역"><span className="gdt-type-pill">{item.category}</span></td><td data-key="일자">{item.date||"-"}</td><td data-key="교시">{item.period ? `${item.period}교시` : "-"}</td><td data-key="이수시간"><b>{item.hours ? `${item.hours}시간` : "-"}</b></td><td data-key="누가기록" className="record"><strong>{item.record}</strong></td><td data-key="학생용 폼">{item.formUrl?<a className="gdt-link-button" href={item.formUrl} target="_blank" rel="noreferrer"><ExternalLink size={12}/>열기</a>:<span className="gdt-unregistered">미등록</span>}</td><td data-key="응답시트">{item.responseUrl?<a className="gdt-link-button response" href={item.responseUrl} target="_blank" rel="noreferrer"><ExternalLink size={12}/>확인</a>:<span className="gdt-unregistered">미등록</span>}</td><td data-key="링크 관리">{canManage?<button type="button" className="gdt-mini-action" onClick={()=>startActivityLinkEdit(item)}><Pencil size={12}/>{item.formUrl||item.responseUrl?"수정":"등록"}</button>:<span className="gdt-muted">-</span>}</td><td data-key="복사"><button type="button" className="gdt-copy-button" title="누가기록 복사" onClick={async()=>{await copyText(item.record);showToast("누가기록을 복사했습니다.","success")}}><Copy size={12}/></button></td></tr>)}</tbody></table></div>
      {editingActivityId && activityLinkDraft && <div className="gdt-activity-link-editor"><div><Link2 size={16}/><span><b>활동 링크 {activityLinkDraft.formUrl || activityLinkDraft.responseUrl ? "수정" : "등록"}</b><small>{activityLinkDraft.record}</small></span></div><label>학생용 폼<input value={activityLinkDraft.formUrl} onChange={event=>setActivityLinkDraft({...activityLinkDraft,formUrl:event.target.value})} placeholder="https://"/></label><label>응답시트<input value={activityLinkDraft.responseUrl} onChange={event=>setActivityLinkDraft({...activityLinkDraft,responseUrl:event.target.value})} placeholder="https://"/></label><div className="gdt-edit-actions"><button type="button" onClick={saveActivityLinkEdit}><Save size={13}/>저장</button><button type="button" onClick={()=>{setEditingActivityId("");setActivityLinkDraft(null)}}><X size={13}/>취소</button></div></div>}
      {activityLinks.length > 0 && <div className="gdt-link-manager"><div className="gdt-section-heading compact"><div><Link2 size={17}/><span><b>진로활동 폼·응답시트</b><small>응답시트 링크가 별도 셀에 있는 항목을 관리합니다.</small></span></div></div>{activityLinks.map(item => {
        const editing = editingLinkId === item.id && linkDraft;
        return <article key={item.id}>{editing ? <><input value={linkDraft.title} onChange={event=>setLinkDraft({...linkDraft,title:event.target.value})}/><label>학생용 폼<input value={linkDraft.formUrl||""} onChange={event=>setLinkDraft({...linkDraft,formUrl:event.target.value})} placeholder="https://"/></label><label>응답시트<input value={linkDraft.responseUrl||""} onChange={event=>setLinkDraft({...linkDraft,responseUrl:event.target.value})} placeholder="https://"/></label><div><button type="button" onClick={saveLinkEdit}><Save size={13}/>저장</button><button type="button" onClick={()=>{setEditingLinkId("");setLinkDraft(null)}}><X size={13}/>취소</button></div></> : <><strong>{item.title}</strong><span>{item.formUrl?<a href={item.formUrl} target="_blank" rel="noreferrer"><ExternalLink size={12}/>학생용 폼</a>:<em>학생용 폼 미등록</em>}</span><span>{item.responseUrl?<a href={item.responseUrl} target="_blank" rel="noreferrer"><ExternalLink size={12}/>응답시트</a>:<em>응답시트 미등록</em>}</span>{canManage&&<button type="button" onClick={()=>startLinkEdit(item)}><Pencil size={13}/>수정</button>}</>}</article>;
      })}</div>}
    </>}
    {tab === "reflections" && <>
      <div className="gdt-toolbar reflection-filters"><div className="gdt-search"><Search size={16}/><span>학생·소감 검색</span><input value={reflectionQuery} onChange={event=>setReflectionQuery(event.target.value)} placeholder="학번·이름·소감문"/></div><select value={classFilter} onChange={event=>setClassFilter(event.target.value)}><option value="전체">전체 학급</option>{classes.map(value=><option key={value} value={value}>{value}반</option>)}</select><select value={reflectionActivity} onChange={event=>setReflectionActivity(event.target.value)}><option value="전체">전체 활동</option>{reflectionActivities.map(value=><option key={value}>{value}</option>)}</select><select value={reflectionStatus} onChange={event=>setReflectionStatus(event.target.value)}><option value="전체">제출·미제출 전체</option><option value="제출">제출</option><option value="미제출">미제출</option></select><button type="button" className="gdt-secondary" onClick={printReflections}><Printer size={14}/>인쇄·PDF</button></div>
      <div className="gdt-reflection-summary"><span className="total"><b>{reflectionRows.length}</b><small>조회</small></span><span className="submitted"><CheckCircle2 size={14}/><b>{reflectionRows.filter(item=>item.submitted).length}</b><small>제출</small></span><span className="missing"><CircleDashed size={14}/><b>{reflectionRows.filter(item=>!item.submitted).length}</b><small>미제출</small></span></div>
      <div className="gdt-table-wrap reflection-wrap"><table className="gdt-table reflections"><thead><tr><th>반</th><th>번호</th><th>학번</th><th>성명</th><th>활동</th><th>상태</th><th>소감문</th><th>복사</th></tr></thead><tbody>{reflectionRows.map(item=><tr key={item.id}><td data-key="반">{item.classNumber}반</td><td data-key="번호">{item.number}번</td><td data-key="학번">{item.sid}</td><td data-key="성명"><b>{item.name}</b></td><td data-key="활동"><strong>{item.activity}</strong>{item.date&&<small>{item.date}</small>}</td><td data-key="상태">{item.submitted?<span className="status submitted"><CheckCircle2 size={11}/>제출</span>:<span className="status missing"><CircleDashed size={11}/>미제출</span>}</td><td data-key="소감문" className="reflection-text">{item.submitted?<details><summary>{item.response.slice(0,110)}{item.response.length>110?"…":""}</summary><p>{item.response}</p></details>:<span className="gdt-muted">소감문 미제출</span>}</td><td data-key="복사">{item.submitted&&<button type="button" className="gdt-copy-button" title="소감문 복사" onClick={async()=>{await copyText(item.response);showToast("학생 소감문을 복사했습니다.","success")}}><Copy size={12}/></button>}</td></tr>)}</tbody></table></div>
    </>}
    {tab === "assignments" && <><div className="gdt-toolbar"><div className="gdt-search"><Search size={16}/><span>학생 검색</span><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="학번 또는 이름"/></div><select value={classFilter} onChange={event=>setClassFilter(event.target.value)}><option value="전체">전체 학급</option>{classes.map(value=><option key={value} value={value}>{value}반</option>)}</select></div><div className="gdt-table-wrap"><table className="gdt-table assignments"><thead><tr><th>학생</th><th>동아리</th><th>프로젝트 봉사활동</th><th>학생주도 프로젝트</th></tr></thead><tbody>{filteredAssignments.map(item=><tr key={item.sid}><td data-key="학생"><b>{item.name}</b><small>{item.classNumber}반 {item.number}번 · {item.sid}</small></td><td data-key="동아리"><strong>{item.club||"-"}</strong><small>{item.clubTeacher||""}</small></td><td data-key="프로젝트 봉사활동"><strong>{item.service||"-"}</strong><small>{item.serviceTeacher||""}</small></td><td data-key="학생주도 프로젝트"><strong>{item.studentProject||"-"}</strong><small>{item.studentProjectTeacher||""}</small></td></tr>)}</tbody></table></div></>}
    {tab === "guide" && <div className="gdt-guide-grid"><article><BookOpenCheck/><b>누가기록 중심</b><p>불필요한 문장 서두는 제외하고 일자·교시·현재 이수시간과 누가기록만 확인·복사합니다.</p></article><article><MessageSquareText/><b>소감문 통합</b><p>현재 소감문 양식과 향후 Google Forms 응답 XLSX를 함께 올려 활동별·학생별로 검색합니다.</p></article><article><UsersRound/><b>학생별 배정 확인</b><p>학생의 동아리·프로젝트 봉사·학생주도 프로젝트와 담당 교사를 학급별로 검색합니다.</p></article><article><Database/><b>파일 관리</b><p>자료 관리 탭에서 임시 저장 후 학교 공용 자료로 반영하며, 업로드한 소감문 파일을 개별 삭제할 수 있습니다.</p></article></div>}
  </div>;
}

export default function GradeDepartmentTools({ view, db, persist, showToast, actor, accessRole, homeroomClass, section = "" }) {
  const appliedData = db?.gradeDepartmentData?.["2"] || null;
  const canManage = ["admin", "department", "gradeHead"].includes(accessRole);
  const draftKey = localYearKey(`kd_grade_department_draft_v22_${actor?.id || actor?.name || "shared"}`);
  const [draft, setDraft] = useState(() => {
    try { return JSON.parse(localStorage.getItem(draftKey) || "null") || appliedData; }
    catch { return appliedData; }
  });
  useEffect(() => {
    try { setDraft(JSON.parse(localStorage.getItem(draftKey) || "null") || appliedData || null); }
    catch { setDraft(appliedData || null); }
  }, [draftKey]);
  useEffect(() => {
    if (!draft && appliedData) setDraft(appliedData);
  }, [appliedData, draft]);

  const updateAppliedData = async (nextData, successMessage) => {
    const next = { ...(db.gradeDepartmentData || {}), "2": { ...nextData, updatedBy: actor?.name || actor?.id || "교사", appliedAt: new Date().toISOString() } };
    const ok = await persist({ gradeDepartmentData: next });
    if (ok) showToast(successMessage, "success");
    return ok;
  };

  // 자료 관리(업무 파일 올리기)는 따로 탭을 두지 않고 비상연락망·생기부 화면 안에서 엽니다(2학년부장·관리자만).
  const [showData, setShowData] = useState(view === "gradeData");
  // 자료가 없을 때는 큰 '자료 올리기' 단추 하나만 보여요(같은 단추가 위에 또 뜨지 않게)
  const bare = !appliedData && !showData && !section;
  const dataPanel = canManage && !bare && <div className={`gdt-data-toggle${showData ? " is-open" : ""}`}>
    <button type="button" onClick={() => setShowData(value => !value)} aria-expanded={showData}><Database size={15}/>{showData ? "자료 올리기 닫기" : "자료 올리기"}<small>2학년부 업무 파일·소감문 파일을 학교 자료로 반영</small></button>
    {showData && <DataManagementWorkspace appliedData={appliedData} draft={draft} setDraft={setDraft} canManage={canManage} actor={actor} persist={persist} db={db} showToast={showToast} draftKey={draftKey}/>}
  </div>;
  return <section className="grade-department-tools">
    <style>{GRADE_DEPARTMENT_CSS}</style>
    <style dangerouslySetInnerHTML={{ __html: GDT_NEW_CSS }} />
    {section === "files" ? (canManage ? <DataManagementWorkspace appliedData={appliedData} draft={draft} setDraft={setDraft} canManage={canManage} actor={actor} persist={persist} db={db} showToast={showToast} draftKey={draftKey}/> : <EmptyState title="파일 관리는 2학년부장 · 관리자만 할 수 있어요." description="올라온 자료는 활동·누가기록 · 학생 소감문 · 활동 배정에서 볼 수 있어요."/>)
    : <>{!section && dataPanel}
    {bare ? <StartPanel tool={view === "records" ? "records" : "contacts"} title={view === "records" ? "생기부 자료" : "학생 비상연락망"} icon={FileSpreadsheet} tone="blue" headline="2학년부 자료가 아직 없어요" text={canManage ? "" : "2학년부장이나 관리자가 자료를 올리면 열려요."} steps={["2학년부 업무 파일 불러오기", "학교 자료에 반영", "반·이름으로 연락처 찾기"]}>
      {canManage && <button type="button" className="go" onClick={() => setShowData(true)}><Upload size={16}/> 자료 올리기</button>}
    </StartPanel> : !appliedData ? <EmptyState title="2학년부 자료가 아직 학교에 반영되지 않았습니다." description={canManage ? (section ? "'파일 관리'에서 2학년부 업무 파일을 불러온 뒤 '학교 자료에 반영'을 눌러 주세요." : "위의 '자료 올리기'에서 2학년부 업무 파일을 불러온 뒤 '학교 자료에 반영'을 눌러주세요.") : "2학년부장 또는 관리자가 자료를 먼저 반영해야 합니다."}/> : view === "records" ? <RecordsWorkspace section={section} data={appliedData} showToast={showToast} canManage={canManage} onUpdateData={updateAppliedData}/> : <ContactWorkspace data={appliedData} accessRole={accessRole} homeroomClass={homeroomClass} showToast={showToast} onUpdateData={updateAppliedData} actor={actor}/>}</>}
  </section>;
}

const GRADE_DEPARTMENT_CSS = `
.grade-department-tools{font-family:${FONT};color:#273b55;display:grid;gap:14px}.grade-department-tools *{box-sizing:border-box}.gdt-empty{min-height:280px;display:grid;place-items:center;align-content:center;gap:8px;border:1px dashed #cbd8e6;border-radius:16px;background:#fafcff;color:#7b899b;text-align:center;padding:24px}.gdt-empty b{font-size:14px;color:#52657c}.gdt-empty span{font-size:13px;line-height:1.55;max-width:640px}.gdt-section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid #d6e1ec;border-radius:13px;background:linear-gradient(135deg,#f7fbff,#fbfcff)}.gdt-section-heading>div:first-child{display:flex;align-items:center;gap:9px}.gdt-section-heading span{display:grid;gap:3px}.gdt-section-heading b{font-size:13px}.gdt-section-heading small{font-size:10px;color:#738397}.gdt-heading-actions{display:flex!important;align-items:center;gap:7px}.gdt-heading-actions>a,.gdt-heading-actions>button{display:inline-flex;align-items:center;gap:5px;padding:7px 9px;border:1px solid #cbd8e5;border-radius:8px;background:#fff;color:#426991;text-decoration:none;font:850 10px ${FONT};cursor:pointer;white-space:nowrap}.gdt-section-heading.compact{padding:0;border:0;background:none}.gdt-toolbar{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.gdt-search{flex:1 1 330px;min-width:240px;display:grid;grid-template-columns:auto auto minmax(0,1fr);align-items:center;gap:8px;border:1px solid #ccd8e6;border-radius:11px;background:#fff;padding:5px 7px 5px 10px}.gdt-search>span{font-size:10.5px;font-weight:900;color:#60738a;padding-right:8px;border-right:1px solid #e2e8ef}.gdt-search input{min-width:0;border:0;outline:0;padding:6px 8px;font:750 11px ${FONT};color:#2c4058}.gdt-toolbar select{min-height:39px;border:1px solid #ccd8e6;border-radius:10px;background:#fff;padding:7px 30px 7px 10px;color:#435970;font:850 11px ${FONT}}.gdt-toolbar .gdt-role-filter{min-width:190px;background:#fbfcff;color:#3f5872}.gdt-secondary,.gdt-contact-actions button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid #bfcfe1;border-radius:9px;padding:8px 10px;background:#fff;color:#35628f;font:800 11px ${FONT};cursor:pointer;white-space:nowrap}.gdt-contact-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 11px;border-radius:11px;background:#f3f7fb;color:#6b7b8e;font-size:10.5px}.gdt-contact-actions em{font-style:normal;color:#3b6692;font-weight:900}.gdt-table-wrap{overflow:auto;border:1px solid #d6e0eb;border-radius:13px;background:#fff;max-width:100%}.gdt-table{width:100%;min-width:900px;border-collapse:separate;border-spacing:0;table-layout:fixed}.gdt-table th{position:sticky;top:0;z-index:1;background:#edf4fb;color:#435b74;padding:10px 7px;border-right:1px solid #d6e0ea;border-bottom:1px solid #c8d6e5;font-size:10px;font-weight:950;text-align:center}.gdt-table td{padding:9px 7px;border-right:1px solid #e0e7ef;border-bottom:1px solid #e0e7ef;font-size:10.5px;text-align:center;vertical-align:middle;overflow-wrap:anywhere}.gdt-table tr:last-child td{border-bottom:0}.gdt-table th:last-child,.gdt-table td:last-child{border-right:0}.gdt-table tr.editing td{background:#fffaf0}.gdt-table input,.gdt-table textarea,.gdt-table select,.gdt-link-manager input,.gdt-activity-link-editor input{width:100%;min-width:0;border:1px solid #cbd8e5;border-radius:7px;padding:6px 7px;font:750 10px ${FONT};color:#30465f;background:#fff}.gdt-table input.mini{max-width:52px;text-align:center}.gdt-table textarea{min-height:52px;resize:vertical}.gdt-table td small,.gdt-table.assignments td small{display:block;margin-top:3px;color:#8190a2;font-size:9px;line-height:1.35}.gdt-table .gdt-note{text-align:center;white-space:normal;word-break:break-word;line-height:1.45}.gdt-muted{color:#9aa5b2}.gdt-unregistered{display:inline-block;color:#9aa5b2;font-size:9px}.gdt-icon-button,.gdt-copy-button{display:inline-grid;place-items:center;border:1px solid #cdd9e6;background:#fff;color:#356493;cursor:pointer}.gdt-icon-button{width:28px;height:28px;border-radius:8px}.gdt-copy-button{width:24px;height:24px;border-radius:7px}.gdt-mini-action{display:inline-flex;align-items:center;justify-content:center;gap:3px;padding:5px 6px;border:1px solid #c8d7e6;border-radius:7px;background:#fff;color:#426b94;font:850 9px ${FONT};cursor:pointer;white-space:nowrap}.gdt-edit-actions{display:flex;gap:4px;justify-content:center}.gdt-edit-actions button{display:inline-flex;align-items:center;gap:3px;border:1px solid #cad7e5;border-radius:7px;background:#fff;color:#356493;padding:5px;font:800 9px ${FONT}}.gdt-table.contacts{min-width:1000px;table-layout:fixed}.gdt-table.contacts th:nth-child(1){width:34px}.gdt-table.contacts th:nth-child(2),.gdt-table.contacts th:nth-child(3){width:42px}.gdt-table.contacts th:nth-child(4){width:64px}.gdt-table.contacts th:nth-child(5){width:118px}.gdt-table.contacts th:nth-child(6){width:58px}.gdt-table.contacts th:nth-child(7){width:132px}.gdt-table.contacts th:nth-child(8),.gdt-table.contacts th:nth-child(9){width:118px}.gdt-table.contacts th:nth-child(10){width:108px}.gdt-table.contacts th:nth-child(11){width:42px}.gdt-table.contacts td{padding:7px 5px}.gdt-table.contacts td:nth-child(5){font-size:13px}.gdt-table.contacts .gdt-note{font-size:9.4px;text-align:center;white-space:normal;word-break:break-word;overflow-wrap:anywhere;line-height:1.42;padding-left:6px;padding-right:6px}.gdt-contact-cell{display:flex;align-items:center;justify-content:center;gap:4px}.gdt-contact-cell span{white-space:nowrap}.gdt-contact-cell button{display:grid;place-items:center;width:19px;height:19px;border:1px solid #d2dce8;border-radius:5px;background:#fff;color:#47709a;cursor:pointer;flex:0 0 auto}.gdt-academic-status,.gdt-role-pill{display:inline-flex;align-items:center;justify-content:center;border-radius:999px;padding:4px 7px;font-size:9px;font-weight:900;white-space:nowrap}.gdt-academic-status{background:#eef4fa;color:#486782}.gdt-academic-status.전입{background:#e9f6ee;color:#27704c}.gdt-academic-status.전출,.gdt-academic-status.자퇴{background:#fff0ed;color:#aa493f}.gdt-role-pill{background:#fff6df;color:#886414;border:1px solid #eedca8}.gdt-table.contacts tr.add-row td{background:#f5f9fe}.gdt-role-select{width:100%;min-width:0;white-space:normal;border:1px solid #d5dfeb;border-radius:8px;background:#f7f9fc;color:#627389;padding:6px 5px;font:900 9.1px ${FONT};text-align:center}.gdt-role-select.class-chair{background:#fff4e7;border-color:#edc38c;color:#9a5817}.gdt-role-select.class-vice{background:#eef4ff;border-color:#b8cceb;color:#315f9a}.gdt-role-select.student-chair{background:#f4edff;border-color:#d3bce9;color:#714597}.gdt-role-select.student-vice{background:#eaf8f5;border-color:#b9ddd4;color:#277366}.gdt-role-select.none{background:#f6f8fa;color:#7d8997}.gdt-role-manager{display:grid;grid-template-columns:minmax(210px,1fr) minmax(150px,.55fr) auto auto auto;gap:8px;align-items:center;padding:10px 11px;border:1px solid #d8e2ed;border-radius:12px;background:linear-gradient(135deg,#fffaf0,#fbfcff)}.gdt-role-manager>div{display:grid;gap:2px}.gdt-role-manager b{font-size:13px;color:#3c5169}.gdt-role-manager small{font-size:9.4px;color:#78889a;line-height:1.4}.gdt-role-manager select{min-height:36px;border:1px solid #ccd8e6;border-radius:9px;background:#fff;padding:7px 28px 7px 9px;color:#4d6076;font:850 10px ${FONT}}.gdt-role-manager button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:36px;border-radius:9px;padding:7px 9px;font:850 9.7px ${FONT};cursor:pointer;white-space:nowrap}.gdt-role-manager button.secondary{border:1px solid #c8d6e5;background:#fff;color:#466b91}.gdt-role-manager button.primary{border:1px solid #3c6d9e;background:#3c6d9e;color:#fff}.gdt-role-manager button:disabled{opacity:.42;cursor:not-allowed}.gdt-heading-actions button:disabled,.gdt-icon-button:disabled{opacity:.45;cursor:not-allowed}.gdt-record-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px}.gdt-record-metrics>div{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding:14px 15px;border:1px solid #d7e1eb;border-radius:14px;background:linear-gradient(135deg,#fff,#f8fbff);box-shadow:0 6px 18px rgba(41,67,96,.055);overflow:hidden}.gdt-record-metrics>div::before{content:"";position:absolute;inset:0 auto 0 0;width:4px;background:#4f79a5}.gdt-record-metrics>div.reflections::before{background:#7b66ad}.gdt-record-metrics>div.assignments::before{background:#3d8a71}.gdt-record-metrics .metric-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:#eaf2fb;color:#3f6f9f}.gdt-record-metrics .reflections .metric-icon{background:#f1ecfb;color:#765fa7}.gdt-record-metrics .assignments .metric-icon{background:#e9f5f0;color:#34795f}.gdt-record-metrics .metric-icon svg{width:20px;height:20px}.gdt-record-metrics .metric-copy{display:grid;gap:2px;min-width:0}.gdt-record-metrics .metric-copy small{font-size:8.5px;letter-spacing:.02em;color:#8492a3;font-weight:850}.gdt-record-metrics .metric-copy b{font-size:13px;line-height:1.2;color:#2d435d}.gdt-record-metrics .metric-copy em{font-size:9px;line-height:1.35;color:#748499;font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gdt-record-metrics>div>strong{display:flex;align-items:baseline;gap:2px;font-size:22px;line-height:1;color:#254a73;font-weight:950;letter-spacing:-.03em}.gdt-record-metrics>div>strong small{font-size:10px;color:#718297;font-weight:900}.gdt-subtabs{display:flex;gap:7px;flex-wrap:wrap}.gdt-subtabs button{display:inline-flex;align-items:center;gap:6px;border:1px solid #d1dce8;border-radius:9px;padding:8px 11px;background:#fff;color:#68778a;font:850 11px ${FONT};cursor:pointer}.gdt-subtabs button.active{background:#3d6998;color:#fff;border-color:#3d6998}.gdt-table.activities{min-width:980px}.gdt-table.activities th:nth-child(1){width:76px}.gdt-table.activities th:nth-child(2){width:70px}.gdt-table.activities th:nth-child(3){width:56px}.gdt-table.activities th:nth-child(4){width:66px}.gdt-table.activities th:nth-child(5){width:auto}.gdt-table.activities th:nth-child(6),.gdt-table.activities th:nth-child(7){width:78px}.gdt-table.activities th:nth-child(8){width:70px}.gdt-table.activities th:nth-child(9){width:45px}.gdt-table.activities td.record{text-align:center;line-height:1.55;word-break:keep-all}.gdt-type-pill{display:inline-block;padding:4px 7px;border-radius:999px;background:#eaf2fb;color:#38658f;font-size:9px;font-weight:900;white-space:nowrap}.gdt-link-button{display:inline-flex;align-items:center;gap:4px;padding:5px 7px;border:1px solid #bfd0e2;border-radius:7px;color:#356493;text-decoration:none;font-size:9px;font-weight:900}.gdt-link-button.response{color:#3d765f;border-color:#bfdccb}.gdt-activity-link-editor{display:grid;grid-template-columns:minmax(180px,1.2fr) minmax(180px,1fr) minmax(180px,1fr) auto;gap:9px;align-items:end;padding:12px;border:1px solid #cfddea;border-radius:12px;background:#f8fbff}.gdt-activity-link-editor>div:first-child{display:flex;align-items:flex-start;gap:8px;min-width:0}.gdt-activity-link-editor>div:first-child span{display:grid;gap:3px;min-width:0}.gdt-activity-link-editor b{font-size:13px}.gdt-activity-link-editor small{font-size:9px;color:#738397;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gdt-activity-link-editor label{display:grid;gap:4px;color:#6d7e91;font-size:9px;font-weight:850}.gdt-link-manager{display:grid;gap:8px;padding:13px;border:1px solid #d8e2ed;border-radius:13px;background:#fafcff}.gdt-link-manager article{display:grid;grid-template-columns:minmax(160px,1.2fr) minmax(130px,.8fr) minmax(130px,.8fr) auto;gap:8px;align-items:center;padding:9px 10px;border:1px solid #e0e7ef;border-radius:10px;background:#fff}.gdt-link-manager article>a,.gdt-link-manager article span a{display:inline-flex;align-items:center;gap:4px;color:#416b94;text-decoration:none;font-size:10px;font-weight:850}.gdt-link-manager article em{font-size:9.5px;color:#9aa5b2}.gdt-link-manager article>button,.gdt-link-manager article>div button{display:inline-flex;align-items:center;gap:4px;border:1px solid #cad7e4;border-radius:7px;background:#fff;padding:6px 8px;color:#426991;font:850 9.5px ${FONT}}.gdt-link-manager article label{display:grid;gap:3px;font-size:9px;color:#748397}.reflection-wrap{overflow-x:hidden}.gdt-table.reflections{min-width:0;width:100%}.gdt-table.reflections th:nth-child(1),.gdt-table.reflections th:nth-child(2){width:5%}.gdt-table.reflections th:nth-child(3){width:8%}.gdt-table.reflections th:nth-child(4){width:9%}.gdt-table.reflections th:nth-child(5){width:13%}.gdt-table.reflections th:nth-child(6){width:9%}.gdt-table.reflections th:nth-child(7){width:auto}.gdt-table.reflections th:nth-child(8){width:44px}.gdt-table.reflections td.reflection-text{text-align:left;line-height:1.58;white-space:normal;word-break:break-word;overflow-wrap:anywhere}.gdt-table.reflections details{max-width:100%}.gdt-table.reflections details summary{cursor:pointer;color:#435a72;font-weight:780;white-space:normal;word-break:break-word;overflow-wrap:anywhere;line-height:1.55}.gdt-table.reflections details p{white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;margin:8px 0 0;padding:9px;border-radius:8px;background:#f7f9fc;color:#42566d;max-width:100%}.status{display:inline-flex;align-items:center;justify-content:center;gap:3px;padding:5px 8px;border-radius:999px;font-size:9.5px;font-weight:950;white-space:nowrap;border:1px solid transparent}.status.submitted{background:#e7f6ed;color:#25734d;border-color:#cbe8d6}.status.missing{background:#fff0ed;color:#aa493f;border-color:#f2d0ca}.gdt-reflection-summary{display:flex;align-items:stretch;gap:7px;flex-wrap:wrap;padding:0;background:transparent}.gdt-reflection-summary span{display:grid;grid-template-columns:auto auto;align-items:center;justify-content:start;gap:2px 5px;min-width:92px;padding:8px 10px;border:1px solid #d8e2ed;border-radius:10px;background:#f7f9fc;color:#64768b}.gdt-reflection-summary span svg{grid-row:1/3}.gdt-reflection-summary span b{font-size:14px;line-height:1}.gdt-reflection-summary span small{font-size:9px;font-weight:850}.gdt-reflection-summary .submitted{background:#f0faf4;border-color:#cee8d8;color:#2c7752}.gdt-reflection-summary .missing{background:#fff5f2;border-color:#efd3cd;color:#a64e43}.gdt-table.assignments{min-width:920px}.gdt-table.assignments th:first-child{width:135px}.gdt-table.assignments td{text-align:left;line-height:1.45}.gdt-guide-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.gdt-guide-grid article{display:grid;grid-template-columns:auto 1fr;gap:5px 9px;padding:14px;border:1px solid #d9e2ec;border-radius:12px;background:#fff}.gdt-guide-grid svg{grid-row:1/3;color:#48739f}.gdt-guide-grid b{font-size:13px}.gdt-guide-grid p{margin:0;color:#738297;font-size:10.5px;line-height:1.55}.gdt-contact-workspace,.gdt-records-workspace,.gdt-data-workspace{display:grid;gap:12px}.gdt-data-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.gdt-data-card{position:relative;display:grid;gap:12px;padding:16px;border:1px solid #d8e2ed;border-radius:15px;background:#fff;overflow:hidden;box-shadow:0 7px 20px rgba(37,61,88,.055)}.gdt-data-card::before{content:"";position:absolute;inset:0 auto 0 0;width:5px}.gdt-data-card.applied{border-color:#c9dfd4;background:linear-gradient(135deg,#f1faf5,#fbfefd)}.gdt-data-card.applied::before{background:#39846b}.gdt-data-card.draft{border-color:#d2dced;background:linear-gradient(135deg,#f3f7fd,#fbfcff)}.gdt-data-card.draft::before{background:#4c72aa}.gdt-data-card header{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px}.gdt-data-card header .gdt-data-icon{display:grid;place-items:center;width:38px;height:38px;border-radius:11px}.gdt-data-card.applied .gdt-data-icon{background:#dff1e8;color:#2f765f}.gdt-data-card.draft .gdt-data-icon{background:#e4ecf9;color:#41699f}.gdt-data-card header div{display:grid;gap:2px;min-width:0}.gdt-data-card header b{font-size:14px;color:#263e57}.gdt-data-card header div>span:last-child{font-size:9.5px;color:#718298;line-height:1.4}.gdt-data-eyebrow{font-size:8.5px!important;font-weight:900;letter-spacing:.04em;color:#7c8b9c!important}.gdt-data-state{font-style:normal;border-radius:999px;padding:5px 8px;font-size:8.8px;font-weight:950;white-space:nowrap}.gdt-data-card.applied .gdt-data-state{background:#dff1e8;color:#2f765f}.gdt-data-card.draft .gdt-data-state{background:#e4ecf9;color:#41699f}.gdt-data-card dl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:0}.gdt-data-card dl div{padding:10px 8px;border-radius:10px;background:rgba(255,255,255,.84);border:1px solid rgba(212,224,235,.9);text-align:center}.gdt-data-card dt{font-size:9px;color:#74869a;font-weight:800}.gdt-data-card dd{margin:3px 0 0;font-size:19px;font-weight:950;color:#284765}.gdt-data-card dd small{margin-left:2px;font-size:9px;color:#738499}.gdt-data-card footer{display:grid;gap:2px;padding-top:9px;border-top:1px solid rgba(205,218,230,.85)}.gdt-data-card footer b{font-size:9.7px;color:#435970;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.gdt-data-card footer span{font-size:8.8px;color:#8693a1}.gdt-upload-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.gdt-upload-grid>button{display:flex;align-items:center;gap:10px;padding:15px;border:1px dashed #b8cbe0;border-radius:13px;background:#f8fbff;color:#356493;text-align:left;cursor:pointer}.gdt-upload-grid button span{display:grid;gap:3px}.gdt-upload-grid button b{font-size:13px}.gdt-upload-grid button small{font-size:13px;color:#738397}.gdt-source-list{display:grid;gap:7px;padding:13px;border:1px solid #d8e2ed;border-radius:13px;background:#fff}.gdt-source-list>div{display:grid;gap:3px}.gdt-source-list>div b{font-size:13px}.gdt-source-list>div span{font-size:9.5px;color:#778699}.gdt-source-list article{display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:9px;border:1px solid #e0e7ef;border-radius:9px;background:#fafcff}.gdt-source-list article.main-source{border-color:#cddaea;background:#f3f7fc}.gdt-source-list article.main-source>svg{color:#456f9d}.gdt-source-list article span{display:grid;gap:3px;min-width:0}.gdt-source-list article b{font-size:10.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gdt-source-list article small{font-size:9px;color:#8190a2}.gdt-source-list article button{display:inline-flex;align-items:center;gap:4px;border:1px solid #efd0cb;border-radius:7px;background:#fff7f5;color:#a05248;padding:5px 7px;font:850 9px ${FONT}}.gdt-source-list em{font-size:10px;color:#98a3b0}.gdt-save-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}.gdt-save-actions button{display:inline-flex;align-items:center;gap:6px;padding:9px 11px;border-radius:9px;font:900 10.5px ${FONT};cursor:pointer}.gdt-save-actions .secondary{border:1px solid #cbd8e5;background:#fff;color:#506b87}.gdt-save-actions .primary{border:1px solid #376a9f;background:#376a9f;color:#fff}.gdt-info{display:flex;align-items:flex-start;gap:8px;padding:11px 12px;border-radius:11px;background:#fff8e9;border:1px solid #edd9ad;color:#7b6331;font-size:10.5px;line-height:1.5}@media(max-width:800px){.gdt-contact-actions{align-items:stretch;flex-direction:column}.gdt-role-manager{grid-template-columns:1fr 1fr}.gdt-role-manager>div{grid-column:1/-1}.gdt-record-metrics,.gdt-guide-grid,.gdt-data-grid,.gdt-upload-grid{grid-template-columns:1fr}.gdt-link-manager article,.gdt-activity-link-editor{grid-template-columns:1fr}.gdt-data-card dl{grid-template-columns:repeat(3,1fr)}.gdt-section-heading{align-items:flex-start;flex-direction:column}.gdt-heading-actions{width:100%;justify-content:flex-end}.gdt-table.reflections{min-width:760px}.reflection-wrap{overflow-x:auto}}
`;

// 새 디자인(선생님 ZONE 다른 화면과 같은 카드·글자 크기). 예전 스타일 위에 덧씌웁니다.
const GDT_NEW_CSS = `
.grade-department-tools{gap:14px;color:var(--kdn-ink,#1f2937);line-height:1.5}
.grade-department-tools .gdx-head{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;padding:18px 20px;border-radius:18px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.gdx-head .t{flex:1 1 300px;display:grid;gap:3px}.gdx-head .t b{font-size:20px;font-weight:800;color:var(--kdn-ink,#111827)}.gdx-head .t b em{font-style:normal;margin-left:6px;padding:1px 8px;border-radius:999px;font-size:13px;background:color-mix(in srgb,#7c3aed 14%,transparent);color:#6d28d9;vertical-align:middle}
.gdx-head .t small{font-size:13.5px;color:var(--kdn-muted,#64748b)}
.gdx-head .stats{display:flex;gap:8px}.gdx-head .stats span{display:grid;justify-items:center;min-width:72px;padding:6px 12px;border-radius:12px;background:var(--kdn-surface-2,#f1f5f9);font-size:13px;color:var(--kdn-muted,#64748b)}
.gdx-head .stats small{font-size:13px;font-weight:700}.gdx-head .stats b{font-size:20px;font-weight:800;color:var(--kdn-ink,#111827);line-height:1.2}.gdx-head .stats span.warn{background:color-mix(in srgb,#f59e0b 16%,transparent)}.gdx-head .stats span.warn b{color:#b45309}
.gdx-head .acts{display:flex;flex-wrap:wrap;gap:8px}
.gdx-head .acts button,.gdx-head .acts a{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border-radius:11px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937);font:inherit;font-size:14px;font-weight:700;text-decoration:none;cursor:pointer}
.gdx-filter{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:14px 16px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.gdx-search{flex:1 1 320px;display:flex;align-items:center;gap:8px;min-height:42px;padding:0 12px;border-radius:11px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface-2,#f8fafc);color:var(--kdn-muted,#64748b)}
.gdx-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:14.5px;color:var(--kdn-ink,#1f2937)}
.gdx-select{min-height:42px;padding:0 12px;border-radius:11px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);font:inherit;font-size:14px;color:var(--kdn-ink,#1f2937)}
.gdx-pills{display:flex;flex-wrap:wrap;gap:6px;flex-basis:100%}.gdx-pills button{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface-2,#f8fafc);font:inherit;font-size:14px;font-weight:700;color:var(--kdn-ink-soft,#334155);cursor:pointer}
.gdx-pills button.is-on{background:var(--kdn-accent,#2563eb);border-color:var(--kdn-accent,#2563eb);color:#fff}
.gdx-lock{padding:6px 12px;border-radius:999px;background:var(--kdn-surface-2,#f1f5f9);font-size:13.5px;font-weight:700}
.gdx-bulk{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:12px 16px;border-radius:16px;border:1px dashed var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff)}
.gdx-bulk.is-active{border-style:solid;border-color:color-mix(in srgb,var(--kdn-accent,#2563eb) 45%,var(--kdn-line,#d5dbe3));background:color-mix(in srgb,var(--kdn-accent,#2563eb) 5%,var(--kdn-surface,#fff))}
.gdx-bulk .sel,.gdx-bulk .role{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.gdx-bulk .role>span{font-size:13.5px;font-weight:800;color:var(--kdn-ink-soft,#334155)}
.gdx-bulk button{display:inline-flex;align-items:center;gap:5px;min-height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);font:inherit;font-size:13.5px;font-weight:700;color:var(--kdn-ink,#1f2937);cursor:pointer}
.gdx-bulk button:disabled{opacity:.45;cursor:default}.gdx-bulk button.pri{background:var(--kdn-accent,#2563eb);border-color:var(--kdn-accent,#2563eb);color:#fff}.gdx-bulk button.pri:disabled{opacity:1;background:var(--kdn-surface-2,#eef2f7);border-color:var(--kdn-line,#d5dbe3);color:var(--kdn-muted,#94a3b8)}
.grade-department-tools .gdt-table.activities td:nth-child(2){font-size:13px;white-space:nowrap}
.gdx-bulk select{min-height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);font:inherit;font-size:13.5px}
.gdx-bulk .note{font-size:13px;color:var(--kdn-muted,#64748b)}
.gdx-tabs{display:flex;gap:4px;border-bottom:1.5px solid var(--kdn-line,#e2e8f0);overflow-x:auto}
.gdx-tabs button{display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:0 16px;margin-bottom:-1.5px;border:0;border-bottom:3px solid transparent;background:transparent;font:inherit;color:var(--kdn-muted,#64748b);cursor:pointer;white-space:nowrap}
.gdx-tabs button b{font-size:15px;font-weight:800}.gdx-tabs button span{padding:1px 9px;border-radius:999px;background:var(--kdn-surface-2,#eef2f7);font-size:13px;font-weight:800;color:var(--kdn-ink-soft,#334155)}
.gdx-tabs button.is-on{color:var(--kdn-ink,#111827);border-bottom-color:var(--kdn-accent,#2563eb)}.gdx-tabs button.is-on span{background:var(--kdn-accent,#2563eb);color:#fff}
.gdt-data-toggle{display:grid;gap:12px}.gdt-data-toggle>button{justify-self:end;display:inline-flex;align-items:center;gap:8px;min-height:38px;padding:0 14px;border-radius:11px;border:1px solid var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);font:inherit;font-size:13.5px;font-weight:800;color:var(--kdn-ink-soft,#334155);cursor:pointer}
.gdt-data-toggle>button small{font-size:13px;font-weight:600;color:var(--kdn-muted,#64748b)}.gdt-data-toggle.is-open>button{justify-self:stretch;justify-content:flex-start;background:var(--kdn-surface-2,#f1f5f9)}
.grade-department-tools .gdt-neis-btn{display:inline-flex;align-items:center;gap:6px;flex:none;height:40px;padding:0 14px;border:0;border-radius:11px;background:#13804f;color:#fff;font:inherit;font-size:14px;font-weight:800;cursor:pointer;white-space:nowrap}.grade-department-tools .gdt-neis-btn:hover{background:#0f6b41}
.grade-department-tools .gdt-toolbar{gap:10px;padding:12px 14px;border-radius:16px;border:1px solid var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff)}
.grade-department-tools .gdt-search{border-color:var(--kdn-line,#d5dbe3);background:var(--kdn-surface-2,#f8fafc);border-radius:11px;min-height:42px}
.grade-department-tools .gdt-search>span{font-size:13px;color:var(--kdn-muted,#64748b);border-color:var(--kdn-line,#e2e8f0)}
.grade-department-tools .gdt-search input{font-size:14.5px;font-weight:600;background:transparent;color:var(--kdn-ink,#1f2937)}
.grade-department-tools .gdt-toolbar select{min-height:42px;font-size:14px;font-weight:700;border-color:var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff);color:var(--kdn-ink,#1f2937)}
.grade-department-tools .gdt-table-wrap{border-radius:16px;border-color:var(--kdn-line,#e2e8f0);background:var(--kdn-surface,#fff);max-height:72vh}
.grade-department-tools .gdt-table th{background:var(--kdn-surface-2,#f1f5f9);color:var(--kdn-muted,#475569);font-size:13px;font-weight:800;padding:12px 8px;border-color:var(--kdn-line,#e2e8f0)}
.grade-department-tools .gdt-table td{font-size:14px;padding:11px 8px;border-color:var(--kdn-line,#eef2f7);color:var(--kdn-ink,#1f2937)}
.grade-department-tools .gdt-table tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--kdn-surface-2,#f8fafc) 70%,transparent)}
.grade-department-tools .gdt-table tbody tr:hover td{background:color-mix(in srgb,var(--kdn-accent,#2563eb) 6%,transparent)}
.grade-department-tools .gdt-table td small{font-size:13px}
.grade-department-tools .gdt-table.contacts{min-width:1080px}
.grade-department-tools .gdt-table.contacts td:nth-child(5){font-size:15px}
.grade-department-tools .gdt-table.contacts .gdt-note{font-size:13px}
.grade-department-tools .gdt-table input,.grade-department-tools .gdt-table textarea,.grade-department-tools .gdt-table select{font-size:13.5px;padding:7px 8px;border-radius:8px}
.grade-department-tools .gdt-contact-cell{gap:6px}.grade-department-tools .gdt-contact-cell span{font-variant-numeric:tabular-nums}
.grade-department-tools .gdt-contact-cell button{width:26px;height:26px;border-radius:7px;border-color:var(--kdn-line,#d5dbe3);background:var(--kdn-surface,#fff)}
.grade-department-tools .gdt-academic-status,.grade-department-tools .gdt-role-pill,.grade-department-tools .gdt-type-pill{font-size:13px;padding:3px 10px}
.grade-department-tools .gdt-role-select{font-size:13px!important;min-height:34px}
.grade-department-tools .gdt-reflection-summary{gap:8px}.grade-department-tools .gdt-reflection-summary span{font-size:13.5px;padding:8px 14px;border-radius:12px}.grade-department-tools .gdt-reflection-summary b{font-size:18px}
.grade-department-tools .gdt-guide-grid article{border-radius:16px;padding:18px}.grade-department-tools .gdt-guide-grid b{font-size:15.5px}.grade-department-tools .gdt-guide-grid p{font-size:13.5px;line-height:1.6}
.grade-department-tools .gdt-link-manager,.grade-department-tools .gdt-activity-link-editor{border-radius:16px;font-size:14px}
.grade-department-tools .gdt-empty b{font-size:16px}.grade-department-tools .gdt-empty span{font-size:13.5px}
/* PC 연락망의 학번·연락처·편집 버튼이 성명 폭에 따라 밀리지 않게 한다. */
@media screen and (min-width:1001px){
  html:root[data-kd-ui] .kdr-page .grade-department-tools .gdt-table-wrap {
    min-width:0; max-width:100%; overflow:auto;
    & .gdt-table :is(th,td) {height:36px; font-size:14px; font-variant-numeric:tabular-nums}
    & .gdt-table td {font-weight:550;overflow-wrap:anywhere}
    & .gdt-table td :is(input:not([type=checkbox]),textarea,select) {min-width:0;max-width:100%;font-size:14px!important}
  }
  html:root:is([data-kd-theme="light-new"],[data-kd-ui="dark"]) .kdr-page .grade-department-tools .gdt-table-wrap .gdt-table.contacts {
    min-width:980px;
    & :is(th,td){padding-inline:4px;vertical-align:middle;text-align:center;font-variant-numeric:tabular-nums}
    & th:first-child{width:43px}
    & :is(th:nth-child(2),th:nth-child(3)){width:40px}
    & th:nth-child(4){width:59px}
    & th:nth-child(5){width:auto}
    & th:nth-child(7){width:155px}
    & :is(th:nth-child(8),th:nth-child(9)){width:151px}
    & th:nth-child(10){width:65px}
    & td:nth-child(5) strong{font-size:15px;word-break:normal;overflow-wrap:anywhere;text-wrap:balance}
    & .gdt-contact-cell{gap:4px;white-space:nowrap;font-weight:600}
    & .gdt-contact-cell button{flex:none}
    & .gdt-note textarea{width:100%;padding-inline:3px}
    @media (max-width:1270px){
      &:not(:has(tr.editing)) {
        min-width:872px;
        & th:nth-child(7){width:137px}
        & th:nth-child(10){width:54px}
        & th:last-child{width:42px}
        & :is(th,td){padding-inline:3px}
      }
    }
    & td select, & td input:not([type=checkbox]){padding-inline:3px;white-space:nowrap}
    &:has(tr.editing){
      & th:nth-child(4){width:72px}
      & th:nth-child(6){width:72px}
      & td:nth-child(7) select{letter-spacing:-.02em}
      & th:nth-child(10){width:72px}
      & th:last-child{width:108px}
      & .gdt-edit-actions button{white-space:nowrap;padding-inline:4px;flex:none;min-width:26px}
      & .gdt-edit-actions button:first-child{min-width:56px}
    }
  }
}
@media (max-width:720px){.gdx-head .stats{width:100%}.gdx-head .stats span{flex:1}.gdx-head .acts{width:100%}.gdx-head .acts>*{flex:1;justify-content:center}.gdx-tabs button{padding:0 12px}.gdx-tabs button b{font-size:14px}}
@media (max-width:760px) and (orientation:portrait){.grade-department-tools .gdx-bulk,.grade-department-tools .gdx-head .stats{display:none}.grade-department-tools .gdx-head .t small{display:none}.grade-department-tools .gdx-head .acts>*{white-space:nowrap;padding-left:8px;padding-right:8px}}
.gdm-lock{display:flex;align-items:center;gap:8px;margin:0;padding:10px 14px;border-radius:16px;background:rgba(23,24,29,.05);font-size:13px;color:var(--kdn-ink-soft,#5b606b)}
.gdm-empty{margin:4px;font-size:13px;color:var(--kdn-muted,#8a8f99)}
.gdm-contacts{list-style:none;margin:0;padding:4px 0;border-radius:22px;background:var(--kdn-surface,#fff);box-shadow:0 1px 2px rgba(20,24,33,.04),0 10px 26px rgba(20,24,33,.06)}
.gdm-contacts li{display:flex;align-items:center;gap:8px;min-height:68px;padding:0 12px 0 16px}
.gdm-contacts li+li{border-top:1px solid color-mix(in srgb,var(--kdn-ink,#17181d) 7%,transparent)}
.gdm-contacts .no{width:22px;font-size:13px;color:var(--kdn-muted,#8a8f99);font-variant-numeric:tabular-nums}
.gdm-contacts .who{flex:1;min-width:0;display:flex;flex-direction:column}
.gdm-contacts .who b{font-size:15px;font-weight:700;color:var(--kdn-ink,#17181d)}
.gdm-contacts .who small{font-size:13px;color:var(--kdn-muted,#8a8f99);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.gdm-contacts a{display:grid;place-items:center;width:44px;height:44px;flex:none;border-radius:99px;text-decoration:none}
.gdm-contacts a.st{width:auto;padding:0 10px;height:34px;background:var(--kdn-surface-2,#f3f2ef);color:var(--kdn-ink-soft,#5b606b);font-size:13px;font-weight:700}
.gdm-contacts a.sms{background:var(--kdn-surface-2,#f3f2ef);color:var(--kdn-ink,#17181d)}
.gdm-contacts a.call{background:#17181d;color:#ff9a5c}
[data-kd-ui="dark"] .gdm-contacts a.call{background:#ff7a3d;color:#1b1006}
`;
