import type { WordTimestamp } from '../types/timeline.js';

export interface TtsSynthesizeInput {
  speakerId: string;
  text: string;
  voiceName: string;
  voiceDirection?: string;
  emotion?: string;
  model?: string;
  apiKey?: string;
  cacheDir?: string;
}

export interface TtsSynthesizeResult {
  filePath: string;
  durationMs: number;
  sampleRate: number;
  cached: boolean;
  wordTimestamps: WordTimestamp[];
}

export interface TtsProvider {
  synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult>;
}
