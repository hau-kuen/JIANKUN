import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { generateShowScript, type ShowMode } from '../pipeline/showrunner.js';
import { voiceAndHydrateTimeline } from '../voice/pipelineVoice.js';

interface ProduceBody {
  topic?: string;
  mode?: ShowMode;
  segmentCount?: number;
  comedyLevel?: 'light' | 'medium' | 'high';
  matchContext?: string;
  synthesizeVoice?: boolean;
  mock?: boolean;
}

async function readLocalEnvFlags(projectRoot: string): Promise<{
  hasGeminiKey: boolean;
  hasOpenAiKey: boolean;
}> {
  const envPath = resolve(projectRoot, '.env');
  let fileGemini = false;
  let fileOpenAi = false;

  if (existsSync(envPath)) {
    const raw = await readFile(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq <= 0) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (k === 'GEMINI_API_KEY' && v) fileGemini = true;
      if (k === 'OPENAI_API_KEY' && v) fileOpenAi = true;
    }
  }

  return {
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) || fileGemini,
    hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY) || fileOpenAi,
  };
}

function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8').trim();
        resolveBody((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

/**
 * Vite 本地演播台后端插件：
 * 单命令 `npm run studio` 同时提供 3D 演播台前端与本地生剧本/配音缓存/WAV 音频流接口
 */
export function studioApiPlugin(projectRoot: string): Plugin {
  const audioCacheDir = resolve(projectRoot, 'out/audio-cache');
  const scriptsOutDir = resolve(projectRoot, 'out/scripts');

  return {
    name: 'jiankun-studio-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlStr = req.url ?? '';
        const pathname = urlStr.split('?')[0];

        // 1. 健康与密钥状态检测（绝不返回任何密钥明文）
        if (pathname === '/api/health' && req.method === 'GET') {
          try {
            const flags = await readLocalEnvFlags(projectRoot);
            sendJson(res, 200, {
              ok: true,
              ...flags,
              readyForLiveShowrunner: flags.hasGeminiKey || flags.hasOpenAiKey,
              readyForGeminiTts: flags.hasGeminiKey,
            });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 2. 安全提供 out/audio-cache/ 下的 .wav 音频流给演播台播放器
        if (pathname.startsWith('/api/audio/') && req.method === 'GET') {
          const filename = decodeURIComponent(pathname.slice('/api/audio/'.length));
          if (!/^[A-Za-z0-9_.-]+\.wav$/.test(filename)) {
            sendJson(res, 400, { ok: false, error: '非法音频文件名' });
            return;
          }
          const fullPath = resolve(audioCacheDir, filename);
          if (!existsSync(fullPath)) {
            sendJson(res, 404, { ok: false, error: '音频缓存文件不存在' });
            return;
          }
          const buf = await readFile(fullPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'audio/wav');
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.end(buf);
          return;
        }

        // 3. 一键出片接口：题目 -> 总编导生成剧本 -> Gemini TTS 缓存定标/估算水合 -> 返回可直接播演的时间轴
        if (pathname === '/api/produce' && req.method === 'POST') {
          try {
            const body = await readJsonBody<ProduceBody>(req);
            const topic = (body.topic ?? '').trim();
            if (!topic) {
              sendJson(res, 400, { ok: false, error: '请输入战术主题或比赛题目' });
              return;
            }

            const flags = await readLocalEnvFlags(projectRoot);
            const useMock =
              body.mock === true || (!flags.hasGeminiKey && !flags.hasOpenAiKey);

            const draftRes = await generateShowScript({
              topic,
              mode: body.mode ?? 'jiankun-zhuning-talk',
              segmentCount: body.segmentCount ?? 8,
              comedyLevel: body.comedyLevel ?? 'high',
              matchContext: body.matchContext,
              includeStandardIntro: true,
              mock: useMock,
            });

            const wantRealVoice = Boolean(body.synthesizeVoice) && !useMock && flags.hasGeminiKey;
            const voiced = await voiceAndHydrateTimeline(draftRes.timeline, {
              dryRunEstimate: !wantRealVoice,
              cacheDir: audioCacheDir,
            });

            // 将本地 WAV 路径映射为前端可直接播放的 /api/audio/<filename> URL
            for (const seg of voiced.timeline.segments) {
              if (seg.audio.file_path) {
                seg.audio.file_path = `/api/audio/${encodeURIComponent(basename(seg.audio.file_path))}`;
              }
            }

            await mkdir(scriptsOutDir, { recursive: true });
            const savedPath = resolve(scriptsOutDir, `${voiced.timeline.project_id}.hydrated.json`);
            await writeFile(savedPath, JSON.stringify(voiced.timeline, null, 2), 'utf-8');

            sendJson(res, 200, {
              ok: true,
              timeline: voiced.timeline,
              warnings: draftRes.warnings,
              providerUsed: draftRes.providerUsed,
              modelUsed: draftRes.modelUsed,
              voiceMode: wantRealVoice ? 'gemini-tts' : 'browser-speech-fallback',
              cacheHits: voiced.cacheHits,
              synthesized: voiced.synthesized,
              savedPath,
            });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        next();
      });
    },
  };
}
