import type { CreateVehiclePayload, Vehicle } from '@/src/types';

export async function listVehicles(_ownerId: string): Promise<Vehicle[]> {
  return [];
}

export async function getVehicle(_id: string): Promise<Vehicle> {
  throw new Error('Vehicle service is not connected yet.');
}

export async function createVehicle(_ownerId: string, _payload: CreateVehiclePayload): Promise<Vehicle> {
  throw new Error('Vehicle service is not connected yet.');
}

export async function updateVehicle(_id: string, _ownerId: string, _payload: CreateVehiclePayload): Promise<Vehicle> {
  throw new Error('Vehicle service is not connected yet.');
}
