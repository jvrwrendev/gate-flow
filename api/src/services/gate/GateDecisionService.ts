import { db } from '../../db/database.ts';
import { uid } from '../../utils/id.ts';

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

function getGate(gateId: string) {
  return db.prepare('SELECT * FROM gates WHERE id = ?').get(gateId) as any;
}

export function evaluateGateAction(input: GateDecisionInput): GateDecision {
  const gate = getGate(input.gateId);
  if (!gate) return { allowed: false, action: input.requestedAction, reason: `Gate ${input.gateId} not found.`, gate: null };
  if (gate.status !== 'Online') return { allowed: false, action: input.requestedAction, reason: 'Gate is offline.', gate };

  if (input.requestedAction === 'OPEN') {
    if (gate.barrier === 'OPEN') return { allowed: true, action: 'OPEN', reason: 'Gate is already open.', gate };
    // AI-driven open requires explicit authorization; never open on classification alone.
    if (input.source === 'ai' && !input.vehicleAuthorized) {
      return { allowed: false, action: 'OPEN', reason: input.authorizationReason || 'Vehicle detected but authorization not verified. Classification alone cannot open the barrier.', gate };
    }
    return { allowed: true, action: 'OPEN', reason: input.authorizationReason || 'Open action allowed.', gate };
  }

  // CLOSE
  if (gate.barrier === 'CLOSED') return { allowed: true, action: 'CLOSE', reason: 'Gate is already closed.', gate };
  if (Number(gate.vehicle_presence_detected) === 1 || gate.safety_sensor_status === 'Vehicle Detected' || gate.safety_sensor_status === 'Blocked') {
    return { allowed: false, action: 'CLOSE', reason: 'Cannot close: safety sensor detects vehicle/presence in the barrier path.', gate };
  }
  return { allowed: true, action: 'CLOSE', reason: 'Close action allowed.', gate };
}

export function applyGateAction(input: GateDecisionInput): GateDecision {
  const decision = evaluateGateAction(input);
  const now = new Date().toISOString();
  if (decision.allowed) {
    if (input.requestedAction === 'OPEN') {
      db.prepare(`UPDATE gates SET barrier='OPEN', last_activity=? WHERE id=?`).run(now, input.gateId);
    } else {
      db.prepare(`UPDATE gates SET barrier='CLOSED', last_activity=? WHERE id=?`).run(now, input.gateId);
    }
  }
  db.prepare(`INSERT INTO gate_events (id,timestamp,gate_id,action,source,actor,result,details,detection_event_id)
    VALUES (@id,@timestamp,@gate_id,@action,@source,@actor,@result,@details,@detection_event_id)`).run({
    id: uid('GEVT'),
    timestamp: now,
    gate_id: input.gateId,
    action: input.requestedAction,
    source: input.source,
    actor: input.actor || null,
    result: decision.allowed ? 'ALLOWED' : 'BLOCKED',
    details: decision.reason,
    detection_event_id: input.detectionEventId || null,
  });
  return { ...decision, gate: getGate(input.gateId) };
}

export function setGateSafety(gateId: string, vehiclePresenceDetected: boolean, safetySensorStatus?: string) {
  const now = new Date().toISOString();
  db.prepare(`UPDATE gates SET vehicle_presence_detected=?, safety_sensor_status=?, last_activity=? WHERE id=?`)
    .run(vehiclePresenceDetected ? 1 : 0, safetySensorStatus || (vehiclePresenceDetected ? 'Vehicle Detected' : 'Clear'), now, gateId);
  return getGate(gateId);
}

export function listGateEvents(gateId?: string, limit = 50) {
  const lim = Math.max(1, Math.min(200, limit));
  if (gateId) return db.prepare(`SELECT * FROM gate_events WHERE gate_id=? ORDER BY timestamp DESC LIMIT ?`).all(gateId, lim);
  return db.prepare(`SELECT * FROM gate_events ORDER BY timestamp DESC LIMIT ?`).all(lim);
}
