"""
PlanOS Living Desktop Companion — Interactive Full-Body Buddy
Features:
- Autonomous walking/running across the screen (flips & leans dynamically)
- Easy resizing via Mouse Wheel or Right-Click presets (Small / Medium / Large)
- Built-in Pomodoro Focus Timer shown live above his head
- Live Today's Stats (Work vs Distraction time) on demand
- Water / Eye-Break health reminders every 45 mins
- Double-click Quick Actions menu + Open PlanOS
"""

import json
import math
import os
import random
import threading
import time
import tkinter as tk
import urllib.request
import webbrowser
import winsound

from PIL import Image, ImageEnhance, ImageOps, ImageTk

STATUS_URL = "http://localhost:8765/api/status"
TODAY_URL = "http://localhost:8765/api/today"
APP_URL = "http://localhost:5173"
TRANSPARENT_KEY = "#010203"
CHAR_PATH = os.path.join(os.path.dirname(__file__), "assets", "character_full.png")

MODE_CONFIG = {
    "work": {"accent": "#818cf8", "badge": "💻", "text": "Work Mode 💻 Keep it up!"},
    "university": {"accent": "#38bdf8", "badge": "📚", "text": "Study Mode 📚 Stay sharp!"},
    "self_dev": {"accent": "#c084fc", "badge": "🚀", "text": "Self-Dev 🚀 Leveling up!"},
    "distraction": {"accent": "#ef4444", "badge": "⚠️", "text": "Distraction! Back to work 😤"},
    "idle": {"accent": "#64748b", "badge": "😴", "text": "Waiting for you... 😴"},
    "neutral": {"accent": "#10b981", "badge": "✨", "text": "Double-click for quick actions ✨"},
}


class LivingDesktopBuddy:
    def __init__(self):
        self.root = tk.Tk()
        self.root.title("PlanOS Companion")
        self.root.overrideredirect(True)
        self.root.attributes("-topmost", True)
        self.root.configure(bg=TRANSPARENT_KEY)
        self.root.attributes("-transparentcolor", TRANSPARENT_KEY)

        self.screen_w = self.root.winfo_screenwidth()
        self.screen_h = self.root.winfo_screenheight()

        # Scale factor (0.55 to 1.30)
        self.scale = 0.85
        self.base_img = None
        if os.path.exists(CHAR_PATH):
            self.base_img = Image.open(CHAR_PATH).convert("RGBA")

        self.sprites: dict[str, ImageTk.PhotoImage] = {}
        self.win_w = 210
        self.win_h = 260
        self.pos_x = self.screen_w - 240
        self.pos_y = self.screen_h - 320

        self.canvas = tk.Canvas(
            self.root,
            width=self.win_w,
            height=self.win_h,
            bg=TRANSPARENT_KEY,
            highlightthickness=0,
        )
        self.canvas.pack(fill="both", expand=True)

        # Behavior & State
        self.mode = "neutral"
        self.show_bubble = True
        self.roam_enabled = True
        self.facing_left = False
        self.is_running = False
        self.run_target_x = self.pos_x
        self.next_roam_time = time.time() + 12
        self.custom_bubble_text = ""
        self.custom_bubble_until = 0.0

        # Built-in Pomodoro Timer
        self.pomo_end_time = 0.0

        # Water / Stretch Reminder (every 45 mins)
        self.next_water_time = time.time() + 45 * 60

        self.tick = 0
        self._drag_x = 0
        self._drag_y = 0
        self._dragging = False

        self._rebuild_sprites()
        self._apply_geometry()

        # Mouse Interactions
        self.canvas.bind("<ButtonPress-1>", self._start_drag)
        self.canvas.bind("<B1-Motion>", self._on_drag)
        self.canvas.bind("<ButtonRelease-1>", self._end_drag)
        self.canvas.bind("<Double-Button-1>", self._open_quick_panel)
        self.canvas.bind("<Button-3>", self._show_menu)
        self.canvas.bind("<MouseWheel>", self._on_mouse_wheel)

        # Context Menu
        self.menu = tk.Menu(self.root, tearoff=0)
        self.menu.add_command(label="⏱️ Start 25m Focus Timer", command=lambda: self.start_pomodoro(25))
        self.menu.add_command(label="📊 Today's Stats", command=self.show_today_stats)
        self.menu.add_command(label="🏃 Run Across Screen", command=self.trigger_run_now)
        self.menu.add_command(label="🌐 Open PlanOS App", command=lambda: webbrowser.open(APP_URL))
        self.menu.add_separator()

        size_menu = tk.Menu(self.menu, tearoff=0)
        size_menu.add_command(label="Small (60%)", command=lambda: self.set_scale(0.60))
        size_menu.add_command(label="Medium (85%)", command=lambda: self.set_scale(0.85))
        size_menu.add_command(label="Large (115%)", command=lambda: self.set_scale(1.15))
        self.menu.add_cascade(label="📐 Resize (or Mouse Wheel)", menu=size_menu)

        self.menu.add_command(label="🚶 Toggle Auto-Roam", command=self._toggle_roam)
        self.menu.add_command(label="💬 Toggle Speech Bubble", command=self._toggle_bubble)
        self.menu.add_separator()
        self.menu.add_command(label="❌ Close Companion", command=self.root.destroy)

        threading.Thread(target=self._poll_status, daemon=True).start()
        self._animate()

    def _rebuild_sprites(self):
        if not self.base_img:
            return
        target_h = int(205 * self.scale)
        target_w = max(24, int(self.base_img.width * (target_h / self.base_img.height)))
        resized = self.base_img.resize((target_w, target_h), Image.Resampling.LANCZOS)

        # Normal right / left
        self.sprites["right"] = ImageTk.PhotoImage(resized)
        self.sprites["left"] = ImageTk.PhotoImage(ImageOps.mirror(resized))

        # Running lean (slight 3D tilt forward)
        run_r = resized.rotate(-6, resample=Image.Resampling.BICUBIC, expand=True)
        run_l = ImageOps.mirror(resized).rotate(6, resample=Image.Resampling.BICUBIC, expand=True)
        self.sprites["run_right"] = ImageTk.PhotoImage(run_r)
        self.sprites["run_left"] = ImageTk.PhotoImage(run_l)

        # Idle dimmed
        idle_im = ImageEnhance.Brightness(ImageEnhance.Color(resized).enhance(0.55)).enhance(0.75)
        self.sprites["idle"] = ImageTk.PhotoImage(idle_im)

        self.win_w = max(185, int(220 * self.scale))
        self.win_h = max(185, int(285 * self.scale))
        self.canvas.config(width=self.win_w, height=self.win_h)

    def _apply_geometry(self):
        self.pos_x = max(0, min(self.screen_w - self.win_w, int(self.pos_x)))
        self.pos_y = max(0, min(self.screen_h - self.win_h - 35, int(self.pos_y)))
        self.root.geometry(f"{self.win_w}x{self.win_h}+{self.pos_x}+{self.pos_y}")

    def set_scale(self, new_scale: float):
        self.scale = max(0.50, min(1.30, new_scale))
        self._rebuild_sprites()
        self._apply_geometry()
        self.say(f"Size: {int(self.scale * 100)}%", duration=2.5)

    def _on_mouse_wheel(self, event):
        delta = 0.08 if event.delta > 0 else -0.08
        self.set_scale(self.scale + delta)

    def say(self, text: str, duration: float = 5.0):
        self.custom_bubble_text = text
        self.custom_bubble_until = time.time() + duration

    def start_pomodoro(self, mins: int = 25):
        self.pomo_end_time = time.time() + mins * 60
        self.is_running = False
        self.say(f"Started {mins}m focus session! 🔥", duration=3.0)

    def stop_pomodoro(self):
        self.pomo_end_time = 0.0
        self.say("Timer stopped ⏹️", duration=2.5)

    def show_today_stats(self):
        def _fetch():
            try:
                with urllib.request.urlopen(TODAY_URL, timeout=2) as resp:
                    d = json.loads(resp.read().decode("utf-8"))
                    w_m = d.get("work_seconds", 0) // 60
                    dis_m = d.get("distraction_seconds", 0) // 60
                    self.say(f"Work: {w_m}m | Distraction: {dis_m}m 📊", duration=6.0)
            except Exception:
                self.say("Start tracker.py to see stats!", duration=4.0)
        threading.Thread(target=_fetch, daemon=True).start()

    def trigger_run_now(self):
        self.is_running = True
        if self.pos_x > self.screen_w // 2:
            self.run_target_x = random.randint(40, max(60, self.screen_w // 3))
        else:
            self.run_target_x = random.randint(int(self.screen_w * 0.6), max(int(self.screen_w * 0.65), self.screen_w - self.win_w - 40))
        self.say("Let's run! 🏃‍♂️💨", duration=3.5)

    def _toggle_roam(self):
        self.roam_enabled = not self.roam_enabled
        if not self.roam_enabled:
            self.is_running = False
        self.say("Auto-Roam: " + ("ON 🚶" if self.roam_enabled else "OFF 🛑"), duration=3.0)

    def _toggle_bubble(self):
        self.show_bubble = not self.show_bubble

    def _open_quick_panel(self, _event=None):
        panel = tk.Toplevel(self.root)
        panel.title("PlanOS Quick Actions")
        panel.attributes("-topmost", True)
        panel.configure(bg="#131a2a")
        panel.geometry(f"250x240+{max(10, self.pos_x - 30)}+{max(10, self.pos_y - 120)}")
        panel.resizable(False, False)

        tk.Label(
            panel, text="PlanOS Personal Companion",
            bg="#131a2a", fg="#818cf8", font=("Segoe UI", 10, "bold")
        ).pack(pady=(10, 8))

        def mk_btn(text, cmd, bg="#1b2438"):
            tk.Button(
                panel, text=text, command=lambda: (cmd(), panel.destroy()),
                bg=bg, fg="#f1f5f9", relief="flat", font=("Segoe UI", 9, "bold"),
                activebackground="#6366f1", activeforeground="#ffffff", cursor="hand2"
            ).pack(fill="x", padx=14, pady=3, ipady=4)

        if self.pomo_end_time > time.time():
            mk_btn("⏹️ Stop Focus Timer", self.stop_pomodoro, bg="#7f1d1d")
        else:
            mk_btn("⏱️ Start 25m Focus", lambda: self.start_pomodoro(25), bg="#4f46e5")

        mk_btn("📊 Today's Stats", self.show_today_stats)
        mk_btn("🏃 Run Across Screen", self.trigger_run_now)
        mk_btn("🌐 Open PlanOS App", lambda: webbrowser.open(APP_URL))
        mk_btn("📐 Compact Size (65%)", lambda: self.set_scale(0.65))

    def _start_drag(self, event):
        self._drag_x = event.x
        self._drag_y = event.y
        self._dragging = True
        self.is_running = False

    def _on_drag(self, event):
        self.pos_x = self.root.winfo_x() + (event.x - self._drag_x)
        self.pos_y = self.root.winfo_y() + (event.y - self._drag_y)
        self._apply_geometry()

    def _end_drag(self, _event):
        self._dragging = False

    def _show_menu(self, event):
        self.menu.tk_popup(event.x_root, event.y_root)

    def _poll_status(self):
        while True:
            try:
                with urllib.request.urlopen(STATUS_URL, timeout=1.5) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    prev = self.mode
                    if data.get("is_idle"):
                        self.mode = "idle"
                    else:
                        cat = data.get("current_category", "neutral")
                        self.mode = cat if cat in MODE_CONFIG else "neutral"

                    # If user suddenly switches to distraction, buddy runs in to warn!
                    if self.mode == "distraction" and prev != "distraction" and self.roam_enabled:
                        self.is_running = True
                        self.run_target_x = self.screen_w // 2 - self.win_w // 2
            except Exception:
                self.mode = "neutral"
            time.sleep(2.0)

    def _draw_rounded_rect(self, x1, y1, x2, y2, r, **kwargs):
        points = [
            x1 + r, y1, x2 - r, y1, x2, y1, x2, y1 + r,
            x2, y2 - r, x2, y2, x2 - r, y2, x1 + r, y2,
            x1, y2, x1, y2 - r, x1, y1 + r, x1, y1,
        ]
        return self.canvas.create_polygon(points, smooth=True, **kwargs)

    def _animate(self):
        self.tick += 1
        now = time.time()

        # Check Water / Eye-Break Reminder
        if now >= self.next_water_time:
            self.next_water_time = now + 45 * 60
            self.say("💧 Drink water & rest your eyes!", duration=8.0)

        # Check Pomodoro Timer Completion
        pomo_text = ""
        if self.pomo_end_time > 0:
            rem = int(self.pomo_end_time - now)
            if rem <= 0:
                self.pomo_end_time = 0.0
                self.say("🎉 Focus session complete!", duration=8.0)
                try:
                    winsound.Beep(880, 250)
                    winsound.Beep(1046, 350)
                except Exception:
                    pass
            else:
                mm, ss = divmod(rem, 60)
                pomo_text = f"⏱️ Focus: {mm:02d}:{ss:02d}"

        # Autonomous Roaming / Running across screen
        if self.roam_enabled and not self._dragging and self.mode in ("neutral", "self_dev") and not self.is_running:
            if now >= self.next_roam_time:
                self.is_running = True
                self.run_target_x = random.randint(40, max(60, self.screen_w - self.win_w - 40))
                self.next_roam_time = now + random.randint(25, 50)

        if self.is_running and not self._dragging:
            diff = self.run_target_x - self.pos_x
            if abs(diff) < 10:
                self.is_running = False
            else:
                step = 8 if diff > 0 else -8
                self.facing_left = diff < 0
                self.pos_x += step
                self._apply_geometry()

        # Render Canvas
        self.canvas.delete("all")
        cfg = MODE_CONFIG.get(self.mode, MODE_CONFIG["neutral"])
        accent = cfg["accent"]

        cx = self.win_w // 2
        if self.is_running:
            bob = abs(math.sin(self.tick * 0.45)) * -10 * self.scale
        elif self.mode == "distraction":
            bob = math.sin(self.tick * 0.42) * 3.0 * self.scale
        else:
            bob = math.sin(self.tick * 0.11) * 3.5 * self.scale

        # Speech Bubble
        bubble_msg = (
            self.custom_bubble_text
            if now < self.custom_bubble_until
            else (pomo_text or cfg["text"])
        )
        if self.show_bubble:
            self._draw_rounded_rect(
                6, 4, self.win_w - 6, 36, 11,
                fill="#131a2a", outline=accent, width=2
            )
            self.canvas.create_text(
                cx, 20,
                text=bubble_msg,
                fill="#f1f5f9",
                font=("Segoe UI", 8 if self.scale < 0.7 else 9, "bold"),
            )

        # 3D Holographic Ring under feet
        ring_y = self.win_h - int(22 * self.scale)
        rx = int(52 * self.scale)
        ry = int(11 * self.scale)
        pulse = math.sin(self.tick * 0.12) * 3
        self.canvas.create_oval(
            cx - rx - pulse, ring_y - ry, cx + rx + pulse, ring_y + ry,
            fill="#0b0f19", outline=accent, width=2
        )

        # Character Sprite
        if self.mode == "idle":
            sprite = self.sprites.get("idle")
        elif self.is_running:
            sprite = self.sprites.get("run_left" if self.facing_left else "run_right")
        else:
            sprite = self.sprites.get("left" if self.facing_left else "right")

        if sprite:
            char_y = int(42 + (self.win_h - 62) * 0.5 + bob)
            self.canvas.create_image(cx, char_y, image=sprite)

        self.root.after(45, self._animate)

    def run(self):
        self.root.mainloop()


if __name__ == "__main__":
    LivingDesktopBuddy().run()
