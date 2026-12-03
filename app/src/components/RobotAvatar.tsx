import React, { useEffect, useRef, useState } from 'react';
import { Footprints, Upload, ZoomIn, ZoomOut } from 'lucide-react';
import { ActivityCategory } from '../types';
import { Character3D } from './Character3D';

export type AvatarMood = ActivityCategory | 'idle' | 'celebrate';

interface Props {
  mood: AvatarMood;
  currentApp?: string;
}

const MOOD_INFO: Record<
  AvatarMood,
  { accent: string; title: string; message: string }
> = {
  work: {
    accent: '#818cf8',
    title: 'Work Mode 💻',
    message: 'Locked in! Keep up the great focus.',
  },
  university: {
    accent: '#38bdf8',
    title: 'Study & University Mode 📚',
    message: 'Deep study mode — every minute counts!',
  },
  self_dev: {
    accent: '#c084fc',
    title: 'Self-Development Mode 🚀',
    message: 'Investing in yourself today — best ROI!',
  },
  distraction: {
    accent: '#ef4444',
    title: 'Distraction Alert 😤',
    message: 'Heads up! Time is slipping away — get back on track.',
  },
  idle: {
    accent: '#64748b',
    title: 'Idle / Break Mode 😴',
    message: 'Taking a breather... waiting for you to get back.',
  },
  neutral: {
    accent: '#10b981',
    title: 'Ready to Assist ✨',
    message: 'Here with you all day! Upload a .glb 3D model anytime or continue with your avatar.',
  },
  celebrate: {
    accent: '#fbbf24',
    title: 'Awesome!! 🎉',
    message: 'Task completed! Your daily score is climbing!',
  },
};

export const RobotAvatar: React.FC<Props> = ({ mood, currentApp }) => {
  const info = MOOD_INFO[mood] || MOOD_INFO.neutral;
  const [glbUrl, setGlbUrl] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [scale, setScale] = useState(1.0);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-detect if /avatars/character.glb exists in public/avatars/
  useEffect(() => {
    fetch('/avatars/character.glb', { method: 'HEAD' })
      .then((res) => {
        if (res.ok && res.headers.get('content-type')?.includes('model')) {
          setGlbUrl('/avatars/character.glb');
        }
      })
      .catch(() => {});
  }, []);

  const handleGlbUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    setGlbUrl(objectUrl);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 16, ry: x * 22 });
  };

  return (
    <div
      className="card"
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 20,
        flexWrap: 'wrap',
        borderColor: `${info.accent}55`,
        background: `linear-gradient(135deg, #131a2a 0%, ${info.accent}1c 100%)`,
        perspective: 800,
      }}
    >
      {glbUrl ? (
        <Character3D
          modelUrl={glbUrl}
          mood={mood}
          isRunning={isRunning}
          scale={scale}
        />
      ) : (
        <div
          style={{
            position: 'relative',
            width: 120,
            height: 184,
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transformStyle: 'preserve-3d',
            transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${scale})`,
            transition: 'transform 0.15s ease-out',
          }}
        >
          <div
            style={{
              position: 'absolute',
              bottom: 4,
              width: 96,
              height: 22,
              borderRadius: '50%',
              border: `2px solid ${info.accent}`,
              background: `radial-gradient(circle, ${info.accent}44 0%, transparent 72%)`,
              boxShadow: `0 0 18px ${info.accent}66`,
              transform: 'rotateX(65deg)',
            }}
          />
          <img
            src={`/avatars/full_${mood}.png`}
            alt={info.title}
            style={{
              height: 174,
              width: 'auto',
              objectFit: 'contain',
              position: 'relative',
              zIndex: 2,
              transform: 'translateZ(24px)',
              filter: 'drop-shadow(0 12px 18px rgba(0,0,0,0.65))',
            }}
          />
        </div>
      )}

      <div style={{ flex: 1, minWidth: 220 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 6,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontWeight: 800, fontSize: 17, color: info.accent }}>
            {info.title}
          </span>
          {currentApp && (
            <span className="badge" style={{ background: '#0b0f19', color: '#94a3b8' }}>
              {currentApp}
            </span>
          )}
        </div>
        <p style={{ fontSize: 14, color: '#e2e8f0', lineHeight: 1.7, marginBottom: 12 }}>
          {info.message}
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".glb,.gltf"
            style={{ display: 'none' }}
            onChange={handleGlbUpload}
          />
          <button
            className="btn btn-primary"
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} /> Upload 3D Model (.glb)
          </button>

          {glbUrl && (
            <button
              className={`btn ${isRunning ? 'btn-danger' : 'btn-ghost'}`}
              style={{ padding: '6px 12px', fontSize: 13 }}
              onClick={() => setIsRunning((r) => !r)}
            >
              <Footprints size={15} />
              {isRunning ? 'Stop Run' : '3D Run'}
            </button>
          )}

          <button
            className="btn btn-ghost"
            style={{ padding: '6px 10px' }}
            onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.12).toFixed(2))))}
            title="Zoom Out"
          >
            <ZoomOut size={15} />
          </button>
          <button
            className="btn btn-ghost"
            style={{ padding: '6px 10px' }}
            onClick={() => setScale((s) => Math.min(1.25, Number((s + 0.12).toFixed(2))))}
            title="Zoom In"
          >
            <ZoomIn size={15} />
          </button>
        </div>
      </div>
    </div>
  );
};
