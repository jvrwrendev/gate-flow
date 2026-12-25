import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempDir = await mkdtemp(join(tmpdir(), 'gateguard-repo-test-'));
process.env.DATABASE_URL = join(tempDir, 'test.db');
process.env.CAPTURE_STORAGE_DIR = join(tempDir, 'captures');

const repo = await import('../src/services/detection/DetectionRepository.ts');
const storage = await import('../src/services/detection/CaptureStorageService.ts');
const { db } = await import('../src/db/database.ts');

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function input(overrides: Record<string, unknown> = {}) {
  return {
    id: 'DET-1',
    timestamp: '2026-01-01T00:00:01.000Z',
    cameraId: 'CAM-01',
    cameraName: 'Entrance LPR Camera',
    gateId: 'GT-01',
    direction: 'ENTRY' as const,
    provider: 'local_yolo',
    modelId: 'gateguard-ai',
    modelVersion: '2',
    decision: 'DETECTED',
    reason: 'Plate ABC1234 recognized.',
    confidence: null,
    primaryClass: null,
    vehicleType: null,
    vehicleColor: 'White',
    plateNumber: 'ABC1234',
    plateDetectionConfidence: 0.91,
    ocrConfidence: 0.94,
    ocrStatus: 'Text Recognized',
    snapshotPath: 'CAM-01/2026/01/DET-1-frame.jpg',
    vehicleImagePath: 'CAM-01/2026/01/DET-1-frame.jpg',
    plateImagePath: 'CAM-01/2026/01/DET-1-plate.jpg',
    source: 'camera',
    trackId: 'TRK-A',
    captureStatus: 'captured',
    imageWidth: 1280,
    imageHeight: 720,
    boxes: [],
    plate: {
      status: 'Text Recognized' as const,
      plateNumber: 'ABC1234',
      confidence: 0.94,
      boxes: [{ x: 100, y: 200, width: 120, height: 32, confidence: 0.91, label: 'License_Plate' }],
      detectionConfidence: 0.91,
      ocrConfidence: 0.94,
    },
    ...overrides,
  };
}

test('capture rows persist once per camera+track and preserve plate/image metadata', () => {
  const first = repo.insertOrUpdateCapture(input() as any);
  assert.equal(first.created, true);
  assert.equal(first.record.id, 'DET-1');
  assert.equal(first.record.cameraName, 'Entrance LPR Camera');
  assert.equal(first.record.direction, 'ENTRY');
  assert.equal(first.record.plateNumber, 'ABC1234');
  assert.equal(first.record.plateDetectionConfidence, 0.91);
  assert.equal(first.record.ocrConfidence, 0.94);
  assert.equal(first.record.ocrStatus, 'Text Recognized');
  assert.equal(first.record.frameWidth, 1280);
  assert.equal(first.record.frameHeight, 720);
  assert.equal(first.record.vehicleColor, 'White');
  assert.equal(first.record.captureStatus, 'captured');
  assert.equal(first.record.source, 'camera');
  assert.equal(first.record.trackId, 'TRK-A');
  assert.equal(first.record.vehicleImageUrl, '/api/detections/DET-1/image/vehicle');
  assert.equal(first.record.frameImageUrl, '/api/detections/DET-1/image/frame');
  assert.equal(first.record.plateImageUrl, '/api/detections/DET-1/image/plate');
  assert.equal(first.record.plate?.boxes?.length, 1);
  assert.equal(first.record.plate?.boxes?.[0].width, 120);
  assert.equal(first.record.plate?.croppedImage, null);
  assert.equal(repo.getCaptureCount(), 1);

  // A second insert for the same passage track is rejected by the unique index and returns the original row.
  const duplicate = repo.insertOrUpdateCapture(input({ id: 'DET-DUPLICATE', plateNumber: 'ZZZ9999', timestamp: '2026-01-01T00:00:02.000Z' }) as any);
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.record.id, 'DET-1');
  assert.equal(duplicate.record.plateNumber, 'ABC1234');
  assert.equal(repo.getCaptureCount(), 1);

  // The same track id on another camera is an independent passage/camera row.
  const otherCamera = repo.insertOrUpdateCapture(input({ id: 'DET-2', cameraId: 'CAM-02', cameraName: 'Exit LPR Camera', direction: 'EXIT', trackId: 'TRK-A', timestamp: '2026-01-01T00:00:03.000Z' }) as any);
  assert.equal(otherCamera.created, true);
  assert.equal(otherCamera.record.cameraId, 'CAM-02');
  assert.equal(otherCamera.record.direction, 'EXIT');
  assert.equal(repo.getCaptureCount(), 2);
  assert.equal(repo.getCaptureCount('CAM-01'), 1);
  assert.equal(repo.getCaptureCount('CAM-02'), 1);
});

test('enrichment updates the same row in place (no duplicate) and parameterized SQL keeps special characters literal', () => {
  const updated = repo.updateCapture('DET-1', input({
    plateNumber: "O'BRIEN 88",
    plateDetectionConfidence: 0.96,
    ocrConfidence: 0.98,
    ocrStatus: 'Text Recognized',
    vehicleType: 'car',
    confidence: 0.9,
    source: 'camera',
    boxes: [{ classLabel: 'car', confidence: 0.9, x: 20, y: 30, width: 400, height: 250 }],
    plate: {
      status: 'Text Recognized',
      plateNumber: "O'BRIEN 88",
      confidence: 0.98,
      boxes: [{ x: 140, y: 210, width: 125, height: 34, confidence: 0.96, label: 'License_Plate' }],
      detectionConfidence: 0.96,
      ocrConfidence: 0.98,
    },
  }) as any);
  assert.equal(updated.id, 'DET-1');
  assert.equal(updated.plateNumber, "O'BRIEN 88");
  assert.equal(updated.ocrConfidence, 0.98);
  assert.equal(updated.vehicleType, 'car');
  assert.equal(updated.confidence, 0.9);
  assert.equal(updated.frameWidth, 1280);
  assert.equal(updated.boxes.length, 1);
  assert.equal(updated.boxes[0].classLabel, 'car');
  assert.equal(updated.plate?.boxes?.length, 1);
  assert.equal(updated.plate?.boxes?.[0].x, 140);
  assert.equal(updated.vehicleImageUrl, '/api/detections/DET-1/image/vehicle');
  assert.equal(repo.getCaptureCount(), 2);

  const listed = repo.listCaptureEvents(10);
  assert.equal(listed.length, 2);
  // Newest timestamp first; camera filter and limit remain parameterized.
  assert.equal(listed[0].id, 'DET-2');
  assert.equal(listed[1].id, 'DET-1');
  assert.equal(repo.listCaptureEvents(1, 'CAM-01').length, 1);
  assert.equal(repo.listCaptureEvents(10, 'CAM-01')[0].plateNumber, "O'BRIEN 88");
});

test('saved capture path traversal is rejected while DB-relative files resolve inside storage', () => {
  assert.equal(storage.resolveStoredImagePath('../outside.jpg'), null);
  assert.equal(storage.resolveStoredImagePath('/etc/passwd'), null);
  assert.equal(storage.resolveStoredImagePath('CAM-01/2026/01/DET-1-frame.jpg'), join(storage.captureStorageRoot(), 'CAM-01/2026/01/DET-1-frame.jpg'));
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM detection_events').get().c, 2);
});
