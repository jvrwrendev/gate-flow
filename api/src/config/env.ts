export type AiProviderName = 'roboflow' | 'local_yolo';

function num(name: string, fallback: number): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

const roboflowApiUrl = (process.env.ROBOFLOW_API_URL || process.env.ROBOFLOW_INFERENCE_URL || 'https://serverless.roboflow.com').replace(/\/$/, '');

export type PlateDetectorProvider = 'yolo11' | 'roboflow_workflow';

export const env = {
  port: num('PORT', 4000),
  supabaseUrl: (process.env.SUPABASE_URL || '').trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  supabaseCaptureBucket: (process.env.SUPABASE_CAPTURE_BUCKET || 'detection-captures').trim(),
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
  plateDetectorProvider: ((process.env.PLATE_DETECTOR_PROVIDER || 'roboflow_workflow').trim().toLowerCase() as PlateDetectorProvider),
  yoloModelPath: (process.env.YOLO_MODEL_PATH || './best.pt').trim(),
  yoloPython: (process.env.YOLO_PYTHON || process.env.PADDLEOCR_PYTHON || '/home/wren-montero-javier/venvs/gateguard-ocr/bin/python').trim(),
  yoloTimeoutMs: Math.max(2000, num('YOLO_TIMEOUT_MS', 30000)),
  paddleOcrPython: (process.env.PADDLEOCR_PYTHON || '/home/wren-montero-javier/venvs/gateguard-ocr/bin/python').trim(),
  paddleOcrScript: (process.env.PADDLEOCR_SCRIPT || '').trim(),
  paddleOcrTimeoutMs: Math.max(2000, num('PADDLEOCR_TIMEOUT_MS', 30000)),
  paddleOcrCropPadding: Math.min(0.75, Math.max(0, num('PADDLEOCR_CROP_PADDING', 0.5))),
  confidenceThreshold: Math.min(1, Math.max(0, num('DETECTION_CONFIDENCE_THRESHOLD', 0.6))),
  duplicateWindowSeconds: Math.max(1, num('DETECTION_DUPLICATE_WINDOW_SECONDS', 15)),
  cameraFrameSampleMs: Math.max(500, num('CAMERA_FRAME_SAMPLE_MS', 1500)),
  ffmpegPath: process.env.FFMPEG_PATH || 'ffmpeg',
  // Passage tracking: wait for a vehicle to be absent before allowing a new passage.
  trackExitMs: Math.max(1000, num('TRACK_EXIT_MS', 3500)),
  trackCooldownMs: Math.max(0, num('TRACK_COOLDOWN_MS', 1200)),
  trackMatchThreshold: Math.min(1, Math.max(0.2, num('TRACK_MATCH_THRESHOLD', 0.55))),
  trackMaxActive: Math.max(1, Math.floor(num('TRACK_MAX_ACTIVE', 8))),
  trackConfirmationFrames: Math.max(1, Math.floor(num('TRACK_CONFIRMATION_FRAMES', 1))),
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

function roboflowBaseIssues(): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const inferenceUrl = env.roboflowInferenceUrl.trim();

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

  return issues;
}

function roboflowApiKeyIssue(context: 'vehicle detection' | 'plate workflow OCR'): ConfigIssue | null {
  if (!isPlaceholderApiKey(env.roboflowApiKey)) return null;
  return {
    field: 'ROBOFLOW_API_KEY',
    severity: 'error',
    message: `ROBOFLOW_API_KEY is required for ${context} (Roboflow provider is enabled). Add the real private key to api/.env, or switch that component to a local provider.`,
  };
}

export function roboflowVehicleConfigIssues(): ConfigIssue[] {
  const issues = roboflowBaseIssues();
  const modelId = env.roboflowModelId.trim();
  const version = env.roboflowModelVersion.trim();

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

  const keyIssue = roboflowApiKeyIssue('vehicle detection');
  if (keyIssue) issues.push(keyIssue);
  return issues;
}

export function roboflowWorkflowConfigIssues(): ConfigIssue[] {
  const issues = roboflowBaseIssues();
  if (!env.roboflowWorkspace.trim()) {
    issues.push({ field: 'ROBOFLOW_WORKSPACE', severity: 'error', message: 'ROBOFLOW_WORKSPACE is required when Roboflow plate workflow is enabled.' });
  }
  if (!env.roboflowWorkflowId.trim()) {
    issues.push({ field: 'ROBOFLOW_WORKFLOW_ID', severity: 'error', message: 'ROBOFLOW_WORKFLOW_ID is required when Roboflow plate workflow is enabled.' });
  } else if (/[\s/\\?#]/.test(env.roboflowWorkflowId) || /^https?:\/\//i.test(env.roboflowWorkflowId)) {
    issues.push({ field: 'ROBOFLOW_WORKFLOW_ID', severity: 'error', message: 'ROBOFLOW_WORKFLOW_ID must be the workflow slug only (for example new-workflow), not a URL/path.' });
  }
  const keyIssue = roboflowApiKeyIssue('plate workflow OCR');
  if (keyIssue) issues.push(keyIssue);
  return issues;
}

// Backward-compatible aggregate for callers that still need full Roboflow status.
export function roboflowConfigIssues(): ConfigIssue[] {
  const map = new Map<string, ConfigIssue>();
  for (const issue of [...roboflowVehicleConfigIssues(), ...(env.roboflowLprEnabled ? roboflowWorkflowConfigIssues() : [])]) {
    map.set(`${issue.field}:${issue.message}`, issue);
  }
  return Array.from(map.values());
}

export function roboflowComponentStatus(): {
  vehicleDetection: { provider: AiProviderName; requiresRoboflow: boolean; configured: boolean; issues: ConfigIssue[] };
  plateDetection: { provider: PlateDetectorProvider; requiresRoboflow: boolean; configured: boolean; issues: ConfigIssue[] };
} {
  const vehicleRequiresRoboflow = env.aiProvider === 'roboflow';
  const vehicleIssues = vehicleRequiresRoboflow ? roboflowVehicleConfigIssues() : [];
  const plateRequiresRoboflow = env.plateDetectorProvider === 'roboflow_workflow';
  const plateIssues = plateRequiresRoboflow ? roboflowWorkflowConfigIssues() : [];
  return {
    vehicleDetection: {
      provider: env.aiProvider,
      requiresRoboflow: vehicleRequiresRoboflow,
      configured: vehicleIssues.filter(i => i.severity === 'error').length === 0,
      issues: vehicleIssues,
    },
    plateDetection: {
      provider: env.plateDetectorProvider,
      requiresRoboflow: plateRequiresRoboflow,
      configured: plateIssues.filter(i => i.severity === 'error').length === 0,
      issues: plateIssues,
    },
  };
}

export function assertRoboflowStartupConfig(): void {
  // Do not hard-exit the whole API for Roboflow-only misconfiguration when local components may still work.
  // Roboflow-dependent components fail with clear errors at inference/health time.
  const status = roboflowComponentStatus();
  const lines: string[] = [];

  if (status.vehicleDetection.requiresRoboflow && !status.vehicleDetection.configured) {
    lines.push('Vehicle detection is configured to use Roboflow but is not ready:');
    for (const issue of status.vehicleDetection.issues.filter(i => i.severity === 'error')) lines.push(`  - ${issue.message}`);
  }
  if (status.plateDetection.requiresRoboflow && !status.plateDetection.configured) {
    lines.push('Plate workflow OCR is configured to use Roboflow but is not ready:');
    for (const issue of status.plateDetection.issues.filter(i => i.severity === 'error')) lines.push(`  - ${issue.message}`);
  }

  if (lines.length > 0) {
    console.warn('[gateguard-api] Roboflow configuration issues detected (local components may still work):');
    for (const line of lines) console.warn(`[gateguard-api] ${line}`);
  }
}

// Vehicle classes are read from actual model predictions (RF-DETR). Do not hardcode.
export const SUPPORTED_VEHICLE_CLASSES: readonly string[] = [];
export type SupportedVehicleClass = string;
