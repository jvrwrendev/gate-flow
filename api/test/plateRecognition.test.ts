import test from 'node:test';
import assert from 'node:assert/strict';

const { cleanRecognizedPlate, recognizeVehiclePlate, PlateRecognitionError } = await import(
  '../src/services/registration/PlateRecognitionService.ts'
);

test('cleans complete alphanumeric Philippine-style plates with letters and numbers', () => {
  assert.equal(cleanRecognizedPlate('ABC 1234'), 'ABC 1234');
  assert.equal(cleanRecognizedPlate('abc-1234'), 'ABC 1234');
  assert.equal(cleanRecognizedPlate('NEA1234'), 'NEA 1234');
  assert.equal(cleanRecognizedPlate('AB 12345'), 'AB 12345');
  assert.equal(cleanRecognizedPlate('ABC 123'), 'ABC 123');
  assert.equal(cleanRecognizedPlate('PLATE: XYZ 9876'), 'XYZ 9876');
  assert.equal(cleanRecognizedPlate('ABC 12S4'), 'ABC 1254');
});

test('rejects incomplete or non-plate OCR fragments so they are never auto-filled', () => {
  assert.equal(cleanRecognizedPlate('C 1234'), null);
  assert.equal(cleanRecognizedPlate('1234'), null);
  assert.equal(cleanRecognizedPlate('123456'), null);
  assert.equal(cleanRecognizedPlate('ABC'), null);
  assert.equal(cleanRecognizedPlate('AB'), null);
  assert.equal(cleanRecognizedPlate('unreadable'), null);
  assert.equal(cleanRecognizedPlate('---'), null);
  assert.equal(cleanRecognizedPlate(''), null);
  assert.equal(cleanRecognizedPlate(null), null);
});

test('rejects missing or invalid uploaded images before invoking detectors', async () => {
  await assert.rejects(
    () => recognizeVehiclePlate({ imageBase64: '' }),
    (error: unknown) => error instanceof PlateRecognitionError && error.status === 400,
  );
  await assert.rejects(
    () => recognizeVehiclePlate({ imageBase64: 'not-an-image' }),
    (error: unknown) => error instanceof PlateRecognitionError && error.status === 400,
  );
});
