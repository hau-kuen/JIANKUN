import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WordTimestamp } from '../types/timeline.js';
import type { TtsProvider, TtsSynthesizeInput, TtsSynthesizeResult } from './types.js';
import { stripWavExtraChunks } from './wavUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_CACHE_DIR = resolve(__dirname, '../../out/audio-cache');

/**
 * 将 16-bit PCM (24kHz mono) 封装为标准 RIFF WAV
 */
export function pcm16ToWav(pcmData: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

/** 从本地 WAV 文件头精确计算音频时长（毫秒），兼容含额外 chunk 的标准 RIFF WAV */
export function readWavDurationMs(wavBuf: Buffer): { durationMs: number; sampleRate: number } {
  if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('无效的 WAV 文件');
  }
  const channels = wavBuf.readUInt16LE(22) || 1;
  const sampleRate = wavBuf.readUInt32LE(24) || 24000;
  const bitsPerSample = wavBuf.readUInt16LE(34) || 16;

  // 扫描找到 'data' subchunk，避免某些 WAV 头包含 LIST/INFO 导致偏移错位
  let dataSize = wavBuf.length - 44;
  let offset = 12;
  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  return {
    durationMs: Math.max(200, Math.round((dataSize / byteRate) * 1000)),
    sampleRate,
  };
}

/**
 * 根据总音频时长与中文断句标点生成词/短语级时间戳，确保 word_anchor 可精准命中
 */
export function buildPhraseTimestamps(text: string, totalDurationMs: number): WordTimestamp[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const rawParts = cleaned
    .split(/(?<=[，。！？；：、,.!?;:])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const parts = rawParts.length > 0 ? rawParts : [cleaned];
  const weights = parts.map((p) => {
    const bodyLen = p.replace(/[，。！？；：、,.!?;:\s]/g, '').length;
    const hasMajorPause = /[。！？!?]$/.test(p) ? 2.2 : /[，；、,;]$/.test(p) ? 1.1 : 0;
    return Math.max(1, bodyLen + hasMajorPause);
  });

  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const result: WordTimestamp[] = [];
  let cursor = 0;

  for (let i = 0; i < parts.length; i++) {
    const startMs = Math.round(cursor);
    const slice = (weights[i] / totalWeight) * totalDurationMs;
    cursor += slice;
    const endMs = i === parts.length - 1 ? totalDurationMs : Math.round(cursor);
    result.push({
      word: parts[i],
      start_ms: startMs,
      end_ms: Math.max(startMs + 80, endMs),
    });
  }

  return result;
}

interface InteractionsTtsResponse {
  steps?: Array<{
    type?: string;
    content?: Array<{
      type?: string;
      data?: string;
      mime_type?: string;
    }>;
  }>;
}

interface GenerateContentTtsResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
      }>;
    };
  }>;
}

/**
 * Gemini 原生 TTS 直连客户端（双协议自适应：Gemini 2.5 Flash TTS + Gemini 3.8 Interactions TTS）
 * - 阿琨默认走 gemini-2.5-flash-preview-tts (Charon) + 英文风格引导，100% 复现低沉松弛台湾/闽南播客男声且绝不朗读设定
 * - 小宁子默认走 gemini-3.8-flash-lite-tts (Fenrir) + v1beta/interactions speech_metadata.style，复现 10 岁台湾腔熊孩子偷笑声线
 * - 任一模型触发 429/503 自动回退候选链，并按内容 SHA-256 缓存本地 WAV 零重复消耗
 */
export class GeminiNativeTts implements TtsProvider {
  private readonly defaultModel: string;
  private readonly defaultCacheDir: string;

  constructor(options?: { model?: string; cacheDir?: string }) {
    this.defaultModel =
      options?.model ?? process.env.GEMINI_TTS_MODEL ?? 'gemini-2.5-flash-preview-tts';
    this.defaultCacheDir = options?.cacheDir ?? DEFAULT_CACHE_DIR;
  }

  public async synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult> {
    const primaryModel = input.model ?? this.defaultModel;
    const cacheDir = input.cacheDir ?? this.defaultCacheDir;
    const style = (input.voiceDirection ?? '').trim();
    const pureText = input.text.trim();

    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          v: 'dual_proto_calibrated_v4',
          model: primaryModel,
          voice: input.voiceName,
          style,
          text: pureText,
        })
      )
      .digest('hex')
      .slice(0, 16);

    const filePath = resolve(cacheDir, `${input.speakerId}_${input.voiceName}_${hash}.wav`);
    await mkdir(cacheDir, { recursive: true });

    // 1. 优先命中本地 WAV 缓存，避免重复扣费
    if (existsSync(filePath)) {
      const wavBuf = await readFile(filePath);
      const { durationMs, sampleRate } = readWavDurationMs(wavBuf);
      return {
        filePath,
        durationMs,
        sampleRate,
        cached: true,
        wordTimestamps: buildPhraseTimestamps(pureText, durationMs),
      };
    }

    const apiKey = input.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('缺少 GEMINI_API_KEY，无法调用 Gemini 原生 TTS');
    }

    // 2. 按模型协议自动路由，并在 429/503 时自动降级
    const modelCandidates = Array.from(
      new Set([primaryModel, 'gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts'])
    );
    let audioDataB64 = '';
    let mimeType = 'audio/wav';
    let lastErr = '';

    for (const model of modelCandidates) {
      const isGemini25 = model.startsWith('gemini-2.5');
      let resp: Response;

      try {
        if (isGemini25) {
          // Gemini 2.5 Flash TTS：明确要求 verbatim 朗读，避免短句/问句触发 400 "Model tried to generate text"
          const promptText = style
            ? `Read the following Chinese transcript aloud verbatim in a ${style}: ${pureText}`
            : `Read the following Chinese transcript aloud verbatim: ${pureText}`;
          resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: AbortSignal.timeout(75_000),
              body: JSON.stringify({
                contents: [{ parts: [{ text: promptText }] }],
                generationConfig: {
                  responseModalities: ['AUDIO'],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: input.voiceName },
                    },
                  },
                },
              }),
            }
          );
        } else {
          // Gemini 3.8 TTS：走 v1beta/interactions + speech_metadata.style 独立注入风格
          const contentItem: Record<string, unknown> = {
            type: 'text',
            text: pureText,
          };
          if (style) {
            contentItem.annotations = [{ type: 'speech_metadata', style }];
          }
          resp = await fetch(
            'https://generativelanguage.googleapis.com/v1beta/interactions',
            {
              method: 'POST',
              headers: {
                'x-goog-api-key': apiKey,
                'Content-Type': 'application/json',
              },
              signal: AbortSignal.timeout(45_000),
              body: JSON.stringify({
                model,
                input: [{ type: 'user_input', content: [contentItem] }],
                response_format: { type: 'audio' },
                generation_config: { speech_config: [{ voice: input.voiceName }] },
              }),
            }
          );
        }
      } catch (err) {
        lastErr = `Gemini TTS (${model}) 请求异常/超时: ${(err as Error).message}`;
        continue;
      }

      if (resp.ok) {
        if (isGemini25) {
          const data = (await resp.json()) as GenerateContentTtsResponse;
          const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
          if (part?.inlineData?.data) {
            audioDataB64 = part.inlineData.data;
            mimeType = part.inlineData.mimeType ?? 'audio/L16;codec=pcm;rate=24000';
            break;
          }
          lastErr = `Gemini 2.5 TTS (${model}) 响应未包含音频数据`;
        } else {
          const data = (await resp.json()) as InteractionsTtsResponse;
          for (const step of data.steps ?? []) {
            const audioPart = step.content?.find((c) => c.type === 'audio' && c.data);
            if (audioPart?.data) {
              audioDataB64 = audioPart.data;
              mimeType = audioPart.mime_type ?? 'audio/wav';
              break;
            }
          }
          if (audioDataB64) break;
          lastErr = `Gemini Interactions TTS (${model}) 响应未包含音频数据`;
        }
        continue;
      }

      const errBody = (await resp.text()).slice(0, 260);
      lastErr = `Gemini TTS (${model}) 请求失败 (${resp.status}): ${errBody}`;
      if (
        resp.status === 429 ||
        resp.status === 503 ||
        resp.status === 404 ||
        (resp.status === 400 && errBody.includes('Model tried to generate text'))
      ) {
        continue;
      }
      throw new Error(lastErr);
    }

    if (!audioDataB64) {
      throw new Error(lastErr || 'Gemini TTS 合成失败');
    }

    const rawBuf = Buffer.from(audioDataB64, 'base64');
    const rateMatch = mimeType.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const wavBuf = mimeType.includes('wav')
      ? stripWavExtraChunks(rawBuf) // Gemini 的 wav 在 data 后带 C2PA chunk，必须剥掉，否则被当 PCM 播成沙沙声
      : pcm16ToWav(rawBuf, sampleRate, 1);
    await writeFile(filePath, wavBuf);

    const { durationMs } = readWavDurationMs(wavBuf);
    return {
      filePath,
      durationMs,
      sampleRate,
      cached: false,
      wordTimestamps: buildPhraseTimestamps(pureText, durationMs),
    };
  }
}
