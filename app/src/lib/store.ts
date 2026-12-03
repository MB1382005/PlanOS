import {
  ActivityCategory,
  ActivitySummary,
  AppRule,
  DailyJournal,
  DeviceStatus,
  Habit,
  MonthlyGoal,
  NoteItem,
  Task,
  TimetableSlot,
} from '../types';
import { getSupabaseClient, getSupabaseConfig } from './supabase';

const LOCAL_TASKS_KEY = 'planos_local_tasks';
const LOCAL_RULES_KEY = 'planos_local_rules';

const DEFAULT_SAMPLE_TASKS: Task[] = [
  {
    id: 'sample-1',
    title: 'Review today lecture & submit assignment',
    category: 'university',
    priority: 'high',
    status: 'pending',
    due_date: new Date().toISOString().slice(0, 10),
    due_time: '18:00',
    alarm_enabled: true,
    is_recurring: false,
    points: 15,
  },
  {
    id: 'sample-2',
    title: '2 hours deep work session on project',
    category: 'work',
    priority: 'high',
    status: 'pending',
    due_date: new Date().toISOString().slice(0, 10),
    due_time: '20:00',
    alarm_enabled: true,
    is_recurring: true,
    points: 20,
  },
  {
    id: 'sample-3',
    title: 'Read 20 pages or self-dev course',
    category: 'self_dev',
    priority: 'medium',
    status: 'pending',
    due_date: new Date().toISOString().slice(0, 10),
    due_time: '22:00',
    alarm_enabled: false,
    is_recurring: true,
    points: 10,
  },
  {
    id: 'sample-4',
    title: 'Organize daily errands & expenses',
    category: 'life',
    priority: 'low',
    status: 'done',
    due_date: new Date().toISOString().slice(0, 10),
    due_time: null,
    alarm_enabled: false,
    is_recurring: false,
    points: 10,
  },
];

export async function fetchTasks(): Promise<Task[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from('tasks')
      .select('*')
      .order('due_date', { ascending: true })
      .order('created_at', { ascending: false });
    if (!error && data) return data as Task[];
  }
  const raw = localStorage.getItem(LOCAL_TASKS_KEY);
  if (!raw) {
    localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(DEFAULT_SAMPLE_TASKS));
    return DEFAULT_SAMPLE_TASKS;
  }
  const todayStr = new Date().toISOString().slice(0, 10);
  const parsed = JSON.parse(raw) as Task[];
  let changed = false;
  const normalized = parsed.map((t) => {
    if (t.is_recurring && t.due_date < todayStr) {
      changed = true;
      return { ...t, status: 'pending' as const, due_date: todayStr, completed_at: null };
    }
    return t;
  });
  if (changed) {
    localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(normalized));
  }
  return normalized;
}

export async function createTask(
  task: Omit<Task, 'id' | 'created_at'>
): Promise<Task> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('tasks').insert(task).select().single();
    if (!error && data) return data as Task;
  }
  const newTask: Task = {
    ...task,
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    created_at: new Date().toISOString(),
  };
  const existing = await fetchTasks();
  localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify([newTask, ...existing]));
  return newTask;
}

export async function updateTaskStatus(
  id: string,
  status: Task['status']
): Promise<void> {
  const completed_at = status === 'done' ? new Date().toISOString() : null;
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('tasks').update({ status, completed_at }).eq('id', id);
    return;
  }
  const existing = await fetchTasks();
  const updated = existing.map((t) =>
    t.id === id ? { ...t, status, completed_at } : t
  );
  localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(updated));
}

export async function deleteTask(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('tasks').delete().eq('id', id);
    return;
  }
  const existing = await fetchTasks();
  localStorage.setItem(
    LOCAL_TASKS_KEY,
    JSON.stringify(existing.filter((t) => t.id !== id))
  );
}

export async function fetchTodayActivities(): Promise<ActivitySummary[]> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const sb = getSupabaseClient();

  if (sb) {
    const { data, error } = await sb
      .from('activity_logs')
      .select('app_name, device_type, category, duration_seconds, window_title, is_idle')
      .eq('log_date', todayStr)
      .eq('is_idle', false);

    if (!error && data) {
      const grouped = new Map<string, ActivitySummary>();
      for (const row of data) {
        const key = `${row.device_type || 'laptop'}::${row.app_name}`;
        const existing = grouped.get(key);
        if (existing) {
          existing.seconds += row.duration_seconds;
        } else {
          grouped.set(key, {
            app_name: row.app_name,
            device_type: (row.device_type as 'laptop' | 'phone') || 'laptop',
            category: row.category as ActivityCategory,
            seconds: row.duration_seconds,
            top_title: row.window_title,
          });
        }
      }
      return Array.from(grouped.values()).sort((a, b) => b.seconds - a.seconds);
    }
  }

  // Fallback: fetch from local Windows Python tracker if running
  const { localTrackerUrl } = getSupabaseConfig();
  try {
    const res = await fetch(`${localTrackerUrl}/api/today`);
    if (res.ok) {
      const json = await res.json();
      return (json.apps || []).map(
        (a: { app_name: string; category: ActivityCategory; seconds: number; top_title?: string }) => ({
          app_name: a.app_name,
          device_type: 'laptop' as const,
          category: a.category,
          seconds: a.seconds,
          top_title: a.top_title,
        })
      );
    }
  } catch {
    // Local tracker not running
  }

  return [];
}

export async function fetchDeviceStatuses(): Promise<DeviceStatus[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('device_status').select('*');
    if (!error && data) return data as DeviceStatus[];
  }

  const { localTrackerUrl } = getSupabaseConfig();
  try {
    const res = await fetch(`${localTrackerUrl}/api/status`);
    if (res.ok) {
      const d = await res.json();
      return [
        {
          device_id: 'my-laptop',
          device_type: 'laptop',
          current_app: d.current_app || '',
          current_title: d.current_title || '',
          current_category: d.current_category || 'neutral',
          is_idle: Boolean(d.is_idle),
          last_seen: d.last_seen || new Date().toISOString(),
        },
      ];
    }
  } catch {
    // ignore
  }
  return [];
}

export async function fetchAppRules(): Promise<AppRule[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('app_rules').select('*').order('pattern');
    if (!error && data) return data as AppRule[];
  }
  const raw = localStorage.getItem(LOCAL_RULES_KEY);
  return raw ? (JSON.parse(raw) as AppRule[]) : [];
}

export async function upsertAppRule(rule: AppRule): Promise<void> {
  const cleanPattern = rule.pattern.trim().toLowerCase();
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('app_rules').upsert(
      {
        pattern: cleanPattern,
        category: rule.category,
        label: rule.label || cleanPattern,
      },
      { onConflict: 'pattern' }
    );
    return;
  }
  const rules = await fetchAppRules();
  const filtered = rules.filter((r) => r.pattern !== cleanPattern);
  localStorage.setItem(
    LOCAL_RULES_KEY,
    JSON.stringify([...filtered, { ...rule, pattern: cleanPattern }])
  );
}

// ============================================================
// Habits, Timetable, Notes, Goals, Daily Journal
// ============================================================
const LOCAL_HABITS_KEY = 'planos_habits';
const LOCAL_TIMETABLE_KEY = 'planos_timetable';
const LOCAL_NOTES_KEY = 'planos_notes';
const LOCAL_GOALS_KEY = 'planos_goals';
const LOCAL_JOURNALS_KEY = 'planos_journals';

const genId = () =>
  crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());

// --- Habits ---
export async function fetchHabits(): Promise<Habit[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('habits').select('*').order('created_at');
    if (!error && data) return data as Habit[];
  }
  const raw = localStorage.getItem(LOCAL_HABITS_KEY);
  if (!raw) {
    const defaults: Habit[] = [
      { id: 'h1', title: 'Read 15 min / Self-Dev', category: 'self_dev', streak: 3, last_completed_date: null },
      { id: 'h2', title: 'Workout or 30 min walk', category: 'life', streak: 2, last_completed_date: null },
      { id: 'h3', title: 'Review daily lectures', category: 'university', streak: 1, last_completed_date: null },
    ];
    localStorage.setItem(LOCAL_HABITS_KEY, JSON.stringify(defaults));
    return defaults;
  }
  return JSON.parse(raw) as Habit[];
}

export async function addHabit(habit: Omit<Habit, 'id'>): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('habits').insert(habit);
    return;
  }
  const list = await fetchHabits();
  localStorage.setItem(LOCAL_HABITS_KEY, JSON.stringify([...list, { ...habit, id: genId() }]));
}

export async function toggleHabitToday(habit: Habit): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const doneToday = habit.last_completed_date === today;
  const nextDate = doneToday ? null : today;
  const nextStreak = doneToday ? Math.max(0, habit.streak - 1) : habit.streak + 1;

  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('habits').update({ last_completed_date: nextDate, streak: nextStreak }).eq('id', habit.id);
    return;
  }
  const list = await fetchHabits();
  localStorage.setItem(
    LOCAL_HABITS_KEY,
    JSON.stringify(
      list.map((h) => (h.id === habit.id ? { ...h, last_completed_date: nextDate, streak: nextStreak } : h))
    )
  );
}

export async function deleteHabit(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('habits').delete().eq('id', id);
    return;
  }
  const list = await fetchHabits();
  localStorage.setItem(LOCAL_HABITS_KEY, JSON.stringify(list.filter((h) => h.id !== id)));
}

// --- Weekly Timetable ---
export async function fetchTimetable(): Promise<TimetableSlot[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('timetable_slots').select('*').order('start_time');
    if (!error && data) return data as TimetableSlot[];
  }
  const raw = localStorage.getItem(LOCAL_TIMETABLE_KEY);
  return raw ? (JSON.parse(raw) as TimetableSlot[]) : [];
}

export async function addTimetableSlot(slot: Omit<TimetableSlot, 'id'>): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('timetable_slots').insert(slot);
    return;
  }
  const list = await fetchTimetable();
  localStorage.setItem(LOCAL_TIMETABLE_KEY, JSON.stringify([...list, { ...slot, id: genId() }]));
}

export async function deleteTimetableSlot(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('timetable_slots').delete().eq('id', id);
    return;
  }
  const list = await fetchTimetable();
  localStorage.setItem(LOCAL_TIMETABLE_KEY, JSON.stringify(list.filter((s) => s.id !== id)));
}

// --- Quick Notes ---
export async function fetchNotes(): Promise<NoteItem[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('notes').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false });
    if (!error && data) return data as NoteItem[];
  }
  const raw = localStorage.getItem(LOCAL_NOTES_KEY);
  return raw ? (JSON.parse(raw) as NoteItem[]) : [];
}

export async function addNote(note: Omit<NoteItem, 'id' | 'created_at'>): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('notes').insert(note);
    return;
  }
  const list = await fetchNotes();
  localStorage.setItem(
    LOCAL_NOTES_KEY,
    JSON.stringify([{ ...note, id: genId(), created_at: new Date().toISOString() }, ...list])
  );
}

export async function deleteNote(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('notes').delete().eq('id', id);
    return;
  }
  const list = await fetchNotes();
  localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(list.filter((n) => n.id !== id)));
}

// --- Monthly Goals ---
export async function fetchGoals(): Promise<MonthlyGoal[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from('goals').select('*').order('created_at');
    if (!error && data) return data as MonthlyGoal[];
  }
  const raw = localStorage.getItem(LOCAL_GOALS_KEY);
  return raw ? (JSON.parse(raw) as MonthlyGoal[]) : [];
}

export async function addGoal(goal: Omit<MonthlyGoal, 'id'>): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('goals').insert(goal);
    return;
  }
  const list = await fetchGoals();
  localStorage.setItem(LOCAL_GOALS_KEY, JSON.stringify([...list, { ...goal, id: genId() }]));
}

export async function updateGoalProgress(id: string, current_value: number): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('goals').update({ current_value }).eq('id', id);
    return;
  }
  const list = await fetchGoals();
  localStorage.setItem(
    LOCAL_GOALS_KEY,
    JSON.stringify(list.map((g) => (g.id === id ? { ...g, current_value } : g)))
  );
}

export async function deleteGoal(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('goals').delete().eq('id', id);
    return;
  }
  const list = await fetchGoals();
  localStorage.setItem(LOCAL_GOALS_KEY, JSON.stringify(list.filter((g) => g.id !== id)));
}

// --- Daily Journal & Score History ---
export async function fetchJournals(): Promise<DailyJournal[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from('daily_journals')
      .select('*')
      .order('journal_date', { ascending: false })
      .limit(14);
    if (!error && data) return data as DailyJournal[];
  }
  const raw = localStorage.getItem(LOCAL_JOURNALS_KEY);
  return raw ? (JSON.parse(raw) as DailyJournal[]) : [];
}

export async function saveDailyJournal(entry: DailyJournal): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    await sb.from('daily_journals').upsert(
      { ...entry, updated_at: new Date().toISOString() },
      { onConflict: 'journal_date' }
    );
    return;
  }
  const list = await fetchJournals();
  const filtered = list.filter((j) => j.journal_date !== entry.journal_date);
  localStorage.setItem(LOCAL_JOURNALS_KEY, JSON.stringify([entry, ...filtered].slice(0, 30)));
}

// --- Sync today's alarms to local Windows tracker for native Toast notifications ---
export async function syncLocalAlarmsToTracker(
  tasks: Task[],
  timetable: TimetableSlot[],
  extraAlarms: { id: string; title: string; due_time: string }[] = []
): Promise<void> {
  const { localTrackerUrl } = getSupabaseConfig();
  const todayStr = new Date().toISOString().slice(0, 10);
  const dayIdx = new Date().getDay();

  const items = [
    ...tasks
      .filter((t) => t.status !== 'done' && t.alarm_enabled && t.due_time && t.due_date === todayStr)
      .map((t) => ({ id: t.id, title: t.title, due_time: t.due_time })),
    ...timetable
      .filter((s) => s.day_of_week === dayIdx && s.start_time)
      .map((s) => ({ id: `slot_${s.id}`, title: `الجدول: ${s.title}`, due_time: s.start_time })),
    ...extraAlarms,
  ];

  try {
    await fetch(`${localTrackerUrl}/api/sync_alarms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(items),
    });
  } catch {
    // Local tracker not running
  }
}

export async function testSupabaseConnection(): Promise<{ ok: boolean; message: string }> {
  const sb = getSupabaseClient();
  if (!sb) return { ok: false, message: 'Please save your Project URL and Anon Key first.' };
  const { error } = await sb.from('tasks').select('id').limit(1);
  if (error) return { ok: false, message: `Connection error: ${error.message}` };
  return { ok: true, message: 'Connected to Supabase! Cloud sync is active.' };
}
