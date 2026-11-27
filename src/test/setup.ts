import { beforeEach, afterEach, vi } from 'vitest';
import { resetActiveStorageDriver } from '../storage/storageRegistry';
import { setPersistenceHydratedForTest } from '../storage/bootstrap';

// Clear localStorage and reset storage/boot state before each test run
beforeEach(() => {
  localStorage.clear();
  resetActiveStorageDriver();
  setPersistenceHydratedForTest(true);
  vi.restoreAllMocks();
});

afterEach(() => {
  localStorage.clear();
});

// Polyfill Element.prototype.animate in happy-dom to avoid canceled animation unhandled rejections
if (typeof Element !== 'undefined') {
  Element.prototype.animate = () =>
    ({
      finished: Promise.resolve(),
      play: () => {},
      pause: () => {},
      cancel: () => {},
      reverse: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    } as any);
}

// Enable React act testing environment for happy-dom / Vitest
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

