"""Builds monitoring/grafana/dashboards/clashcode-overview.json.

Edit the panels below and run:  python monitoring/grafana/build_dashboard.py
Grafana reloads provisioned dashboards automatically (or restart the grafana container).
"""
import json
from pathlib import Path

DS = {"type": "prometheus", "uid": "prometheus"}
BACKEND = 'job="clashcode-backend"'
API = f'{BACKEND}, uri!~"/actuator.*|/ws.*|UNKNOWN"'

CADVISOR_NOTE = ("Per-container stats come from cAdvisor. They work on Linux hosts (e.g. AWS EC2); "
                 "Docker Desktop's containerd image store hides them, so use `docker stats` locally.")

panels = []
_y = 0
_next_id = 1


def _id():
    global _next_id
    _next_id += 1
    return _next_id


def row(title):
    global _y
    panels.append({"type": "row", "title": title, "id": _id(), "collapsed": False,
                   "gridPos": {"x": 0, "y": _y, "w": 24, "h": 1}, "panels": []})
    _y += 1


def _targets(queries):
    return [{"datasource": DS, "expr": q, "legendFormat": legend, "refId": chr(65 + i), "range": True}
            for i, (q, legend) in enumerate(queries)]


def stat(title, query, unit, x, w=4, h=4, thresholds=None, decimals=None, desc="", no_value=None):
    steps = [{"color": "green", "value": None}] + [{"color": c, "value": v} for v, c in (thresholds or [])]
    defaults = {"unit": unit, "thresholds": {"mode": "absolute", "steps": steps}, "color": {"mode": "thresholds"}}
    if decimals is not None:
        defaults["decimals"] = decimals
    if no_value:
        defaults["noValue"] = no_value
    panels.append({
        "type": "stat", "title": title, "id": _id(), "datasource": DS, "description": desc,
        "gridPos": {"x": x, "y": _y, "w": w, "h": h},
        "targets": _targets([(query, "")]),
        "fieldConfig": {"defaults": defaults, "overrides": []},
        "options": {"reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                    "colorMode": "background", "graphMode": "area", "textMode": "value", "justifyMode": "center"},
    })


def ts(title, queries, unit, x, w=12, h=8, stack=False, desc="", minimum=None):
    defaults = {
        "unit": unit,
        "custom": {"drawStyle": "line", "lineWidth": 2, "fillOpacity": 18 if stack else 8,
                   "showPoints": "never", "spanNulls": True,
                   "stacking": {"mode": "normal" if stack else "none", "group": "A"}},
        "color": {"mode": "palette-classic"},
    }
    if minimum is not None:
        defaults["min"] = minimum
    panels.append({
        "type": "timeseries", "title": title, "id": _id(), "datasource": DS, "description": desc,
        "gridPos": {"x": x, "y": _y, "w": w, "h": h},
        "targets": _targets(queries),
        "fieldConfig": {"defaults": defaults, "overrides": []},
        "options": {"legend": {"displayMode": "list", "placement": "bottom", "showLegend": True},
                    "tooltip": {"mode": "multi", "sort": "desc"}},
    })



def table(title, queries, x=0, w=24, h=10, units=None, desc="", sort_by=None, by=("method", "uri"), decimals=None):
    """Instant-query table: one row per label set (e.g. endpoint), one column per query."""
    targets = [{"datasource": DS, "expr": q, "format": "table", "instant": True, "range": False,
                "refId": chr(65 + i)} for i, (q, _) in enumerate(queries)]
    rename = {f"Value #{chr(65 + i)}": col for i, (_, col) in enumerate(queries)}
    order = {label: i for i, label in enumerate(by)}
    order.update({col: len(by) + i for i, (_, col) in enumerate(queries)})
    overrides = []
    for col, unit in (units or {}).items():
        props = [{"id": "unit", "value": unit}]
        if decimals is not None:
            props.append({"id": "decimals", "value": decimals})
        overrides.append({"matcher": {"id": "byName", "options": col}, "properties": props})
    panels.append({
        "type": "table", "title": title, "id": _id(), "datasource": DS, "description": desc,
        "gridPos": {"x": x, "y": _y, "w": w, "h": h},
        "targets": targets,
        "transformations": [
            {"id": "merge", "options": {}},
            {"id": "organize", "options": {"excludeByName": {"Time": True}, "renameByName": rename, "indexByName": order}},
        ],
        "fieldConfig": {"defaults": {"custom": {"align": "auto", "filterable": True}}, "overrides": overrides},
        "options": {"showHeader": True, "cellHeight": "sm",
                    "sortBy": [{"displayName": sort_by, "desc": True}] if sort_by else []},
    })

def advance(h):
    global _y
    _y += h


# ---------------------------------------------------------------- Overview
row("Overview")
stat("Requests / s", f'sum(rate(http_server_requests_seconds_count{{{API}}}[1m]))', "reqps", 0, decimals=1)
stat("Errors (5xx)", f'100 * (sum(rate(http_server_requests_seconds_count{{{API}, status=~"5.."}}[1m])) or vector(0)) '
                     f'/ clamp_min(sum(rate(http_server_requests_seconds_count{{{API}}}[1m])), 0.0001)',
     "percent", 4, thresholds=[(1, "orange"), (5, "red")], decimals=2)
stat("API p95", f'histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{{{API}}}[1m])))',
     "s", 8, thresholds=[(0.3, "orange"), (0.5, "red")])
stat("Live connections", "sum(websocket_connections) or vector(0)", "short", 12)
stat("Judge queue", "sum(judge_queue_depth) or vector(0)", "short", 16, thresholds=[(10, "orange"), (20, "red")])
stat("Backend up", f"max(up{{{BACKEND}}})", "short", 20, thresholds=[], desc="1 = up, 0 = down")
advance(4)

# ---------------------------------------------------------------- API
row("API")
ts("Requests / s by endpoint (top 10)",
   [(f'topk(10, sum by (method, uri) (rate(http_server_requests_seconds_count{{{API}}}[1m])))', "{{method}} {{uri}}")],
   "reqps", 0)
ts("Response time p50 / p95 / p99",
   [(f'histogram_quantile({q}, sum by (le) (rate(http_server_requests_seconds_bucket{{{API}}}[1m])))', f"p{int(q*100)}")
    for q in (0.5, 0.95, 0.99)], "s", 12)
advance(8)
ts("Slowest endpoints (p95, top 10)",
   [(f'topk(10, histogram_quantile(0.95, sum by (le, method, uri) (rate(http_server_requests_seconds_bucket{{{API}}}[5m]))))',
     "{{method}} {{uri}}")], "s", 0)
ts("Responses by status",
   [(f'sum by (status) (rate(http_server_requests_seconds_count{{{API}}}[1m]))', "{{status}}")], "reqps", 12, stack=True)
advance(8)

# ---------------------------------------------------------------- Live & players
row("Live connections, chat and players")
ts("Live (WebSocket) connections", [("sum(websocket_connections)", "connections")], "short", 0, w=8, minimum=0)
ts("Chat messages / s",
   [("sum by (scope) (rate(chat_messages_total[1m]))", "{{scope}}"),
    ("sum(rate(chat_messages_dropped_total[1m]))", "dropped (too fast)")], "short", 8, w=8, minimum=0)
ts("Rooms and sign-ins",
   [("sum(active_rooms)", "active rooms"),
    ("sum(rate(auth_login_success_total[5m])) * 60", "logins / min"),
    ("sum(rate(auth_login_failure_total[5m])) * 60", "failed logins / min"),
    ("sum(rate(auth_register_success_total[5m])) * 60", "sign-ups / min")], "short", 16, w=8, minimum=0)
advance(8)

# ---------------------------------------------------------------- Judge
row("Judge")
ts("Queue and workers",
   [("sum(judge_queue_depth)", "waiting"), ("sum(active_workers)", "busy workers"),
    ("sum(judge_workers)", "workers"), ("sum(judge_queue_capacity)", "queue limit")], "short", 0, w=8, minimum=0)
ts("Wait and run time (p95)",
   [("histogram_quantile(0.95, sum by (le) (rate(queue_wait_time_seconds_bucket[5m])))", "queue wait p95"),
    ("histogram_quantile(0.95, sum by (le) (rate(judge_duration_seconds_bucket[5m])))", "run time p95"),
    ("histogram_quantile(0.5, sum by (le) (rate(judge_duration_seconds_bucket[5m])))", "run time p50")],
   "s", 8, w=8, minimum=0)
ts("Verdicts / min",
   [("sum by (verdict) (rate(submissions_total[5m])) * 60", "{{verdict}}"),
    ("sum(rate(judge_queue_rejected_total[5m])) * 60", "rejected (queue full)")], "short", 16, w=8, stack=True, minimum=0)
advance(8)

# ---------------------------------------------------------------- JVM
row("JVM and server")
ts("Heap memory",
   [(f'sum(jvm_memory_used_bytes{{{BACKEND}, area="heap"}})', "used"),
    (f'sum(jvm_memory_committed_bytes{{{BACKEND}, area="heap"}})', "committed"),
    (f'sum(jvm_memory_max_bytes{{{BACKEND}, area="heap"}})', "max")], "bytes", 0, w=8, minimum=0)
ts("CPU", [(f'max(process_cpu_usage{{{BACKEND}}})', "backend process"),
           (f'max(system_cpu_usage{{{BACKEND}}})', "whole machine")], "percentunit", 8, w=8, minimum=0)
ts("GC pause time / s", [(f'sum by (gc) (rate(jvm_gc_pause_seconds_sum{{{BACKEND}}}[1m]))', "{{gc}}")], "s", 16, w=8, minimum=0)
advance(8)
ts("Database connection pool",
   [(f'sum(hikaricp_connections_active{{{BACKEND}}})', "active"),
    (f'sum(hikaricp_connections_idle{{{BACKEND}}})', "idle"),
    (f'sum(hikaricp_connections_pending{{{BACKEND}}})', "waiting for a connection"),
    (f'sum(hikaricp_connections_max{{{BACKEND}}})', "max")], "short", 0, w=8, minimum=0)
ts("Web server threads",
   [(f'sum(tomcat_threads_busy_threads{{{BACKEND}}})', "busy"),
    (f'sum(tomcat_threads_current_threads{{{BACKEND}}})', "current"),
    (f'sum(tomcat_threads_config_max_threads{{{BACKEND}}})', "max")], "short", 8, w=8, minimum=0)
ts("JVM threads", [(f'sum(jvm_threads_live_threads{{{BACKEND}}})', "live"),
                   (f'sum(jvm_threads_peak_threads{{{BACKEND}}})', "peak")], "short", 16, w=8, minimum=0)
advance(8)

# ---------------------------------------------------------------- DB & Redis
row("Database and Redis")
ts("Postgres connections and transactions",
   [('sum(pg_stat_database_numbackends{datname!~"template.*|postgres"})', "connections"),
    ('sum(rate(pg_stat_database_xact_commit{datname!~"template.*|postgres"}[1m]))', "commits / s"),
    ('sum(rate(pg_stat_database_xact_rollback{datname!~"template.*|postgres"}[1m]))', "rollbacks / s")],
   "short", 0, w=8, minimum=0)
ts("Postgres rows / s",
   [('sum(rate(pg_stat_database_tup_fetched{datname!~"template.*|postgres"}[1m]))', "read"),
    ('sum(rate(pg_stat_database_tup_inserted{datname!~"template.*|postgres"}[1m]))', "inserted"),
    ('sum(rate(pg_stat_database_tup_updated{datname!~"template.*|postgres"}[1m]))', "updated")],
   "short", 8, w=8, minimum=0)
ts("Redis",
   [("sum(redis_connected_clients)", "clients"),
    ("sum(rate(redis_commands_processed_total[1m]))", "commands / s")], "short", 16, w=8, minimum=0)
advance(8)


# ---------------------------------------------------------------- Every API endpoint
row("Every API endpoint (selected time range)")
_C = "http_server_requests_seconds_count"
_B = "http_server_requests_seconds_bucket"
_S = "http_server_requests_seconds_sum"
_by = "method, uri"


def _err(cls):
    return (f'100 * (sum by ({_by}) (increase({_C}{{{API}, status=~"{cls}"}}[$__range])) '
            f'or 0 * sum by ({_by}) (increase({_C}{{{API}}}[$__range]))) '
            f'/ clamp_min(sum by ({_by}) (increase({_C}{{{API}}}[$__range])), 1)')


table("p50 / p95 / p99 and errors per endpoint", [
    (f'sum by ({_by}) (increase({_C}{{{API}}}[$__range]))', "Requests"),
    (f'sum by ({_by}) (rate({_C}{{{API}}}[$__range]))', "Req/s"),
    (f'histogram_quantile(0.5, sum by (le, {_by}) (rate({_B}{{{API}}}[$__range])))', "p50"),
    (f'histogram_quantile(0.95, sum by (le, {_by}) (rate({_B}{{{API}}}[$__range])))', "p95"),
    (f'histogram_quantile(0.99, sum by (le, {_by}) (rate({_B}{{{API}}}[$__range])))', "p99"),
    (f'sum by ({_by}) (rate({_S}{{{API}}}[$__range])) / sum by ({_by}) (rate({_C}{{{API}}}[$__range]))', "Avg"),
    (_err("4.."), "4xx %"),
    (_err("5.."), "5xx %"),
], h=12, sort_by="p95", units={"Requests": "short", "Req/s": "reqps", "p50": "s", "p95": "s", "p99": "s", "Avg": "s",
                              "4xx %": "percent", "5xx %": "percent"},
   desc="Computed over the dashboard's time range. 4xx = client errors (not logged in, not found, rate limited); 5xx = server errors.")
advance(12)

# ---------------------------------------------------------------- Database queries
row("Database queries")
_RB = "spring_data_repository_invocations_seconds_bucket"
_RC = "spring_data_repository_invocations_seconds_count"
_RS = "spring_data_repository_invocations_seconds_sum"
_rby = "repository, method"
table("Repository queries: p50 / p95 / p99 per method", [
    (f'sum by ({_rby}) (increase({_RC}{{{BACKEND}}}[$__range]))', "Calls"),
    (f'sum by ({_rby}) (rate({_RC}{{{BACKEND}}}[$__range]))', "Calls/s"),
    (f'histogram_quantile(0.5, sum by (le, {_rby}) (rate({_RB}{{{BACKEND}}}[$__range])))', "p50"),
    (f'histogram_quantile(0.95, sum by (le, {_rby}) (rate({_RB}{{{BACKEND}}}[$__range])))', "p95"),
    (f'histogram_quantile(0.99, sum by (le, {_rby}) (rate({_RB}{{{BACKEND}}}[$__range])))', "p99"),
    (f'sum by ({_rby}) (rate({_RS}{{{BACKEND}}}[$__range])) / sum by ({_rby}) (rate({_RC}{{{BACKEND}}}[$__range]))', "Avg"),
    (f'100 * (sum by ({_rby}) (increase({_RC}{{{BACKEND}, state!="SUCCESS"}}[$__range])) or 0 * sum by ({_rby}) (increase({_RC}{{{BACKEND}}}[$__range]))) '
     f'/ clamp_min(sum by ({_rby}) (increase({_RC}{{{BACKEND}}}[$__range])), 1)', "Errors %"),
], by=("repository", "method"), h=12, sort_by="p95",
   units={"Calls": "short", "Calls/s": "short", "p50": "s", "p95": "s", "p99": "s", "Avg": "s", "Errors %": "percent"},
   desc="Every Spring Data repository call (each is one or more SQL statements), timed in the backend.")
advance(12)
table("Top SQL statements (Postgres pg_stat_statements)", [
    ('max by (query) (pg_top_queries_calls)', "Calls"),
    ('max by (query) (pg_top_queries_mean_seconds)', "Mean"),
    ('max by (query) (pg_top_queries_max_seconds)', "Max"),
    ('max by (query) (pg_top_queries_total_seconds)', "Total time"),
    ('max by (query) (pg_top_queries_rows)', "Rows"),
], by=("query",), h=12, sort_by="Total time",
   units={"Calls": "short", "Mean": "s", "Max": "s", "Total time": "s", "Rows": "short"},
   desc="Top 25 statements by total time since Postgres started (or since pg_stat_statements_reset()).")
advance(12)
ts("Slowest repository methods (p95, top 8)",
   [(f'topk(8, histogram_quantile(0.95, sum by (le, {_rby}) (rate({_RB}{{{BACKEND}}}[1m]))))', "{{repository}}.{{method}}")],
   "s", 0, w=8, minimum=0)
ts("Busiest repository methods (calls/s, top 8)",
   [(f'topk(8, sum by ({_rby}) (rate({_RC}{{{BACKEND}}}[1m])))', "{{repository}}.{{method}}")], "short", 8, w=8, minimum=0)
ts("Hibernate (ORM) activity / s",
   [(f'sum(rate(hibernate_query_executions_total{{{BACKEND}}}[1m]))', "HQL/JPQL queries"),
    (f'sum(rate(hibernate_statements_total{{{BACKEND}, status="prepared"}}[1m]))', "SQL statements prepared"),
    (f'sum(rate(hibernate_entities_loads_total{{{BACKEND}}}[1m]))', "entities loaded"),
    (f'sum(rate(hibernate_transactions_total{{{BACKEND}, result="success"}}[1m]))', "transactions")],
   "short", 16, w=8, minimum=0)
advance(8)
ts("Wait for a DB connection (p95)",
   [(f'histogram_quantile(0.95, sum by (le) (rate(hikaricp_connections_acquire_seconds_bucket{{{BACKEND}}}[1m])))', "acquire p95")],
   "s", 0, w=8, minimum=0, desc="How long requests wait to borrow a connection from the pool. Rising = pool too small or slow queries.")
ts("Slowest single query (Hibernate max)",
   [(f'max(hibernate_query_executions_max_seconds{{{BACKEND}}})', "max query time")], "s", 8, w=8, minimum=0)
ts("Postgres cache hit ratio",
   [('sum(rate(pg_stat_database_blks_hit{datname!~"template.*|postgres"}[5m])) / '
     'clamp_min(sum(rate(pg_stat_database_blks_hit{datname!~"template.*|postgres"}[5m])) + '
     'sum(rate(pg_stat_database_blks_read{datname!~"template.*|postgres"}[5m])), 1)', "buffer cache hits")],
   "percentunit", 16, w=8, desc="Share of table/index reads served from Postgres memory instead of disk (aim > 99%).")
advance(8)

# ---------------------------------------------------------------- Caching
row("Caching")
stat("Session check cache hit ratio",
     'sum(rate(app_cache_requests_total{cache="session_version", result="hit"}[5m])) / '
     'clamp_min(sum(rate(app_cache_requests_total{cache="session_version"}[5m])), 0.0001)',
     "percentunit", 0, w=6, h=6, thresholds=[], decimals=1,
     desc="In-memory cache of each user's token version (30 s). A miss costs one database lookup.")
stat("Postgres buffer cache hit ratio",
     'sum(rate(pg_stat_database_blks_hit{datname!~"template.*|postgres"}[5m])) / '
     'clamp_min(sum(rate(pg_stat_database_blks_hit{datname!~"template.*|postgres"}[5m])) + '
     'sum(rate(pg_stat_database_blks_read{datname!~"template.*|postgres"}[5m])), 1)',
     "percentunit", 6, w=6, h=6, thresholds=[], decimals=2)
stat("Redis hit ratio",
     'sum(rate(redis_keyspace_hits_total[5m])) / ((sum(rate(redis_keyspace_hits_total[5m])) + sum(rate(redis_keyspace_misses_total[5m]))) > 0)',
     "percentunit", 12, w=6, h=6, thresholds=[], decimals=1, no_value="Not used yet",
     desc="Redis is running but the backend does not use it as a cache yet, so this stays empty until a Redis cache is added.")
stat("Hibernate query cache hit ratio",
     f'sum(rate(hibernate_cache_query_requests_total{{{BACKEND}, result="hit"}}[5m])) / '
     f'(sum(rate(hibernate_cache_query_requests_total{{{BACKEND}}}[5m])) > 0)',
     "percentunit", 18, w=6, h=6, thresholds=[], decimals=1, no_value="Not used yet",
     desc="Hibernate query/entity caching is not enabled yet, so this stays empty until a cache is configured.")
advance(6)
ts("Cache hits and misses / s",
   [('sum by (cache, result) (rate(app_cache_requests_total[1m]))', "{{cache}} {{result}}"),
    ('sum(rate(redis_keyspace_hits_total[1m]))', "redis hit"),
    ('sum(rate(redis_keyspace_misses_total[1m]))', "redis miss")], "short", 0, w=24, minimum=0)
advance(8)

# ---------------------------------------------------------------- Containers
row("Containers")
ts("CPU by container",
   [('sum by (name) (rate(container_cpu_usage_seconds_total{name=~"clashcode-.+"}[1m]))', "{{name}}")],
   "percentunit", 0, minimum=0, desc="1.0 = one full CPU core. " + CADVISOR_NOTE)
ts("Memory by container",
   [('sum by (name) (container_memory_working_set_bytes{name=~"clashcode-.+"})', "{{name}}")],
   "bytes", 12, minimum=0, desc=CADVISOR_NOTE)
advance(8)

dashboard = {
    "uid": "clashcode-overview",
    "title": "ClashCode — Live performance",
    "tags": ["clashcode"],
    "timezone": "browser",
    "schemaVersion": 39,
    "version": 1,
    "editable": True,
    "graphTooltip": 1,
    "refresh": "5s",
    "time": {"from": "now-15m", "to": "now"},
    "timepicker": {"refresh_intervals": ["5s", "10s", "30s", "1m", "5m"]},
    "panels": panels,
    "annotations": {"list": []},
    "templating": {"list": []},
}

out = Path(__file__).parent / "dashboards" / "clashcode-overview.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(dashboard, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {out} ({len(panels)} panels)")
