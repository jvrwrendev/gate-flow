import type { AccessLog } from '@/src/types';

export async function listAccessHistory(_userId: string): Promise<AccessLog[]> {
  // No mock data. Connect to a real access-history API to populate this screen.
  return [];
}
