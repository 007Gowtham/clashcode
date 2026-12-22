# ClashCode — deployment guide

Target setup: **frontend on Netlify**, **backend on one AWS EC2 Ubuntu instance (free tier)** running Docker Compose
behind **nginx** (TLS + load balancing), **AWS SQS** for the judge queue, **GitHub Actions** for CI/CD.

Reference files in this repository:

| File | Purpose |
|---|---|
| `deploy/nginx/clashcode.conf` | nginx site: HTTPS, WebSocket upgrade, load balancing |
| `.github/workflows/ci-deploy.yml` | Run tests on every push; deploy `main` to EC2 |
| `.env.example` | Every environment variable, with production values to fill in |
| `docker-compose.yml` | All services (backend, Postgres, Redis, judge, monitoring) |

---

## 0. Before you start

- AWS account (free tier), a key pair, and a region (examples use `ap-south-1`, Mumbai).
- A domain is strongly recommended (`api.example.com` for the API). HTTPS is required for secure cookies.
- GitHub repository with this code; Netlify account linked to GitHub.
- SMTP provider for emails (Amazon SES, Brevo, SendGrid, …).
- Gemini API key from Google AI Studio (only if `AI_ENABLED=true`).

## 1. Launch the EC2 instance

1. EC2 → Launch instance → **Ubuntu Server 24.04 LTS**, type **t2.micro / t3.micro** (free tier), 20–30 GB gp3 disk.
2. Security group inbound rules:

   | Port | Source | Why |
   |---|---|---|
   | 22 | **your IP only** | SSH |
   | 80 | 0.0.0.0/0 | HTTP → HTTPS redirect, certbot |
   | 443 | 0.0.0.0/0 | HTTPS API + WebSocket |

   Do **not** open 8080, 8081, 5432, 3001, 9090 — they stay on the server.
3. Allocate an **Elastic IP** and associate it with the instance.
4. DNS: create an `A` record `api.example.com → <Elastic IP>`.

## 2. Prepare the server

```bash
ssh -i clashcode.pem ubuntu@api.example.com

sudo apt update && sudo apt -y upgrade
# Docker Engine + Compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu && newgrp docker

# 2 GB swap — the free tier has 1 GB RAM
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Firewall (matches the security group)
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw --force enable
```

## 3. Get the code and configure

```bash
git clone https://github.com/<you>/clashcode.git ~/clashcode
cd ~/clashcode
cp .env.example .env
openssl rand -base64 48        # paste as JWT_SECRET
nano .env
```

Production values in `.env` (full list in `.env.example`):

| Variable | Value |
|---|---|
| `APP_ENV` | `production` (startup refuses unsafe defaults) |
| `APP_PUBLIC_URL` | `https://<your-site>.netlify.app` (or your domain) |
| `JWT_SECRET` | the random value from `openssl` |
| `JWT_COOKIE_SECURE` | `true` |
| `JWT_COOKIE_SAME_SITE` | `None` (frontend and API are different sites) |
| `CORS_ALLOWED_ORIGINS` | `https://<your-site>.netlify.app` |
| `FORWARD_HEADERS_STRATEGY` | `native` (nginx passes the real client IP) |
| `DB_PASSWORD` | a strong password |
| `ADMIN_PASSWORD` | password for `clash_admin` (only used when it is first created) |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` | your SMTP provider |
| `GRAFANA_ADMIN_PASSWORD`, `GRAFANA_ANONYMOUS_VIEW=false` | monitoring login |
| `CLASHCODE_JUDGE_WORKERS` | `1` on a 1 GB instance |
| `SPRING_PROFILES_ACTIVE` | `prod` once SQS is wired (Phase 3 of `IMPLEMENTATION_PLAN.md`) |
| `SQS_QUEUE_URL`, `AWS_REGION` | from step 6 |
| `AI_ENABLED`, `GEMINI_API_KEY`, `GEMINI_MODEL` | when the AI features are deployed |

> Add any new variable to the backend's `environment:` block in `docker-compose.yml` as well, or the container will not see it.

## 4. Start the backend stack

```bash
cd ~/clashcode
# Production: no Mailpit (real SMTP), monitoring optional
docker compose up -d --build postgres redis judge-dind judge-images backend
docker compose up -d prometheus grafana postgres-exporter redis-exporter   # optional monitoring
docker compose ps
curl -s http://localhost:8080/readyz      # {"status":"UP"}
```

The judge daemon (`judge-dind`) builds the language images on first start; that takes a few minutes.

## 5. nginx + HTTPS

```bash
sudo apt -y install nginx certbot
DOMAIN=api.example.com          # your API domain

# 1) Certificate first (nginx is stopped while certbot uses port 80; the hooks are saved for renewals)
sudo certbot certonly --standalone -d $DOMAIN -m you@example.com --agree-tos -n   --pre-hook "systemctl stop nginx" --post-hook "systemctl start nginx"

# 2) Site config
sudo cp ~/clashcode/deploy/nginx/clashcode.conf /etc/nginx/sites-available/clashcode
sudo sed -i "s/api.example.com/$DOMAIN/g" /etc/nginx/sites-available/clashcode
sudo ln -sf /etc/nginx/sites-available/clashcode /etc/nginx/sites-enabled/clashcode
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -s https://$DOMAIN/readyz
```

Certbot renews automatically (`systemctl list-timers | grep certbot`; test with `sudo certbot renew --dry-run`).

**Load balancing:** to run a second backend container, copy the `backend` service in `docker-compose.yml` as
`backend2` publishing `127.0.0.1:8082:8080`, and uncomment the second `server` line in the nginx `upstream`.
`ip_hash` keeps each user on one instance, which is required today because chat, presence and rate limits are
in memory per instance.

## 6. AWS SQS (judge queue)

1. SQS → Create queue `clashcode-submissions-dlq` (Standard).
2. Create queue `clashcode-submissions` (Standard): visibility timeout **120 s**, receive wait time **20 s**,
   dead-letter queue = `clashcode-submissions-dlq`, max receives **3**.
3. IAM → Roles → Create role for **EC2** with this inline policy, then EC2 → Actions → Security → **Modify IAM role**:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": ["sqs:SendMessage", "sqs:ReceiveMessage", "sqs:DeleteMessage",
                  "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes"],
       "Resource": "arn:aws:sqs:ap-south-1:<account-id>:clashcode-submissions"
     }]
   }
   ```

4. Put the queue URL in `.env` (`SQS_QUEUE_URL`), set `SPRING_PROFILES_ACTIVE=prod`, and
   `docker compose up -d backend`. No access keys are needed: the SDK uses the instance role.

## 7. Frontend on Netlify

1. Netlify → Add new site → Import from GitHub → this repository.
2. **Base directory:** `frontend` · **Build command:** `npm run build` · Netlify detects Next.js automatically.
   If the build complains about `output: 'standalone'` in `next.config.mjs`, remove that line for Netlify
   (it is only needed for the Docker image).
3. Site settings → Environment variables (they are compiled into the browser bundle, so redeploy after changing them):

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `https://<your api domain>` |
   | `NEXT_PUBLIC_WS_URL` | `https://<your api domain>/ws` |

4. Deploy, then put the Netlify URL into the backend's `CORS_ALLOWED_ORIGINS` and `APP_PUBLIC_URL`.

**Cookies across sites:** the frontend (`*.netlify.app`) and API (`api.example.com`) are different sites, so the
session cookie must be `Secure` + `SameSite=None` (step 3). Some browsers block third-party cookies; the robust fix
is a custom domain for both (`app.example.com` on Netlify, `api.example.com` on EC2), which makes them same-site,
and then `JWT_COOKIE_SAME_SITE=Lax` works.

## 8. CI/CD with GitHub Actions

`.github/workflows/ci-deploy.yml` runs the backend tests and a frontend lint on every push and pull request, and on
`main` deploys to EC2 over SSH, then waits for `/readyz`.

GitHub → Settings → Secrets and variables → Actions → add:

| Secret | Value |
|---|---|
| `EC2_HOST` | your API domain or Elastic IP |
| `EC2_USER` | `ubuntu` |
| `EC2_SSH_KEY` | the private key (contents of `clashcode.pem`) — better: a separate deploy key |

The server must already have the repository cloned at `~/clashcode` with its `.env` (steps 3–4).
Netlify deploys the frontend by itself on every push to `main`.

## 9. Verify the deployment

1. `https://<api>/readyz` → `{"status":"UP"}`.
2. Open the Netlify site → register → the code arrives by email → verify → choose avatar.
3. Create a room in one browser, join with the code in another → chat appears live (WebSocket works).
4. Start a contest, submit a solution → verdict appears (judge works).
5. Password reset → old sessions are signed out.

## 10. Monitoring in production

Grafana and Prometheus listen only on the server's localhost. Reach them through an SSH tunnel:

```bash
ssh -i clashcode.pem -L 3001:localhost:3001 -L 9090:localhost:9090 ubuntu@<api domain>
# then open http://localhost:3001
```

## 11. Backups

```bash
# daily at 02:00: dump Postgres and copy to S3 (needs s3:PutObject on the instance role)
0 2 * * * docker exec clashcode-postgres pg_dump -U codearena codearena_auth | gzip > /home/ubuntu/backup.sql.gz && aws s3 cp /home/ubuntu/backup.sql.gz s3://<bucket>/clashcode/$(date +\%F).sql.gz
```

Or move the database to Amazon RDS (free tier) and point `DB_HOST` at it.

## 12. Update and roll back

```bash
cd ~/clashcode && git pull --ff-only && docker compose up -d --build backend   # update (CI does this)
git log --oneline -5                                                              # find the previous commit
git checkout <previous-commit> && docker compose up -d --build backend          # roll back
```

## 13. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `502 Bad Gateway` | backend not running or still starting | `docker compose logs --tail=100 backend`; wait for `/readyz` |
| Backend exits at startup with "Unsafe production configuration" | a required production setting is missing | read the listed problems in the log and fix `.env` |
| WebSocket fails, REST works | nginx missing `Upgrade` headers, or wrong `NEXT_PUBLIC_WS_URL` | use `deploy/nginx/clashcode.conf`; rebuild Netlify after changing env |
| Logged in, but every request is 401 | cookie not stored: not HTTPS, or `SameSite` too strict across sites | `JWT_COOKIE_SECURE=true`, `JWT_COOKIE_SAME_SITE=None`, or same-site custom domains |
| CORS error in the browser console | Netlify URL not in `CORS_ALLOWED_ORIGINS` | add the exact origin (scheme + host, no trailing slash) |
| Everyone locked out of login at once | backend sees nginx's IP for all users | `FORWARD_HEADERS_STRATEGY=native` |
| Verification emails never arrive | SMTP settings or sender not verified (SES sandbox) | check `MAIL_*`, verify the sender, look at backend logs |
| Submissions stay `PENDING` | judge images still building, or worker/queue misconfigured | `docker compose logs judge-images judge-dind backend` |
| Instance becomes unresponsive | out of memory on 1 GB | confirm swap, `CLASHCODE_JUDGE_WORKERS=1`, stop monitoring, or use a bigger instance |
