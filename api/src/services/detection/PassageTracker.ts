import { randomUUID } from 'node:crypto';
import type { CaptureDirection, DetectionBoxRecord, PlateBoxRecord } from './types.ts';

export type TrackerObservation = {
  frameWidth: number;
  frameHeight: number;
  vehicleBox: DetectionBoxRecord | null;
  plateBox: PlateBoxRecord | null;
  plateNumber: string | null;
  /** OCR text confidence. */
  plateConfidence: number | null;
  /** Plate detector confidence. */
  detectionConfidence: number | null;
  ocrStatus: string;
  vehicleType: string | null;
  vehicleConfidence: number | null;
  qualityScore: number;
  timestamp: string;
  imageBase64?: string;
  mimeType?: string;
  direction?: CaptureDirection;
};

export type PassageTrack = {
  trackId: string;
  cameraId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  lastSeenMs: number;
  missedFrames: number;
  vehicleBox: DetectionBoxRecord | null;
  plateBox: PlateBoxRecord | null;
  lastFrameWidth: number;
  lastFrameHeight: number;
  best: TrackerObservation;
  bestScore: number;
  captureId: string | null;
  hasRecord: boolean;
};

export type TrackAction = 'created' | 'updated' | 'duplicate' | 'cooldown' | 'none';

export type TrackDecision = {
  action: TrackAction;
  track: PassageTrack | null;
  observation: TrackerObservation;
  improved: boolean;
  trackId: string | null;
};

export type ObserveResult = {
  decisions: TrackDecision[];
  expiredTrackIds: string[];
  activeTracks: number;
};

type BoxLike = { x: number; y: number; width: number; height: number };

type NormalizedBox = { x: number; y: number; width: number; height: number; cx: number; cy: number };

type ClosedFingerprint = {
  closedAtMs: number;
  plateNormalized: string;
  plateBox: NormalizedBox | null;
  vehicleBox: NormalizedBox | null;
  frameWidth: number;
  frameHeight: number;
};

export type PassageTrackerOptions = {
  exitGraceMs: number;
  cooldownMs: number;
  matchThreshold: number;
  maxActiveTracks: number;
  /** No-frame idle period after which a track can no longer match a newly analyzed frame. */
  idleResetMs?: number;
};

export function normalizePlate(value: unknown): string {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export function plateSimilarity(aRaw: unknown, bRaw: unknown): number {
  const a = normalizePlate(aRaw);
  const b = normalizePlate(bRaw);
  if (!a || !b) return 0;
  if (a === b) return 1;
  // Very short OCR fragments are too ambiguous for fuzzy matching.
  if (Math.min(a.length, b.length) < 4) return 0;
  const distance = levenshtein(a, b);
  const similarity = 1 - distance / Math.max(a.length, b.length);
  return similarity >= 0.8 ? similarity : 0;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function normalizeBox(box: BoxLike | null | undefined, frameWidth: number, frameHeight: number): NormalizedBox | null {
  if (!box || !(box.width > 0) || !(box.height > 0) || !(frameWidth > 0) || !(frameHeight > 0)) return null;
  const x = box.x / frameWidth;
  const y = box.y / frameHeight;
  const width = box.width / frameWidth;
  const height = box.height / frameHeight;
  return { x, y, width, height, cx: x + width / 2, cy: y + height / 2 };
}

function iou(a: NormalizedBox, b: NormalizedBox): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const inter = Math.max(0, right - left) * Math.max(0, bottom - top);
  if (inter <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

function boxMatchScore(a: NormalizedBox | null, b: NormalizedBox | null): number {
  if (!a || !b) return 0;
  const overlap = iou(a, b);
  const distance = Math.hypot(a.cx - b.cx, a.cy - b.cy);
  const proximity = clamp01(1 - distance / 0.35);
  return Math.max(overlap, proximity);
}

function observationSpatialScore(obs: TrackerObservation, track: PassageTrack): number {
  const obsPlate = normalizeBox(obs.plateBox, obs.frameWidth, obs.frameHeight);
  const trackPlate = normalizeBox(track.plateBox, track.lastFrameWidth, track.lastFrameHeight);
  const obsVehicle = normalizeBox(obs.vehicleBox, obs.frameWidth, obs.frameHeight);
  const trackVehicle = normalizeBox(track.vehicleBox, track.lastFrameWidth, track.lastFrameHeight);
  return Math.max(boxMatchScore(obsPlate, trackPlate), boxMatchScore(obsVehicle, trackVehicle));
}

function pairScore(obs: TrackerObservation, track: PassageTrack, threshold: number): number | null {
  const obsPlate = normalizePlate(obs.plateNumber);
  const trackPlate = normalizePlate(track.best.plateNumber);
  const spatial = observationSpatialScore(obs, track);

  if (obsPlate && trackPlate) {
    const similarity = plateSimilarity(obsPlate, trackPlate);
    if (similarity >= 0.8) {
      // A matching plate is a strong identity signal even if the vehicle moved quickly.
      return 0.8 + 0.2 * spatial;
    }
    // Two confidently-read, clearly different plates identify consecutive vehicles, even when the second
    // vehicle stops in almost the same box before the first track's exit grace has elapsed.
    const obsConfidence = obs.plateConfidence ?? obs.detectionConfidence ?? 0;
    const trackConfidence = track.best.plateConfidence ?? track.best.detectionConfidence ?? 0;
    if (obsConfidence >= 0.65 && trackConfidence >= 0.65) return null;
    // Lower-confidence differing reads may be an OCR correction of the same vehicle; only merge when
    // motion/box continuity is strong. Otherwise this is a new vehicle.
    if (spatial >= threshold) {
      return spatial * 0.88;
    }
    return null;
  }

  // Missing/unreadable plate: rely on motion/box continuity.
  if (spatial >= threshold) return spatial;
  return null;
}

export function scoreObservation(obs: Omit<TrackerObservation, 'qualityScore'>): number {
  const vehicleConfidence = clamp01(obs.vehicleConfidence ?? 0);
  const plateDetection = clamp01(obs.detectionConfidence ?? 0);
  const ocrConfidence = clamp01(obs.plateConfidence ?? 0);
  const hasPlate = Boolean(normalizePlate(obs.plateNumber));
  const hasPlateBox = Boolean(obs.plateBox && obs.plateBox.width > 0 && obs.plateBox.height > 0);
  const hasVehicleBox = Boolean(obs.vehicleBox && obs.vehicleBox.width > 0 && obs.vehicleBox.height > 0);
  let score = 0;
  score += vehicleConfidence * 0.2;
  score += plateDetection * 0.2;
  score += ocrConfidence * 0.25;
  if (hasPlate) score += 0.25;
  else if (obs.ocrStatus === 'Recognition Failed') score += 0.02;
  if (hasPlateBox) score += 0.05;
  if (hasVehicleBox) score += 0.05;
  return clamp01(score);
}

function shouldReplaceBest(obs: TrackerObservation, track: PassageTrack): boolean {
  const previous = track.best;
  const previousPlate = normalizePlate(previous.plateNumber);
  const nextPlate = normalizePlate(obs.plateNumber);

  if (!previousPlate && nextPlate) return true;
  if (nextPlate && !previousPlate) return false;
  if (!previous.plateBox && obs.plateBox) return true;
  if (!previous.vehicleBox && obs.vehicleBox && obs.vehicleConfidence != null) return true;

  if (previousPlate && nextPlate && previousPlate !== nextPlate) {
    const previousConfidence = previous.plateConfidence ?? 0;
    const nextConfidence = obs.plateConfidence ?? 0;
    if (nextConfidence > previousConfidence + 0.05) return true;
    if (obs.qualityScore > track.bestScore + 0.08) return true;
    return false;
  }

  return obs.qualityScore > track.bestScore + 0.015;
}

function normalizeFingerprintBox(box: BoxLike | null, frameWidth: number, frameHeight: number) {
  return normalizeBox(box, frameWidth, frameHeight);
}

export class PassageTracker {
  private readonly tracksByCamera = new Map<string, Map<string, PassageTrack>>();
  private readonly closedByCamera = new Map<string, ClosedFingerprint[]>();
  private readonly idleResetMs: number;
  readonly options: PassageTrackerOptions;

  constructor(options: PassageTrackerOptions) {
    this.options = options;
    // Slow inference (even a minute on a CPU-only host) must keep an existing track, but a camera
    // that has not been analyzed for a long idle period should not match a new vehicle to an old track.
    this.idleResetMs = Math.max(options.exitGraceMs, options.idleResetMs ?? Math.max(options.exitGraceMs * 6, 60_000));
  }

  private cameraTracks(cameraId: string): Map<string, PassageTrack> {
    let map = this.tracksByCamera.get(cameraId);
    if (!map) {
      map = new Map();
      this.tracksByCamera.set(cameraId, map);
    }
    return map;
  }

  private expireTracks(cameraId: string, nowMs: number): string[] {
    const tracks = this.tracksByCamera.get(cameraId);
    if (!tracks) return [];
    const expired: string[] = [];
    for (const [trackId, track] of tracks) {
      if (nowMs - track.lastSeenMs > this.options.exitGraceMs) {
        this.recordClosedFingerprint(cameraId, track, nowMs);
        tracks.delete(trackId);
        expired.push(trackId);
      }
    }
    if (tracks.size === 0) this.tracksByCamera.delete(cameraId);
    this.pruneFingerprints(cameraId, nowMs);
    return expired;
  }

  private closedList(cameraId: string): ClosedFingerprint[] {
    let list = this.closedByCamera.get(cameraId);
    if (!list) {
      list = [];
      this.closedByCamera.set(cameraId, list);
    }
    return list;
  }

  private recordClosedFingerprint(cameraId: string, track: PassageTrack, nowMs: number) {
    if (this.options.cooldownMs <= 0) return;
    const list = this.closedList(cameraId);
    list.push({
      closedAtMs: nowMs,
      plateNormalized: normalizePlate(track.best.plateNumber),
      plateBox: normalizeFingerprintBox(track.plateBox, track.lastFrameWidth, track.lastFrameHeight),
      vehicleBox: normalizeFingerprintBox(track.vehicleBox, track.lastFrameWidth, track.lastFrameHeight),
      frameWidth: track.lastFrameWidth,
      frameHeight: track.lastFrameHeight,
    });
    // Keep the closed fingerprint history bounded.
    if (list.length > 16) list.splice(0, list.length - 16);
  }

  private pruneFingerprints(cameraId: string, nowMs: number) {
    const list = this.closedByCamera.get(cameraId);
    if (!list) return;
    const keep = list.filter((item) => nowMs - item.closedAtMs <= this.options.cooldownMs);
    if (keep.length) this.closedByCamera.set(cameraId, keep);
    else this.closedByCamera.delete(cameraId);
  }

  private isCooldownSuppressed(cameraId: string, obs: TrackerObservation, nowMs: number): boolean {
    if (this.options.cooldownMs <= 0) return false;
    this.pruneFingerprints(cameraId, nowMs);
    const list = this.closedByCamera.get(cameraId) || [];
    const obsPlate = normalizePlate(obs.plateNumber);
    const obsPlateBox = normalizeBox(obs.plateBox, obs.frameWidth, obs.frameHeight);
    const obsVehicleBox = normalizeBox(obs.vehicleBox, obs.frameWidth, obs.frameHeight);

    for (const recent of list) {
      if (nowMs - recent.closedAtMs > this.options.cooldownMs) continue;
      if (obsPlate && recent.plateNormalized) {
        // Different readable plates are a new vehicle and bypass the cooldown.
        if (plateSimilarity(obsPlate, recent.plateNormalized) >= 0.8) return true;
        continue;
      }
      const spatial = Math.max(boxMatchScore(obsPlateBox, recent.plateBox), boxMatchScore(obsVehicleBox, recent.vehicleBox));
      if (spatial >= this.options.matchThreshold) return true;
    }
    return false;
  }

  private createTrack(cameraId: string, obs: TrackerObservation, nowMs: number): PassageTrack {
    const track: PassageTrack = {
      trackId: `TRK-${nowMs}-${randomUUID().slice(0, 8)}`,
      cameraId,
      firstSeenAt: obs.timestamp,
      lastSeenAt: obs.timestamp,
      lastSeenMs: nowMs,
      missedFrames: 0,
      vehicleBox: obs.vehicleBox,
      plateBox: obs.plateBox,
      lastFrameWidth: obs.frameWidth,
      lastFrameHeight: obs.frameHeight,
      best: { ...obs },
      bestScore: obs.qualityScore,
      captureId: null,
      hasRecord: false,
    };
    return track;
  }

  private expireUnmatchedTracks(
    cameraId: string,
    tracks: Map<string, PassageTrack>,
    matchedTrackIds: Set<string>,
    nowMs: number,
    expiredTrackIds: string[],
    countMissing = false,
  ) {
    for (const [trackId, track] of [...tracks]) {
      if (matchedTrackIds.has(trackId)) continue;
      if (nowMs - track.lastSeenMs > this.options.exitGraceMs) {
        this.recordClosedFingerprint(cameraId, track, nowMs);
        tracks.delete(trackId);
        expiredTrackIds.push(trackId);
      } else if (countMissing) {
        track.missedFrames += 1;
      }
    }
  }

  observe(cameraId: string, rawObservations: TrackerObservation[], nowMs = Date.now()): ObserveResult {
    const tracks = this.cameraTracks(cameraId);
    const observations = rawObservations.map((obs) => ({
      ...obs,
      qualityScore: Number.isFinite(obs.qualityScore) ? obs.qualityScore : scoreObservation(obs),
    }));
    const decisions: TrackDecision[] = [];
    const expiredTrackIds: string[] = [];

    // Empty frames are the only signal that a vehicle left. Tracks expire only after the exit grace period;
    // normalize runs are not flushed simply because a previous analysis call was slow.
    if (observations.length === 0) {
      this.expireUnmatchedTracks(cameraId, tracks, new Set(), nowMs, expiredTrackIds, true);
      this.pruneFingerprints(cameraId, nowMs);
      if (tracks.size === 0) this.tracksByCamera.delete(cameraId);
      return { decisions, expiredTrackIds, activeTracks: tracks.size };
    }

    // A very long gap with no analyzed frames at all is not slow inference; treat it as an idle reset.
    // Close those tracks at their lastSeen time so their cooldown has already elapsed.
    for (const [trackId, track] of [...tracks]) {
      if (nowMs - track.lastSeenMs > this.idleResetMs) {
        this.recordClosedFingerprint(cameraId, track, track.lastSeenMs);
        tracks.delete(trackId);
        expiredTrackIds.push(trackId);
      }
    }

    // Build all viable (observation, track) pairs and greedily assign the strongest matches.
    // Matching happens before expiration so a vehicle that is still present in the current frame keeps its
    // track even if inference itself took longer than the exit grace window.
    type Pair = { obsIndex: number; trackId: string; score: number };
    const pairs: Pair[] = [];
    for (let i = 0; i < observations.length; i++) {
      for (const track of tracks.values()) {
        const score = pairScore(observations[i], track, this.options.matchThreshold);
        if (score != null && score >= this.options.matchThreshold) {
          pairs.push({ obsIndex: i, trackId: track.trackId, score });
        }
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    const matchedObs = new Map<number, PassageTrack>();
    const usedTracks = new Set<string>();
    for (const pair of pairs) {
      if (matchedObs.has(pair.obsIndex) || usedTracks.has(pair.trackId)) continue;
      const track = tracks.get(pair.trackId);
      if (!track) continue;
      matchedObs.set(pair.obsIndex, track);
      usedTracks.add(pair.trackId);
    }

    // Reserve every track that won a match in this frame before expiring stale unmatched tracks;
    // otherwise an earlier unmatched observation could delete a track still needed by a later one.
    const matchedTrackIds = new Set<string>(usedTracks);
    for (let i = 0; i < observations.length; i++) {
      const obs = observations[i];
      const matched = matchedObs.get(i);
      if (matched) {
        matchedTrackIds.add(matched.trackId);
        matched.lastSeenAt = obs.timestamp;
        matched.lastSeenMs = nowMs;
        matched.missedFrames = 0;
        if (obs.vehicleBox) matched.vehicleBox = obs.vehicleBox;
        if (obs.plateBox) matched.plateBox = obs.plateBox;
        if (obs.frameWidth > 0 && obs.frameHeight > 0) {
          matched.lastFrameWidth = obs.frameWidth;
          matched.lastFrameHeight = obs.frameHeight;
        }
        const improved = shouldReplaceBest(obs, matched);
        if (improved) {
          matched.best = { ...obs };
          matched.bestScore = obs.qualityScore;
        }
        decisions.push({
          action: improved ? 'updated' : 'duplicate',
          track: matched,
          observation: obs,
          improved,
          trackId: matched.trackId,
        });
        continue;
      }

      // A stale unmatched track is closed before considering a new passage at this location.
      this.expireUnmatchedTracks(cameraId, tracks, matchedTrackIds, nowMs, expiredTrackIds);

      if (this.isCooldownSuppressed(cameraId, obs, nowMs)) {
        decisions.push({ action: 'cooldown', track: null, observation: obs, improved: false, trackId: null });
        continue;
      }

      // Bound active tracks by retiring the oldest one if needed.
      while (tracks.size >= this.options.maxActiveTracks) {
        const oldest = [...tracks.values()].sort((a, b) => a.lastSeenMs - b.lastSeenMs)[0];
        if (!oldest) break;
        this.recordClosedFingerprint(cameraId, oldest, nowMs);
        tracks.delete(oldest.trackId);
        matchedTrackIds.delete(oldest.trackId);
        expiredTrackIds.push(oldest.trackId);
      }

      const track = this.createTrack(cameraId, obs, nowMs);
      tracks.set(track.trackId, track);
      matchedTrackIds.add(track.trackId);
      decisions.push({
        action: 'created',
        track,
        observation: obs,
        improved: true,
        trackId: track.trackId,
      });
    }

    // Tracks not matched in this frame are kept during the short exit grace window so brief detector
    // misses do not create a duplicate capture.
    this.expireUnmatchedTracks(cameraId, tracks, matchedTrackIds, nowMs, expiredTrackIds, true);
    this.pruneFingerprints(cameraId, nowMs);
    if (tracks.size === 0) this.tracksByCamera.delete(cameraId);
    return { decisions, expiredTrackIds, activeTracks: tracks.size };
  }

  getActiveTrackCount(cameraId?: string): number {
    if (cameraId) return this.tracksByCamera.get(cameraId)?.size ?? 0;
    let total = 0;
    for (const tracks of this.tracksByCamera.values()) total += tracks.size;
    return total;
  }

  resetCamera(cameraId: string) {
    this.tracksByCamera.delete(cameraId);
    this.closedByCamera.delete(cameraId);
  }

  resetAll() {
    this.tracksByCamera.clear();
    this.closedByCamera.clear();
  }
}
