import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { emptyCounts } from '../../shared/skin-api';
import { which } from '../shell';
import type { AgentAdapter } from './types';

/** Cursor keeps no token counts on disk, so it is detected and listed but not metered. */
export class CursorAdapter implements AgentAdapter {
  id = 'cursor';
  name = 'Cursor';

  async detect(): Promise<boolean> {
    return existsSync(join(homedir(), '.cursor')) || (await which('cursor-agent')) !== null;
  }

  async read() {
    return {
      status: 'no-data' as const,
      activity: 'idle' as const,
      today: emptyCounts(),
      last7Days: emptyCounts(),
      sessionsToday: 0,
      limits: [],
      note: 'No local token data',
    };
  }
}
