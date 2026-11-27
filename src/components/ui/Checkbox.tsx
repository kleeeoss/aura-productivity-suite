import React, { useId } from 'react';
import { Check } from 'lucide-react';

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  className = '',
  style,
}) => {
  const inputId = useId();

  return (
    <label
      htmlFor={inputId}
      className={`aura-checkbox ${disabled ? 'is-disabled' : ''} ${className}`}
      style={style}
    >
      <input
        id={inputId}
        type="checkbox"
        className="aura-checkbox-input"
        checked={checked}
        disabled={disabled}
        aria-label={label ? undefined : ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className={`aura-checkbox-box ${checked ? 'is-checked' : ''}`} aria-hidden="true">
        {checked && <Check size={12} strokeWidth={2.5} />}
      </span>
      {label && <span className="aura-checkbox-label">{label}</span>}
    </label>
  );
};
