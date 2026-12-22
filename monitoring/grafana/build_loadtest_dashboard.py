"""Builds monitoring/grafana/dashboards/clashcode-loadtest.json (k6 results pushed to Prometheus).

Run:  python monitoring/grafana/build_loadtest_dashboard.py
"""
import json
from pathlib import Path

DS = {"type": "prometheus", "uid": "prometheus"}
T = 'testid=~"$testid"'          # selected test run(s)
EP = f'{T}, name!~"setup|mailpit"'  # real endpoints only
panels, _y, _n = [], 0, [1]


def _id():
    _n[0] += 1
    return _n[0]


def row(title):
    global _y
    panels.append({"type": "row", "title": title, "id": _id(), "collapsed": False,
                   "gridPos": {"x": 0, "y": _y, "w": 24, "h": 1}, "panels": []})
    _y += 1


def advance(h):
    global _y
    _y += h


def stat(title, expr, unit, x, w=4, h=4, thresholds=None, decimals=None, desc=""):
    steps = [{"color": "green", "value": None}] + [{"color": c, "value": v} for v, c in (thresholds or [])]
    d = {"unit": unit, "thresholds": {"mode": "absolute", "steps": steps}, "color": {"mode": "thresholds"}}
    if decimals is not None:
        d["decimals"] = decimals
    panels.append({"type": "stat", "title": title, "id": _id(), "datasource": DS, "description": desc,
                   "gridPos": {"x": x, "y": _y, "w": w, "h": h},
                   "targets": [{"datasource": DS, "expr": expr, "refId": "A"}],
                   "fieldConfig": {"defaults": d, "overrides": []},
                   "options": {"reduceOptions": {"calcs": ["lastNotNull"], "fields": "", "values": False},
                               "colorMode": "background", "graphMode": "area", "textMode": "value"}})


def ts(title, queries, unit, x, w=12, h=8, desc="", minimum=0):
    panels.append({"type": "timeseries", "title": title, "id": _id(), "datasource": DS, "description": desc,
                   "gridPos": {"x": x, "y": _y, "w": w, "h": h},
                   "targets": [{"datasource": DS, "expr": q, "legendFormat": l, "refId": chr(65 + i)}
                               for i, (q, l) in enumerate(queries)],
                   "fieldConfig": {"defaults": {"unit": unit, "min": minimum, "color": {"mode": "palette-classic"},
                                                "custom": {"lineWidth": 2, "fillOpacity": 8, "showPoints": "never",
                                                           "spanNulls": True}}, "overrides": []},
                   "options": {"legend": {"displayMode": "table", "placement": "right", "calcs": ["lastNotNull", "max"]},
                               "tooltip": {"mode": "multi", "sort": "desc"}}})


def table(title, queries, by, h=12, units=None, sort_by=None, desc=""):
    rename = {f"Value #{chr(65 + i)}": col for i, (_, col) in enumerate(queries)}
    order = {label: i for i, label in enumerate(by)}
    order.update({col: len(by) + i for i, (_, col) in enumerate(queries)})
    overrides = [{"matcher": {"id": "byName", "options": c}, "properties": [{"id": "unit", "value": u}]}
                 for c, u in (units or {}).items()]
    panels.append({"type": "table", "title": title, "id": _id(), "datasource": DS, "description": desc,
                   "gridPos": {"x": 0, "y": _y, "w": 24, "h": h},
                   "targets": [{"datasource": DS, "expr": q, "format": "table", "instant": True, "refId": chr(65 + i)}
                               for i, (q, _) in enumerate(queries)],
                   "transformations": [{"id": "merge", "options": {}},
                                       {"id": "organize", "options": {"excludeByName": {"Time": True},
                                                                      "renameByName": rename, "indexByName": order}}],
                   "fieldConfig": {"defaults": {"custom": {"align": "auto"}}, "overrides": overrides},
                   "options": {"showHeader": True, "cellHeight": "sm",
                               "sortBy": [{"displayName": sort_by, "desc": True}] if sort_by else []}})


def last(metric, by="name", extra=EP):
    return f'max by ({by}) (last_over_time({metric}{{{extra}}}[$__range]))'


# ---------------------------------------------------------------- Summary
row("Test run summary")
stat("Peak virtual users", f'max(max_over_time(k6_vus_max{{{T}}}[$__range]))', "short", 0)
stat("Total requests", f'sum(last_over_time(k6_http_reqs_total{{{EP}}}[$__range]))', "short", 4)
stat("Error rate", f'avg(last_over_time(k6_http_req_failed_rate{{{EP}}}[$__range]))', "percentunit", 8,
     thresholds=[(0.01, "orange"), (0.05, "red")], decimals=2)
stat("p95 (all requests)", f'max(last_over_time(k6_http_req_duration_p95{{{EP}}}[$__range]))', "s", 12,
     thresholds=[(0.3, "orange"), (0.5, "red")])
stat("Checks passed", f'avg(last_over_time(k6_checks_rate{{{T}}}[$__range]))', "percentunit", 16,
     thresholds=[], decimals=1)
stat("Judge: submit → verdict p95", f'max(last_over_time(k6_judge_verdict_seconds_p95{{{T}}}[$__range]))', "s", 20,
     thresholds=[(10, "orange"), (15, "red")])
advance(4)

# ---------------------------------------------------------------- Per endpoint
row("Per endpoint (as measured by the load test)")
table("p50 / p95 / p99 / errors per endpoint", [
    (f'sum by (name) (last_over_time(k6_http_reqs_total{{{EP}}}[$__range]))', "Requests"),
    (last("k6_http_req_duration_p50"), "p50"),
    (last("k6_http_req_duration_p95"), "p95"),
    (last("k6_http_req_duration_p99"), "p99"),
    (last("k6_http_req_duration_avg"), "Avg"),
    (last("k6_http_req_duration_max"), "Max"),
    (f'avg by (name) (last_over_time(k6_http_req_failed_rate{{{EP}}}[$__range]))', "Error rate"),
], by=("name",), sort_by="p95",
   units={"Requests": "short", "p50": "s", "p95": "s", "p99": "s", "Avg": "s", "Max": "s", "Error rate": "percentunit"},
   desc="Client-side times (include network and queueing), for the whole selected run.")
advance(12)

# ---------------------------------------------------------------- Over time
row("How latency changes as users are added")
ts("Virtual users", [(f'sum by (scenario) (k6_vus{{{T}}})', "{{scenario}}"),
                     (f'sum(k6_vus{{{T}}})', "total")], "short", 0, w=8)
ts("Requests / s", [(f'sum(rate(k6_http_reqs_total{{{EP}}}[30s]))', "all"),
                    (f'sum by (status) (rate(k6_http_reqs_total{{{EP}}}[30s]))', "status {{status}}")], "reqps", 8, w=8)
ts("Failed requests %", [(f'avg by (scenario) (k6_http_req_failed_rate{{{EP}}})', "{{scenario}}")],
   "percentunit", 16, w=8)
advance(8)
ts("p95 by endpoint", [(f'max by (name) (k6_http_req_duration_p95{{{EP}}})', "{{name}}")], "s", 0, w=12, h=10)
ts("p99 by endpoint", [(f'max by (name) (k6_http_req_duration_p99{{{EP}}})', "{{name}}")], "s", 12, w=12, h=10)
advance(10)
ts("Judge: submit → verdict", [(f'max(k6_judge_verdict_seconds_p50{{{T}}})', "p50"),
                                (f'max(k6_judge_verdict_seconds_p95{{{T}}})', "p95"),
                                (f'max(k6_judge_verdict_seconds_max{{{T}}})', "max")], "s", 0, w=12)
ts("Chat messages accepted", [(f'avg(k6_chat_accepted_rate{{{T}}})', "accepted share")], "percentunit", 12, w=12,
   desc="Share of chat posts stored. The rest were dropped by the per-user chat limit (users share 10 test accounts).")
advance(8)

dashboard = {
    "uid": "clashcode-loadtest",
    "title": "ClashCode — Load test results",
    "tags": ["clashcode", "k6"],
    "timezone": "browser",
    "schemaVersion": 39,
    "version": 1,
    "editable": True,
    "graphTooltip": 1,
    "refresh": "10s",
    "time": {"from": "now-30m", "to": "now"},
    "templating": {"list": [{
        "name": "testid", "label": "Test run", "type": "query", "datasource": DS,
        "query": {"query": "label_values(k6_http_reqs_total, testid)", "refId": "q"},
        "definition": "label_values(k6_http_reqs_total, testid)",
        "refresh": 2, "includeAll": True, "multi": True, "allValue": ".*",
        "current": {"selected": True, "text": "All", "value": "$__all"}, "sort": 1,
    }]},
    "panels": panels,
    "annotations": {"list": []},
}
out = Path(__file__).parent / "dashboards" / "clashcode-loadtest.json"
out.write_text(json.dumps(dashboard, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"wrote {out} ({len(panels)} panels)")
