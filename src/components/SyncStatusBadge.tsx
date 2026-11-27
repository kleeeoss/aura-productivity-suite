import React from 'react';
import { useSyncStore, type SyncStatus } from '../store/useSyncStore';
import { useAppStore } from '../store/useAppStore';
import {
  Cloud,
  CheckCircle2,
  RefreshCw,
  CloudOff,
  AlertTriangle,
  AlertCircle,
  HardDrive,
} from 'lucide-react';

interface StatusVisual {
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>;
  color: string;
  badgeBg: string;
  isSpinning?: boolean;
}

const statusMap: Record<SyncStatus, StatusVisual> = {
  'synced': {
    label: 'Synced',
    icon: CheckCircle2,
    color: '#10b981',
    badgeBg: 'rgba(16, 185, 129, 0.15)',
  },
  'syncing': {
    label: 'Syncing...',
    icon: RefreshCw,
    color: '#3b82f6',
    badgeBg: 'rgba(59, 130, 246, 0.15)',
    isSpinning: true,
  },
  'offline-queued': {
    label: 'Offline Queued',
    icon: CloudOff,
    color: '#f59e0b',
    badgeBg: 'rgba(245, 158, 11, 0.15)',
  },
  'conflict-detected': {
    label: 'Conflict Detected',
    icon: AlertTriangle,
    color: '#f97316',
    badgeBg: 'rgba(249, 115, 22, 0.15)',
  },
  'auth-expired': {
    label: 'Auth Expired',
    icon: AlertCircle,
    color: '#ef4444',
    badgeBg: 'rgba(239, 68, 68, 0.15)',
  },
  'error': {
    label: 'Sync Error',
    icon: AlertCircle,
    color: '#ef4444',
    badgeBg: 'rgba(239, 68, 68, 0.15)',
  },
  'idle': {
    label: 'Ready to Sync',
    icon: Cloud,
    color: 'var(--text-secondary, #94a3b8)',
    badgeBg: 'rgba(255, 255, 255, 0.06)',
  },
  'local-only': {
    label: 'Local Only',
    icon: HardDrive,
    color: 'var(--text-secondary, #94a3b8)',
    badgeBg: 'rgba(255, 255, 255, 0.05)',
  },
};

export const SyncStatusBadge: React.FC<{
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
  iconOnly?: boolean;
}> = ({ className, style, compact = false, iconOnly = false }) => {
  const { status, mode, conflicts, lastSyncedAt, syncNow } = useSyncStore();
  const { setActiveTab } = useAppStore();

  const visual = statusMap[status] || statusMap['local-only'];
  const Icon = visual.icon;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (mode === 'google-drive' && status !== 'syncing' && status !== 'auth-expired') {
      syncNow();
    } else {
      setActiveTab('settings');
    }
  };

  const formattedTime = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <button
      onClick={handleClick}
      className={`sync-status-badge ${className || ''}`}
      aria-label={`Sync Status: ${visual.label}`}
      title={
        mode === 'google-drive'
          ? `${visual.label}${formattedTime ? ` • Last synced at ${formattedTime}` : ''}${
              conflicts.length > 0 ? ` • ${conflicts.length} conflict(s)` : ''
            } (Click to sync or configure)`
          : 'Local Only mode (Click to configure sync)'
      }
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: iconOnly ? 'center' : 'flex-start',
        gap: compact ? '6px' : '7px',
        padding: iconOnly ? '0' : compact ? '5px 10px' : '6px 12px',
        minHeight: compact ? '30px' : '34px',
        minWidth: iconOnly ? '32px' : undefined,
        width: iconOnly ? '32px' : undefined,
        borderRadius: 'var(--shape-radius-sm, 7px)',
        background: visual.badgeBg,
        border: `1px solid ${visual.color}33`,
        color: visual.color,
        fontSize: compact ? '0.75rem' : '0.78rem',
        fontWeight: 500,
        cursor: 'pointer',
        transition: 'background 140ms ease, border-color 140ms ease',
        userSelect: 'none',
        ...style,
      }}
    >
      <Icon
        size={13}
        style={visual.isSpinning ? { animation: 'spin 1.5s linear infinite', flexShrink: 0 } : { flexShrink: 0 }}
      />
      {!iconOnly && <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{visual.label}</span>}
      {conflicts.length > 0 && (
        <span
          style={{
            background: '#f97316',
            color: '#fff',
            borderRadius: '9999px',
            padding: '1px 6px',
            fontSize: '0.68rem',
            fontWeight: 700,
            marginLeft: '2px',
          }}
        >
          {conflicts.length}
        </span>
      )}
    </button>
  );
};
