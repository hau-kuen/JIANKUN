import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WordTimestamp } from '../types/timeline.js';
import type { TtsProvider, TtsSynthesizeInput, TtsSynthesizeResult } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_CACHE_DIR = resolve(__dirname, '../../out/audio-cache');

/**
 * 将 Gemini TTS 返回的 16-bit PCM (24kHz mono) 封装为标准 RIFF WAV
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
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcmData.length, 40);

  return Buffer.concat([header, pcmData]);
}

/** 从本地 WAV 文件头精确计算音频时长（毫秒） */
export function readWavDurationMs(wavBuf: Buffer): { durationMs: number; sampleRate: number } {
  if (wavBuf.length < 44 || wavBuf.toString('ascii', 0, 4) !== 'RIFF') {
    throw new Error('无效的 WAV 文件');
  }
  const channels = wavBuf.readUInt16LE(22) || 1;
  const sampleRate = wavBuf.readUInt32LE(24) || 24000;
  const bitsPerSample = wavBuf.readUInt16LE(34) || 16;
  const dataSize = wavBuf.readUInt32LE(40);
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

  // 按中文标点切分语义短句，保留连续内容以便 includes(match_text) 精确命中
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

/**
 * Gemini 原生 TTS 直连客户端（gemini-3.8-flash-tts）
 * 自带基于内容 SHA-256 的本地 WAV 磁盘缓存，重复调试画面/运镜零重复消耗 Token
 */
export class GeminiNativeTts implements TtsProvider {
  private readonly defaultModel: string;
  private readonly defaultCacheDir: string;

  constructor(options?: { model?: string; cacheDir?: string }) {
    this.defaultModel =
      options?.model ?? process.env.GEMINI_TTS_MODEL ?? 'gemini-3.8-flash-tts';
    this.defaultCacheDir = options?.cacheDir ?? DEFAULT_CACHE_DIR;
  }

  public async synthesize(input: TtsSynthesizeInput): Promise<TtsSynthesizeResult> {
    const model = input.model ?? this.defaultModel;
    const cacheDir = input.cacheDir ?? this.defaultCacheDir;
    const direction = input.voiceDirection ?? '';

    const hash = createHash('sha256')
      .update(JSON.stringify({ model, voice: input.voiceName, direction, text: input.text }))
      .digest('hex')
      .slice(0, 16);

    const filePath = resolve(cacheDir, `${input.speakerId}_${input.voiceName}_${hash}.wav`);
    await mkdir(cacheDir, { recursive: true });

    // 1. 优先命中本地音频缓存，避免重复消耗 Token
    if (existsSync(filePath)) {
      const wavBuf = await readFile(filePath);
      const { durationMs, sampleRate } = readWavDurationMs(wavBuf);
      return {
        filePath,
        durationMs,
        sampleRate,
        cached: true,
        wordTimestamps: buildPhraseTimestamps(input.text, durationMs),
      };
    }

    const apiKey = input.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('缺少 GEMINI_API_KEY，无法调用 Gemini 原生 TTS');
    }

    // 2. 构造带表演指导的口播文本，直连 Gemini TTS REST API
    const promptText = direction
      ? `请严格用以下表演风格自然朗读冒号后的中文口播内容（不要读出风格说明）：\n风格：${direction}\n内容：${input.text}`
      : input.text;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    let resp: Response | null = null;
    let lastErr = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: input.voiceName,
                },
              },
            },
          },
        }),
      });
      if (resp.ok) break;
      lastErr = `Gemini TTS (${model}) 请求失败 (${resp.status}): ${(await resp.text()).slice(0, 320)}`;
      if ((resp.status === 503 || resp.status === 429) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw new Error(lastErr);
    }

    if (!resp || !resp.ok) {
      throw new Error(lastErr || 'Gemini TTS 请求失败');
    }

    const data = (await resp.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
    };

    const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      throw new Error('Gemini TTS 响应中未包含音频数据');
    }

    const rawBuf = Buffer.from(inline.data, 'base64');
    const mime = inline.mimeType ?? 'audio/L16;codec=pcm;rate=24000';
    const rateMatch = mime.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;

    const wavBuf = mime.includes('wav') ? rawBuf : pcm16ToWav(rawBuf, sampleRate, 1);
    await writeFile(filePath, wavBuf);

    const { durationMs } = readWavDurationMs(wavBuf);
    return {
      filePath,
      durationMs,
      sampleRate,
      cached: false,
      wordTimestamps: buildPhraseTimestamps(input.text, durationMs),
    };
  }
}
