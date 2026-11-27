import React, { useState } from 'react';
import { useFocusStore } from '../store/useFocusStore';
import { useAppStore } from '../store/useAppStore';
import { GlassPanel } from './GlassPanel';
import { Slider } from './ui';
import {
  Play,
  Pause,
  Volume2,
  Waves,
  Music,
  CloudRain,
  Coffee,
  Flame,
  Wind,
  Keyboard,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { audioEngine } from '../utils/audioEngine';

const tracks = [
  { id: 'lofi', label: 'Lo-fi', synthetic: false, icon: Music },
  { id: 'rain', label: 'Rain', synthetic: true, icon: CloudRain },
  { id: 'coffee', label: 'Coffee', synthetic: true, icon: Coffee },
  { id: 'fireplace', label: 'Fire', synthetic: true, icon: Flame },
  { id: 'ocean', label: 'Ocean', synthetic: true, icon: Waves },
  { id: 'wind', label: 'Wind', synthetic: true, icon: Wind },
  { id: 'keyboard', label: 'Keys', synthetic: true, icon: Keyboard },
];

const noises = [
  { id: 'white', label: 'White' },
  { id: 'brown', label: 'Brown' },
  { id: 'pink', label: 'Pink' },
];

export const MiniPlayer = () => {
  const { isActive, timeLeft, setIsActive, volumes, setVolume } = useFocusStore();
  const { activeTab: appActiveTab, setActiveTab } = useAppStore();
  const [showSounds, setShowSounds] = useState(false);

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timeString = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  const shouldShow = appActiveTab !== 'focus' && isActive;

  const handleVolumeChange = (id: string, val: number, isNoise = false) => {
    audioEngine.resume();
    setVolume(id, val);
    const track = tracks.find((t) => t.id === id);
    if (isNoise) {
      audioEngine.setNoiseVolume(id, val);
    } else if (track?.synthetic) {
      audioEngine.setSyntheticVolume(id, val);
    } else {
      audioEngine.setVolume(id, val);
    }
  };

  const hasActiveSounds = Object.values(volumes).some((v) => v > 0);

  return (
    <AnimatePresence>
      {shouldShow && (
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.95 }}
          transition={{ duration: 0.2 }}
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 9900,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '12px',
          }}
        >
          <AnimatePresence>
            {showSounds && (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.97 }}
                transition={{ duration: 0.16 }}
              >
                <GlassPanel style={{ padding: '16px', width: '296px', maxHeight: '400px', overflowY: 'auto' }}>
                  <h4 style={{ marginBottom: '12px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Volume2 size={15} strokeWidth={1.75} /> Ambient Sounds
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {tracks.map((t) => {
                      const Icon = t.icon;
                      return (
                        <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              fontSize: '0.8rem',
                              width: '82px',
                              flexShrink: 0,
                              color: volumes[t.id] > 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            <Icon size={13} strokeWidth={1.75} />
                            {t.label}
                          </span>
                          <Slider
                            min={0}
                            max={1}
                            step={0.05}
                            value={volumes[t.id] || 0}
                            ariaLabel={`${t.label} volume`}
                            showValue={false}
                            onChange={(val) => handleVolumeChange(t.id, val)}
                          />
                        </div>
                      );
                    })}
                    <div style={{ height: '1px', background: 'var(--glass-border)', margin: '6px 0' }} />
                    <h4 style={{ marginBottom: '4px', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Waves size={15} strokeWidth={1.75} /> Color Noise
                    </h4>
                    {noises.map((n) => (
                      <div key={n.id} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span
                          style={{
                            fontSize: '0.8rem',
                            width: '82px',
                            flexShrink: 0,
                            color: volumes[n.id] > 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {n.label}
                        </span>
                        <Slider
                          min={0}
                          max={1}
                          step={0.05}
                          value={volumes[n.id] || 0}
                          ariaLabel={`${n.label} noise volume`}
                          showValue={false}
                          onChange={(val) => handleVolumeChange(n.id, val, true)}
                        />
                      </div>
                    ))}
                  </div>
                </GlassPanel>
              </motion.div>
            )}
          </AnimatePresence>

          <GlassPanel
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '10px 18px',
              borderRadius: '999px',
            }}
            onClick={(e: React.MouseEvent) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', flexDirection: 'column', cursor: 'pointer' }} onClick={() => setActiveTab('focus')}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.08em' }}>
                Focus
              </span>
              <span className="tabular-nums" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {timeString}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderLeft: '1px solid var(--glass-border)', paddingLeft: '12px' }}>
              <button
                type="button"
                className={`glass-button ${hasActiveSounds ? 'primary' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowSounds(!showSounds);
                }}
                style={{ width: '36px', height: '36px', padding: 0, justifyContent: 'center' }}
                aria-label="Ambient Sounds"
                title="Ambient Sounds"
              >
                <Volume2 size={16} />
              </button>
              <button
                type="button"
                className="glass-button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsActive(!isActive);
                }}
                style={{ width: '36px', height: '36px', padding: 0, justifyContent: 'center' }}
                aria-label={isActive ? 'Pause timer' : 'Resume timer'}
              >
                {isActive ? <Pause size={16} /> : <Play size={16} />}
              </button>
            </div>
          </GlassPanel>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
