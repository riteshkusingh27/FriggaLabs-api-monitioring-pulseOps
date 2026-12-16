import { describe, expect, it } from 'vitest';
import { getMonitorState, transitionMonitor } from '../src/incident-state.js';

describe('monitor state transitions', () => {
  it('starts pending and moves up on the first successful check', () => {
    expect(getMonitorState(null)).toBe('PENDING');
    expect(transitionMonitor(null, true, 3)).toEqual({
      statusAfter: 'UP', consecutiveFailures: 0, transition: 'NONE',
    });
  });

  it('degrades before the threshold and opens only on entering down', () => {
    const first = transitionMonitor(null, false, 3);
    const second = transitionMonitor(first, false, 3);
    const third = transitionMonitor(second, false, 3);
    const fourth = transitionMonitor(third, false, 3);

    expect(first).toEqual({ statusAfter: 'DEGRADED', consecutiveFailures: 1, transition: 'NONE' });
    expect(second).toEqual({ statusAfter: 'DEGRADED', consecutiveFailures: 2, transition: 'NONE' });
    expect(third).toEqual({ statusAfter: 'DOWN', consecutiveFailures: 3, transition: 'OPEN' });
    expect(fourth).toEqual({ statusAfter: 'DOWN', consecutiveFailures: 4, transition: 'NONE' });
  });

  it('resets a degraded streak without creating an incident transition', () => {
    const degraded = transitionMonitor(null, false, 2);
    expect(transitionMonitor(degraded, true, 2)).toEqual({
      statusAfter: 'UP', consecutiveFailures: 0, transition: 'NONE',
    });
  });

  it('recovers from down and can open a new incident later', () => {
    const open = transitionMonitor(null, false, 1);
    const recovery = transitionMonitor(open, true, 1);

    expect(recovery).toEqual({ statusAfter: 'UP', consecutiveFailures: 0, transition: 'RECOVER' });
    expect(transitionMonitor(recovery, false, 1)).toEqual({
      statusAfter: 'DOWN', consecutiveFailures: 1, transition: 'OPEN',
    });
  });

  it('uses the current threshold without closing an already open outage', () => {
    const degraded = transitionMonitor(null, false, 5);
    const opened = transitionMonitor(degraded, false, 2);

    expect(opened.transition).toBe('OPEN');
    expect(transitionMonitor(opened, false, 10)).toEqual({
      statusAfter: 'DOWN', consecutiveFailures: 3, transition: 'NONE',
    });
  });

  it('continues legacy failure streaks without inventing historical openings', () => {
    const legacy = { success: false, statusAfter: 'up', consecutiveFailures: 4, transition: 'none' };
    expect(getMonitorState(legacy)).toBe('DEGRADED');
    expect(transitionMonitor(legacy, false, 3)).toEqual({
      statusAfter: 'DOWN', consecutiveFailures: 5, transition: 'OPEN',
    });
    expect(transitionMonitor(legacy, true, 3).transition).toBe('NONE');
  });
});
