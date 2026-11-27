import React, { useId } from 'react';

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  label?: string;
  unit?: string;
  formatValue?: (value: number) => string;
  ariaLabel?: string;
  showValue?: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const Slider: React.FC<SliderProps> = ({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  label,
  unit = '',
  formatValue,
  ariaLabel,
  showValue = true,
  disabled = false,
  className = '',
  style,
}) => {
  const inputId = useId();
  const safeSpan = max - min;
  const clamped = Math.min(max, Math.max(min, value));
  const percent = safeSpan > 0 ? ((clamped - min) / safeSpan) * 100 : 0;

  return (
    <div className={`aura-slider-field ${className}`} style={style}>
      {(label || showValue) && (
        <div className="aura-slider-header">
          {label && (
            <label htmlFor={inputId} className="aura-slider-label">
              {label}
            </label>
          )}
          {showValue && (
            <span className="aura-slider-value tabular-nums">
              {formatValue ? formatValue(clamped) : `${clamped}${unit}`}
            </span>
          )}
        </div>
      )}
      <input
        id={inputId}
        type="range"
        className="aura-slider"
        min={min}
        max={max}
        step={step}
        value={clamped}
        disabled={disabled}
        aria-label={label ? undefined : ariaLabel}
        aria-valuetext={`${clamped}${unit}`}
        onChange={(e) => onChange(Number(e.target.value))}
        style={
          {
            '--attr-min': String(min),
            '--attr-max': String(max),
            '--control-value': String(clamped),
            '--slider-progress': `${percent}%`,
          } as React.CSSProperties
        }
      />
    </div>
  );
};
