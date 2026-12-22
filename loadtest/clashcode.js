// ClashCode load test (k6).
//
// Run (from the project folder, with the stack up):
//   docker compose run --rm k6                                  # baseline (about 2.5 minutes)
//   docker compose run --rm -e TEST_PROFILE=smoke k6            # quick 30 s check
//   docker compose run --rm -e TEST_PROFILE=stress k6           # ramps to 200 virtual users
//   add -e TEST_ID=after-cache-fix to label a run in Grafana (defaults to the profile name)
//
// Live results: Grafana "ClashCode — Load test results". A per-endpoint table (p50/p95/p99/errors)
// is printed at the end and saved to loadtest/results/.
//
// Test accounts: loadtest01..10@example.test are created (and verified through Mailpit) on the
// first run. They are local test users only; never run this against production.
import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const MAILPIT = __ENV.MAILPIT_URL || 'http://localhost:8025';
const PROFILE = __ENV.TEST_PROFILE || 'baseline';
const USERS = 10;
const PASSWORD = __ENV.LOADTEST_PASSWORD || 'LoadTest#2026x';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

// Custom metrics
const judgeVerdictTime = new Trend('judge_verdict_seconds', false); // submit -> verdict, end to end
const judgeVerdicts = new Counter('judge_verdicts');
const chatAccepted = new Rate('chat_accepted');

const TWO_SUM_PY = [
  'import sys',
  'd = sys.stdin.read().split()',
  'n = int(d[0]); a = list(map(int, d[1:1 + n])); t = int(d[1 + n])',
  'seen = {}',
  'for i, x in enumerate(a):',
  '    if t - x in seen:',
  '        print(seen[t - x], i)',
  '        break',
  '    seen[x] = i',
].join('\n');

// Every endpoint we call, named the way they appear in Grafana and in the summary table
const ENDPOINTS = [
  'POST /api/auth/login', 'GET /api/auth/me', 'GET /api/profile/me',
  'GET /problems', 'GET /problems/{slug}',
  'GET /chat/global', 'GET /chat/online', 'GET /chat/room/{id}', 'POST /chat/room/{id}',
  'GET /rooms/active', 'GET /rooms/{id}',
  'GET /submissions/user/me', 'POST /submissions', 'GET /submissions/{id}',
];

const PROFILES = {
  smoke: {
    browse: [{ duration: '10s', target: 5 }, { duration: '20s', target: 5 }],
    chatRate: 1, loginRate: 1, judgeEvery: '10s', duration: '30s',
  },
  baseline: {
    browse: [{ duration: '20s', target: 10 }, { duration: '40s', target: 30 }, { duration: '60s', target: 30 }, { duration: '20s', target: 0 }],
    chatRate: 2, loginRate: 1, judgeEvery: '6s', duration: '2m20s',
  },
  stress: {
    browse: [{ duration: '30s', target: 50 }, { duration: '1m', target: 100 }, { duration: '1m', target: 200 }, { duration: '30s', target: 0 }],
    chatRate: 5, loginRate: 3, judgeEvery: '6s', duration: '3m',
  },
};
const P = PROFILES[PROFILE] || PROFILES.baseline;

const thresholds = {
  http_req_failed: ['rate<0.02'],
  'http_req_duration{scenario:browse}': ['p(95)<500'],
  judge_verdict_seconds: ['p(95)<15'],
};
for (const name of ENDPOINTS) {
  // One sub-metric per endpoint so the summary can list p50/p95/p99/errors for each
  thresholds[`http_req_duration{name:${name}}`] = ['p(95)<2000'];
  thresholds[`http_req_failed{name:${name}}`] = ['rate<0.05'];
}

export const options = {
  setupTimeout: '3m',
  // Keep each virtual user's session cookie between iterations (k6 clears cookies every iteration by default)
  noCookiesReset: true,
  // Label for this run in Grafana's "Test run" picker
  tags: { testid: __ENV.TEST_ID || PROFILE },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max', 'count'],
  thresholds,
  scenarios: {
    browse: { executor: 'ramping-vus', exec: 'browse', startVUs: 0, stages: P.browse, gracefulRampDown: '10s' },
    chat: { executor: 'constant-arrival-rate', exec: 'chat', rate: P.chatRate, timeUnit: '1s', duration: P.duration, preAllocatedVUs: 5, maxVUs: 20 },
    logins: { executor: 'constant-arrival-rate', exec: 'logins', rate: P.loginRate, timeUnit: '1s', duration: P.duration, preAllocatedVUs: 3, maxVUs: 10 },
    judge: { executor: 'constant-arrival-rate', exec: 'judge', rate: 1, timeUnit: P.judgeEvery, duration: P.duration, preAllocatedVUs: 3, maxVUs: 6 },
  },
};

// ---------------------------------------------------------------- helpers
const email = (i) => `loadtest${String(i).padStart(2, '0')}@example.test`;
const username = (i) => `loadtest${String(i).padStart(2, '0')}`;

function login(i, jar) {
  return http.post(`${BASE}/api/auth/login`, JSON.stringify({ identifier: username(i), password: PASSWORD }),
    { headers: JSON_HEADERS, jar, tags: { name: 'POST /api/auth/login' } });
}

function latestCode(address) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const res = http.get(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=1`, { tags: { name: 'mailpit' } });
    if (res.status === 200) {
      const msg = (res.json('messages') || [])[0];
      const match = msg && /(\d{6})/.exec(msg.Subject || '');
      if (match) return match[1];
    }
    sleep(0.5);
  }
  return null;
}

/** Makes sure test user i exists and is verified; returns true when it can sign in. */
function ensureUser(i) {
  const jar = new http.CookieJar();
  let res = login(i, jar);
  if (res.status === 200) return true;
  if (res.status === 401) {
    const reg = http.post(`${BASE}/api/auth/register`, JSON.stringify({
      username: username(i), email: email(i), password: PASSWORD, confirmPassword: PASSWORD,
    }), { headers: JSON_HEADERS, jar, tags: { name: 'setup' } });
    if (reg.status !== 201) {
      console.error(`register ${username(i)} failed: ${reg.status} ${reg.body}`);
      return false;
    }
  } else if (res.status !== 403) {
    console.error(`login ${username(i)} failed: ${res.status} ${res.body}`);
    return false;
  }
  const code = latestCode(email(i));
  if (!code) {
    console.error(`no verification email for ${email(i)} (is Mailpit running?)`);
    return false;
  }
  const ver = http.post(`${BASE}/api/auth/verify-email`, JSON.stringify({ email: email(i), code }),
    { headers: JSON_HEADERS, jar, tags: { name: 'setup' } });
  return ver.status === 200;
}

/** Leaves (or closes, as host) any room the user is still in from an earlier run. */
function clearActiveRoom(jar) {
  const res = http.get(`${BASE}/rooms/active`, { jar, tags: { name: 'setup' } });
  if (res.status === 200 && res.json('hasActiveRoom')) {
    const id = res.json('roomId');
    const closed = http.post(`${BASE}/rooms/${id}/close`, null, { jar, tags: { name: 'setup' } });
    if (closed.status >= 400) http.post(`${BASE}/rooms/${id}/leave`, null, { jar, tags: { name: 'setup' } });
  }
}

// ---------------------------------------------------------------- setup / teardown
export function setup() {
  const ready = [];
  for (let i = 1; i <= USERS; i++) if (ensureUser(i)) ready.push(i);
  if (ready.length < 2) throw new Error('Could not prepare test users (see errors above)');

  const jars = {};
  for (const i of ready) {
    jars[i] = new http.CookieJar();
    login(i, jars[i]);
    clearActiveRoom(jars[i]);
  }
  const host = ready[0];

  const problems = http.get(`${BASE}/problems?page=0&size=20`, { jar: jars[host], tags: { name: 'setup' } });
  const list = problems.json('content') || [];
  const twoSum = list.find((p) => p.slug === 'two-sum') || list[0];

  const created = http.post(`${BASE}/rooms`, JSON.stringify({ roomName: 'Load test room', mode: 'SOLO', maxPlayers: 16 }),
    { headers: JSON_HEADERS, jar: jars[host], tags: { name: 'setup' } });
  if (created.status >= 300) throw new Error(`create room failed: ${created.status} ${created.body}`);
  const roomId = created.json('room.id');
  const roomCode = created.json('roomCode');
  for (const i of ready.slice(1)) {
    http.post(`${BASE}/rooms/join`, JSON.stringify({ roomCode }), { headers: JSON_HEADERS, jar: jars[i], tags: { name: 'setup' } });
  }

  return {
    users: ready,
    host,
    roomId,
    problemId: twoSum ? twoSum.id : null,
    slugs: list.map((p) => p.slug).filter(Boolean),
  };
}

export function teardown(data) {
  const jar = new http.CookieJar();
  login(data.host, jar);
  http.post(`${BASE}/rooms/${data.roomId}/close`, null, { jar, tags: { name: 'setup' } });
}

// ---------------------------------------------------------------- per-VU session
let signedIn = false;
function userFor(data) {
  return data.users[(__VU - 1) % data.users.length];
}
function ensureSignedIn(data) {
  if (!signedIn) {
    const res = login(userFor(data), undefined);
    signedIn = check(res, { 'login 200': (r) => r.status === 200 });
  }
}
const get = (path, name) => http.get(`${BASE}${path}`, { tags: { name } });

// ---------------------------------------------------------------- scenarios
export function browse(data) {
  ensureSignedIn(data);
  group('dashboard', () => {
    check(get('/api/auth/me', 'GET /api/auth/me'), { 'me 200': (r) => r.status === 200 });
    get('/api/profile/me', 'GET /api/profile/me');
    get('/chat/global?limit=50', 'GET /chat/global');
    get('/chat/online', 'GET /chat/online');
    get('/rooms/active', 'GET /rooms/active');
  });
  sleep(Math.random() * 1.5 + 0.5);
  group('problems', () => {
    check(get('/problems?page=0&size=10', 'GET /problems'), { 'problems 200': (r) => r.status === 200 });
    if (data.slugs.length) {
      const slug = data.slugs[Math.floor(Math.random() * data.slugs.length)];
      get(`/problems/${slug}`, 'GET /problems/{slug}');
    }
    get('/submissions/user/me?page=0&size=10', 'GET /submissions/user/me');
  });
  sleep(Math.random() * 1.5 + 0.5);
  group('lobby', () => {
    check(get(`/rooms/${data.roomId}`, 'GET /rooms/{id}'), { 'room 200': (r) => r.status === 200 });
    get(`/chat/room/${data.roomId}?limit=50`, 'GET /chat/room/{id}');
  });
  sleep(Math.random() * 2 + 1);
}

export function chat(data) {
  ensureSignedIn(data);
  const res = http.post(`${BASE}/chat/room/${data.roomId}`, JSON.stringify({ content: `load test message ${Date.now()}` }),
    { headers: JSON_HEADERS, tags: { name: 'POST /chat/room/{id}' } });
  // 200 = stored and broadcast; 204/429 = dropped by the per-user chat rate limit (expected when users share accounts)
  chatAccepted.add(res.status === 200);
}

export function logins(data) {
  const i = data.users[Math.floor(Math.random() * data.users.length)];
  const res = login(i, new http.CookieJar());
  check(res, { 'login ok': (r) => r.status === 200 });
}

export function judge(data) {
  if (!data.problemId) return;
  ensureSignedIn(data);
  const started = Date.now();
  const res = http.post(`${BASE}/submissions`, JSON.stringify({
    problemId: data.problemId, language: 'PYTHON', sourceCode: TWO_SUM_PY, mode: 'RUN',
  }), { headers: JSON_HEADERS, tags: { name: 'POST /submissions' } });
  if (res.status === 429) return; // per-user limit (one submission per 5 s)
  if (!check(res, { 'submission accepted': (r) => r.status === 200 || r.status === 201 || r.status === 202 })) return;
  const id = res.json('id');
  for (let i = 0; i < 60; i++) {
    sleep(0.5);
    const s = http.get(`${BASE}/submissions/${id}`, { tags: { name: 'GET /submissions/{id}' } });
    const status = s.json('status');
    if (status && status !== 'PENDING' && status !== 'RUNNING') {
      judgeVerdictTime.add((Date.now() - started) / 1000);
      judgeVerdicts.add(1, { verdict: String(s.json('verdict')) });
      return;
    }
  }
}

// ---------------------------------------------------------------- summary
function fmt(v, unit = 'ms') {
  if (v === undefined || v === null || Number.isNaN(v)) return '-';
  return unit === 'ms' ? `${v.toFixed(1)} ms` : `${(v * 100).toFixed(2)} %`;
}

export function handleSummary(data) {
  const m = data.metrics;
  const rows = ENDPOINTS.map((name) => {
    const d = (m[`http_req_duration{name:${name}}`] || {}).values || {};
    const f = (m[`http_req_failed{name:${name}}`] || {}).values || {};
    return { name, count: d.count || 0, p50: d.med, p95: d['p(95)'], p99: d['p(99)'], max: d.max, avg: d.avg, errors: f.rate };
  }).filter((r) => r.count > 0);

  const vusMax = (m.vus_max || {}).values || {};
  const reqs = (m.http_reqs || {}).values || {};
  const failed = (m.http_req_failed || {}).values || {};
  const judgeT = (m.judge_verdict_seconds || {}).values || {};
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  let md = `# ClashCode load test — ${PROFILE}\n\n`;
  md += `Run at ${new Date().toISOString()} · peak virtual users ${vusMax.value || '-'} · ` +
        `${reqs.count || 0} requests (${(reqs.rate || 0).toFixed(1)} req/s) · errors ${fmt(failed.rate, '%')}\n\n`;
  md += '| Endpoint | Requests | p50 | p95 | p99 | Max | Errors |\n|---|---:|---:|---:|---:|---:|---:|\n';
  for (const r of rows) {
    md += `| ${r.name} | ${r.count} | ${fmt(r.p50)} | ${fmt(r.p95)} | ${fmt(r.p99)} | ${fmt(r.max)} | ${fmt(r.errors, '%')} |\n`;
  }
  if (judgeT.count) {
    md += `\nJudge, submit → verdict: ${judgeT.count} runs · p50 ${judgeT.med.toFixed(2)} s · p95 ${judgeT['p(95)'].toFixed(2)} s · max ${judgeT.max.toFixed(2)} s\n`;
  }
  const failedThresholds = Object.entries(m).filter(([, v]) => v.thresholds && Object.values(v.thresholds).some((t) => !t.ok)).map(([k]) => k);
  md += `\nThresholds: ${failedThresholds.length ? 'FAILED → ' + failedThresholds.join(', ') : 'all passed'}\n`;

  return {
    stdout: '\n' + md + '\n',
    [`/scripts/results/${PROFILE}-${stamp}.md`]: md,
    [`/scripts/results/${PROFILE}-${stamp}.json`]: JSON.stringify(data, null, 2),
  };
}
