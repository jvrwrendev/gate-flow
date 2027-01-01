import test from 'node:test';
import assert from 'node:assert/strict';

const {
  normalizePlateNumber,
  normalizedPlateKey,
  validateVehicleFields,
} = await import('../src/services/registration/VehicleService.ts');
const {
  normalizeVisitorPhone,
  parseVisitorDateTime,
  validateVisitorPass,
} = await import('../src/services/registration/VisitorPassService.ts');
const { parseImageDataUrl, isUniqueViolation } = await import('../src/services/registration/media.ts');
const { isUuid } = await import('../src/services/registration/RequestAuth.ts');

const JPEG_BASE64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
const PNG_BASE64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString('base64');

test('plate numbers are normalized consistently for duplicate detection', () => {
  assert.equal(normalizePlateNumber(' abc-1234 '), 'ABC-1234');
  assert.equal(normalizePlateNumber('abc   1234'), 'ABC 1234');
  assert.equal(normalizedPlateKey('abc-1234'), 'ABC1234');
  assert.equal(normalizedPlateKey('ABC 1234'), 'ABC1234');
});

test('vehicle validation accepts registration catalog types and rejects invalid values', () => {
  const valid = validateVehicleFields({
    plateNumber: 'nea 1234',
    type: 'MPV',
    brand: 'Toyota',
    model: 'Innova',
    color: 'Silver',
  });
  assert.equal(valid.plateNumber, 'NEA 1234');
  assert.equal(valid.plateNormalized, 'NEA1234');

  assert.throws(
    () => validateVehicleFields({ plateNumber: 'ABC 1234', type: 'Spaceship', brand: 'X', model: 'Y', color: 'White' }),
    /valid vehicle type/
  );
  assert.throws(
    () => validateVehicleFields({ plateNumber: 'AB', type: 'Sedan', brand: 'X', model: 'Y', color: 'White' }),
    /Plate number/
  );
});

test('visitor pass scheduling treats local mobile input as Asia/Manila time', () => {
  assert.equal(parseVisitorDateTime('2027-01-01T10:30', 'Start'), '2027-01-01T02:30:00.000Z');
  assert.equal(parseVisitorDateTime('2027-01-01T10:30:00+08:00', 'Start'), '2027-01-01T02:30:00.000Z');
  assert.throws(() => parseVisitorDateTime('not-a-date', 'Start'), /not a valid date/);

  const valid = validateVisitorPass({
    visitorName: 'Maria Santos',
    visitorPhone: '09171234567',
    purpose: 'Delivery',
    vehiclePlate: 'abc 1234',
    vehicleType: 'Van',
    vehicleBrand: 'Toyota',
    vehicleModel: 'Hiace',
    vehicleColor: 'White',
    scheduledStart: '2027-01-01T10:00',
    scheduledEnd: '2027-01-01T12:00',
  });
  assert.equal(valid.scheduledStart, '2027-01-01T02:00:00.000Z');
  assert.equal(valid.scheduledEnd, '2027-01-01T04:00:00.000Z');
  assert.equal(valid.visitorPhone, '+639171234567');
  assert.equal(normalizeVisitorPhone(''), null);

  assert.throws(
    () => validateVisitorPass({
      visitorName: 'Maria Santos',
      purpose: 'Delivery',
      vehiclePlate: 'ABC 1234',
      vehicleType: 'Van',
      vehicleBrand: 'Toyota',
      vehicleModel: 'Hiace',
      vehicleColor: 'White',
      scheduledStart: '2027-01-01T12:00',
      scheduledEnd: '2027-01-01T10:00',
    }),
    /End time must be after start time/
  );
});

test('image parsing trusts file signatures and rejects non-images', () => {
  const jpeg = parseImageDataUrl(`data:image/jpeg;base64,${JPEG_BASE64}`, 'Vehicle image');
  assert.equal(jpeg.contentType, 'image/jpeg');
  assert.equal(jpeg.ext, 'jpg');

  const png = parseImageDataUrl(PNG_BASE64, 'Vehicle image');
  assert.equal(png.contentType, 'image/png');

  assert.throws(() => parseImageDataUrl('data:text/plain;base64,aGVsbG8=', 'Vehicle image'), /JPG, PNG, or WEBP/);
  assert.throws(() => parseImageDataUrl('', 'Vehicle image'), /required/);
});

test('unique violations and UUID identifiers are detected', () => {
  assert.equal(isUniqueViolation({ code: '23505' }), true);
  assert.equal(isUniqueViolation({ message: 'duplicate key value violates unique constraint' }), true);
  assert.equal(isUniqueViolation({ code: '23503', message: 'foreign key' }), false);

  assert.equal(isUuid('00000000-0000-4000-8000-000000000001'), true);
  assert.equal(isUuid('not-a-uuid'), false);
});
