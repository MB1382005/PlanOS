import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  CheckSquare,
  MonitorSmartphone,
  BarChart3,
  Settings,
  Bell,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  Laptop,
  Smartphone,
  Sparkles,
  Volume2,
  ShieldCheck,
  RefreshCw,
  Flame,
  StickyNote,
  BookOpen,
  Moon,
} from 'lucide-react';
import {
  ACTIVITY_CAT_META,
  ActivityCategory,
  ActivitySummary,
  CATEGORY_META,
  DailyJournal,
  DeviceStatus,
  Habit,
  LifeCategory,
  MonthlyGoal,
  MoodType,
  NoteItem,
  Priority,
  Task,
  TimetableSlot,
} from './types';
import {
  createTask,
  deleteTask,
  fetchDeviceStatuses,
  fetchGoals,
  fetchHabits,
  fetchJournals,
  fetchNotes,
  fetchTasks,
  fetchTimetable,
  fetchTodayActivities,
  saveDailyJournal,
  syncLocalAlarmsToTracker,
  testSupabaseConnection,
  updateTaskStatus,
  upsertAppRule,
} from './lib/store';
import {
  getSupabaseClient,
  getSupabaseConfig,
  saveSupabaseConfig,
} from './lib/supabase';
import {
  playAlarmSound,
  requestNotificationPermission,
  triggerAlarmNotification,
} from './lib/alarm';
import {
  calculateDailyScore,
  checkAndroidUsagePermission,
  fetchAndroidUsageToday,
  formatDuration,
  isAndroidNative,
  openAndroidUsageSettings,
} from './lib/usageBridge';
import { ScoreRing } from './components/ScoreRing';
import { PomodoroTimer } from './components/PomodoroTimer';
import { HabitsTimetableView } from './components/HabitsTimetableView';
import { NotesGoalsView } from './components/NotesGoalsView';
import { AvatarMood, RobotAvatar } from './components/RobotAvatar';
import {
  ISLAMIC_CITIES,
  IslamicView,
  PRAYER_NAMES_AR,
  PrayerTimes,
} from './components/IslamicView';

type Tab =
  | 'dashboard'
  | 'tasks'
  | 'islamic'
  | 'habits'
  | 'notes'
  | 'monitor'
  | 'report'
  | 'settings';

export function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activities, setActivities] = useState<ActivitySummary[]>([]);
  const [devices, setDevices] = useState<DeviceStatus[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlot[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [goals, setGoals] = useState<MonthlyGoal[]>([]);
  const [journals, setJournals] = useState<DailyJournal[]>([]);
  const [mood, setMood] = useState<MoodType>('good');
  const [reflection, setReflection] = useState('');
  const [journalSaved, setJournalSaved] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [catFilter, setCatFilter] = useState<LifeCategory | 'all'>('all');
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'laptop' | 'phone'>('all');

  // Islamic Prayer Times & Alarms (kept in Arabic)
  const [cityIdx, setCityIdx] = useState<number>(() =>
    Number(localStorage.getItem('planos_prayer_city_idx') || '0')
  );
  const [prayerTimes, setPrayerTimes] = useState<PrayerTimes | null>(null);
  const [prayerAlarmsEnabled, setPrayerAlarmsEnabled] = useState<boolean>(
    () => localStorage.getItem('planos_prayer_alarms') !== 'false'
  );

  // New Task Form
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<LifeCategory>('work');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [newTime, setNewTime] = useState('');
  const [newAlarm, setNewAlarm] = useState(true);
  const [newRecurring, setNewRecurring] = useState(false);

  // Settings
  const cfg = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(cfg.url);
  const [sbKey, setSbKey] = useState(cfg.key);
  const [localUrl, setLocalUrl] = useState(cfg.localTrackerUrl);
  const [savedMsg, setSavedMsg] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [androidPerm, setAndroidPerm] = useState(false);

  const firedAlarmsRef = useRef<Set<string>>(new Set());

  const loadAll = useCallback(async () => {
    const [t, a, d, h, tt, n, g, j] = await Promise.all([
      fetchTasks(),
      fetchTodayActivities(),
      fetchDeviceStatuses(),
      fetchHabits(),
      fetchTimetable(),
      fetchNotes(),
      fetchGoals(),
      fetchJournals(),
    ]);
    setTasks(t);
    setActivities(a);
    setDevices(d);
    setHabits(h);
    setTimetable(tt);
    setNotes(n);
    setGoals(g);
    setJournals(j);

    const prayerExtras =
      prayerAlarmsEnabled && prayerTimes
        ? PRAYER_NAMES_AR.map((p) => ({
            id: `prayer_${p.key}`,
            title: `🕌 حان الآن موعد أذان ${p.label}`,
            due_time: prayerTimes[p.key]?.slice(0, 5) || '',
          })).filter((x) => x.due_time)
        : [];
    syncLocalAlarmsToTracker(t, tt, prayerExtras);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayJournal = j.find((item) => item.journal_date === todayStr);
    if (todayJournal) {
      setMood(todayJournal.mood);
      setReflection((prev) => prev || todayJournal.reflection);
    }

    if (isAndroidNative()) {
      const granted = await checkAndroidUsagePermission();
      setAndroidPerm(granted);
      if (granted) {
        const androidUsage = await fetchAndroidUsageToday();
        const sb = getSupabaseClient();
        if (androidUsage && sb) {
          if (androidUsage.currentApp) {
            await sb.from('device_status').upsert({
              device_id: 'my-phone',
              device_type: 'phone',
              current_app: androidUsage.currentApp,
              current_title: 'Android App',
              current_category: 'neutral',
              is_idle: false,
              last_seen: new Date().toISOString(),
            });
          }
          const phoneSummaries: ActivitySummary[] = androidUsage.apps
            .filter((app) => app.totalTimeInForegroundMs > 60000)
            .slice(0, 15)
            .map((app) => ({
              app_name: app.appName || app.packageName,
              device_type: 'phone',
              category: guessAndroidCategory(app.packageName),
              seconds: Math.round(app.totalTimeInForegroundMs / 1000),
              top_title: app.packageName,
            }));
          if (phoneSummaries.length > 0) {
            setActivities((prev) => {
              const laptopOnly = prev.filter((x) => x.device_type !== 'phone');
              return [...laptopOnly, ...phoneSummaries].sort(
                (x, y) => y.seconds - x.seconds
              );
            });
          }
        }
      }
    }
  }, [prayerAlarmsEnabled, prayerTimes]);

  useEffect(() => {
    loadAll();
    const interval = setInterval(loadAll, 20000);
    return () => clearInterval(interval);
  }, [loadAll]);

  // Fetch daily prayer times (cached per day + city)
  useEffect(() => {
    const cityObj = ISLAMIC_CITIES[cityIdx] || ISLAMIC_CITIES[0];
    const todayStr = new Date().toISOString().slice(0, 10);
    const cacheKey = `planos_prayers_${todayStr}_${cityObj.city}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      setPrayerTimes(JSON.parse(cached) as PrayerTimes);
      return;
    }
    fetch(
      `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(
        cityObj.city
      )}&country=${encodeURIComponent(cityObj.country)}&method=5`
    )
      .then((r) => r.json())
      .then((json) => {
        const t = json?.data?.timings;
        if (t) {
          const parsed: PrayerTimes = {
            Fajr: t.Fajr,
            Dhuhr: t.Dhuhr,
            Asr: t.Asr,
            Maghrib: t.Maghrib,
            Isha: t.Isha,
          };
          localStorage.setItem(cacheKey, JSON.stringify(parsed));
          setPrayerTimes(parsed);
        }
      })
      .catch(() => {});
  }, [cityIdx]);

  // Check task, timetable, and prayer alarms every 15 seconds
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const today = now.toISOString().slice(0, 10);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      for (const task of tasks) {
        if (
          task.status !== 'done' &&
          task.alarm_enabled &&
          task.due_date === today &&
          task.due_time?.slice(0, 5) === hhmm
        ) {
          const key = `${task.id}_${today}_${hhmm}`;
          if (!firedAlarmsRef.current.has(key)) {
            firedAlarmsRef.current.add(key);
            triggerAlarmNotification(
              `${CATEGORY_META[task.category].label} Reminder 🔔`,
              task.title
            );
          }
        }
      }

      const dayIdx = now.getDay();
      for (const slot of timetable) {
        if (slot.day_of_week === dayIdx && slot.start_time.slice(0, 5) === hhmm) {
          const key = `slot_${slot.id}_${today}_${hhmm}`;
          if (!firedAlarmsRef.current.has(key)) {
            firedAlarmsRef.current.add(key);
            triggerAlarmNotification(
              `Schedule Reminder 📅`,
              `${slot.title}${slot.location ? ` (${slot.location})` : ''}`
            );
          }
        }
      }

      if (prayerAlarmsEnabled && prayerTimes) {
        for (const p of PRAYER_NAMES_AR) {
          const pTime = prayerTimes[p.key]?.slice(0, 5);
          if (pTime === hhmm) {
            const key = `prayer_${p.key}_${today}_${hhmm}`;
            if (!firedAlarmsRef.current.has(key)) {
              firedAlarmsRef.current.add(key);
              triggerAlarmNotification(
                `🕌 حان الآن موعد صلاة ${p.label}`,
                'حَيَّ عَلَى الصَّلَاة — أقم صلاتك يرحمك الله.'
              );
            }
          }
        }
      }
    };
    const id = setInterval(checkAlarms, 15000);
    return () => clearInterval(id);
  }, [tasks, timetable, prayerTimes, prayerAlarmsEnabled]);

  const scoreInfo = useMemo(
    () => calculateDailyScore(tasks, activities),
    [tasks, activities]
  );

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    await requestNotificationPermission();
    await createTask({
      title: newTitle.trim(),
      category: newCategory,
      priority: newPriority,
      status: 'pending',
      due_date: new Date().toISOString().slice(0, 10),
      due_time: newTime || null,
      alarm_enabled: Boolean(newTime && newAlarm),
      is_recurring: newRecurring,
      points: newPriority === 'high' ? 20 : newPriority === 'medium' ? 10 : 5,
    });
    setNewTitle('');
    setNewTime('');
    loadAll();
  };

  const handleToggleTask = async (task: Task) => {
    const next = task.status === 'done' ? 'pending' : 'done';
    await updateTaskStatus(task.id, next);
    if (next === 'done') {
      setCelebrating(true);
      setTimeout(() => setCelebrating(false), 5000);
    }
    loadAll();
  };

  const handleDeleteTask = async (id: string) => {
    await deleteTask(id);
    loadAll();
  };

  const handleRuleChange = async (appName: string, category: ActivityCategory) => {
    await upsertAppRule({ pattern: appName.toLowerCase(), category, label: appName });
    setActivities((prev) =>
      prev.map((a) => (a.app_name === appName ? { ...a, category } : a))
    );
  };

  const filteredTasks = tasks.filter(
    (t) => catFilter === 'all' || t.category === catFilter
  );

  const filteredActivities = activities.filter(
    (a) => deviceFilter === 'all' || a.device_type === deviceFilter
  );

  const laptopStatus = devices.find((d) => d.device_type === 'laptop');
  const phoneStatus = devices.find((d) => d.device_type === 'phone');

  const avatarMood: AvatarMood = celebrating
    ? 'celebrate'
    : laptopStatus?.is_idle
    ? 'idle'
    : laptopStatus?.current_category || 'neutral';

  const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Today', icon: <LayoutDashboard size={19} /> },
    { id: 'tasks', label: 'Tasks & Alarms', icon: <CheckSquare size={19} /> },
    { id: 'islamic', label: 'الصلاة والدين', icon: <Moon size={19} /> },
    { id: 'habits', label: 'Habits & Schedule', icon: <Flame size={19} /> },
    { id: 'notes', label: 'Notes & Goals', icon: <StickyNote size={19} /> },
    { id: 'monitor', label: 'Device Monitor', icon: <MonitorSmartphone size={19} /> },
    { id: 'report', label: 'Daily Report', icon: <BarChart3 size={19} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={19} /> },
  ];

  const sbConnected = Boolean(getSupabaseClient());

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">P</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 17 }}>PlanOS</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>
              {sbConnected ? '🟢 Cloud Synced' : '🟡 Local Mode'}
            </div>
          </div>
        </div>
        {navItems.map((item) => (
          <button
            key={item.id}
            className={`nav-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </aside>

      {/* Main Area */}
      <main className="main-content">
        {/* Top Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 20,
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 800 }}>
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
            <p style={{ fontSize: 13, color: '#94a3b8' }}>
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </p>
          </div>
          <button className="btn btn-ghost" onClick={loadAll}>
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>

        {/* ==================== TAB 1: DASHBOARD ==================== */}
        {tab === 'dashboard' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Daily Briefing Banner */}
            {(() => {
              const hr = new Date().getHours();
              const greeting =
                hr < 12 ? 'Good Morning' : hr < 18 ? 'Good Afternoon' : 'Good Evening';
              const pendingCount = tasks.filter((t) => t.status !== 'done').length;
              const todaySlots = timetable.filter((s) => s.day_of_week === new Date().getDay());
              return (
                <div
                  className="card"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    background:
                      'linear-gradient(90deg, rgba(99,102,241,0.16), rgba(16,185,129,0.10))',
                    borderColor: 'rgba(99,102,241,0.35)',
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 700 }}>
                    {greeting}! 👋 You have{' '}
                    <span style={{ color: '#818cf8' }}>{pendingCount} pending tasks</span>
                    {todaySlots.length > 0 && (
                      <>
                        {' '}and{' '}
                        <span style={{ color: '#38bdf8' }}>
                          {todaySlots.length} scheduled events today
                        </span>
                      </>
                    )}
                    .
                  </div>
                  {todaySlots.length > 0 && (
                    <button
                      className="btn btn-ghost"
                      style={{ padding: '4px 12px', fontSize: 12 }}
                      onClick={() => setTab('habits')}
                    >
                      View Schedule
                    </button>
                  )}
                </div>
              );
            })()}

            <RobotAvatar mood={avatarMood} currentApp={laptopStatus?.current_app} />

            <div className="grid-3">
              {/* Daily Score Card */}
              <div
                className="card"
                style={{ display: 'flex', alignItems: 'center', gap: 18 }}
              >
                <ScoreRing score={scoreInfo.score} />
                <div>
                  <div style={{ fontSize: 14, color: '#94a3b8' }}>Daily Score</div>
                  <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0' }}>
                    {scoreInfo.score >= 75
                      ? 'Great Day 🔥'
                      : scoreInfo.score >= 45
                      ? 'Solid Progress 💪'
                      : 'Needs Focus ⚡'}
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>
                    Tasks: {tasks.filter((t) => t.status === 'done').length}/{tasks.length}
                  </div>
                </div>
              </div>

              {/* Productive vs Distraction */}
              <div className="card">
                <div className="card-title">Screen Time Today (Laptop + Phone)</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        marginBottom: 4,
                      }}
                    >
                      <span>Productive & Study</span>
                      <strong style={{ color: '#10b981' }}>
                        {formatDuration(scoreInfo.productiveSeconds)}
                      </strong>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            (scoreInfo.productiveSeconds / 14400) * 100
                          )}%`,
                          background: '#10b981',
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        marginBottom: 4,
                      }}
                    >
                      <span>Distractions</span>
                      <strong style={{ color: '#ef4444' }}>
                        {formatDuration(scoreInfo.distractionSeconds)}
                      </strong>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            (scoreInfo.distractionSeconds / 7200) * 100
                          )}%`,
                          background: '#ef4444',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Live Device Status */}
              <div className="card">
                <div className="card-title">Live Device Monitor</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 10,
                      background: '#1b2438',
                    }}
                  >
                    <Laptop size={20} color="#818cf8" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>Laptop</div>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {laptopStatus
                          ? laptopStatus.is_idle
                            ? 'Idle (AFK)'
                            : laptopStatus.current_app || 'Active'
                          : 'Offline'}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: 10,
                      borderRadius: 10,
                      background: '#1b2438',
                    }}
                  >
                    <Smartphone size={20} color="#34d399" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>Phone</div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>
                        {phoneStatus
                          ? phoneStatus.current_app || 'Active'
                          : isAndroidNative()
                          ? 'Ready to track'
                          : 'Open from Android App'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Life Pillars Quick Summary */}
            <div className="grid-4">
              {(Object.keys(CATEGORY_META) as LifeCategory[]).map((cat) => {
                const catTasks = tasks.filter((t) => t.category === cat);
                const doneCount = catTasks.filter((t) => t.status === 'done').length;
                return (
                  <div
                    key={cat}
                    className="card"
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setCatFilter(cat);
                      setTab('tasks');
                    }}
                  >
                    <div
                      style={{
                        color: CATEGORY_META[cat].color,
                        fontWeight: 800,
                        fontSize: 14,
                        marginBottom: 6,
                      }}
                    >
                      {CATEGORY_META[cat].label}
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 800 }}>
                      {doneCount} / {catTasks.length}
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>Completed</div>
                  </div>
                );
              })}
            </div>

            <div className="grid-2">
              <PomodoroTimer />

              {/* Upcoming Tasks with Alarms */}
              <div className="card">
                <div className="card-title">
                  <span>Upcoming Tasks & Alarms</span>
                  <button
                    className="btn btn-ghost"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setTab('tasks')}
                  >
                    View All
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {tasks
                    .filter((t) => t.status !== 'done')
                    .slice(0, 4)
                    .map((t) => (
                      <div
                        key={t.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          background: '#1b2438',
                          borderRadius: 10,
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <button
                            onClick={() => handleToggleTask(t)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#94a3b8',
                              cursor: 'pointer',
                            }}
                          >
                            <Circle size={18} />
                          </button>
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700 }}>{t.title}</div>
                            <div style={{ fontSize: 11, color: CATEGORY_META[t.category].color }}>
                              {CATEGORY_META[t.category].label}
                              {t.due_time ? ` • ⏰ ${t.due_time.slice(0, 5)}` : ''}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  {tasks.filter((t) => t.status !== 'done').length === 0 && (
                    <div style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', padding: 20 }}>
                      All tasks completed! Great job 🎉
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: TASKS & ALARMS ==================== */}
        {tab === 'tasks' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <form className="card" onSubmit={handleAddTask}>
              <div className="card-title">Add New Task or Reminder</div>
              <div className="grid-2" style={{ marginBottom: 12 }}>
                <input
                  className="input"
                  placeholder="Task title (e.g. Review university sheet, course, errands...)"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="select"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as LifeCategory)}
                  >
                    <option value="work">Work</option>
                    <option value="university">University</option>
                    <option value="self_dev">Self-Dev</option>
                    <option value="life">Life</option>
                  </select>
                  <select
                    className="select"
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value as Priority)}
                  >
                    <option value="high">High Priority</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span>Alarm Time:</span>
                    <input
                      type="time"
                      className="input"
                      style={{ width: 130, padding: '6px 10px' }}
                      value={newTime}
                      onChange={(e) => setNewTime(e.target.value)}
                    />
                  </label>
                  <label
                    style={{
                      fontSize: 13,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={newAlarm}
                      onChange={(e) => setNewAlarm(e.target.checked)}
                    />
                    <Bell size={14} /> Enable Alarm
                  </label>
                  <label
                    style={{
                      fontSize: 13,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={newRecurring}
                      onChange={(e) => setNewRecurring(e.target.checked)}
                    />
                    Repeat Daily
                  </label>
                </div>

                <button type="submit" className="btn btn-primary">
                  <Plus size={16} /> Add Task
                </button>
              </div>
            </form>

            {/* Category Filter Pills */}
            <div className="pill-tabs">
              <button
                className={`pill-tab ${catFilter === 'all' ? 'active' : ''}`}
                onClick={() => setCatFilter('all')}
              >
                All ({tasks.length})
              </button>
              {(Object.keys(CATEGORY_META) as LifeCategory[]).map((cat) => (
                <button
                  key={cat}
                  className={`pill-tab ${catFilter === cat ? 'active' : ''}`}
                  onClick={() => setCatFilter(cat)}
                >
                  {CATEGORY_META[cat].label}
                </button>
              ))}
            </div>

            {/* Task List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filteredTasks.map((t) => (
                <div
                  key={t.id}
                  className="card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    opacity: t.status === 'done' ? 0.6 : 1,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <button
                      onClick={() => handleToggleTask(t)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: t.status === 'done' ? '#10b981' : '#94a3b8',
                      }}
                    >
                      {t.status === 'done' ? (
                        <CheckCircle2 size={22} />
                      ) : (
                        <Circle size={22} />
                      )}
                    </button>
                    <div>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 15,
                          textDecoration: t.status === 'done' ? 'line-through' : 'none',
                        }}
                      >
                        {t.title}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                        <span
                          className="badge"
                          style={{
                            background: CATEGORY_META[t.category].bg,
                            color: CATEGORY_META[t.category].color,
                          }}
                        >
                          {CATEGORY_META[t.category].label}
                        </span>
                        {t.due_time && (
                          <span className="badge" style={{ background: '#1b2438', color: '#fbbf24' }}>
                            ⏰ {t.due_time.slice(0, 5)}
                          </span>
                        )}
                        {t.is_recurring && (
                          <span className="badge" style={{ background: '#1b2438', color: '#94a3b8' }}>
                            Daily
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    className="btn btn-danger"
                    style={{ padding: '6px 10px' }}
                    onClick={() => handleDeleteTask(t.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== TAB: ISLAMIC & PRAYER (ARABIC RTL) ==================== */}
        {tab === 'islamic' && (
          <IslamicView
            prayerTimes={prayerTimes}
            cityIdx={cityIdx}
            onChangeCity={(idx) => {
              setCityIdx(idx);
              localStorage.setItem('planos_prayer_city_idx', String(idx));
            }}
            prayerAlarmsEnabled={prayerAlarmsEnabled}
            onTogglePrayerAlarms={(en) => {
              setPrayerAlarmsEnabled(en);
              localStorage.setItem('planos_prayer_alarms', String(en));
            }}
          />
        )}

        {/* ==================== TAB: HABITS & TIMETABLE ==================== */}
        {tab === 'habits' && (
          <HabitsTimetableView
            habits={habits}
            timetable={timetable}
            onRefresh={loadAll}
          />
        )}

        {/* ==================== TAB: NOTES & GOALS ==================== */}
        {tab === 'notes' && (
          <NotesGoalsView notes={notes} goals={goals} onRefresh={loadAll} />
        )}

        {/* ==================== TAB: DEVICES MONITOR ==================== */}
        {tab === 'monitor' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="pill-tabs">
              <button
                className={`pill-tab ${deviceFilter === 'all' ? 'active' : ''}`}
                onClick={() => setDeviceFilter('all')}
              >
                All (Laptop + Phone)
              </button>
              <button
                className={`pill-tab ${deviceFilter === 'laptop' ? 'active' : ''}`}
                onClick={() => setDeviceFilter('laptop')}
              >
                Laptop 💻
              </button>
              <button
                className={`pill-tab ${deviceFilter === 'phone' ? 'active' : ''}`}
                onClick={() => setDeviceFilter('phone')}
              >
                Phone 📱
              </button>
            </div>

            <div className="card">
              <div className="card-title">
                <span>Most Used Apps & Websites Today</span>
                <span style={{ fontSize: 12, color: '#94a3b8' }}>
                  Re-classify any app anytime
                </span>
              </div>

              {filteredActivities.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8' }}>
                  No activity logged yet today. Make sure <code>tracker.py</code> is running on your laptop or open the Android app.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {filteredActivities.map((act, idx) => {
                    const maxSec = filteredActivities[0]?.seconds || 1;
                    const pct = Math.max(4, Math.round((act.seconds / maxSec) * 100));
                    const meta = ACTIVITY_CAT_META[act.category];
                    return (
                      <div
                        key={`${act.device_type}-${act.app_name}-${idx}`}
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          background: '#1b2438',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {act.device_type === 'phone' ? (
                              <Smartphone size={16} color="#34d399" />
                            ) : (
                              <Laptop size={16} color="#818cf8" />
                            )}
                            <strong>{act.app_name}</strong>
                            <span style={{ fontSize: 12, color: '#94a3b8' }}>
                              {formatDuration(act.seconds)}
                            </span>
                          </div>

                          <select
                            className="select"
                            style={{ width: 'auto', padding: '4px 10px', fontSize: 12 }}
                            value={act.category}
                            onChange={(e) =>
                              handleRuleChange(
                                act.app_name,
                                e.target.value as ActivityCategory
                              )
                            }
                          >
                            <option value="work">Work</option>
                            <option value="university">University / Study</option>
                            <option value="self_dev">Self-Dev</option>
                            <option value="distraction">Distraction</option>
                            <option value="neutral">Neutral</option>
                          </select>
                        </div>

                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${pct}%`, background: meta.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB: END-OF-DAY REPORT ==================== */}
        {tab === 'report' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              className="card"
              style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}
            >
              <ScoreRing score={scoreInfo.score} size={150} />
              <div style={{ flex: 1, minWidth: 220 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>
                  End-of-Day Summary & Score
                </h2>
                <p style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.7 }}>
                  {scoreInfo.score >= 80
                    ? 'Outstanding day! You crushed most of your tasks and maintained strong focus across your devices.'
                    : scoreInfo.score >= 50
                    ? 'Solid balanced day — trim distractions slightly tomorrow to hit 85+.'
                    : 'Distractions took over or tasks fell behind today — plan tomorrow tonight and kick off with a Pomodoro session.'}
                </p>
              </div>
            </div>

            <div className="grid-3">
              <div className="card">
                <div style={{ color: '#94a3b8', fontSize: 13 }}>Task Points</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: '#818cf8' }}>
                  +{scoreInfo.taskScore} / 50
                </div>
              </div>
              <div className="card">
                <div style={{ color: '#94a3b8', fontSize: 13 }}>Focus Points</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: '#10b981' }}>
                  +{scoreInfo.focusScore} / 50
                </div>
              </div>
              <div className="card">
                <div style={{ color: '#94a3b8', fontSize: 13 }}>Distraction Penalty</div>
                <div style={{ fontSize: 28, fontWeight: 800, color: '#ef4444' }}>
                  -{scoreInfo.distractionPenalty}
                </div>
              </div>
            </div>

            <div className="card">
              <div className="card-title">
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sparkles size={18} color="#fbbf24" />
                  Life Pillars Breakdown
                </span>
              </div>
              <div className="grid-2">
                {(Object.keys(CATEGORY_META) as LifeCategory[]).map((cat) => {
                  const list = tasks.filter((t) => t.category === cat);
                  const done = list.filter((t) => t.status === 'done').length;
                  const pct = list.length ? Math.round((done / list.length) * 100) : 0;
                  return (
                    <div key={cat} style={{ padding: 12, background: '#1b2438', borderRadius: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <strong style={{ color: CATEGORY_META[cat].color }}>
                          {CATEGORY_META[cat].label}
                        </strong>
                        <span>
                          {done}/{list.length} ({pct}%)
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${pct}%`,
                            background: CATEGORY_META[cat].color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Weekly Score Chart + Daily Journal & Mood */}
            <div className="grid-2">
              <div className="card">
                <div className="card-title">7-Day Score Trend</div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'space-between',
                    gap: 8,
                    height: 140,
                    paddingTop: 16,
                  }}
                >
                  {(() => {
                    const todayStr = new Date().toISOString().slice(0, 10);
                    const days = Array.from({ length: 7 }, (_, idx) => {
                      const d = new Date();
                      d.setDate(d.getDate() - (6 - idx));
                      const ds = d.toISOString().slice(0, 10);
                      const found = journals.find((j) => j.journal_date === ds);
                      const val = ds === todayStr ? scoreInfo.score : found?.score ?? 0;
                      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
                      return { ds, val, label };
                    });
                    return days.map((d) => (
                      <div
                        key={d.ds}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 6,
                          height: '100%',
                          justifyContent: 'flex-end',
                        }}
                      >
                        <span style={{ fontSize: 11, color: '#cbd5e1', fontWeight: 700 }}>
                          {d.val}
                        </span>
                        <div
                          style={{
                            width: '100%',
                            maxWidth: 30,
                            height: `${Math.max(6, d.val)}%`,
                            borderRadius: 6,
                            background:
                              d.val >= 75
                                ? '#10b981'
                                : d.val >= 45
                                ? '#818cf8'
                                : '#334155',
                            transition: 'height 0.4s ease',
                          }}
                        />
                        <span style={{ fontSize: 11, color: '#94a3b8' }}>{d.label}</span>
                      </div>
                    ));
                  })()}
                </div>
              </div>

              <div className="card">
                <div className="card-title">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <BookOpen size={18} color="#38bdf8" />
                    Daily Journal & Mood
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['great', '🔥 Great'],
                      ['good', '🙂 Good'],
                      ['okay', '😐 Okay'],
                      ['tired', '😴 Tired'],
                    ] as [MoodType, string][]
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      className={`pill-tab ${mood === m ? 'active' : ''}`}
                      onClick={() => setMood(m)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <textarea
                  className="input"
                  rows={3}
                  placeholder="Write a quick reflection: What went well today? What will you improve tomorrow?"
                  value={reflection}
                  onChange={(e) => setReflection(e.target.value)}
                  style={{ resize: 'vertical', marginBottom: 10 }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    className="btn btn-primary"
                    onClick={async () => {
                      await saveDailyJournal({
                        journal_date: new Date().toISOString().slice(0, 10),
                        mood,
                        reflection,
                        score: scoreInfo.score,
                      });
                      setJournalSaved(true);
                      loadAll();
                      setTimeout(() => setJournalSaved(false), 3000);
                    }}
                  >
                    Save Reflection
                  </button>
                  {journalSaved && (
                    <span style={{ color: '#10b981', fontSize: 13 }}>Saved ✅</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB: SETTINGS ==================== */}
        {tab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div className="card-title">Cloud Sync (Supabase) — Laptop & Phone</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 13, color: '#94a3b8' }}>Supabase Project URL</label>
                  <input
                    className="input"
                    placeholder="https://xxxxx.supabase.co"
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: '#94a3b8' }}>Supabase Anon Public Key</label>
                  <input
                    className="input"
                    type="password"
                    placeholder="eyJhbGciOi..."
                    value={sbKey}
                    onChange={(e) => setSbKey(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 13, color: '#94a3b8' }}>
                    Local Laptop Tracker URL (Fallback before cloud sync)
                  </label>
                  <input
                    className="input"
                    value={localUrl}
                    onChange={(e) => setLocalUrl(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      saveSupabaseConfig(sbUrl, sbKey, localUrl);
                      setSavedMsg('Saved successfully!');
                      setTestResult(null);
                      loadAll();
                      setTimeout(() => setSavedMsg(''), 3000);
                    }}
                  >
                    Save Settings
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={async () => {
                      saveSupabaseConfig(sbUrl, sbKey, localUrl);
                      const res = await testSupabaseConnection();
                      setTestResult(res);
                    }}
                  >
                    Test Supabase Connection
                  </button>
                  {savedMsg && <span style={{ color: '#10b981', fontSize: 13 }}>{savedMsg}</span>}
                </div>
                {testResult && (
                  <div
                    style={{
                      fontSize: 13,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: testResult.ok ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
                      color: testResult.ok ? '#34d399' : '#fca5a5',
                    }}
                  >
                    {testResult.ok ? '✅ ' : '❌ '}
                    {testResult.message}
                  </div>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-title">Notifications & Android Usage Tracking</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-ghost"
                  onClick={async () => {
                    await requestNotificationPermission();
                    playAlarmSound();
                  }}
                >
                  <Volume2 size={16} /> Test Alarm Sound & Notifications
                </button>

                {isAndroidNative() && (
                  <button
                    className="btn btn-primary"
                    onClick={openAndroidUsageSettings}
                  >
                    <ShieldCheck size={16} />
                    {androidPerm
                      ? 'Android Usage Access Granted ✅'
                      : 'Enable Android Usage Access Permission'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="bottom-nav">
        {navItems.slice(0, 6).map((item) => (
          <button
            key={item.id}
            className={`bottom-nav-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function guessAndroidCategory(pkg: string): ActivityCategory {
  const p = pkg.toLowerCase();
  if (
    p.includes('instagram') ||
    p.includes('facebook') ||
    p.includes('tiktok') ||
    p.includes('musically') ||
    p.includes('youtube') ||
    p.includes('twitter')
  ) {
    return 'distraction';
  }
  if (p.includes('notion') || p.includes('docs') || p.includes('slack')) {
    return 'work';
  }
  if (p.includes('udemy') || p.includes('coursera') || p.includes('duolingo')) {
    return 'self_dev';
  }
  return 'neutral';
}

export default App;
