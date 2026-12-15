import type { AgentUsage } from '../../shared/skin-api';

/**
 * One provider. Adapters run in the main process, read only, and never write
 * to the agent's own files or settings.
 */
export interface AgentAdapter {
  id: string;
  name: string;
  /** Cheap check: is this agent installed on this machine? */
  detect(): Promise<boolean>;
  /** Called on every refresh; should read only what changed since the last call. */
  read(now: Date): Promise<Omit<AgentUsage, 'id' | 'name'>>;
}
