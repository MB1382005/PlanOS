-- ============================================================
-- PlanOS / MyDay — Supabase PostgreSQL Schema (Laptop + Android)
-- Run this in your Supabase SQL Editor (Dashboard -> SQL Editor)
-- ============================================================

-- 1. Tasks & Daily Schedule (Work, University, Self-Dev, Life)
CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  notes TEXT DEFAULT '',
  category TEXT DEFAULT 'work',   -- 'work', 'university', 'self_dev', 'life'
  priority TEXT DEFAULT 'medium', -- 'high', 'medium', 'low'
  status TEXT DEFAULT 'pending',  -- 'pending', 'in_progress', 'done'
  due_date DATE DEFAULT CURRENT_DATE,
  due_time TIME,                  -- optional alarm time (HH:MM)
  alarm_enabled BOOLEAN DEFAULT false,
  is_recurring BOOLEAN DEFAULT false,
  points INTEGER DEFAULT 10,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Activity Logs (Laptop + Android Phone)
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  log_date DATE DEFAULT CURRENT_DATE,
  device_type TEXT DEFAULT 'laptop', -- 'laptop' or 'phone'
  app_name TEXT NOT NULL,            -- e.g. 'Code.exe', 'com.instagram.android'
  window_title TEXT DEFAULT '',      -- e.g. 'App.tsx - VS Code' or 'Instagram'
  category TEXT DEFAULT 'neutral',   -- 'work', 'university', 'self_dev', 'distraction', 'neutral'
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  is_idle BOOLEAN DEFAULT false,
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. App Classification Rules (Work / Study / Distraction)
CREATE TABLE IF NOT EXISTS app_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pattern TEXT NOT NULL UNIQUE, -- lowercase substring of app_name or window_title
  category TEXT NOT NULL,       -- 'work', 'university', 'self_dev', 'distraction', 'neutral'
  label TEXT DEFAULT '',        -- friendly name, e.g. 'VS Code', 'YouTube'
  created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO app_rules (pattern, category, label) VALUES
  ('code.exe', 'work', 'VS Code'),
  ('cursor.exe', 'work', 'Cursor'),
  ('antigravity', 'work', 'Antigravity'),
  ('windowsterminal', 'work', 'Terminal'),
  ('powershell', 'work', 'PowerShell'),
  ('figma', 'work', 'Figma'),
  ('notion', 'work', 'Notion'),
  ('postman', 'work', 'Postman'),
  ('github', 'work', 'GitHub'),
  ('localhost', 'work', 'Local Dev'),
  ('obsidian', 'university', 'Obsidian'),
  ('onenote', 'university', 'OneNote'),
  ('word', 'university', 'MS Word'),
  ('powerpnt', 'university', 'PowerPoint'),
  ('pdf', 'university', 'PDF Reader'),
  ('udemy', 'self_dev', 'Udemy'),
  ('coursera', 'self_dev', 'Coursera'),
  ('duolingo', 'self_dev', 'Duolingo'),
  ('youtube', 'distraction', 'YouTube'),
  ('facebook', 'distraction', 'Facebook'),
  ('instagram', 'distraction', 'Instagram'),
  ('tiktok', 'distraction', 'TikTok'),
  ('musically', 'distraction', 'TikTok'),
  ('twitter', 'distraction', 'X / Twitter'),
  ('netflix', 'distraction', 'Netflix'),
  ('reddit', 'distraction', 'Reddit'),
  ('discord', 'distraction', 'Discord'),
  ('steam', 'distraction', 'Steam')
ON CONFLICT (pattern) DO NOTHING;

-- 4. Daily Reports & Score History
CREATE TABLE IF NOT EXISTS daily_reports (
  report_date DATE PRIMARY KEY DEFAULT CURRENT_DATE,
  score INTEGER DEFAULT 0,
  work_seconds INTEGER DEFAULT 0,
  distraction_seconds INTEGER DEFAULT 0,
  neutral_seconds INTEGER DEFAULT 0,
  idle_seconds INTEGER DEFAULT 0,
  tasks_total INTEGER DEFAULT 0,
  tasks_completed INTEGER DEFAULT 0,
  top_app TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Live Device Status (Laptop + Android Phone)
CREATE TABLE IF NOT EXISTS device_status (
  device_id TEXT PRIMARY KEY,        -- 'my-laptop' or 'my-phone'
  device_type TEXT DEFAULT 'laptop', -- 'laptop' or 'phone'
  current_app TEXT DEFAULT '',
  current_title TEXT DEFAULT '',
  current_category TEXT DEFAULT 'neutral',
  is_idle BOOLEAN DEFAULT false,
  last_seen TIMESTAMPTZ DEFAULT NOW()
);

ALTER PUBLICATION supabase_realtime ADD TABLE tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE activity_logs;
ALTER PUBLICATION supabase_realtime ADD TABLE device_status;
ALTER PUBLICATION supabase_realtime ADD TABLE daily_reports;

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE device_status ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all for anon" ON tasks FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON activity_logs FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON app_rules FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON daily_reports FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON device_status FOR ALL USING (true) WITH CHECK (true);

-- ============================================================
-- 6. Daily Habits & Streaks
CREATE TABLE IF NOT EXISTS habits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT DEFAULT 'self_dev',
  streak INTEGER DEFAULT 0,
  last_completed_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Weekly Timetable (University Lectures / Recurring Meetings)
CREATE TABLE IF NOT EXISTS timetable_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day_of_week INTEGER NOT NULL, -- 0=Sunday .. 6=Saturday
  start_time TIME NOT NULL,
  end_time TIME,
  title TEXT NOT NULL,
  location TEXT DEFAULT '',
  category TEXT DEFAULT 'university',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Quick Notes / Brain Dump
CREATE TABLE IF NOT EXISTS notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  content TEXT DEFAULT '',
  category TEXT DEFAULT 'university',
  pinned BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. Monthly Goals
CREATE TABLE IF NOT EXISTS goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT DEFAULT 'self_dev',
  current_value INTEGER DEFAULT 0,
  target_value INTEGER DEFAULT 100,
  unit TEXT DEFAULT '%',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Daily Journal & Mood
CREATE TABLE IF NOT EXISTS daily_journals (
  journal_date DATE PRIMARY KEY DEFAULT CURRENT_DATE,
  mood TEXT DEFAULT 'good', -- 'great', 'good', 'okay', 'tired'
  reflection TEXT DEFAULT '',
  score INTEGER DEFAULT 0,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE habits ENABLE ROW LEVEL SECURITY;
ALTER TABLE timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_journals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all for anon" ON habits FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON timetable_slots FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON notes FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON goals FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Allow all for anon" ON daily_journals FOR ALL USING (true) WITH CHECK (true);
