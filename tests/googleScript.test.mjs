import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { googleScript } from '../src/googleScript.js';
import { openLocalBundle } from '../src/driveClient.js';
import { READ_PART, sealBundle } from '../src/driveCodec.js';

// 편집기에서 실행할 원문 전체를 그대로 돌린다. 외부 요청 없이 임의 바이트만 사용한다.
const pairCode = '_'.repeat(43), token = '-'.repeat(43), id = 'j'.repeat(43);
const snapId = '20261219-1200-00000-aabbccddeeff';
const filename = 'KDTIME_2026학년도_' + snapId + '.kdt';
const digest = bytes => createHash('sha256').update(Buffer.from(bytes)).digest();
const signed = bytes => new Int8Array(bytes);
const iterator = items => ({ hasNext: () => !!items.length, next: () => items.shift() });
const person = address => ({ getEmail: () => address });
const owner = person('example@example.invalid');

function setup(data = [Buffer.from([0, 129, 255])]) {
  const t = {
    logs: [], calls: [], requests: [], nodes: [], props: new Map([['other', 'keep']]),
    triggers: [{ getHandlerFunction: () => 'other' }],
    job: { id, snapId, year: 2026, parts: data.map(bytes => ({ size: bytes.length, sha256: digest(bytes).toString('hex') })) },
    files: () => t.nodes.filter(n => n.bytes),
    folder: name => t.nodes.find(n => !n.bytes && n.name === name),
    ops: () => t.calls.map(c => c.op),
    reserved: () => t.triggers.filter(h => h.getHandlerFunction() === 'syncKDTIME'),
  };
  function node(name, parent, bytes) {
    const children = (label, file) => iterator(t.nodes.filter(n =>
      n.parent === item && n.name === label && !!n.bytes === file));
    const item = {
      name, parent, bytes, owner, access: 'private', editors: [owner], viewers: [],
      getName: () => item.name, getId: () => String(t.nodes.indexOf(item)),
      getOwner: () => item.owner, getSharingAccess: () => item.access,
      getEditors: () => item.editors, getViewers: () => item.viewers,
      getParents: () => iterator(item.parent ? [item.parent] : []), isTrashed: () => !!item.trashed,
      getFilesByName: label => children(label, true), getFoldersByName: label => children(label, false),
      getSize: () => item.bytes.length, getBlob: () => ({ getBytes: () => signed(item.bytes) }),
      createFolder: label => node(label, item),
      createFile: blob => {
        const file = node(blob.name, item, Buffer.from(blob.bytes));
        t.afterWrite?.(file);
        return file;
      },
    };
    t.nodes.push(item);
    return item;
  }
  const home = node('내 드라이브');
  function fetch(url, options) {
    const body = JSON.parse(options.payload);
    t.requests.push({ url, ...options });
    t.calls.push(body);
    const answer = t.reply?.(body) ?? {
      pair: { ok: true, token, pin: '000123' }, next: { ok: true, job: t.job },
      part: { ok: true, data: data[body.index]?.toString('base64') },
      done: { ok: true }, failed: { ok: true },
    }[body.op];
    return { getContentText: () => JSON.stringify(answer), getResponseCode: () => t.status ?? 200 };
  }
  const context = {
    console: { log: (...args) => t.logs.push(args.join(' ')) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      computeDigest: (algorithm, bytes) => {
        assert.equal(algorithm, 'SHA_256');
        return Array.from(signed(digest(bytes)));
      },
      base64Decode: text => signed(Buffer.from(text, 'base64')),
      newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name }),
    },
    UrlFetchApp: { fetch },
    PropertiesService: { getUserProperties: () => ({
      setProperty: (key, value) => t.props.set(key, value),
      getProperty: key => t.props.get(key),
      deleteProperty: key => t.props.delete(key),
    }) },
    LockService: { getUserLock: () => ({
      tryLock: () => !t.busy && (t.busy = true), releaseLock: () => { t.busy = false; },
    }) },
    ScriptApp: {
      getProjectTriggers: () => t.triggers.slice(),
      deleteTrigger: trigger => t.triggers.splice(t.triggers.indexOf(trigger), 1),
      newTrigger: handler => ({ timeBased: () => ({ everyMinutes: minutes => ({ create: () => {
        if (t.triggerError) throw new Error(token);
        t.triggers.push({ getHandlerFunction: () => handler, minutes });
      } }) }) }),
    },
    DriveApp: { Access: { PRIVATE: 'private' }, getRootFolder: () => home,
      getFolderById: key => t.nodes[key], getFileById: key => t.nodes[key] },
  };
  t.load = code => {
    runInNewContext(googleScript(code), context);
    t.install = context.installKDTIME;
    t.run = context.syncKDTIME;
    t.stop = context.stopKDTIME;
  };
  t.load(pairCode);
  return t;
}

test('일회용 코드 검증 및 전용 주소로만 전송, 설치 재시도 시 같은 번호와 예약 하나 유지', () => {
  for (const bad of [null, {}, '', pairCode + "'", pairCode.slice(1), pairCode.slice(1) + '\n'])
    assert.throws(() => googleScript(bad));
  assert.doesNotMatch(googleScript(pairCode), /getOAuthToken|Session\.|doGet\(|doPost\(/);
  const t = setup();
  t.triggerError = true;
  assert.throws(t.install, err => !err.message.includes(token));
  assert.deepEqual(t.logs, []);
  t.triggerError = false;
  t.install();
  t.triggers.push({ getHandlerFunction: () => 'syncKDTIME' });
  t.install();
  assert.equal(t.reserved().length, 1);
  assert.equal(t.reserved()[0].minutes, 10);
  assert.equal(t.nodes.length, 2);
  assert.deepEqual(t.calls, [{ op: 'pair', pairCode }]);
  assert.equal(t.logs.length, 2);
  for (const log of t.logs) {
    assert.match(log, /000123/);
    for (const value of [token, pairCode, owner.getEmail()]) assert.ok(!log.includes(value));
  }
  t.job = null;
  t.run();
  assert.deepEqual(t.calls[1], { op: 'next', token });
  for (const req of t.requests) {
    assert.equal(req.url, 'https://kdtime.netlify.app/api/backup/script-sync');
    assert.equal(req.method, 'post');
    assert.equal(req.contentType, 'application/json');
    assert.equal(req.followRedirects, false);
    assert.equal(req.muteHttpExceptions, true);
    assert.notEqual(req.validateHttpsCertificates, false);
    assert.equal(req.headers, undefined);
  }
  t.load('n'.repeat(43));
  assert.throws(t.install, /stopKDTIME/);
  t.stop();
  assert.deepEqual([...t.props], [['other', 'keep']]);
  assert.deepEqual(t.triggers.map(h => h.getHandlerFunction()), ['other']);
  t.install();
  assert.equal(t.reserved().length, 1);
});

test('저장한 파일의 SHA-256 확인 후 완료하고 중복 실행과 응답 유실을 처리한다', () => {
  const t = setup();
  t.install();
  t.busy = true;
  t.run();
  assert.deepEqual(t.ops(), ['pair']);
  t.busy = false;
  t.reply = ({ op }) => { if (op === 'done') throw new Error(token); };
  assert.throws(t.run, err => !err.message.includes(token));
  assert.equal(t.calls.at(-1).reason, 'fetch');
  t.reply = undefined;
  t.run();
  assert.deepEqual(t.ops(), ['pair', 'next', 'part', 'done', 'failed', 'next', 'done']);
  assert.equal(t.files().length, 1);
  assert.equal(t.files()[0].name, filename);
  assert.equal(t.files()[0].parent.name, '2026학년도');
  assert.equal(t.files()[0].parent.parent.name, 'KDTIME 자동백업');
  assert.deepEqual(t.calls[2], { op: 'part', token, id, index: 0 });
  assert.deepEqual(t.calls.at(-1), { op: 'done', token, id, hashes: t.job.parts.map(p => p.sha256) });
  t.files()[0].bytes.fill(0);
  assert.throws(t.run);
  assert.equal(t.calls.at(-1).reason, 'verify');
  assert.deepEqual(t.files().map(f => [...f.bytes]), [[0, 0, 0]]);
});

test('분할 파일은 중단된 조각부터 다시 받아 검증하고 사이트에서 원본을 열 수 있다', async () => {
  const key = randomBytes(32).toString('hex');
  const bundle = {
    site: 'kdtime', version: 1, year: 2026, snapId, exportedAt: '2026-12-19T03:00:00.000Z', count: 1,
    data: { kd_staff_notices: [{ content: randomBytes(READ_PART + 100).toString('base64') }] },
  };
  const sealed = Buffer.from(await sealBundle(bundle, key));
  const t = setup([sealed.subarray(0, READ_PART), sealed.subarray(READ_PART)]);
  t.install();
  t.reply = body => body.index === 1 ? { ok: false } : undefined;
  assert.throws(t.run);
  assert.equal(t.files().length, 1);
  t.reply = undefined;
  t.run();
  assert.deepEqual(t.files().map(f => f.name), ['001','002'].map(n => filename + '.' + n + '-of-002'));
  assert.ok(t.files().every(f => f.parent.name === snapId));
  assert.deepEqual(t.calls.filter(c => c.op === 'part').map(c => c.index), [0, 1, 1]);
  assert.deepEqual(t.calls.at(-1).hashes, t.job.parts.map(p => p.sha256));
  const files = t.files().map(f => new File([f.bytes], f.name));
  assert.deepEqual(await openLocalBundle(files.reverse(), key), bundle);
});

test('소유자·공유·위치가 바뀌었거나 저장 중 공유가 켜지면 완료 처리하지 않는다', () => {
  for (const change of [
    { owner: null }, { owner: person('other') }, { access: 'anyone' },
    { editors: [person('other')] }, { viewers: [person('other')] }, { trashed: true }, { parent: null },
  ]) {
    const t = setup();
    t.install();
    Object.assign(t.folder('KDTIME 자동백업'), change);
    assert.throws(t.run);
    assert.deepEqual(t.ops(), ['pair', 'next', 'failed']);
    assert.equal(t.files().length, 0);
    assert.equal(t.calls.at(-1).reason, 'private');
  }
  const t = setup();
  t.install();
  t.reply = ({ op }) => { if (op === 'part') t.folder('2026학년도').viewers.push(person('other')); };
  assert.throws(t.run);
  assert.equal(t.calls.at(-1).reason, 'private');
  assert.equal(t.files().length, 0);
  t.folder('2026학년도').viewers = [];
  t.reply = undefined;
  t.afterWrite = file => { file.access = 'domain'; };
  assert.throws(t.run);
  assert.equal(t.calls.at(-1).reason, 'private');
  assert.ok(!t.ops().includes('done'));
});

test('잘못된 메타데이터와 내려받거나 저장한 파일의 변조를 거부한다', () => {
  for (const damage of [
    t => { t.job.year++; },
    t => { t.job.snapId = '../other'; },
    t => { t.job.parts[0].size = 3*1024*1024 + 1; },
    t => { t.job.parts.push(t.job.parts[0]); },
    t => { t.job.parts[0].sha256 = 'f'.repeat(64); },
    t => { t.reply = c => c.op === 'part' ? { ok: true, data: 'AAAA' } : undefined; },
    t => { t.afterWrite = file => file.bytes.fill(0); },
  ]) {
    const t = setup();
    t.install();
    damage(t);
    assert.throws(t.run);
    assert.deepEqual(t.calls.at(-1), { op: 'failed', token, id, reason: 'verify' });
    assert.ok(!t.ops().includes('done'));
  }
});

test('일시적인 오류에는 연결 유지, 서버가 중단할 때는 내 예약과 연결 정보만 제거', () => {
  const t = setup();
  t.install();
  t.status = 302;
  assert.throws(t.run);
  assert.equal(t.reserved().length, 1);
  t.status = 200;
  t.run();
  t.status = 403;
  t.reply = () => ({ ok: false, stop: true });
  t.run();
  assert.equal(t.files().length, 1);
  assert.deepEqual([...t.props], [['other', 'keep']]);
  assert.deepEqual(t.triggers.map(h => h.getHandlerFunction()), ['other']);
  assert.equal(t.logs.length, 1);
  assert.equal(t.busy, false);
});

test('잘못된 연결 응답은 설치하지 않고 전송 도중 취소되면 바로 예약을 없앤다', () => {
  for (const result of [
    { ok: true, token: 'x', pin: '000123' },
    { ok: true, token, pin: token },
    { ok: false, stop: true },
  ]) {
    const t = setup();
    t.reply = () => result;
    assert.throws(t.install, err => !err.message.includes(token));
    assert.equal(t.reserved().length, 0);
    assert.equal(t.nodes.length, 1);
    assert.deepEqual(t.logs, []);
    assert.deepEqual([...t.props], [['other', 'keep']]);
  }
  const t = setup();
  t.install();
  t.reply = c => c.op === 'part' ? { ok: false, stop: true } : undefined;
  t.run();
  assert.deepEqual(t.ops(), ['pair', 'next', 'part']);
  assert.equal(t.files().length, 0);
  assert.equal(t.reserved().length, 0);
  assert.deepEqual([...t.props], [['other', 'keep']]);
});
