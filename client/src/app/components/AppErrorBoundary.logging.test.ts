import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from './AppErrorBoundary';

afterEach(() => { vi.restoreAllMocks(); });

describe('render-boundary safe diagnostic shape', () => {
  it('logs a fixed error classification without message or stack', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new TypeError('synthetic private URL and token-shaped data');
    error.stack = 'synthetic private component stack';
    new AppErrorBoundary({ children: null }).componentDidCatch(error);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('[PAXI] Unhandled render failure', { name: 'TypeError' });
    expect(JSON.stringify(log.mock.calls)).not.toContain('synthetic private');
  });

  it('does not log arbitrary exception names', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new Error('not for logging');
    error.name = 'synthetic-sensitive-name';
    new AppErrorBoundary({ children: null }).componentDidCatch(error);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('[PAXI] Unhandled render failure', { name: 'Error' });
    expect(JSON.stringify(log.mock.calls)).not.toContain('synthetic-sensitive-name');
  });
});
