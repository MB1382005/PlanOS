"""
PlanOS Desktop App Launcher
Starts the Windows activity tracker and Vite web server silently,
opens PlanOS in a dedicated App Window, and cleanly shuts down
all background processes when the window is closed.
"""

import os
import subprocess
import sys
import time
import urllib.request

CREATE_NO_WINDOW = 0x08000000
APP_URL = "http://localhost:5173"
PROFILE_DIR = r"d:\Plan\.app_profile"


def find_browser() -> str | None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for path in candidates:
        if os.path.exists(path):
            return path
    return None


def wait_for_server(url: str, timeout: float = 15.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.4)
    return False


def kill_tree(proc: subprocess.Popen):
    if proc and proc.poll() is None:
        subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
            creationflags=CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )


def main():
    os.makedirs(PROFILE_DIR, exist_ok=True)

    tracker_proc = subprocess.Popen(
        [sys.executable, r"d:\Plan\tracker\tracker.py"],
        cwd=r"d:\Plan\tracker",
        creationflags=CREATE_NO_WINDOW,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    avatar_proc = subprocess.Popen(
        [sys.executable, r"d:\Plan\tracker\avatar_widget.py"],
        cwd=r"d:\Plan\tracker",
        creationflags=CREATE_NO_WINDOW,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    vite_proc = subprocess.Popen(
        ["cmd", "/c", "npm", "run", "dev"],
        cwd=r"d:\Plan\app",
        creationflags=CREATE_NO_WINDOW,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        wait_for_server(APP_URL, timeout=15.0)
        browser = find_browser()
        if browser:
            app_proc = subprocess.Popen(
                [
                    browser,
                    f"--app={APP_URL}",
                    f"--user-data-dir={PROFILE_DIR}",
                    "--no-first-run",
                    "--no-default-browser-check",
                ]
            )
            app_proc.wait()
        else:
            # Fallback if neither Edge nor Chrome is found
            import webbrowser
            webbrowser.open(APP_URL)
            vite_proc.wait()
    finally:
        kill_tree(avatar_proc)
        kill_tree(vite_proc)
        kill_tree(tracker_proc)


if __name__ == "__main__":
    main()
