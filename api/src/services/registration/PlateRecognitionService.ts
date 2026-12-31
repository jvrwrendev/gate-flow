import { env } from '../../config/env.ts';
import { detectLicensePlatesWithYolo11 } from '../inference/Yolo11PlateDetectionService.ts';
import {
  recognizePlateWithPaddleOcr,
  type PaddleOcrItem,
  type PaddleOcrRecognition,
  type PaddlePlateBox,
} from '../ocr/PaddleOcrService.ts';

export type PlateRecognitionStatus =
  | 'Text Recognized'
  | 'Plate Detected'
  | 'No Plate Found'
  | 'Recognition Failed';

export type VehiclePlateRecognitionResult = {
  success: true;
  recognized: boolean;
  status: PlateRecognitionStatus;
  plateNumber: string | null;
  confidence: number | null;
  detectionConfidence: number | null;
  box: PaddlePlateBox | null;
  cropImage: string | null;
  message: string;
  error?: string;
};

export class PlateRecognitionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'PlateRecognitionError';
    this.status = status;
  }
}

type ParsedPlate = {
  plateNumber: string;
  letterCount: number;
  digitCount: number;
  canonical: boolean;
  extracted: boolean;
  corrections: number;
};

type DetectionBox = PaddlePlateBox & { confidence: number };

type Candidate = {
  plateNumber: string;
  confidence: number;
  rank: number;
  canonical: boolean;
  box: DetectionBox | null;
  cropImage: string | null;
};

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const VALID_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/bmp']);
const MIN_OCR_CONFIDENCE = 0.5;

// Common OCR confusions, applied only after an exact alphanumeric parse fails.
const LETTER_CONFUSIONS: Record<string, string> = {
  '0': 'O', '1': 'I', '2': 'Z', '4': 'A', '5': 'S', '6': 'G', '8': 'B',
};
const DIGIT_CONFUSIONS: Record<string, string> = {
  O: '0', Q: '0', D: '0', I: '1', L: '1', J: '1', Z: '2', S: '5', B: '8', G: '6', T: '7', A: '4',
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function detectImageType(buffer: Buffer): { contentType: string; extension: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  if (buffer.length >= 2 && buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return { contentType: 'image/bmp', extension: 'bmp' };
  }
  return null;
}

function parseImageInput(imageBase64: unknown): { buffer: Buffer; contentType: string } {
  if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
    throw new PlateRecognitionError('Vehicle photo is required.');
  }

  const trimmed = imageBase64.trim();
  let base64 = '';
  const dataUrlMatch = /^data:([^,]*),([\s\S]+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    if (!/;base64$/i.test(dataUrlMatch[1])) {
      throw new PlateRecognitionError('Upload a valid JPG, PNG, or WEBP vehicle photo.');
    }
    base64 = dataUrlMatch[2];
  } else if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    base64 = trimmed;
  }

  if (!base64) {
    throw new PlateRecognitionError('Upload a valid JPG, PNG, or WEBP vehicle photo.');
  }

  const buffer = Buffer.from(base64.replace(/\s+/g, ''), 'base64');
  if (!buffer.length) {
    throw new PlateRecognitionError('Vehicle photo is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new PlateRecognitionError('Vehicle photo must be 10 MB or smaller.');
  }

  // Trust the file signature rather than a client-supplied MIME type.
  const detected = detectImageType(buffer);
  if (!detected || !VALID_IMAGE_TYPES.has(detected.contentType)) {
    throw new PlateRecognitionError('Upload a valid JPG, PNG, or WEBP vehicle photo.');
  }

  return { buffer, contentType: detected.contentType };
}

/**
 * Parse a full Philippine-style plate (2-3 letters followed by 3-5 digits).
 * Requires both alphabetic and numeric parts so partial OCR fragments such as
 * "C 1234" or "1234" are rejected instead of being stored as a complete plate.
 */
function parseCompactPlate(rawCompact: string, allowCorrection: boolean): ParsedPlate | null {
  const compact = rawCompact.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length < 5 || compact.length > 8) return null;

  // Prefer exact 3-letter/4-digit plates, then other exact valid PH-style layouts.
  const letterLengths = [3, 2];
  for (const letterLen of letterLengths) {
    const digitLen = compact.length - letterLen;
    if (digitLen < 3 || digitLen > 5) continue;
    const letters = compact.slice(0, letterLen);
    const digits = compact.slice(letterLen);
    if (!/^[A-Z]+$/.test(letters) || !/^\d+$/.test(digits)) continue;
    const alphaCount = letters.length;
    const digitCount = digits.length;
    return {
      plateNumber: `${letters} ${digits}`,
      letterCount: alphaCount,
      digitCount,
      canonical: alphaCount === 3 && digitCount === 4,
      extracted: false,
      corrections: 0,
    };
  }

  if (!allowCorrection) return null;

  for (const letterLen of letterLengths) {
    const digitLen = compact.length - letterLen;
    if (digitLen < 3 || digitLen > 5) continue;
    const rawLetters = compact.slice(0, letterLen);
    const rawDigits = compact.slice(letterLen);
    // Do not turn a one-letter fragment such as "C 1234" into a fake plate.
    const rawAlphaCount = (rawLetters.match(/[A-Z]/g) || []).length;
    const rawDigitCount = (rawDigits.match(/\d/g) || []).length;
    if (rawAlphaCount < 2 || rawDigitCount < 2) continue;

    let corrections = 0;
    let letters = '';
    for (const ch of rawLetters) {
      if (/[A-Z]/.test(ch)) letters += ch;
      else if (LETTER_CONFUSIONS[ch]) {
        letters += LETTER_CONFUSIONS[ch];
        corrections++;
      } else break;
    }
    if (letters.length !== letterLen) continue;

    let digits = '';
    for (const ch of rawDigits) {
      if (/\d/.test(ch)) digits += ch;
      else if (DIGIT_CONFUSIONS[ch]) {
        digits += DIGIT_CONFUSIONS[ch];
        corrections++;
      } else break;
    }
    if (digits.length !== digitLen || corrections > 2) continue;

    return {
      plateNumber: `${letters} ${digits}`,
      letterCount: letters.length,
      digitCount: digits.length,
      canonical: letters.length === 3 && digits.length === 4,
      extracted: false,
      corrections,
    };
  }

  return null;
}

function parsePlateText(value: unknown): ParsedPlate | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || /^unreadable$/i.test(raw)) return null;

  const normalized = raw
    .toUpperCase()
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/[^A-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return null;

  const directCompact = normalized.replace(/[\s-]/g, '');
  const direct = parseCompactPlate(directCompact, true);
  if (direct) return direct;

  // Extract a plate-sized token group from surrounding OCR noise (e.g. "PLATE ABC 1234").
  const matches = Array.from(
    normalized.matchAll(/(?<![A-Z0-9])([A-Z]{2,3}[\s-]*\d{3,5})(?![A-Z0-9])/g),
  ).map((match) => match[1]);
  for (const match of matches) {
    const parsed = parseCompactPlate(match.replace(/[\s-]/g, ''), false)
      ?? parseCompactPlate(match.replace(/[\s-]/g, ''), true);
    if (parsed) {
      return { ...parsed, extracted: true };
    }
  }
  return null;
}

/** Normalize a raw OCR/manual plate reading, rejecting incomplete numeric-only fragments. */
export function cleanRecognizedPlate(value: unknown): string | null {
  return parsePlateText(value)?.plateNumber ?? null;
}

function cropDataUrl(recognition: { cropBase64?: string | null; cropMimeType?: string | null }): string | null {
  if (!recognition.cropBase64) return null;
  return `data:${recognition.cropMimeType || 'image/jpeg'};base64,${recognition.cropBase64}`;
}

function boxIou(a: PaddlePlateBox, b: PaddlePlateBox): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  if (intersection <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

function unionBox(a: DetectionBox, b: DetectionBox): DetectionBox {
  const left = Math.min(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const bottom = Math.max(a.y + a.height, b.y + b.height);
  return {
    x: left,
    y: top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
    confidence: Math.max(a.confidence, b.confidence),
    label: a.label || b.label || 'License_Plate',
  };
}

function buildOcrBoxes(detections: DetectionBox[]): DetectionBox[] {
  const sorted = [...detections]
    .filter((d) => d.width > 0 && d.height > 0)
    .sort((a, b) => b.confidence - a.confidence);
  const boxes: DetectionBox[] = [];
  const addUnique = (box: DetectionBox) => {
    if (box.width <= 0 || box.height <= 0) return;
    if (boxes.some((existing) => boxIou(existing, box) > 0.9)) return;
    boxes.push(box);
  };

  for (const detection of sorted) {
    addUnique(detection);
    if (boxes.length >= 4) break;
  }

  // Consecutive partial detections (common on low-resolution camera frames) can be merged
  // into a union crop so the full plate text is visible to OCR.
  const top = sorted.slice(0, 4);
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const a = top[i];
      const b = top[j];
      const horizontalOverlap = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
      const verticalOverlap = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
      const touching = horizontalOverlap > 0 && verticalOverlap > 0;
      const near = Math.abs((a.x + a.width / 2) - (b.x + b.width / 2)) < (a.width + b.width) * 0.75
        && Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) < Math.max(a.height, b.height) * 0.75;
      if (touching || near) addUnique(unionBox(a, b));
    }
  }
  return boxes;
}

function normalizeItems(recognition: PaddleOcrRecognition): PaddleOcrItem[] {
  const items = Array.isArray(recognition.items) && recognition.items.length > 0
    ? recognition.items
    : recognition.texts.map((text, index) => ({
      text,
      score: recognition.scores[index] ?? recognition.confidence ?? 0,
      box: null,
    }));
  return items
    .map((item) => ({ ...item, text: String(item.text || '').trim(), score: clamp01(Number(item.score) || 0) }))
    .filter((item) => item.text && !/^unreadable$/i.test(item.text));
}

function itemTokenCandidates(items: PaddleOcrItem[]): Array<{ text: string; score: number; combined: boolean }> {
  const candidates: Array<{ text: string; score: number; combined: boolean }> = [];
  for (const item of items) {
    candidates.push({ text: item.text, score: item.score, combined: false });
  }

  if (items.length < 2) return candidates;

  // Join horizontally adjacent OCR fragments on the same line ("ABC" + "1234").
  const withBoxes = items.filter((item) => item.box && item.box.width > 0 && item.box.height > 0);
  if (withBoxes.length < 2) {
    // No geometry available: still allow the two fragments to be joined in reading order.
    candidates.push({
      text: items.map((item) => item.text).join(' '),
      score: Math.min(...items.map((item) => item.score)) * 0.98,
      combined: true,
    });
    return candidates;
  }

  // Group all items in a horizontal band; fragment boxes are tiny, so sort by x and join.
  const sorted = [...withBoxes].sort((a, b) => a.box!.x - b.box!.x);
  const used = new Set<number>();
  for (let i = 0; i < sorted.length; i++) {
    if (used.has(i)) continue;
    const group = [sorted[i]];
    used.add(i);
    let changed = true;
    while (changed) {
      changed = false;
      for (let j = 0; j < sorted.length; j++) {
        if (used.has(j)) continue;
        const item = sorted[j];
        const belongs = group.some((member) => {
          const a = member.box!;
          const b = item.box!;
          const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
          const minHeight = Math.min(a.height, b.height);
          return overlapY >= minHeight * 0.45;
        });
        if (belongs) {
          group.push(item);
          used.add(j);
          changed = true;
        }
      }
    }
    if (group.length < 2) continue;
    group.sort((a, b) => a.box!.x - b.box!.x);
    const score = Math.min(...group.map((item) => item.score)) * 0.99;
    candidates.push({
      text: group.map((item) => item.text).join(' '),
      score,
      combined: true,
    });
  }
  return candidates;
}

function expandBox(box: PaddlePlateBox, factor: number): PaddlePlateBox {
  const padX = box.width * factor;
  const padY = box.height * factor;
  return {
    x: box.x - padX,
    y: box.y - padY,
    width: box.width + padX * 2,
    height: box.height + padY * 2,
  };
}

function boxOverlaps(a: { x: number; y: number; width: number; height: number }, b: PaddlePlateBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function filterFullImageItems(items: PaddleOcrItem[], detections: DetectionBox[]): PaddleOcrItem[] {
  const expanded = detections.map((detection) => expandBox(detection, 0.3));
  return items.filter((item) => {
    if (!item.box || item.box.width <= 0 || item.box.height <= 0) return true;
    if (expanded.length === 0) return true;
    return expanded.some((region) => boxOverlaps(item.box!, region));
  });
}

function makeCandidate(
  text: string,
  rawScore: number,
  source: 'crop' | 'full',
  box: DetectionBox | null,
  cropImage: string | null,
  combined: boolean,
): Candidate | null {
  const parsed = parsePlateText(text);
  if (!parsed) return null;
  const score = clamp01(Number(rawScore) || 0);
  if (score < MIN_OCR_CONFIDENCE) return null;

  const extractionPenalty = parsed.extracted ? 0.92 : 1;
  const correctionPenalty = parsed.corrections > 0 ? Math.pow(0.95, parsed.corrections) : 1;
  const combinedPenalty = combined ? 0.98 : 1;
  const confidence = clamp01(score * extractionPenalty * correctionPenalty * combinedPenalty);

  // Prefer complete 3-letter + 4-digit readings over partial-looking results, and
  // prefer crops tied to the detected plate over unscoped full-image text.
  let rank = confidence;
  if (parsed.canonical) rank += 0.12;
  rank += Math.min(parsed.digitCount, 4) * 0.01;
  if (parsed.letterCount >= 3) rank += 0.02;
  if (source === 'crop') rank += 0.01;
  if (combined) rank -= 0.005;

  return {
    plateNumber: parsed.plateNumber,
    confidence,
    rank,
    canonical: parsed.canonical,
    box,
    cropImage,
  };
}

function candidatesFromRecognition(
  recognition: PaddleOcrRecognition,
  source: 'crop' | 'full',
  box: DetectionBox | null,
  detections: DetectionBox[],
): Candidate[] {
  const rawItems = normalizeItems(recognition);
  const items = source === 'full' ? filterFullImageItems(rawItems, detections) : rawItems;
  const candidates: Candidate[] = [];
  const cropImage = source === 'crop' ? cropDataUrl(recognition) : null;

  for (const token of itemTokenCandidates(items)) {
    const candidate = makeCandidate(token.text, token.score, source, box, cropImage, token.combined);
    if (candidate) candidates.push(candidate);
  }

  // Also consider the service's "best" text in case items were not provided by an older script.
  if (recognition.plateNumber && items.length === 0) {
    const candidate = makeCandidate(
      recognition.plateNumber,
      recognition.confidence ?? 0,
      source,
      box,
      cropImage,
      false,
    );
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

export async function recognizeVehiclePlate(input: {
  imageBase64: unknown;
  scanMode?: boolean;
}): Promise<VehiclePlateRecognitionResult> {
  const { buffer, contentType } = parseImageInput(input.imageBase64);
  const imageBase64 = buffer.toString('base64');
  const scanMode = Boolean(input.scanMode);

  const yolo = await detectLicensePlatesWithYolo11({
    imageBase64,
    mimeType: contentType,
    confidenceThreshold: scanMode ? Math.min(env.confidenceThreshold, 0.35) : env.confidenceThreshold,
  });

  if (!yolo.success) {
    console.error('[plate-recognition] YOLO11 plate detection failed:', yolo.error);
    throw new PlateRecognitionError(
      'Plate recognition is unavailable right now. Please try again later.',
      503,
    );
  }

  const detections: DetectionBox[] = yolo.detections
    .filter((detection) => detection.width > 0 && detection.height > 0)
    .map((detection) => ({
      x: Number(detection.x || 0),
      y: Number(detection.y || 0),
      width: Math.max(0, Number(detection.width || 0)),
      height: Math.max(0, Number(detection.height || 0)),
      confidence: clamp01(Number(detection.confidence || 0)),
      label: detection.label || 'License_Plate',
    }));

  if (detections.length === 0) {
    return {
      success: true,
      recognized: false,
      status: 'No Plate Found',
      plateNumber: null,
      confidence: null,
      detectionConfidence: null,
      box: null,
      cropImage: null,
      message:
        'No license plate was detected in this photo. Upload another photo with the plate clearly visible.',
    };
  }

  const ocrBoxes = buildOcrBoxes(detections);
  const cropRecognitions: Array<{ recognition: PaddleOcrRecognition; box: DetectionBox }> = [];
  const batchErrors: string[] = [];

  for (const box of ocrBoxes) {
    const recognition = await recognizePlateWithPaddleOcr({
      imageBuffer: buffer,
      mimeType: contentType,
      box,
      includeCrop: !scanMode,
    });
    cropRecognitions.push({ recognition, box });
    if (recognition.error) batchErrors.push(recognition.error);
  }

  let candidates: Candidate[] = [];
  for (const { recognition, box } of cropRecognitions) {
    candidates.push(...candidatesFromRecognition(recognition, 'crop', box, detections));
    // A clean, high-confidence complete plate reading is enough to answer; skip the
    // remaining crop variants and the full-image fallback to keep live scans responsive.
    if (candidates.some((candidate) => candidate.canonical && candidate.confidence >= 0.9)) {
      break;
    }
  }

  // Full-image OCR uses the detector's own text detection, which often keeps the whole
  // plate in context when a tight crop cuts off leading letters. Restrict its text boxes
  // to the detected plate region so background signage is ignored.
  const needsFullImageFallback =
    candidates.length === 0 || !candidates.some((candidate) => candidate.canonical);
  if (needsFullImageFallback) {
    const fullRecognition = await recognizePlateWithPaddleOcr({
      imageBuffer: buffer,
      mimeType: contentType,
      includeCrop: false,
    });
    if (fullRecognition.success) {
      const fallbackBox = buildOcrBoxes(detections)[0] ?? detections[0];
      candidates.push(
        ...candidatesFromRecognition(fullRecognition, 'full', fallbackBox, detections),
      );
    } else if (fullRecognition.error) {
      batchErrors.push(fullRecognition.error);
    }
  }

  candidates = candidates.sort((a, b) => b.rank - a.rank || b.confidence - a.confidence);
  const best = candidates[0];

  if (best) {
    const detectionBox = best.box ?? detections[0] ?? null;
    const anyCrop = best.cropImage
      ?? cropRecognitions.map(({ recognition }) => cropDataUrl(recognition)).find(Boolean)
      ?? null;
    return {
      success: true,
      recognized: true,
      status: 'Text Recognized',
      plateNumber: best.plateNumber,
      confidence: best.confidence,
      detectionConfidence: detectionBox?.confidence ?? null,
      box: detectionBox,
      cropImage: scanMode ? null : anyCrop,
      message: 'Plate number detected. Review or edit it before continuing.',
    };
  }

  const errors = Array.from(new Set([
    ...batchErrors,
    ...cropRecognitions
      .map(({ recognition }) => recognition.error)
      .filter((error): error is string => Boolean(error)),
  ]));
  const allOcrFailed =
    cropRecognitions.length > 0 &&
    cropRecognitions.every(({ recognition }) => !recognition.success);
  const firstCrop = cropRecognitions.find(({ recognition }) => recognition.cropBase64)?.recognition
    ?? cropRecognitions[0]?.recognition
    ?? null;
  const primaryBox = ocrBoxes[0] ?? detections[0] ?? null;

  if (allOcrFailed || (errors.length > 0 && cropRecognitions.every(({ recognition }) => recognition.texts.length === 0))) {
    console.error('[plate-recognition] PaddleOCR failed:', errors.join('; '));
    return {
      success: true,
      recognized: false,
      status: 'Recognition Failed',
      plateNumber: null,
      confidence: null,
      detectionConfidence: primaryBox?.confidence ?? null,
      box: primaryBox,
      cropImage: scanMode ? null : (firstCrop ? cropDataUrl(firstCrop) : null),
      message: 'The plate number could not be read from this photo. Upload another photo and try again.',
      ...(errors.length > 0 ? { error: errors.join('; ').slice(0, 300) } : {}),
    };
  }

  return {
    success: true,
    recognized: false,
    status: 'Plate Detected',
    plateNumber: null,
    confidence: null,
    detectionConfidence: primaryBox?.confidence ?? null,
    box: primaryBox,
    cropImage: scanMode ? null : (firstCrop ? cropDataUrl(firstCrop) : null),
    message:
      'A plate was detected, but the number could not be read. Upload a clearer, closer photo and try again.',
  };
}
