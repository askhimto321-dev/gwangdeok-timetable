// 복사할 소스에는 일회용 연결 코드만 넣는다. KDTIME 세션, Google 토큰, 복구 키는 넣지 않는다.
// 배포 빌드의 압축·이름 변환과 관계없이 Apps Script에서 그대로 실행할 수 있는 원문이다.
export function googleScript(pairCode) {
  if (typeof pairCode!=="string" || !/^[A-Za-z0-9_-]{43}$/.test(pairCode))
    throw new Error("연결 코드를 다시 발급받으세요.");
  return String.raw`// KDTIME · 내 드라이브 자동 백업
// 비공개 새 프로젝트에만 붙여 넣고 installKDTIME을 실행하세요. 웹 앱으로 배포하거나 공유하지 마세요.
// 실행 로그의 6자리 번호를 KDTIME에 입력하고 관리자가 승인한 뒤에만 백업을 받습니다.
// 이 코드는 내 드라이브의 전용 폴더에 암호화한 파일을 저장합니다. Google 로그인 정보는 전송하지 않습니다.
function installKDTIME() {
  kdLocked_(function (store) {
    const pairCode = '${pairCode}';
    const tag = kdSha_(pairCode);
    let link = kdLoad_(store);
    if (link && link.tag !== tag) throw 'previous';
    if (!link) {
      const reply = kdPost_({op:'pair', pairCode:pairCode});
      if (!kdId_(reply.token) || typeof reply.pin !== 'string' || !/^\d{6}$/.test(reply.pin)) throw 'pair';
      link = {tag:tag, token:reply.token, pin:reply.pin, created:Date.now()};
      kdStore_(store, link);
    }
    if (Date.now() - link.created >= 15*60*1000) throw 'expired';
    const home = DriveApp.getRootFolder();
    const owner = kdOwner_(home);
    if (!link.folder) {
      link.folder = home.createFolder('KDTIME 자동백업').getId();
      kdStore_(store, link);
    }
    kdPrivate_(DriveApp.getFolderById(link.folder), home, 'KDTIME 자동백업', owner);
    const triggers = kdTriggers_();
    if (!triggers.length) ScriptApp.newTrigger('syncKDTIME').timeBased().everyMinutes(10).create();
    triggers.slice(1).forEach(function (t) { ScriptApp.deleteTrigger(t); });
    console.log('KDTIME 연결 확인 번호 ' + link.pin + ' · 연결 코드를 발급받은 뒤 15분 안에 관리자 화면에 입력하세요.');
  }, true);
}

// 예약 실행용입니다. 학교 자료나 계정 정보는 로그에 남기지 않습니다.
function syncKDTIME() {
  kdLocked_(function (store) {
    const link = kdLoad_(store);
    if (!link || !link.folder || !kdId_(link.token)) return kdClear_(store);
    const job = kdPost_({op:'next', token:link.token}).job;
    if (job === null) return;
    if (!job || !kdId_(job.id)) throw 'fetch';
    try {
      kdCheckJob_(job);
      const home = DriveApp.getRootFolder();
      const owner = kdOwner_(home);
      const root = DriveApp.getFolderById(link.folder);
      kdPrivate_(root, home, 'KDTIME 자동백업', owner);
      const yearName = job.year + '학년도';
      const year = kdFolder_(root, yearName, owner);
      const split = job.parts.length > 1;
      const target = split ? kdFolder_(year, job.snapId, owner) : year;
      function checkPath() {
        kdPrivate_(root, home, 'KDTIME 자동백업', owner);
        kdPrivate_(year, root, yearName, owner);
        if (split) kdPrivate_(target, year, job.snapId, owner);
      }
      const hashes = [];
      for (let i = 0; i < job.parts.length; i++) {
        const suffix = split ? '.' + kdNumber_(i+1) + '-of-' + kdNumber_(job.parts.length) : '';
        const name = 'KDTIME_' + yearName + '_' + job.snapId + '.kdt' + suffix;
        hashes.push(kdSave_(link.token, job, i, name, target, owner, checkPath));
      }
      checkPath();
      kdPost_({op:'done', token:link.token, id:job.id, hashes:hashes});
    } catch (e) {
      if (e === 'stop') throw e;
      const reason = ['private','verify','fetch'].includes(e) ? e : 'save';
      kdPost_({op:'failed', token:link.token, id:job.id, reason:reason});
      throw reason;
    }
  }, false);
}

// 이 프로젝트의 내 예약과 연결 정보만 정리합니다. KDTIME 관리자 화면에서도 연결을 해제하세요.
function stopKDTIME() {
  kdLocked_(kdClear_, true);
}

function kdLocked_(work, manual) {
  const lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) {
    if (manual) throw new Error('자동 백업 작업이 끝난 뒤 다시 실행하세요.');
    return;
  }
  try {
    const store = PropertiesService.getUserProperties();
    try {
      work(store);
    } catch (e) {
      if (e === 'stop') {
        kdClear_(store);
        if (!manual) return;
      }
      throw e;
    }
  } catch (e) {
    if (e === 'previous') throw new Error('기존 연결이 있습니다. KDTIME에서 기존 연결을 해제하고 stopKDTIME을 실행한 뒤 설치하세요.');
    if (e === 'expired') throw new Error('설치가 이미 끝났거나 번호가 만료됐습니다. KDTIME에서 연결 상태를 확인하세요.');
    if (e === 'private') throw new Error('전용 폴더와 파일의 위치, 소유자, 공유 설정을 확인하세요.');
    if (e === 'verify') throw new Error('같은 이름의 파일이나 저장한 내용이 일치하지 않습니다. 기존 파일을 덮어쓰지 않았습니다.');
    if (manual) throw new Error('드라이브 권한과 KDTIME 연결 코드의 유효 시간을 확인하세요. 만료됐다면 새 연결 코드로 다시 설치하세요.');
    throw new Error('백업을 확인하지 못했습니다. KDTIME 연결 상태와 내 드라이브 저장 공간을 확인하세요.');
  } finally {
    lock.releaseLock();
  }
}

function kdTriggers_() {
  return ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'syncKDTIME'; });
}
function kdClear_(store) {
  store.deleteProperty('KDTIME_DRIVE_V1');
  kdTriggers_().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}
function kdLoad_(store) {
  return JSON.parse(store.getProperty('KDTIME_DRIVE_V1') || 'null');
}
function kdStore_(store, link) {
  store.setProperty('KDTIME_DRIVE_V1', JSON.stringify(link));
}
function kdPost_(data) {
  let response, result;
  try {
    response = UrlFetchApp.fetch('https://kdtime.netlify.app/api/backup/script-sync', {
      method:'post', contentType:'application/json', payload:JSON.stringify(data),
      muteHttpExceptions:true, followRedirects:false, validateHttpsCertificates:true
    });
    result = JSON.parse(response.getContentText());
  } catch (_) { throw 'fetch'; }
  if (result && result.ok === false && result.stop === true) throw 'stop';
  if (response.getResponseCode() !== 200 || !result || result.ok !== true) throw 'fetch';
  return result;
}

function kdId_(s) {
  return typeof s === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(s);
}
function kdNumber_(n) {
  return ('00' + n).slice(-3);
}
function kdSha_(data) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, data)
    .map(function (n) { return ('0' + (n & 255).toString(16)).slice(-2); }).join('');
}
function kdCheckJob_(job) {
  if (!Number.isInteger(job.year) || job.year < 2026 || job.year > 9999 ||
      typeof job.snapId !== 'string' || !/^\d{8}-\d{4}-\d{5}-[a-f0-9]{12}$/.test(job.snapId) ||
      Number(job.snapId.slice(0,4)) - (Number(job.snapId.slice(4,6)) < 3 ? 1 : 0) !== job.year ||
      !Array.isArray(job.parts) || !job.parts.length || job.parts.length > 22) throw 'verify';
  let size = 0;
  job.parts.forEach(function (p, index) {
    if (!p || !Number.isInteger(p.size) || p.size <= 0 || p.size > 3*1024*1024 ||
        (index < job.parts.length-1 && p.size !== 3*1024*1024) ||
        typeof p.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(p.sha256)) throw 'verify';
    size += p.size;
  });
  if (size > 64*1024*1024) throw 'verify';
}

function kdOwner_(item) {
  const user = item.getOwner();
  const email = user && user.getEmail();
  if (!email) throw 'private';
  return email;
}
function kdPrivate_(item, parent, name, owner) {
  const parents = item.getParents();
  if (item.isTrashed() || item.getName() !== name || kdOwner_(item) !== owner ||
      !parents.hasNext() || parents.next().getId() !== parent.getId() || parents.hasNext() ||
      item.getSharingAccess() !== DriveApp.Access.PRIVATE ||
      item.getEditors().some(function (user) { return user.getEmail() !== owner; }) ||
      item.getViewers().length !== 0) throw 'private';
}
function kdFolder_(parent, name, owner) {
  const list = parent.getFoldersByName(name);
  if (parent.getFilesByName(name).hasNext()) throw 'verify';
  const folder = list.hasNext() ? list.next() : parent.createFolder(name);
  if (list.hasNext()) throw 'verify';
  kdPrivate_(folder, parent, name, owner);
  return folder;
}

function kdSave_(token, job, index, name, folder, owner, checkPath) {
  const part = job.parts[index];
  const list = folder.getFilesByName(name);
  if (folder.getFoldersByName(name).hasNext()) throw 'verify';
  let file = list.hasNext() ? list.next() : null;
  if (list.hasNext()) throw 'verify';
  if (!file) {
    const data = kdPost_({op:'part', token:token, id:job.id, index:index}).data;
    if (typeof data !== 'string' || data.length !== 4*Math.ceil(part.size/3)) throw 'verify';
    let bytes;
    try { bytes = Utilities.base64Decode(data); } catch (_) { throw 'verify'; }
    if (bytes.length !== part.size || kdSha_(bytes) !== part.sha256) throw 'verify';
    checkPath();
    if (folder.getFilesByName(name).hasNext()) throw 'verify';
    file = folder.createFile(Utilities.newBlob(bytes, 'application/octet-stream', name));
  }
  // 중단된 회차를 다시 처리할 때도 기존 파일을 덮어쓰지 않고 실제 본문을 재검증합니다.
  const saved = DriveApp.getFileById(file.getId());
  kdPrivate_(saved, folder, name, owner);
  if (saved.getSize() !== part.size) throw 'verify';
  const hash = kdSha_(saved.getBlob().getBytes());
  if (hash !== part.sha256) throw 'verify';
  return hash;
}
`;
}
