import React from 'react';

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: React.ReactNode;
  badge?: number | string;
  icon?: React.ReactNode;
  title?: string;
}

export interface SegmentedControlProps<T extends string = string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  roleMode?: 'tablist' | 'radiogroup';
  className?: string;
  style?: React.CSSProperties;
}

export function SegmentedControl<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  fullWidth = false,
  roleMode = 'tablist',
  className = '',
  style,
}: SegmentedControlProps<T>) {
  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = options[(idx + 1) % options.length];
      if (next) onChange(next.value);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = options[(idx - 1 + options.length) % options.length];
      if (prev) onChange(prev.value);
    }
  };

  const isRadio = roleMode === 'radiogroup';

  return (
    <div
      role={roleMode}
      aria-label={ariaLabel}
      className={`aura-segmented aura-segmented-${size} ${fullWidth ? 'is-full' : ''} ${className}`}
      style={style}
    >
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        const ariaSelectionProps = isRadio
          ? { role: 'radio' as const, 'aria-checked': isSelected }
          : { role: 'tab' as const, 'aria-selected': isSelected };
        return (
          <button
            key={opt.value}
            type="button"
            {...ariaSelectionProps}
            title={opt.title}
            className={`aura-segmented-tab ${isSelected ? 'is-active' : ''}`}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            {opt.icon && <span className="aura-segmented-icon">{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span className="aura-segmented-badge tabular-nums">{opt.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
