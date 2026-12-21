import { SessionType } from '../../types/timer';

/**
 * Returns the shared title and body copy for a completed timer interval notification.
 */
export function getCompletionNotificationCopy(sessionType: SessionType): {
  title: string;
  body: string;
} {
  if (sessionType === 'WORK') {
    return {
      title: 'Focus Timer — Session complete',
      body: 'Your session has finished. Time for a break.',
    };
  }
  return {
    title: 'Focus Timer — Break complete',
    body: 'Your break has finished. Time for a new session.',
  };
}
