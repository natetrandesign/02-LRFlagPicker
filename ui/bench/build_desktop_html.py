"""Build the HTML exactly as LR_Pick_Flagger_webview._build_html() does (real _BRIDGE,
same injection), but write it to the given path instead of ~/.lr_pick_flagger.
Usage: python3 bench/build_desktop_html.py <out.html>"""
import importlib.util, json, os, sys

proj = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
spec = importlib.util.spec_from_file_location("lrpf", os.path.join(proj, "LR_Pick_Flagger_webview.py"))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
history = [{"id": "run-1", "timestamp": 1764000000000,
            "folder": {"id": 5, "path": "/Users/x/Pictures/2025/2025-01-02 Real Shoot/"},
            "matched": ["A_1"], "notFound": [], "backupName": "real_backup_1.lrcat"}]
with open(os.path.join(proj, "LR Pick Flagger (standalone).html"), encoding="utf-8") as f:
    html = f.read()
html = html.replace("<body>", "<body>\n" + m._BRIDGE.replace("/*HISTORY_PLACEHOLDER*/[]", json.dumps(history)), 1)
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write(html)
