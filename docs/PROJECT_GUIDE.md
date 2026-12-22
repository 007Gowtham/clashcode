# ClashCode: complete project guide

Last updated: 10 Dec 2026
## Overview

ClashCode is a real-time multiplayer coding contest platform: friends create a room, solve the same problems against the clock, and a sandboxed judge scores every submission live.

A player registers with email verification, picks a nickname and avatar, and chats in the global lobby. A host creates a room (solo, or squads of up to 4), picks problems and starts the contest. Submissions run in an isolated Docker sandbox, and the leaderboard updates over WebSockets.

Headline numbers: 95 backend tests pass; a load test held 211 concurrent users at 214 requests/s with 0.01% errors and read-endpoint p95 at or under 35 ms (on one laptop).

![ClashCode architecture](images/architecture.png)

The browser loads pages from Netlify and calls the API and WebSocket on EC2 through nginx; everything inside EC2 talks over the Docker network, and SQS and Gemini (dashed) are designed but not yet wired in the repository.

### What is built and what is not

| Part | Status in the repository | Where |
| --- | --- | --- |
| Backend: auth, profiles, rooms, problems, judge, chat | Built and tested (95 tests) | Sections 4–7 |
| Frontend (Next.js) | Built | Section 2 |
| Docker judge sandbox on a private Docker daemon | Built | Section 5 |
| Judge queue, in-process worker pool (`DevJudgeQueue`) | Built, used today | Section 5 |
| Judge queue on AWS SQS (`AwsSqsJudgeQueue`) | Interface and a stub that only logs; needs the AWS SDK wiring in section 5 | Section 5 |
| Monitoring (Prometheus, Grafana) and k6 load tests | Built | Section 10 |
| EC2, nginx, Netlify, GitHub Actions | Configured outside the repository; no workflow or nginx files are committed | Section 3 |
| Gen AI question generator and RAG contest summary (Gemini Flash) | Designed in sections 8–9; no AI code in the repository yet | Sections 8–9 |

Interviewers often open the repository. Describe each part by its real status above, or commit the missing pieces (SQS wiring, workflow file, nginx config, AI module) before the interview.

## Tech stack and tools

The stack is Spring Boot 3.3 (Java 21) behind a Next.js 16 frontend, with Postgres for data, STOMP WebSockets for live updates and Docker for running untrusted code.

| Layer | Tool | Why this choice |
| --- | --- | --- |
| Frontend | Next.js 16 (App Router), React 19, Tailwind CSS v4 | File-based routing, fast dev server (Turbopack), utility CSS for a consistent theme |
| Frontend fonts and UI | next/font (Plus Jakarta Sans, Inter, JetBrains Mono), custom SVG icons and avatars | No layout shift, fonts self-hosted at build time |
| Code editor | Custom editor component with its own syntax highlighting (no editor library) | Small bundle and full control of the look; live updates use @stomp/stompjs and sockjs-client |
| Backend | Spring Boot 3.3.5, Java 21, Spring Web, Spring Security, Spring Data JPA (Hibernate 6.5) | Mature, typed, strong security and data tooling |
| Auth | JWT (JJWT, HS256) in an HttpOnly cookie, BCrypt password hashes | No token in JavaScript reach; stateless servers |
| Real time | Spring WebSocket + STOMP (SockJS fallback), in-memory simple broker | Topic-based pub/sub for rooms, chat and leaderboards |
| Database | PostgreSQL 16 | Relational data (users, rooms, teams, submissions) with row locks for joins |
| Cache / broker (planned) | Redis 7 | Running; reserved for caching and a shared broker when scaling out |
| Judge | Docker sandbox inside a private Docker-in-Docker daemon | Player code never touches the host Docker |
| Queue | `JudgeQueue` interface: in-process worker pool today, AWS SQS stub for production | Decouples HTTP requests from code execution |
| Email | Spring Mail; Mailpit locally, any SMTP provider in production | Verification and password-reset codes |
| Monitoring | Micrometer, Prometheus, Grafana, postgres-exporter, redis-exporter, cAdvisor | Live p50/p95/p99, errors, queries, caches |
| Load testing | k6 (results pushed to Prometheus) | Scripted virtual users, per-endpoint thresholds |
| Tests | JUnit 5, Mockito, Spring MockMvc, H2 (tests), Testcontainers available | 95 automated backend tests |
| AI (designed) | Google Gemini Flash (free tier) via REST | Question generation and contest summaries |
| Hosting (described by the owner) | Netlify (frontend), AWS EC2 Ubuntu (backend), nginx, GitHub Actions | Free-tier friendly deployment |

## Deployment: Netlify, EC2, nginx, SQS, GitHub Actions

The frontend is a static-plus-server Next.js build on Netlify; the API runs on one AWS EC2 Ubuntu (free tier) instance behind nginx, which terminates HTTPS and spreads traffic across backend processes. The server files below are the reference setup; keep them in the repository so they match what runs.

### Request path

1. The browser loads the site from Netlify's CDN (`https://<site>.netlify.app` or a custom domain).
2. API calls and the WebSocket go to `https://api.<domain>`, which points at the EC2 Elastic IP.
3. nginx on EC2 terminates TLS (Let's Encrypt certificate via certbot) and forwards to the backend containers on `127.0.0.1:8080` (and `:8082` for a second instance).
4. The backend reaches Postgres, Redis, Mailpit/SMTP and the private judge daemon over the Docker network; none of those ports are public.
5. Submissions go into the judge queue (in-process today; AWS SQS in the production design, section 5).

### nginx (reverse proxy and load balancing)

```nginx
upstream clashcode_backend {
    ip_hash;                    # same client -> same instance (WebSocket + in-memory state)
    server 127.0.0.1:8080;
    server 127.0.0.1:8082;      # optional second backend container
}

server {
    listen 80;
    server_name api.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.example.com;
    ssl_certificate     /etc/letsencrypt/live/api.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.example.com/privkey.pem;
    client_max_body_size 1m;    # code submissions are capped at 64 KB anyway

    location /ws {              # WebSocket upgrade for STOMP
        proxy_pass http://clashcode_backend;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://clashcode_backend;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

- `ip_hash` keeps a client on one instance. This matters because chat, presence, login rate limits and the WebSocket broker are in memory per instance today.
- With two instances, a chat message published on instance A does not reach subscribers on instance B. The fix for real scale is a shared broker (Redis pub/sub or RabbitMQ STOMP relay) and Redis-backed rate limits.
- Set `FORWARD_HEADERS_STRATEGY=native` on the backend so it sees the real client IP from nginx; otherwise every user shares one IP and the per-IP login limit locks everyone out together.

### Backend production settings (EC2 `.env`)

| Variable | Value | Why |
| --- | --- | --- |
| `APP_ENV` | `production` | Startup refuses unsafe defaults (`ProductionSafetyCheck`) |
| `JWT_SECRET` | 48+ random bytes (`openssl rand -base64 48`) | Signs session tokens |
| `JWT_COOKIE_SECURE` | `true` | Cookie only over HTTPS |
| `JWT_COOKIE_SAME_SITE` | `None` when the API domain differs from the Netlify domain, else `Lax` | Cross-site cookies need `SameSite=None; Secure` |
| `CORS_ALLOWED_ORIGINS` | `https://<site>.netlify.app` | Only the real frontend may call the API or open sockets |
| `MAIL_HOST`, `MAIL_USERNAME`, `MAIL_PASSWORD` | SMTP provider (for example Amazon SES) | Verification and reset codes |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL` (Netlify) | `https://api.<domain>`, `https://api.<domain>/ws` | Baked into the browser bundle at build time |

### Free-tier constraints on EC2

- A t2.micro / t3.micro has 1 GB RAM; the JVM, Postgres and the judge daemon do not all fit comfortably. Add a 2 GB swap file and cap the JVM (`-XX:MaxRAMPercentage=50`).
- The judge is the heaviest part (one container per submission). On free tier keep `CLASHCODE_JUDGE_WORKERS=1`; move judging to separate workers fed by SQS when traffic grows.
- Back up Postgres with a daily `pg_dump` to S3, or move to RDS free tier.

### CI/CD with GitHub Actions

1. On every push and pull request: check out, set up Java 21, run `./mvnw test` (95 tests), and lint the frontend.
2. On push to `main`: build the backend image, connect to EC2 over SSH with a deploy key stored in GitHub Secrets, pull the new code, and run `docker compose up -d --build backend`.
3. Health gate: call `https://api.<domain>/readyz` until it returns `UP`; fail the job (and keep the old container logs) if it does not within 2 minutes.
4. Netlify builds the frontend itself from the same `main` branch, with `NEXT_PUBLIC_API_URL` set in Netlify's environment settings.

```yaml
# .github/workflows/deploy.yml (reference)
name: ci-deploy
on:
  push: { branches: [main] }
  pull_request:
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { distribution: temurin, java-version: '21', cache: maven }
      - run: cd backend && ./mvnw -B test
  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: appleboy/ssh-action@v1.0.3
        with:
          host: ${{ secrets.EC2_HOST }}
          username: ubuntu
          key: ${{ secrets.EC2_SSH_KEY }}
          script: |
            cd ~/clashcode && git pull --ff-only
            docker compose up -d --build backend
            for i in $(seq 1 24); do curl -fs http://localhost:8080/readyz && exit 0; sleep 5; done; exit 1
```

## API endpoints: tools and logic

The backend exposes 52 REST endpoints and 2 STOMP message handlers across 8 controllers. Every request passes the same chain: nginx → Spring Security filter (JWT cookie + token-version check) → controller with `@Valid` DTO validation → transactional service → JPA repository → Postgres. Errors leave through two `@RestControllerAdvice` handlers as consistent JSON (`status`, `error`, `code`, `message`).

Common tools behind every endpoint: Spring Security, Jakarta Bean Validation, Spring Data JPA, Micrometer timers (per-endpoint p50/p95/p99), and an in-memory sliding-window rate limiter for auth.

### Auth (`/api/auth`)

| Endpoint | Access | Logic |
| --- | --- | --- |
| `POST /register` | Public, 10 per IP per hour | Validate DTO → password policy (8–72 chars, letter + digit, not common, no username) → case-insensitive unique username, unique email → BCrypt hash → save with `emailVerified=false` → issue 6-digit code → email it |
| `POST /login` | Public | Lockout check (5 fails per account, 30 per IP, 15 min) → BCrypt check (a dummy hash for unknown users so timing reveals nothing) → unverified: new code + `403 EMAIL_NOT_VERIFIED` → else JWT with role and token version in an HttpOnly cookie |
| `POST /verify-email` | Public | Consume code (HMAC-SHA256 stored, 15 min expiry, 5 tries, single use) → mark verified → set cookie (signed in) |
| `POST /resend-verification` | Public, 1/min and 6/h per email | Same answer whether or not the account exists (no account enumeration) |
| `POST /forgot-password` | Public, 1/min and 5/h per email | Emails a reset code if the account exists; same answer either way |
| `POST /reset-password` | Public | Policy check first (a weak password does not burn the code) → consume code → new BCrypt hash → `tokenVersion + 1` signs out every session → notice email → clear cookie |
| `POST /change-password` | Signed in | Current password check (5 wrong per 15 min) → policy → `tokenVersion + 1` → new cookie for this session only → notice email |
| `POST /logout` | Public | Expire the cookie |
| `GET /me` | Signed in | Account + profile (nickname, avatar, profile complete) |

### Profile (`/api/profile`)

| Endpoint | Access | Logic |
| --- | --- | --- |
| `GET /me` | Signed in | Nickname, avatar, when the nickname can next change |
| `PUT /me` | Signed in | Nickname 3–20 chars (regex), first choice free then 30-day cooldown; avatar must be one of 6 keys |
| `GET /avatars` | Signed in | The allowed avatar keys |

### Chat (`/chat`, STOMP `/app`)

| Endpoint | Access | Logic |
| --- | --- | --- |
| `GET /chat/global?limit=` | Signed in | Newest N (max 100), returned oldest first, with display names and avatars |
| `POST /chat/global` | Signed in | Trim, cap 500 chars, 800 ms per-user limit → save → broadcast to `/topic/chat.global` |
| `GET /chat/online` | Signed in | Users with an open WebSocket (presence map), max 200, sorted by name |
| `GET /chat/room/{roomId}` | Active room members | Same as global, scoped to the room |
| `POST /chat/room/{roomId}` | Active room members | Save → broadcast to `/topic/room.{id}.chat` |
| STOMP `/app/chat.global`, `/app/chat.room.{roomId}` | Socket user | Same logic over the socket; REST is the fallback |

### Rooms and teams (`/rooms`)

| Endpoint | Access | Logic |
| --- | --- | --- |
| `GET /rooms` | Signed in | Paged list of rooms that can be joined |
| `POST /rooms` | Signed in | One active room per user → generate room code → creator becomes host (admin) |
| `POST /rooms/join` | Signed in | Find by code → refuse deleted, ended, already-started or kicked → row lock (`PESSIMISTIC_WRITE`) so two joins cannot overfill → add member → broadcast versioned room event |
| `GET /rooms/active` | Signed in | The caller's current room (code only for the host) |
| `GET /rooms/{id}` | Members | Snapshot: room, teams, members with nicknames/avatars; room code only for the host, team code only for that team's captain or the host |
| `POST /rooms/{id}/leave` | Members | Not allowed once the contest started |
| `POST /rooms/{id}/start` | Host | Needs picked problems → `IN_PROGRESS`, `endsAt = now + duration` → broadcast |
| `POST /rooms/{id}/close` | Host | Close the room for everyone |
| `POST /rooms/{id}/kick/{userId}` | Host | Remove and block rejoin |
| `POST /rooms/{id}/teams` | Members (team rooms) | Create a squad, caller becomes captain, team code generated |
| `POST /rooms/{id}/teams/join` | Members | Join by team code, max 4 (row lock on the team) |
| `POST /rooms/{id}/teams/{teamId}/leave`, `DELETE /rooms/{id}/teams/{teamId}`, `POST /rooms/{id}/teams/{teamId}/kick/{userId}` | Member / captain / host | Leave, delete, or remove a squad member |
| `POST /rooms/{roomId}/problems` | Host, room `WAITING` | Pick contest problems; each is frozen (copied with all tests) so later edits cannot change a running contest |
| `GET /rooms/{roomId}/problems` | Members, after start | Problems stay hidden until the contest starts |

A scheduler runs every 3 s and ends contests whose `endsAt` has passed, then broadcasts the new state.

### Problems (`/problems`) and admin (`/admin/problems`)

| Endpoint | Access | Logic |
| --- | --- | --- |
| `GET /problems?difficulty=&tag=&page=&size=` | Signed in | Published problems only, filtered and paged |
| `GET /problems/{slug}` | Signed in | Statement, samples, starter code; hidden tests are never returned |
| `POST /admin/problems`, `PUT /admin/problems/{id}`, `DELETE /admin/problems/{id}` | Admin | Create (unique slug), edit, delete drafts |
| `GET /admin/problems`, `GET /admin/problems/{id}` | Admin | Paged list and detail, drafts included |
| `POST /admin/problems/{id}/publish` | Admin | Validation gate before players can see it (for example, it must have test cases) |
| `POST`/`GET /admin/problems/{id}/testcases`, `PUT`/`DELETE /admin/problems/{id}/testcases/{tcId}` | Admin | Sample and hidden test cases |
| `POST /admin/problems/{id}/starter-codes` | Admin | Starter code per language |

### Submissions and judge (`/submissions`)

| Endpoint | Access | Logic |
| --- | --- | --- |
| `POST /submissions` | Signed in | 1 submission per 5 s per user, max 50 per problem → contest rules (member, `IN_PROGRESS`, problem in contest) or practice rule (published) → save `PENDING` → enqueue after the transaction commits (section 5) |
| `GET /submissions/{id}` | Owner | Status, verdict, runtime, memory, passed tests, compiler output |
| `GET /submissions/user/me` | Signed in | Paged history |
| `GET /submissions/room/{roomId}` | Members | Room submissions |
| `GET /submissions/room/{roomId}/leaderboard` | Members | Scores per player or team |
| `GET /submissions/room/{roomId}/results` | Members | Final results and awards |

### Health and metrics

| Endpoint | Access | Logic |
| --- | --- | --- |
| `GET /livez`, `GET /readyz` | Public | Load balancer and deploy health checks |
| `GET /actuator/**` on port 8080 | Admin only | Locked down |
| `GET /actuator/prometheus` on port 8081 | Docker network only | Prometheus scrapes it every 5 s; never published |

Planned AI endpoints are in sections 8 and 9.

## Judge pipeline: queue, workers, sandbox

Code never runs inside the HTTP request: `POST /submissions` saves a `PENDING` row and returns at once (p95 31 ms at 41 users), and a worker judges it in a locked-down Docker container; the measured submit-to-verdict time was 0.52 s p50 and 2.27 s p95 at 211 users.

### Steps

1. **Accept:** validate limits and contest rules, save the submission as `PENDING`, and publish its ID to the `JudgeQueue` after the database transaction commits (so a worker never reads a row that is not saved yet).
2. **Queue:** today `DevJudgeQueue` (a bounded thread pool, default 100 waiting, workers = CPU cores − 1, `QueueFullException` → 503 when full). In production the same interface is backed by AWS SQS (below).
3. **Prepare:** the worker loads the submission, the problem (or the frozen contest copy) and its test cases, and writes the code and inputs to a shared work folder.
4. **Run:** one `docker run` per submission on the private judge daemon; the container compiles once, then runs every test case with the problem's time and memory limits.
5. **Verdict:** compile error → `COMPILE_ERROR` with the compiler log; per test: wrong output → `WRONG_ANSWER`, timeout → `TIME_LIMIT_EXCEEDED`, out-of-memory kill → `MEMORY_LIMIT_EXCEEDED`, crash → `RUNTIME_ERROR`; all pass → `ACCEPTED`. `RUN` mode uses sample tests; `SUBMIT` mode uses all tests and stops early after a crash or timeout.
6. **Score:** `SUBMIT` + `ACCEPTED` earns the problem's points; anything else scores 0.
7. **Notify:** the result goes to the user's private queue, and the room leaderboard is pushed on `/topic/room.{id}.leaderboard`.

### Sandbox flags (from `DockerSandboxRunner`)

| Flag | Protects against |
| --- | --- |
| `--network none` | Stealing data or attacking other hosts |
| `--cpus 1.0`, `--memory` = limit, `--memory-swap` = limit | One submission starving the server |
| `--pids-limit 128` | Fork bombs |
| `--cap-drop ALL`, `--security-opt no-new-privileges` | Privilege escalation |
| `--read-only` + `--tmpfs /tmp:size=64m` | Writing to the image or filling the disk |
| A private Docker-in-Docker daemon (`judge-dind`) | Player code ever touching the host's Docker or other projects' containers |

### AWS SQS design (production)

The repository has the interface and a stub (`AwsSqsJudgeQueue`, Spring profile `prod`) that only logs. The full version:

- **Standard queue** `clashcode-submissions` plus a dead-letter queue (`maxReceiveCount = 3`). FIFO is not needed: submissions are independent, and the judge is idempotent.
- **Producer** (API server): `sendMessage` with the submission ID as the body.
- **Consumer** (worker, can be a separate EC2): long polling (`waitTimeSeconds = 20`), visibility timeout 120 s (longer than the slowest judge), delete the message only after the result is saved.
- **Idempotency:** SQS delivers at least once, so the worker skips any submission whose status is no longer `PENDING`.
- **Credentials:** an IAM role on the EC2 instance; no access keys in code or `.env`.

```java
// Producer (replace the stub's publish body)
sqs.sendMessage(SendMessageRequest.builder()
        .queueUrl(queueUrl)
        .messageBody(submissionId.toString())
        .build());

// Consumer loop on the worker
while (running) {
    var msgs = sqs.receiveMessage(ReceiveMessageRequest.builder()
            .queueUrl(queueUrl).maxNumberOfMessages(5).waitTimeSeconds(20)
            .visibilityTimeout(120).build()).messages();
    for (var m : msgs) {
        UUID id = UUID.fromString(m.body().trim());
        judgeService.judge(id);   // no-op if not PENDING
        sqs.deleteMessage(b -> b.queueUrl(queueUrl).receiptHandle(m.receiptHandle()));
    }
}
```

Why a queue at all: a contest start can bring 50+ submissions in seconds. The queue absorbs the burst, the API stays fast, and judge workers can be added without touching the API.

## Real time: WebSocket, presence, chat

Live updates use STOMP over WebSocket (SockJS fallback) on `/ws`, with Spring's in-memory simple broker; the browser subscribes to topics and the server pushes room, chat and leaderboard events.

| Topic | Who can subscribe | Carries |
| --- | --- | --- |
| `/topic/chat.global` | Any signed-in user | Global chat messages |
| `/topic/room.{id}` | Active members of that room | Versioned room events: joins, leaves, team changes, start, end |
| `/topic/room.{id}.chat` | Active members | Room chat |
| `/topic/room.{id}.leaderboard` | Active members | Score updates after each judged submission |
| `/user/queue/...` | That user only | Their own submission results and kicks |

- **Handshake auth:** `JwtHandshakeInterceptor` reads the same HttpOnly JWT cookie (or an `Authorization` header for non-browser clients), checks the token version, and rejects tokens in the URL.
- **Origin check:** sockets are accepted only from `CORS_ALLOWED_ORIGINS`, so another site cannot open a socket with a user's cookie.
- **Subscription guard:** `RoomSubscriptionInterceptor` blocks `/topic/room.{id}*` for anyone who is not an active member, so kicked or departed users stop receiving room events.
- **Versioned events:** every room change bumps `room.version`; events carry it. The client treats an event as a signal and re-fetches the room snapshot over REST, so a missed or out-of-order message cannot leave the screen wrong; the version lets a future client skip stale events without a fetch.
- **Presence:** `PresenceService` maps each user to their open socket sessions; a user is online while at least one session is open. The online-players list reads this map.
- **Chat path:** REST or STOMP → validate (500 chars, 800 ms per-user limit) → save → broadcast. History loads over REST so a reconnecting client catches up.
- **Scaling limit:** the broker and presence live in one JVM. More than one backend instance needs a shared broker (RabbitMQ STOMP relay or Redis pub/sub) and shared presence (Redis).

## Security design

Security rests on four layers: who you are (verified email, BCrypt, JWT with revocation), what you may see (room and team code rules), what you may run (the sandbox), and safe deployment defaults (startup checks).

| Area | Control | Detail |
| --- | --- | --- |
| Passwords | BCrypt + policy | 8–72 chars (BCrypt's 72-byte limit), letter + digit, common passwords and the username refused |
| Sessions | JWT (HS256) in an HttpOnly, SameSite cookie | JavaScript cannot read it; `Secure` in production |
| Revocation | `tokenVersion` claim (`tv`) checked on every request | Password change or reset bumps the version, so every older token fails at once; lookups cached 30 s (99.1% hit rate under load) |
| Email codes | 6 digits, HMAC-SHA256 stored, 15 min, 5 tries, single use | A database leak does not reveal live codes |
| Brute force | Sliding-window limiter | Login: 5 fails per account and 30 per IP per 15 min; codes: 1/min, 6/h per email; sign-up: 10/h per IP |
| Enumeration | Same answers and timing | Resend and forgot-password always answer the same; unknown users still pay a BCrypt check |
| Access rules | Server-side checks | Room code visible only to the host, team code only to captain and host; contest problems hidden until start; hidden tests never sent to clients |
| Concurrency | `PESSIMISTIC_WRITE` row locks | Two players cannot join the last seat or a full squad at once |
| Untrusted code | Docker sandbox on a private daemon | No network, CPU/memory/process caps, read-only filesystem, no capabilities |
| WebSockets | Cookie auth, origin allow-list, subscription guard | No tokens in URLs; non-members cannot listen to a room |
| Endpoints | Actuator locked | Health public; metrics only on internal port 8081 |
| Headers | Spring Security | `X-Frame-Options: DENY`, `nosniff`, strict referrer, HSTS over HTTPS |
| Config | `ProductionSafetyCheck` | With `APP_ENV=production` the app refuses to start on the dev JWT secret, insecure cookies, no SMTP or localhost CORS |
| Admin account | No default password | The seeded `clash_admin` can sign in only if `ADMIN_PASSWORD` is set |
| Secrets | `.env` git-ignored, `.env.example` committed | No secrets in the repository |

Known gaps: rate limits and the session cache are per instance (move to Redis when scaling out), and access tokens last 24 h without refresh rotation.

## Generative AI: question generation (Gemini Flash)

An admin describes a problem (topic, difficulty, limits) and Gemini Flash drafts the whole problem as JSON; the backend then proves it correct in the judge sandbox and saves it as a DRAFT that a human publishes. The model writes; the sandbox decides what is true.

### Endpoints

| Endpoint | Access | Logic |
| --- | --- | --- |
| `POST /admin/ai/problems` | Admin, 20 per day | Body `{topic, difficulty, constraints, languages}` → create an `ai_jobs` row → return `202 {jobId}` at once |
| `GET /admin/ai/jobs/{id}` | Admin | `QUEUED` / `RUNNING` / `DONE` / `FAILED`, the validation report, the new draft's ID, tokens used |

The work runs in the background because a Gemini call plus sandbox checks takes 10–60 s, longer than nginx and browser timeouts should be. The admin page polls the job every 2 s.

### Steps

1. **Prompt:** a fixed system instruction ("you write competitive programming problems; output only JSON matching the schema; tests must respect the constraints") plus the admin's inputs. Prompt text lives in `resources/prompts/` and is versioned in Git.
2. **Call Gemini Flash** over REST (`POST .../v1beta/models/<flash model>:generateContent`, API key in the `x-goog-api-key` header, read from the `GEMINI_API_KEY` environment variable) with `generationConfig.responseMimeType = "application/json"` and a `responseSchema`, so the reply is guaranteed JSON of the right shape.
3. **Parse** into a `GeneratedProblem` record: title, slug, statement (Markdown), input and output format, constraints, 2 examples, editorial, reference solution (Python), brute-force solution, starter code for 4 languages, tags, about 15 test inputs.
4. **Validate in the sandbox** (the step that makes it trustworthy):
   1. Run the reference solution on every test input; the *expected outputs come from this run*, never from the model.
   2. Run the brute-force solution on the small inputs; both must agree on every one.
   3. Run the largest input and check it finishes under the time limit.
   4. Check the slug and title are not already used (and, later, embedding similarity to existing problems).
5. **Self-repair, once:** if a check fails, send Gemini the failure ("reference and brute force disagree on test 7: input …, outputs …") and ask for a corrected JSON; still failing → job `FAILED` with the report.
6. **Save as DRAFT** through the existing `AdminProblemService` (same code path as a hand-written problem) with sample and hidden tests.
7. **Human review:** the admin opens the draft, edits anything, and presses Publish; the normal publish gate applies. Nothing generated is ever published automatically.

### Code sketch (Spring `RestClient`)

```java
Map<String, Object> body = Map.of(
    "systemInstruction", Map.of("parts", List.of(Map.of("text", systemPrompt))),
    "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", userPrompt)))),
    "generationConfig", Map.of(
        "temperature", 0.7,
        "responseMimeType", "application/json",
        "responseSchema", PROBLEM_SCHEMA));

JsonNode res = rest.post()
    .uri("https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent", model)
    .header("x-goog-api-key", apiKey)
    .body(body)
    .retrieve().body(JsonNode.class);

String json = res.at("/candidates/0/content/parts/0/text").asText();
GeneratedProblem p = mapper.readValue(json, GeneratedProblem.class);
int inTok  = res.at("/usageMetadata/promptTokenCount").asInt();
int outTok = res.at("/usageMetadata/candidatesTokenCount").asInt();
```

### Guardrails

- Admin only, a daily quota, and `AI_ENABLED=false` turns the feature off.
- Statements are Markdown rendered safely on the frontend (no raw HTML), so a generated statement cannot inject script.
- Free-tier limits: Gemini's free tier has per-minute and per-day request caps, so the job retries with back-off on HTTP 429. Check Google's terms for the free tier: prompts may be used to improve Google's products, so never send personal data (only problem topics).
- The model name is configuration (`GEMINI_MODEL`), so moving to a newer Flash model is a config change.

### Metrics

`ai_requests_total{feature="generate",status}`, `ai_request_seconds` (p50/p95), `ai_tokens_total{type="in|out"}`, and the share of jobs that pass validation on the first try. All appear in Grafana next to the API metrics.

## RAG: contest summary (Gemini Flash)

When a contest ends, the backend retrieves that contest's own facts from Postgres, puts them in the prompt, and Gemini Flash writes one learning summary that every player in the room reads. It is generated once per contest and stored, so 30 players cost one AI call.

### Why RAG and not just "ask the model"

The model knows nothing about this contest: who played, which problems, where people failed. Retrieval-Augmented Generation fetches those facts first (Retrieve), places them in the prompt (Augment), and asks the model to write only from them (Generate). That grounds the text in real data and stops invented numbers.

### Endpoints

| Endpoint | Access | Logic |
| --- | --- | --- |
| (event) contest ended | System | The 3-second scheduler ends the contest → publishes `ContestEndedEvent` → a summary job is queued |
| `GET /rooms/{id}/summary` | Room members, after the contest | `{status, summary}` from `contest_summaries`; `PENDING` while it is being written |
| `POST /rooms/{id}/summary/regenerate` | Host or admin | Queue a fresh run (for example after a failure) |

### Retrieve: what is fetched (SQL by room ID)

| Source | Used for |
| --- | --- |
| Room: duration, player count, mode | The headline |
| Frozen contest problems: statement, constraints, tags, editorial | Explaining what each problem asked and its key idea |
| Per-problem stats: attempts, % solved, verdict counts, fastest solve | Highlights and "where people struggled" |
| Final standings (nicknames, scores) | Congratulating the top players |
| Up to 3 failed submissions per problem, one per common verdict, cut to 60 lines | Finding the common mistakes; never quoted in the summary |
| Later (v2): concept notes found by vector search (pgvector + a Gemini embedding model) | Linking each problem to a short guide on its technique |

Hidden test data is never retrieved, so it cannot appear in the summary.

### Augment: the prompt

- A system instruction: "Write a friendly post-contest summary for every player. Use only the facts given. Do not quote any player's code. Do not invent numbers."
- The facts as compact JSON (about 5–20k tokens), most important first, so a large contest is cut from the bottom.
- A `responseSchema`: `headline`, `highlights[]`, `problems[]` (`whatItAsked`, `keyIdea`, `approachSteps[]`, `complexity`, `commonMistakes[]`, `tip`), `takeaways[]`, `practiceNext[]`.

### Generate, check, store, deliver

1. Call Gemini Flash (same client as section 8) with JSON output.
2. Check: valid JSON, every problem covered, length limits. Numbers shown on the page (solve rates, verdict counts) are rendered from the database, not from the model's text, so they cannot be wrong.
3. Save to `contest_summaries` (room ID, status, summary JSON, model, prompt version, tokens in and out).
4. Push `ROOM_SUMMARY_READY` on `/topic/room.{id}`; the results page shows a **Contest summary** tab with the headline, highlights, one card per problem and "practise next".
5. On failure or a free-tier 429: retry with back-off; meanwhile the tab shows the plain statistics.

### Retrieval example

```sql
SELECT s.problem_id, s.verdict, COUNT(*) AS n
FROM submissions s
WHERE s.room_id = :roomId AND s.mode = 'SUBMIT'
GROUP BY s.problem_id, s.verdict;
```

### Quality checks

A fixture of 10 recorded contests is summarised after each prompt change and checked for: no numbers absent from the facts, no code quoted, no hidden-test content, every problem covered. Players can rate the summary (thumbs up or down), tracked in Grafana.

## Performance testing and monitoring

At 211 concurrent users the API served 214 requests/s with 0.01% errors, read endpoints stayed at or under 35 ms p95, and the backend CPU, not the database, was the first resource to strain. All runs were on one laptop (12 cores, Docker Desktop), with the load generator on the same machine, so a dedicated server will do better.

### Monitoring stack

| Tool | Role |
| --- | --- |
| Micrometer (in Spring Boot) | Times every endpoint and repository query with histogram buckets (p50/p95/p99); custom metrics for judge queue, chat, logins, caches |
| Prometheus | Scrapes every 5 s from the internal port 8081; 7 alert rules (backend down, >5% errors, p95 >500 ms, judge backlog, slow queue, DB pool waiting, heap >90%) |
| Grafana | Two dashboards: "Live performance" (51 panels) and "Load test results" (17 panels) |
| postgres-exporter + `pg_stat_statements` | Top SQL statements by total time, mean, max, calls |
| redis-exporter, cAdvisor | Redis stats; per-container CPU and memory on Linux hosts |
| k6 | Load tests that push live results to Prometheus and save a per-endpoint table to `loadtest/results/` |

The live dashboard has a table for every endpoint (requests, p50, p95, p99, average, 4xx %, 5xx %), a table for every repository query, the top SQL statements, and cache hit ratios.

### Load test runs

Each virtual user signs in, browses the dashboard, problems and lobby, reads room chat and history; side scenarios post chat messages, sign in repeatedly, and submit a Python solution every 6 s and wait for its verdict.

| Run | Peak users | Requests | Throughput | Errors | Judge submit → verdict p95 |
| --- | --- | --- | --- | --- | --- |
| Stress | 211 | 40,322 | 214 req/s | 0.01% | 2.27 s |
| Baseline | 41 | 7,311 | 51 req/s | 0.00% | 0.54 s |
| Smoke | 16 | 396 | 11 req/s | 0.00% | 0.53 s |

![p95 per endpoint at 41 vs 211 users](images/p95-by-endpoint.png)

Every endpoint stayed far under the 500 ms limit; the two that rose most do expensive work by design (BCrypt for sign-in, a database write plus queueing for submit).

### Server-side readings during the stress run

- Backend CPU peaked at about 6.3 of 12 cores, mostly BCrypt during 769 logins (login p95 rose from 103 ms to 341 ms).
- Database: at most 4 of 10 pool connections in use, zero requests waiting, connection acquire p95 6 ms.
- Heap peaked at about 150 MB; the backend container at 547 MB; Postgres 75 MB.
- Session-check cache hit rate 99.1%; Postgres buffer cache hit rate 100%.
- Slowest query moment: `RoomRepository.countByStatusIn` (the active-rooms gauge) reached 237 ms p95 at peak CPU.

### How to run the tests

```bash
docker compose run --rm k6                                           # baseline, ~2.5 min
docker compose run --rm -e TEST_PROFILE=stress -e TEST_ID=stress-2 k6 # up to 200 users
```

Results stream into Grafana (pick the run by its `TEST_ID`) and a Markdown table is written to `loadtest/results/`.

## Technical challenges and fixes

Each row is a problem actually hit while building and testing ClashCode, with the root cause found and the fix shipped.

| Problem seen | Root cause | Fix | Lesson |
| --- | --- | --- | --- |
| First load test: 83% of requests failed with 401 | k6 clears each virtual user's cookies after every iteration, so users were signed out after their first loop (status breakdown showed exactly 5 OK, then 401s) | `noCookiesReset: true` in the test options; rerun had 0% errors | Break failures down by status code before blaming the app |
| Every load-test run was labelled "baseline" in Grafana | Docker Compose filled `${TEST_ID}` in the command when the file was parsed, not from `-e TEST_ID` at run time | Set the run tag inside the k6 script from the environment | Know when a tool substitutes variables |
| A password change did not sign out other devices | JWTs are stateless; a stolen or old token stays valid until it expires | `tokenVersion` claim checked per request, bumped on change or reset, lookups cached 30 s (99.1% hit rate) | Revocation needs a little server state, kept cheap with a cache |
| Wrong verification codes were not counted | The attempt counter was saved, then the thrown exception rolled the transaction back | `noRollbackFor = InvalidCodeException` on the code check | Exceptions and transactions interact; test the failure path |
| WebSocket integration test broke after the token-version check | The test saved a user with a preset ID; Hibernate generated a new one, so the token pointed at a user that did not exist | Use the ID returned by `save()` | New security checks surface hidden assumptions in tests |
| Metrics endpoint was public | `/actuator/**` was open to everyone | Actuator admin-only on 8080; Prometheus scrapes a separate internal port 8081 | Separate the public and operator surfaces |
| After that, `/actuator/health` returned 404 on the public port | Moving actuator to 8081 moved health with it | Added `/livez` and `/readyz` on 8080 for load balancers | Check every consumer of an endpoint before moving it |
| Postgres container would not start after a config change | A Postgres installed on Windows had taken 5432 while Docker was stopped; 5433 belonged to another project's container | Publish on `127.0.0.1:5434`, configurable by `POSTGRES_HOST_PORT`; other projects' containers left untouched | Check who owns a port; test the restart path |
| Per-container CPU and memory panels were empty | cAdvisor cannot read containers under Docker Desktop's containerd image store (newer cAdvisor too) | Documented; works on Linux hosts like EC2; `docker stats` sampling used locally | Know which results are environment-specific |
| Top-SQL panel needed query text | The exporter version had no flag to include SQL text | Custom `pg_stat_statements` query in `queries.yaml`, filtering the exporter's own queries | Fall back to a small custom query rather than a different tool |
| Dashboard showed "No data" for zero errors and "0%" for unused caches | Empty series in PromQL; unused caches looked like failures | `or vector(0)` for errors; "Not used yet" for caches with no traffic | A dashboard must not mislead at a glance |
| Two players could take the last seat at once | Check-then-insert race on room and team joins | `PESSIMISTIC_WRITE` row locks, covered by a concurrent-join integration test | Lock the row that holds the invariant |
| A scheduler loads every room ever created every 3 s | `findAll()` then filter in Java (`autoEndExpiredContests`) | Found through the per-query dashboard; fix: query only `IN_PROGRESS` rooms past `endsAt` | Per-query metrics find slow paths before users do |
| Docker Desktop stopped mid-session | Shared 7.6 GB limit across several projects' containers | Restarted, reran; noted memory as a local constraint | Keep test runs reproducible so a restart costs minutes |

Known items still open: wire the real SQS client, replace the `findAll()` scheduler query, add an application cache, and move rate limits and the WebSocket broker to Redis before running two instances.

## Behavioral interview answers (STAR)

Each answer uses a real event from this project in Situation, Task, Action, Result form. Speak to what you did and decided; if asked, say plainly which parts you built with AI assistance.

### "Tell me about a hard bug you fixed."

- **Situation:** my first load test reported 83% failed requests, which looked like the app could not handle 16 users.
- **Task:** find out whether the app or the test was broken before changing any code.
- **Action:** I broke the failures down by status code and endpoint in Prometheus. Every endpoint showed exactly 5 successes, then 401s, which pointed at sessions, not load. A one-request debug script proved login and cookies worked, so the difference was iterations: k6 clears cookies after each one by default. I set `noCookiesReset`.
- **Result:** the rerun had 0% errors, and I later held 211 users at 0.01% errors. I learned to separate "the system is slow" from "the measurement is wrong".

### "Tell me about a time you improved performance or used data to decide."

- **Situation:** I was about to deploy to AWS and add AI features without knowing the app's limits.
- **Task:** measure first, so later changes could be compared.
- **Action:** I added Prometheus and Grafana with p50/p95/p99 per endpoint and per query, plus k6 tests at 16, 41 and 211 users.
- **Result:** read endpoints stayed at or under 35 ms p95 at 211 users; the bottleneck was CPU from password hashing (login p95 103 → 341 ms), not the database (4 of 10 connections used). The query table also exposed a scheduler loading every room every 3 s. That told me to size EC2 for CPU and fix that query before adding caching.

### "Tell me about a security decision you made."

- **Situation:** registration let anyone sign up with any email, and a password change left old sessions valid.
- **Task:** add verification, reset and change-password without making attacks easier.
- **Action:** I used 6-digit codes stored as HMAC hashes with expiry and attempt limits, gave identical answers whether or not an account exists, added login lockouts, and added a token-version claim so a password change signs out every other device. I also made the app refuse to start in production with the development JWT secret.
- **Result:** 20 auth tests cover these paths, including revocation and single-use codes; all 95 backend tests pass.

### "Tell me about a mistake you made."

- **Situation:** to harden deployment, I changed the database port binding from all interfaces to `127.0.0.1:5432`.
- **Task:** the change was right for security, but I had not tested a restart.
- **Action:** after Docker restarted, the database would not start: a Postgres installed on Windows had taken 5432, and 5433 belonged to a friend's project. I checked the port owners, left the other project untouched, moved ours to a configurable 5434, and confirmed the data in the Docker volume was intact.
- **Result:** about 10 minutes of local downtime and no data loss. I now check port ownership and test the restart path for any infrastructure change.

### "Tell me about working within constraints."

- **Situation:** the budget was free tier: one 1 GB EC2 instance, Netlify's free plan, and Gemini's free API limits.
- **Task:** run a judge that starts containers, plus AI features, without paid infrastructure.
- **Action:** I kept code execution behind a queue so judge workers can be sized separately, planned one judge worker with swap on the 1 GB instance, and designed the AI contest summary to run once per contest (not per player) with back-off for Gemini's 429 rate limits.
- **Result:** a design that needs one AI call per contest instead of one per player, and judge workers that can move to separate machines through SQS when traffic grows.

### "Tell me about a trade-off you made."

- **Situation:** the chat broker, presence and rate limits live in each server's memory.
- **Task:** load-balance behind nginx without a Redis rewrite first.
- **Action:** I used `ip_hash` sticky sessions so each client stays on one instance, documented that cross-instance chat needs a shared broker, and kept Redis running for that next step.
- **Result:** simple deployment now, with a clear, written path to scale out.

### "Tell me about respecting shared resources or other people's work."

- **Situation:** my Docker host also ran a friend's project (SkillProof) with its own database and containers.
- **Task:** add monitoring and fix port conflicts without affecting them.
- **Action:** I limited my commands to ClashCode's compose services, picked free ports, filtered monitoring to `clashcode-*` containers, and ran untrusted code only on a private judge daemon.
- **Result:** no interference with the other project at any point.

### "Tell me about learning something quickly."

- **Situation:** I had not used Prometheus, PromQL, Grafana provisioning or k6 before.
- **Task:** build per-endpoint and per-query dashboards and a repeatable load test.
- **Action:** I learned the pieces by building them against the running app, checking every metric name against the live endpoint instead of assuming.
- **Result:** two dashboards (68 panels), 7 alert rules and three test profiles that anyone on the project can run with one command.

## Technical interview questions and answers

Short, defensible answers to the questions this project invites, grouped by topic.

### Architecture and backend

- **Why a queue between the API and the judge?** Running code takes 0.5–3 s and spikes at contest start. A queue lets `POST /submissions` return in about 30 ms, absorbs bursts, and lets judge workers scale apart from the API.
- **Why SQS standard and not FIFO?** Submissions are independent, so order does not matter; standard queues have higher throughput. Duplicates are handled by idempotency (skip if not `PENDING`).
- **What is a visibility timeout and how did you choose it?** The time a received message is hidden from other workers. It must exceed the slowest judge (set to 120 s), or a second worker would judge the same submission.
- **What happens if a worker crashes mid-judge?** The message was not deleted, so it reappears after the visibility timeout and another worker retries; after 3 failed receives it lands in the dead-letter queue.
- **How do you stop two players taking the last seat?** A `PESSIMISTIC_WRITE` row lock on the room (and the team) during join, proven by a concurrent-join integration test. Optimistic locking would also work but means retries in a hot path.
- **Why Postgres?** Rooms, teams, members and submissions are relational with constraints and locks; JSON columns cover the few flexible parts.

### Security

- **Why a JWT in an HttpOnly cookie instead of localStorage?** JavaScript cannot read it, so an XSS bug cannot steal the session; `SameSite` and the CORS allow-list limit cross-site use.
- **How do you revoke a stateless JWT?** A `tokenVersion` claim compared with the user's current version on every request, cached 30 s; a password change bumps it.
- **How do you stop account enumeration?** Identical responses for existing and unknown emails, and a dummy BCrypt check so timing matches.
- **How is untrusted code isolated?** One container per submission on a private Docker daemon: no network, CPU and memory caps, 128-process limit, all capabilities dropped, read-only filesystem.
- **How do you keep contests fair?** Problems hidden until start, frozen copies, hidden tests never sent to the client, room and team codes visible only to the right people.

### Real time and scaling

- **How would you scale WebSockets to several servers?** Replace the in-memory broker with a shared one (RabbitMQ STOMP relay or Redis pub/sub), move presence and rate limits to Redis, and keep sticky sessions (`ip_hash`) for the socket itself.
- **What breaks if you add a second instance today?** Chat and room events published on one instance do not reach sockets on the other, and each instance counts rate limits separately.
- **How would you deploy without downtime?** Two backend instances behind nginx; restart one, wait for `/readyz`, then the other.

### Performance

- **Why p95 and p99 instead of the average?** The average hides the slow tail that users actually feel; p95 says 1 request in 20 is slower than this.
- **How did you find the bottleneck?** Load tests at 41 and 211 users with server-side metrics: CPU hit about 6.3 cores while the DB used 4 of 10 connections, and login (BCrypt) slowed most, so CPU was the limit.
- **What would you cache first?** The published problem list and problem pages (same for everyone, rarely change), with Caffeine in-process, then Redis when there are several instances; the cache-hit panels are already on the dashboard.
- **How do you find slow queries?** Per-repository-method timers (p50/p95/p99) in the app plus `pg_stat_statements` in Postgres; that is how the every-3-seconds `findAll()` showed up.

### Generative AI and RAG

- **What is RAG?** Retrieve facts relevant to the request, add them to the prompt, and have the model answer from them. It grounds the answer in your data without retraining the model.
- **Why RAG and not fine-tuning for the contest summary?** The facts change every contest; retrieval brings fresh facts at request time, while fine-tuning teaches style, not today's data.
- **Does the summary need a vector database?** Not for v1: everything is fetched by room ID with SQL. Vector search (pgvector) is added for concept notes and similar problems, where you search by meaning.
- **How do you stop hallucination?** Use only provided facts, ask for JSON with a fixed schema, render numbers from the database instead of the model, and check outputs against a fixture of past contests.
- **How do you trust AI-generated problems?** You don't: the reference solution runs in the sandbox to produce expected outputs, a brute-force solution must agree, the time limit is tested, and a human publishes the draft.
- **What about prompt injection from player code?** Player code is data inside a delimited JSON field, never instructions; it is used only to spot mistakes, never quoted, and the output schema leaves no place for free-form commands.
- **Why Gemini Flash?** A free tier for a student budget, fast responses, a large context window for whole contests, and native JSON output with a response schema. The model name is configuration, so it can be swapped.
- **How do you handle free-tier limits?** Generate once per contest and store it, queue the jobs, retry with back-off on 429, and show plain statistics if the summary is not ready.

### DevOps

- **What does your CI/CD do?** On every push it runs the 95 backend tests; on `main` it deploys to EC2 over SSH and waits for `/readyz`; Netlify builds the frontend from the same branch.
- **How do the Netlify frontend and EC2 API share a session cookie?** The API is on its own HTTPS domain; the cookie is `Secure` with `SameSite=None` (or the API sits under the same site), and CORS allows only the Netlify origin.
- **How do you keep secrets out of Git?** `.env` is git-ignored, `.env.example` documents every variable, GitHub Secrets hold deploy keys, and EC2 uses an IAM role for SQS.
