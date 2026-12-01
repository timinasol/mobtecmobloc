import type { Env } from '@/config/env';
import { MockTrackerService } from './mock.tracker.service';
import { TraccarTrackerService } from './traccar.tracker.service';
import type { TrackerService } from './tracker.service';

export * from './tracker.service';
export * from './tracker.types';
export { MockTrackerService } from './mock.tracker.service';
export { TraccarTrackerService } from './traccar.tracker.service';

export function createTrackerService(
  env: Pick<
    Env,
    'TRACKER_PROVIDER' | 'TRACCAR_BASE_URL' | 'TRACCAR_TOKEN' | 'TRACCAR_USER' | 'TRACCAR_PASSWORD' | 'TRACKER_TIMEOUT_MS' | 'TRACKER_RETRIES'
  >,
): TrackerService {
  if (env.TRACKER_PROVIDER === 'traccar') {
    if (!env.TRACCAR_BASE_URL) throw new Error('TRACCAR_BASE_URL é obrigatório para TRACKER_PROVIDER=traccar');
    return new TraccarTrackerService({
      baseUrl: env.TRACCAR_BASE_URL,
      token: env.TRACCAR_TOKEN,
      user: env.TRACCAR_USER,
      password: env.TRACCAR_PASSWORD,
      timeoutMs: env.TRACKER_TIMEOUT_MS,
      retries: env.TRACKER_RETRIES,
    });
  }
  return new MockTrackerService();
}
