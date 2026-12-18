import test from "node:test";
import assert from "node:assert/strict";
import { stampQueue } from "../src/lessonStampQueue.js";

function mockStorage() {
  const store = new Map();
  return {
    blocked: false,
    getItem(key) { return store.get(key); },
    setItem(key, value) {
      if (this.blocked) throw new Error("quota");
      store.set(key, value);
    },
    removeItem(key) { store.delete(key); },
  };
}

test("기기 쓰기 실패 중 새 도장과 화면 이동으로 이전 도장을 잃지 않는다", () => {
  const storage = mockStorage();
  const actor = () => stampQueue("test", () => storage);
  const first = { sid: "20103", t: "mark", v: "stamp" };
  const next = { sid: "20104", t: "mark", v: "stamp" };
  storage.blocked = true;
  assert.equal(actor().write("book", [first]), false);
  assert.equal(actor().inMemory("book"), true);
  assert.deepEqual(actor().read("other"), []);
  assert.deepEqual(stampQueue("other", () => storage).read("book"), []);
  const batch = actor().read("book");
  assert.deepEqual(batch, [first]);
  actor().write("book", [...batch, next]);
  assert.deepEqual(actor().acknowledge("book", batch), [next]);
  assert.deepEqual(actor().read("book"), [next]);
  storage.blocked = false;
  assert.ok(actor().write("book", actor().read("book")));
  assert.equal(actor().inMemory("book"), false);
  assert.deepEqual(actor().read("book"), [next]);
  assert.deepEqual(actor().acknowledge("book", batch), [next]);
  assert.deepEqual(actor().acknowledge("book", [next]), []);
  assert.deepEqual(actor().read("book"), []);
});

test("기기에 남아 있던 묶음에 메모리 대기분을 더해 모두 재전송한다", () => {
  const storage = mockStorage();
  const queue = stampQueue("teacher", () => storage);
  const id = "test-book";
  queue.write(id, [{ sid: "1" }]);
  storage.blocked = true;
  assert.equal(queue.write(id, [...queue.read(id), { sid: "2" }]), false);
  storage.blocked = false;
  assert.equal(queue.write(id, [...queue.read(id), { sid: "3" }]), true);
  assert.deepEqual(queue.read(id).map(op => op.sid), ["1", "2", "3"]);
  assert.deepEqual(queue.acknowledge(id, queue.read(id)), []);
});

test("브라우저 저장소에 전혀 접근할 수 없어도 서버 반영 후 이탈 경고를 해제한다", () => {
  const previous = globalThis.window;
  const listeners = new Set();
  globalThis.window = {
    addEventListener(event, callback) { if (event === "beforeunload") listeners.add(callback); },
    removeEventListener(event, callback) { if (event === "beforeunload") listeners.delete(callback); },
  };
  try {
    const queue = stampQueue("test", () => { throw new Error("blocked"); });
    const batch = [{ t: "mark", sid: "1" }];
    assert.equal(queue.write("blocked", batch), false);
    assert.equal(listeners.size, 1);
    assert.deepEqual(queue.read("blocked"), batch);
    assert.deepEqual(queue.acknowledge("blocked", batch), []);
    assert.equal(listeners.size, 0);
    assert.deepEqual(queue.read("blocked"), []);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
