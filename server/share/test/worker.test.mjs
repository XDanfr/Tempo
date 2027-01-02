import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import worker, { b64url as workerB64url } from "../src/index.js";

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
      if (/\bRETURNING\b/i.test(this.sql)) {
        const results = sqlite.prepare(this.sql).all(...this.params);
        return { results, meta: { changes: results.length } };
      }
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

async function req(env, method, path, { body, session, headers = {}, ip = "198.51.100.1", host = "tempo.xdan.cc" } = {}) {
  const h = new Headers({ "cf-connecting-ip": ip, ...headers });
  if (session) h.set("x-tempo-session", session);
  let payload;
  if (body instanceof Uint8Array) {
    payload = body;
  } else if (body !== undefined) {
    h.set("content-type", "application/json");
    payload = JSON.stringify(body);
  }
  const request = new Request(`https://${host}${path}`, { method, headers: h, body: payload });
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
  // Previous token remains valid within the 60s grace window, and fails once expired
  assert.equal((await req(env, "GET", "/api/me", { session: user.session })).status, 200);
  assert.equal((await req(env, "GET", "/api/me", { session: rotated.session })).status, 200);
  sqlite.prepare("UPDATE sessions SET prev_expires_at = 1").run();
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
  const joinG2 = await req(env, "POST", `/api/groups/${g2.id}/join`, { session: u1.session, body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: g2.inviteToken } });
  assert.equal(joinG2.status, 200);
  // Seed revocation rows both for u1 as a revoked account and for a group owned by u1
  sqlite.prepare("INSERT INTO group_revocations (group_id, account_id, revoked_at) VALUES (?, ?, ?)").run(g1.id, u2.accountId, Date.now());
  sqlite.prepare("INSERT INTO group_revocations (group_id, account_id, revoked_at) VALUES (?, ?, ?)").run(g2.id, u1.accountId, Date.now());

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
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM group_revocations WHERE account_id = ? OR group_id = ?").get(u1.accountId, g1.id).n, 0);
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
  assert.ok(g.inviteToken);
  const joinRes = await req(env, "POST", `/api/groups/${g.id}/join`, { session: u2.session, body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: g.inviteToken } });
  assert.equal(joinRes.status, 200);

  // Non-member u3 cannot read or post chat
  assert.equal((await req(env, "GET", `/api/chat/${g.id}`, { session: u3.session })).status, 403);
  assert.equal((await req(env, "POST", `/api/chat/${g.id}`, { session: u3.session, body: { bodyBlob: b64url(new Uint8Array([1])) } })).status, 403);

  // Member u2 cannot delete group or remove owner
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}`, { session: u2.session })).status, 403);
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}/members/${u1.accountId}`, { session: u2.session })).status, 403);

  // Owner u1 can remove u2
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}/members/${u2.accountId}`, { session: u1.session })).status, 204);
  assert.equal((await req(env, "GET", `/api/chat/${g.id}`, { session: u2.session })).status, 403);

  // Removed member u2 cannot unilaterally rejoin and remains blocked from chat
  assert.equal((await req(env, "POST", `/api/groups/${g.id}/join`, { session: u2.session, body: { entryBlob: b64url(new Uint8Array([3])) } })).status, 403);
  assert.equal((await req(env, "GET", `/api/chat/${g.id}`, { session: u2.session })).status, 403);
  assert.equal((await req(env, "POST", `/api/chat/${g.id}`, { session: u2.session, body: { bodyBlob: b64url(new Uint8Array([1])) } })).status, 403);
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
  const { env, sqlite } = makeEnv();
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
  // Previous cookie works within the 60s grace window and fails once the window expires
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: cookiePair }, ip: "203.0.113.30" })).status, 200);
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: newCookiePair }, ip: "203.0.113.30" })).status, 200);
  sqlite.prepare("UPDATE sessions SET prev_expires_at = 1").run();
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

// ---- X25519 identity keys + key wraps (migration 0003) ----

const identityKey = (n) => b64url(Buffer.alloc(32, n));
const sealedBlob = (n, bytes = 80) => "x1." + b64url(Buffer.alloc(bytes, n));

async function publishIdentity(env, user, key) {
  return req(env, "PUT", "/api/me/identity", { session: user.session, body: { publicKey: key } });
}

async function setHandle(env, user, handle, displayName) {
  const res = await req(env, "PUT", "/api/handles/me", { session: user.session, body: { handle, displayName } });
  assert.equal(res.status, 200);
}

async function befriendByHandle(env, from, to, toHandle) {
  const res = await req(env, "POST", "/api/friends/request", { session: from.session, body: { handle: toHandle } });
  assert.equal(res.status, 201);
  const list = await (await req(env, "GET", "/api/friends", { session: to.session })).json();
  const incoming = list.incoming.find((r) => r.accountId === from.accountId);
  assert.ok(incoming);
  const accept = await req(env, "POST", `/api/friends/accept/${incoming.id}`, { session: to.session });
  assert.equal(accept.status, 200);
}

async function makeGroup(env, owner, joiners = []) {
  const g = await (await req(env, "POST", "/api/groups", {
    session: owner.session,
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  })).json();
  for (const joiner of joiners) {
    const res = await req(env, "POST", `/api/groups/${g.id}/join`, {
      session: joiner.session,
      body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: g.inviteToken },
    });
    assert.equal(res.status, 200);
  }
  return g;
}

async function postWraps(env, user, wraps) {
  const res = await req(env, "POST", "/api/key-wraps", { session: user.session, body: { wraps } });
  assert.equal(res.status, 200);
  return (await res.json()).results;
}

test("Identity publish is first-write-wins: idempotent same key, 409 on a different key, bad keys rejected", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env);
  const key = identityKey(7);

  assert.equal((await req(env, "PUT", "/api/me/identity", { body: { publicKey: key } })).status, 401);

  const badKeys = [
    undefined, null, 123, "", key.slice(0, 42), key + "A", key.slice(0, 42) + "=",
    key.slice(0, 42) + "!", key.slice(0, 42) + "B", // non-canonical final char
  ];
  for (const publicKey of badKeys) {
    const res = await req(env, "PUT", "/api/me/identity", { session: user.session, body: { publicKey } });
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(publicKey)}`);
  }
  assert.equal(sqlite.prepare("SELECT identity_pub FROM accounts WHERE id = ?").get(user.accountId).identity_pub, null);

  // Before publishing, /me reports identityPub: null (old clients ignore it).
  const before = await (await req(env, "GET", "/api/me", { session: user.session })).json();
  assert.equal(before.identityPub, null);

  assert.equal((await publishIdentity(env, user, key)).status, 204);
  const after = await (await req(env, "GET", "/api/me", { session: user.session })).json();
  assert.equal(after.identityPub, key);
  assert.ok(sqlite.prepare("SELECT identity_updated_at FROM accounts WHERE id = ?").get(user.accountId).identity_updated_at > 0);

  // Same key again: 204 and the original publish timestamp is untouched.
  sqlite.prepare("UPDATE accounts SET identity_updated_at = 12345 WHERE id = ?").run(user.accountId);
  assert.equal((await publishIdentity(env, user, key)).status, 204);
  assert.equal(sqlite.prepare("SELECT identity_updated_at FROM accounts WHERE id = ?").get(user.accountId).identity_updated_at, 12345);

  // A different key: 409, stored key unchanged.
  assert.equal((await publishIdentity(env, user, identityKey(8))).status, 409);
  const final = await (await req(env, "GET", "/api/me", { session: user.session })).json();
  assert.equal(final.identityPub, key);
});

test("identityPub is exposed on handle lookup, friends, incoming requests and group members (with handle/displayName)", async () => {
  const { env } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");
  const u3 = await registerUser(env, "198.51.100.3");
  await setHandle(env, u1, "alice_1", "Alice");
  await setHandle(env, u2, "bob_1", "Bob");
  await publishIdentity(env, u1, identityKey(1));
  await publishIdentity(env, u2, identityKey(2));
  // u3 publishes nothing and has no handle: fields must come back null.

  const lookup = await (await req(env, "GET", "/api/handles/bob_1", { session: u1.session })).json();
  assert.equal(lookup.accountId, u2.accountId);
  assert.equal(lookup.identityPub, identityKey(2));
  assert.equal(lookup.isFriend, false);

  const payload = sealedBlob(9);
  const sent = await req(env, "POST", "/api/friends/request", {
    session: u1.session,
    body: { handle: "bob_1", payload },
  });
  assert.equal(sent.status, 201);

  const u2View = await (await req(env, "GET", "/api/friends", { session: u2.session })).json();
  assert.equal(u2View.incoming.length, 1);
  assert.equal(u2View.incoming[0].identityPub, identityKey(1));
  assert.equal(u2View.incoming[0].payload, payload);
  assert.equal(u2View.incoming[0].handle, "alice_1");

  await req(env, "POST", `/api/friends/accept/${u2View.incoming[0].id}`, { session: u2.session });
  const u1Friends = await (await req(env, "GET", "/api/friends", { session: u1.session })).json();
  assert.equal(u1Friends.friends.length, 1);
  assert.equal(u1Friends.friends[0].identityPub, identityKey(2));
  assert.equal(u1Friends.friends[0].handle, "bob_1");
  assert.equal(u1Friends.friends[0].displayName, "Bob");

  const g = await makeGroup(env, u1, [u2, u3]);
  const groups = await (await req(env, "GET", "/api/groups", { session: u1.session })).json();
  const members = Object.fromEntries(groups.groups.find((x) => x.id === g.id).members.map((m) => [m.accountId, m]));
  assert.equal(members[u1.accountId].identityPub, identityKey(1));
  assert.equal(members[u1.accountId].handle, "alice_1");
  assert.equal(members[u1.accountId].displayName, "Alice");
  assert.equal(members[u2.accountId].identityPub, identityKey(2));
  assert.equal(members[u2.accountId].handle, "bob_1");
  assert.equal(members[u2.accountId].displayName, "Bob");
  assert.equal(members[u3.accountId].identityPub, null);
  assert.equal(members[u3.accountId].handle, null);
  assert.equal(members[u3.accountId].displayName, null);
  assert.ok(members[u3.accountId].entryBlob);
});

test("Handle friend request payload is stored, refreshed in place on re-send, and absent payload stays '' (0.8.1 shape)", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");
  const u3 = await registerUser(env, "198.51.100.3");
  await setHandle(env, u2, "bob_1", "Bob");
  const requestRow = (from, to) =>
    sqlite.prepare("SELECT id, payload, created_at FROM friend_requests WHERE from_account = ? AND to_account = ?").get(from, to);

  // 0.8.1 shape: no payload field at all.
  assert.equal((await req(env, "POST", "/api/friends/request", { session: u1.session, body: { handle: "bob_1" } })).status, 201);
  const first = requestRow(u1.accountId, u2.accountId);
  assert.equal(first.payload, "");

  // Re-send with a sealed payload (recipient has since published a key):
  // payload refreshes, id/created_at are preserved.
  sqlite.prepare("UPDATE friend_requests SET created_at = 111 WHERE id = ?").run(first.id);
  const payload = sealedBlob(5);
  assert.equal((await req(env, "POST", "/api/friends/request", {
    session: u1.session, body: { handle: "bob_1", payload },
  })).status, 201);
  const refreshed = requestRow(u1.accountId, u2.accountId);
  assert.equal(refreshed.id, first.id);
  assert.equal(refreshed.created_at, 111);
  assert.equal(refreshed.payload, payload);

  // Invalid payloads are rejected and leave the stored payload alone.
  for (const bad of ["legacy-blob", "", "x1.!!!", "x1." + "A".repeat(300), 123, null]) {
    const res = await req(env, "POST", "/api/friends/request", {
      session: u1.session, body: { handle: "bob_1", payload: bad },
    });
    assert.equal(res.status, 400, `expected 400 for payload ${JSON.stringify(bad)}`);
  }
  assert.equal(requestRow(u1.accountId, u2.accountId).payload, payload);

  // Another 0.8.1-shaped request from someone else still stores ''.
  assert.equal((await req(env, "POST", "/api/friends/request", { session: u3.session, body: { handle: "bob_1" } })).status, 201);
  assert.equal(requestRow(u3.accountId, u2.accountId).payload, "");

  // Invite branch: re-sending refreshes the payload without clobbering id/created_at either.
  const inv = await (await req(env, "POST", "/api/friends/invite", { session: u1.session })).json();
  assert.equal((await req(env, "POST", "/api/friends/request", {
    session: u3.session, body: { inviteId: inv.inviteId, payload: "legacy-one" },
  })).status, 201);
  const inviteFirst = requestRow(u3.accountId, u1.accountId);
  sqlite.prepare("UPDATE friend_requests SET created_at = 222 WHERE id = ?").run(inviteFirst.id);
  assert.equal((await req(env, "POST", "/api/friends/request", {
    session: u3.session, body: { inviteId: inv.inviteId, payload: "legacy-two" },
  })).status, 201);
  const inviteRefreshed = requestRow(u3.accountId, u1.accountId);
  assert.equal(inviteRefreshed.id, inviteFirst.id);
  assert.equal(inviteRefreshed.created_at, 222);
  assert.equal(inviteRefreshed.payload, "legacy-two");
});

test("Key wraps: authorisation per relationship, validation, upsert uniqueness, recipient-only ack", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");
  const u3 = await registerUser(env, "198.51.100.3");
  await setHandle(env, u2, "bob_1", "Bob");
  await befriendByHandle(env, u1, u2, "bob_1");
  const g = await makeGroup(env, u1, [u2]); // u3 is neither friend nor member

  assert.equal((await req(env, "POST", "/api/key-wraps", { body: { wraps: [] } })).status, 401);
  assert.equal((await req(env, "GET", "/api/key-wraps")).status, 401);
  assert.equal((await req(env, "DELETE", "/api/key-wraps/whatever")).status, 401);

  // Malformed batches are rejected wholesale.
  for (const wraps of [undefined, "nope", [], Array.from({ length: 51 }, () => ({}))]) {
    const res = await req(env, "POST", "/api/key-wraps", { session: u1.session, body: { wraps } });
    assert.equal(res.status, 400);
  }

  const results = await postWraps(env, u1, [
    { toAccount: u2.accountId, kind: "profile-key", blob: sealedBlob(1) },
    { toAccount: u3.accountId, kind: "profile-key", blob: sealedBlob(2) },
    { toAccount: u2.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(3) },
    { toAccount: u3.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(4) },
    { toAccount: u2.accountId, kind: "group-key", contextId: b64url(Buffer.alloc(16, 9)), blob: sealedBlob(5) },
    { toAccount: u2.accountId, kind: "vault-key", blob: sealedBlob(6) },
    { toAccount: u2.accountId, kind: "profile-key", blob: "not-sealed" },
    { toAccount: u2.accountId, kind: "profile-key", blob: "x1." + "A".repeat(510) },
    { toAccount: u2.accountId, kind: "profile-key", contextId: g.id, blob: sealedBlob(7) },
    { toAccount: u2.accountId, kind: "group-key", blob: sealedBlob(8) },
    { toAccount: u1.accountId, kind: "profile-key", blob: sealedBlob(9) },
    { toAccount: "nope", kind: "profile-key", blob: sealedBlob(10) },
  ]);
  assert.deepEqual(results.map((r) => r.accepted),
    [true, false, true, false, false, false, false, false, false, false, false, false]);
  assert.deepEqual(results.map((r) => r.error || null),
    [null, "not_friends", null, "not_group_members", "not_group_members", "invalid_kind",
     "invalid_blob", "invalid_blob", "invalid_context", "invalid_context", "invalid_recipient", "invalid_recipient"]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM key_wraps").get().n, 2);

  // A deleted group authorises nothing, even if member rows somehow remain.
  const gDel = await makeGroup(env, u1, [u2]);
  assert.equal((await req(env, "DELETE", `/api/groups/${gDel.id}`, { session: u1.session })).status, 204);
  sqlite.prepare("INSERT INTO group_members (group_id, account_id, entry_blob, joined_at) VALUES (?, ?, X'01', 1)").run(gDel.id, u1.accountId);
  sqlite.prepare("INSERT INTO group_members (group_id, account_id, entry_blob, joined_at) VALUES (?, ?, X'01', 1)").run(gDel.id, u2.accountId);
  const deletedResults = await postWraps(env, u1, [
    { toAccount: u2.accountId, kind: "group-key", contextId: gDel.id, blob: sealedBlob(11) },
  ]);
  assert.equal(deletedResults[0].accepted, false);
  assert.equal(deletedResults[0].error, "not_group_members");

  // Re-depositing the same tuple upserts: one row, same id/created_at, fresh blob + expiry.
  const profileWrap = sqlite.prepare(
    "SELECT id FROM key_wraps WHERE to_account = ? AND from_account = ? AND kind = 'profile-key'"
  ).get(u2.accountId, u1.accountId);
  sqlite.prepare("UPDATE key_wraps SET created_at = 555, expires_at = 999 WHERE id = ?").run(profileWrap.id);
  const freshBlob = sealedBlob(21);
  const again = await postWraps(env, u1, [{ toAccount: u2.accountId, kind: "profile-key", blob: freshBlob }]);
  assert.equal(again[0].accepted, true);
  const rows = sqlite.prepare("SELECT id, blob, created_at, expires_at FROM key_wraps WHERE kind = 'profile-key'").all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, profileWrap.id);
  assert.equal(rows[0].created_at, 555);
  assert.equal(rows[0].blob, freshBlob);
  assert.ok(rows[0].expires_at > Date.now() + 179 * 86_400_000);

  // Recipient collects; sender and strangers see nothing.
  const collected = await (await req(env, "GET", "/api/key-wraps", { session: u2.session })).json();
  assert.equal(collected.wraps.length, 2);
  const profile = collected.wraps.find((w) => w.kind === "profile-key");
  assert.equal(profile.fromAccount, u1.accountId);
  assert.equal(profile.contextId, "");
  assert.equal(profile.blob, freshBlob);
  assert.equal(profile.createdAt, 555);
  const group = collected.wraps.find((w) => w.kind === "group-key");
  assert.equal(group.contextId, g.id);
  assert.equal((await (await req(env, "GET", "/api/key-wraps", { session: u1.session })).json()).wraps.length, 0);
  assert.equal((await (await req(env, "GET", "/api/key-wraps", { session: u3.session })).json()).wraps.length, 0);

  // Ack is recipient-only but always 204.
  assert.equal((await req(env, "DELETE", `/api/key-wraps/${profile.id}`, { session: u1.session })).status, 204);
  assert.equal((await req(env, "DELETE", `/api/key-wraps/${profile.id}`, { session: u3.session })).status, 204);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM key_wraps WHERE id = ?").get(profile.id).n, 1);
  assert.equal((await req(env, "DELETE", `/api/key-wraps/${profile.id}`, { session: u2.session })).status, 204);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM key_wraps WHERE id = ?").get(profile.id).n, 0);
  assert.equal((await req(env, "DELETE", `/api/key-wraps/${profile.id}`, { session: u2.session })).status, 204);
});

test("Key wrap cleanup: expiry cron, unfriend, group leave/member-remove, and account deletion", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.1");
  const u2 = await registerUser(env, "198.51.100.2");
  const u3 = await registerUser(env, "198.51.100.3");
  const u4 = await registerUser(env, "198.51.100.4");
  await setHandle(env, u2, "bob_1", "Bob");
  await befriendByHandle(env, u1, u2, "bob_1");
  const g = await makeGroup(env, u1, [u2, u3]);
  const wrapCount = (where, ...params) =>
    sqlite.prepare(`SELECT COUNT(*) AS n FROM key_wraps WHERE ${where}`).get(...params).n;

  await postWraps(env, u1, [
    { toAccount: u2.accountId, kind: "profile-key", blob: sealedBlob(1) },
    { toAccount: u2.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(2) },
    { toAccount: u3.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(3) },
  ]);
  await postWraps(env, u2, [{ toAccount: u1.accountId, kind: "profile-key", blob: sealedBlob(4) }]);
  await postWraps(env, u3, [{ toAccount: u1.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(5) }]);
  assert.equal(wrapCount("1 = 1"), 5);

  // Expired wraps are invisible to the recipient and removed by the daily cron.
  sqlite.prepare(
    "INSERT INTO key_wraps (id, to_account, from_account, kind, context_id, blob, created_at, expires_at) VALUES (?, ?, ?, 'profile-key', '', ?, 1, 2)"
  ).run(b64url(Buffer.alloc(16, 42)), u2.accountId, u3.accountId, sealedBlob(6));
  const collected = await (await req(env, "GET", "/api/key-wraps", { session: u2.session })).json();
  assert.equal(collected.wraps.length, 2); // profile + group from u1; expired one hidden
  await worker.scheduled({}, env);
  assert.equal(wrapCount("expires_at < ?", Date.now()), 0);
  assert.equal(wrapCount("1 = 1"), 5);

  // Unfriend deletes profile-key wraps both ways, keeps group-key wraps for the shared group.
  assert.equal((await req(env, "POST", `/api/friends/remove/${u2.accountId}`, { session: u1.session })).status, 204);
  assert.equal(wrapCount("kind = 'profile-key'"), 0);
  assert.equal(wrapCount("kind = 'group-key' AND to_account = ?", u2.accountId), 1);

  // Leaving deletes that group's wraps to/from the leaver only.
  assert.equal((await req(env, "POST", `/api/groups/${g.id}/leave`, { session: u3.session })).status, 204);
  assert.equal(wrapCount("to_account = ? OR from_account = ?", u3.accountId, u3.accountId), 0);
  assert.equal(wrapCount("1 = 1"), 1); // u1 -> u2 group wrap remains

  // Owner removing a member deletes that member's wraps for the group.
  assert.equal(
    (await req(env, "POST", `/api/groups/${g.id}/join`, { session: u4.session, body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: g.inviteToken } })).status,
    200,
  );
  await postWraps(env, u1, [{ toAccount: u4.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(7) }]);
  assert.equal(wrapCount("to_account = ?", u4.accountId), 1);
  assert.equal((await req(env, "DELETE", `/api/groups/${g.id}/members/${u4.accountId}`, { session: u1.session })).status, 204);
  assert.equal(wrapCount("to_account = ? OR from_account = ?", u4.accountId, u4.accountId), 0);

  // Account deletion removes wraps to/from the account and for groups it owns,
  // including wraps between other members of an owned group.
  // u3 voluntarily left earlier, so u3 can rejoin with the rotated inviteToken.
  const u1Groups = await (await req(env, "GET", "/api/groups", { session: u1.session })).json();
  const rotatedToken = u1Groups.groups.find((x) => x.id === g.id).inviteToken;
  assert.equal(
    (await req(env, "POST", `/api/groups/${g.id}/join`, { session: u3.session, body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: rotatedToken } })).status,
    200,
  );
  await postWraps(env, u2, [{ toAccount: u3.accountId, kind: "group-key", contextId: g.id, blob: sealedBlob(8) }]);
  assert.equal(wrapCount("1 = 1"), 2); // u1->u2 and u2->u3, both for u1's group
  assert.equal((await req(env, "DELETE", "/api/me", { session: u1.session })).status, 204);
  assert.equal(wrapCount("1 = 1"), 0);
});

test("CBOR decoder rejects truncated arrays/maps, uint64 overflows, truncated strings, deep nesting, and item budget abuse", async () => {
  const { env } = makeEnv();

  const submitAttestation = async (attestationBytes, ipSuffix) => {
    const ip = `203.0.113.${ipSuffix}`;
    const cRes = await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip });
    assert.equal(cRes.status, 200);
    const c = await cRes.json();
    const clientDataJSON = b64url(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c.challenge, origin: ORIGIN })));
    return req(env, "POST", "/api/auth/register", {
      ip,
      body: {
        challengeId: c.challengeId,
        response: { clientDataJSON, attestationObject: b64url(attestationBytes) },
      },
    });
  };

  // 5-byte truncated CBOR array header declaring 2,000,000 items (issue #72 PoC)
  const heapBefore = process.memoryUsage().heapUsed;
  const startedAt = performance.now();
  const largeArrayRes = await submitAttestation(Uint8Array.from([0x9a, 0x00, 0x1e, 0x84, 0x80]), 50);
  const elapsedMs = performance.now() - startedAt;
  const heapDelta = process.memoryUsage().heapUsed - heapBefore;
  assert.equal(largeArrayRes.status, 400);
  const largeArrayErr = (await largeArrayRes.json()).error;
  assert.match(largeArrayErr, /Truncated CBOR array/);
  assert.ok(heapDelta < 2 * 1024 * 1024, `expected small heap delta, got ${heapDelta} bytes`);
  assert.ok(elapsedMs < 1000, `expected prompt rejection, took ${elapsedMs}ms`);

  const malformedCases = [
    // Truncated uint32 map header declaring 2,000,000 entries
    { name: "truncated uint32 map", bytes: Uint8Array.from([0xba, 0x00, 0x1e, 0x84, 0x80]), match: /Truncated CBOR map/ },
    // Truncated uint64 array header (within safe integer range)
    { name: "truncated uint64 array", bytes: Uint8Array.from([0x9b, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1e, 0x84, 0x80]), match: /Truncated CBOR array/ },
    // uint64 array header exceeding Number.MAX_SAFE_INTEGER
    { name: "uint64 overflow array", bytes: Uint8Array.from([0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), match: /CBOR integer overflow/ },
    // uint64 map header exceeding Number.MAX_SAFE_INTEGER
    { name: "uint64 overflow map", bytes: Uint8Array.from([0xbb, 0x00, 0x20, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]), match: /CBOR integer overflow/ },
    // Truncated byte string (declares 65,536 bytes, has 1)
    { name: "truncated byte string", bytes: Uint8Array.from([0x5a, 0x00, 0x01, 0x00, 0x00, 0xaa]), match: /Truncated CBOR input/ },
    // Truncated text string (declares 65,536 bytes, has 1)
    { name: "truncated text string", bytes: Uint8Array.from([0x7a, 0x00, 0x01, 0x00, 0x00, 0x61]), match: /Truncated CBOR input/ },
    // Truncated additional-info length headers (info 24, 25, 26, 27)
    { name: "truncated info 24", bytes: Uint8Array.from([0x18]), match: /Truncated CBOR input/ },
    { name: "truncated info 25", bytes: Uint8Array.from([0x19, 0x00]), match: /Truncated CBOR input/ },
    { name: "truncated info 26", bytes: Uint8Array.from([0x1a, 0x00, 0x01]), match: /Truncated CBOR input/ },
    { name: "truncated info 27", bytes: Uint8Array.from([0x1b, 0x00, 0x01, 0x02, 0x03]), match: /Truncated CBOR input/ },
    // Excessive nesting depth (10 nested 1-element arrays > MAX_CBOR_DEPTH=8)
    { name: "excessive nesting depth", bytes: Uint8Array.from([...Array(10).fill(0x81), 0x00]), match: /CBOR nesting too deep/ },
    // Item budget exhaustion (valid CBOR array of 300 zeros > MAX_CBOR_ITEMS=256)
    { name: "item budget exceeded", bytes: Uint8Array.from([0x99, 0x01, 0x2c, ...Array(300).fill(0x00)]), match: /CBOR item limit exceeded/ },
  ];

  for (let idx = 0; idx < malformedCases.length; idx++) {
    const tc = malformedCases[idx];
    const res = await submitAttestation(tc.bytes, 51 + idx);
    assert.equal(res.status, 400, `expected 400 for ${tc.name}`);
    const err = (await res.json()).error;
    assert.match(err, tc.match, `unexpected error for ${tc.name}: ${err}`);
  }
});

test("WebAuthn endpoints bound payload sizes and reject malformed trailing COSE bytes in authData", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.100");

  // Oversized attestationObject (> 16 KiB) on POST /api/auth/register
  {
    const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip: "203.0.113.101" })).json();
    const clientDataJSON = b64url(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c.challenge, origin: ORIGIN })));
    const res = await req(env, "POST", "/api/auth/register", {
      ip: "203.0.113.101",
      body: {
        challengeId: c.challengeId,
        response: { clientDataJSON, attestationObject: b64url(Buffer.alloc(16 * 1024 + 1, 0x41)) },
      },
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /attestationObject too large/);
  }

  // Oversized clientDataJSON (> 4 KiB) on POST /api/auth/register
  {
    const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip: "203.0.113.102" })).json();
    const res = await req(env, "POST", "/api/auth/register", {
      ip: "203.0.113.102",
      body: {
        challengeId: c.challengeId,
        response: {
          clientDataJSON: b64url(Buffer.alloc(4 * 1024 + 1, 0x41)),
          attestationObject: b64url(Uint8Array.from([0xa0])),
        },
      },
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /clientDataJSON too large/);
  }

  // Malformed CBOR and oversized attestationObject on POST /api/me/passkeys
  {
    const c1 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "add-passkey" }, session: user.session, ip: "203.0.113.103" })).json();
    const clientData1 = b64url(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c1.challenge, origin: ORIGIN })));
    const badCbor = await req(env, "POST", "/api/me/passkeys", {
      session: user.session,
      ip: "203.0.113.103",
      body: {
        challengeId: c1.challengeId,
        response: { clientDataJSON: clientData1, attestationObject: b64url(Uint8Array.from([0x9a, 0x00, 0x1e, 0x84, 0x80])) },
      },
    });
    assert.equal(badCbor.status, 400);
    assert.match((await badCbor.json()).error, /Truncated CBOR array/);

    const c2 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "add-passkey" }, session: user.session, ip: "203.0.113.104" })).json();
    const clientData2 = b64url(Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: c2.challenge, origin: ORIGIN })));
    const tooBig = await req(env, "POST", "/api/me/passkeys", {
      session: user.session,
      ip: "203.0.113.104",
      body: {
        challengeId: c2.challengeId,
        response: { clientDataJSON: clientData2, attestationObject: b64url(Buffer.alloc(16 * 1024 + 1, 0x42)) },
      },
    });
    assert.equal(tooBig.status, 400);
    assert.match((await tooBig.json()).error, /attestationObject too large/);
  }

  // Malformed trailing COSE key bytes in authData when flags & 64 is set during POST /api/auth/login
  {
    const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.105" })).json();
    const rpIdHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tempo.xdan.cc")));
    const maliciousAuthData = Buffer.concat([
      rpIdHash,
      Buffer.from([0x45]), // UP | UV | AT (flags & 64)
      Buffer.from([0, 0, 0, 2]), // signCount
      Buffer.alloc(16, 0), // aaguid
      Buffer.from([0, 16]), // credentialId length = 16
      Buffer.alloc(16, 1), // credentialId
      Buffer.from([0x9a, 0x00, 0x1e, 0x84, 0x80]), // truncated 2,000,000-element CBOR array
    ]);
    const clientDataJSON = b64url(Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: c.challenge, origin: ORIGIN })));
    const res = await req(env, "POST", "/api/auth/login", {
      ip: "203.0.113.105",
      body: {
        challengeId: c.challengeId,
        credentialId: user.passkey.credIdB64,
        response: {
          clientDataJSON,
          authenticatorData: b64url(maliciousAuthData),
          signature: b64url(Buffer.alloc(64, 1)),
        },
      },
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /Truncated CBOR array/);
  }

  // Oversized authenticatorData (> 4 KiB) on POST /api/auth/login
  {
    const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.106" })).json();
    const clientDataJSON = b64url(Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: c.challenge, origin: ORIGIN })));
    const res = await req(env, "POST", "/api/auth/login", {
      ip: "203.0.113.106",
      body: {
        challengeId: c.challengeId,
        credentialId: user.passkey.credIdB64,
        response: {
          clientDataJSON,
          authenticatorData: b64url(Buffer.alloc(4 * 1024 + 1, 0x41)),
          signature: b64url(Buffer.alloc(64, 1)),
        },
      },
    });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /authenticatorData too large/);
  }

  // Valid login and add-passkey flows still succeed after hardening
  const cLogin = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.107" })).json();
  const assertion = await buildAssertion(user.passkey, cLogin.challenge, { signCount: 2 });
  const loginRes = await req(env, "POST", "/api/auth/login", {
    ip: "203.0.113.107",
    body: { challengeId: cLogin.challengeId, credentialId: user.passkey.credIdB64, response: assertion },
  });
  assert.equal(loginRes.status, 200);
});

test("Group revocations block removed members and member removal rotates invite tokens", async () => {
  const { env, sqlite } = makeEnv();
  const owner = await registerUser(env, "198.51.100.1");
  const member = await registerUser(env, "198.51.100.2");
  const leaver = await registerUser(env, "198.51.100.3");
  const newcomer = await registerUser(env, "198.51.100.4");

  const createdRes = await req(env, "POST", "/api/groups", {
    session: owner.session,
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  });
  assert.equal(createdRes.status, 201);
  const created = await createdRes.json();
  assert.ok(created.inviteToken && created.inviteToken.length === 22);

  // Missing or wrong invite tokens are rejected with 403 for non-members.
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: member.session,
      body: { entryBlob: b64url(new Uint8Array([3])) },
    })).status,
    403,
  );
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: member.session,
      body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: "wrong-token-value-1234" },
    })).status,
    403,
  );

  // Valid invite token allows member and leaver to join.
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: member.session,
      body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: created.inviteToken },
    })).status,
    200,
  );
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: leaver.session,
      body: { entryBlob: b64url(new Uint8Array([4])), inviteToken: created.inviteToken },
    })).status,
    200,
  );

  // Member can read and post chat while in group.
  assert.equal(
    (await req(env, "POST", `/api/chat/${created.id}`, {
      session: member.session,
      body: { bodyBlob: b64url(new Uint8Array([9, 8, 7])) },
    })).status,
    201,
  );
  assert.equal((await req(env, "GET", `/api/chat/${created.id}`, { session: member.session })).status, 200);

  // Owner removes member -> revocation recorded and invite_token rotated atomically.
  const kickRes = await req(env, "DELETE", `/api/groups/${created.id}/members/${member.accountId}`, {
    session: owner.session,
  });
  assert.equal(kickRes.status, 204);
  const revRow = sqlite.prepare("SELECT revoked_at FROM group_revocations WHERE group_id = ? AND account_id = ?").get(created.id, member.accountId);
  assert.ok(revRow && revRow.revoked_at > 0);

  const ownerGroups = await (await req(env, "GET", "/api/groups", { session: owner.session })).json();
  const rotatedToken = ownerGroups.groups.find((g) => g.id === created.id).inviteToken;
  assert.ok(rotatedToken && rotatedToken.length === 22);
  assert.notEqual(rotatedToken, created.inviteToken);

  // Removed member is blocked from chat and cannot rejoin (no token, stale token, OR rotated token).
  assert.equal((await req(env, "GET", `/api/chat/${created.id}`, { session: member.session })).status, 403);
  assert.equal(
    (await req(env, "POST", `/api/chat/${created.id}`, {
      session: member.session,
      body: { bodyBlob: b64url(new Uint8Array([1])) },
    })).status,
    403,
  );
  for (const body of [
    { entryBlob: b64url(new Uint8Array([3])) },
    { entryBlob: b64url(new Uint8Array([3])), inviteToken: created.inviteToken },
    { entryBlob: b64url(new Uint8Array([3])), inviteToken: rotatedToken },
  ]) {
    const rejoinRes = await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: member.session,
      body,
    });
    assert.equal(rejoinRes.status, 403);
  }
  assert.equal((await req(env, "GET", `/api/chat/${created.id}`, { session: member.session })).status, 403);
  assert.equal(
    (await req(env, "POST", `/api/chat/${created.id}`, {
      session: member.session,
      body: { bodyBlob: b64url(new Uint8Array([1])) },
    })).status,
    403,
  );

  // Stale invite token is rejected for non-members; rotated token works.
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: newcomer.session,
      body: { entryBlob: b64url(new Uint8Array([5])), inviteToken: created.inviteToken },
    })).status,
    403,
  );
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: newcomer.session,
      body: { entryBlob: b64url(new Uint8Array([5])), inviteToken: rotatedToken },
    })).status,
    200,
  );

  // Voluntary leave does NOT add a revocation row and allows rejoining with the valid invite token.
  assert.equal((await req(env, "POST", `/api/groups/${created.id}/leave`, { session: leaver.session })).status, 204);
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS n FROM group_revocations WHERE group_id = ? AND account_id = ?").get(created.id, leaver.accountId).n,
    0,
  );
  assert.equal(
    (await req(env, "POST", `/api/groups/${created.id}/join`, {
      session: leaver.session,
      body: { entryBlob: b64url(new Uint8Array([4])), inviteToken: rotatedToken },
    })).status,
    200,
  );

  // Deleting the group cleans up group_revocations rows and clears invite_token.
  assert.equal((await req(env, "DELETE", `/api/groups/${created.id}`, { session: owner.session })).status, 204);
  assert.equal(
    sqlite.prepare("SELECT COUNT(*) AS n FROM group_revocations WHERE group_id = ?").get(created.id).n,
    0,
  );
  assert.equal(
    sqlite.prepare("SELECT invite_token FROM groups WHERE id = ?").get(created.id).invite_token,
    null,
  );
});

test("Legacy groups without invite_token are lazily backfilled on GET /api/groups and migration 0004 applies cleanly", async () => {
  // Verify migrations 0001..0004 apply cleanly in sequence.
  const migDb = new DatabaseSync(":memory:");
  const migrationsDir = path.resolve(import.meta.dirname, "../migrations");
  for (const file of fs.readdirSync(migrationsDir).sort()) {
    if (!file.endsWith(".sql")) continue;
    migDb.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const env = { DB: createD1(migDb), ANDROID_CERT_FINGERPRINTS: "", QA_CERT_FINGERPRINTS: "" };
  const owner = await registerUser(env, "198.51.100.11");
  const friend = await registerUser(env, "198.51.100.12");

  // Simulate a pre-migration group with invite_token = NULL.
  const legacyGroupId = b64url(Buffer.alloc(16, 77));
  migDb.prepare("INSERT INTO groups (id, owner_id, name_blob, rev, created_at, invite_token) VALUES (?, ?, ?, 1, ?, NULL)").run(
    legacyGroupId, owner.accountId, new Uint8Array([1, 2]), Date.now(),
  );
  migDb.prepare("INSERT INTO group_members (group_id, account_id, entry_blob, joined_at) VALUES (?, ?, ?, ?)").run(
    legacyGroupId, owner.accountId, new Uint8Array([3, 4]), Date.now(),
  );

  // Before backfill, joining without a token is rejected with 403.
  assert.equal(
    (await req(env, "POST", `/api/groups/${legacyGroupId}/join`, {
      session: friend.session,
      body: { entryBlob: b64url(new Uint8Array([5])) },
    })).status,
    403,
  );

  // Owner listing groups lazily backfills invite_token.
  const list1 = await (await req(env, "GET", "/api/groups", { session: owner.session })).json();
  const backfilled = list1.groups.find((g) => g.id === legacyGroupId).inviteToken;
  assert.ok(backfilled && backfilled.length === 22);

  // Subsequent GET returns the same persisted token.
  const list2 = await (await req(env, "GET", "/api/groups", { session: owner.session })).json();
  assert.equal(list2.groups.find((g) => g.id === legacyGroupId).inviteToken, backfilled);

  // Friend can now join using the backfilled inviteToken.
  assert.equal(
    (await req(env, "POST", `/api/groups/${legacyGroupId}/join`, {
      session: friend.session,
      body: { entryBlob: b64url(new Uint8Array([5])), inviteToken: backfilled },
    })).status,
    200,
  );
});

test("PUT /api/me/vault-key enforces createOnly on recovery_vault while preserving regeneration overwrite", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env, "203.0.113.120");

  // Initial write with createOnly: true succeeds when recovery_vault is NULL.
  const first = await req(env, "PUT", "/api/me/vault-key", {
    session: user.session,
    body: { wrapped: "initial-recovery-vault", createOnly: true },
  });
  assert.equal(first.status, 204);
  assert.equal(
    sqlite.prepare("SELECT recovery_vault FROM accounts WHERE id = ?").get(user.accountId).recovery_vault,
    "initial-recovery-vault",
  );

  // Subsequent createOnly: true write must return 409 and leave existing recovery_vault intact.
  const conflict = await req(env, "PUT", "/api/me/vault-key", {
    session: user.session,
    body: { wrapped: "attacker-recovery-vault", createOnly: true },
  });
  assert.equal(conflict.status, 409);
  assert.equal(
    sqlite.prepare("SELECT recovery_vault FROM accounts WHERE id = ?").get(user.accountId).recovery_vault,
    "initial-recovery-vault",
  );

  // Regeneration omits createOnly and overwrites with 204.
  const regen = await req(env, "PUT", "/api/me/vault-key", {
    session: user.session,
    body: { wrapped: "regenerated-recovery-vault" },
  });
  assert.equal(regen.status, 204);
  assert.equal(
    sqlite.prepare("SELECT recovery_vault FROM accounts WHERE id = ?").get(user.accountId).recovery_vault,
    "regenerated-recovery-vault",
  );

  // Explicit createOnly: false also preserves overwrite behavior.
  const explicitFalse = await req(env, "PUT", "/api/me/vault-key", {
    session: user.session,
    body: { wrapped: "regenerated-recovery-vault-2", createOnly: false },
  });
  assert.equal(explicitFalse.status, 204);
  assert.equal(
    sqlite.prepare("SELECT recovery_vault FROM accounts WHERE id = ?").get(user.accountId).recovery_vault,
    "regenerated-recovery-vault-2",
  );
});

test("Session rotation grace window handles concurrent cookie rotation for 60s and revokes immediately on sign-out or revocation", async () => {
  const { env, sqlite } = makeEnv();
  const pk = await makePasskey();
  const cRes = await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip: "203.0.113.130" });
  const c = await cRes.json();
  const reg = await buildRegistration(pk, c.challenge);

  const rRes = await req(env, "POST", "/api/auth/register", {
    body: { challengeId: c.challengeId, response: reg, label: "Chrome", deviceName: "Mac · Chrome" },
    headers: { "x-tempo-auth-mode": "cookie", origin: ORIGIN },
    ip: "203.0.113.130",
  });
  assert.equal(rRes.status, 201);
  const oldCookie = rRes.headers.get("set-cookie").split(";")[0];

  // Tab A rotates the session cookie.
  const beforeRotate = Date.now();
  const rotA = await req(env, "POST", "/api/me/session/rotate", {
    body: {},
    headers: { cookie: oldCookie, origin: ORIGIN },
    ip: "203.0.113.130",
  });
  assert.equal(rotA.status, 200);
  const newCookie = rotA.headers.get("set-cookie").split(";")[0];
  assert.notEqual(newCookie, oldCookie);

  const rowAfterRotA = sqlite.prepare("SELECT token_hash, prev_token_hash, prev_expires_at FROM sessions").get();
  assert.ok(rowAfterRotA.prev_token_hash);
  assert.ok(rowAfterRotA.prev_expires_at >= beforeRotate + 59_000);
  assert.ok(rowAfterRotA.prev_expires_at <= beforeRotate + 65_000);

  // Tab B sends a concurrent rotate with the previous cookie within 60s:
  // must return 200 without re-rotating or setting a new cookie.
  const rotB = await req(env, "POST", "/api/me/session/rotate", {
    body: {},
    headers: { cookie: oldCookie, origin: ORIGIN },
    ip: "203.0.113.130",
  });
  assert.equal(rotB.status, 200);
  assert.equal(rotB.headers.get("set-cookie"), null);
  const rotBJson = await rotB.json();
  assert.equal(rotBJson.cookieSession, true);
  assert.equal(rotBJson.rotated, false);

  // Verify token_hash was NOT rotated a second time.
  const rowAfterRotB = sqlite.prepare("SELECT token_hash, prev_token_hash FROM sessions").get();
  assert.equal(rowAfterRotB.token_hash, rowAfterRotA.token_hash);
  assert.equal(rowAfterRotB.prev_token_hash, rowAfterRotA.prev_token_hash);

  // Both old (within 60s) and new cookies work for API calls.
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: oldCookie }, ip: "203.0.113.130" })).status, 200);
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: newCookie }, ip: "203.0.113.130" })).status, 200);

  // Explicit sign-out immediately invalidates BOTH current and previous tokens.
  const outRes = await req(env, "DELETE", "/api/me/session", {
    headers: { cookie: newCookie, origin: ORIGIN },
    ip: "203.0.113.130",
  });
  assert.equal(outRes.status, 204);
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: newCookie }, ip: "203.0.113.130" })).status, 401);
  assert.equal((await req(env, "GET", "/api/me", { headers: { cookie: oldCookie }, ip: "203.0.113.130" })).status, 401);

  // Session revocation via DELETE /api/me/sessions/:id also immediately invalidates both tokens.
  const c2 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.130" })).json();
  const l1 = await (await req(env, "POST", "/api/auth/login", {
    body: { challengeId: c2.challengeId, credentialId: pk.credIdB64, response: await buildAssertion(pk, c2.challenge, { signCount: 2 }), deviceName: "Device 1" },
    ip: "203.0.113.130",
  })).json();
  const c3 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.130" })).json();
  const l2 = await (await req(env, "POST", "/api/auth/login", {
    body: { challengeId: c3.challengeId, credentialId: pk.credIdB64, response: await buildAssertion(pk, c3.challenge, { signCount: 3 }), deviceName: "Device 2" },
    ip: "203.0.113.130",
  })).json();

  const rot2 = await (await req(env, "POST", "/api/me/session/rotate", { session: l2.session, ip: "203.0.113.130" })).json();
  assert.equal((await req(env, "GET", "/api/me", { session: l2.session, ip: "203.0.113.130" })).status, 200);
  const sessions = await (await req(env, "GET", "/api/me/sessions", { session: l1.session, ip: "203.0.113.130" })).json();
  const device2 = sessions.sessions.find((s) => !s.current);
  assert.ok(device2);

  assert.equal((await req(env, "DELETE", `/api/me/sessions/${device2.id}`, { session: l1.session, ip: "203.0.113.130" })).status, 204);
  assert.equal((await req(env, "GET", "/api/me", { session: rot2.session, ip: "203.0.113.130" })).status, 401);
  assert.equal((await req(env, "GET", "/api/me", { session: l2.session, ip: "203.0.113.130" })).status, 401);

  // Verify migration 0005 applies cleanly on top of migrations 0001..0004.
  const migDb = new DatabaseSync(":memory:");
  for (const name of [
    "0001_initial.sql",
    "0002_security_and_sessions.sql",
    "0003_identity_keys.sql",
    "0004_group_revocations_and_invites.sql",
    "0005_session_rotation_grace.sql",
  ]) {
    migDb.exec(fs.readFileSync(path.resolve(import.meta.dirname, "../migrations", name), "utf8"));
  }
  const cols = migDb.prepare("PRAGMA table_info(sessions)").all().map((r) => r.name);
  assert.ok(cols.includes("prev_token_hash"));
  assert.ok(cols.includes("prev_expires_at"));
});

test("Share previews render OG/Twitter cards, local Outfit font, font-src 'self', and cross-platform copy across /@handle, /t/, /f/, and /g/", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.140");
  await req(env, "PUT", "/api/handles/me", {
    body: { handle: "maya_k", displayName: 'Maya "Ace" <Team>' },
    session: user.session,
    ip: "203.0.113.140",
  });

  const sampleId = "AbCdEfGhIjKlMnOpQrStUv";
  const routes = [
    { path: "/@maya_k", expectedTitle: "Maya &quot;Ace&quot; &lt;Team&gt; is on Tempo" },
    { path: `/t/${sampleId}`, expectedTitle: "Shared timetable · Tempo" },
    { path: `/f/${sampleId}`, expectedTitle: "Tempo friend invite" },
    { path: `/g/${sampleId}`, expectedTitle: "Tempo group invite" },
  ];

  for (const { path: routePath, expectedTitle } of routes) {
    const res = await req(env, "GET", routePath, { ip: "203.0.113.141" });
    assert.equal(res.status, 200, `${routePath} should return 200`);
    const csp = res.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("font-src 'self'"), `${routePath} CSP should allow font-src 'self'`);
    assert.ok(!csp.includes("https://xdan.cc"), `${routePath} CSP should not reference xdan.cc`);

    const html = await res.text();
    assert.ok(html.includes(`<meta property="og:title" content="${expectedTitle}">`), `${routePath} should include escaped og:title`);
    assert.ok(html.includes(`<meta property="og:image" content="${ORIGIN}/og-card.png">`), `${routePath} should include og:image`);
    assert.ok(html.includes('<meta property="og:image:width" content="1200">'), `${routePath} should include og:image:width`);
    assert.ok(html.includes('<meta property="og:image:height" content="630">'), `${routePath} should include og:image:height`);
    assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'), `${routePath} should include twitter:card`);
    assert.ok(html.includes(`/fonts/outfit-variable.woff2`), `${routePath} should load local Outfit font`);
    assert.ok(!html.includes("xdan.cc/assets/outfit"), `${routePath} should not load external Outfit font`);
    assert.ok(html.includes("Android, iOS, and PC Web"), `${routePath} should include cross-platform copy`);
    assert.ok(!html.includes("Free on Android 8.0+"), `${routePath} should not include Android-only footer copy`);
    assert.ok(!html.includes("<Team>"), `${routePath} should escape HTML in user display names`);
  }
});

test("Instagram and Meta external crawlers receive handle preview HTML instead of SPA fallback", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.142");
  await req(env, "PUT", "/api/handles/me", {
    body: { handle: "sam_dev", displayName: "Sam" },
    session: user.session,
    ip: "203.0.113.142",
  });
  const assetCalls = [];
  env.ASSETS = {
    async fetch(request) {
      assetCalls.push(new URL(request.url).pathname);
      return new Response("SPA", { status: 200, headers: { "content-type": "text/html" } });
    },
  };

  for (const ua of [
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Instagram 320.0.0.0",
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  ]) {
    const res = await worker.fetch(new Request("https://tempo.xdan.cc/@sam_dev", {
      headers: { accept: "text/html", "user-agent": ua, "cf-connecting-ip": "203.0.113.143" },
    }), env);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes('<meta property="og:title" content="Sam is on Tempo">'));
    assert.ok(html.includes(`<meta property="og:image" content="${ORIGIN}/og-card.png">`));
  }
  assert.deepEqual(assetCalls, []);
});

test("signCount rejects rollback to 0 when stored > 0, allows 0->0, and enforces atomic update", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env, "203.0.113.150"); // registered with sign_count = 1

  // Rollback to 0 when stored sign_count > 0 must be rejected
  const c0 = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.150" })).json();
  const zeroRollback = await buildAssertion(user.passkey, c0.challenge, { flags: 0x05, signCount: 0 });
  const r0 = await req(env, "POST", "/api/auth/login", {
    ip: "203.0.113.150",
    body: { challengeId: c0.challengeId, credentialId: user.passkey.credIdB64, response: zeroRollback },
  });
  assert.equal(r0.status, 400);

  // Synced passkey with stored sign_count = 0 may sign in repeatedly with signCount = 0
  sqlite.prepare("UPDATE passkeys SET sign_count = 0 WHERE id = ?").run(user.passkey.credIdB64);
  const cZeroOk = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.150" })).json();
  const zeroOk = await buildAssertion(user.passkey, cZeroOk.challenge, { flags: 0x05, signCount: 0 });
  const rZeroOk = await req(env, "POST", "/api/auth/login", {
    ip: "203.0.113.150",
    body: { challengeId: cZeroOk.challengeId, credentialId: user.passkey.credIdB64, response: zeroOk },
  });
  assert.equal(rZeroOk.status, 200);

  // Simulate concurrent signCount bump between SELECT and UPDATE -> atomic UPDATE fails with 401
  const origPrepare = env.DB.prepare;
  let bumped = false;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare.call(env.DB, sql);
    if (!bumped && sql.includes("UPDATE passkeys SET sign_count")) {
      const origBind = stmt.bind.bind(stmt);
      stmt.bind = (...params) => {
        const bound = origBind(...params);
        const origRun = bound.run.bind(bound);
        bound.run = async () => {
          bumped = true;
          sqlite.prepare("UPDATE passkeys SET sign_count = 5 WHERE id = ?").run(user.passkey.credIdB64);
          return origRun();
        };
        return bound;
      };
    }
    return stmt;
  };
  const cRace = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.150" })).json();
  const raceAssertion = await buildAssertion(user.passkey, cRace.challenge, { flags: 0x05, signCount: 3 });
  const rRace = await req(env, "POST", "/api/auth/login", {
    ip: "203.0.113.150",
    body: { challengeId: cRace.challengeId, credentialId: user.passkey.credIdB64, response: raceAssertion },
  });
  assert.equal(rRace.status, 401);
  assert.equal(sqlite.prepare("SELECT sign_count FROM passkeys WHERE id = ?").get(user.passkey.credIdB64).sign_count, 5);
});

test("Malformed base64url (len % 4 === 1) and invalid percent-encoding return 400 instead of 503", async () => {
  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.151");

  // len % 4 === 1 in decodeBlob (group creation & chat message)
  const badGroup = await req(env, "POST", "/api/groups", {
    session: user.session,
    ip: "203.0.113.151",
    body: { nameBlob: "A", entryBlob: b64url(new Uint8Array([1, 2])) },
  });
  assert.equal(badGroup.status, 400);

  const g = await (await req(env, "POST", "/api/groups", {
    session: user.session,
    ip: "203.0.113.151",
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  })).json();
  const badChat = await req(env, "POST", `/api/chat/${g.id}`, {
    session: user.session,
    ip: "203.0.113.151",
    body: { bodyBlob: "ABCDE" },
  });
  assert.equal(badChat.status, 400);

  // Malformed percent-encoding in /api/handles/:raw returns 400, not 503
  const badHandle = await req(env, "GET", "/api/handles/%E0%A4%A", {
    session: user.session,
    ip: "203.0.113.151",
  });
  assert.equal(badHandle.status, 400);
});

test("Atomic last-passkey deletion guard returns 409 for last key and 404 for nonexistent key", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env, "203.0.113.152");

  // Deleting non-existent passkey returns 404 (not 409)
  const delMissing = await req(env, "DELETE", "/api/me/passkeys/nonexistent_cred_id", {
    session: user.session,
    ip: "203.0.113.152",
  });
  assert.equal(delMissing.status, 404);

  // Deleting the only passkey returns 409
  const delLast = await req(env, "DELETE", `/api/me/passkeys/${user.passkey.credIdB64}`, {
    session: user.session,
    ip: "203.0.113.152",
  });
  assert.equal(delLast.status, 409);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE account_id = ?").get(user.accountId).n, 1);

  // Add second passkey, then fire two concurrent DELETEs for both keys -> one succeeds (204), one fails (409), 1 remains
  const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "add-passkey" }, session: user.session, ip: "203.0.113.152" })).json();
  const pk2 = await makePasskey();
  const addRes = await req(env, "POST", "/api/me/passkeys", {
    session: user.session,
    ip: "203.0.113.152",
    body: { challengeId: c.challengeId, response: await buildRegistration(pk2, c.challenge) },
  });
  assert.equal(addRes.status, 201);

  const [d1, d2] = await Promise.all([
    req(env, "DELETE", `/api/me/passkeys/${user.passkey.credIdB64}`, { session: user.session, ip: "203.0.113.152" }),
    req(env, "DELETE", `/api/me/passkeys/${pk2.credIdB64}`, { session: user.session, ip: "203.0.113.152" }),
  ]);
  assert.deepEqual([d1.status, d2.status].sort((a, b) => a - b), [204, 409]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE account_id = ?").get(user.accountId).n, 1);
});

test("Group join enforces MAX_GROUP_MEMBERS, revocations, true RETURNING rev, and >100 groups listing", async () => {
  const { env, sqlite } = makeEnv();
  const owner = await registerUser(env, "203.0.113.153");
  const member = await registerUser(env, "203.0.113.154");
  const outsider = await registerUser(env, "203.0.113.155");

  const g = await (await req(env, "POST", "/api/groups", {
    session: owner.session,
    ip: "203.0.113.153",
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  })).json();

  // Fill group to 30 members (owner + 29 synthetic members, including `member`)
  const joinMember = await req(env, "POST", `/api/groups/${g.id}/join`, {
    session: member.session,
    ip: "203.0.113.154",
    body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: g.inviteToken },
  });
  assert.equal(joinMember.status, 200);
  assert.equal((await joinMember.json()).rev, 2);

  for (let i = 0; i < 28; i++) {
    sqlite.prepare("INSERT INTO group_members (group_id, account_id, entry_blob, joined_at) VALUES (?, ?, ?, ?)")
      .run(g.id, `synthetic_member_${String(i).padStart(5, "0")}`, new Uint8Array([1]), Date.now());
  }

  // 31st member is rejected with 409 and rev is not bumped
  const fullRes = await req(env, "POST", `/api/groups/${g.id}/join`, {
    session: outsider.session,
    ip: "203.0.113.155",
    body: { entryBlob: b64url(new Uint8Array([4])), inviteToken: g.inviteToken },
  });
  assert.equal(fullRes.status, 409);
  assert.equal(sqlite.prepare("SELECT rev FROM groups WHERE id = ?").get(g.id).rev, 2);

  // Existing member can still re-join/update even at 30 members, and gets true rev
  sqlite.prepare("UPDATE groups SET rev = 10 WHERE id = ?").run(g.id);
  const rejoinRes = await req(env, "POST", `/api/groups/${g.id}/join`, {
    session: member.session,
    ip: "203.0.113.154",
    body: { entryBlob: b64url(new Uint8Array([5])) },
  });
  assert.equal(rejoinRes.status, 200);
  assert.equal((await rejoinRes.json()).rev, 11);

  // Entry PUT also returns true incremented rev
  const entryRes = await req(env, "PUT", `/api/groups/${g.id}/entry`, {
    session: member.session,
    ip: "203.0.113.154",
    body: { entryBlob: b64url(new Uint8Array([6])) },
  });
  assert.equal(entryRes.status, 200);
  assert.equal((await entryRes.json()).rev, 12);

  // Concurrent revocation injected right before join batch fails with 403 and doesn't insert or bump rev
  const revGroup = await (await req(env, "POST", "/api/groups", {
    session: owner.session,
    ip: "203.0.113.153",
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  })).json();
  const origBatch = env.DB.batch.bind(env.DB);
  env.DB.batch = async (stmts) => {
    env.DB.batch = origBatch;
    sqlite.prepare("INSERT INTO group_revocations (group_id, account_id, revoked_at) VALUES (?, ?, ?)").run(revGroup.id, outsider.accountId, Date.now());
    return origBatch(stmts);
  };
  const racedJoin = await req(env, "POST", `/api/groups/${revGroup.id}/join`, {
    session: outsider.session,
    ip: "203.0.113.155",
    body: { entryBlob: b64url(new Uint8Array([9])), inviteToken: revGroup.inviteToken },
  });
  assert.equal(racedJoin.status, 403);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM group_members WHERE group_id = ? AND account_id = ?").get(revGroup.id, outsider.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT rev FROM groups WHERE id = ?").get(revGroup.id).rev, 1);

  // >100 groups listing works without hitting D1's 100-parameter limit
  for (let i = 0; i < 110; i++) {
    const gid = b64url(Buffer.alloc(16, (i % 200) + 1)).slice(0, 18) + String(i).padStart(4, "0");
    sqlite.prepare("INSERT INTO groups (id, owner_id, name_blob, rev, created_at, invite_token) VALUES (?, ?, ?, 1, ?, ?)")
      .run(gid, owner.accountId, new Uint8Array([1]), Date.now(), `tok_${String(i).padStart(18, "0")}`);
    sqlite.prepare("INSERT INTO group_members (group_id, account_id, entry_blob, joined_at) VALUES (?, ?, ?, ?)")
      .run(gid, owner.accountId, new Uint8Array([2]), Date.now());
  }
  const manyRes = await req(env, "GET", "/api/groups", { session: owner.session, ip: "203.0.113.153" });
  assert.equal(manyRes.status, 200);
  const many = await manyRes.json();
  assert.ok(many.groups.length >= 112);
});

test("Concurrent session rotation race returns 200 { rotated: false } and scheduled() clears expired prev tokens", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env, "203.0.113.156");

  // Intercept UPDATE sessions in rotate to simulate another tab rotating first between sessionInfo() and UPDATE
  const origPrepare = env.DB.prepare;
  let raced = false;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare.call(env.DB, sql);
    if (!raced && sql.includes("UPDATE sessions SET token_hash = ?")) {
      const origBind = stmt.bind.bind(stmt);
      stmt.bind = (...params) => {
        const bound = origBind(...params);
        const origRun = bound.run.bind(bound);
        bound.run = async () => {
          raced = true;
          const oldHash = params[5];
          const futurePrev = Date.now() + 60_000;
          sqlite.prepare("UPDATE sessions SET token_hash = 'other_tab_hash', prev_token_hash = ?, prev_expires_at = ? WHERE token_hash = ?")
            .run(oldHash, futurePrev, oldHash);
          return origRun();
        };
        return bound;
      };
    }
    return stmt;
  };

  const rotRes = await req(env, "POST", "/api/me/session/rotate", { session: user.session, ip: "203.0.113.156" });
  assert.equal(rotRes.status, 200);
  const body = await rotRes.json();
  assert.equal(body.rotated, false);
  assert.ok(body.expiresAt > Date.now());

  // Expired prev_token_hash / prev_expires_at are cleared by scheduled()
  sqlite.prepare("UPDATE sessions SET prev_expires_at = 1").run();
  await worker.scheduled({}, env);
  const row = sqlite.prepare("SELECT prev_token_hash, prev_expires_at FROM sessions WHERE account_id = ?").get(user.accountId);
  assert.equal(row.prev_token_hash, null);
  assert.equal(row.prev_expires_at, null);
});

test("Duplicate passkey or raced handle claim returns 409 Conflict instead of 503", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "203.0.113.157");
  const u2 = await registerUser(env, "203.0.113.158");

  // Re-registering an already-registered passkey credential returns 409
  const cReg = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "register" }, ip: "203.0.113.157" })).json();
  const dupReg = await req(env, "POST", "/api/auth/register", {
    ip: "203.0.113.157",
    body: { challengeId: cReg.challengeId, response: await buildRegistration(u1.passkey, cReg.challenge) },
  });
  assert.equal(dupReg.status, 409);

  // Adding an already-registered passkey credential returns 409
  const cAdd = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "add-passkey" }, session: u2.session, ip: "203.0.113.158" })).json();
  const dupAdd = await req(env, "POST", "/api/me/passkeys", {
    session: u2.session,
    ip: "203.0.113.158",
    body: { challengeId: cAdd.challengeId, response: await buildRegistration(u1.passkey, cAdd.challenge) },
  });
  assert.equal(dupAdd.status, 409);

  // Raced handle claim (another account inserts between SELECT and batch) returns 409
  const origBatch = env.DB.batch.bind(env.DB);
  env.DB.batch = async (stmts) => {
    env.DB.batch = origBatch;
    sqlite.prepare("INSERT INTO handles (handle, account_id, display_name, updated_at) VALUES (?, ?, ?, ?)")
      .run("raced_handle", u1.accountId, "User 1", Date.now());
    return origBatch(stmts);
  };
  const racedHandle = await req(env, "PUT", "/api/handles/me", {
    session: u2.session,
    ip: "203.0.113.158",
    body: { handle: "raced_handle", displayName: "User 2" },
  });
  assert.equal(racedHandle.status, 409);
});

test("Chat composite cursor (afterId), vault rev bounds, share PUT RETURNING rev, /@handle 503, and migration 0006 indexes", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "203.0.113.159");
  const g = await (await req(env, "POST", "/api/groups", {
    session: u1.session,
    ip: "203.0.113.159",
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  })).json();

  // Two messages sharing identical created_at millisecond
  const ts = Date.now();
  sqlite.prepare("INSERT INTO messages (id, thread_id, sender_id, body_blob, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run("aaaaaaaaaaaaaaaaaaaaaa", g.id, u1.accountId, new Uint8Array([1]), ts, ts + 60_000);
  sqlite.prepare("INSERT INTO messages (id, thread_id, sender_id, body_blob, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run("bbbbbbbbbbbbbbbbbbbbbb", g.id, u1.accountId, new Uint8Array([2]), ts, ts + 60_000);

  const page2 = await req(env, "GET", `/api/chat/${g.id}?after=${ts}&afterId=aaaaaaaaaaaaaaaaaaaaaa`, {
    session: u1.session,
    ip: "203.0.113.159",
  });
  assert.equal(page2.status, 200);
  const msgs = (await page2.json()).messages;
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].id, "bbbbbbbbbbbbbbbbbbbbbb");

  // Vault rev bounds reject Number.MAX_SAFE_INTEGER and huge numbers
  for (const badRev of [String(Number.MAX_SAFE_INTEGER), "99999999999999999999"]) {
    const r = await req(env, "PUT", "/api/me/vault", {
      session: u1.session,
      ip: "203.0.113.159",
      body: new Uint8Array([1, 2, 3]),
      headers: { "x-tempo-rev": badRev },
    });
    assert.equal(r.status, 400);
  }

  // Share PUT uses atomic RETURNING rev and returns 410 if deleted concurrently
  const created = await (await req(env, "POST", "/api/t", { body: new Uint8Array([1, 2]), ip: "203.0.113.159" })).json();
  sqlite.prepare("UPDATE shares SET rev = 5 WHERE id = ?").run(created.id);
  const putOk = await req(env, "PUT", `/api/t/${created.id}`, {
    body: new Uint8Array([3, 4]),
    headers: { authorization: `Bearer ${created.ownerToken}` },
    ip: "203.0.113.159",
  });
  assert.equal(putOk.status, 200);
  assert.equal((await putOk.json()).rev, 6);

  // GET /@handle returns 503 when D1 throws
  const brokenEnv = {
    DB: { prepare() { throw new Error("D1 unavailable"); } },
    ANDROID_CERT_FINGERPRINTS: "",
    QA_CERT_FINGERPRINTS: "",
  };
  const handleErr = await req(brokenEnv, "GET", "/@alice_1", { ip: "203.0.113.159" });
  assert.equal(handleErr.status, 503);

  // Migration 0006 creates all 10 expected secondary indexes
  const migDb = new DatabaseSync(":memory:");
  const migrationsDir = path.resolve(import.meta.dirname, "../migrations");
  for (const file of fs.readdirSync(migrationsDir).sort()) {
    if (!file.endsWith(".sql")) continue;
    migDb.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const indexNames = new Set(migDb.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((r) => r.name));
  for (const expected of [
    "challenges_expiry",
    "challenges_user",
    "friend_requests_to",
    "friendships_friend",
    "invites_expiry",
    "invites_account",
    "key_wraps_expiry",
    "key_wraps_from",
    "key_wraps_context",
    "messages_sender",
  ]) {
    assert.ok(indexNames.has(expected), `missing index ${expected}`);
  }
});

test("#147: b64url encodes >100KB arrays without call-stack overflow and readJson rejects oversized/malformed JSON", async () => {
  // Large byte array (>100KB) that would throw RangeError with String.fromCharCode(...bytes)
  const big = new Uint8Array(150 * 1024);
  for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff;
  const encoded = workerB64url(big);
  assert.equal(encoded, Buffer.from(big).toString("base64url"));

  const { env } = makeEnv();
  const user = await registerUser(env, "203.0.113.170");

  // Oversized JSON with explicit content-length -> 413
  const oversizedPayload = JSON.stringify({ handle: "a".repeat(8 * 1024) });
  const r1 = await worker.fetch(new Request("https://tempo.xdan.cc/api/handles/me", {
    method: "PUT",
    headers: {
      "cf-connecting-ip": "203.0.113.170",
      "x-tempo-session": user.session,
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(oversizedPayload)),
    },
    body: oversizedPayload,
  }), env);
  assert.equal(r1.status, 413);

  // Oversized JSON without content-length (streamed body > 64KB on /api/auth/register) -> 413
  const bigStream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"padding":"'));
      controller.enqueue(new Uint8Array(70 * 1024).fill(0x61));
      controller.enqueue(new TextEncoder().encode('"}'));
      controller.close();
    },
  });
  const r2 = await worker.fetch(new Request("https://tempo.xdan.cc/api/auth/register", {
    method: "POST",
    headers: { "cf-connecting-ip": "203.0.113.171", "content-type": "application/json" },
    body: bigStream,
    duplex: "half",
  }), env);
  assert.equal(r2.status, 413);

  // Malformed JSON -> 400
  const r3 = await worker.fetch(new Request("https://tempo.xdan.cc/api/handles/me", {
    method: "PUT",
    headers: {
      "cf-connecting-ip": "203.0.113.170",
      "x-tempo-session": user.session,
      "content-type": "application/json",
    },
    body: "{not-json",
  }), env);
  assert.equal(r3.status, 400);
});

test("#147: POST /api/key-wraps batches auth queries and upserts instead of N+1 sequential queries", async () => {
  const { env, sqlite } = makeEnv();
  const sender = await registerUser(env, "203.0.113.172");
  const friends = [];
  for (let i = 0; i < 10; i++) {
    const f = await registerUser(env, `203.0.113.${173 + i}`);
    sqlite.prepare("INSERT INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)").run(sender.accountId, f.accountId, Date.now());
    sqlite.prepare("INSERT INTO friendships (account_id, friend_id, created_at) VALUES (?, ?, ?)").run(f.accountId, sender.accountId, Date.now());
    friends.push(f);
  }
  const stranger = await registerUser(env, "203.0.113.185");
  const g1 = await makeGroup(env, sender, [friends[0], friends[1], friends[2]]);
  const g2 = await makeGroup(env, sender, [friends[3], friends[4]]);

  const wraps = [
    ...friends.map((f, i) => ({ toAccount: f.accountId, kind: "profile-key", blob: sealedBlob(i + 1) })),
    { toAccount: stranger.accountId, kind: "profile-key", blob: sealedBlob(20) },
    { toAccount: friends[0].accountId, kind: "group-key", contextId: g1.id, blob: sealedBlob(21) },
    { toAccount: friends[1].accountId, kind: "group-key", contextId: g1.id, blob: sealedBlob(22) },
    { toAccount: friends[2].accountId, kind: "group-key", contextId: g1.id, blob: sealedBlob(23) },
    { toAccount: friends[3].accountId, kind: "group-key", contextId: g2.id, blob: sealedBlob(24) },
    { toAccount: friends[4].accountId, kind: "group-key", contextId: g2.id, blob: sealedBlob(25) },
    { toAccount: stranger.accountId, kind: "group-key", contextId: g1.id, blob: sealedBlob(26) },
    { toAccount: friends[0].accountId, kind: "bad-kind", blob: sealedBlob(27) },
  ];

  // Count actual DB executions (first/all/run/batch) during the 18-wrap request
  let dbCalls = 0;
  let batchCalls = 0;
  const origPrepare = env.DB.prepare;
  const origBatch = env.DB.batch.bind(env.DB);
  env.DB.prepare = (sql) => {
    const stmt = origPrepare.call(env.DB, sql);
    const wrapStmt = (s) => {
      const origBind = s.bind.bind(s);
      const origFirst = s.first.bind(s);
      const origAll = s.all.bind(s);
      const origRun = s.run.bind(s);
      s.bind = (...p) => wrapStmt(origBind(...p));
      s.first = (...p) => { dbCalls++; return origFirst(...p); };
      s.all = (...p) => { dbCalls++; return origAll(...p); };
      s.run = (...p) => { dbCalls++; return origRun(...p); };
      return s;
    };
    return wrapStmt(stmt);
  };
  env.DB.batch = async (stmts) => {
    batchCalls++;
    return origBatch(stmts);
  };

  const res = await req(env, "POST", "/api/key-wraps", { session: sender.session, body: { wraps }, ip: "203.0.113.172" });
  assert.equal(res.status, 200);
  const { results } = await res.json();
  assert.equal(results.length, 18);
  assert.equal(results.filter((r) => r.accepted).length, 15);
  assert.equal(results[10].error, "not_friends");
  assert.equal(results[16].error, "not_group_members");
  assert.equal(results[17].error, "invalid_kind");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM key_wraps").get().n, 15);
  // 1 session lookup + 2 rateLimit calls (SELECT + INSERT) + 1 friends SELECT + 1 groups SELECT = 5 direct calls,
  // plus 1 batch call for all 15 upserts (the mock batch internally calls run() on each statement, so verify batchCalls === 1
  // and total non-batch calls <= 6).
  assert.equal(batchCalls, 1);
  assert.ok(dbCalls - 15 <= 6, `expected <= 6 non-batch DB queries, got ${dbCalls - 15}`);
});

test("#152: read endpoints, 304 responses, 429 responses, and guarded sessionInfo consume 0 unnecessary D1 writes", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env, "203.0.113.190");
  await setHandle(env, user, "reader_1", "Reader");
  const share = await (await req(env, "POST", "/api/t", { body: new Uint8Array([1, 2, 3]), session: user.session, ip: "203.0.113.190" })).json();
  const group = await makeGroup(env, user);
  await req(env, "POST", `/api/chat/${group.id}`, { session: user.session, body: { bodyBlob: b64url(new Uint8Array([4, 5])) }, ip: "203.0.113.190" });

  // Track D1 write statements (INSERT/UPDATE/DELETE)
  const writes = [];
  const origPrepare = env.DB.prepare;
  env.DB.prepare = (sql) => {
    const stmt = origPrepare.call(env.DB, sql);
    const wrapStmt = (s) => {
      const origBind = s.bind.bind(s);
      const origFirst = s.first.bind(s);
      const origRun = s.run.bind(s);
      const recordIfWrite = () => {
        if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql)) writes.push(sql.trim().split(/\s+/).slice(0, 3).join(" "));
      };
      s.bind = (...p) => wrapStmt(origBind(...p));
      s.first = (...p) => { recordIfWrite(); return origFirst(...p); };
      s.run = (...p) => { recordIfWrite(); return origRun(...p); };
      return s;
    };
    return wrapStmt(stmt);
  };

  // All pure read endpoints must produce 0 D1 writes
  assert.equal((await req(env, "GET", "/api/friends", { session: user.session, ip: "203.0.113.191" })).status, 200);
  assert.equal((await req(env, "GET", "/api/groups", { session: user.session, ip: "203.0.113.191" })).status, 200);
  assert.equal((await req(env, "GET", "/api/key-wraps", { session: user.session, ip: "203.0.113.191" })).status, 200);
  assert.equal((await req(env, "GET", "/api/handles/reader_1", { session: user.session, ip: "203.0.113.191" })).status, 200);
  assert.equal((await req(env, "GET", "/@reader_1", { ip: "203.0.113.191" })).status, 200);

  const shareGet = await req(env, "GET", `/api/t/${share.id}`, { ip: "203.0.113.191" });
  assert.equal(shareGet.status, 200);
  const shareEtag = shareGet.headers.get("etag");
  const chatGet = await req(env, "GET", `/api/chat/${group.id}`, { session: user.session, ip: "203.0.113.191" });
  assert.equal(chatGet.status, 200);
  const chatEtag = chatGet.headers.get("etag");

  // 304 on share and chat must return 304 and do 0 D1 writes (even beyond rate limit count)
  for (let i = 0; i < 130; i++) {
    const rShare304 = await req(env, "GET", `/api/t/${share.id}`, { headers: { "if-none-match": shareEtag }, ip: "203.0.113.191" });
    assert.equal(rShare304.status, 304);
    const rChat304 = await req(env, "GET", `/api/chat/${group.id}`, { session: user.session, headers: { "if-none-match": chatEtag }, ip: "203.0.113.191" });
    assert.equal(rChat304.status, 304);
  }
  assert.deepEqual(writes, [], `expected 0 D1 writes on read/304 endpoints, got: ${writes.join(", ")}`);

  // D1-backed mutating rateLimit: once limited (429), subsequent 429s must produce 0 D1 writes
  for (let i = 0; i < 20; i++) {
    const r = await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.192" });
    assert.equal(r.status, 200);
  }
  writes.length = 0;
  for (let i = 0; i < 5; i++) {
    const blocked = await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.192" });
    assert.equal(blocked.status, 429);
  }
  assert.deepEqual(writes, [], `expected 0 D1 writes on 429 responses, got: ${writes.join(", ")}`);

  // sessionInfo() last_used_at update is guarded by AND (last_used_at IS NULL OR last_used_at < ?)
  sqlite.prepare("UPDATE sessions SET last_used_at = ? WHERE account_id = ?").run(Date.now() - 4_000_000, user.accountId);
  writes.length = 0;
  assert.equal((await req(env, "GET", "/api/me", { session: user.session, ip: "203.0.113.191" })).status, 200);
  assert.equal(writes.length, 1);
  // Immediate second request does 0 writes
  writes.length = 0;
  assert.equal((await req(env, "GET", "/api/me", { session: user.session, ip: "203.0.113.191" })).status, 200);
  assert.equal(writes.length, 0);
});

test("#127: scheduled() prunes stale friend_requests (>90 days) while keeping recent ones", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "203.0.113.195");
  const u2 = await registerUser(env, "203.0.113.196");
  const u3 = await registerUser(env, "203.0.113.197");
  const now = Date.now();
  const DAY = 86_400_000;

  sqlite.prepare("INSERT INTO friend_requests (id, from_account, to_account, payload, created_at) VALUES (?, ?, ?, '', ?)")
    .run("stale_req_1", u1.accountId, u2.accountId, now - 91 * DAY);
  sqlite.prepare("INSERT INTO friend_requests (id, from_account, to_account, payload, created_at) VALUES (?, ?, ?, '', ?)")
    .run("fresh_req_1", u1.accountId, u3.accountId, now - 10 * DAY);

  await worker.scheduled({}, env);

  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM friend_requests WHERE id = 'stale_req_1'").get().n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM friend_requests WHERE id = 'fresh_req_1'").get().n, 1);
});

test("#127: per-account caps bound shares, groups, passkeys, invites, sessions, and chat messages per thread", async () => {
  const { env, sqlite } = makeEnv();
  const user = await registerUser(env, "203.0.113.200");
  const now = Date.now();

  // 1. Active shares cap (50 per account; unauth still works)
  for (let i = 0; i < 50; i++) {
    sqlite.prepare(
      "INSERT INTO shares (id, rev, body, size, owner_hash, created_at, updated_at, expires_at, account_id) VALUES (?, 1, ?, 1, 'h', ?, ?, ?, ?)"
    ).run(`share_cap_${String(i).padStart(12, "0")}`, new Uint8Array([1]), now, now, now + 86_400_000, user.accountId);
  }
  const share51 = await req(env, "POST", "/api/t", { body: new Uint8Array([1, 2]), session: user.session, ip: "203.0.113.200" });
  assert.equal(share51.status, 409);
  const unauthShare = await req(env, "POST", "/api/t", { body: new Uint8Array([1, 2]), ip: "203.0.113.201" });
  assert.equal(unauthShare.status, 201);

  // 2. Owned groups cap (30 per account)
  for (let i = 0; i < 30; i++) {
    const gid = `group_cap_${String(i).padStart(12, "0")}`;
    sqlite.prepare("INSERT INTO groups (id, owner_id, name_blob, rev, created_at, invite_token) VALUES (?, ?, ?, 1, ?, ?)")
      .run(gid, user.accountId, new Uint8Array([1]), now, `tok_${String(i).padStart(18, "0")}`);
    sqlite.prepare("INSERT INTO group_members (group_id, account_id, entry_blob, joined_at) VALUES (?, ?, ?, ?)")
      .run(gid, user.accountId, new Uint8Array([2]), now);
  }
  const group31 = await req(env, "POST", "/api/groups", {
    session: user.session,
    ip: "203.0.113.200",
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  });
  assert.equal(group31.status, 409);

  // 3. Passkeys cap (20 per account; user already has 1 from registration)
  for (let i = 0; i < 19; i++) {
    sqlite.prepare("INSERT INTO passkeys (id, account_id, public_key, alg, sign_count, created_at) VALUES (?, ?, '{}', -7, 0, ?)")
      .run(`pk_cap_${String(i).padStart(15, "0")}`, user.accountId, now + i);
  }
  const cPk = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "add-passkey" }, session: user.session, ip: "203.0.113.200" })).json();
  const extraPk = await makePasskey();
  const pk21 = await req(env, "POST", "/api/me/passkeys", {
    session: user.session,
    ip: "203.0.113.200",
    body: { challengeId: cPk.challengeId, response: await buildRegistration(extraPk, cPk.challenge) },
  });
  assert.equal(pk21.status, 409);

  // 4. Active invites cap (20 per account)
  for (let i = 0; i < 20; i++) {
    sqlite.prepare("INSERT INTO invites (id, account_id, expires_at) VALUES (?, ?, ?)")
      .run(`inv_cap_${String(i).padStart(14, "0")}`, user.accountId, now + 86_400_000);
  }
  const inv21 = await req(env, "POST", "/api/friends/invite", { session: user.session, ip: "203.0.113.200" });
  assert.equal(inv21.status, 409);

  // 5. Active sessions cap (10 per account): logging in prunes oldest sessions and keeps newest
  sqlite.prepare("UPDATE sessions SET last_used_at = ? WHERE account_id = ?").run(now - 50_000, user.accountId);
  for (let i = 0; i < 9; i++) {
    sqlite.prepare(
      "INSERT INTO sessions (token_hash, account_id, expires_at, id, device_name, created_at, last_used_at) VALUES (?, ?, ?, ?, 'Dev', ?, ?)"
    ).run(`sess_hash_${i}`, user.accountId, now + 86_400_000, `sess_id_${i}`, now - 40_000 + i * 1000, now - 40_000 + i * 1000);
  }
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?").get(user.accountId).n, 10);
  const cLogin = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" }, ip: "203.0.113.200" })).json();
  const lRes = await req(env, "POST", "/api/auth/login", {
    ip: "203.0.113.200",
    body: {
      challengeId: cLogin.challengeId,
      credentialId: user.passkey.credIdB64,
      response: await buildAssertion(user.passkey, cLogin.challenge, { signCount: 2 }),
      deviceName: "Newest Device",
    },
  });
  assert.equal(lRes.status, 200);
  const newest = await lRes.json();
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sessions WHERE account_id = ?").get(user.accountId).n, 10);
  // Oldest original session was pruned, newest session is valid
  assert.equal((await req(env, "GET", "/api/me", { session: user.session, ip: "203.0.113.200" })).status, 401);
  assert.equal((await req(env, "GET", "/api/me", { session: newest.session, ip: "203.0.113.200" })).status, 200);

  // 6. Chat messages cap (500 per thread): 501st message prunes the oldest row
  const threadId = `group_cap_${String(0).padStart(12, "0")}`;
  for (let i = 0; i < 500; i++) {
    sqlite.prepare(
      "INSERT INTO messages (id, thread_id, sender_id, body_blob, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(`msg_${String(i).padStart(18, "0")}`, threadId, user.accountId, new Uint8Array([1]), now - 600_000 + i, now + 86_400_000);
  }
  const msg501 = await req(env, "POST", `/api/chat/${threadId}`, {
    session: newest.session,
    ip: "203.0.113.200",
    body: { bodyBlob: b64url(new Uint8Array([9, 9])) },
  });
  assert.equal(msg501.status, 201);
  const { id: newMsgId } = await msg501.json();
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM messages WHERE thread_id = ?").get(threadId).n, 500);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM messages WHERE id = ?").get(`msg_${String(0).padStart(18, "0")}`).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM messages WHERE id = ?").get(newMsgId).n, 1);
});

test("Chat accepts up to 48 KB encrypted bodyBlob and rejects larger payloads", async () => {
  const { env } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.50");
  const u2 = await registerUser(env, "198.51.100.51");
  const inv = await (await req(env, "POST", "/api/friends/invite", { session: u1.session })).json();
  await req(env, "POST", "/api/friends/request", { body: { inviteId: inv.inviteId, payload: "abc" }, session: u2.session });
  const fList = await (await req(env, "GET", "/api/friends", { session: u1.session })).json();
  await req(env, "POST", `/api/friends/accept/${fList.incoming[0].id}`, { session: u1.session });
  const dmThread = u1.accountId < u2.accountId ? `dm:${u1.accountId}:${u2.accountId}` : `dm:${u2.accountId}:${u1.accountId}`;

  const ok48k = new Uint8Array(48 * 1024);
  ok48k.fill(42);
  const resOk = await req(env, "POST", `/api/chat/${encodeURIComponent(dmThread)}`, {
    session: u1.session,
    body: { bodyBlob: b64url(ok48k) },
  });
  assert.equal(resOk.status, 201);

  const tooBig = new Uint8Array(48 * 1024 + 1);
  tooBig.fill(7);
  const resTooBig = await req(env, "POST", `/api/chat/${encodeURIComponent(dmThread)}`, {
    session: u1.session,
    body: { bodyBlob: b64url(tooBig) },
  });
  assert.equal(resTooBig.status, 400);
});

test("Ephemeral encrypted media relay supports upload/fetch without D1 writes, enforces auth, 404, oversize, and rate limit", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.60");
  const u2 = await registerUser(env, "198.51.100.61");
  const u3 = await registerUser(env, "198.51.100.62");

  const g = await (await req(env, "POST", "/api/groups", {
    session: u1.session,
    body: { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) },
  })).json();
  const joinRes = await req(env, "POST", `/api/groups/${g.id}/join`, {
    session: u2.session,
    body: { entryBlob: b64url(new Uint8Array([3])), inviteToken: g.inviteToken },
  });
  assert.equal(joinRes.status, 200);

  const gOther = await (await req(env, "POST", "/api/groups", {
    session: u1.session,
    body: { nameBlob: b64url(new Uint8Array([4])), entryBlob: b64url(new Uint8Array([5])) },
  })).json();

  const mediaBytes = new Uint8Array(1024);
  for (let i = 0; i < mediaBytes.length; i++) mediaBytes[i] = i & 0xff;

  // Non-member cannot upload
  assert.equal((await req(env, "POST", `/api/chat/${g.id}/ephemeral`, {
    session: u3.session,
    body: mediaBytes,
    headers: { "content-type": "application/octet-stream" },
  })).status, 403);

  // Empty body rejected
  assert.equal((await req(env, "POST", `/api/chat/${g.id}/ephemeral`, {
    session: u1.session,
    body: new Uint8Array(0),
    headers: { "content-type": "application/octet-stream" },
  })).status, 400);

  // Oversize (>512 KB) rejected with 413
  assert.equal((await req(env, "POST", `/api/chat/${g.id}/ephemeral`, {
    session: u1.session,
    body: new Uint8Array(512 * 1024 + 1),
    headers: { "content-type": "application/octet-stream" },
  })).status, 413);

  // Upload succeeds, returns 201 with 900s TTL, and writes nothing to messages table
  const messagesBefore = sqlite.prepare("SELECT COUNT(*) AS n FROM messages").get().n;
  const up = await req(env, "POST", `/api/chat/${g.id}/ephemeral`, {
    session: u1.session,
    body: mediaBytes,
    headers: { "content-type": "application/octet-stream" },
  });
  assert.equal(up.status, 201);
  const upJson = await up.json();
  assert.equal(upJson.expiresInSec, 900);
  assert.match(upJson.mediaId, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM messages").get().n, messagesBefore);

  // Member u2 can fetch exact encrypted bytes with private max-age=900
  const dl = await req(env, "GET", `/api/chat/${g.id}/ephemeral/${upJson.mediaId}`, {
    session: u2.session,
  });
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get("content-type"), "application/octet-stream");
  assert.equal(dl.headers.get("cache-control"), "private, max-age=900");
  assert.deepEqual(new Uint8Array(await dl.arrayBuffer()), mediaBytes);

  // Non-member cannot fetch
  assert.equal((await req(env, "GET", `/api/chat/${g.id}/ephemeral/${upJson.mediaId}`, {
    session: u3.session,
  })).status, 403);

  // Cannot fetch across a different thread even if caller belongs to both
  assert.equal((await req(env, "GET", `/api/chat/${gOther.id}/ephemeral/${upJson.mediaId}`, {
    session: u1.session,
  })).status, 404);

  // Missing mediaId returns 404
  assert.equal((await req(env, "GET", `/api/chat/${g.id}/ephemeral/AAAAAAAAAAAAAAAAAAAAAA`, {
    session: u1.session,
  })).status, 404);

  // Works with percent-encoded DM thread ids
  const inv = await (await req(env, "POST", "/api/friends/invite", { session: u1.session })).json();
  await req(env, "POST", "/api/friends/request", { body: { inviteId: inv.inviteId, payload: "abc" }, session: u2.session });
  const fList = await (await req(env, "GET", "/api/friends", { session: u1.session })).json();
  await req(env, "POST", `/api/friends/accept/${fList.incoming[0].id}`, { session: u1.session });
  const dmThread = u1.accountId < u2.accountId ? `dm:${u1.accountId}:${u2.accountId}` : `dm:${u2.accountId}:${u1.accountId}`;
  const dmUp = await req(env, "POST", `/api/chat/${encodeURIComponent(dmThread)}/ephemeral`, {
    session: u1.session,
    body: new Uint8Array([9, 8, 7]),
    headers: { "content-type": "application/octet-stream" },
  });
  assert.equal(dmUp.status, 201);
  const { mediaId: dmMediaId } = await dmUp.json();
  const dmDl = await req(env, "GET", `/api/chat/${dmThread}/ephemeral/${dmMediaId}`, { session: u2.session });
  assert.equal(dmDl.status, 200);
  assert.deepEqual(new Uint8Array(await dmDl.arrayBuffer()), new Uint8Array([9, 8, 7]));

  // Rate limit: 20 ephemeral_post per minute per account (u1 already did 4 posts above: empty, oversize, group, dm)
  for (let i = 0; i < 16; i++) {
    const r = await req(env, "POST", `/api/chat/${g.id}/ephemeral`, {
      session: u1.session,
      body: new Uint8Array([i]),
      headers: { "content-type": "application/octet-stream" },
    });
    assert.equal(r.status, 201);
  }
  const limited = await req(env, "POST", `/api/chat/${g.id}/ephemeral`, {
    session: u1.session,
    body: new Uint8Array([99]),
    headers: { "content-type": "application/octet-stream" },
  });
  assert.equal(limited.status, 429);
});

// ---- Plus entitlements, badges, bans & admin API (migration 0007) ----

test("Migration 0007 applies cleanly on top of 0001..0006", () => {
  const sqlite = new DatabaseSync(":memory:");
  const migrationsDir = path.resolve(import.meta.dirname, "../migrations");
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  assert.ok(files.includes("0007_plus_badges_bans.sql"));
  for (const file of files) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const tables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
  assert.ok(tables.has("entitlements"));
  assert.ok(tables.has("account_badges"));
  assert.ok(tables.has("account_bans"));
});

test("/api/me/status reports free defaults, Plus, badges, admin flag, and auto-clears expired bans", async () => {
  const { env, sqlite } = makeEnv();
  const dan = await registerUser(env, "198.51.100.70");
  await setHandle(env, dan, "dan", "Dan");
  const alice = await registerUser(env, "198.51.100.71");
  await setHandle(env, alice, "alice_status", "Alice");

  assert.equal((await req(env, "GET", "/api/me/status")).status, 401);

  const freeStatus = await (await req(env, "GET", "/api/me/status", { session: alice.session })).json();
  assert.deepEqual(freeStatus, {
    accountId: alice.accountId,
    handle: "alice_status",
    isAdmin: false,
    plus: { active: false, source: null, grantedAt: null, showBadge: true, seq: null },
    badges: [],
    ban: null,
  });

  const adminStatus = await (await req(env, "GET", "/api/me/status", { session: dan.session })).json();
  assert.equal(adminStatus.isAdmin, true);
  assert.ok(adminStatus.badges.includes("admin"));

  // Seed an expired ban and verify /api/me/status clears it
  sqlite.prepare(
    "INSERT INTO account_bans (account_id, banned_at, expires_at, reason, scope, banned_by) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(alice.accountId, Date.now() - 10_000, Date.now() - 1_000, "Expired test", "social", dan.accountId);
  const afterExpired = await (await req(env, "GET", "/api/me/status", { session: alice.session })).json();
  assert.equal(afterExpired.ban, null);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM account_bans WHERE account_id = ?").get(alice.accountId).n, 0);

  // Seed an active ban and verify it's returned
  const future = Date.now() + 60_000;
  sqlite.prepare(
    "INSERT INTO account_bans (account_id, banned_at, expires_at, reason, scope, banned_by) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(alice.accountId, Date.now(), future, "Spamming", "social", dan.accountId);
  const withBan = await (await req(env, "GET", "/api/me/status", { session: alice.session })).json();
  assert.deepEqual(withBan.ban, { active: true, scope: "social", reason: "Spamming", expiresAt: future });
});

test("Entitlements: 503 when unconfigured, dev grant, cross-account 409, idempotent restore, and early_supporter <= 10", async () => {
  const { env, sqlite } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.80");
  const u2 = await registerUser(env, "198.51.100.81");

  // Unconfigured server returns 503
  assert.equal((await req(env, "POST", "/api/me/entitlement/play", {
    session: u1.session,
    body: { purchaseToken: "tok_123", productId: "tempo_plus_lifetime" },
  })).status, 503);
  assert.equal((await req(env, "POST", "/api/me/entitlement/sponsor", {
    session: u1.session,
    body: { githubUsername: "octocat" },
  })).status, 503);

  // ALLOW_DEV_ENTITLEMENT is strictly blocked in production and on tempo.xdan.cc
  env.ALLOW_DEV_ENTITLEMENT = "true";
  env.ENVIRONMENT = "production";
  assert.equal((await req(env, "POST", "/api/me/entitlement/play", {
    session: u1.session,
    host: "localhost",
    body: { purchaseToken: "tok_123", productId: "tempo_plus_lifetime" },
  })).status, 503);
  env.ENVIRONMENT = "test";
  assert.equal((await req(env, "POST", "/api/me/entitlement/play", {
    session: u1.session,
    host: "tempo.xdan.cc",
    body: { purchaseToken: "tok_123", productId: "tempo_plus_lifetime" },
  })).status, 503);

  // Use a local test helper bound to host: "localhost"
  const devReq = (method, path, opts = {}) => req(env, method, path, { ...opts, host: "localhost" });

  // Validation errors
  assert.equal((await devReq("POST", "/api/me/entitlement/play", {
    session: u1.session,
    body: { purchaseToken: "tok_123", productId: "wrong_product" },
  })).status, 400);
  assert.equal((await devReq("POST", "/api/me/entitlement/play", {
    session: u1.session,
    body: { purchaseToken: "", productId: "tempo_plus_lifetime" },
  })).status, 400);
  assert.equal((await devReq("POST", "/api/me/entitlement/sponsor", {
    session: u1.session,
    body: { githubUsername: "bad username!" },
  })).status, 400);

  // u1 claims Play purchase -> seq 1, gets plus + early_supporter
  const p1 = await devReq("POST", "/api/me/entitlement/play", {
    session: u1.session,
    body: { purchaseToken: "play_tok_u1", productId: "tempo_plus_lifetime" },
  });
  assert.equal(p1.status, 200);
  const p1Json = await p1.json();
  assert.equal(p1Json.ok, true);
  assert.equal(p1Json.plus.active, true);
  assert.equal(p1Json.plus.source, "play");
  assert.equal(p1Json.plus.seq, 1);
  assert.equal(p1Json.plus.showBadge, true);
  assert.ok(p1Json.badges.includes("plus"));
  assert.ok(p1Json.badges.includes("early_supporter"));

  // Idempotent Restore Purchases on same account keeps seq and grantedAt
  const p1Restore = await (await devReq("POST", "/api/me/entitlement/play", {
    session: u1.session,
    body: { purchaseToken: "play_tok_u1", productId: "tempo_plus_lifetime" },
  })).json();
  assert.equal(p1Restore.plus.seq, 1);
  assert.equal(p1Restore.plus.grantedAt, p1Json.plus.grantedAt);

  // Cross-account claiming returns 409
  assert.equal((await devReq("POST", "/api/me/entitlement/play", {
    session: u2.session,
    body: { purchaseToken: "play_tok_u1", productId: "tempo_plus_lifetime" },
  })).status, 409);

  // u2 claims Sponsor -> seq 2, gets plus + early_supporter; u1 cannot steal u2's sponsor username
  const s2 = await devReq("POST", "/api/me/entitlement/sponsor", {
    session: u2.session,
    body: { githubUsername: "@OctoCat" },
  });
  assert.equal(s2.status, 200);
  const s2Json = await s2.json();
  assert.equal(s2Json.plus.source, "sponsor");
  assert.equal(s2Json.plus.seq, 2);
  assert.ok(s2Json.badges.includes("early_supporter"));
  assert.equal((await devReq("POST", "/api/me/entitlement/sponsor", {
    session: u1.session,
    body: { githubUsername: "octocat" },
  })).status, 409);

  // Fill seq 3..10 (all get early_supporter) and verify 11th does NOT get early_supporter
  for (let i = 3; i <= 11; i++) {
    const u = await registerUser(env, `198.51.100.${80 + i}`);
    const res = await (await devReq("POST", "/api/me/entitlement/play", {
      session: u.session,
      body: { purchaseToken: `play_tok_${i}`, productId: "tempo_plus_lifetime" },
    })).json();
    assert.equal(res.plus.seq, i);
    if (i <= 10) {
      assert.ok(res.badges.includes("early_supporter"), `seq ${i} should get early_supporter`);
    } else {
      assert.ok(!res.badges.includes("early_supporter"), "seq 11 must NOT get early_supporter");
      assert.ok(res.badges.includes("plus"));
    }
  }

  // Unique index on plus_seq enforces no duplicate sequence numbers
  assert.throws(() => {
    sqlite.prepare(
      "INSERT INTO entitlements (account_id, plus_active, plus_seq) VALUES ('acct_dup_seq_test', 1, 1)"
    ).run();
  }, /UNIQUE constraint failed.*plus_seq/i);
});

test("Entitlement verification calls Google Play API (RS256 JWT) and GitHub Sponsors GraphQL when configured", async () => {
  const { env } = makeEnv();
  const u1 = await registerUser(env, "198.51.100.120");
  const u2 = await registerUser(env, "198.51.100.121");

  const rsa = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", rsa.privateKey)).toString("base64");
  const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----`;
  env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({
    client_email: "tempo-test@example.iam.gserviceaccount.com",
    private_key: pem,
  });
  env.GITHUB_SPONSORS_TOKEN = "ghp_test_token";
  env.GITHUB_SPONSORS_LOGIN = "XDanfr";

  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      const target = String(url);
      if (target === "https://oauth2.googleapis.com/token") {
        assert.equal(init?.method, "POST");
        assert.ok(String(init?.body || "").includes("assertion="));
        return new Response(JSON.stringify({ access_token: "google_access_tok" }), { status: 200 });
      }
      if (target.includes("androidpublisher.googleapis.com")) {
        assert.equal(init?.headers?.authorization, "Bearer google_access_tok");
        if (target.includes("refunded_tok")) {
          return new Response(JSON.stringify({ purchaseState: 1 }), { status: 200 });
        }
        return new Response(JSON.stringify({ purchaseState: 0 }), { status: 200 });
      }
      if (target === "https://api.github.com/graphql") {
        return new Response(JSON.stringify({
          data: {
            user: {
              sponsorshipsAsMaintainer: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: [
                  { isActive: true, isOneTimePayment: false, tier: { monthlyPriceInCents: 600, isOneTime: false }, sponsorEntity: { login: "RealSponsor" } },
                  { isActive: false, isOneTimePayment: true, tier: { monthlyPriceInCents: 600, isOneTime: true }, sponsorEntity: { login: "OneTimeLifetime" } },
                  { isActive: true, isOneTimePayment: false, tier: { monthlyPriceInCents: 100, isOneTime: false }, sponsorEntity: { login: "SmallTier" } },
                ],
              },
            },
          },
        }), { status: 200 });
      }
      throw new Error(`Unexpected fetch: ${target}`);
    };

    // Refunded Play purchase rejected
    assert.equal((await req(env, "POST", "/api/me/entitlement/play", {
      session: u1.session,
      body: { purchaseToken: "refunded_tok", productId: "tempo_plus_lifetime" },
    })).status, 402);

    // Valid Play purchase succeeds
    const playOk = await req(env, "POST", "/api/me/entitlement/play", {
      session: u1.session,
      body: { purchaseToken: "valid_play_tok", productId: "tempo_plus_lifetime" },
    });
    assert.equal(playOk.status, 200);
    assert.equal((await playOk.json()).plus.source, "play");

    // Non-sponsor rejected
    assert.equal((await req(env, "POST", "/api/me/entitlement/sponsor", {
      session: u2.session,
      body: { githubUsername: "not-a-sponsor" },
    })).status, 403);

    // Active sponsor succeeds (case-insensitive)
    const sponsorOk = await req(env, "POST", "/api/me/entitlement/sponsor", {
      session: u2.session,
      body: { githubUsername: "realsponsor" },
    });
    assert.equal(sponsorOk.status, 200);
    assert.equal((await sponsorOk.json()).plus.source, "sponsor");

    // Below-threshold tier rejected
    assert.equal((await req(env, "POST", "/api/me/entitlement/sponsor", {
      session: u1.session,
      body: { githubUsername: "SmallTier" },
    })).status, 403);

    // One-time Tempo Plus sponsor keeps lifetime entitlement even when isActive=false
    const u3 = await registerUser(env, "198.51.100.129");
    const oneTimeOk = await req(env, "POST", "/api/me/entitlement/sponsor", {
      session: u3.session,
      body: { githubUsername: "OneTimeLifetime" },
    });
    assert.equal(oneTimeOk.status, 200);
    assert.equal((await oneTimeOk.json()).plus.source, "sponsor");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("PATCH /api/me/entitlement/badge toggles public plus badge in /api/handles and /api/friends", async () => {
  const { env } = makeEnv();
  env.ALLOW_DEV_ENTITLEMENT = "true";
  env.ENVIRONMENT = "test";
  const u1 = await registerUser(env, "198.51.100.130");
  const u2 = await registerUser(env, "198.51.100.131");
  await setHandle(env, u1, "alice_badge", "Alice");
  await setHandle(env, u2, "bob_badge", "Bob");
  await befriendByHandle(env, u1, u2, "bob_badge");

  await req(env, "POST", "/api/me/entitlement/play", {
    session: u1.session,
    host: "localhost",
    body: { purchaseToken: "tok_badge_u1", productId: "tempo_plus_lifetime" },
  });

  // Visible by default
  const hOn = await (await req(env, "GET", "/api/handles/alice_badge", { session: u2.session })).json();
  assert.ok(hOn.badges.includes("plus"));
  assert.ok(hOn.badges.includes("early_supporter"));
  const fOn = await (await req(env, "GET", "/api/friends", { session: u2.session })).json();
  assert.ok(fOn.friends[0].badges.includes("plus"));

  // Toggle off
  const toggleOff = await req(env, "PATCH", "/api/me/entitlement/badge", {
    session: u1.session,
    body: { showBadge: false },
  });
  assert.equal(toggleOff.status, 200);
  const offJson = await toggleOff.json();
  assert.equal(offJson.showBadge, false);
  assert.ok(!offJson.badges.includes("plus"));
  assert.ok(offJson.badges.includes("early_supporter"));

  // Reflected in /api/handles/:handle and /api/friends
  const hOff = await (await req(env, "GET", "/api/handles/alice_badge", { session: u2.session })).json();
  assert.ok(!hOff.badges.includes("plus"));
  assert.ok(hOff.badges.includes("early_supporter"));
  const fOff = await (await req(env, "GET", "/api/friends", { session: u2.session })).json();
  assert.ok(!fOff.friends[0].badges.includes("plus"));

  // Non-Plus user is rejected with 403 and showBadge stays unmodified
  const u2Denied = await req(env, "PATCH", "/api/me/entitlement/badge", {
    session: u2.session,
    body: { showBadge: false },
  });
  assert.equal(u2Denied.status, 403);
  const u2DeniedJson = await u2Denied.json();
  assert.equal(u2DeniedJson.error, "Tempo Plus is required to change your supporter badge.");
  const u2Status = await (await req(env, "GET", "/api/me/status", { session: u2.session })).json();
  assert.equal(u2Status.plus.active, false);
  assert.equal(u2Status.plus.showBadge, true);

  // Once Plus is activated for u2, PATCH /api/me/entitlement/badge succeeds with 200
  const u2Grant = await req(env, "POST", "/api/me/entitlement/play", {
    session: u2.session,
    host: "localhost",
    body: { purchaseToken: "tok_badge_u2", productId: "tempo_plus_lifetime" },
  });
  assert.equal(u2Grant.status, 200);
  const u2Allowed = await req(env, "PATCH", "/api/me/entitlement/badge", {
    session: u2.session,
    body: { showBadge: false },
  });
  assert.equal(u2Allowed.status, 200);
  const u2AllowedJson = await u2Allowed.json();
  assert.equal(u2AllowedJson.showBadge, false);
  assert.ok(!u2AllowedJson.badges.includes("plus"));
});

test("Ban enforcement: social vs full scope, login includes ban, delete & cron cleanup", async () => {
  const { env, sqlite } = makeEnv();
  const dan = await registerUser(env, "198.51.100.140");
  await setHandle(env, dan, "dan", "Dan");
  const u1 = await registerUser(env, "198.51.100.141");
  const u2 = await registerUser(env, "198.51.100.142");
  await setHandle(env, u1, "alice_ban", "Alice");
  await setHandle(env, u2, "bob_ban", "Bob");
  await befriendByHandle(env, u1, u2, "bob_ban");
  const g = await makeGroup(env, u2, []);
  const dmThread = u1.accountId < u2.accountId ? `dm:${u1.accountId}:${u2.accountId}` : `dm:${u2.accountId}:${u1.accountId}`;

  // Apply social ban to u1
  const socialBanRes = await req(env, "POST", "/api/admin/bans", {
    session: dan.session,
    body: { accountId: u1.accountId, scope: "social", reason: "Cooldown", durationHours: 24 },
  });
  assert.equal(socialBanRes.status, 200);

  // Social ban blocks social writes with ACCOUNT_BANNED
  for (const [method, urlPath, body] of [
    ["POST", `/api/chat/${dmThread}`, { bodyBlob: b64url(new Uint8Array([1, 2])) }],
    ["POST", `/api/chat/${dmThread}/ephemeral`, new Uint8Array([1, 2])],
    ["POST", "/api/friends/request", { handle: "dan" }],
    ["POST", "/api/groups", { nameBlob: b64url(new Uint8Array([1])), entryBlob: b64url(new Uint8Array([2])) }],
    ["POST", `/api/groups/${g.id}/join`, { entryBlob: b64url(new Uint8Array([3])), inviteToken: g.inviteToken }],
    ["PUT", "/api/handles/me", { handle: "alice_new", displayName: "Alice" }],
    ["POST", "/api/t", new Uint8Array([1, 2, 3])],
  ]) {
    const r = await req(env, method, urlPath, { session: u1.session, body });
    assert.equal(r.status, 403, `social ban should block ${method} ${urlPath}`);
    const j = await r.json();
    assert.equal(j.code, "ACCOUNT_BANNED");
    assert.equal(j.ban.scope, "social");
  }

  // Social ban still allows reading chat, vault GET/PUT, profile PUT, and /api/me/status
  assert.equal((await req(env, "GET", `/api/chat/${dmThread}`, { session: u1.session })).status, 200);
  assert.equal((await req(env, "GET", "/api/me/status", { session: u1.session })).status, 200);
  assert.equal((await req(env, "PUT", "/api/me/vault", {
    session: u1.session,
    body: new Uint8Array([1, 2, 3]),
    headers: { "x-tempo-rev": "0" },
  })).status, 200);
  assert.equal((await req(env, "GET", "/api/me/vault", { session: u1.session })).status, 200);
  assert.equal((await req(env, "PUT", "/api/me/profile", {
    session: u1.session,
    body: new Uint8Array([4, 5, 6]),
  })).status, 204);

  // Login includes ban when banned
  const c = await (await req(env, "POST", "/api/auth/challenge", { body: { kind: "login" } })).json();
  const assertion = await buildAssertion(u1.passkey, c.challenge, { signCount: 2 });
  const loginRes = await (await req(env, "POST", "/api/auth/login", {
    body: { challengeId: c.challengeId, credentialId: u1.passkey.credIdB64, response: assertion },
  })).json();
  assert.equal(loginRes.ban.active, true);
  assert.equal(loginRes.ban.scope, "social");

  // Upgrade to full ban
  assert.equal((await req(env, "POST", "/api/admin/bans", {
    session: dan.session,
    body: { accountId: u1.accountId, scope: "full", reason: "Abuse", durationHours: null },
  })).status, 200);
  assert.equal((await req(env, "PUT", "/api/me/vault", {
    session: u1.session,
    body: new Uint8Array([7, 8]),
    headers: { "x-tempo-rev": "1" },
  })).status, 403);
  assert.equal((await req(env, "PUT", "/api/me/profile", {
    session: u1.session,
    body: new Uint8Array([7, 8]),
  })).status, 403);
  // Vault GET and status remain allowed
  assert.equal((await req(env, "GET", "/api/me/vault", { session: u1.session })).status, 200);
  assert.equal((await req(env, "GET", "/api/me/status", { session: u1.session })).status, 200);

  // Cron clears expired bans while keeping permanent ban
  sqlite.prepare(
    "INSERT INTO account_bans (account_id, banned_at, expires_at, reason, scope, banned_by) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(u2.accountId, Date.now() - 10_000, Date.now() - 5_000, "Expired", "social", dan.accountId);
  await worker.scheduled({}, env);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM account_bans WHERE account_id = ?").get(u2.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM account_bans WHERE account_id = ?").get(u1.accountId).n, 1);

  // DELETE /api/me is never blocked even under full ban, and cleans up entitlements, badges, and bans
  env.ALLOW_DEV_ENTITLEMENT = "true";
  env.ENVIRONMENT = "test";
  await req(env, "POST", "/api/me/entitlement/play", {
    session: u1.session,
    host: "localhost",
    body: { purchaseToken: "tok_del_u1", productId: "tempo_plus_lifetime" },
  });
  assert.equal((await req(env, "DELETE", "/api/me", { session: u1.session })).status, 204);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM entitlements WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM account_badges WHERE account_id = ?").get(u1.accountId).n, 0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM account_bans WHERE account_id = ?").get(u1.accountId).n, 0);
});

test("Admin API is strictly guarded and manages stats, accounts, badges, Plus, and bans", async () => {
  const { env } = makeEnv();
  const dan = await registerUser(env, "198.51.100.150");
  await setHandle(env, dan, "dan", "Dan");
  const alice = await registerUser(env, "198.51.100.151");
  await setHandle(env, alice, "alice_admin_test", "Alice");

  // Unauthenticated -> 401
  assert.equal((await req(env, "GET", "/api/admin/stats")).status, 401);
  assert.equal((await req(env, "GET", "/api/admin/accounts")).status, 401);

  // Non-admin -> 403
  assert.equal((await req(env, "GET", "/api/admin/stats", { session: alice.session })).status, 403);
  assert.equal((await req(env, "GET", "/api/admin/accounts", { session: alice.session })).status, 403);
  assert.equal((await req(env, "POST", "/api/admin/badges", { session: alice.session, body: { accountId: alice.accountId, badgeId: "og" } })).status, 403);
  assert.equal((await req(env, "POST", "/api/admin/plus", { session: alice.session, body: { accountId: alice.accountId, active: true } })).status, 403);
  assert.equal((await req(env, "POST", "/api/admin/bans", { session: alice.session, body: { accountId: dan.accountId, scope: "full", reason: "nope" } })).status, 403);

  // Admin can grant/revoke explicit badges (rejecting invalid and "plus")
  assert.equal((await req(env, "POST", "/api/admin/badges", {
    session: dan.session,
    body: { accountId: alice.accountId, badgeId: "not_a_badge" },
  })).status, 400);
  assert.equal((await req(env, "POST", "/api/admin/badges", {
    session: dan.session,
    body: { accountId: alice.accountId, badgeId: "plus" },
  })).status, 400);

  const grantOg = await req(env, "POST", "/api/admin/badges", {
    session: dan.session,
    body: { accountId: alice.accountId, badgeId: "og" },
  });
  assert.equal(grantOg.status, 200);
  assert.ok((await grantOg.json()).badges.includes("og"));

  // Admin can grant & revoke Plus manually
  const grantPlus = await (await req(env, "POST", "/api/admin/plus", {
    session: dan.session,
    body: { accountId: alice.accountId, active: true },
  })).json();
  assert.equal(grantPlus.plus.active, true);
  assert.equal(grantPlus.plus.source, "admin");
  assert.ok(grantPlus.badges.includes("plus"));
  assert.ok(grantPlus.badges.includes("early_supporter"));

  // Admin search distinguishes grantedBadges vs computed badges
  const accts = await (await req(env, "GET", "/api/admin/accounts?q=alice_admin&limit=10&offset=0", {
    session: dan.session,
  })).json();
  assert.equal(accts.total, 1);
  assert.equal(accts.accounts.length, 1);
  const row = accts.accounts[0];
  assert.equal(row.accountId, alice.accountId);
  assert.equal(row.plusActive, true);
  assert.equal(row.plusSource, "admin");
  assert.ok(row.grantedBadges.includes("og"));
  assert.ok(row.grantedBadges.includes("early_supporter"));
  assert.ok(!row.grantedBadges.includes("plus"));
  assert.ok(row.badges.includes("plus"));

  // Revoke badge & Plus
  const revokeOg = await (await req(env, "DELETE", "/api/admin/badges", {
    session: dan.session,
    body: { accountId: alice.accountId, badgeId: "og" },
  })).json();
  assert.ok(!revokeOg.badges.includes("og"));
  const revokePlus = await (await req(env, "POST", "/api/admin/plus", {
    session: dan.session,
    body: { accountId: alice.accountId, active: false },
  })).json();
  assert.equal(revokePlus.plus.active, false);
  assert.ok(!revokePlus.badges.includes("plus"));

  // Refuse self-ban
  assert.equal((await req(env, "POST", "/api/admin/bans", {
    session: dan.session,
    body: { accountId: dan.accountId, scope: "social", reason: "Self test" },
  })).status, 400);

  // Ban & unban alice
  assert.equal((await req(env, "POST", "/api/admin/bans", {
    session: dan.session,
    body: { accountId: alice.accountId, scope: "social", reason: "Warned", durationHours: 12 },
  })).status, 200);
  const stats = await (await req(env, "GET", "/api/admin/stats", { session: dan.session })).json();
  assert.equal(stats.totalAccounts, 2);
  assert.equal(stats.totalHandles, 2);
  assert.equal(stats.activeBans, 1);
  assert.equal(stats.badgeCounts.early_supporter, 1);
  assert.equal(stats.signupsLast7d, 2);
  assert.deepEqual(stats.plusBySource, { play: 0, sponsor: 0, admin: 0 });

  assert.equal((await req(env, "DELETE", `/api/admin/bans/${alice.accountId}`, {
    session: dan.session,
  })).status, 200);
  const aliceAfterUnban = await (await req(env, "GET", "/api/me/status", { session: alice.session })).json();
  assert.equal(aliceAfterUnban.ban, null);
});

test("Admin @dan reserves plus_seq = 0 while non-admin supporters occupy 1..10 for early_supporter", async () => {
  const { env } = makeEnv();
  env.ALLOW_DEV_ENTITLEMENT = "true";
  env.ENVIRONMENT = "test";
  const devReq = (method, urlPath, opts = {}) => req(env, method, urlPath, { ...opts, host: "localhost" });

  const dan = await registerUser(env, "198.51.100.160");
  await setHandle(env, dan, "dan", "Dan");

  // @dan claims Plus -> gets plus_seq === 0 and early_supporter badge
  const danPlus = await (await devReq("POST", "/api/me/entitlement/play", {
    session: dan.session,
    body: { purchaseToken: "play_tok_dan_zero", productId: "tempo_plus_lifetime" },
  })).json();
  assert.equal(danPlus.plus.active, true);
  assert.equal(danPlus.plus.seq, 0);
  assert.ok(danPlus.badges.includes("early_supporter"));
  assert.ok(danPlus.badges.includes("plus"));

  // Next 10 real non-admin supporters get plus_seq 1..10 and all get early_supporter
  for (let i = 1; i <= 10; i++) {
    const u = await registerUser(env, `198.51.100.${160 + i}`);
    const res = await (await devReq("POST", "/api/me/entitlement/play", {
      session: u.session,
      body: { purchaseToken: `play_tok_supporter_${i}`, productId: "tempo_plus_lifetime" },
    })).json();
    assert.equal(res.plus.seq, i, `supporter ${i} should get seq ${i}`);
    assert.ok(res.badges.includes("early_supporter"), `supporter ${i} should get early_supporter`);
    assert.ok(res.badges.includes("plus"));
  }

  // 11th real non-admin supporter gets plus_seq === 11 and does NOT get early_supporter
  const u11 = await registerUser(env, "198.51.100.171");
  const res11 = await (await devReq("POST", "/api/me/entitlement/play", {
    session: u11.session,
    body: { purchaseToken: "play_tok_supporter_11", productId: "tempo_plus_lifetime" },
  })).json();
  assert.equal(res11.plus.seq, 11);
  assert.ok(!res11.badges.includes("early_supporter"), "11th non-admin supporter must NOT get early_supporter");
  assert.ok(res11.badges.includes("plus"));

  // Verify admin stats counts @dan (plus_seq = 0) properly as Plus
  const stats = await (await req(env, "GET", "/api/admin/stats", { session: dan.session })).json();
  assert.equal(stats.plusTotal, 12);
  assert.equal(stats.plusBySource.play, 12);
  assert.equal(stats.badgeCounts.early_supporter, 11);

  // Also verify admin account row reports plusSeq: 0 (not null)
  const danAccts = await (await req(env, "GET", "/api/admin/accounts?q=dan", { session: dan.session })).json();
  assert.equal(danAccts.accounts.length, 1);
  assert.equal(danAccts.accounts[0].plusSeq, 0);
  assert.equal(danAccts.accounts[0].plusActive, true);
});

test("Migration 0008 shifts @dan from 1 to 0 and following supporters down safely without collisions", () => {
  const sqlite = new DatabaseSync(":memory:");
  const migrationsDir = path.resolve(import.meta.dirname, "../migrations");
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  assert.ok(files.includes("0008_admin_seq_zero.sql"));

  // Apply 0001..0007 first
  for (const file of files.filter((f) => f < "0008")) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }

  const now = Date.now();
  sqlite.prepare("INSERT INTO accounts (id, created_at) VALUES (?, ?), (?, ?), (?, ?)").run("acct_dan", now, "acct_u2", now, "acct_u3", now);
  sqlite.prepare("INSERT INTO handles (handle, account_id, display_name, updated_at) VALUES (?, ?, ?, ?), (?, ?, ?, ?), (?, ?, ?, ?)")
    .run("dan", "acct_dan", "Dan", now, "user2", "acct_u2", "User 2", now, "user3", "acct_u3", "User 3", now);
  sqlite.prepare(
    "INSERT INTO entitlements (account_id, plus_active, plus_source, plus_granted_at, plus_seq, show_plus_badge) VALUES (?, 1, 'admin', ?, 1, 1), (?, 1, 'play', ?, 2, 1), (?, 1, 'sponsor', ?, 3, 1)"
  ).run("acct_dan", now, "acct_u2", now, "acct_u3", now);

  // Run 0008 migration
  const mig0008 = fs.readFileSync(path.join(migrationsDir, "0008_admin_seq_zero.sql"), "utf8");
  sqlite.exec(mig0008);

  const seqByAcct = Object.fromEntries(
    sqlite.prepare("SELECT account_id, plus_seq FROM entitlements ORDER BY plus_seq ASC").all().map((r) => [r.account_id, r.plus_seq])
  );
  assert.deepEqual(seqByAcct, { acct_dan: 0, acct_u2: 1, acct_u3: 2 });

  const danBadge = sqlite.prepare("SELECT badge_id FROM account_badges WHERE account_id = 'acct_dan' AND badge_id = 'early_supporter'").get();
  assert.ok(danBadge);

  // Re-running 0008 must be completely idempotent
  sqlite.exec(mig0008);
  const seqAfterRerun = Object.fromEntries(
    sqlite.prepare("SELECT account_id, plus_seq FROM entitlements ORDER BY plus_seq ASC").all().map((r) => [r.account_id, r.plus_seq])
  );
  assert.deepEqual(seqAfterRerun, { acct_dan: 0, acct_u2: 1, acct_u3: 2 });
});




