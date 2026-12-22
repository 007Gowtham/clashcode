# ClashCode — implementation plan for the new features

Step-by-step plan for the next features, written against this codebase (package `com.codearena`).
Each phase ends with a **Done when** check you can verify. Do the phases in order; each one is shippable.

| Phase | Feature | Size |
|---|---|---|
| 0 | AI foundation: Gemini client, background jobs, metrics, config | 1–2 days |
| 1 | RAG contest summary for every player | 2–3 days |
| 2 | Gen AI question generator (admin) with sandbox validation | 3–4 days |
| 3 | AWS SQS judge queue (replace the stub) | 1–2 days |
| 4 | Performance fixes found by the load tests | 0.5–1 day |

Rules for every phase: write tests first for the logic (fake the AI client), run `./mvnw test`
(95 tests today), then rerun the k6 baseline (`docker compose run --rm k6`) and compare in Grafana.

---

## Phase 0 — AI foundation

### 0.1 Configuration

`backend/src/main/resources/application.yml`

```yaml
app:
  ai:
    enabled: ${AI_ENABLED:false}
    gemini:
      api-key: ${GEMINI_API_KEY:}
      model: ${GEMINI_MODEL:gemini-2.5-flash}   # use the current Flash model name from Google AI Studio
      base-url: https://generativelanguage.googleapis.com/v1beta
      timeout-seconds: 60
    daily-limit-per-admin: 20
```

- Pass `AI_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL` through `docker-compose.yml` (backend `environment:`) and document them in `.env.example`.
- In `auth/security/ProductionSafetyCheck`, add: if `app.ai.enabled=true` and the API key is blank → startup problem.
- Never log the key; never send personal data to the free tier (it may be used to improve Google products).

### 0.2 New package `com.codearena.ai`

| Class | Responsibility |
|---|---|
| `GeminiClient` | One method: `JsonNode generateJson(String systemPrompt, String userPrompt, Map<String,Object> responseSchema)`. Uses Spring `RestClient`, header `x-goog-api-key`, `generationConfig.responseMimeType = application/json` + `responseSchema`. Returns the parsed JSON from `candidates[0].content.parts[0].text` and records `usageMetadata` tokens. |
| `AiClient` (interface) | Implemented by `GeminiClient`; tests use a `FakeAiClient` that returns fixture JSON. |
| `AiJob` (entity, table `ai_jobs`) | `id, type (GENERATE_PROBLEM / CONTEST_SUMMARY), status (QUEUED / RUNNING / DONE / FAILED), requestedBy, inputJson, resultJson, error, tokensIn, tokensOut, createdAt, finishedAt` |
| `AiJobRepository` | Spring Data repository |
| `AiJobRunner` | `ThreadPoolTaskExecutor` (2 threads, queue 50) that runs jobs in the background; retries HTTP 429 / 5xx with back-off 2 s, 4 s, 8 s |
| `AiMetrics` | Micrometer: `ai_requests_total{feature,status}`, `ai_request_seconds{feature}` (histogram), `ai_tokens_total{feature,type}` |

Gemini request body (see `docs/PROJECT_GUIDE.md`, section "Generative AI"):

```java
Map<String, Object> body = Map.of(
    "systemInstruction", Map.of("parts", List.of(Map.of("text", systemPrompt))),
    "contents", List.of(Map.of("role", "user", "parts", List.of(Map.of("text", userPrompt)))),
    "generationConfig", Map.of(
        "temperature", 0.7,
        "responseMimeType", "application/json",
        "responseSchema", responseSchema));
```

### 0.3 Prompts as files

`backend/src/main/resources/prompts/` — `contest-summary.system.txt`, `problem-generator.system.txt`.
Load them once at startup; keep a `PROMPT_VERSION` constant and store it on every `ai_jobs` row.

### 0.4 Grafana

Add an "AI" row to `monitoring/grafana/build_dashboard.py` (requests, p95 latency, tokens per day, failures),
then run `python monitoring/grafana/build_dashboard.py`.

**Done when:** `GeminiClientTest` passes against a mocked HTTP server (MockRestServiceServer),
`AI_ENABLED=false` starts the app with no key, and `AI_ENABLED=true` without a key fails in production mode.

---

## Phase 1 — RAG contest summary

Goal: when a contest ends, write one learning summary from that contest's own data and show it to every player.

### 1.1 Data

Entity `ContestSummary` (table `contest_summaries`): `roomId (PK), status (PENDING / DONE / FAILED), summaryJson (text),
model, promptVersion, tokensIn, tokensOut, createdAt, updatedAt`.

### 1.2 Trigger

- In `room/service/RoomService.autoEndExpiredContests()` (and wherever a host ends a running contest), publish
  `ContestEndedEvent(roomId)` through `ApplicationEventPublisher`.
- New `ContestSummaryListener` with `@TransactionalEventListener(phase = AFTER_COMMIT)` → insert `PENDING` row →
  submit an `AiJob` of type `CONTEST_SUMMARY`.

### 1.3 Retrieve (SQL by room ID — no vector DB needed for v1)

`ContestFactsRetriever.retrieve(roomId)` returns one `ContestFacts` record built from existing repositories:

| Fact | Source |
|---|---|
| Room: name, mode, duration, player count | `RoomRepository`, `RoomMemberRepository` |
| Problems: title, statement, constraints, tags, editorial | frozen contest problems (`ContestProblemRepository`) |
| Per-problem stats: attempts, % solved, verdict counts, fastest solve | new query on `SubmissionRepository` (`SUBMIT` mode, grouped by problem and verdict) |
| Standings: top 5 nicknames + scores | `SubmissionService.getRoomResults` |
| Up to 3 failed submissions per problem (one per common verdict), first 60 lines | new query on `SubmissionRepository` |

Never retrieve hidden test cases. Failed code is used only to detect mistakes and is never quoted.

### 1.4 Augment + Generate

- System prompt: "Write a friendly post-contest summary for every player. Use only the facts given. Do not quote any
  player's code. Do not invent numbers. Explain each problem's key idea and the most common mistakes."
- User prompt: the `ContestFacts` as compact JSON (cap ~20k tokens; cut failed code first).
- Response schema: `headline`, `highlights[]`, `problems[] {title, whatItAsked, keyIdea, approachSteps[], complexity, commonMistakes[], tip}`, `takeaways[]`, `practiceNext[]`.

### 1.5 Validate, store, deliver

1. Check: valid JSON, one entry per contest problem, text length limits.
2. Save `DONE` (or `FAILED` with the error) in `contest_summaries`.
3. Broadcast `{"type":"ROOM_SUMMARY_READY"}` on `/topic/room.{id}` (reuse `RoomEventListener`'s messaging template).
4. Numbers shown in the UI (solve %, verdict counts) are read from the database, not from the model's text.

### 1.6 API

| Endpoint | Access | Returns |
|---|---|---|
| `GET /rooms/{id}/summary` | room members, contest ended | `{status, summary}` |
| `POST /rooms/{id}/summary/regenerate` | host or admin | `202` and a new job |

### 1.7 Frontend

- `frontend/src/lib/api.js`: `roomsApi.summary(id)`, `roomsApi.regenerateSummary(id)`.
- Results view in `frontend/src/app/rooms/[id]/page.js`: new **Contest summary** tab — headline card, highlights,
  one card per problem, "Practise next". While `PENDING`, show the plain statistics and a "writing summary…" note;
  refresh when `ROOM_SUMMARY_READY` arrives.

### 1.8 Tests

- `ContestFactsRetrieverTest` (no hidden tests in the facts, failed code truncated).
- `ContestSummaryServiceTest` with `FakeAiClient` (stores DONE; invalid JSON → FAILED).
- Integration: end a contest → row goes `PENDING` → `DONE`; non-members get 403; before the end → 409.

**Done when:** ending a contest produces a summary within ~30 s, every member sees it, and a fixture of 3 recorded
contests produces summaries with no numbers that are not in the facts.

---

## Phase 2 — Gen AI question generator (admin)

Goal: an admin describes a problem; Gemini drafts it; the judge sandbox proves it; it is saved as a DRAFT.

### 2.1 API

| Endpoint | Access | Logic |
|---|---|---|
| `POST /admin/ai/problems` | admin, 20 per day | body `{topic, difficulty, constraints, languages}` → `AiJob` → `202 {jobId}` |
| `GET /admin/ai/jobs/{id}` | admin | status, validation report, created draft ID, tokens |

### 2.2 Generation

- Response schema → `GeneratedProblem` record: `title, slug, statementMarkdown, inputFormat, outputFormat,
  constraints, examples[2], editorial, referenceSolutionPython, bruteForceSolutionPython,
  starterCode{JAVA, PYTHON, CPP, JAVASCRIPT}, tags[], testInputs[~15]`.
- Temperature 0.7; the prompt says "tests must respect the constraints; include edge cases".

### 2.3 Validation in the sandbox (the important part)

The current `SandboxRunner.execute(...)` compares output with expected output. Add a second method that only
captures output:

```java
// judge/sandbox/SandboxRunner.java
List<RunOutput> runForOutputs(ProgrammingLanguage lang, String code, List<String> inputs,
                              int timeLimitMs, int memoryLimitMb);
```

Implement it in `DockerSandboxRunner` with the same `docker run` flags (no network, CPU/memory/pids caps,
read-only FS). Then `ProblemValidator`:

1. Run the reference solution on every test input → **expected outputs come from this run**, never from the model.
2. Run the brute-force solution on the small inputs → must match the reference exactly.
3. Run the largest input → must finish under the time limit.
4. Slug and title must be unique (`ProblemRepository.existsBySlug`).
5. Any failure → one self-repair call to Gemini with the failure details → still failing → job `FAILED` with the report.

### 2.4 Save as draft

Use the existing `AdminProblemService`: `createProblem(...)`, then `addTestCase(...)` for 2 sample + hidden tests,
then starter codes. The problem stays `DRAFT`; the admin reviews and presses Publish (existing publish gate).

### 2.5 Frontend

`frontend/src/app/admin/problems/generate/page.js`: form → "Generating…" progress (poll every 2 s) →
validation report (✓ reference passes N/N, ✓ brute force agrees, ✓ time limit) → **Open draft**.
Render statements as Markdown without raw HTML.

### 2.6 Tests

- `ProblemValidatorTest`: a wrong reference solution is rejected; disagreeing brute force is rejected.
- `ProblemGeneratorServiceTest` with `FakeAiClient`: valid fixture → DRAFT with tests; invalid JSON → FAILED.
- Security: non-admin → 403; 21st request in a day → 429.

**Done when:** an admin can generate a problem that passes validation and is saved as a draft, and a broken
generated solution never reaches the database.

---

## Phase 3 — AWS SQS judge queue

The interface `JudgeQueue` and the stub `judge/queue/AwsSqsJudgeQueue` (profile `prod`) exist; the stub only logs.

1. **Dependency** (`backend/pom.xml`): import the AWS SDK v2 BOM and add `software.amazon.awssdk:sqs`.
2. **Config:** `app.judge.sqs.queue-url: ${SQS_QUEUE_URL:}`, region `${AWS_REGION:ap-south-1}`.
3. **Producer:** in `AwsSqsJudgeQueue.publish`, `sqs.sendMessage(queueUrl, submissionId)`.
4. **Consumer:** new `SqsJudgeWorker` (`@Profile("prod")`) — a loop on 1–2 threads: `receiveMessage` with
   `waitTimeSeconds=20`, `visibilityTimeout=120`, `maxNumberOfMessages=5` → `judgeService.judge(id)` →
   `deleteMessage` only after success.
5. **Idempotency (required):** SQS delivers at least once. In `JudgeService.startJudging`, return `null` when the
   submission's status is not `PENDING` (today it judges again).
6. **Dead-letter queue:** `clashcode-submissions-dlq`, `maxReceiveCount = 3`; alert in Grafana when it is not empty.
7. **Credentials:** IAM role on the EC2 instance (see `DEPLOYMENT.md`); no keys in `.env`.
8. **Tests:** unit test with a mocked `SqsClient`; idempotency test (judge twice → second call is a no-op).

**Done when:** with `SPRING_PROFILES_ACTIVE=prod`, a submission goes API → SQS → worker → verdict, and killing the
worker mid-judge results in a retry, not a lost submission.

---

## Phase 4 — Performance fixes found by the load tests

1. **Scheduler query:** `RoomService.autoEndExpiredContests()` calls `roomRepository.findAll()` every 3 s.
   Add `List<Room> findByStatusAndEndsAtBefore(RoomStatus status, Instant now)` and use it.
   Check in Grafana → Database queries that `RoomRepository.findAll` disappears from the busiest list.
2. **Active-rooms gauge:** `RoomMetricsService` counts rooms on every Prometheus scrape (5 s); cache the count for 30 s.
3. **Problem list cache:** `GET /problems` and `GET /problems/{slug}` are the same for everyone. Add Caffeine
   (`spring-boot-starter-cache` + `com.github.ben-manes.caffeine:caffeine`), `@Cacheable("problems")`, evict on
   publish/update. The "Caching" row in Grafana shows the hit ratio.
4. **Rerun** `docker compose run --rm -e TEST_ID=after-phase4 k6` and compare p95 with `baseline-1` in
   Grafana → "ClashCode — Load test results".

**Done when:** `GET /problems` p95 drops measurably versus `baseline-1` and the scheduler no longer loads every room.
