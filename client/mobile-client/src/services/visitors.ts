import type { CreateVisitorPassPayload, VisitorPass } from '@/src/types';

export async function listVisitorPasses(_hostUserId: string): Promise<VisitorPass[]> {
  return [];
}

export async function getVisitorPass(_id: string): Promise<VisitorPass> {
  throw new Error('Visitor pass service is not connected yet.');
}

export async function createVisitorPass(_hostUserId: string, _payload: CreateVisitorPassPayload): Promise<VisitorPass> {
  throw new Error('Visitor pass service is not connected yet.');
}
