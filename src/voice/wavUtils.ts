/**
 * WAV 工具：正确解析带附加 chunk（如 Gemini 返回的 C2PA 元数据）的 RIFF WAV。
 *
 * 背景：Gemini TTS 返回的 wav 在 data chunk 之后还带 7708 字节 C2PA chunk。
 * 任何按「头固定 44 字节、余下全是 PCM」的假设都会把元数据当音频播出来 → 沙沙声。
 */
import { readFileSync } from 'node:fs';

export interface ParsedWav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataOffset: number;
  dataSize: number;
  pcm: Buffer;
}

export function parseWav(buf: Buffer): ParsedWav {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('无效 WAV：缺少 RIFF/WAVE 标识');
  }
  let channels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(body + 2) || 1;
      sampleRate = buf.readUInt32LE(body + 4) || 24000;
      bitsPerSample = buf.readUInt16LE(body + 14) || 16;
    } else if (id === 'data') {
      dataOffset = body;
      dataSize = Math.min(size, buf.length - body);
      break;
    }
    off = body + size + (size % 2);
  }

  if (dataOffset < 0) throw new Error('无效 WAV：缺少 data chunk');
  return {
    sampleRate,
    channels,
    bitsPerSample,
    dataOffset,
    dataSize,
    pcm: buf.subarray(dataOffset, dataOffset + dataSize),
  };
}

/** 生成标准 44 字节头的 WAV */
export function buildWav16(pcm: Buffer, sampleRate = 24000, channels = 1): Buffer {
  const blockAlign = channels * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/** 去掉 C2PA / LIST 等附加 chunk，只保留 fmt + data（PCM 内容一字不改） */
export function stripWavExtraChunks(buf: Buffer): Buffer {
  const parsed = parseWav(buf);
  const pcmLength = parsed.dataSize - (parsed.dataSize % 2); // 保证 16-bit 样本对齐
  return buildWav16(parsed.pcm.subarray(0, pcmLength), parsed.sampleRate, parsed.channels);
}

export interface StitchClip {
  path: string;
  startMs: number;
}

export interface StitchOptions {
  /** 总时长（毫秒），超出部分丢弃、不足部分补静音 */
  totalMs: number;
  /** 每段首尾淡入淡出毫秒数，默认 6ms，消除拼接 click */
  fadeMs?: number;
  /** 峰值归一目标（dBFS），默认 -1.5dB；设为 false 跳过归一 */
  normalizePeakDb?: number | false;
}

/**
 * 按绝对时间轴把多段 WAV 拼成一条完整音轨（只用各段的 data chunk，忽略 C2PA 等元数据）。
 * 每段做短淡入淡出，最后按峰值归一，保证不削波。
 */
export function stitchWavSegments(
  clips: StitchClip[],
  options: StitchOptions
): { buffer: Buffer; sampleRate: number; peakDb: number } {
  if (!clips.length) throw new Error('stitchWavSegments: 没有音频片段');

  const first = parseWav(readFileSync(clips[0].path));
  const { sampleRate, channels } = first;
  if (channels !== 1) throw new Error(`暂只支持单声道拼接（收到 ${channels} 声道）`);

  const totalSamples = Math.ceil((options.totalMs / 1000) * sampleRate);
  const out = new Int16Array(totalSamples);
  const fadeSamples = Math.max(1, Math.round(((options.fadeMs ?? 6) / 1000) * sampleRate));

  for (const clip of clips) {
    const parsed = parseWav(readFileSync(clip.path));
    if (parsed.sampleRate !== sampleRate) {
      throw new Error(`${clip.path} 采样率 ${parsed.sampleRate} 与首段 ${sampleRate} 不一致`);
    }
    const sampleCount = Math.floor(parsed.dataSize / 2);
    const src = new Int16Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) src[i] = parsed.pcm.readInt16LE(i * 2);

    for (let i = 0; i < Math.min(fadeSamples, sampleCount); i++) {
      src[i] = Math.round(src[i] * (i / fadeSamples));
      const tail = sampleCount - 1 - i;
      src[tail] = Math.round(src[tail] * (i / fadeSamples));
    }

    const startSample = Math.round((clip.startMs / 1000) * sampleRate);
    for (let i = 0; i < sampleCount; i++) {
      const idx = startSample + i;
      if (idx < 0) continue;
      if (idx >= totalSamples) break;
      out[idx] = src[i];
    }
  }

  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    const abs = Math.abs(out[i]);
    if (abs > peak) peak = abs;
  }
  const peakDb = peak === 0 ? -Infinity : 20 * Math.log10(peak / 32768);
  const target = options.normalizePeakDb ?? -1.5;
  if (target !== false && peak > 0) {
    const gain = Math.min(4, 32768 * Math.pow(10, target / 20) / peak);
    if (gain < 1 || gain > 1) {
      for (let i = 0; i < out.length; i++) out[i] = Math.round(out[i] * gain);
    }
  }

  return {
    buffer: buildWav16(Buffer.from(out.buffer, out.byteOffset, out.byteLength), sampleRate, 1),
    sampleRate,
    peakDb,
  };
}
