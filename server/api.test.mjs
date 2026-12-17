import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import net from 'node:net';

async function freePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('setup, login, session and logout require the edge key', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'softload-panel-test-'));
  const key = 'a'.repeat(64);
  const keyPath = join(dir, 'edge-key');
  writeFileSync(keyPath, key);
  const port = await freePort();
  const startApi = () => spawn(process.execPath, ['--experimental-strip-types', join(import.meta.dirname, 'api.mjs')], {
    env: { ...process.env, PORT: String(port), PANEL_DATA_DIR: dir, PANEL_EDGE_KEY_FILE: keyPath,
      PANEL_RELEASE_SHA: 'c'.repeat(40) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let child = startApi();
  const request = async (path, method = 'GET', data, edge = key, cookie = '', ip = '') => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { 'x-panel-edge-key': edge, 'content-type': 'application/json', cookie, ...(ip ? { 'cf-connecting-ip': ip } : {}) },
      body: data ? JSON.stringify(data) : undefined
    });
    return { response, data: await response.json() };
  };
  const waitForApi = async () => {
    for (let attempt = 0; attempt < 50; attempt++) {
      try { return await request('/session'); }
      catch { await new Promise(resolve => setTimeout(resolve, 50)); }
    }
    throw new Error('Panel API did not start');
  };
  const restartApi = async () => {
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.kill();
    await exited;
    child = startApi();
    await waitForApi();
  };
  try {
    await waitForApi();
    assert.equal((await request('/session', 'GET', undefined, 'wrong')).response.status, 404);
    assert.equal((await request('/session')).data.setupRequired, true);
    assert.equal((await request('/setup', 'POST', { setupToken: 'wrong', password: 'A long password!123' })).response.status, 403);
    const setupToken = readFileSync(join(dir, 'setup-token'), 'utf8').trim();
    assert.equal((await request('/setup', 'POST', { setupToken, password: 'A long password!123' })).response.status, 201);
    assert.equal((await request('/setup', 'POST', { setupToken, password: 'another long password' })).response.status, 409);
    assert.equal((await request('/login', 'POST', { username: 'admin', password: 'wrong' })).response.status, 401);
    const limited = '192.0.2.15';
    for (let i = 0; i < 5; i++)
      assert.equal((await request('/login', 'POST', { username: 'admin', password: 'wrong' }, key, '', limited)).response.status, 401);
    const retry = await request('/login', 'POST', { username: 'admin', password: 'wrong' }, key, '', limited);
    assert.equal(retry.response.status, 429);
    assert.ok(Number(retry.response.headers.get('retry-after')) > 0);
    assert.ok(Number(retry.response.headers.get('retry-after')) <= 5);
    assert.match(retry.data.error, /segundos/);
    const login = await request('/login', 'POST', { username: 'admin', password: 'A long password!123' });
    assert.equal(login.response.status, 200);
    const cookie = login.response.headers.get('set-cookie').split(';')[0];
    assert.ok(!readFileSync(join(dir, 'admin-sessions.json'), 'utf8').includes(cookie.split('=')[1]));
    await restartApi();
    const runtimeVersion=await request('/panel-version','GET',undefined,key,cookie);
    assert.equal(runtimeVersion.response.status,200);
    assert.deepEqual(runtimeVersion.data.current,{state:'running',revision:'c'.repeat(40)});
    assert.equal(runtimeVersion.data.source,'panel-api-process');
    assert.match(login.response.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Strict/);
    assert.equal((await request('/session', 'GET', undefined, key, cookie)).data.authenticated, true);
    assert.equal((await request('/services')).response.status, 401);
    assert.equal((await request('/panel-version')).response.status, 401);
    assert.equal((await request('/repositories/checks')).response.status, 401);
    assert.equal((await request('/repositories/checks', 'POST', {}, key, cookie)).response.status, 404);
    assert.equal((await request('/terminal/ssh/exec', 'POST', { command:'whoami' })).response.status, 401);
    assert.equal((await request('/terminal/ssh/diagnostics', 'POST', {check:'a7-inventory'})).response.status,401);
    const unknownJob='/terminal/ssh/jobs/'+'a'.repeat(32);
    assert.equal((await request('/terminal/ssh/jobs/current')).response.status,401);
    assert.equal((await request(unknownJob+'/retire','POST',{})).response.status,401);
    assert.equal((await request(unknownJob)).response.status,401);
    assert.equal((await request(unknownJob+'/cancel','POST',{})).response.status,401);
    assert.equal((await request('/terminal/ssh/jobs','POST',{command:'printf test',requestId:'a'.repeat(32)})).response.status,401);
    assert.equal((await request('/agents/status')).response.status, 401);
    assert.equal((await request('/agents/projects')).response.status,401);
    assert.equal((await request('/agents/actions/'+('a'.repeat(32))+'/approve','POST',{fingerprint:'b'.repeat(64)})).response.status,401);
    assert.equal((await request('/secrets')).response.status, 401);
    const agents = await request('/agents/status', 'GET', undefined, key, cookie);
    assert.equal(agents.response.status, 200);
    assert.deepEqual(agents.data, { enabled:false, ready:false, projects:[] });
    assert.equal((await request('/agents/tool-calls/'+('a'.repeat(32))+'/result','POST',{result:{success:true}},key,cookie)).response.status,404);
    const secrets = await request('/secrets', 'GET', undefined, key, cookie);
    assert.equal(secrets.response.status, 200);
    assert.equal(secrets.data.enabled, false);
    assert.deepEqual(secrets.data.entries, []);
    const rejected = await request('/secrets', 'POST', {
      name:'gemini-api-key',category:'sistema',label:'Gemini',value:'sensitive-value-1234',password:'A long password!123'
    },key,cookie);
    assert.equal(rejected.response.status,403);
    assert.ok(!JSON.stringify(rejected.data).includes('sensitive-value-1234'));

    assert.equal((await request('/password', 'POST', { currentPassword: 'wrong', newPassword: 'Even longer password 456' }, key, cookie)).response.status, 403);
    assert.equal((await request('/password', 'POST', { currentPassword: 'A long password!123', newPassword: 'Even longer password 456' }, key, cookie)).response.status, 200);
    assert.equal((await request('/session', 'GET', undefined, key, cookie)).data.authenticated, false);
    assert.equal((await request('/login', 'POST', { username: 'admin', password: 'A long password!123' })).response.status, 401);
    const nextLogin = await request('/login', 'POST', { username: 'admin', password: 'Even longer password 456' });
    const nextCookie = nextLogin.response.headers.get('set-cookie').split(';')[0];
    const persisted = join(dir, 'admin-sessions.json');
    const activeSessions = readFileSync(persisted, 'utf8');
    const expired = JSON.parse(activeSessions);
    expired.entries[0][1] = Date.now() - 1;
    writeFileSync(persisted, JSON.stringify(expired));
    assert.equal((await request('/session', 'GET', undefined, key, nextCookie)).data.authenticated, false);
    writeFileSync(persisted, activeSessions);
    assert.equal((await request('/logout', 'POST', undefined, key, nextCookie)).response.status, 200);
    await restartApi();
    assert.equal((await request('/session', 'GET', undefined, key, nextCookie)).data.authenticated, false);
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('malformed or null JSON bodies are rejected with 400, never an internal error', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'softload-panel-badjson-'));
  const key = 'b'.repeat(64);
  const keyPath = join(dir, 'edge-key');
  writeFileSync(keyPath, key);
  const port = await freePort();
  const child = spawn(process.execPath, ['--experimental-strip-types', join(import.meta.dirname, 'api.mjs')], {
    env: { ...process.env, PORT: String(port), PANEL_DATA_DIR: dir, PANEL_EDGE_KEY_FILE: keyPath },
    stdio: ['ignore', 'ignore', 'ignore']
  });
  const post = async (path, raw) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: 'POST', headers: { 'x-panel-edge-key': key, 'content-type': 'application/json' }, body: raw
    });
    return { status: response.status, data: await response.json() };
  };
  try {
    for (let attempt = 0; attempt < 50; attempt++) {
      try { await fetch(`http://127.0.0.1:${port}/session`, { headers: { 'x-panel-edge-key': key } }); break; }
      catch { await new Promise(resolve => setTimeout(resolve, 50)); }
    }
    for (const raw of ['null', '{bad', '']) {
      const attempt = raw === '' ? undefined : raw;
      const setup = await post('/setup', attempt);
      // An empty body is valid JSON ({}) and is rejected by validation (403), not as malformed input.
      assert.equal(setup.status, raw === '' ? 403 : 400, `setup ${JSON.stringify(raw)}`);
    }
    const setupToken = readFileSync(join(dir, 'setup-token'), 'utf8').trim();
    assert.equal((await post('/setup', JSON.stringify({ setupToken, password: 'A long password!123' }))).status, 201);
    for (const raw of ['null', '{bad']) assert.equal((await post('/login', raw)).status, 400, `login ${raw}`);
    // Malformed bodies must not consume the brute-force budget or break valid login afterwards.
    assert.equal((await post('/login', JSON.stringify({ username: 'admin', password: 'A long password!123' }))).status, 200);
  } finally {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});
