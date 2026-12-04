import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  CalendarCheck,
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
  BookOpen,
  Moon,
  X,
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

type MainTab = 'home' | 'plan' | 'insights' | 'islamic' | 'settings';
type PlanSub = 'tasks' | 'habits' | 'timetable';
type InsightsSub = 'monitor' | 'report' | 'goals_notes';

export function App() {
  const [tab, setTab] = useState<MainTab>('home');
  const [planSub, setPlanSub] = useState<PlanSub>('tasks');
  const [insightsSub, setInsightsSub] = useState<InsightsSub>('monitor');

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

  // Quick-Add Task Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<LifeCategory>('work');
  const [newPriority, setNewPriority] = useState<Priority>('medium');
  const [newTime, setNewTime] = useState('');
  const [newAlarm, setNewAlarm] = useState(true);
  const [newRecurring, setNewRecurring] = useState(false);

  // Islamic Prayer Times & Alarms (kept in Arabic)
  const [cityIdx, setCityIdx] = useState<number>(() =>
    Number(localStorage.getItem('planos_prayer_city_idx') || '0')
  );
  const [prayerTimes, setPrayerTimes] = useState<PrayerTimes | null>(null);
  const [prayerAlarmsEnabled, setPrayerAlarmsEnabled] = useState<boolean>(
    () => localStorage.getItem('planos_prayer_alarms') !== 'false'
  );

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
            .filter((app) => app.totalTimeInForegroundMs > 30000)
            .sort((x, y) => y.totalTimeInForegroundMs - x.totalTimeInForegroundMs)
            .slice(0, 20)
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
            // Sync Xiaomi phone usage snapshot to Supabase so Laptop sees it live!
            await sb
              .from('activity_logs')
              .delete()
              .eq('log_date', todayStr)
              .eq('device_type', 'phone');
            await sb.from('activity_logs').insert(
              phoneSummaries.map((p) => ({
                log_date: todayStr,
                device_type: 'phone',
                app_name: p.app_name,
                window_title: p.top_title || '',
                category: p.category,
                duration_seconds: p.seconds,
                is_idle: false,
                recorded_at: new Date().toISOString(),
              }))
            );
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

  // Fetch daily prayer times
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

  // Alarms checker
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

  const nextPrayerChip = useMemo(() => {
    if (!prayerTimes) return null;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    for (const p of PRAYER_NAMES_AR) {
      const tStr = prayerTimes[p.key]?.slice(0, 5);
      if (!tStr) continue;
      const [h, m] = tStr.split(':').map(Number);
      if (h * 60 + m > nowMins) return `${p.label} ${tStr}`;
    }
    return `الفجر ${prayerTimes.Fajr?.slice(0, 5)}`;
  }, [prayerTimes]);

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
    setShowAddModal(false);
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

  // Clean 5-tab navigation (fits both Desktop Sidebar and Mobile Floating Dock!)
  const navItems: { id: MainTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <LayoutDashboard size={19} /> },
    { id: 'plan', label: 'Plan', icon: <CalendarCheck size={19} /> },
    { id: 'insights', label: 'Insights', icon: <BarChart3 size={19} /> },
    { id: 'islamic', label: 'الصلاة', icon: <Moon size={19} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={19} /> },
  ];

  const sbConnected = Boolean(getSupabaseClient());
  const hr = new Date().getHours();
  const greeting = hr < 12 ? 'Good Morning' : hr < 18 ? 'Good Afternoon' : 'Good Evening';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">P</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 16, letterSpacing: '-0.02em' }}>
              PlanOS
            </div>
            <div style={{ fontSize: 11, color: '#64748b' }}>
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

        <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid var(--border)' }}>
          <button
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={16} /> New Task
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        {/* Clean Top Header */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 22,
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>
              {tab === 'home'
                ? greeting
                : tab === 'islamic'
                ? 'الصلاة والدين 🕌'
                : navItems.find((n) => n.id === tab)?.label}
            </h1>
            <p style={{ fontSize: 13, color: '#64748b' }}>
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {nextPrayerChip && tab !== 'islamic' && (
              <button
                className="btn btn-ghost"
                style={{
                  borderColor: '#BBF7D0',
                  background: '#F0FDF4',
                  color: '#15803D',
                  fontFamily: "'Cairo', sans-serif",
                  padding: '7px 13px',
                }}
                onClick={() => setTab('islamic')}
              >
                <Moon size={14} /> {nextPrayerChip}
              </button>
            )}
            <button
              className="btn btn-ghost"
              style={{ padding: '9px 11px' }}
              onClick={loadAll}
              title="Refresh"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </header>

        {/* ==================== 1. HOME (CLEAN BENTO) ==================== */}
        {tab === 'home' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {isAndroidNative() && !androidPerm && (
              <div
                className="card"
                style={{
                  background: '#FFFBEB',
                  borderColor: '#FDE68A',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ fontSize: 13, color: '#92400E', fontWeight: 600 }}>
                  📱 Enable <strong>Usage Access</strong> so PlanOS can track your Xiaomi apps & sync with your laptop.
                </div>
                <button
                  className="btn btn-primary"
                  style={{ padding: '7px 14px', fontSize: 12 }}
                  onClick={openAndroidUsageSettings}
                >
                  Grant Permission
                </button>
              </div>
            )}

            {/* Unified Hero Overview Card */}
            <div className="card hero-bento">
              <ScoreRing score={scoreInfo.score} size={120} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 180 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>
                    DAILY PRODUCTIVITY
                  </div>
                  <div style={{ fontSize: 19, fontWeight: 800 }}>
                    {scoreInfo.score >= 75
                      ? 'Strong Momentum 🔥'
                      : scoreInfo.score >= 45
                      ? 'Steady Progress 💪'
                      : 'Time to Focus ⚡'}
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                      <span style={{ color: '#94a3b8' }}>Focused Time</span>
                      <strong style={{ color: '#10b981' }}>
                        {formatDuration(scoreInfo.productiveSeconds)}
                      </strong>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(100, (scoreInfo.productiveSeconds / 14400) * 100)}%`,
                          background: '#10b981',
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                      <span style={{ color: '#94a3b8' }}>Distractions</span>
                      <strong style={{ color: '#ef4444' }}>
                        {formatDuration(scoreInfo.distractionSeconds)}
                      </strong>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(100, (scoreInfo.distractionSeconds / 7200) * 100)}%`,
                          background: '#ef4444',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Compact Live Devices Status */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 165 }}>
                <div className="row-item" style={{ padding: '8px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Laptop size={16} color="#818cf8" />
                    <div style={{ overflow: 'hidden' }}>
                      <div style={{ fontSize: 10, color: '#64748b' }}>LAPTOP</div>
                      <div style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 110 }}>
                        {laptopStatus ? (laptopStatus.is_idle ? 'Idle' : laptopStatus.current_app || 'Active') : 'Offline'}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="row-item" style={{ padding: '8px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Smartphone size={16} color="#34d399" />
                    <div>
                      <div style={{ fontSize: 10, color: '#64748b' }}>PHONE</div>
                      <div style={{ fontSize: 12, fontWeight: 700 }}>
                        {phoneStatus ? phoneStatus.current_app || 'Active' : isAndroidNative() ? 'Tracking' : 'Standby'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2-Column Workspace: Today's Tasks | Focus & Companion */}
            <div className="grid-2">
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="card-title" style={{ marginBottom: 4 }}>
                  <span>Today's Priorities</span>
                  <button
                    className="btn btn-ghost"
                    style={{ padding: '5px 10px', fontSize: 12 }}
                    onClick={() => {
                      setTab('plan');
                      setPlanSub('tasks');
                    }}
                  >
                    See All ({tasks.length})
                  </button>
                </div>

                {tasks.filter((t) => t.status !== 'done').slice(0, 5).map((t) => (
                  <div key={t.id} className="row-item">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button
                        onClick={() => handleToggleTask(t)}
                        style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}
                      >
                        <Circle size={19} />
                      </button>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600 }}>{t.title}</div>
                        <div style={{ fontSize: 11, color: CATEGORY_META[t.category].color, marginTop: 2 }}>
                          {CATEGORY_META[t.category].label}
                          {t.due_time ? ` • ⏰ ${t.due_time.slice(0, 5)}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}

                {tasks.filter((t) => t.status !== 'done').length === 0 && (
                  <div style={{ textAlign: 'center', padding: 28, color: '#64748b', fontSize: 13 }}>
                    All caught up for today! 🎉
                  </div>
                )}

                <button
                  className="btn btn-ghost"
                  style={{ marginTop: 'auto', borderStyle: 'dashed' }}
                  onClick={() => setShowAddModal(true)}
                >
                  <Plus size={15} /> Quick Add Task
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <PomodoroTimer />
                <RobotAvatar mood={avatarMood} currentApp={laptopStatus?.current_app} />
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. PLAN (TASKS | HABITS | SCHEDULE) ==================== */}
        {tab === 'plan' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div className="segmented">
                <button
                  className={`segmented-btn ${planSub === 'tasks' ? 'active' : ''}`}
                  onClick={() => setPlanSub('tasks')}
                >
                  Tasks ({tasks.filter((t) => t.status !== 'done').length})
                </button>
                <button
                  className={`segmented-btn ${planSub === 'habits' ? 'active' : ''}`}
                  onClick={() => setPlanSub('habits')}
                >
                  Habits ({habits.length})
                </button>
                <button
                  className={`segmented-btn ${planSub === 'timetable' ? 'active' : ''}`}
                  onClick={() => setPlanSub('timetable')}
                >
                  Timetable
                </button>
              </div>

              {planSub === 'tasks' && (
                <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
                  <Plus size={16} /> New Task
                </button>
              )}
            </div>

            {planSub === 'tasks' && (
              <>
                <div className="pill-tabs">
                  <button
                    className={`pill-tab ${catFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setCatFilter('all')}
                  >
                    All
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

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredTasks.map((t) => (
                    <div
                      key={t.id}
                      className="row-item"
                      style={{ opacity: t.status === 'done' ? 0.55 : 1 }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button
                          onClick={() => handleToggleTask(t)}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            color: t.status === 'done' ? '#10b981' : '#64748b',
                          }}
                        >
                          {t.status === 'done' ? <CheckCircle2 size={21} /> : <Circle size={21} />}
                        </button>
                        <div>
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: 14,
                              textDecoration: t.status === 'done' ? 'line-through' : 'none',
                            }}
                          >
                            {t.title}
                          </div>
                          <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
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
                              <span className="badge" style={{ background: '#FFFBEB', color: '#B45309' }}>
                                ⏰ {t.due_time.slice(0, 5)}
                              </span>
                            )}
                            {t.is_recurring && (
                              <span className="badge" style={{ background: '#F1EFEA', color: '#4A4945' }}>
                                Daily
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        className="btn btn-danger"
                        style={{ padding: '6px 9px' }}
                        onClick={() => handleDeleteTask(t.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {filteredTasks.length === 0 && (
                    <div className="card" style={{ textAlign: 'center', color: '#64748b', padding: 36 }}>
                      No tasks in this category yet. Click <strong>New Task</strong> to add one.
                    </div>
                  )}
                </div>
              </>
            )}

            {planSub === 'habits' && (
              <HabitsTimetableView
                habits={habits}
                timetable={timetable}
                onRefresh={loadAll}
                section="habits"
              />
            )}

            {planSub === 'timetable' && (
              <HabitsTimetableView
                habits={habits}
                timetable={timetable}
                onRefresh={loadAll}
                section="timetable"
              />
            )}
          </div>
        )}

        {/* ==================== 3. INSIGHTS (MONITOR | REPORT | GOALS & NOTES) ==================== */}
        {tab === 'insights' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="segmented">
              <button
                className={`segmented-btn ${insightsSub === 'monitor' ? 'active' : ''}`}
                onClick={() => setInsightsSub('monitor')}
              >
                Activity Monitor
              </button>
              <button
                className={`segmented-btn ${insightsSub === 'report' ? 'active' : ''}`}
                onClick={() => setInsightsSub('report')}
              >
                Daily Report & Journal
              </button>
              <button
                className={`segmented-btn ${insightsSub === 'goals_notes' ? 'active' : ''}`}
                onClick={() => setInsightsSub('goals_notes')}
              >
                Goals & Notes
              </button>
            </div>

            {insightsSub === 'monitor' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="pill-tabs">
                  <button
                    className={`pill-tab ${deviceFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setDeviceFilter('all')}
                  >
                    All Devices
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
                    <span>Top Apps & Websites Today</span>
                    <span style={{ fontSize: 12, color: '#64748b' }}>Tap category to re-classify</span>
                  </div>

                  {filteredActivities.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: 32, color: '#64748b', fontSize: 13 }}>
                      No activity logged yet today.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {filteredActivities.map((act, idx) => {
                        const maxSec = filteredActivities[0]?.seconds || 1;
                        const pct = Math.max(4, Math.round((act.seconds / maxSec) * 100));
                        const meta = ACTIVITY_CAT_META[act.category];
                        return (
                          <div key={`${act.device_type}-${act.app_name}-${idx}`} className="row-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                {act.device_type === 'phone' ? (
                                  <Smartphone size={15} color="#34d399" />
                                ) : (
                                  <Laptop size={15} color="#818cf8" />
                                )}
                                <strong style={{ fontSize: 14 }}>{act.app_name}</strong>
                                <span style={{ fontSize: 12, color: '#94a3b8' }}>
                                  {formatDuration(act.seconds)}
                                </span>
                              </div>
                              <select
                                className="select"
                                style={{ width: 'auto', padding: '5px 10px', fontSize: 12 }}
                                value={act.category}
                                onChange={(e) =>
                                  handleRuleChange(act.app_name, e.target.value as ActivityCategory)
                                }
                              >
                                <option value="work">Work</option>
                                <option value="university">University</option>
                                <option value="self_dev">Self-Dev</option>
                                <option value="distraction">Distraction</option>
                                <option value="neutral">Neutral</option>
                              </select>
                            </div>
                            <div className="progress-track">
                              <div className="progress-fill" style={{ width: `${pct}%`, background: meta.color }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {insightsSub === 'report' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="grid-3">
                  <div className="card">
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>TASK POINTS</div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: '#818cf8', marginTop: 4 }}>
                      +{scoreInfo.taskScore} <span style={{ fontSize: 14, color: '#64748b' }}>/ 50</span>
                    </div>
                  </div>
                  <div className="card">
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>FOCUS POINTS</div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: '#10b981', marginTop: 4 }}>
                      +{scoreInfo.focusScore} <span style={{ fontSize: 14, color: '#64748b' }}>/ 50</span>
                    </div>
                  </div>
                  <div className="card">
                    <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600 }}>DISTRACTION PENALTY</div>
                    <div style={{ fontSize: 28, fontWeight: 800, color: '#ef4444', marginTop: 4 }}>
                      -{scoreInfo.distractionPenalty}
                    </div>
                  </div>
                </div>

                <div className="grid-2">
                  {/* 7-Day Score Trend */}
                  <div className="card">
                    <div className="card-title">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Sparkles size={16} color="#fbbf24" /> 7-Day Score Trend
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, height: 140, paddingTop: 14 }}>
                      {Array.from({ length: 7 }, (_, idx) => {
                        const d = new Date();
                        d.setDate(d.getDate() - (6 - idx));
                        const ds = d.toISOString().slice(0, 10);
                        const todayStr = new Date().toISOString().slice(0, 10);
                        const found = journals.find((j) => j.journal_date === ds);
                        const val = ds === todayStr ? scoreInfo.score : found?.score ?? 0;
                        const label = d.toLocaleDateString('en-US', { weekday: 'short' });
                        return (
                          <div key={ds} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                            <span style={{ fontSize: 11, color: '#4A4945', fontWeight: 700 }}>{val}</span>
                            <div
                              style={{
                                width: '100%',
                                maxWidth: 28,
                                height: `${Math.max(8, val)}%`,
                                borderRadius: 7,
                                background: val >= 75 ? '#15803D' : val >= 45 ? '#191919' : '#D4D1C8',
                              }}
                            />
                            <span style={{ fontSize: 11, color: '#787670' }}>{label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Daily Journal */}
                  <div className="card">
                    <div className="card-title">
                      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <BookOpen size={16} color="#38bdf8" /> Daily Journal & Mood
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                      {([['great', '🔥 Great'], ['good', '🙂 Good'], ['okay', '😐 Okay'], ['tired', '😴 Tired']] as [MoodType, string][]).map(([m, label]) => (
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
                      placeholder="Quick reflection on your day..."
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
                      {journalSaved && <span style={{ color: '#10b981', fontSize: 13 }}>Saved ✅</span>}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {insightsSub === 'goals_notes' && (
              <NotesGoalsView notes={notes} goals={goals} onRefresh={loadAll} />
            )}
          </div>
        )}

        {/* ==================== 4. PRAYER & DEEN (ARABIC RTL) ==================== */}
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

        {/* ==================== 5. SETTINGS ==================== */}
        {tab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 680 }}>
            <div className="card">
              <div className="card-title">Cloud Sync (Supabase)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 }}>
                    Supabase Project URL
                  </label>
                  <input
                    className="input"
                    placeholder="https://xxxxx.supabase.co"
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 }}>
                    Supabase Publishable / Anon Key
                  </label>
                  <input
                    className="input"
                    type="password"
                    placeholder="sb_publishable_..."
                    value={sbKey}
                    onChange={(e) => setSbKey(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 4 }}>
                    Local Laptop Tracker URL
                  </label>
                  <input
                    className="input"
                    value={localUrl}
                    onChange={(e) => setLocalUrl(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                  <button
                    className="btn btn-primary"
                    onClick={() => {
                      saveSupabaseConfig(sbUrl, sbKey, localUrl);
                      setSavedMsg('Saved!');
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
                    Test Connection
                  </button>
                  {savedMsg && <span style={{ color: '#10b981', fontSize: 13 }}>{savedMsg}</span>}
                </div>
                {testResult && (
                  <div
                    style={{
                      fontSize: 13,
                      padding: '10px 14px',
                      borderRadius: 12,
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
              <div className="card-title">Permissions & Audio</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-ghost"
                  onClick={async () => {
                    await requestNotificationPermission();
                    playAlarmSound();
                  }}
                >
                  <Volume2 size={15} /> Test Alarm & Notifications
                </button>
                {isAndroidNative() && (
                  <button className="btn btn-primary" onClick={openAndroidUsageSettings}>
                    <ShieldCheck size={15} />
                    {androidPerm ? 'Usage Access Granted ✅' : 'Grant Android Usage Access'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Floating Quick-Add Button */}
      {tab !== 'islamic' && (
        <button className="fab" onClick={() => setShowAddModal(true)} title="Add New Task">
          <Plus size={24} />
        </button>
      )}

      {/* Clean Quick-Add Task Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <form
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddTask}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: 17, fontWeight: 800 }}>New Task & Reminder</h3>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ padding: 6 }}
                onClick={() => setShowAddModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            <input
              autoFocus
              className="input"
              placeholder="What needs to get done?"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />

            <div className="grid-2" style={{ gap: 10 }}>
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

            <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="time"
                className="input"
                style={{ width: 135 }}
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
              />
              <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={newAlarm} onChange={(e) => setNewAlarm(e.target.checked)} />
                <Bell size={14} /> Alarm
              </label>
              <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={newRecurring} onChange={(e) => setNewRecurring(e.target.checked)} />
                Repeat Daily
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setShowAddModal(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Add Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sleek Floating Mobile Bottom Bar (ALL 5 tabs visible!) */}
      <nav className="bottom-nav">
        {navItems.map((item) => (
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
