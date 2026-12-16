export const monitorStates = ['PENDING', 'UP', 'DEGRADED', 'DOWN'];
export const incidentTransitions = ['NONE', 'OPEN', 'RECOVER'];
export const legacyMonitorStates = ['unknown', 'up', 'down'];

export function getMonitorState(check) {
  if (!check) return 'PENDING';
  if (monitorStates.includes(check.statusAfter)) return check.statusAfter;

  // Phase 3 stored observations and streaks without declaring incidents.
  return check.success ? 'UP' : 'DEGRADED';
}

export function transitionMonitor(previousCheck, success, failureThreshold) {
  const previousState = getMonitorState(previousCheck);

  if (success) {
    return {
      statusAfter: 'UP',
      consecutiveFailures: 0,
      transition: previousState === 'DOWN' ? 'RECOVER' : 'NONE',
    };
  }

  const consecutiveFailures = Math.min(
    (previousCheck?.consecutiveFailures ?? 0) + 1,
    Number.MAX_SAFE_INTEGER,
  );
  if (previousState === 'DOWN') {
    return { statusAfter: 'DOWN', consecutiveFailures, transition: 'NONE' };
  }
  if (consecutiveFailures >= failureThreshold) {
    return { statusAfter: 'DOWN', consecutiveFailures, transition: 'OPEN' };
  }
  return { statusAfter: 'DEGRADED', consecutiveFailures, transition: 'NONE' };
}
