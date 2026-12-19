import { schoolYearAt } from "../../src/yearScope.js";
// 로그인 서버(Netlify Functions) 공통: Firebase 관리자 연결·계정 읽기/쓰기·응답 도우미
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import crypto from "node:crypto";
import { env } from "./env.mjs";
import { idKey, markHashed, hashPassword, normalizePrivateKey, findAccount } from "./authCore.mjs";

const PROJECT_ID = "kwangdeoktimetable";
const KV = "kd_timetable_kv";
// 서버만 읽고 쓰는 곳(비밀번호 암호·간편 로그인 연결·로그인 실패 횟수). 보안 규칙으로 브라우저 접근을 막습니다.
const AUTH = "kd_auth";

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function config() {
  const clientEmail = env("FIREBASE_CLIENT_EMAIL");
  const privateKey = normalizePrivateKey(env("FIREBASE_PRIVATE_KEY"));
  const secret = env("SESSION_SECRET");
  if (!clientEmail || !privateKey.includes("PRIVATE KEY") || secret.length < 24) throw new HttpError(503, "로그인 서버 설정이 아직 끝나지 않았습니다.");
  return { clientEmail, privateKey, secret };
}

let cached = null;
export function admin() {
  if (cached) return cached;
  const { clientEmail, privateKey } = config();
  const app = getApps()[0] || initializeApp({ credential: cert({ projectId: PROJECT_ID, clientEmail, privateKey }), projectId: PROJECT_ID });
  cached = { db: getFirestore(app), auth: getAuth(app) };
  return cached;
}
export const secret = () => config().secret;
// 관리자 계정이 없을 때만 쓰는 첫 관리자 비밀번호(서버 환경변수)
export const authOptions = () => ({ bootstrapPw: env("ADMIN_BOOTSTRAP_PASSWORD"), workYear: schoolYearAt() });

// ── 응답 ──
export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
}
export function redirect(location, headers = {}) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", ...headers } });
}
export async function readJson(req) {
  if (req.method !== "POST") throw new HttpError(405, "POST만 받습니다.");
  try { return await req.json(); } catch { throw new HttpError(400, "요청 형식이 올바르지 않습니다."); }
}
export function handle(fn) {
  return async (req, context) => {
    try { return await fn(req, context); }
    catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!(error instanceof HttpError)) console.error("auth function error", error);
      return json({ ok: false, error: error instanceof HttpError ? error.message : "서버 오류가 났습니다. 잠시 뒤 다시 시도해주세요." }, status);
    }
  };
}
export function siteOrigin(req) {
  const url = new URL(req.url);
  return `${url.protocol}//${url.host}`;
}

// ── 계정 목록(kd_accounts) — 화면과 같은 저장 형식(직접 저장 또는 분할 저장) ──
export async function readAccounts() {
  const { readKv } = await import("./kv.mjs");
  return readKv("kd_accounts", {});
}

// 비밀번호를 암호화해 서버 전용 저장소에 두고, 공개 목록의 평문은 '암호화됨' 표시로 바꿉니다.
export async function storePasswordHash(kind, id, plain, { replaceVisible = true } = {}) {
  const { db } = admin();
  await db.collection(AUTH).doc(`pw__${kind}__${idKey(id)}`).set({ hash: hashPassword(plain), kind, at: new Date().toISOString() });
  if (!replaceVisible) return;
  await markVisibleHashed(kind, id, plain);
}
// 계정 목록에서 그 계정의 평문 비밀번호(plain과 같을 때만)를 '암호화됨' 표시로 바꿉니다.
// 목록이 커서 나눠 저장된 경우에도 바꿔요(예전엔 건너뛰어, 남은 평문이 새 비밀번호보다 먼저 맞춰지는 일이 있었음).
export async function markVisibleHashed(kind, id, plain) {
  const { db } = admin();
  const ref = db.collection(KV).doc("kd_accounts");
  const { readKv, writeKv, decodeStoredJson } = await import("./kv.mjs");
  let chunked = false;
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const data = snap.data();
    if (data.chunked || typeof data.value !== "string") { chunked = !!data.chunked; return; }
    const next = markHashed(await decodeStoredJson(db, "kd_accounts", data), kind, id, plain);
    if (!next) return;
    const value = JSON.stringify(next);
    tx.set(ref, { value, chunked: false, byteLength: Buffer.byteLength(value), updatedAt: new Date().toISOString() });
  });
  if (!chunked) return;
  const current = await readKv("kd_accounts", null);
  const next = current && markHashed(current, kind, id, plain);
  if (next) await writeKv("kd_accounts", next);
}
export async function loadPasswordHash(kind, id) {
  const snap = await admin().db.collection(AUTH).doc(`pw__${kind}__${idKey(id)}`).get();
  return snap.exists ? snap.data().hash : null;
}

// ── 로그인 실패 제한: 같은 아이디 15분에 10번 틀리면 15분 잠금 ──
const FAIL_WINDOW = 15 * 60 * 1000, FAIL_LIMIT = 10;
export async function checkFailLock(id) {
  const snap = await admin().db.collection(AUTH).doc(`fail__${idKey(id)}`).get();
  const data = snap.exists ? snap.data() : null;
  if (data && data.count >= FAIL_LIMIT && Date.now() - data.first < FAIL_WINDOW) throw new HttpError(429, "비밀번호를 여러 번 틀려 15분 동안 로그인할 수 없습니다.");
}
export async function recordFail(id) {
  const { db } = admin();
  const ref = db.collection(AUTH).doc(`fail__${idKey(id)}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : null;
    const fresh = !data || Date.now() - data.first >= FAIL_WINDOW;
    tx.set(ref, fresh ? { count: 1, first: Date.now() } : { count: (data.count || 0) + 1, first: data.first });
  });
}
export async function clearFail(id) {
  await admin().db.collection(AUTH).doc(`fail__${idKey(id)}`).delete().catch(() => null);
}

// ── 간편 로그인 연결(구글·카카오) ──
const linkDoc = (provider, uid) => `link__${provider}__${idKey(uid)}`;
const acctDoc = (kind, id) => `acct__${kind}__${idKey(id)}`;
export async function readLinkFor(provider, uid) {
  const snap = await admin().db.collection(AUTH).doc(linkDoc(provider, uid)).get();
  return snap.exists ? snap.data() : null;
}
export async function readAccountLinks(kind, id) {
  const snap = await admin().db.collection(AUTH).doc(acctDoc(kind, id)).get();
  return snap.exists ? snap.data() : {};
}
export async function linkProvider(kind, id, provider, uid, label) {
  const { db } = admin();
  const at = new Date().toISOString();
  await db.runTransaction(async tx => {
    const accRef = db.collection(AUTH).doc(acctDoc(kind, id));
    const linkRef = db.collection(AUTH).doc(linkDoc(provider, uid));
    const [accSnap, linkSnap] = await Promise.all([tx.get(accRef), tx.get(linkRef)]);
    const existing = linkSnap.exists ? linkSnap.data() : null;
    if (existing && String(existing.id) !== String(id)) throw new HttpError(409, "이 계정은 이미 다른 KDTIME 아이디에 연결되어 있습니다.");
    // 같은 사람(같은 아이디)의 다른 역할에 붙어 있던 연결이면 이 역할로 옮겨요.
    const movedFrom = existing && existing.kind !== kind ? db.collection(AUTH).doc(acctDoc(existing.kind, existing.id)) : null;
    const old = accSnap.exists ? accSnap.data()?.[provider] : null;
    if (old?.uid && old.uid !== uid) tx.delete(db.collection(AUTH).doc(linkDoc(provider, old.uid)));
    if (movedFrom) { const { FieldValue } = await import("firebase-admin/firestore"); tx.set(movedFrom, { [provider]: FieldValue.delete() }, { merge: true }); }
    tx.set(linkRef, { kind, id, provider, at });
    tx.set(accRef, { [provider]: { uid, label: label || "", at } }, { merge: true });
  });
}
export async function unlinkProvider(kind, id, provider) {
  const { db } = admin();
  const { FieldValue } = await import("firebase-admin/firestore");
  await db.runTransaction(async tx => {
    const accRef = db.collection(AUTH).doc(acctDoc(kind, id));
    const accSnap = await tx.get(accRef);
    const old = accSnap.exists ? accSnap.data()?.[provider] : null;
    if (old?.uid) tx.delete(db.collection(AUTH).doc(linkDoc(provider, old.uid)));
    if (accSnap.exists) tx.update(accRef, { [provider]: FieldValue.delete() });
  });
}

// 학생·교과부장(학생) 계정 로그인: 학생 자료 분리(보안 3-2)가 끝날 때까지 기본으로 막아 둡니다.
// 넷리파이 환경변수 STUDENT_LOGIN_OPEN=1 이면 다시 열립니다(코드 수정 없이).
const STUDENT_KINDS = ["students", "monitors"];
export function assertKindAllowed(kind) {
  if (STUDENT_KINDS.includes(kind) && env("STUDENT_LOGIN_OPEN") !== "1") throw new HttpError(403, "학생 로그인은 보안 점검으로 잠시 쉬고 있어요. 담임 선생님께 문의해 주세요.");
}

// 로그인 성공 → 세션(이 사이트 서명)·Firebase 로그인 토큰
// extras: 함께 켜 둘 다른 역할 [{ kind, id }] (예: 관리자이면서 선생님). 막힌 종류(학생 등)는 뺍니다.
export async function issueLogin(kind, id, extras = [], accounts) {
  assertKindAllowed(kind);
  const { signToken, bestRole } = await import("./authCore.mjs");
  // 인증이 자정을 넘긴 경우에도 이전 학년도의 역할을 새 세션에 이월하지 않는다.
  const workYear = schoolYearAt();
  const current = (k, i) => !STUDENT_KINDS.includes(k) || !!findAccount(accounts, k, i, {workYear});
  if (!current(kind,id)) throw new HttpError(401, "현재 학년도 학생 계정을 확인하세요.");
  const allowed = r => { try { assertKindAllowed(r.kind); return current(r.kind,r.id); } catch { return false; } };
  const roles = [{ kind, id: String(id) }];
  extras.filter(allowed).forEach(r => { if (!roles.some(x => x.kind === r.kind && x.id === String(r.id))) roles.push({ kind: r.kind, id: String(r.id) }); });
  const session = signToken({ t: "s", y:workYear, k: kind, i: String(id), x: roles.slice(1).map(r => [r.kind, r.id]), exp: Date.now() + 90 * 86400000 }, secret());
  const top = bestRole(roles);
  let firebaseToken = null;
  try { firebaseToken = await admin().auth.createCustomToken(`${top.kind}.${idKey(top.id)}`.slice(0, 128), { kdk: top.kind, kdi: top.id, kdy:workYear }); }
  catch (error) { console.warn("custom token unavailable", error?.message || error); }
  return { ok: true, kind, id: String(id), roles, tokenKind: top.kind, session, firebaseToken, workYear };
}
export const randomId = () => crypto.randomBytes(16).toString("base64url");
