export type AiProviderName = 'roboflow' | 'local_yolo';

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

const roboflowApiUrl = (process.env.ROBOFLOW_API_URL || process.env.ROBOFLOW_INFERENCE_URL || 'https://serverless.roboflow.com').replace(/\/$/, '');

export const env = {
  port: num('PORT', 4000),
  databaseUrl: process.env.DATABASE_URL || './data/gateguard.db',
  appOrigin: process.env.APP_ORIGIN || 'http://localhost:5173',
  aiProvider: (process.env.AI_PROVIDER || 'roboflow') as AiProviderName,
  roboflowApiKey: process.env.ROBOFLOW_API_KEY || '',
  roboflowApiKeyTransport: (process.env.ROBOFLOW_API_KEY_TRANSPORT || 'header').trim().toLowerCase() as 'header' | 'query' | 'both',
  roboflowWorkspace: process.env.ROBOFLOW_WORKSPACE || 'angelos-workspace-kdakl',
  roboflowModelId: process.env.ROBOFLOW_MODEL_ID || 'gateguard-ai',
  // Verify the published version in Roboflow's Hosted Inference API snippet before use.
  roboflowModelVersion: (process.env.ROBOFLOW_MODEL_VERSION || '2').trim(),
  roboflowApiUrl,
  roboflowInferenceUrl: roboflowApiUrl,
  roboflowWorkflowId: (process.env.ROBOFLOW_WORKFLOW_ID || 'new-workflow').trim(),
  roboflowLprEnabled: (process.env.ROBOFLOW_LPR_ENABLED || 'true').trim().toLowerCase() !== 'false',
  lprTimeoutMs: Math.max(2000, num('ROBOFLOW_LPR_TIMEOUT_MS', 30000)),
  paddleOcrPython: (process.env.PADDLEOCR_PYTHON || '/home/wren-montero-javier/venvs/gateguard-ocr/bin/python').trim(),
  paddleOcrScript: (process.env.PADDLEOCR_SCRIPT || '').trim(),
  paddleOcrTimeoutMs: Math.max(2000, num('PADDLEOCR_TIMEOUT_MS', 30000)),
  paddleOcrCropPadding: Math.min(0.5, Math.max(0, num('PADDLEOCR_CROP_PADDING', 0.15))),
  confidenceThreshold: Math.min(1, Math.max(0, num('DETECTION_CONFIDENCE_THRESHOLD', 0.6))),
  duplicateWindowSeconds: Math.max(1, num('DETECTION_DUPLICATE_WINDOW_SECONDS', 15)),
  cameraFrameSampleMs: Math.max(500, num('CAMERA_FRAME_SAMPLE_MS', 1500)),
  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
};

export type ConfigIssue = {
  field: string;
  severity: 'error' | 'warning';
  message: string;
};

function isPlaceholderApiKey(key: string): boolean {
  const value = key.trim().toLowerCase();
  return !value || value === 'your_roboflow_private_api_key' || value.startsWith('your_') || value.includes('placeholder') || value === 'changeme';
}

export function roboflowConfigIssues(): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const modelId = env.roboflowModelId.trim();
  const version = env.roboflowModelVersion.trim();
  const inferenceUrl = env.roboflowInferenceUrl.trim();

  if (!modelId) {
    issues.push({
      field: 'ROBOFLOW_MODEL_ID',
      severity: 'error',
      message: 'ROBOFLOW_MODEL_ID is not configured. Set it to the model/project ID from Roboflow’s Hosted Inference API snippet.',
    });
  } else if (/^https?:\/\//i.test(modelId) || modelId.includes('://') || /roboflow\.com/i.test(modelId)) {
    issues.push({
      field: 'ROBOFLOW_MODEL_ID',
      severity: 'error',
      message: 'ROBOFLOW_MODEL_ID must be the model/project ID only, not a URL. Use the project slug from the Roboflow Hosted Inference API snippet (for example gateguard-ai), not a Universe URL or display name.',
    });
  } else if (modelId.includes('/') || modelId.includes('\\')) {
    issues.push({
      field: 'ROBOFLOW_MODEL_ID',
      severity: 'error',
      message: 'ROBOFLOW_MODEL_ID must not contain a workspace/project path. Set ROBOFLOW_WORKSPACE separately and use only the model/project ID from the Hosted Inference API snippet.',
    });
  } else if (/[\s?#]/.test(modelId)) {
    issues.push({
      field: 'ROBOFLOW_MODEL_ID',
      severity: 'error',
      message: 'ROBOFLOW_MODEL_ID contains invalid characters. Use only the model/project ID from Roboflow’s Hosted Inference API snippet.',
    });
  }

  if (!/^\d+$/.test(version) || Number(version) <= 0) {
    issues.push({
      field: 'ROBOFLOW_MODEL_VERSION',
      severity: 'error',
      message: `ROBOFLOW_MODEL_VERSION must be a positive integer model version (for example 1). Current value: ${env.roboflowModelVersion || '(empty)'}`,
    });
  }

  let parsedInferenceUrl: URL | null = null;
  try {
    parsedInferenceUrl = new URL(inferenceUrl);
  } catch {
    issues.push({
      field: 'ROBOFLOW_INFERENCE_URL',
      severity: 'error',
      message: 'ROBOFLOW_INFERENCE_URL must be a valid http(s) base URL such as https://detect.roboflow.com',
    });
  }
  if (parsedInferenceUrl) {
    if (parsedInferenceUrl.protocol !== 'http:' && parsedInferenceUrl.protocol !== 'https:') {
      issues.push({
        field: 'ROBOFLOW_API_URL',
        severity: 'error',
        message: 'ROBOFLOW_API_URL must use http or https.',
      });
    }
    if (/universe\.roboflow\.com/i.test(parsedInferenceUrl.hostname)) {
      issues.push({
        field: 'ROBOFLOW_API_URL',
        severity: 'error',
        message: 'ROBOFLOW_API_URL must be the hosted inference API base (https://serverless.roboflow.com), not the Universe page URL.',
      });
    }
    if (/^(serverless|detect)\.roboflow\.com$/i.test(parsedInferenceUrl.hostname) && parsedInferenceUrl.pathname !== '/') {
      issues.push({
        field: 'ROBOFLOW_API_URL',
        severity: 'error',
        message: 'ROBOFLOW_API_URL must be only the Roboflow inference base URL. The model ID and version are appended automatically; remove them from the URL.',
      });
    }
  }

  if (env.roboflowApiKeyTransport !== 'header' && env.roboflowApiKeyTransport !== 'query' && env.roboflowApiKeyTransport !== 'both') {
    issues.push({
      field: 'ROBOFLOW_API_KEY_TRANSPORT',
      severity: 'error',
      message: 'ROBOFLOW_API_KEY_TRANSPORT must be header, query, or both.',
    });
  }

  if (isPlaceholderApiKey(env.roboflowApiKey)) {
    issues.push({
      field: 'ROBOFLOW_API_KEY',
      severity: 'warning',
      message: 'ROBOFLOW_API_KEY is not configured or is still a placeholder. Add the real private key to api/.env; never put it in the web client env.',
    });
  }

  if (env.roboflowLprEnabled) {
    if (!env.roboflowWorkspace.trim()) {
      issues.push({ field: 'ROBOFLOW_WORKSPACE', severity: 'error', message: 'ROBOFLOW_WORKSPACE is required when LPR workflow is enabled.' });
    }
    if (!env.roboflowWorkflowId.trim()) {
      issues.push({ field: 'ROBOFLOW_WORKFLOW_ID', severity: 'error', message: 'ROBOFLOW_WORKFLOW_ID is required when LPR workflow is enabled.' });
    } else if (/[\s/\\?#]/.test(env.roboflowWorkflowId) || /^https?:\/\//i.test(env.roboflowWorkflowId)) {
      issues.push({ field: 'ROBOFLOW_WORKFLOW_ID', severity: 'error', message: 'ROBOFLOW_WORKFLOW_ID must be the workflow slug only (for example new-workflow), not a URL/path.' });
    }
  }

  return issues;
}

export function assertRoboflowStartupConfig(): void {
  if (env.aiProvider !== 'roboflow') return;
  const issues = roboflowConfigIssues();
  const errors = issues.filter(i => i.severity === 'error');
  const warnings = issues.filter(i => i.severity === 'warning');

  if (warnings.length) {
    console.warn('[gateguard-api] Roboflow configuration warning:');
    for (const warning of warnings) console.warn(`  - ${warning.message}`);
  }

  if (errors.length) {
    console.error('[gateguard-api] Invalid Roboflow configuration; API cannot start:');
    for (const error of errors) console.error(`  - ${error.message}`);
    process.exit(1);
  }
}

// Vehicle classes are read from actual model predictions (RF-DETR). Do not hardcode.
export const SUPPORTED_VEHICLE_CLASSES: readonly string[] = [];
export type SupportedVehicleClass = string;
