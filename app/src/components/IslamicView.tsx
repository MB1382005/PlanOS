import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  Circle,
  Moon,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

export interface PrayerTimes {
  Fajr: string;
  Dhuhr: string;
  Asr: string;
  Maghrib: string;
  Isha: string;
}

const PRAYER_NAMES_AR: { key: keyof PrayerTimes; label: string }[] = [
  { key: 'Fajr', label: 'الفجر' },
  { key: 'Dhuhr', label: 'الظهر' },
  { key: 'Asr', label: 'العصر' },
  { key: 'Maghrib', label: 'المغرب' },
  { key: 'Isha', label: 'العشاء' },
];

const CITIES = [
  { city: 'Cairo', country: 'Egypt', label: 'القاهرة، مصر' },
  { city: 'Alexandria', country: 'Egypt', label: 'الإسكندرية، مصر' },
  { city: 'Giza', country: 'Egypt', label: 'الجيزة، مصر' },
  { city: 'Mansoura', country: 'Egypt', label: 'المنصورة، مصر' },
  { city: 'Tanta', country: 'Egypt', label: 'طنطا، مصر' },
  { city: 'Riyadh', country: 'Saudi Arabia', label: 'الرياض، السعودية' },
  { city: 'Makkah', country: 'Saudi Arabia', label: 'مكة المكرمة' },
];

const AZKAR_MORNING = [
  { id: 'm1', text: 'آية الكرسي (اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...)', target: 1 },
  { id: 'm2', text: 'سورة الإخلاص والمعوذتين (الفلق والناس)', target: 3 },
  { id: 'm3', text: 'أصبحنا وأصبح الملك لله والحمد لله، لا إله إلا الله وحده لا شريك له...', target: 1 },
  { id: 'm4', text: 'اللهم بك أصبحنا وبك أمسينا وبك نحيا وبك نموت وإليك النشور', target: 1 },
  { id: 'm5', text: 'بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم', target: 3 },
  { id: 'm6', text: 'رضيت بالله رباً وبالإسلام ديناً وبمحمد ﷺ نبياً', target: 3 },
  { id: 'm7', text: 'حسبي الله لا إله إلا هو عليه توكلت وهو رب العرش العظيم', target: 7 },
];

const AZKAR_EVENING = [
  { id: 'e1', text: 'آية الكرسي (اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ...)', target: 1 },
  { id: 'e2', text: 'سورة الإخلاص والمعوذتين (الفلق والناس)', target: 3 },
  { id: 'e3', text: 'أمسينا وأمسى الملك لله والحمد لله، لا إله إلا الله وحده لا شريك له...', target: 1 },
  { id: 'e4', text: 'اللهم بك أمسينا وبك أصبحنا وبك نحيا وبك نموت وإليك المصير', target: 1 },
  { id: 'e5', text: 'أعوذ بكلمات الله التامات من شر ما خلق', target: 3 },
  { id: 'e6', text: 'بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم', target: 3 },
];

const TASBIH_LIST = [
  { id: 't1', label: 'سبحان الله', target: 33 },
  { id: 't2', label: 'الحمد لله', target: 33 },
  { id: 't3', label: 'الله أكبر', target: 33 },
  { id: 't4', label: 'أستغفر الله العظيم', target: 100 },
  { id: 't5', label: 'اللهم صلِّ وسلم على نبينا محمد ﷺ', target: 100 },
];

interface Props {
  prayerTimes: PrayerTimes | null;
  cityIdx: number;
  onChangeCity: (idx: number) => void;
  prayerAlarmsEnabled: boolean;
  onTogglePrayerAlarms: (enabled: boolean) => void;
}

export const IslamicView: React.FC<Props> = ({
  prayerTimes,
  cityIdx,
  onChangeCity,
  prayerAlarmsEnabled,
  onTogglePrayerAlarms,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);

  // Daily prayed tracker
  const [prayed, setPrayed] = useState<Record<string, boolean>>(() => {
    const raw = localStorage.getItem(`planos_prayed_${todayStr}`);
    return raw ? JSON.parse(raw) : {};
  });

  // Azkar tab & counts
  const [azkarTab, setAzkarTab] = useState<'morning' | 'evening'>(
    new Date().getHours() < 15 ? 'morning' : 'evening'
  );
  const [azkarCounts, setAzkarCounts] = useState<Record<string, number>>(() => {
    const raw = localStorage.getItem(`planos_azkar_${todayStr}`);
    return raw ? JSON.parse(raw) : {};
  });

  // Tasbih counts
  const [tasbihCounts, setTasbihCounts] = useState<Record<string, number>>(() => {
    const raw = localStorage.getItem(`planos_tasbih_${todayStr}`);
    return raw ? JSON.parse(raw) : {};
  });

  // Quran daily wird
  const [quran, setQuran] = useState<{
    surah: string;
    page: number;
    todayPages: number;
    dailyTarget: number;
  }>(() => {
    const raw = localStorage.getItem('planos_quran_wird');
    if (raw) return JSON.parse(raw);
    return { surah: 'سورة البقرة', page: 1, todayPages: 0, dailyTarget: 4 };
  });

  const [nowTick, setNowTick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const togglePrayed = (key: string) => {
    const next = { ...prayed, [key]: !prayed[key] };
    setPrayed(next);
    localStorage.setItem(`planos_prayed_${todayStr}`, JSON.stringify(next));
  };

  const incrementZikr = (id: string, target: number) => {
    const cur = azkarCounts[id] || 0;
    if (cur >= target) return;
    const next = { ...azkarCounts, [id]: cur + 1 };
    setAzkarCounts(next);
    localStorage.setItem(`planos_azkar_${todayStr}`, JSON.stringify(next));
  };

  const incrementTasbih = (id: string) => {
    const next = { ...tasbihCounts, [id]: (tasbihCounts[id] || 0) + 1 };
    setTasbihCounts(next);
    localStorage.setItem(`planos_tasbih_${todayStr}`, JSON.stringify(next));
  };

  const updateQuran = (patch: Partial<typeof quran>) => {
    const next = { ...quran, ...patch };
    setQuran(next);
    localStorage.setItem('planos_quran_wird', JSON.stringify(next));
  };

  // Next prayer calculation
  const nextPrayer = useMemo(() => {
    if (!prayerTimes) return null;
    const now = new Date(nowTick);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    for (const p of PRAYER_NAMES_AR) {
      const tStr = prayerTimes[p.key]?.slice(0, 5);
      if (!tStr) continue;
      const [h, m] = tStr.split(':').map(Number);
      const mins = h * 60 + m;
      if (mins > nowMins) {
        const diff = mins - nowMins;
        return { label: p.label, time: tStr, diffH: Math.floor(diff / 60), diffM: diff % 60 };
      }
    }
    return { label: 'الفجر (غداً)', time: prayerTimes.Fajr?.slice(0, 5) || '--:--', diffH: 0, diffM: 0 };
  }, [prayerTimes, nowTick]);

  const prayedCount = PRAYER_NAMES_AR.filter((p) => prayed[p.key]).length;
  const activeAzkar = azkarTab === 'morning' ? AZKAR_MORNING : AZKAR_EVENING;

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 18, fontFamily: "'Cairo', sans-serif" }}>
      {/* Top Banner: Next Prayer + City & Alarm Controls */}
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, rgba(16,185,129,0.18), rgba(15,23,42,0.95))',
          borderColor: 'rgba(16,185,129,0.4)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#34d399', fontWeight: 800 }}>
            <Moon size={18} />
            <span>الصلاة القادمة: {nextPrayer ? nextPrayer.label : 'جاري التحميل...'}</span>
          </div>
          {nextPrayer && (
            <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>
              {nextPrayer.time}
              {(nextPrayer.diffH > 0 || nextPrayer.diffM > 0) && (
                <span style={{ fontSize: 13, color: '#94a3b8', marginRight: 10 }}>
                  (متبقي {nextPrayer.diffH > 0 ? `${nextPrayer.diffH}س ` : ''}
                  {nextPrayer.diffM} دقيقة)
                </span>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="select"
            style={{ width: 170 }}
            value={cityIdx}
            onChange={(e) => onChangeCity(Number(e.target.value))}
          >
            {CITIES.map((c, idx) => (
              <option key={c.city} value={idx}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            className={`btn ${prayerAlarmsEnabled ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => onTogglePrayerAlarms(!prayerAlarmsEnabled)}
          >
            <Bell size={15} />
            {prayerAlarmsEnabled ? 'تذكير الأذان مفعّل ✅' : 'تفعيل تذكير الأذان'}
          </button>
        </div>
      </div>

      {/* 5 Daily Prayers Tracker */}
      <div className="card">
        <div className="card-title">
          <span>صلوات اليوم الخمس ({prayedCount} / 5)</span>
          <span style={{ fontSize: 12, color: '#34d399' }}>
            {prayedCount === 5 ? 'بارك الله فيك! أتممت صلواتك 🌟' : 'اضغط على الصلاة بعد أدائها'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 10 }}>
          {PRAYER_NAMES_AR.map((p) => {
            const done = Boolean(prayed[p.key]);
            const timeVal = prayerTimes ? prayerTimes[p.key]?.slice(0, 5) : '--:--';
            return (
              <button
                key={p.key}
                onClick={() => togglePrayed(p.key)}
                style={{
                  padding: '14px 12px',
                  borderRadius: 12,
                  border: done ? '1px solid #10b981' : '1px solid #25304a',
                  background: done ? 'rgba(16,185,129,0.16)' : '#1b2438',
                  color: '#f1f5f9',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {done ? <CheckCircle2 size={22} color="#10b981" /> : <Circle size={22} color="#64748b" />}
                <strong style={{ fontSize: 15 }}>{p.label}</strong>
                <span style={{ fontSize: 13, color: done ? '#34d399' : '#94a3b8' }}>{timeVal}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quran Daily Wird + Tasbih */}
      <div className="grid-2">
        {/* Quran Wird */}
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BookOpen size={18} color="#34d399" />
              الورد القرآني اليومي
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                value={quran.surah}
                onChange={(e) => updateQuran({ surah: e.target.value })}
                placeholder="اسم السورة الحالية"
              />
              <input
                type="number"
                className="input"
                style={{ width: 100 }}
                min={1}
                max={604}
                value={quran.page}
                onChange={(e) => updateQuran({ page: Number(e.target.value) })}
                title="رقم الصفحة في المصحف"
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span>إنجاز اليوم: {quran.todayPages} / {quran.dailyTarget} صفحات</span>
              <span style={{ color: '#34d399' }}>صفحة {quran.page}</span>
            </div>

            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, Math.round((quran.todayPages / Math.max(1, quran.dailyTarget)) * 100))}%`,
                  background: '#10b981',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() =>
                  updateQuran({
                    page: Math.min(604, quran.page + 1),
                    todayPages: quran.todayPages + 1,
                  })
                }
              >
                +1 صفحة قرأتها 📖
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => updateQuran({ todayPages: 0 })}
                title="تصفير عداد اليوم"
              >
                <RotateCcw size={15} />
              </button>
            </div>
          </div>
        </div>

        {/* Tasbih Counter */}
        <div className="card">
          <div className="card-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={18} color="#fbbf24" />
              المسبحة الإلكترونية
            </span>
            <button
              className="btn btn-ghost"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => {
                setTasbihCounts({});
                localStorage.removeItem(`planos_tasbih_${todayStr}`);
              }}
            >
              تصفير
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {TASBIH_LIST.map((item) => {
              const count = tasbihCounts[item.id] || 0;
              const done = count >= item.target;
              return (
                <button
                  key={item.id}
                  onClick={() => incrementTasbih(item.id)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: done ? '1px solid #10b981' : '1px solid #25304a',
                    background: done ? 'rgba(16,185,129,0.14)' : '#1b2438',
                    color: '#f1f5f9',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                  }}
                >
                  <span>{item.label}</span>
                  <span className="badge" style={{ background: '#0b0f19', color: done ? '#34d399' : '#fbbf24' }}>
                    {count} / {item.target}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Morning & Evening Azkar */}
      <div className="card">
        <div className="card-title">
          <span>أذكار الصباح والمساء</span>
          <div className="pill-tabs">
            <button
              className={`pill-tab ${azkarTab === 'morning' ? 'active' : ''}`}
              onClick={() => setAzkarTab('morning')}
            >
              ☀️ أذكار الصباح
            </button>
            <button
              className={`pill-tab ${azkarTab === 'evening' ? 'active' : ''}`}
              onClick={() => setAzkarTab('evening')}
            >
              🌙 أذكار المساء
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {activeAzkar.map((z) => {
            const cur = azkarCounts[z.id] || 0;
            const done = cur >= z.target;
            return (
              <div
                key={z.id}
                onClick={() => incrementZikr(z.id, z.target)}
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: done ? 'rgba(16,185,129,0.12)' : '#1b2438',
                  border: done ? '1px solid rgba(16,185,129,0.4)' : '1px solid transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 14, lineHeight: 1.7, color: done ? '#94a3b8' : '#f1f5f9' }}>
                  {z.text}
                </span>
                <span
                  className="badge"
                  style={{
                    flexShrink: 0,
                    background: done ? '#10b981' : '#0b0f19',
                    color: done ? '#0b0f19' : '#34d399',
                  }}
                >
                  {done ? 'تم ✓' : `${cur} / ${z.target}`}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export { CITIES as ISLAMIC_CITIES, PRAYER_NAMES_AR };
