import { getGate as getGateRow, updateGate, insertGateEvent, listGateEvents as listGateEventRows } from '../store.ts';

export type GateDecisionInput = {
  gateId: string;
  detectionEventId?: string;
  requestedAction: 'OPEN' | 'CLOSE';
  actor?: string;
  source: 'ai' | 'manual' | 'system';
  /** Explicit authorization signal (e.g. guard verified, registered vehicle match). 
   *  Classification alone is NOT authorization. */
  vehicleAuthorized?: boolean;
  authorizationReason?: string;
};

export type GateDecision = {
  allowed: boolean;
  action: 'OPEN' | 'CLOSE';
  reason: string;
  gate: any;
};

async function getGate(gateId: string) {
  return getGateRow(gateId);
}

export async function evaluateGateAction(input: GateDecisionInput): Promise<GateDecision> {
  const gate = await getGate(input.gateId);
  if (!gate) return { allowed: false, action: input.requestedAction, reason: `Gate ${input.gateId} not found.`, gate: null };
  if (gate.status !== 'Online') return { allowed: false, action: input.requestedAction, reason: 'Gate is offline.', gate };

  if (input.requestedAction === 'OPEN') {
    if (gate.barrier === 'OPEN') return { allowed: true, action: 'OPEN', reason: 'Gate is already open.', gate };
    // AI-driven open requires explicit authorization, not just classification.
    if (input.source === 'ai' && !input.vehicleAuthorized) {
      return { allowed: false, action: 'OPEN', reason: 'AI classification alone is not authorization. Manual guard verification required.', gate };
    }
    if (gate.mode === 'MANUAL' && input.source === 'ai') {
      return { allowed: false, action: 'OPEN', reason: 'Gate is in MANUAL mode; AI cannot auto-open.', gate };
    }
    if (gate.safety_sensor_status === 'Blocked') {
      return { allowed: false, action: 'OPEN', reason: 'Safety sensor is blocked; cannot open.', gate };
    }
    const authNote = input.authorizationReason ? ` (${input.authorizationReason})` : '';
    return { allowed: true, action: 'OPEN', reason: `Open allowed${authNote}.`, gate };
  }

  // CLOSE
  if (gate.barrier === 'CLOSED') return { allowed: true, action: 'CLOSE', reason: 'Gate is already closed.', gate };
  if (gate.vehicle_presence_detected) {
    return { allowed: false, action: 'CLOSE', reason: 'Vehicle presence detected; cannot close.', gate };
  }
  if (gate.safety_sensor_status === 'Blocked') {
    return { allowed: false, action: 'CLOSE', reason: 'Safety sensor is blocked; cannot close.', gate };
  }
  return { allowed: true, action: 'CLOSE', reason: 'Close allowed.', gate };
}

export async function applyGateAction(decision: GateDecision, input: GateDecisionInput): Promise<GateDecision> {
  const now = new Date().toISOString();
  const result = decision.allowed ? 'Success' : 'Failed';
  if (decision.allowed) {
    await updateGate(input.gateId, { barrier: input.requestedAction === 'OPEN' ? 'OPEN' : 'CLOSED', last_activity: now });
  }
  await insertGateEvent({
    timestamp: now,
    gate_id: input.gateId,
    action: input.requestedAction,
    source: input.source,
    actor: input.actor || (input.source === 'ai' ? 'system:ai' : 'operator'),
    result,
    details: decision.reason,
    detection_event_id: input.detectionEventId || null,
  });
  const gate = await getGate(input.gateId);
  return { ...decision, gate };
}

export async function setGateSafety(gateId: string, patch: { safetySensorStatus?: string; vehiclePresenceDetected?: boolean; mode?: string }) {
  const gate = await getGate(gateId);
  if (!gate) return null;
  const next: Record<string, any> = { last_activity: new Date().toISOString() };
  if (patch.safetySensorStatus !== undefined) next.safety_sensor_status = patch.safetySensorStatus;
  if (patch.vehiclePresenceDetected !== undefined) next.vehicle_presence_detected = patch.vehiclePresenceDetected;
  if (patch.mode !== undefined) next.mode = patch.mode;
  await updateGate(gateId, next);
  return getGate(gateId);
}

export async function listGateEvents(gateId?: string, limit = 50) {
  return listGateEventRows(gateId, limit);
}
