import test from 'node:test';
import assert from 'node:assert/strict';
import { PassageTracker, scoreObservation, type TrackerObservation } from '../src/services/detection/PassageTracker.ts';

function obs(overrides: Partial<TrackerObservation> = {}): TrackerObservation {
  const base: Omit<TrackerObservation, 'qualityScore'> = {
    frameWidth: 1280,
    frameHeight: 720,
    vehicleBox: { classLabel: 'car', confidence: 0.9, x: 300, y: 250, width: 260, height: 150 },
    plateBox: { x: 380, y: 350, width: 110, height: 34, confidence: 0.9, label: 'License_Plate' },
    plateNumber: 'ABC1234',
    plateConfidence: 0.94,
    detectionConfidence: 0.9,
    ocrStatus: 'Text Recognized',
    vehicleType: 'car',
    vehicleConfidence: 0.9,
    timestamp: '2026-01-01T00:00:00.000Z',
    direction: 'ENTRY',
    ...overrides,
  };
  return { ...base, qualityScore: scoreObservation(base) };
}

function tracker() {
  return new PassageTracker({ exitGraceMs: 3500, cooldownMs: 2000, matchThreshold: 0.55, maxActiveTracks: 4 });
}

test('one capture per passage under repeated/observed frames', () => {
  const t = tracker();
  const first = t.observe('CAM-01', [obs()], 1000);
  assert.equal(first.decisions[0].action, 'created');
  const trackId = first.decisions[0].trackId;
  assert.ok(trackId);

  const second = t.observe('CAM-01', [obs({ timestamp: '2026-01-01T00:00:01.000Z' })], 1600);
  assert.equal(second.decisions.length, 1);
  assert.equal(second.decisions[0].action, 'duplicate');
  assert.equal(second.decisions[0].trackId, trackId);
  assert.equal(second.activeTracks, 1);
  assert.equal(second.expiredTrackIds.length, 0);
});

test('slow inference does not expire a vehicle still present in the current frame', () => {
  const t = tracker();
  const first = t.observe('CAM-01', [obs()], 1000);
  const trackId = first.decisions[0].trackId;
  // Next analysis starts 10 seconds later than exitGrace; the same vehicle/plate must still match.
  const second = t.observe('CAM-01', [obs({ timestamp: '2026-01-01T00:00:10.000Z' })], 11_000);
  assert.equal(second.decisions[0].action, 'duplicate');
  assert.equal(second.decisions[0].trackId, trackId);
  assert.deepEqual(second.expiredTrackIds, []);
  assert.equal(second.activeTracks, 1);
});

test('a long no-frame idle gap resets stale tracking so a later vehicle is captured', () => {
  const t = tracker();
  const first = t.observe('CAM-01', [obs()], 1000);
  const firstId = first.decisions[0].trackId;
  // 61 seconds later (beyond idle reset, with no frames in between) the same plate is a new passage.
  const later = t.observe('CAM-01', [obs({ timestamp: '2026-01-01T00:01:01.000Z' })], 62_000);
  assert.equal(later.decisions[0].action, 'created');
  assert.notEqual(later.decisions[0].trackId, firstId);
  assert.deepEqual(later.expiredTrackIds, [firstId]);
});

test('vehicle exit is required: grace keeps the track, then cooldown blocks duplicate new track', () => {
  const t = tracker();
  const created = t.observe('CAM-01', [obs()], 1000);
  const trackId = created.decisions[0].trackId;

  // Empty observation within exit grace: track stays active.
  const earlyEmpty = t.observe('CAM-01', [], 2500);
  assert.equal(earlyEmpty.activeTracks, 1);
  assert.deepEqual(earlyEmpty.expiredTrackIds, []);

  // Empty observation after exit grace: track expires and records a closed fingerprint.
  const lateEmpty = t.observe('CAM-01', [], 5000);
  assert.equal(lateEmpty.activeTracks, 0);
  assert.deepEqual(lateEmpty.expiredTrackIds, [trackId]);

  // Same plate reappears during cooldown -> suppressed, not a new capture.
  const suppressed = t.observe('CAM-01', [obs({ timestamp: '2026-01-01T00:00:05.100Z' })], 5100);
  assert.equal(suppressed.decisions[0].action, 'cooldown');
  assert.equal(suppressed.decisions[0].trackId, null);

  // After cooldown the returned vehicle is a new passage/track and is captured again.
  const returned = t.observe('CAM-01', [obs({ timestamp: '2026-01-01T00:00:08.000Z' })], 8000);
  assert.equal(returned.decisions[0].action, 'created');
  assert.notEqual(returned.decisions[0].trackId, trackId);
});

test('consecutive vehicles with different confident plates are captured independently even at the same box', () => {
  const t = tracker();
  const first = t.observe('CAM-01', [obs({ plateNumber: 'ABC1234' })], 1000);
  const firstId = first.decisions[0].trackId;
  const second = t.observe('CAM-01', [obs({ plateNumber: 'XYZ9876', timestamp: '2026-01-01T00:00:00.500Z' })], 1500);
  assert.equal(second.decisions[0].action, 'created');
  const secondId = second.decisions[0].trackId;
  assert.notEqual(secondId, firstId);
  assert.equal(second.activeTracks, 2);

  // Each plate remains matched to its own track on the next frame (still no duplicate creation).
  const third = t.observe('CAM-01', [obs({ plateNumber: 'ABC1234' }), obs({ plateNumber: 'XYZ9876' })], 2000);
  assert.deepEqual(third.decisions.map((d) => d.action), ['duplicate', 'duplicate']);
  assert.deepEqual(new Set(third.decisions.map((d) => d.trackId)), new Set([firstId, secondId]));
  assert.equal(third.activeTracks, 2);

  // First vehicle exits after its own grace window while the second stays.
  const afterExit = t.observe('CAM-01', [obs({ plateNumber: 'XYZ9876', timestamp: '2026-01-01T00:00:07.000Z' })], 7000);
  assert.deepEqual(afterExit.expiredTrackIds, [firstId]);
  assert.equal(afterExit.decisions[0].trackId, secondId);
  assert.equal(afterExit.decisions[0].action, 'duplicate');
  assert.equal(afterExit.activeTracks, 1);
});

test('entrance and exit camera trackers are independent', () => {
  const t = tracker();
  const entry = t.observe('CAM-01', [obs({ direction: 'ENTRY' })], 1000);
  const exit = t.observe('CAM-02', [obs({ direction: 'EXIT' })], 1000);
  assert.equal(entry.decisions[0].action, 'created');
  assert.equal(exit.decisions[0].action, 'created');
  assert.notEqual(entry.decisions[0].trackId, exit.decisions[0].trackId);
  assert.equal(t.getActiveTrackCount('CAM-01'), 1);
  assert.equal(t.getActiveTrackCount('CAM-02'), 1);

  t.resetCamera('CAM-01');
  assert.equal(t.getActiveTrackCount('CAM-01'), 0);
  assert.equal(t.getActiveTrackCount('CAM-02'), 1);
  const nextExit = t.observe('CAM-02', [obs({ direction: 'EXIT' })], 1300);
  assert.equal(nextExit.decisions[0].action, 'duplicate');
});

test('unreadable/missing plates still track by spatial continuity and enrich when a plate becomes readable', () => {
  const t = tracker();
  const unreadable = obs({
    plateNumber: null,
    plateConfidence: null,
    ocrStatus: 'Recognition Failed',
    plateBox: { x: 380, y: 350, width: 110, height: 34, confidence: 0.8, label: 'License_Plate' },
  });
  const first = t.observe('CAM-01', [unreadable], 1000);
  assert.equal(first.decisions[0].action, 'created');
  const trackId = first.decisions[0].trackId;

  // Same vehicle shifts a little; plate becomes readable -> duplicate track, improved best observation.
  const readable = obs({ plateBox: { x: 390, y: 352, width: 108, height: 32, confidence: 0.9, label: 'License_Plate' } });
  const second = t.observe('CAM-01', [readable], 1600);
  assert.equal(second.decisions[0].action, 'updated');
  assert.equal(second.decisions[0].trackId, trackId);
  assert.equal(second.decisions[0].improved, true);
  assert.equal(second.decisions[0].track?.best.plateNumber, 'ABC1234');
  assert.equal(second.activeTracks, 1);

  // No observation at all is a miss, not a reset; after exit grace plus cooldown a new unplated vehicle is new.
  const earlyEmpty = t.observe('CAM-01', [], 2000);
  assert.equal(earlyEmpty.activeTracks, 1);
  const lateEmpty = t.observe('CAM-01', [], 6000);
  assert.equal(lateEmpty.activeTracks, 0);
  const p = t.observe('CAM-01', [unreadable], 8500);
  assert.equal(p.decisions[0].action, 'created');
});

test('plate-only local OCR observation is tracked without a vehicle box', () => {
  const t = tracker();
  const plateOnly = obs({ vehicleBox: null, vehicleType: null, vehicleConfidence: null });
  const first = t.observe('CAM-01', [plateOnly], 1000);
  assert.equal(first.decisions[0].action, 'created');
  const second = t.observe('CAM-01', [plateOnly], 1500);
  assert.equal(second.decisions[0].action, 'duplicate');
  assert.equal(second.activeTracks, 1);
});
