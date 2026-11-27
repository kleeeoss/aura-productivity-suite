import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  Slider,
  Checkbox,
  Select,
  SegmentedControl,
  CompactCalendar,
} from '../components/ui';

describe('Stage 2 Custom UI Primitives', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  describe('Slider', () => {
    it('renders accessible range input synced with CSS progress custom properties and tabular value', async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          <Slider
            label="Brown Noise"
            min={0}
            max={100}
            step={5}
            value={45}
            unit="%"
            onChange={onChange}
          />
        );
      });

      const input = container.querySelector('input[type="range"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      expect(input.min).toBe('0');
      expect(input.max).toBe('100');
      expect(input.step).toBe('5');
      expect(input.value).toBe('45');
      expect(input.style.getPropertyValue('--control-value')).toBe('45');
      expect(container.textContent).toContain('Brown Noise');
      expect(container.textContent).toContain('45%');
    });
  });

  describe('Checkbox', () => {
    it('toggles checked state with custom theme-token indicator', async () => {
      let checked = false;
      const onChange = vi.fn((next: boolean) => {
        checked = next;
      });

      await act(async () => {
        root.render(
          <Checkbox
            label="Reduce Motion"
            checked={checked}
            onChange={onChange}
          />
        );
      });

      const input = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      expect(input.checked).toBe(false);

      await act(async () => {
        input.click();
      });

      expect(onChange).toHaveBeenCalledWith(true);
    });
  });

  describe('Select (Portal Dropdown)', () => {
    it('renders dropdown listbox into document.body portal outside clipped ancestors and selects via click or keyboard', async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          <div style={{ overflow: 'hidden', contain: 'paint' }}>
            <Select
              ariaLabel="Focus Category"
              value="Deep Work"
              onChange={onChange}
              options={[
                { value: 'Deep Work', label: 'Deep Work' },
                { value: 'Coding', label: 'Coding' },
                { value: 'Writing', label: 'Writing' },
              ]}
            />
          </div>
        );
      });

      const trigger = container.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement;
      expect(trigger).not.toBeNull();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');

      await act(async () => {
        trigger.click();
      });

      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      const listbox = document.body.querySelector('[role="listbox"]') as HTMLElement;
      expect(listbox).not.toBeNull();
      // Must be portaled outside the clipped container
      expect(container.contains(listbox)).toBe(false);

      const codingOption = Array.from(listbox.querySelectorAll('[role="option"]')).find(
        (el) => el.textContent?.includes('Coding')
      ) as HTMLElement;
      expect(codingOption).toBeDefined();

      await act(async () => {
        codingOption.click();
      });

      expect(onChange).toHaveBeenCalledWith('Coding');
      expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    });

    it('closes on Escape key press', async () => {
      await act(async () => {
        root.render(
          <Select
            ariaLabel="Priority"
            value="medium"
            onChange={() => {}}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'medium', label: 'Medium' },
              { value: 'high', label: 'High' },
            ]}
          />
        );
      });

      const trigger = container.querySelector('button[aria-haspopup="listbox"]') as HTMLButtonElement;
      await act(async () => {
        trigger.click();
      });
      expect(document.body.querySelector('[role="listbox"]')).not.toBeNull();

      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      });
      expect(document.body.querySelector('[role="listbox"]')).toBeNull();
    });
  });

  describe('SegmentedControl', () => {
    it('renders tablist with aria-selected and switches on click', async () => {
      const onChange = vi.fn();
      await act(async () => {
        root.render(
          <SegmentedControl
            ariaLabel="Time Range"
            value="week"
            onChange={onChange}
            options={[
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
              { value: 'year', label: 'Year' },
            ]}
          />
        );
      });

      const tabs = container.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      expect(tabs).toHaveLength(3);
      expect(tabs[0].getAttribute('aria-selected')).toBe('true');

      await act(async () => {
        tabs[1].click();
      });
      expect(onChange).toHaveBeenCalledWith('month');
    });
  });

  describe('CompactCalendar', () => {
    it('renders clean month navigation without double chevrons and invokes onChange when a day is clicked', async () => {
      const onChange = vi.fn();
      const initial = new Date(2026, 10, 15); // Nov 15, 2026
      await act(async () => {
        root.render(
          <CompactCalendar
            value={initial}
            onChange={onChange}
            highlightedDates={['2026-11-10']}
          />
        );
      });

      expect(container.textContent).toContain('November 2026');
      expect(container.textContent).not.toContain('«');
      expect(container.textContent).not.toContain('»');

      const day20Btn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '20'
      );
      expect(day20Btn).toBeDefined();

      await act(async () => {
        day20Btn?.click();
      });
      expect(onChange).toHaveBeenCalled();
    });
  });
});
