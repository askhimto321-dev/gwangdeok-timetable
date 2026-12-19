import { currentStudentAccounts } from "../../src/studentAccountYear.js";
// 로그인 서버 공통 계산(파이어베이스 없이 동작 — node 테스트용)
import crypto from "node:crypto";
import { HASHED_PW } from "../../src/accountSecret.js";

export { HASHED_PW };
// 로그인 확인 순서(예전 화면 로그인과 같음)
export const LOGIN_KINDS = ["admin", "teacher", "departments", "monitors", "classView", "students"];
// 관리자 계정이 하나도 없을 때만 쓰는 첫 관리자: 비밀번호는 코드에 두지 않고 서버 환경변수(ADMIN_BOOTSTRAP_PASSWORD, 12자 이상)로만 받습니다.
export const BOOTSTRAP_ADMIN_ID = "admin";
export const bootstrapAdmin = pw => (typeof pw === "string" && pw.length >= 12 ? { id: BOOTSTRAP_ADMIN_ID, pw, name: "관리자" } : null);

export const idKey = id => Buffer.from(String(id), "utf8").toString("base64url");

// ── 비밀번호 암호화(scrypt) ──
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}
export function verifyPassword(pw, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, "base64url");
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, "base64url"), expected.length, { N: Number(N), r: Number(r), p: Number(p) });
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}
export function sameText(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ── 서명 토큰(세션·카카오 state·1회용 로그인 표) ──
export function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}
export function readToken(token, secret, type, now = Date.now()) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig || !secret) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  if (!sameText(sig, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (type && payload.t !== type) return null;
    if (!payload.exp || payload.exp < now) return null;
    return payload;
  } catch { return null; }
}

// 계정 목록에서 아이디가 같은 계정들(확인 순서대로)
// 관리자 권한이 있는 선생님(adminPermissions)은 선생님 아이디·비밀번호로 관리자 역할도 켭니다(사람 한 명 = 아이디 하나).
// 비밀번호 암호는 선생님 쪽(hashKind: "teacher")에 있습니다.
export function teacherAdmins(accounts) {
  return (Array.isArray(accounts?.teacher) ? accounts.teacher : [])
    .filter(t => t && Array.isArray(t.adminPermissions))
    .map(t => ({ id: t.id, pw: t.pw, name: t.name || "", permissions: t.adminPermissions, viaTeacher: true, hashKind: "teacher" }));
}
// 같은 사람에게 딸린 역할: '관리자 권한'이 있는 선생님은 어떤 방법(아이디·카카오·구글)으로 로그인해도 관리자 역할을 함께 켭니다.
export function impliedRoles(accounts, kind, id) {
  if (kind !== "teacher") return [];
  const teacher = (Array.isArray(accounts?.teacher) ? accounts.teacher : []).find(t => String(t?.id ?? "") === String(id));
  if (!teacher) return [];
  // 아직 합쳐지지 않은 예전 관리자 계정(아이디가 같음)도 같은 사람으로 봅니다.
  const ownAdmin = (Array.isArray(accounts?.admin) ? accounts.admin : []).some(a => String(a?.id ?? "") === String(id));
  return Array.isArray(teacher.adminPermissions) || ownAdmin ? [{ kind: "admin", id: String(id) }] : [];
}
const adminEntries = (accounts, bootstrapPw) => {
  const own = Array.isArray(accounts?.admin) ? accounts.admin : [];
  const linked = teacherAdmins(accounts).filter(t => !own.some(a => String(a?.id) === String(t.id)));
  const all = [...own, ...linked];
  return all.length ? all : [bootstrapAdmin(bootstrapPw)].filter(Boolean);
};

function accountsForRole(accounts, kind, { bootstrapPw = "", workYear } = {}) {
  if (kind === "admin") return adminEntries(accounts, bootstrapPw);
  const entries = Array.isArray(accounts?.[kind]) ? accounts[kind] : [];
  if (kind === "students" || kind === "monitors") return currentStudentAccounts(entries, workYear);
  return entries;
}
export function candidates(accounts, id, options) {
  const list = [];
  LOGIN_KINDS.forEach(kind => {
    const entries = accountsForRole(accounts, kind, options);
    entries.forEach(entry => { if (entry && String(entry.id ?? "") === id) list.push({ kind, entry }); });
  });
  return list;
}
export function findAccount(accounts, kind, id, options) {
  const list = accountsForRole(accounts, kind, options);
  return list.find(entry => String(entry?.id ?? "") === String(id)) || null;
}

// 같은 아이디·비밀번호가 맞는 계정을 모두(예: 관리자이면서 선생님) — 확인 순서대로
export async function checkLoginAll(accounts, idRaw, pw, loadHash, options = {}) {
  const id = String(idRaw || "").trim();
  if (!id || !pw) return [];
  const out = [];
  for (const { kind, entry } of candidates(accounts, id, options)) {
    if (entry.pw === HASHED_PW) {
      const stored = await loadHash(entry.hashKind || kind, id);
      if (stored && verifyPassword(pw, stored)) out.push({ kind, entry, via: "hash" });
    } else if (typeof entry.pw === "string" && entry.pw && sameText(entry.pw, pw)) {
      out.push({ kind, entry, via: "plain" });
    }
  }
  return out;
}
// 역할이 여럿일 때 Firebase 로그인에 담을 대표 역할(권한이 큰 순서)
export const ROLE_RANK = ["admin", "departments", "teacher", "classView", "monitors", "students"];
export const bestRole = roles => [...roles].sort((a, b) => ROLE_RANK.indexOf(a.kind) - ROLE_RANK.indexOf(b.kind))[0];

// 아이디·비밀번호 확인. loadHash(kind, id) → 저장된 암호 문자열.
// 결과 { kind, entry, via: "plain"|"hash" } 또는 null
export async function checkLogin(accounts, idRaw, pw, loadHash, options = {}) {
  const id = String(idRaw || "").trim();
  if (!id || !pw) return null;
  for (const { kind, entry } of candidates(accounts, id, options)) {
    if (entry.pw === HASHED_PW) {
      const stored = await loadHash(entry.hashKind || kind, id);
      if (stored && verifyPassword(pw, stored)) return { kind, entry, via: "hash" };
    } else if (typeof entry.pw === "string" && entry.pw && sameText(entry.pw, pw)) {
      return { kind, entry, via: "plain" };
    }
  }
  return null;
}

// 공개 계정 목록에서 그 계정 비밀번호를 '암호화됨' 표시로 바꿉니다(평문이 그대로일 때만).
export function markHashed(accounts, kind, id, plain) {
  const entries = Array.isArray(accounts?.[kind]) ? accounts[kind] : null;
  if (!entries) return null;
  let changed = false;
  const next = entries.map(entry => {
    if (String(entry?.id ?? "") !== String(id) || entry.pw !== plain) return entry;
    changed = true;
    return { ...entry, pw: HASHED_PW };
  });
  return changed ? { ...accounts, [kind]: next } : null;
}

// 비밀 키 붙여 넣기 실수를 바로잡습니다: JSON 줄 통째·따옴표·쉼표·\n 글자·대시 개수·머리글 누락 등
export function normalizePrivateKey(raw) {
  let text = String(raw || "").trim();
  const inJson = /"private_key"\s*:\s*"([^"]+)"/.exec(text);
  if (inJson) text = inJson[1];
  text = text.replace(/^private_key\s*[:=]\s*/i, "").trim().replace(/,$/, "").trim().replace(/^["']|["']$/g, "");
  text = text.replace(/\\r/g, "").replace(/\\n/g, "\n").replace(/\r/g, "");
  const body = text.replace(/-*\s*BEGIN (RSA )?PRIVATE KEY\s*-*/i, "").replace(/-*\s*END (RSA )?PRIVATE KEY\s*-*/i, "").replace(/[^A-Za-z0-9+/=]/g, "");
  if (body.length < 100) return "";
  const lines = body.match(/.{1,64}/g).join("\n");
  return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----\n`;
}
// 점검용 설명(값은 안 보임)
export function describePrivateKey(raw) {
  const text = String(raw || "");
  if (!text.trim()) return "없음";
  if (normalizePrivateKey(text)) return "있음";
  return `있음(형식 확인 필요: 길이 ${text.length}자 · BEGIN ${/BEGIN/.test(text) ? "있음" : "없음"} · END ${/END/.test(text) ? "있음" : "없음"}. 키 파일의 private_key 값 전체를 다시 붙여 넣어 주세요)`;
}
