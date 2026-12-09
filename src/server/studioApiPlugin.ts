import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import type { Plugin } from 'vite';
import {
  directScriptToTimeline,
  generateDialogueDraft,
  generateShowScript,
  testLlmConnection,
  type ShowMode,
  type ShowrunnerProvider,
} from '../pipeline/showrunner.js';
import { voiceAndHydrateTimeline } from '../voice/pipelineVoice.js';

interface ProduceBody {
  topic?: string;
  mode?: ShowMode;
  segmentCount?: number;
  comedyLevel?: 'light' | 'medium' | 'high';
  matchContext?: string;
  sceneContext?: string;
  synthesizeVoice?: boolean;
  polish?: boolean;
  mock?: boolean;
}

interface DraftBody {
  topic?: string;
  mode?: ShowMode;
  segmentCount?: number;
  comedyLevel?: 'light' | 'medium' | 'high';
  matchContext?: string;
  sceneContext?: string;
  polish?: boolean;
  mock?: boolean;
}

interface DirectProduceBody {
  topic?: string;
  title?: string;
  scriptText?: string;
  sceneContext?: string;
  mode?: ShowMode;
  synthesizeVoice?: boolean;
  mock?: boolean;
}

interface SaveConfigBody {
  preset?: string;
  llmKey?: string;
  geminiVoiceKey?: string;
  baseUrl?: string;
  model?: string;
  proxy?: string;
}

interface ProviderPresetDef {
  id: string;
  label: string;
  engine: 'gemini' | 'openai';
  baseUrl: string;
  defaultModel: string;
}

const PROVIDER_PRESETS: readonly ProviderPresetDef[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方（中文写稿推荐）',
    engine: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
  },
  {
    id: 'gemini',
    label: 'Google Gemini（剧本 + 配音一站）',
    engine: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-3.5-flash-lite',
  },
  {
    id: 'qwen',
    label: '通义千问 Qwen（阿里云百炼）',
    engine: 'openai',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
  },
  {
    id: 'openai',
    label: 'OpenAI 官方',
    engine: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
  },
  {
    id: 'kimi',
    label: 'Kimi（月之暗面 Moonshot）',
    engine: 'openai',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-8k',
  },
  {
    id: 'zhipu',
    label: '智谱清言 GLM',
    engine: 'openai',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-plus',
  },
  {
    id: 'ollama',
    label: '本地 Ollama（零费用本机）',
    engine: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容服务商',
    engine: 'openai',
    baseUrl: '',
    defaultModel: '',
  },
];

function maskSecret(val?: string): string {
  const s = (val ?? '').trim();
  if (!s) return '';
  if (s.length <= 8) return '••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

async function readEnvMap(projectRoot: string): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  const envPath = resolve(projectRoot, '.env');
  if (existsSync(envPath)) {
    const raw = await readFile(envPath, 'utf-8');
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq <= 0) continue;
      const k = t.slice(0, eq).trim();
      const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (k) map[k] = v;
    }
  }
  return map;
}

/** 更新 .env 键值（保留原有注释与未改动项）并热同步到当前 process.env */
async function upsertLocalEnv(
  projectRoot: string,
  updates: Record<string, string | undefined>
): Promise<void> {
  const envPath = resolve(projectRoot, '.env');
  const existingLines = existsSync(envPath)
    ? (await readFile(envPath, 'utf-8')).split(/\r?\n/)
    : ['# JIANKUN AI Football Studio 本地配置（勿提交 Git）'];

  const handled = new Set<string>();
  const nextLines = existingLines.map((line) => {
    const t = line.trim();
    if (!t || t.startsWith('#')) return line;
    const eq = t.indexOf('=');
    if (eq <= 0) return line;
    const k = t.slice(0, eq).trim();
    if (k in updates && updates[k] !== undefined) {
      handled.add(k);
      return `${k}=${updates[k]}`;
    }
    return line;
  });

  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined && !handled.has(k)) {
      nextLines.push(`${k}=${v}`);
    }
  }

  await writeFile(envPath, `${nextLines.join('\n').replace(/\n+$/, '')}\n`, 'utf-8');

  // 热更新当前 Node 进程环境变量，无需重启 Vite
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) {
      process.env[k] = v;
    }
  }
}

function detectPresetId(env: Record<string, string>): string {
  const explicit = env.SHOWRUNNER_PRESET || process.env.SHOWRUNNER_PRESET;
  if (explicit && PROVIDER_PRESETS.some((p) => p.id === explicit)) return explicit;

  const provider = env.SHOWRUNNER_PROVIDER || process.env.SHOWRUNNER_PROVIDER || 'auto';
  const baseUrl = (env.OPENAI_BASE_URL || process.env.OPENAI_BASE_URL || '').toLowerCase();
  const hasOpenAi = Boolean(env.OPENAI_API_KEY || process.env.OPENAI_API_KEY);

  if (provider === 'gemini') return 'gemini';
  if (provider === 'openai' || hasOpenAi) {
    if (baseUrl.includes('deepseek')) return 'deepseek';
    if (baseUrl.includes('dashscope')) return 'qwen';
    if (baseUrl.includes('moonshot')) return 'kimi';
    if (baseUrl.includes('bigmodel')) return 'zhipu';
    if (baseUrl.includes('11434') || baseUrl.includes('ollama')) return 'ollama';
    if (baseUrl.includes('api.openai.com')) return 'openai';
    return 'custom';
  }
  return 'gemini';
}

async function getSafeConfigSnapshot(projectRoot: string) {
  const fileEnv = await readEnvMap(projectRoot);
  const pick = (k: string) => fileEnv[k] || process.env[k] || '';

  const geminiKey = pick('GEMINI_API_KEY');
  const openaiKey = pick('OPENAI_API_KEY');
  const presetId = detectPresetId(fileEnv);
  const preset = PROVIDER_PRESETS.find((p) => p.id === presetId) ?? PROVIDER_PRESETS[0];

  const activeEngine: 'gemini' | 'openai' = preset.engine;
  const activeKey = activeEngine === 'gemini' ? geminiKey : openaiKey;
  const baseUrl =
    activeEngine === 'gemini'
      ? preset.baseUrl
      : pick('OPENAI_BASE_URL') || preset.baseUrl;
  const model =
    activeEngine === 'gemini'
      ? pick('SHOWRUNNER_GEMINI_MODEL') || preset.defaultModel
      : pick('SHOWRUNNER_OPENAI_MODEL') || preset.defaultModel;
  const proxy = pick('HTTPS_PROXY') || pick('HTTP_PROXY');

  return {
    preset: presetId,
    presetLabel: preset.label,
    engine: activeEngine,
    baseUrl,
    model,
    proxy,
    hasLlmKey: Boolean(activeKey) || presetId === 'ollama',
    llmKeyMasked: maskSecret(activeKey),
    hasGeminiKey: Boolean(geminiKey),
    geminiKeyMasked: maskSecret(geminiKey),
    hasOpenAiKey: Boolean(openaiKey),
    readyForLiveShowrunner: Boolean(geminiKey) || Boolean(openaiKey) || presetId === 'ollama',
    readyForGeminiTts: Boolean(geminiKey),
    presets: PROVIDER_PRESETS,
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
 * 单命令 `npm run studio` 同时提供 3D 演播台前端、模型 API 设置面板、两步编导/去AI味润色与配音缓存接口
 */
export function studioApiPlugin(projectRoot: string): Plugin {
  const audioCacheDir = resolve(projectRoot, 'out/audio-cache');
  const scriptsOutDir = resolve(projectRoot, 'out/scripts');
  const draftsOutDir = resolve(projectRoot, 'out/drafts');

  return {
    name: 'jiankun-studio-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlStr = req.url ?? '';
        const pathname = urlStr.split('?')[0];

        // 1. 健康与密钥状态检测（绝不返回任何密钥明文）
        if (pathname === '/api/health' && req.method === 'GET') {
          try {
            const cfg = await getSafeConfigSnapshot(projectRoot);
            sendJson(res, 200, {
              ok: true,
              preset: cfg.preset,
              presetLabel: cfg.presetLabel,
              model: cfg.model,
              hasGeminiKey: cfg.hasGeminiKey,
              hasOpenAiKey: cfg.hasOpenAiKey,
              readyForLiveShowrunner: cfg.readyForLiveShowrunner,
              readyForGeminiTts: cfg.readyForGeminiTts,
            });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 1.1 读取脱敏配置给网页「模型与 API 控制面板」
        if (pathname === '/api/config' && req.method === 'GET') {
          try {
            const cfg = await getSafeConfigSnapshot(projectRoot);
            sendJson(res, 200, { ok: true, config: cfg });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 1.2 保存网页「模型与 API 控制面板」设置到本地 .env 并热生效
        if (pathname === '/api/config' && req.method === 'POST') {
          try {
            const body = await readJsonBody<SaveConfigBody>(req);
            const presetId = body.preset?.trim() || 'deepseek';
            const preset =
              PROVIDER_PRESETS.find((p) => p.id === presetId) ?? PROVIDER_PRESETS[0];

            const updates: Record<string, string | undefined> = {
              SHOWRUNNER_PRESET: preset.id,
              SHOWRUNNER_PROVIDER: preset.engine,
            };

            const llmKey = body.llmKey?.trim();
            const geminiVoiceKey = body.geminiVoiceKey?.trim();
            const customModel = body.model?.trim();
            const customBaseUrl = body.baseUrl?.trim();

            if (preset.engine === 'gemini') {
              if (llmKey) updates.GEMINI_API_KEY = llmKey;
              updates.SHOWRUNNER_GEMINI_MODEL = customModel || preset.defaultModel;
            } else {
              if (llmKey) {
                updates.OPENAI_API_KEY = llmKey;
              } else if (preset.id === 'ollama' && !process.env.OPENAI_API_KEY) {
                updates.OPENAI_API_KEY = 'ollama-local';
              }
              updates.OPENAI_BASE_URL = customBaseUrl || preset.baseUrl;
              updates.SHOWRUNNER_OPENAI_MODEL = customModel || preset.defaultModel;
              if (geminiVoiceKey) {
                updates.GEMINI_API_KEY = geminiVoiceKey;
              }
            }

            if (body.proxy !== undefined) {
              const p = body.proxy.trim();
              updates.HTTPS_PROXY = p;
              updates.HTTP_PROXY = p;
              if (p) process.env.NODE_USE_ENV_PROXY = '1';
            }

            await upsertLocalEnv(projectRoot, updates);
            const nextCfg = await getSafeConfigSnapshot(projectRoot);
            sendJson(res, 200, { ok: true, config: nextCfg });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 1.3 一键测试写稿大模型连通性
        if (pathname === '/api/config/test' && req.method === 'POST') {
          try {
            const cfg = await getSafeConfigSnapshot(projectRoot);
            const resTest = await testLlmConnection({
              provider: cfg.engine as ShowrunnerProvider,
              baseUrl: cfg.baseUrl || undefined,
              model: cfg.model || undefined,
            });
            sendJson(res, 200, resTest);
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 2.1 读取最近一次生成的完整带音频成片（便于刷新后直接点「▶ 播演时间轴」零消耗回放）
        if (pathname === '/api/scripts/latest' && req.method === 'GET') {
          try {
            if (!existsSync(scriptsOutDir)) {
              sendJson(res, 200, { ok: true, timeline: null });
              return;
            }
            const { readdir, stat } = await import('node:fs/promises');
            const files = (await readdir(scriptsOutDir)).filter((f) => f.endsWith('.hydrated.json'));
            if (files.length === 0) {
              sendJson(res, 200, { ok: true, timeline: null });
              return;
            }
            const withTime = await Promise.all(
              files.map(async (f) => ({
                f,
                mtime: (await stat(resolve(scriptsOutDir, f))).mtimeMs,
              }))
            );
            withTime.sort((a, b) => b.mtime - a.mtime);
            const latestRaw = await readFile(resolve(scriptsOutDir, withTime[0].f), 'utf-8');
            const timeline = JSON.parse(latestRaw);
            sendJson(res, 200, { ok: true, file: withTime[0].f, timeline });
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

        // 3A. 两步出片第 1 步：纯口播编剧 + 去 AI 味润色（返回可编辑纯台词）
        if (pathname === '/api/script/draft' && req.method === 'POST') {
          try {
            const body = await readJsonBody<DraftBody>(req);
            const topic = (body.topic ?? '').trim();
            if (!topic) {
              sendJson(res, 400, { ok: false, error: '请输入战术选题或比赛题目' });
              return;
            }
            const cfg = await getSafeConfigSnapshot(projectRoot);
            const useMock = body.mock === true || !cfg.readyForLiveShowrunner;

            const draft = await generateDialogueDraft({
              topic,
              mode: body.mode ?? 'jiankun-zhuning-talk',
              segmentCount: body.segmentCount ?? 6,
              comedyLevel: body.comedyLevel ?? 'high',
              matchContext: body.matchContext,
              sceneContext: body.sceneContext,
              polish: body.polish ?? true,
              mock: useMock,
            });
            // 自动留档纯文本草稿到 out/drafts/，防止刷新网页丢失
            await mkdir(draftsOutDir, { recursive: true });
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const draftFile = resolve(draftsOutDir, `draft_${stamp}.txt`);
            await writeFile(
              draftFile,
              `标题：${draft.title}\n选题：${topic}\n\n${draft.scriptText}\n`,
              'utf-8'
            );
            sendJson(res, 200, { ok: true, ...draft, savedDraftPath: draftFile });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 3B. 两步出片第 2 步：锁定用户确认/手改后的纯台词 -> 导播转 3D 运镜 -> 3 并发配音定标
        if (pathname === '/api/script/direct-and-produce' && req.method === 'POST') {
          try {
            const body = await readJsonBody<DirectProduceBody>(req);
            const scriptText = (body.scriptText ?? '').trim();
            if (!scriptText) {
              sendJson(res, 400, { ok: false, error: '请先生成或填写纯口播台词' });
              return;
            }
            const cfg = await getSafeConfigSnapshot(projectRoot);
            const useMock = body.mock === true || !cfg.readyForLiveShowrunner;

            const directed = await directScriptToTimeline({
              topic: (body.topic ?? '').trim() || '足球战术拆解',
              title: body.title,
              scriptText,
              sceneContext: body.sceneContext,
              mode: body.mode ?? 'jiankun-zhuning-talk',
              includeStandardIntro: true,
              mock: useMock,
            });

            const wantRealVoice = Boolean(body.synthesizeVoice) && cfg.hasGeminiKey;
            const voiced = await voiceAndHydrateTimeline(directed.timeline, {
              dryRunEstimate: !wantRealVoice,
              cacheDir: audioCacheDir,
            });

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
              warnings: [...directed.warnings, ...voiced.voiceWarnings],
              providerUsed: directed.providerUsed,
              modelUsed: directed.modelUsed,
              voiceMode: wantRealVoice ? 'gemini-tts' : 'browser-speech-fallback',
              cacheHits: voiced.cacheHits,
              synthesized: voiced.synthesized,
              fallbackCount: voiced.fallbackCount,
              savedPath,
            });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: (err as Error).message });
          }
          return;
        }

        // 3C. 兼容原有「一键出片」接口：真实模式自动升级为两步（先纯编剧去AI味 -> 再导播转运镜）
        if (pathname === '/api/produce' && req.method === 'POST') {
          try {
            const body = await readJsonBody<ProduceBody>(req);
            const topic = (body.topic ?? '').trim();
            if (!topic) {
              sendJson(res, 400, { ok: false, error: '请输入战术主题或比赛题目' });
              return;
            }

            const cfg = await getSafeConfigSnapshot(projectRoot);
            const useMock = body.mock === true || !cfg.readyForLiveShowrunner;

            let draftRes;
            let scriptText = '';
            if (useMock) {
              draftRes = await generateShowScript({
                topic,
                mode: body.mode ?? 'jiankun-zhuning-talk',
                segmentCount: body.segmentCount ?? 8,
                comedyLevel: body.comedyLevel ?? 'high',
                matchContext: body.matchContext,
                includeStandardIntro: true,
                mock: true,
              });
            } else {
              const dialogueDraft = await generateDialogueDraft({
                topic,
                mode: body.mode ?? 'jiankun-zhuning-talk',
                segmentCount: body.segmentCount ?? 6,
                comedyLevel: body.comedyLevel ?? 'high',
                matchContext: body.matchContext,
                sceneContext: body.sceneContext,
                polish: body.polish ?? true,
              });
              scriptText = dialogueDraft.scriptText;
              draftRes = await directScriptToTimeline({
                topic,
                title: dialogueDraft.title,
                scriptText: dialogueDraft.scriptText,
                sceneContext: body.sceneContext,
                mode: body.mode ?? 'jiankun-zhuning-talk',
                includeStandardIntro: true,
              });
            }

            const wantRealVoice = Boolean(body.synthesizeVoice) && cfg.hasGeminiKey;
            const voiced = await voiceAndHydrateTimeline(draftRes.timeline, {
              dryRunEstimate: !wantRealVoice,
              cacheDir: audioCacheDir,
            });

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
              scriptText,
              warnings: [...draftRes.warnings, ...voiced.voiceWarnings],
              providerUsed: draftRes.providerUsed,
              modelUsed: draftRes.modelUsed,
              voiceMode: wantRealVoice ? 'gemini-tts' : 'browser-speech-fallback',
              cacheHits: voiced.cacheHits,
              synthesized: voiced.synthesized,
              fallbackCount: voiced.fallbackCount,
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
