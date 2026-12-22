# ClashCode documentation

| Document | What it covers |
|---|---|
| [PROJECT_GUIDE.md](PROJECT_GUIDE.md) | Architecture, every API endpoint and its logic, judge pipeline, real time, security, Gen AI + RAG design, performance results, challenges, interview Q&A |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Step-by-step plan for the next features: AI foundation, RAG contest summary, Gen AI question generator, AWS SQS judge queue, performance fixes |
| [DEPLOYMENT.md](DEPLOYMENT.md) | EC2 + nginx + HTTPS, SQS + IAM, Netlify, GitHub Actions, backups, troubleshooting |
| [resume/](resume/) | Resumes (FAANG and mid-level) as Overleaf LaTeX |

Related files: `deploy/nginx/clashcode.conf`, `.github/workflows/ci-deploy.yml`, `.env.example`,
`monitoring/` (Prometheus, Grafana), `loadtest/` (k6), `loadtest/results/` (test results).

## Run locally

```bash
docker compose up -d --build          # app + database + judge + Mailpit + monitoring
cd frontend && npm install && npm run dev
```

| URL | What |
|---|---|
| http://localhost:3000 | Frontend (dev server) |
| http://localhost:8080/readyz | Backend health |
| http://localhost:8025 | Mailpit (verification emails) |
| http://localhost:3001 | Grafana dashboards |
| http://localhost:9090 | Prometheus |

Load test: `docker compose run --rm k6` (profiles: `smoke`, `baseline`, `stress` through `-e TEST_PROFILE=`).
