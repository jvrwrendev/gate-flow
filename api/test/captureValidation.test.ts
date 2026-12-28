import test from 'node:test';
import assert from 'node:assert/strict';

const { hasValidRecognizedPlate } = await import('../src/services/detection/VehicleDetectionService.ts');

test('capture validation requires a successfully recognized non-empty plate', () => {
  assert.equal(hasValidRecognizedPlate({ plateNumber: 'ABC1234', ocrStatus: 'Text Recognized' }), true);
  assert.equal(hasValidRecognizedPlate({ plateNumber: 'abc-1234', ocrStatus: 'Text Recognized' }), true);

  assert.equal(hasValidRecognizedPlate({ plateNumber: 'ABC1234', ocrStatus: 'Recognition Failed' }), false);
  assert.equal(hasValidRecognizedPlate({ plateNumber: 'ABC1234', ocrStatus: 'Plate Detected' }), false);
  assert.equal(hasValidRecognizedPlate({ plateNumber: 'ABC1234', ocrStatus: 'No Plate Found' }), false);
  assert.equal(hasValidRecognizedPlate({ plateNumber: null, ocrStatus: 'Text Recognized' }), false);
  assert.equal(hasValidRecognizedPlate({ plateNumber: '', ocrStatus: 'Text Recognized' }), false);
  assert.equal(hasValidRecognizedPlate({ plateNumber: '---', ocrStatus: 'Text Recognized' }), false);
  assert.equal(hasValidRecognizedPlate(undefined), false);
});
