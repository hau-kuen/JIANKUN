import { hydrateTimeline } from '../pipeline/hydrator.js';
import { loadCastProfiles, type CastProfile } from '../pipeline/showrunner.js';
import type { MasterTimeline } from '../types/timeline.js';
import { buildPhraseTimestamps, GeminiNativeTts } from './geminiTts.js';
import type { TtsProvider } from './types.js';

export interface VoicePipelineOptions {
  /** 设为 true 时不调网络 TTS，按语速估算时长并生成词级时间戳（供离线演播台预演） */
  dryRunEstimate?: boolean;
  provider?: TtsProvider;
  cacheDir?: string;
  apiKey?: string;
  castProfiles?: Record<string, CastProfile>;
}

/**
 * 阶段 2 完整封装：
 * 接收总编导产出的 MasterTimeline 草案 -> 为每段合成（或缓存复用）音频 -> 自动回填并水合全剧绝对毫秒时间轴
 */
export async function voiceAndHydrateTimeline(
  draft: MasterTimeline,
  options: VoicePipelineOptions = {}
): Promise<{ timeline: MasterTimeline; cacheHits: number; synthesized: number }> {
  const timeline: MasterTimeline = JSON.parse(JSON.stringify(draft));
  const cast: Record<string, CastProfile> = options.castProfiles ?? (await loadCastProfiles());
  const tts = options.provider ?? new GeminiNativeTts({ cacheDir: options.cacheDir });

  let cacheHits = 0;
  let synthesized = 0;

  for (const seg of timeline.segments) {
    const profile = cast[seg.dialogue.speaker_id];
    const voiceName =
      profile?.tts.voice_name ?? (seg.dialogue.speaker_id === 'zhuning' ? 'Fenrir' : 'Charon');
    const voiceDirection = profile?.tts.voice_direction;

    if (options.dryRunEstimate) {
      // 中文口播约 4.2 字/秒，加上标点停顿估算合理时长
      const charCount = seg.dialogue.text.replace(/\s+/g, '').length;
      const estimatedMs = Math.max(1600, Math.round((charCount / 4.2) * 1000));
      seg.audio = {
        status: 'resolved',
        file_path: undefined,
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: estimatedMs,
        word_timestamps: buildPhraseTimestamps(seg.dialogue.text, estimatedMs),
      };
      continue;
    }

    const res = await tts.synthesize({
      speakerId: seg.dialogue.speaker_id,
      text: seg.dialogue.text,
      voiceName,
      voiceDirection,
      emotion: seg.dialogue.emotion,
      model: profile?.tts.model,
      apiKey: options.apiKey,
      cacheDir: options.cacheDir,
    });

    if (res.cached) cacheHits++;
    else synthesized++;

    seg.audio = {
      status: 'resolved',
      file_path: res.filePath,
      abs_start_ms: null,
      abs_end_ms: null,
      duration_ms: res.durationMs,
      word_timestamps: res.wordTimestamps,
    };
  }

  const hydrated = hydrateTimeline(timeline);
  return { timeline: hydrated, cacheHits, synthesized };
}
