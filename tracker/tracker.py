"""
PlanOS — Windows Laptop Activity Tracker & Alarm Agent
Tracks active applications, window titles, idle time, calculates productivity score,
syncs with Supabase (and local SQLite fallback), and fires Windows notifications.
"""

import ctypes
import datetime
import json
import os
import sqlite3
import threading
import time
import winsound
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

import psutil
import requests
import win32gui
import win32process
from dotenv import load_dotenv

try:
    from winotify import Notification, audio
    HAS_WINOTIFY = True
except ImportError:
    HAS_WINOTIFY = False

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_KEY", "").strip()
POLL_INTERVAL = int(os.getenv("POLL_INTERVAL", "5"))
IDLE_THRESHOLD = int(os.getenv("IDLE_THRESHOLD", "180"))
DISTRACTION_ALERT_SEC = int(os.getenv("DISTRACTION_ALERT_SEC", "900"))  # 15 mins
LOCAL_PORT = int(os.getenv("LOCAL_PORT", "8765"))
DB_PATH = os.path.join(os.path.dirname(__file__), "local_data.db")

DEFAULT_RULES = [
    ("code.exe", "work", "VS Code"),
    ("cursor.exe", "work", "Cursor"),
    ("antigravity", "work", "Antigravity"),
    ("windowsterminal", "work", "Terminal"),
    ("powershell", "work", "PowerShell"),
    ("cmd.exe", "work", "Command Prompt"),
    ("figma", "work", "Figma"),
    ("notion", "work", "Notion"),
    ("obsidian", "work", "Obsidian"),
    ("postman", "work", "Postman"),
    ("github", "work", "GitHub"),
    ("stackoverflow", "work", "Stack Overflow"),
    ("localhost", "work", "Local Dev"),
    ("youtube", "distraction", "YouTube"),
    ("facebook", "distraction", "Facebook"),
    ("instagram", "distraction", "Instagram"),
    ("tiktok", "distraction", "TikTok"),
    ("twitter", "distraction", "X / Twitter"),
    ("netflix", "distraction", "Netflix"),
    ("twitch", "distraction", "Twitch"),
    ("reddit", "distraction", "Reddit"),
    ("discord", "distraction", "Discord"),
    ("steam", "distraction", "Steam"),
]

# Thread-safe state for live status
state_lock = threading.Lock()
live_state = {
    "current_app": "",
    "current_title": "",
    "current_category": "neutral",
    "is_idle": False,
    "last_seen": "",
}
notified_tasks = set()
local_alarms_lock = threading.Lock()
local_alarms: list[dict] = []


def supabase_enabled() -> bool:
    return bool(
        SUPABASE_URL
        and SUPABASE_KEY
        and "your-project-id" not in SUPABASE_URL
        and "your-anon" not in SUPABASE_KEY
    )


def supabase_headers() -> dict:
    return {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=minimal",
    }


def init_db():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute(
        """
        CREATE TABLE IF NOT EXISTS activity_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            log_date TEXT NOT NULL,
            app_name TEXT NOT NULL,
            window_title TEXT DEFAULT '',
            category TEXT DEFAULT 'neutral',
            duration_seconds INTEGER NOT NULL DEFAULT 0,
            is_idle INTEGER DEFAULT 0,
            synced INTEGER DEFAULT 0,
            recorded_at TEXT NOT NULL
        )
        """
    )
    c.execute(
        """
        CREATE TABLE IF NOT EXISTS app_rules (
            pattern TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            label TEXT DEFAULT ''
        )
        """
    )
    c.executemany(
        "INSERT OR IGNORE INTO app_rules (pattern, category, label) VALUES (?, ?, ?)",
        DEFAULT_RULES,
    )
    conn.commit()
    conn.close()


class LASTINPUTINFO(ctypes.Structure):
    _fields_ = [("cbSize", ctypes.c_uint), ("dwTime", ctypes.c_uint)]


def get_idle_seconds() -> float:
    lii = LASTINPUTINFO()
    lii.cbSize = ctypes.sizeof(LASTINPUTINFO)
    if ctypes.windll.user32.GetLastInputInfo(ctypes.byref(lii)):
        millis = ctypes.windll.kernel32.GetTickCount() - lii.dwTime
        return max(0.0, millis / 1000.0)
    return 0.0


def get_active_window_info() -> tuple[str, str]:
    try:
        hwnd = win32gui.GetForegroundWindow()
        if not hwnd:
            return ("unknown", "")
        title = win32gui.GetWindowText(hwnd) or ""
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        if pid <= 0:
            return ("unknown", title)
        proc = psutil.Process(pid)
        return (proc.name(), title)
    except Exception:
        return ("unknown", "")


def load_rules() -> list[tuple[str, str, str]]:
    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute("SELECT pattern, category, label FROM app_rules").fetchall()
    conn.close()
    return rows


YOUTUBE_EDU_KEYWORDS = {
    "work": [
        "python", "javascript", "typescript", "react", "node", "ai ", "ai-", "agent",
        "programming", "coding", "developer", "software", "tutorial", "bootcamp",
        "freecodecamp", "git", "docker", "sql", "database", "api", "backend",
        "frontend", "flutter", "android", "html", "css", "claude", "chatgpt",
        "برمجة", "بايثون", "ذكاء اصطناعي", "تطوير", "مشروع", "داتابيز", "كود",
    ],
    "university": [
        "lecture", "university", "math", "calculus", "physics", "chemistry",
        "algorithm", "data structure", "cs50", "exam", "study", "course",
        "شرح", "محاضرة", "جامعة", "كورس", "مذاكرة", "امتحان", "مراجعة", "سكشن",
    ],
    "self_dev": [
        "english", "book", "productivity", "habit", "business", "marketing",
        "skill", "learn", "تطوير الذات", "انجليزي", "إنجليزي", "كتاب", "مهارات",
    ],
}


def classify_activity(app_name: str, window_title: str, rules: list[tuple[str, str, str]]) -> str:
    haystack = f"{app_name} {window_title}".lower()

    # Smart YouTube context detection: educational/coding videos count as productive!
    if "youtube" in haystack:
        for cat, keywords in YOUTUBE_EDU_KEYWORDS.items():
            if any(kw in haystack for kw in keywords):
                return cat
        return "distraction"

    # Check distraction rules first so e.g. social media inside Chrome counts as distraction
    for pattern, category, _ in rules:
        if category == "distraction" and pattern in haystack:
            return "distraction"
    for pattern, category, _ in rules:
        if category in ("work", "university", "self_dev") and pattern in haystack:
            return category
    return "neutral"


def send_windows_notification(title: str, message: str):
    print(f"[ALARM] {title}: {message}")
    try:
        winsound.Beep(880, 300)
        time.sleep(0.1)
        winsound.Beep(1046, 400)
    except Exception:
        pass

    if HAS_WINOTIFY:
        try:
            toast = Notification(
                app_id="PlanOS",
                title=title,
                msg=message,
                duration="long",
            )
            toast.set_audio(audio.Reminder, loop=False)
            toast.show()
        except Exception as e:
            print(f"[WARN] Toast notification failed: {e}")


def sync_rules_from_supabase():
    if not supabase_enabled():
        return
    try:
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/app_rules?select=pattern,category,label",
            headers=supabase_headers(),
            timeout=5,
        )
        if resp.status_code == 200:
            remote_rules = resp.json()
            conn = sqlite3.connect(DB_PATH)
            for r in remote_rules:
                conn.execute(
                    "INSERT OR REPLACE INTO app_rules (pattern, category, label) VALUES (?, ?, ?)",
                    (r["pattern"].lower(), r["category"], r.get("label", "")),
                )
            conn.commit()
            conn.close()
    except Exception:
        pass


def check_task_alarms():
    now = datetime.datetime.now()
    today_str = now.strftime("%Y-%m-%d")
    hhmm = now.strftime("%H:%M")

    # 1. Check local alarms synced from the web app (works even without Supabase!)
    with local_alarms_lock:
        for task in list(local_alarms):
            due_time = (task.get("due_time") or "")[:5]
            key = f"local_{task.get('id')}_{today_str}_{due_time}"
            if due_time == hhmm and key not in notified_tasks:
                notified_tasks.add(key)
                send_windows_notification("منبه الشغل - PlanOS", f"حان وقت: {task.get('title', '')}")

    if not supabase_enabled():
        return

    try:
        resp = requests.get(
            f"{SUPABASE_URL}/rest/v1/tasks?due_date=eq.{today_str}&status=neq.done&alarm_enabled=eq.true&select=id,title,due_time",
            headers=supabase_headers(),
            timeout=5,
        )
        if resp.status_code == 200:
            for task in resp.json():
                due_time = (task.get("due_time") or "")[:5]
                key = f"{task['id']}_{today_str}_{due_time}"
                if due_time == hhmm and key not in notified_tasks:
                    notified_tasks.add(key)
                    send_windows_notification("منبه الشغل - PlanOS", f"حان وقت: {task['title']}")
    except Exception:
        pass


def flush_buffer_to_db(buffer: dict):
    if not buffer:
        return
    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    today_str = datetime.date.today().isoformat()

    conn = sqlite3.connect(DB_PATH)
    rows_to_sync = []
    for (app_name, window_title, category, is_idle), duration in buffer.items():
        if duration <= 0:
            continue
        conn.execute(
            """
            INSERT INTO activity_logs
            (log_date, app_name, window_title, category, duration_seconds, is_idle, synced, recorded_at)
            VALUES (?, ?, ?, ?, ?, ?, 0, ?)
            """,
            (today_str, app_name, window_title[:200], category, duration, int(is_idle), now_iso),
        )
        rows_to_sync.append(
            {
                "log_date": today_str,
                "device_type": "laptop",
                "app_name": app_name,
                "window_title": window_title[:200],
                "category": category,
                "duration_seconds": duration,
                "is_idle": bool(is_idle),
                "recorded_at": now_iso,
            }
        )
    conn.commit()

    if supabase_enabled() and rows_to_sync:
        try:
            resp = requests.post(
                f"{SUPABASE_URL}/rest/v1/activity_logs",
                headers=supabase_headers(),
                json=rows_to_sync,
                timeout=8,
            )
            if resp.status_code in (200, 201):
                conn.execute("UPDATE activity_logs SET synced = 1 WHERE synced = 0")
                conn.commit()
        except Exception as e:
            print(f"[WARN] Supabase activity sync failed: {e}")

    conn.close()


def update_device_heartbeat():
    if not supabase_enabled():
        return
    with state_lock:
        payload = {
            "device_id": "my-laptop",
            "device_type": "laptop",
            "current_app": live_state["current_app"],
            "current_title": live_state["current_title"][:160],
            "current_category": live_state["current_category"],
            "is_idle": live_state["is_idle"],
            "last_seen": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
    try:
        headers = supabase_headers()
        headers["Prefer"] = "resolution=merge-duplicates,return=minimal"
        requests.post(
            f"{SUPABASE_URL}/rest/v1/device_status",
            headers=headers,
            json=payload,
            timeout=5,
        )
    except Exception:
        pass


class LocalAPIHandler(BaseHTTPRequestHandler):
    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json({})

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/sync_alarms":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(length).decode("utf-8") if length > 0 else "[]"
                items = json.loads(body)
                if isinstance(items, list):
                    with local_alarms_lock:
                        local_alarms.clear()
                        local_alarms.extend(items)
                self._send_json({"ok": True, "count": len(local_alarms)})
            except Exception as e:
                self._send_json({"error": str(e)}, 400)
            return
        self._send_json({"error": "Not found"}, 404)

    def do_GET(self):
        parsed = urlparse(self.path)
        today_str = datetime.date.today().isoformat()

        if parsed.path == "/":
            html = (
                "<html><body style='font-family:sans-serif;background:#0b0f19;color:#f1f5f9;padding:40px;direction:rtl'>"
                "<h2>✅ مراقب اللاب (PlanOS Tracker) شغال بنجاح!</h2>"
                "<p>ده سيرفر المراقبة الخلفي. لفتح واجهة التطبيق، ادخل على:</p>"
                "<p><a href='http://localhost:5173' style='color:#818cf8;font-size:18px'>http://localhost:5173</a></p>"
                "</body></html>"
            ).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(html)
            return

        if parsed.path == "/api/status":
            with state_lock:
                self._send_json(live_state)
            return

        if parsed.path == "/api/today":
            conn = sqlite3.connect(DB_PATH)
            rows = conn.execute(
                """
                SELECT app_name, window_title, category, is_idle, SUM(duration_seconds) as total_sec
                FROM activity_logs
                WHERE log_date = ?
                GROUP BY app_name, window_title, category, is_idle
                ORDER BY total_sec DESC
                """,
                (today_str,),
            ).fetchall()
            conn.close()

            work_sec = sum(r[4] for r in rows if r[2] == "work" and not r[3])
            distraction_sec = sum(r[4] for r in rows if r[2] == "distraction" and not r[3])
            neutral_sec = sum(r[4] for r in rows if r[2] == "neutral" and not r[3])
            idle_sec = sum(r[4] for r in rows if r[3])

            apps = {}
            for app_name, title, cat, is_idle, sec in rows:
                if is_idle:
                    continue
                if app_name not in apps:
                    apps[app_name] = {"app_name": app_name, "category": cat, "seconds": 0, "top_title": title}
                apps[app_name]["seconds"] += sec

            self._send_json(
                {
                    "date": today_str,
                    "work_seconds": work_sec,
                    "distraction_seconds": distraction_sec,
                    "neutral_seconds": neutral_sec,
                    "idle_seconds": idle_sec,
                    "apps": sorted(apps.values(), key=lambda x: x["seconds"], reverse=True),
                    "supabase_connected": supabase_enabled(),
                }
            )
            return

        self._send_json({"error": "Not found"}, 404)

    def log_message(self, format, *args):
        return  # Silence default HTTP logs


def start_local_server():
    server = ThreadingHTTPServer(("0.0.0.0", LOCAL_PORT), LocalAPIHandler)
    print(f"[INFO] Local tracker API running at http://localhost:{LOCAL_PORT}")
    server.serve_forever()


def main():
    init_db()
    print("=" * 55)
    print("  PlanOS Windows Activity Tracker Started")
    print(f"  Supabase Sync: {'ENABLED' if supabase_enabled() else 'LOCAL MODE (configure .env for cloud)'}")
    print(f"  Poll Interval: {POLL_INTERVAL}s | Idle Threshold: {IDLE_THRESHOLD}s")
    print("=" * 55)

    threading.Thread(target=start_local_server, daemon=True).start()

    rules = load_rules()
    buffer = {}
    last_flush = time.time()
    last_heartbeat = 0
    last_rule_sync = 0
    last_alarm_check = 0
    distraction_streak_sec = 0
    last_distraction_alert = 0

    while True:
        try:
            now = time.time()

            if now - last_rule_sync > 120:
                sync_rules_from_supabase()
                rules = load_rules()
                last_rule_sync = now

            idle_sec = get_idle_seconds()
            is_idle = idle_sec >= IDLE_THRESHOLD
            app_name, window_title = get_active_window_info()
            category = "neutral" if is_idle else classify_activity(app_name, window_title, rules)

            with state_lock:
                live_state["current_app"] = app_name
                live_state["current_title"] = window_title
                live_state["current_category"] = category
                live_state["is_idle"] = is_idle
                live_state["last_seen"] = datetime.datetime.now().isoformat()

            key = (app_name, window_title[:120], category, is_idle)
            buffer[key] = buffer.get(key, 0) + POLL_INTERVAL

            # Continuous distraction alert
            if not is_idle and category == "distraction":
                distraction_streak_sec += POLL_INTERVAL
                if (
                    distraction_streak_sec >= DISTRACTION_ALERT_SEC
                    and now - last_distraction_alert >= DISTRACTION_ALERT_SEC
                ):
                    mins = distraction_streak_sec // 60
                    send_windows_notification(
                        "Distraction Alert - PlanOS ⚡",
                        f"You spent {mins} continuous minutes on {app_name}. Back to focus!",
                    )
                    last_distraction_alert = now
            elif not is_idle:
                distraction_streak_sec = 0

            if now - last_heartbeat >= 15:
                update_device_heartbeat()
                last_heartbeat = now

            if now - last_flush >= 60:
                flush_buffer_to_db(buffer)
                buffer.clear()
                last_flush = now

            if now - last_alarm_check >= 30:
                check_task_alarms()
                last_alarm_check = now

        except KeyboardInterrupt:
            print("\n[INFO] Stopping tracker and flushing remaining logs...")
            flush_buffer_to_db(buffer)
            break
        except Exception as e:
            print(f"[ERROR] Tracker loop error: {e}")

        time.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    main()
