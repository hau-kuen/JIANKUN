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
): Promise<{
  timeline: MasterTimeline;
  cacheHits: number;
  synthesized: number;
  fallbackCount: number;
  voiceWarnings: string[];
}> {
  const timeline: MasterTimeline = JSON.parse(JSON.stringify(draft));
  const cast: Record<string, CastProfile> = options.castProfiles ?? (await loadCastProfiles());
  const tts = options.provider ?? new GeminiNativeTts({ cacheDir: options.cacheDir });

  let cacheHits = 0;
  let synthesized = 0;
  let fallbackCount = 0;
  const voiceWarnings: string[] = [];

  const processSegment = async (seg: MasterTimeline['segments'][number]) => {
    const profile = cast[seg.dialogue.speaker_id];
    const voiceName =
      profile?.tts.voice_name ?? (seg.dialogue.speaker_id === 'zhuning' ? 'Fenrir' : 'Charon');
    const voiceDirection = profile?.tts.voice_direction;

    const applyEstimateFallback = () => {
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
    };

    if (options.dryRunEstimate) {
      applyEstimateFallback();
      return;
    }

    try {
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
    } catch (err) {
      // 免费层遇 429/超时自动优雅降级为估算时长 + 浏览器兜底朗读，保留已成功合成的真声段
      fallbackCount++;
      voiceWarnings.push(`[${seg.segment_id}] TTS 降级: ${(err as Error).message.slice(0, 140)}`);
      applyEstimateFallback();
    }
  };

  // 使用 3 路并发池加速整期合成（阿琨 2.5 与小宁子 3.8-lite 走独立模型配额，互不阻塞）
  const concurrency = options.dryRunEstimate ? timeline.segments.length : 3;
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, timeline.segments.length) }, async () => {
    while (cursor < timeline.segments.length) {
      const idx = cursor++;
      await processSegment(timeline.segments[idx]);
    }
  });
  await Promise.all(workers);

  const hydrated = hydrateTimeline(timeline);
  return { timeline: hydrated, cacheHits, synthesized, fallbackCount, voiceWarnings };
}
