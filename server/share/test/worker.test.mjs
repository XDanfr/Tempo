import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";

const SCHEMA = fs.readFileSync(path.resolve(import.meta.dirname, "../schema.sql"), "utf8");
const ORIGIN = "https://tempo.xdan.cc";

function createD1(sqlite) {
  const toSqlParam = (v) => (v instanceof Uint8Array ? v : v === undefined ? null : v);
  class Stmt {
    constructor(sql, params = []) {
      this.sql = sql;
      this.params = params;
    }
    bind(...params) {
      return new Stmt(this.sql, params.map(toSqlParam));
    }
    async first() {
      const row = sqlite.prepare(this.sql).get(...this.params);
      return row === undefined ? null : row;
    }
    async all() {
      const results = sqlite.prepare(this.sql).all(...this.params);
      return { results, meta: { changes: 0 } };
    }
    async run() {
      const info = sqlite.prepare(this.sql).run(...this.params);
      return { results: [], meta: { changes: Number(info.changes || 0) } };
    }
  }
  return {
    prepare: (sql) => new Stmt(sql),
    async batch(stmts) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) {
          out.push(await s.run());
        }
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

function makeEnv() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(SCHEMA);
  return {
    sqlite,
    env: {
      DB: createD1(sqlite),
      ANDROID_CERT_FINGERPRINTS: "",
      QA_CERT_FINGERPRINTS: "",
    },
  };
}

const b64url = (bytes) => Buffer.from(bytes).toString("base64url");

function encodeCborMap(entries) {
  const parts = [Buffer.from([0xa0 | entries.length])];
  const encodeInt = (n) => {
    if (n >= 0 && n < 24) return Buffer.from([n]);
    if (n < 0 && n >= -24) return Buffer.from([0x20 | (-1 - n)]);
    throw new Error("Unsupported int in test CBOR");
  };
  const encodeVal = (v) => {
    if (typeof v === "number") return encodeInt(v);
    if (typeof v === "string") {
      const b = Buffer.from(v, "utf8");
      if (b.length < 24) return Buffer.concat([Buffer.from([0x60 | b.length]), b]);
      return Buffer.concat([Buffer.from([0x78, b.length]), b]);
    }
    if (v instanceof Uint8Array) {
      if (v.length < 24) return Buffer.concat([Buffer.from([0x40 | v.length]), v]);
      if (v.length < 256) return Buffer.concat([Buffer.from([0x58, v.length]), v]);
      return Buffer.concat([Buffer.from([0x59, v.length >> 8, v.length & 0xff]), v]);
    }
    if (Array.isArray(v)) return encodeCborMap(v);
    throw new Error("Unsupported val in test CBOR");
  };
  for (const [k, v] of entries) {
    parts.push(encodeVal(k), encodeVal(v));
  }
  return Buffer.concat(parts);
}

function rawToDer(raw) {
  const trim = (b) => {
    let i = 0;
    while (i < b.length - 1 && b[i] === 0) i++;
    let out = b.slice(i);
    if (out[0] & 0x80) out = Buffer.concat([Buffer.from([0]), out]);
    return out;
  };
  const r = trim(raw.subarray(0, 32));
  const s = trim(raw.subarray(32, 64));
  const seq = Buffer.concat([Buffer.from([0x02, r.length]), r, Buffer.from([0x02, s.length]), s]);
  return Buffer.concat([Buffer.from([0x30, seq.length]), seq]);
}

async function makePasskey() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
  const credId = crypto.getRandomValues(new Uint8Array(16));
  const coseKey = encodeCborMap([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.from(jwk.x, "base64url")],
    [-3, Buffer.from(jwk.y, "base64url")],
  ]);
  return { kp, credId, credIdB64: b64url(credId), coseKey };
}

async function buildRegistration(passkey, challenge, { flags = 0x45, origin = ORIGIN, rpId = "tempo.xdan.cc" } = {}) {
  const rpIdHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rpId)));
  const idLen = Buffer.from([passkey.credId.length >> 8, passkey.credId.length & 0xff]);
  const authData = Buffer.concat([
    rpIdHash,
    Buffer.from([flags]),
    Buffer.from([0, 0, 0, 1]), // signCount = 1
    Buffer.alloc(16, 0), // aaguid
    idLen,
    passkey.credId,
    passkey.coseKey,
  ]);
  const attestationObject = encodeCborMap([
    ["fmt", "none"],
    ["authData", authData],
  ]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin }));
  return {
    id: passkey.credIdB64,
    clientDataJSON: b64url(clientDataJSON),
    attestationObject: b64url(attestationObject),
  };
}

async function buildAssertion(passkey, challenge, { flags = 0x05, signCount = 2, origin = ORIGIN, rpId = "tempo.xdan.cc" } = {}) {
  const rpIdHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rpId)));
  const countBuf = Buffer.alloc(4);
  countBuf.writeUInt32BE(signCount, 0);
  const authData = Buffer.concat([rpIdHash, Buffer.from([flags]), countBuf]);
  const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin }));
  const clientHash = new Uint8Array(await crypto.subtle.digest("SHA-256", clientDataJSON));
  const rawSig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, passkey.kp.privateKey, Buffer.concat([authData, clientHash])));
  return {
    id: passkey.credIdB64,
    clientDataJSON: b64url(clientDataJSON),
    authenticatorData: b64url(authData),
    signature: b64url(rawToDer(Buffer.from(rawSig))),
  };
}

async function req(env, method, path, { body, session, headers = {}, ip = "198.51.100.1" } = {}) {
  const h = new Headers({ "cf-connecting-ip": ip, ...headers });
  if (session) h.set("x-tempo-session", session);
  let payload;
  if (body instanceof Uint8Array) {
    payload = body;
  } else if (body !== undefined) {
    h.set("content-type", "application/json");
    payload = JSON.stringify(body);
  }
  const request = new Request(`https://tempo.xdan.cc${path}`, { method, headers: h, body: payload });
  return worker.fetch(request, env);
}

async function registerUser(env, ip = "198.51.100.1", label = "Pixel 9") {
  const pk = await makePasskey();
  const cRes = await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip });
  assert.equal(cRes.status, 200);
  const c = await cRes.json();
  const reg = await buildRegistration(pk, c.challenge);
  const rRes = await req(env, "POST", "/api/auth/register", { body: { challengeId: c.challengeId, response: reg, label, deviceName: "Pixel 9" }, ip });
  assert.equal(rRes.status, 201);
  const data = await rRes.json();
  return { ...data, passkey: pk };
}

test("WebAuthn enforces UP and UV flags, origin, and signCount", async () => {
  const { env } = makeEnv();
  const pk = await makePasskey();

  // Registration with UV=0 (flags = 0x41) must fail
  const c1 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" } })).json();
  const badReg = await buildRegistration(pk, c1.challenge, { flags: 0x41 });
  const rBad = await req(env, "POST", "/api/auth/register", { body: { challengeId: c1.challengeId, response: badReg } });
  assert.equal(rBad.status, 400);

  // Registration with UV=1 and UP=1 (flags = 0x45) succeeds
  const user = await registerUser(env);
  assert.ok(user.accountId);
  assert.ok(user.session);

  // Login with UV=0 (flags = 0x01) must fail
  const c2 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" } })).json();
  const badLogin = await buildAssertion(user.passkey, c2.challenge, { flags: 0x01, signCount: 2 });
  const lBad = await req(env, "POST", "/api/auth/login", { body: { challengeId: c2.challengeId, credentialId: user.passkey.credIdB64, response: badLogin } });
  assert.equal(lBad.status, 400);

  // Login with UV=1 (flags = 0x05) and signCount = 2 succeeds
  const c3 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" } })).json();
  const okLogin = await buildAssertion(user.passkey, c3.challenge, { flags: 0x05, signCount: 2 });
  const lOk = await req(env, "POST", "/api/auth/login", { body: { challengeId: c3.challengeId, credentialId: user.passkey.credIdB64, response: okLogin } });
  assert.equal(lOk.status, 200);

  // Login with rolled-back signCount = 1 must fail
  const c4 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" } })).json();
  const rollback = await buildAssertion(user.passkey, c4.challenge, { flags: 0x05, signCount: 1 });
  const lRoll = await req(env, "POST", "/api/auth/login", { body: { challengeId: c4.challengeId, credentialId: user.passkey.credIdB64, response: rollback } });
  assert.equal(lRoll.status, 400);
});

test("Login response reports vault existence so clients never mint over an existing vault", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env);

  async function login(signCount) {
    const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" } })).json();
    const assertion = await buildAssertion(user.passkey, c.challenge, { signCount });
    const res = await req(env, "POST", "/api/auth/login", {
      body: { challengeId: c.challengeId, credentialId: user.passkey.credIdB64, response: assertion },
    });
    assert.equal(res.status, 200);
    return res.json();
  }

  // Fresh account: no vault blob, no wrapped copies yet.
  const fresh = await login(2);
  assert.equal(fresh.hasVault, false);
  assert.equal(fresh.vaultRev, 0);
  assert.equal(fresh.hasWrappedVault, false);
  assert.equal(fresh.wrappedVault, null);
  assert.equal(fresh.recoveryVault, null);

  // Wrap the vault key for this passkey (PRF) and store a vault blob.
  const wrapRes = await req(env, "PUT", "/api/me/vault-key", {
    session: user.session,
    body: { wrapped: "prf-wrapped", credentialId: user.passkey.credIdB64 },
  });
  assert.equal(wrapRes.status, 204);
  const putRes = await req(env, "PUT", "/api/me/vault", {
    body: new Uint8Array([9, 9, 9]),
    session: user.session,
    headers: { "x-tempo-rev": "0" },
  });
  assert.equal(putRes.status, 200);

  // Now login must say a vault exists and a wrapped copy exists, while
  // recoveryVault is still null — the state clients must block on rather
  // than minting a new key when PRF is unavailable (QR sign-in).
  const existing = await login(3);
  assert.equal(existing.hasVault, true);
  assert.equal(existing.vaultRev, 1);
  assert.equal(existing.hasWrappedVault, true);
  assert.equal(existing.wrappedVault, "prf-wrapped");
  assert.equal(existing.recoveryVault, null);
});

test("Vault concurrency rejects stale writes and concurrent rev=0 inserts", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env);
  const body1 = new Uint8Array([1, 2, 3, 4]);
  const body2 = new Uint8Array([5, 6, 7, 8]);

  const p1 = await req(env, "PUT", "/api/me/vault", { body: body1, session: user.session, headers: { "x-tempo-rev": "0" } });
  assert.equal(p1.status, 200);
  assert.equal((await p1.json()).rev, 1);

  // Stale rev=0 write must return 412 with actual rev=1
  const pStale0 = await req(env, "PUT", "/api/me/vault", { body: body2, session: user.session, headers: { "x-tempo-rev": "0" } });
  assert.equal(pStale0.status, 412);
  assert.equal((await pStale0.json()).rev, 1);

  // Valid rev=1 -> rev=2
  const p2 = await req(env, "PUT", "/api/me/vault", { body: body2, session: user.session, headers: { "x-tempo-rev": "1" } });
  assert.equal(p2.status, 200);
  assert.equal((await p2.json()).rev, 2);

  // Stale rev=1 write must return 412 with actual rev=2
  const pStale1 = await req(env, "PUT", "/api/me/vault", { body: body1, session: user.session, headers: { "x-tempo-rev": "1" } });
  assert.equal(pStale1.status, 412);
  assert.equal((await pStale1.json()).rev, 2);
});

test("Passkey management: add, list, rewrap, and prevent deleting last passkey", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "198.51.100.1", "Phone 1");

  // Cannot delete the only passkey
  const delOnly = await req(env, "DELETE", `/api/me/passkeys/${user.passkey.credIdB64}`, { session: user.session });
  assert.equal(delOnly.status, 409);

  // Add second passkey
  const cRes = await req(env, "POST", "/api/auth/challenge", { body: { kind: "add-passkey" }, session: user.session });
  assert.equal(cRes.status, 200);
  const c = await cRes.json();
  assert.deepEqual(c.excludeCredentials, [user.passkey.credIdB64]);

  const pk2 = await makePasskey();
  const reg2 = await buildRegistration(pk2, c.challenge);
  const addRes = await req(env, "POST", "/api/me/passkeys", {
    session: user.session,
    body: { challengeId: c.challengeId, response: reg2, label: "Tablet", wrappedVault: "wrapped-v2" },
  });
  assert.equal(addRes.status, 201);

  // List passkeys
  const listRes = await req(env, "GET", "/api/me/passkeys", { session: user.session });
  assert.equal(listRes.status, 200);
  const listed = await listRes.json();
  assert.equal(listed.passkeys.length, 2);
  assert.equal(listed.passkeys[1].label, "Tablet");
  assert.equal(listed.passkeys[1].hasWrappedVault, true);

  // Rewrap recovery vault
  const recRes = await req(env, "PUT", "/api/me/vault-key", { session: user.session, body: { wrapped: "recovery-wrapped" } });
  assert.equal(recRes.status, 204);

  // Now deleting first passkey succeeds
  const delFirst = await req(env, "DELETE", `/api/me/passkeys/${user.passkey.credIdB64}`, { session: user.session });
  assert.equal(delFirst.status, 204);
});

test("Sessions: list, rotate, revoke individual device, and expired cleanup", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env);

  // Second login creates a second session
  const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" } })).json();
  const assertion = await buildAssertion(user.passkey, c.challenge, { signCount: 2 });
  const lRes = await req(env, "POST", "/api/auth/login", {
    body: { challengeId: c.challengeId, credentialId: user.passkey.credIdB64, response: assertion, deviceName: "Tablet" },
  });
  const second = await lRes.json();

  const list = await (await req(env, "GET", "/api/me/sessions", { session: user.session })).json();
  assert.equal(list.sessions.length, 2);
  const other = list.sessions.find((s) => !s.current);
  assert.ok(other);

  // Revoke other session
  const revRes = await req(env, "DELETE", `/api/me/sessions/${other.id}`, { session: user.session });
  assert.equal(revRes.status, 204);

  // Revoked session is now 401
  const checkRevoked = await req(env, "GET", "/api/me", { session: second.session });
  assert.equal(checkRevoked.status, 401);

  // Rotate current session
  const rotRes = await req(env, "POST", "/api/me/session/rotate", { session: user.session });
  assert.equal(rotRes.status, 200);
  const rotated = await rotRes.json();
  assert.notEqual(rotated.session, user.session);
  assert.equal((await req(env, "GET", "/api/me", { session: user.session })).status, 401);
  assert.equal((await req(env, "GET", "/api/me", { session: rotated.session })).status, 200);

  // Expired session is rejected and removed
  sqlite.prepare("UPDATE sessions SET expires_at = 1").run();
  assert.equal((await req(env, "GET", "/api/me", { session: rotated.session })).status, 401);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
});

test("Account deletion cleans up all related D1 tables atomically", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");

  // u1 creates share, vault, handle, invite, friend with u2, group owned by u1, joins group owned by u2, and DMs
  await req(env, "PUT", "/api/me/vault", { body: new Uint8Array([1, 2, 3]), session: u1.session, headers: { "x-tempo-rev": "0" } });
  await req(env, "PUT", "/api/handles/me", { body: { handle: "alice_1", displayName: "Alice" }, session: u1.session });
  const s1 = await (await req(env, "POST", "/api/t", { body: new Uint8Array([9, 9]), session: u1.session })).json();
  const inv = await (await req(env, "POST", "/api/friends/invite", { session: u1.session })).json();
  await req(env, "POST", "/api/friends/request", { body: { inviteId: inv.inviteId, payload: "abc" }, session: u2.session });
  const fList = await (await req(env, "GET", "/api/friends", { session: u1.session })).json();
  await req(env, "POST", `/api/friends/accept/${fList.incoming[0].id}`, { session: u1.session });

  const dmThread = u1.accountId < u2.accountId ? `dm:${u1.accountId}:${u2.accountId}` : `dm:${u2.accountId}:${u1.accountId}`;
  await req(env, "POST", `/api/chat/${dmThread}`, { body: { bodyBlob: b64url(new Uint8Array([1, 2, 3])) }, session: u1.session });

  const g1 = await (await req(env, "POST", "/api/groups", { session: u1.session, body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) } })).json();
  const g2 = await (await req(env, "POST", "/api/groups", { session: u2.session, body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) } })).json();
  await req(env, "POST", `/api/groups/${g2.id}/join`, { session: u1.session, body: { entryBlob: b64url(new Uint8Array([3])) } });

  // Delete u1
  const del = await req(env, "DELETE", "/api/me", { session: u1.session });
  assert.equal(del.status, 204);

  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM accounts WHERE id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM vaults WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM handles WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM invites WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM friendships WHERE account_id = ? OR friend_id = ?").get(u1.accountId, u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM group_members WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM messages WHERE thread_id = ? OR sender_id = ?").get(dmThread, u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM shares WHERE account_id = ?").get(u1.accountId).n, 0);
  const s1Row = sqlite.prepare("SELECT deleted_at, owner_hash FROM shares WHERE id = ?").get(s1.id);
  assert.ok(s1Row.deleted_at > 0);
  assert.equal(s1Row.owner_hash, "");
  const g1Row = sqlite.prepare("SELECT deleted_at, owner_id FROM groups WHERE id = ?").get(g1.id);
  assert.ok(g1Row.deleted_at > 0);
  assert.equal(g1Row.owner_id, "");
  // g2 rev bumped when u1 left via deletion
  assert.equal(sqlite.prepare("SELECT rev FROM groups WHERE id = ?").get(g2.id).rev, 3);
});

test("Friends and group permissions enforce ownership and membership", async () => {
  const { env } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");
  const u3 = await registerUser(env, "198.51.100.3");

  const g = await (await req(env, "POST", "/api/groups", { session: u1.session, body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) } })).json();
  await req(env, "POST", `/api/groups/${g.id}/join`, { session: u2.session, body: { entryBlob: b64url(new Uint8Array([3])) } });

  // Non-member u3 cannot read or post chat
  assert.equal((await req(env, "GET", `/api/chat/${g.id}`, { session: u3.session })).status, 403);
  assert.equal((await req(env, "POST", `/api/chat/${g.id}`, { session: u3.session, body: { bodyBlob: b64url(new Uint8Array([1])) } })).status, 403);

  // Member u2 cannot delete group or remove owner
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}`, { session: u2.session })).status, 403);
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}/members/${u1.accountId}`, { session: u2.session })).status, 403);

  // Owner u1 can remove u2
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}/members/${u2.accountId}`, { session: u1.session })).status, 204);
  assert.equal((await req(env, "GET", `/api/chat/${g.id}`, { session: u2.session })).status, 403);
});

test("DM chat accepts the web client's percent-encoded thread id", async () => {
  const { env } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");

  const inv = await (await req(env, "POST", "/api/friends/invite", { session: u1.session })).json();
  await req(env, "POST", "/api/friends/request", { body: { inviteId: inv.inviteId, payload: "abc" }, session: u2.session });
  const fList = await (await req(env, "GET", "/api/friends", { session: u1.session })).json();
  await req(env, "POST", `/api/friends/accept/${fList.incoming[0].id}`, { session: u1.session });

  const dmThread = u1.accountId < u2.accountId ? `dm:${u1.accountId}:${u2.accountId}` : `dm:${u2.accountId}:${u1.accountId}`;
  // Web sends encodeURIComponent(threadId); Android sends colons raw. Both
  // must authorise and address the same stored thread.
  const encoded = encodeURIComponent(dmThread);
  const posted = await req(env, "POST", `/api/chat/${encoded}`, {
    body: { bodyBlob: b64url(new Uint8Array([1, 2, 3])) },
    session: u1.session,
  });
  assert.equal(posted.status, 201);
  const fetched = await req(env, "GET", `/api/chat/${encoded}`, { session: u2.session });
  assert.equal(fetched.status, 200);
  assert.equal((await fetched.json()).messages.length, 1);
  const fetchedRaw = await req(env, "GET", `/api/chat/${dmThread}`, { session: u2.session });
  assert.equal(fetchedRaw.status, 200);
  assert.equal((await fetchedRaw.json()).messages.length, 1);
});

test("Rate limiting returns 429 with Retry-After", async () => {
  const { env } = makeEnv();
  for (let i = 0; i < 20; i++) {
    const r = await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.5" });
    assert.equal(r.status, 200);
  }
  const blocked = await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.5" });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) >= 1);
});

test("Single-use challenges cannot be replayed and mutating endpoints are rate-limited", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.10");

  // Challenge replay must fail
  const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.10" })).json();
  const a1 = await buildAssertion(user.passkey, c.challenge, { signCount: 2 });
  assert.equal((await req(env, "POST", "/api/auth/login", { body: { challengeId: c.challengeId, credentialId: user.passkey.credIdB64, response: a1 }, ip: "203.0.113.10" })).status, 200);
  const a2 = await buildAssertion(user.passkey, c.challenge, { signCount: 3 });
  assert.equal((await req(env, "POST", "/api/auth/login", { body: { challengeId: c.challengeId, credentialId: user.passkey.credIdB64, response: a2 }, ip: "203.0.113.10" })).status, 400);

  // Vault PUT rate limit (60 per 10 min)
  for (let i = 0; i < 60; i++) {
    const r = await req(env, "PUT", "/api/me/vault", {
      body: new Uint8Array([1, 2, 3]),
      session: user.session,
      headers: { "x-tempo-rev": String(i) },
      ip: "203.0.113.10",
    });
    assert.equal(r.status, 200);
  }
  const vaultLimited = await req(env, "PUT", "/api/me/vault", {
    body: new Uint8Array([1, 2, 3]),
    session: user.session,
    headers: { "x-tempo-rev": "60" },
    ip: "203.0.113.10",
  });
  assert.equal(vaultLimited.status, 429);

  // Share PUT rate limit (60 per 10 min per IP)
  const created = await (await req(env, "POST", "/api/t", { body: new Uint8Array([1, 2]), ip: "203.0.113.11" })).json();
  for (let i = 0; i < 60; i++) {
    const r = await req(env, "PUT", `/api/t/${created.id}`, {
      body: new Uint8Array([1, 2, i & 0xff]),
      headers: { authorization: `Bearer ${created.ownerToken}` },
      ip: "203.0.113.11",
    });
    assert.equal(r.status, 200);
  }
  const shareLimited = await req(env, "PUT", `/api/t/${created.id}`, {
    body: new Uint8Array([9, 9]),
    headers: { authorization: `Bearer ${created.ownerToken}` },
    ip: "203.0.113.11",
  });
  assert.equal(shareLimited.status, 429);

  // Public share GET rate limit (120 per min per IP)
  for (let i = 0; i < 120; i++) {
    const r = await req(env, "GET", `/api/t/${created.id}`, { ip: "203.0.113.12" });
    assert.equal(r.status, 200);
  }
  assert.equal((await req(env, "GET", `/api/t/${created.id}`, { ip: "203.0.113.12" })).status, 429);

  // Authenticated GET /api/friends rate limit (60 per min)
  for (let i = 0; i < 60; i++) {
    const r = await req(env, "GET", "/api/friends", { session: user.session, ip: "203.0.113.13" });
    assert.equal(r.status, 200);
  }
  assert.equal((await req(env, "GET", "/api/friends", { session: user.session, ip: "203.0.113.13" })).status, 429);
});

test("Short friend handle preview /@handle renders escaped HTML, 404s when missing, and rate-limits", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.20");
  await req(env, "PUT", "/api/handles/me", {
    body: { handle: "alice_1", displayName: "Alice <script>alert(1)</script>" },
    session: user.session,
    ip: "203.0.113.20",
  });

  const ok = await req(env, "GET", "/@Alice_1", { ip: "203.0.113.21" });
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.ok(html.includes("Alice &lt;script&gt;alert(1)&lt;/script&gt; is<br><span>on Tempo</span>"));
  assert.ok(html.includes('href="tempo://add/@alice_1"'));
  assert.ok(html.includes('href="https://xdan.cc/tempo/releases/"'));
  assert.ok(!html.includes("<script>alert(1)</script>"));

  const missing = await req(env, "GET", "/@nobody_here", { ip: "203.0.113.21" });
  assert.equal(missing.status, 404);

  for (let i = 2; i < 60; i++) {
    assert.equal((await req(env, "GET", "/@alice_1", { ip: "203.0.113.21" })).status, 200);
  }
  assert.equal((await req(env, "GET", "/@alice_1", { ip: "203.0.113.21" })).status, 429);
});

test("HttpOnly cookie auth sets __Host-tempo-session, enforces Origin on mutations, rotates, and clears on sign-out", async () => {
  const { env } = makeEnv();
  const pk = await makePasskey();
  const cRes = await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip: "203.0.113.30" });
  const c = await cRes.json();
  const reg = await buildRegistration(pk, c.challenge);

  const rRes = await req(env, "POST", "/api/auth/register", {
    body: { challengeId: c.challengeId, response: reg, label: "Safari", deviceName: "iPhone · Safari" },
    headers: { "x-tempo-auth-mode": "cookie", origin: ORIGIN },
    ip: "203.0.113.30",
  });
  assert.equal(rRes.status, 201);
  const rJson = await rRes.json();
  assert.equal(rJson.cookieSession, true);
  assert.equal(rJson.session, undefined);
  const setCookie = rRes.headers.get("set-cookie");
  assert.ok(setCookie && setCookie.includes("__Host-tempo-session=") && setCookie.includes("HttpOnly") && setCookie.includes("SameSite=Strict"));
  const cookiePair = setCookie.split(";")[0];

  // GET works with cookie
  const meRes = await req(env, "GET", "/api/me", { headers: { cookie: cookiePair }, ip: "203.0.113.30" });
  assert.equal(meRes.status, 200);

  // Mutation without matching Origin fails 403
  const csrfBad = await req(env, "PUT", "/api/me/profile", {
    body: new Uint8Array([1, 2, 3]),
    headers: { cookie: cookiePair, origin: "https://evil.example" },
    ip: "203.0.113.30",
  });
  assert.equal(csrfBad.status, 403);

  // Mutation with matching Origin succeeds
  const csrfOk = await req(env, "PUT", "/api/me/profile", {
    body: new Uint8Array([1, 2, 3]),
    headers: { cookie: cookiePair, origin: ORIGIN },
    ip: "203.0.113.30",
  });
  assert.equal(csrfOk.status, 204);

  // Rotate cookie session
  const rotRes = await req(env, "POST", "/api/me/session/rotate", {
    body: {},
    headers: { cookie: cookiePair, origin: ORIGIN },
    ip: "203.0.113.30",
  });
  assert.equal(rotRes.status, 200);
  const rotJson = await rotRes.json();
  assert.equal(rotJson.cookieSession, true);
  const newCookiePair = rotRes.headers.get("set-cookie").split(";")[0];
  assert.notEqual(newCookiePair, cookiePair);
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: cookiePair }, ip: "203.0.113.30" })).status, 401);
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: newCookiePair }, ip: "203.0.113.30" })).status, 200);

  // Sign out clears cookie
  const outRes = await req(env, "DELETE", "/api/me/session", {
    headers: { cookie: newCookiePair, origin: ORIGIN },
    ip: "203.0.113.30",
  });
  assert.equal(outRes.status, 204);
  assert.ok(outRes.headers.get("set-cookie").includes("Max-Age=0"));
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: newCookiePair }, ip: "203.0.113.30" })).status, 401);
});

test("ASSETS routing serves SPA for browser navigation and keeps handle preview for crawlers", async () => {
  const { env } = makeEnv();
  const assetCalls = [];
  env.ASSETS = {
    async fetch(request) {
      assetCalls.push(new URL(request.url).pathname);
      return new Response("SPA", { status: 200, headers: { "content-type": "text/html" } });
    },
  };
  const spaNav = await worker.fetch(new Request("https://tempo.xdan.cc/@alice_1", {
    headers: { accept: "text/html,application/xhtml+xml", "user-agent": "Mozilla/5.0" },
  }), env);
  assert.equal(await spaNav.text(), "SPA");
  assert.deepEqual(assetCalls, ["/@alice_1"]);

  const botReq = await worker.fetch(new Request("https://tempo.xdan.cc/@alice_1", {
    headers: { accept: "text/html", "user-agent": "Discordbot/2.0" },
  }), env);
  assert.equal(botReq.status, 404);
  assert.ok((await botReq.text()).includes("Can't find"));
});

test("EXTRA_ORIGINS permits passkeys and cookie-auth mutations from web.tempo.xdan.cc preview while blocking untrusted origins", async () => {
  const previewOrigin = "https://web.tempo.xdan.cc";
  const { env } = makeEnv();
  env.EXTRA_ORIGINS = previewOrigin;
  const pk = await makePasskey();

  const cRes = await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip: "203.0.113.40" });
  const c = await cRes.json();
  const reg = await buildRegistration(pk, c.challenge, { origin: previewOrigin });

  const rRes = await req(env, "POST", "/api/auth/register", {
    body: { challengeId: c.challengeId, response: reg, label: "Preview", deviceName: "Mac · Safari" },
    headers: { "x-tempo-auth-mode": "cookie", origin: previewOrigin },
    ip: "203.0.113.40",
  });
  assert.equal(rRes.status, 201);
  const cookiePair = rRes.headers.get("set-cookie").split(";")[0];

  const previewMutation = await req(env, "PUT", "/api/me/profile", {
    body: new Uint8Array([4, 5, 6]),
    headers: { cookie: cookiePair, origin: previewOrigin },
    ip: "203.0.113.40",
  });
  assert.equal(previewMutation.status, 204);

  const untrustedMutation = await req(env, "PUT", "/api/me/profile", {
    body: new Uint8Array([4, 5, 6]),
    headers: { cookie: cookiePair, origin: "https://untrusted.example" },
    ip: "203.0.113.40",
  });
  assert.equal(untrustedMutation.status, 403);
});
