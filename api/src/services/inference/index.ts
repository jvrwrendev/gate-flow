import { env } from '../../config/env.ts';
import type { InferenceProvider } from './types.ts';
import { RoboflowHostedProvider } from './RoboflowHostedProvider.ts';
import { LocalYoloProvider } from './LocalYoloProvider.ts';

export function getInferenceProvider(): InferenceProvider {
  if (env.aiProvider === 'local_yolo') return new LocalYoloProvider();
  return new RoboflowHostedProvider();
}
