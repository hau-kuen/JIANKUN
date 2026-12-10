import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type {
  CameraPreset,
  LayoutMode,
  MasterTimeline,
  TacticsCue,
} from '../types/timeline.js';
import type { ZoneId } from '../director/tacticalMapper.js';

// ==========================================
// 1. 人设配置与请求类型定义
// ==========================================

export type ShowMode = 'jiankun-zhuning-talk' | 'jiankun' | 'zhuning';
export type ShowrunnerProvider = 'auto' | 'gemini' | 'openai';

export interface CastProfile {
  speaker_id: string;
  real_name?: string;
  display_name: string;
  role: 'host' | 'guest';
  relationship?: string;
  intro_line?: string;
  solo_intro_line?: string;
  personality: string;
  accent_and_region: {
    accent: string;
    terminology_region: string;
  };
  speaking_style: {
    pace: string;
    sentence_length: string;
    catchphrases: string[];
    narrative_rules: string[];
  };
  few_shot_sample: string;
  tts: {
    provider: string;
    model: string;
    voice_name: string;
    alternative_voices?: string[];
    voice_direction: string;
    default_emotion: string;
  };
}

export interface ShowrunnerRequest {
  /** 战术主题或比赛复盘题目 */
  topic: string;
  /** 节目模式：默认父子双人搞笑科普 */
  mode?: ShowMode;
  /** 期望分镜段落数（建议 6~12，默认 8） */
  segmentCount?: number;
  /** 可选：真实比赛战报/比分/球员名单（不传则严禁模型编造实时比分） */
  matchContext?: string;
  /** 搞笑互动密度 */
  comedyLevel?: 'light' | 'medium' | 'high';
  /** 节目视频分辨率（默认 1920x1080@60） */
  resolution?: { width: number; height: number; fps: number };
  /** 大模型提供方：auto 优先检测 GEMINI_API_KEY，其次 OPENAI_API_KEY */
  provider?: ShowrunnerProvider;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  /** 自定义人设文件路径 */
  castPaths?: {
    jiankun?: string;
    zhuning?: string;
  };
  /** 离线 Mock 模式：不调外部 API，直接生成一份高质量父子搞笑互动协议样例 */
  mock?: boolean;
  /** 是否在每期开头自动前置固定片头（默认 true；固定台词可永久复用本地 TTS 缓存） */
  includeStandardIntro?: boolean;
}

export interface ShowrunnerResult {
  timeline: MasterTimeline;
  warnings: string[];
  providerUsed: 'gemini' | 'openai' | 'mock';
  modelUsed: string;
}

export interface DialogueLine {
  speaker_id: 'jiankun' | 'zhuning';
  text: string;
}

export interface DialogueDraftRequest {
  topic: string;
  mode?: ShowMode;
  segmentCount?: number;
  matchContext?: string;
  /** 当前 3D 球场真实两队颜色、进攻方向与球员名单描述（防止写稿/导播搞错队伍） */
  sceneContext?: string;
  comedyLevel?: 'light' | 'medium' | 'high';
  /** 是否执行第二道「去 AI 味口语润色」（默认 true） */
  polish?: boolean;
  provider?: ShowrunnerProvider;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  castPaths?: { jiankun?: string; zhuning?: string };
  mock?: boolean;
}

export interface DialogueDraftResult {
  title: string;
  lines: DialogueLine[];
  scriptText: string;
  polished: boolean;
  providerUsed: 'gemini' | 'openai' | 'mock';
  modelUsed: string;
}

export interface DirectFromScriptRequest {
  topic: string;
  title?: string;
  scriptText: string;
  /** 当前 3D 球场真实两队颜色、进攻方向与球员名单描述 */
  sceneContext?: string;
  mode?: ShowMode;
  resolution?: { width: number; height: number; fps: number };
  includeStandardIntro?: boolean;
  provider?: ShowrunnerProvider;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  castPaths?: { jiankun?: string; zhuning?: string };
  mock?: boolean;
}

// ==========================================
// 2. 导播台工具清单与 20 区语义坐标系规范
// ==========================================

export const VALID_ZONES: readonly ZoneId[] = [
  'Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7', 'Z8', 'Z9', 'Z10',
  'Z11', 'Z12', 'Z13', 'Z14', 'Z15', 'Z16', 'Z17', 'Z18', 'Z19', 'Z20',
  'BUILD_LW', 'BUILD_LHS', 'BUILD_CEN', 'BUILD_RHS', 'BUILD_RW',
  'MID_DEF_LW', 'MID_DEF_LHS', 'MID_DEF_CEN', 'MID_DEF_RHS', 'MID_DEF_RW',
  'MID_ATT_LW', 'MID_ATT_LHS', 'MID_ATT_CEN', 'MID_ATT_RHS', 'MID_ATT_RW',
  'ATT_LW', 'ATT_LHS', 'ATT_CEN', 'ATT_RHS', 'ATT_RW',
  'OWN_BOX', 'OPP_BOX', 'OWN_SIX_YARD', 'OPP_SIX_YARD',
  'ZONE_14', 'BYLINE_LEFT', 'BYLINE_RIGHT', 'CENTER_CIRCLE',
] as const;

export const VALID_CAMERA_PRESETS: readonly CameraPreset[] = [
  'top_down_2d',
  'broadcast_main',
  'behind_goal_high',
  'player_vision_ots',
  'tactical_orbit',
] as const;

export const VALID_LAYOUT_MODES: readonly LayoutMode[] = [
  'dual_studio',
  'tactics_full',
  'tactics_main_with_pip',
  'broll_full',
] as const;

export const DIRECTOR_TOOL_SPEC = [
  {
    action: 'set_camera',
    description: '切换 3D 战术演播台机位，避免画面静止呆板',
    params_schema: {
      preset: 'top_down_2d | broadcast_main | behind_goal_high | player_vision_ots | tactical_orbit',
      target_zone: '合法 20 区或地标 ZoneId',
      duration_ms: '运镜过渡毫秒数（800~2200）',
    },
  },
  {
    action: 'set_formation',
    description: '初始化主客队阵型站位',
    params_schema: {
      team: 'home | away',
      formation: '如 4-3-3 | 3-2-5 | 4-4-2 | 4-2-3-1',
    },
  },
  {
    action: 'move_player',
    description: '移动单名球员至目标语义区，并可选触发电影级明暗聚焦（无黄圈）',
    params_schema: {
      player_id: '如 HOME_LB / HOME_AM / HOME_CF / AWAY_CB1',
      team: 'home | away',
      target_zone: '合法 ZoneId',
      sub_align: 'center | forward | back | wide | inside',
      duration_ms: '800~1600',
      focus_players: '可选：字符串数组，高亮焦点球员，其余自动压暗至 ~22%',
    },
  },
  {
    action: 'batch_move_players',
    description: '同时调度多名球员联动跑位（底层自动防重叠）',
    params_schema: {
      duration_ms: '900~1800',
      intents: '[{ player_id, team, target_zone, sub_align?, perspective?: "team_relative" }]',
      focus_players: '可选：字符串数组，聚焦高亮球员 ID',
    },
  },
  {
    action: 'pass_ball',
    description: '控制 3D 足球沿地面平滑传球至目标球员或语义区',
    params_schema: {
      to_player_id: '优先使用目标球员 ID（如 AWAY_AM / AWAY_LW）',
      team: 'home | away（当使用 target_zone 时指定视角）',
      target_zone: '可选目标 ZoneId',
      duration_ms: '600~1200',
    },
  },
  {
    action: 'draw_arrow',
    description: '在草坪贴地绘制传球脉冲线（dashed:false）或无球跑位虚线（dashed:true）',
    params_schema: {
      from_player_id: '优先使用起点球员 ID（如 AWAY_LW），箭随人动最精准',
      to_player_id: '优先使用终点球员 ID（如 AWAY_AM / AWAY_RW）',
      team: 'home | away（当使用 from_zone/to_zone 时指定视角）',
      from_zone: '可选起点 ZoneId',
      to_zone: '可选终点 ZoneId',
      color: '十六进制颜色（红衣主队 #f43f5e / 蓝衣客队曼城 #38bdf8 / 警示或转移 #fbbf24）',
      dashed: 'boolean',
    },
  },
  {
    action: 'highlight_zone',
    description: '柔和点亮瓜迪奥拉 20 区指定编号（每次限 1~4 个关键格，严禁全亮）',
    params_schema: {
      clear: 'boolean（是否先清空旧高亮）',
      zone_keys: '字符串编号数组，如蓝衣攻左半场半空间用 ["6", "8"]、弧顶用 ["7"]、右半场用 ["13", "14", "15"]',
    },
  },
  {
    action: 'clear_annotations',
    description: '清空草坪标注、高亮与聚焦压暗，恢复清爽画面',
    params_schema: {},
  },
] as const;

// ==========================================
// 3. Zod 协议强校验 Schema
// ==========================================

const CueTriggerSchema = z.object({
  type: z.enum(['word_anchor', 'seg_start', 'seg_ratio']),
  match_text: z.string().optional(),
  ratio: z.number().min(0).max(1).optional(),
  offset_ms: z.number().int().optional(),
  resolved_abs_ms: z.null().default(null),
});

const TacticsCueSchema = z.object({
  cue_id: z.string().min(1),
  trigger: CueTriggerSchema,
  action: z.enum([
    'set_formation',
    'move_player',
    'batch_move_players',
    'pass_ball',
    'draw_arrow',
    'highlight_zone',
    'set_camera',
    'clear_annotations',
  ]),
  params: z.record(z.unknown()),
});

const BrollCueSchema = z.object({
  cue_id: z.string().min(1),
  trigger: CueTriggerSchema,
  duration_ms: z.number().int().positive().default(3000),
  display_mode: z.enum(['pip_top_right', 'full_screen']).default('pip_top_right'),
  search_intent: z.object({
    query: z.string().min(1),
    media_type: z.enum(['image', 'video', 'image_or_video']).default('image'),
    avoid_watermark: z.boolean().default(true),
  }),
  resolved_asset: z
    .object({
      status: z.enum(['pending', 'ready', 'failed']).default('pending'),
      file_path: z.string().optional(),
      clip_in_ms: z.number().optional(),
      clip_out_ms: z.number().optional(),
      motion_effect: z.enum(['none', 'ken_burns_zoom_in', 'ken_burns_pan']).optional(),
    })
    .default({ status: 'pending' }),
});

const SegmentSchema = z.object({
  segment_id: z.string().min(1),
  dialogue: z.object({
    speaker_id: z.string().min(1),
    text: z.string().min(1),
    emotion: z.string().default('engaged'),
    pause_after_ms: z.number().int().min(0).max(3000).default(300),
  }),
  audio: z
    .object({
      status: z.enum(['pending', 'resolved']).default('pending'),
      file_path: z.string().optional(),
      abs_start_ms: z.number().nullable().default(null),
      abs_end_ms: z.number().nullable().default(null),
      duration_ms: z.number().nullable().default(null),
      word_timestamps: z
        .array(
          z.object({
            word: z.string(),
            start_ms: z.number(),
            end_ms: z.number(),
          })
        )
        .default([]),
    })
    .default({
      status: 'pending',
      abs_start_ms: null,
      abs_end_ms: null,
      duration_ms: null,
      word_timestamps: [],
    }),
  layout: z
    .object({
      mode: z.enum(['dual_studio', 'tactics_full', 'tactics_main_with_pip', 'broll_full']),
    })
    .default({ mode: 'tactics_full' }),
  tactics_cues: z.array(TacticsCueSchema).default([]),
  broll_cues: z.array(BrollCueSchema).default([]),
});

export const MasterTimelineDraftSchema = z.object({
  schema_version: z.literal('1.0.0').default('1.0.0'),
  project_id: z.string().min(1),
  meta: z.object({
    title: z.string().min(1),
    resolution: z
      .object({
        width: z.number().int().positive().default(1920),
        height: z.number().int().positive().default(1080),
        fps: z.number().int().positive().default(60),
      })
      .default({ width: 1920, height: 1080, fps: 60 }),
    cast: z.record(z.string()).default({
      jiankun: 'config/cast/jiankun.json',
      zhuning: 'config/cast/zhuning.json',
    }),
  }),
  segments: z.array(SegmentSchema).min(1),
});

// ==========================================
// 4. 加载人设 & 构造总编导 System / User Prompt
// ==========================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = resolve(__dirname, '../..');

export async function loadCastProfiles(customPaths?: {
  jiankun?: string;
  zhuning?: string;
}): Promise<{ jiankun: CastProfile; zhuning: CastProfile }> {
  const jkPath = customPaths?.jiankun ?? resolve(PROJECT_ROOT, 'config/cast/jiankun.json');
  const znPath = customPaths?.zhuning ?? resolve(PROJECT_ROOT, 'config/cast/zhuning.json');
  const [jkRaw, znRaw] = await Promise.all([
    readFile(jkPath, 'utf-8'),
    readFile(znPath, 'utf-8'),
  ]);
  return {
    jiankun: JSON.parse(jkRaw) as CastProfile,
    zhuning: JSON.parse(znRaw) as CastProfile,
  };
}

export function buildShowrunnerPrompts(
  req: ShowrunnerRequest,
  cast: { jiankun: CastProfile; zhuning: CastProfile }
): { systemPrompt: string; userPrompt: string } {
  const mode: ShowMode = req.mode ?? 'jiankun-zhuning-talk';
  const segmentCount = Math.max(4, Math.min(24, req.segmentCount ?? 8));
  const comedyLevel = req.comedyLevel ?? 'high';
  const res = req.resolution ?? { width: 1920, height: 1080, fps: 60 };

  const activeCastDesc =
    mode === 'jiankun'
      ? JSON.stringify({ jiankun: cast.jiankun }, null, 2)
      : mode === 'zhuning'
        ? JSON.stringify({ zhuning: cast.zhuning }, null, 2)
        : JSON.stringify({ jiankun: cast.jiankun, zhuning: cast.zhuning }, null, 2);

  const comedyGuideline =
    mode === 'jiankun-zhuning-talk'
      ? `
【父子搞笑互动编排（必须严格落实，互动密度：${comedyLevel}）】
0. 名字与片头衔接：老爸对外一律自称“阿琨”，儿子自称“小宁子”。系统会在每期最前面自动拼接固定片头（阿琨：“看球看不懂？三分钟给你讲透！” → 小宁子：“爸，你跑两步就喘，还讲战术？”），因此你的第一段不要重复做自我介绍，直接顺着片头的拆台顺势切入本期主题！
1. 开场破冰（第1~2段）：小宁子顺势继续调侃或用 10 岁校队小孩的贱兮兮口吻抛出反直觉灵魂发问，阿琨哭笑不得接梗破题。
2. 战术拆解穿插笑点（中段）：每讲透 1 个硬核战术动作，就让小宁子拿“校队踢球翻车现场”（如全队追着球跑、门前偷鸡被吹越位、后卫逛街被体育老师罚跑十圈）强行类比，阿琨顺势用大陆日常比喻（早高峰挤地铁、食堂抢包子等）讲清青训底层基本功（抬头扫描、身体朝向、位置平衡）。
3. 节奏自然交替：父子对话一捧一逗，避免连续 3 段都是同一个人干念说明书；小宁子发言短促机灵（25~60字），阿琨发言连贯有画面感（55~115字）。
4. 结尾金句斗嘴（最后1~2段）：用一句好记的青训口诀收束，最后留一个小包袱互怼收尾。`
      : `
【单人口播节奏】
老爸自称“阿琨”，系统会自动前置单人固定片头（“看球看不懂？小宁子不在，三分钟给你讲透。”），正文直接切入主题；保持主持人连贯脱口秀语感，穿插自然的生活化大陆类比与自嘲吐槽，禁止 1/2/3 公文式罗列。`;

  const systemPrompt = `你是 JIANKUN AI 足球战术节目的「总编导（Showrunner）」。
你的唯一任务是输出一份严格符合 MasterTimeline v1.0.0 协议的纯 JSON 剧本草案（禁止输出任何 Markdown 解释文字）。

一、角色设定（必须 100% 贴合以下 JSON 人设，严禁跑偏）
${activeCastDesc}

二、口播硬红线
1. 口音与词汇：说话腔调带自然松弛的闽南/台湾主持人味儿（每 2~3 句自然点缀一次即可，切忌每句开头都机械堆砌“拜托一下/哇塞/蛤/吼”），所有足球术语、球队译名、生活类比必须使用大陆习惯叫法。
2. 禁止抄模板：人设里的示例（如挤地铁、抢包子、罚跑十圈）仅用于参考语感，严禁照抄堆砌进正片！每期请结合当前战术主题自由原创接地气、不重复的大陆日常比喻，结尾用父子轻松斗嘴收束，不要说教。
3. 纯口播文本：dialogue.text 将直接送给 Gemini 原生 TTS 朗读，严禁包含任何括号动作提示（如（笑）、【拍桌】、(停顿)）或 Markdown 符号（**、#）。
4. 事实边界：除非用户输入了具体比分或比赛事件，否则绝不编造最新实时战绩，聚焦经典打法、通用阵型与青训逻辑。
${comedyGuideline}

三、3D 战术导播台工具清单与 20 区语义坐标系
- 严禁直接输出像素坐标 (x, y)！所有空间位置必须使用以下合法 ZoneId：
  ${VALID_ZONES.join(', ')}
- 5 大语义机位 preset：
  ${VALID_CAMERA_PRESETS.join(', ')}
- 4 种画面布局 layout.mode：
  ${VALID_LAYOUT_MODES.join(', ')}
- 可用 tactics_cues.action 工具规范：
  ${JSON.stringify(DIRECTOR_TOOL_SPEC, null, 2)}
- 视觉节奏要求：每 1~2 段至少安排一次机位切换（set_camera）或球员跑位/传球/区域高亮，避免画面静止呆板；高亮核心球员时在 move_player 的 params 中传入 focus_players 数组触发电影级明暗聚焦。

四、两阶段时间轴协议约束（Audio-First）
1. 本阶段是阶段 1（剧本草案），所有 segment.audio 必须严格填：
   { "status": "pending", "abs_start_ms": null, "abs_end_ms": null, "duration_ms": null, "word_timestamps": [] }
2. 所有 cue.trigger.resolved_abs_ms 必须为 null。
3. 当 trigger.type 为 "word_anchor" 时，trigger.match_text 必须是该段 dialogue.text 中**原样连续出现的 2~5 个字短词**！例如台词里写了“左后卫往中路内收”，match_text 才能写 "内收" 或 "左后卫"。
4. speaker_id 只能使用：${mode === 'jiankun' ? '"jiankun"' : mode === 'zhuning' ? '"zhuning"' : '"jiankun" 或 "zhuning"'}。
5. 输出顶层必须严格满足 MasterTimeline 结构：schema_version="1.0.0", project_id, meta(title, resolution, cast), segments[]。`;

  const userPrompt = `请为以下选题制作一期约 ${segmentCount} 个分镜段落（segments）的 MasterTimeline 剧本草案：
- 节目主题：${req.topic}
- 节目模式：${mode}
- 目标分辨率：${res.width}x${res.height}@${res.fps}fps
${req.matchContext ? `- 比赛/背景资料（仅依据此事实展开）：\n${req.matchContext}` : '- 背景模式：通用足球战术科普与英超经典打法拆解（不编造虚构实时比分）'}

请直接输出合法 JSON 对象，确保对话风趣爆笑、父子互动鲜活、战术指令精准且所有 word_anchor 的 match_text 均精确存在于对应台词文本中。`;

  return { systemPrompt, userPrompt };
}

// ==========================================
// 5. 大模型调用 + 协议守门员校验修复
// ==========================================

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function cleanSpokenText(text: string): string {
  return text
    .replace(/[（(][^）)]{1,18}[）)]/g, '')
    .replace(/【[^】]{1,18}】/g, '')
    .replace(/\[[^\]]{1,18}\]/g, '')
    .replace(/[*#`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTriggerRaw(raw: unknown): Record<string, unknown> {
  if (typeof raw === 'string') {
    const s = raw.trim().toLowerCase();
    if (s === 'seg_ratio' || s === 'ratio' || s === 'segment_ratio') {
      return { type: 'seg_ratio', ratio: 0.35, offset_ms: 0, resolved_abs_ms: null };
    }
    return { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null };
  }

  const t = (raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {}) as Record<
    string,
    unknown
  >;

  // 兼容模型把 word_anchor 直接当成键名（如 { word_anchor: "越位" }）
  if (typeof t.word_anchor === 'string' && t.word_anchor.trim()) {
    t.match_text = t.word_anchor.trim();
    t.type = 'word_anchor';
    delete t.word_anchor;
  }

  const rawType = typeof t.type === 'string' ? t.type.trim().toLowerCase() : '';
  if (
    rawType === 'word' ||
    rawType === 'keyword' ||
    rawType === 'word_anchor' ||
    (!rawType && typeof t.match_text === 'string' && t.match_text.trim().length > 0)
  ) {
    t.type = 'word_anchor';
  } else if (
    rawType === 'seg_ratio' ||
    rawType === 'segment_ratio' ||
    rawType === 'ratio' ||
    (!rawType && typeof t.ratio === 'number' && !Number.isNaN(t.ratio))
  ) {
    t.type = 'seg_ratio';
  } else {
    t.type = 'seg_start';
  }

  if (t.match_text == null || typeof t.match_text !== 'string' || !t.match_text.trim()) {
    delete t.match_text;
    if (t.type === 'word_anchor') t.type = 'seg_start';
  } else {
    t.match_text = t.match_text.trim();
  }

  if (typeof t.ratio !== 'number' || Number.isNaN(t.ratio)) {
    delete t.ratio;
    if (t.type === 'seg_ratio') t.ratio = 0.35;
  } else {
    t.ratio = Math.max(0, Math.min(1, t.ratio));
  }

  if (typeof t.offset_ms !== 'number' || Number.isNaN(t.offset_ms)) {
    t.offset_ms = 0;
  } else {
    t.offset_ms = Math.round(t.offset_ms);
  }
  t.resolved_abs_ms = null;
  return t;
}

const ALLOWED_CUE_ACTIONS = new Set([
  'set_camera',
  'move_player',
  'batch_move_players',
  'pass_ball',
  'draw_arrow',
  'highlight_zone',
  'clear_annotations',
  'set_formation',
]);

function normalizeCueAction(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (ALLOWED_CUE_ACTIONS.has(s)) return s;
  if (s.includes('cam') || s.includes('zoom')) return 'set_camera';
  if (s.includes('batch')) return 'batch_move_players';
  if (s.includes('move') || s.includes('focus') || s.includes('player')) return 'move_player';
  if (s.includes('pass') || s.includes('ball')) return 'pass_ball';
  if (s.includes('arrow') || s.includes('line')) return 'draw_arrow';
  if (s.includes('zone') || s.includes('highlight')) return 'highlight_zone';
  if (s.includes('clear')) return 'clear_annotations';
  if (s.includes('form')) return 'set_formation';
  return null;
}

/** 对大模型常见的合理轻微格式偏差做宽容归一化，再交给 Zod 严格校验 */
function normalizeRawTimeline(rawObj: unknown): unknown {
  if (!rawObj || typeof rawObj !== 'object') return rawObj;
  const root = { ...(rawObj as Record<string, unknown>) };
  root.schema_version = '1.0.0';
  if (typeof root.project_id !== 'string' || !root.project_id.trim()) {
    root.project_id = `ep_${Date.now()}`;
  }

  const meta =
    root.meta && typeof root.meta === 'object'
      ? { ...(root.meta as Record<string, unknown>) }
      : {};
  if (typeof meta.title !== 'string' || !meta.title.trim()) {
    meta.title = '阿琨与小宁子战术课堂';
  }
  if (typeof meta.resolution === 'string') {
    const m = meta.resolution.match(/(\d+)\s*[xX×]\s*(\d+)/);
    meta.resolution = {
      width: m ? Number(m[1]) : 1920,
      height: m ? Number(m[2]) : 1080,
      fps: 60,
    };
  } else if (!meta.resolution || typeof meta.resolution !== 'object') {
    meta.resolution = { width: 1920, height: 1080, fps: 60 };
  }
  meta.cast = {
    jiankun: 'config/cast/jiankun.json',
    zhuning: 'config/cast/zhuning.json',
  };
  root.meta = meta;

  if (Array.isArray(root.segments)) {
    root.segments = root.segments.map((item, idx) => {
      const seg =
        item && typeof item === 'object' ? { ...(item as Record<string, unknown>) } : {};
      if (typeof seg.segment_id !== 'string' || !seg.segment_id.trim()) {
        seg.segment_id = `seg_${String(idx + 1).padStart(3, '0')}`;
      }
      const dlg =
        seg.dialogue && typeof seg.dialogue === 'object'
          ? { ...(seg.dialogue as Record<string, unknown>) }
          : {};
      const rawSpeaker = String(
        dlg.speaker_id ?? dlg.speaker ?? seg.speaker_id ?? seg.speaker ?? ''
      )
        .trim()
        .toLowerCase();
      if (rawSpeaker.includes('zhuning') || rawSpeaker.includes('小宁') || rawSpeaker.includes('宁子') || rawSpeaker === 'guest') {
        dlg.speaker_id = 'zhuning';
      } else if (rawSpeaker.includes('jiankun') || rawSpeaker.includes('阿琨') || rawSpeaker.includes('老爸') || rawSpeaker === 'host') {
        dlg.speaker_id = 'jiankun';
      } else {
        dlg.speaker_id = idx % 2 === 0 ? 'zhuning' : 'jiankun';
      }
      if (typeof dlg.text !== 'string' || !dlg.text.trim()) {
        const fallbackTxt = dlg.content ?? seg.text ?? seg.content;
        if (typeof fallbackTxt === 'string') dlg.text = fallbackTxt;
      }
      if (typeof dlg.emotion !== 'string' || !dlg.emotion) dlg.emotion = 'engaged';
      if (typeof dlg.pause_after_ms !== 'number' || Number.isNaN(dlg.pause_after_ms)) {
        dlg.pause_after_ms = 300;
      } else {
        dlg.pause_after_ms = Math.max(0, Math.min(3000, Math.round(dlg.pause_after_ms)));
      }
      seg.dialogue = dlg;

      if (typeof seg.layout === 'string') {
        seg.layout = { mode: seg.layout };
      } else if (!seg.layout || typeof seg.layout !== 'object') {
        seg.layout = { mode: 'tactics_full' };
      } else {
        const lm = (seg.layout as Record<string, unknown>).mode;
        if (
          lm !== 'dual_studio' &&
          lm !== 'tactics_full' &&
          lm !== 'tactics_main_with_pip' &&
          lm !== 'broll_full'
        ) {
          seg.layout = { mode: 'tactics_full' };
        }
      }

      if (Array.isArray(seg.tactics_cues)) {
        seg.tactics_cues = seg.tactics_cues
          .filter((c) => c && typeof c === 'object')
          .map((c, ci) => {
            const cue = { ...(c as Record<string, unknown>) };
            const normalizedAction = normalizeCueAction(cue.action);
            if (!normalizedAction) return null;
            cue.action = normalizedAction;
            if (typeof cue.cue_id !== 'string' || !cue.cue_id.trim()) {
              cue.cue_id = `cue_${idx + 1}_${ci + 1}`;
            }
            cue.trigger = normalizeTriggerRaw(cue.trigger);
            if (!cue.params || typeof cue.params !== 'object') cue.params = {};
            return cue;
          })
          .filter((c): c is Record<string, unknown> => Boolean(c));
      } else {
        seg.tactics_cues = [];
      }

      if (Array.isArray(seg.broll_cues)) {
        seg.broll_cues = seg.broll_cues
          .filter((b) => b && typeof b === 'object')
          .map((b, bi) => {
            const br = { ...(b as Record<string, unknown>) };
            if (typeof br.cue_id !== 'string' || !br.cue_id.trim()) {
              br.cue_id = `broll_${idx + 1}_${bi + 1}`;
            }
            br.trigger = normalizeTriggerRaw(br.trigger);
            return br;
          });
      } else {
        seg.broll_cues = [];
      }

      return seg;
    });
  }

  return root;
}

export function sanitizeAndValidateTimeline(
  rawObj: unknown,
  allowedSpeakers: string[]
): { timeline: MasterTimeline; warnings: string[] } {
  const parsed = MasterTimelineDraftSchema.parse(normalizeRawTimeline(rawObj));
  const warnings: string[] = [];
  const validZoneSet = new Set<string>(VALID_ZONES);
  const validCamSet = new Set<string>(VALID_CAMERA_PRESETS);

  for (const seg of parsed.segments) {
    // 1. 清洗口播文本中的舞台括号或 Markdown 噪音
    const cleaned = cleanSpokenText(seg.dialogue.text);
    if (cleaned !== seg.dialogue.text) {
      warnings.push(`[${seg.segment_id}] 已自动清理台词中的非口播括号/符号`);
      seg.dialogue.text = cleaned;
    }

    if (!allowedSpeakers.includes(seg.dialogue.speaker_id)) {
      warnings.push(
        `[${seg.segment_id}] speaker_id="${seg.dialogue.speaker_id}" 不在允许列表，已回退为 ${allowedSpeakers[0]}`
      );
      seg.dialogue.speaker_id = allowedSpeakers[0];
    }

    // 2. 强制阶段 1 未定标状态
    seg.audio = {
      status: 'pending',
      abs_start_ms: null,
      abs_end_ms: null,
      duration_ms: null,
      word_timestamps: [],
    };

    // 3. 校验 tactics_cues 词锚点与语义区合法性
    for (const cue of seg.tactics_cues) {
      cue.trigger.resolved_abs_ms = null;
      if (cue.trigger.type === 'word_anchor') {
        const kw = cue.trigger.match_text?.trim();
        if (!kw || !seg.dialogue.text.includes(kw)) {
          warnings.push(
            `[${seg.segment_id}/${cue.cue_id}] word_anchor "${kw ?? ''}" 未在台词中出现，已安全回退为 seg_start`
          );
          cue.trigger = {
            type: 'seg_start',
            offset_ms: cue.trigger.offset_ms ?? 0,
            resolved_abs_ms: null,
          };
        }
      }

      validateCueParams(seg.segment_id, cue, validZoneSet, validCamSet, warnings);
    }

    // 4. 校验 broll_cues 词锚点
    for (const broll of seg.broll_cues) {
      broll.trigger.resolved_abs_ms = null;
      broll.resolved_asset = { status: 'pending' };
      if (broll.trigger.type === 'word_anchor') {
        const kw = broll.trigger.match_text?.trim();
        if (!kw || !seg.dialogue.text.includes(kw)) {
          warnings.push(
            `[${seg.segment_id}/${broll.cue_id}] broll word_anchor "${kw ?? ''}" 未匹配台词，已回退 seg_start`
          );
          broll.trigger = {
            type: 'seg_start',
            offset_ms: 0,
            resolved_abs_ms: null,
          };
        }
      }
    }
  }

  return { timeline: parsed as MasterTimeline, warnings };
}

function validateCueParams(
  segId: string,
  cue: TacticsCue,
  validZones: Set<string>,
  validCams: Set<string>,
  warnings: string[]
): void {
  const p = cue.params;
  if (cue.action === 'set_camera') {
    if (typeof p.preset !== 'string' || !validCams.has(p.preset)) {
      warnings.push(`[${segId}/${cue.cue_id}] 非法机位 "${String(p.preset)}"，已修正为 broadcast_main`);
      p.preset = 'broadcast_main';
    }
  }

  for (const key of ['target_zone', 'from_zone', 'to_zone']) {
    if (typeof p[key] === 'string' && !validZones.has(p[key] as string)) {
      warnings.push(`[${segId}/${cue.cue_id}] 非法区域 ${key}="${String(p[key])}"，已修正为 ZONE_14`);
      p[key] = 'ZONE_14';
    }
  }
}

async function callGeminiJson(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
  primaryModel: string,
  temperature: number
): Promise<{ text: string; modelUsed: string }> {
  const candidates = Array.from(
    new Set([
      primaryModel,
      'gemini-3.5-flash',
      'gemini-3-flash-preview',
      'gemini-2.5-flash-lite',
    ])
  );

  let lastError = '未知错误';

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error(`Gemini API (${model}) 返回内容为空`);
        return { text, modelUsed: model };
      }

      const errText = await resp.text();
      lastError = `Gemini API (${model}) 调用失败 (${resp.status}): ${errText.slice(0, 320)}`;
      // 404 模型不可用直接切下一个候选；503/429 短暂退避后重试或切下一个候选
      if (resp.status === 404) break;
      if ((resp.status === 503 || resp.status === 429) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      if (resp.status !== 503 && resp.status !== 429) {
        throw new Error(lastError);
      }
    }
  }

  throw new Error(lastError);
}

async function callOpenAiJson(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
  baseUrl: string,
  model: string,
  temperature: number
): Promise<string> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI 兼容 API 调用失败 (${resp.status}): ${errText.slice(0, 400)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('OpenAI 兼容 API 返回内容为空');
  }
  return text;
}

async function callGeminiText(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
  primaryModel: string,
  temperature: number
): Promise<{ text: string; modelUsed: string }> {
  const candidates = Array.from(
    new Set([
      primaryModel,
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3-flash-preview',
      'gemini-2.5-flash-lite',
    ])
  );
  let lastError = 'Gemini API 请求失败';

  for (const model of candidates) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    for (let attempt = 0; attempt < 2; attempt++) {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(75_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature },
        }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error(`Gemini API (${model}) 返回内容为空`);
        return { text: text.trim(), modelUsed: model };
      }

      const errText = await resp.text();
      lastError = `Gemini API (${model}) 调用失败 (${resp.status}): ${errText.slice(0, 320)}`;
      if (resp.status === 404) break;
      if ((resp.status === 503 || resp.status === 429) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      if (resp.status !== 503 && resp.status !== 429) throw new Error(lastError);
    }
  }
  throw new Error(lastError);
}

async function callOpenAiText(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
  baseUrl: string,
  model: string,
  temperature: number,
  maxTokens?: number
): Promise<string> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const payload: Record<string, unknown> = {
    model,
    temperature,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
  };
  if (maxTokens) payload.max_tokens = maxTokens;

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(75_000),
    body: JSON.stringify(payload),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI 兼容 API 调用失败 (${resp.status}): ${errText.slice(0, 400)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI 兼容 API 返回内容为空');
  return text.trim();
}

/** 读取项目内《写稿圣经》去 AI 味规则 */
export async function loadWritingStyleGuide(): Promise<string> {
  const guidePath = resolve(PROJECT_ROOT, 'config/writing-style.md');
  if (!existsSync(guidePath)) return '';
  return (await readFile(guidePath, 'utf-8')).trim();
}

/** 将纯口播稿文本（阿琨：... / 小宁子：...）解析为结构化台词行 */
export function parseDialogueScriptText(
  scriptText: string,
  defaultSpeaker: 'jiankun' | 'zhuning' = 'jiankun'
): { title?: string; lines: DialogueLine[] } {
  const lines: DialogueLine[] = [];
  let title: string | undefined;

  for (const rawLine of scriptText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const titleMatch = trimmed.match(/^(?:标题|题目|TITLE)\s*[：:]\s*(.+)$/i);
    if (titleMatch) {
      title = titleMatch[1].trim().replace(/^《|》$/g, '');
      continue;
    }

    const lineMatch = trimmed.match(
      /^(?:\d+[.、)\s]*)?(阿琨|老爸|jiankun|host|小宁子|儿子|zhuning|guest)\s*[：:]\s*(.+)$/i
    );
    if (lineMatch) {
      const who = lineMatch[1].toLowerCase();
      const speaker_id: 'jiankun' | 'zhuning' =
        who === '小宁子' || who === '儿子' || who === 'zhuning' || who === 'guest'
          ? 'zhuning'
          : 'jiankun';
      const cleaned = cleanSpokenText(lineMatch[2]);
      if (cleaned) lines.push({ speaker_id, text: cleaned });
    } else if (lines.length > 0) {
      // 续行拼到上一句
      const extra = cleanSpokenText(trimmed);
      if (extra) lines[lines.length - 1].text += ` ${extra}`;
    } else {
      const cleaned = cleanSpokenText(trimmed);
      if (cleaned) lines.push({ speaker_id: defaultSpeaker, text: cleaned });
    }
  }

  return { title, lines };
}

/** 将结构化台词数组格式化为网页可直接编辑的纯对话文本 */
export function formatDialogueScriptText(lines: DialogueLine[]): string {
  return lines
    .map((l) => `${l.speaker_id === 'zhuning' ? '小宁子' : '阿琨'}：${l.text}`)
    .join('\n\n');
}

function resolveLlmConfig(req: {
  provider?: ShowrunnerProvider;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}): {
  chosen: 'gemini' | 'openai';
  apiKey: string;
  baseUrl: string;
  model: string;
} {
  const requestedProvider =
    req.provider ?? ((process.env.SHOWRUNNER_PROVIDER as ShowrunnerProvider) || 'auto');
  const geminiKey = req.apiKey ?? process.env.GEMINI_API_KEY ?? '';
  const openaiKey = req.apiKey ?? process.env.OPENAI_API_KEY ?? '';

  let chosen: 'gemini' | 'openai';
  if (requestedProvider === 'gemini') chosen = 'gemini';
  else if (requestedProvider === 'openai') chosen = 'openai';
  else if (openaiKey) chosen = 'openai'; // auto 模式下若配了 DeepSeek/OpenAI 写稿优先用它，省 Gemini 配额且中文文笔更好
  else if (geminiKey) chosen = 'gemini';
  else {
    throw new Error('未检测到可用大模型 API Key，请先在「模型与 API 设置」填入密钥。');
  }

  if (chosen === 'gemini') {
    if (!geminiKey) throw new Error('当前选择 Google Gemini，但未配置 GEMINI_API_KEY');
    return {
      chosen,
      apiKey: geminiKey,
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: req.model ?? process.env.SHOWRUNNER_GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
    };
  }

  if (!openaiKey) throw new Error('当前选择 OpenAI 兼容服务商，但未配置 OPENAI_API_KEY');
  return {
    chosen,
    apiKey: openaiKey,
    baseUrl: req.baseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.deepseek.com/v1',
    model: req.model ?? process.env.SHOWRUNNER_OPENAI_MODEL ?? 'deepseek-chat',
  };
}

/** 轻量读取项目根目录 .env（不覆盖已有 process.env） */
async function loadLocalEnvIfPresent(): Promise<void> {
  const envPath = resolve(PROJECT_ROOT, '.env');
  if (!existsSync(envPath)) return;
  const raw = await readFile(envPath, 'utf-8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

/** 生成一份高质量、带父子搞笑互动的离线 Mock 草案（便于无 Key 验通全管线） */
function buildMockTimeline(req: ShowrunnerRequest): MasterTimeline {
  const slug = `ep_mock_${Date.now()}`;
  const res = req.resolution ?? { width: 1920, height: 1080, fps: 60 };
  return {
    schema_version: '1.0.0',
    project_id: slug,
    meta: {
      title: `父子聊球：${req.topic}`,
      resolution: res,
      cast: {
        jiankun: 'config/cast/jiankun.json',
        zhuning: 'config/cast/zhuning.json',
      },
    },
    segments: [
      {
        segment_id: 'seg_001',
        dialogue: {
          speaker_id: 'zhuning',
          text: '爸你真的假的啦，今天讲边后卫内收喔？我上次踢左后卫偷偷跑去中圈想射门，结果被我们体育老师罚跑十圈耶！',
          emotion: 'playful',
          pause_after_ms: 280,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'cam_open',
            trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
            action: 'set_camera',
            params: { preset: 'broadcast_main', target_zone: 'CENTER_CIRCLE', duration_ms: 1200 },
          },
          {
            cue_id: 'hl_lb_start',
            trigger: { type: 'word_anchor', match_text: '左后卫', offset_ms: -100, resolved_abs_ms: null },
            action: 'move_player',
            params: {
              player_id: 'HOME_LB',
              team: 'home',
              target_zone: 'MID_DEF_LW',
              duration_ms: 900,
              focus_players: ['HOME_LB'],
            },
          },
        ],
        broll_cues: [],
      },
      {
        segment_id: 'seg_002',
        dialogue: {
          speaker_id: 'jiankun',
          text: '各位观众朋友听听看，这小子整个就是超扯！人家英超边后卫内收不是跑去中圈抢射门啦，拜托一下，他是收进中场当第二个后腰，帮球队在中路凑出人数优势嘛！',
          emotion: 'amused',
          pause_after_ms: 300,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'cam_5ch',
            trigger: { type: 'word_anchor', match_text: '边后卫内收', offset_ms: -150, resolved_abs_ms: null },
            action: 'set_camera',
            params: { preset: 'behind_goal_high', target_zone: 'MID_DEF_LHS', duration_ms: 1400 },
          },
          {
            cue_id: 'move_lb_inside',
            trigger: { type: 'word_anchor', match_text: '收进中场', offset_ms: 0, resolved_abs_ms: null },
            action: 'move_player',
            params: {
              player_id: 'HOME_LB',
              team: 'home',
              target_zone: 'MID_DEF_LHS',
              sub_align: 'inside',
              duration_ms: 1100,
              focus_players: ['HOME_LB', 'HOME_DM1', 'HOME_AM'],
            },
          },
          {
            cue_id: 'arrow_invert',
            trigger: { type: 'word_anchor', match_text: '收进中场', offset_ms: 100, resolved_abs_ms: null },
            action: 'draw_arrow',
            params: { from_zone: 'MID_DEF_LW', to_zone: 'MID_DEF_LHS', color: '#f43f5e', dashed: true },
          },
        ],
        broll_cues: [],
      },
      {
        segment_id: 'seg_003',
        dialogue: {
          speaker_id: 'zhuning',
          text: '蛤？听起来好复杂喔！那他跑进中场以后，边路不就没人守了，对面快马一冲过来，我们门将又要站在门里哭咧！',
          emotion: 'skeptical',
          pause_after_ms: 260,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'hl_flank_risk',
            trigger: { type: 'word_anchor', match_text: '边路', offset_ms: 0, resolved_abs_ms: null },
            action: 'highlight_zone',
            params: { clear: true, zone_keys: ['1', '6'] },
          },
        ],
        broll_cues: [],
      },
      {
        segment_id: 'seg_004',
        dialogue: {
          speaker_id: 'jiankun',
          text: '吼，你这次总算问到点子上了！讲白一点，这就跟早高峰挤地铁抢座位一样，左后卫往中路挤，另外三个后卫就得立刻横移补位形成三中卫保护，这在青训里就叫位置平衡！',
          emotion: 'engaged',
          pause_after_ms: 320,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'cam_top',
            trigger: { type: 'word_anchor', match_text: '三个后卫', offset_ms: -200, resolved_abs_ms: null },
            action: 'set_camera',
            params: { preset: 'top_down_2d', target_zone: 'BUILD_CEN', duration_ms: 1200 },
          },
          {
            cue_id: 'shift_back3',
            trigger: { type: 'word_anchor', match_text: '横移补位', offset_ms: 0, resolved_abs_ms: null },
            action: 'batch_move_players',
            params: {
              duration_ms: 1200,
              intents: [
                { player_id: 'HOME_LCB', team: 'home', target_zone: 'BUILD_LHS', perspective: 'camera_absolute' },
                { player_id: 'HOME_RCB', team: 'home', target_zone: 'BUILD_CEN', perspective: 'camera_absolute' },
                { player_id: 'HOME_RB', team: 'home', target_zone: 'BUILD_RHS', perspective: 'camera_absolute' },
              ],
            },
          },
        ],
        broll_cues: [],
      },
      {
        segment_id: 'seg_005',
        dialogue: {
          speaker_id: 'jiankun',
          text: '只要后场锁稳了，前面十号位就能放心压进十四号区拿球转身，一脚斜塞直接把对面低位防线撕成两半，你看这脚球传出去，门将连叹气都来不及！',
          emotion: 'excited',
          pause_after_ms: 300,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'hl_zone14',
            trigger: { type: 'word_anchor', match_text: '十四号区', offset_ms: -150, resolved_abs_ms: null },
            action: 'highlight_zone',
            params: { clear: true, zone_keys: ['13', '18'] },
          },
          {
            cue_id: 'move_am_z14',
            trigger: { type: 'word_anchor', match_text: '十号位', offset_ms: 0, resolved_abs_ms: null },
            action: 'move_player',
            params: {
              player_id: 'HOME_AM',
              team: 'home',
              target_zone: 'ZONE_14',
              duration_ms: 1000,
              focus_players: ['HOME_LB', 'HOME_AM', 'HOME_CF'],
            },
          },
          {
            cue_id: 'pass_z14',
            trigger: { type: 'word_anchor', match_text: '斜塞', offset_ms: 0, resolved_abs_ms: null },
            action: 'draw_arrow',
            params: { from_zone: 'MID_DEF_LHS', to_zone: 'ZONE_14', color: '#38bdf8', dashed: false },
          },
          {
            cue_id: 'ball_z14',
            trigger: { type: 'word_anchor', match_text: '斜塞', offset_ms: 150, resolved_abs_ms: null },
            action: 'pass_ball',
            params: { target_zone: 'ZONE_14', duration_ms: 850 },
          },
          {
            cue_id: 'cam_orbit',
            trigger: { type: 'seg_ratio', ratio: 0.65, resolved_abs_ms: null },
            action: 'set_camera',
            params: { preset: 'tactical_orbit', target_zone: 'ZONE_14', duration_ms: 1400 },
          },
        ],
        broll_cues: [],
      },
      {
        segment_id: 'seg_006',
        dialogue: {
          speaker_id: 'zhuning',
          text: '哇塞原来是这样喔！那我明天回校队先跟中卫哥哥说好帮我关门，我再去中场装大师，这下体育老师总不能罚我跑圈了吧？',
          emotion: 'playful',
          pause_after_ms: 280,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'clear_end',
            trigger: { type: 'seg_ratio', ratio: 0.8, resolved_abs_ms: null },
            action: 'clear_annotations',
            params: {},
          },
        ],
        broll_cues: [],
      },
    ],
  };
}

/**
 * 固定栏目片头（拆台扎心版 · 约 4 秒）
 * 固定台词在 Gemini TTS 缓存下只需合成一次，后续每期零成本直接复用
 */
export function buildStandardIntroSegments(
  mode: ShowMode,
  cast?: { jiankun: CastProfile; zhuning: CastProfile }
): MasterTimeline['segments'] {
  const jkIntro = cast?.jiankun.intro_line ?? '看球看不懂？三分钟给你讲透！';
  const znIntro = cast?.zhuning.intro_line ?? '爸，你跑两步就喘，还讲战术？';
  const jkSolo =
    cast?.jiankun.solo_intro_line ?? '看球看不懂？小宁子不在，三分钟给你讲透。';
  const znSolo = cast?.zhuning.solo_intro_line ?? '爸不在，看球看不懂？我替他讲明白！';

  if (mode === 'jiankun') {
    return [
      {
        segment_id: 'intro_001',
        dialogue: { speaker_id: 'jiankun', text: jkSolo, emotion: 'engaged', pause_after_ms: 260 },
        audio: { status: 'pending', abs_start_ms: null, abs_end_ms: null, duration_ms: null, word_timestamps: [] },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'intro_cam_01',
            trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
            action: 'set_camera',
            params: { preset: 'broadcast_main', target_zone: 'CENTER_CIRCLE', duration_ms: 1400 },
          },
        ],
        broll_cues: [],
      },
    ];
  }

  if (mode === 'zhuning') {
    return [
      {
        segment_id: 'intro_001',
        dialogue: { speaker_id: 'zhuning', text: znSolo, emotion: 'playful', pause_after_ms: 240 },
        audio: { status: 'pending', abs_start_ms: null, abs_end_ms: null, duration_ms: null, word_timestamps: [] },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: 'intro_cam_01',
            trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
            action: 'set_camera',
            params: { preset: 'broadcast_main', target_zone: 'CENTER_CIRCLE', duration_ms: 1200 },
          },
        ],
        broll_cues: [],
      },
    ];
  }

  return [
    {
      segment_id: 'intro_001',
      dialogue: { speaker_id: 'jiankun', text: jkIntro, emotion: 'confident', pause_after_ms: 140 },
      audio: { status: 'pending', abs_start_ms: null, abs_end_ms: null, duration_ms: null, word_timestamps: [] },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'intro_cam_01',
          trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'top_down_2d', target_zone: 'CENTER_CIRCLE', duration_ms: 900 },
        },
      ],
      broll_cues: [],
    },
    {
      segment_id: 'intro_002',
      dialogue: { speaker_id: 'zhuning', text: znIntro, emotion: 'playful', pause_after_ms: 280 },
      audio: { status: 'pending', abs_start_ms: null, abs_end_ms: null, duration_ms: null, word_timestamps: [] },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'intro_cam_02',
          trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'broadcast_main', target_zone: 'CENTER_CIRCLE', duration_ms: 1200 },
        },
      ],
      broll_cues: [],
    },
  ];
}

function prependIntroIfNeeded(
  timeline: MasterTimeline,
  mode: ShowMode,
  includeStandardIntro: boolean,
  cast?: { jiankun: CastProfile; zhuning: CastProfile }
): MasterTimeline {
  if (!includeStandardIntro) return timeline;
  const firstText = timeline.segments[0]?.dialogue.text ?? '';
  if (
    firstText.includes('看球看不懂') ||
    firstText.includes('小宁子不在') ||
    firstText.includes('爸不在')
  ) {
    return timeline;
  }
  const introSegs = buildStandardIntroSegments(mode, cast);
  return {
    ...timeline,
    segments: [...introSegs, ...timeline.segments],
  };
}

// ==========================================
// 6. 总编导主函数 generateShowScript()
// ==========================================

export async function generateShowScript(req: ShowrunnerRequest): Promise<ShowrunnerResult> {
  await loadLocalEnvIfPresent();

  const mode: ShowMode = req.mode ?? 'jiankun-zhuning-talk';
  const includeIntro = req.includeStandardIntro ?? true;
  const allowedSpeakers =
    mode === 'jiankun' ? ['jiankun'] : mode === 'zhuning' ? ['zhuning'] : ['jiankun', 'zhuning'];
  const cast = await loadCastProfiles(req.castPaths);

  if (req.mock) {
    const mockRaw = buildMockTimeline(req);
    const { timeline, warnings } = sanitizeAndValidateTimeline(mockRaw, allowedSpeakers);
    return {
      timeline: prependIntroIfNeeded(timeline, mode, includeIntro, cast),
      warnings,
      providerUsed: 'mock',
      modelUsed: 'offline-mock-showrunner',
    };
  }

  const { systemPrompt, userPrompt } = buildShowrunnerPrompts(req, cast);
  const temperature = req.temperature ?? 0.82;

  const requestedProvider =
    req.provider ?? ((process.env.SHOWRUNNER_PROVIDER as ShowrunnerProvider) || 'auto');
  const geminiKey = req.apiKey ?? process.env.GEMINI_API_KEY;
  const openaiKey = req.apiKey ?? process.env.OPENAI_API_KEY;

  let chosen: 'gemini' | 'openai';
  if (requestedProvider === 'gemini') {
    chosen = 'gemini';
  } else if (requestedProvider === 'openai') {
    chosen = 'openai';
  } else if (geminiKey) {
    chosen = 'gemini';
  } else if (openaiKey) {
    chosen = 'openai';
  } else {
    throw new Error(
      '未检测到 GEMINI_API_KEY 或 OPENAI_API_KEY。请在 .env 中配置密钥，或传入 { mock: true } 进行离线测试。'
    );
  }

  let rawText: string;
  let modelUsed: string;

  if (chosen === 'gemini') {
    if (!geminiKey) throw new Error('选择了 gemini 提供方，但未设置 GEMINI_API_KEY');
    const primaryModel = req.model ?? process.env.SHOWRUNNER_GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
    const res = await callGeminiJson(systemPrompt, userPrompt, geminiKey, primaryModel, temperature);
    rawText = res.text;
    modelUsed = res.modelUsed;
  } else {
    if (!openaiKey) throw new Error('选择了 openai 提供方，但未设置 OPENAI_API_KEY');
    const baseUrl = req.baseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1';
    modelUsed = req.model ?? process.env.SHOWRUNNER_OPENAI_MODEL ?? 'gpt-4o-mini';
    rawText = await callOpenAiJson(
      systemPrompt,
      userPrompt,
      openaiKey,
      baseUrl,
      modelUsed,
      temperature
    );
  }

  const jsonStr = stripJsonFences(rawText);
  let rawObj: unknown;
  try {
    rawObj = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(`大模型输出不是合法 JSON：${(err as Error).message}\n原始片段：${jsonStr.slice(0, 300)}`);
  }

  const { timeline, warnings } = sanitizeAndValidateTimeline(rawObj, allowedSpeakers);
  return {
    timeline: prependIntroIfNeeded(timeline, mode, includeIntro, cast),
    warnings,
    providerUsed: chosen,
    modelUsed,
  };
}

// ==========================================
// 6.5 两步真人化出片：第 1 步纯编剧（+去AI味润色） / 第 2 步锁定台词转 3D 运镜
// ==========================================

/** 第 1 步：只专注写像真人的口播对话稿（不碰任何 JSON 坐标，可选自动过一道去 AI 味口语洗稿） */
export async function generateDialogueDraft(
  req: DialogueDraftRequest
): Promise<DialogueDraftResult> {
  await loadLocalEnvIfPresent();
  const mode: ShowMode = req.mode ?? 'jiankun-zhuning-talk';
  const segmentCount = Math.max(4, Math.min(20, req.segmentCount ?? 6));
  const wantPolish = req.polish ?? true;

  if (req.mock) {
    const mockTl = buildMockTimeline({ topic: req.topic, mode, segmentCount });
    const lines: DialogueLine[] = mockTl.segments.map((s) => ({
      speaker_id: s.dialogue.speaker_id === 'zhuning' ? 'zhuning' : 'jiankun',
      text: s.dialogue.text,
    }));
    return {
      title: mockTl.meta.title,
      lines,
      scriptText: formatDialogueScriptText(lines),
      polished: false,
      providerUsed: 'mock',
      modelUsed: 'offline-mock-writer',
    };
  }

  const [cast, styleGuide] = await Promise.all([
    loadCastProfiles(req.castPaths),
    loadWritingStyleGuide(),
  ]);
  const llm = resolveLlmConfig(req);
  const temperature = req.temperature ?? 0.9;

  const roleDesc =
    mode === 'jiankun'
      ? `只有 1 位主讲人「阿琨」：\n- 性格：${cast.jiankun.personality}\n- 口音：${cast.jiankun.accent_and_region.accent}\n- 术语：${cast.jiankun.accent_and_region.terminology_region}`
      : `2 位父子搭档：\n- 老爸「阿琨」：${cast.jiankun.personality}\n- 10 岁儿子「小宁子」：${cast.zhuning.personality}\n- 口音：自然松弛的闽南/台湾腔口语点缀，足球术语与生活比喻 100% 用大陆习惯叫法`;

  const writerSystem = `你是爆款足球短视频节目的金牌真人编剧，专门给「阿琨（老爸）」和「小宁子（10 岁校队儿子）」写口播对话稿。
你只负责把稿子写得像真人开口聊天一样生动好笑、有画面感、有干货，**完全不用操心任何镜头或 JSON 格式**。

【角色设定】
${roleDesc}

${styleGuide ? `【写稿圣经（必须严格遵守）】\n${styleGuide}` : ''}

【瓜迪奥拉 20 区理论与现代战术硬事实（涉及 20 区时必须准确，严禁编错）】
- 演播台底图是正宗瓜迪奥拉 20 区：球场纵向分为 5 条通道（左边路、左肋半空间、中路、右肋半空间、右边路），并严格对齐大小禁区线划分为 20 个不等宽区域（并非均匀 4×5 方格，绝不要说成“横切五刀竖切四刀均分”！）。
- 核心精髓是**控球进攻时的位置流（Juego de Posición）**，而非死守格子：
  1. **两条铁律**：同一条纵道最多站 2 人，同一条横线最多站 3 人（避免扎堆把传球线路堵死，永远保持斜向三角出球点）。
  2. **五通道进攻展开（如蓝衣曼城 3-2-5）**：两名边锋死死拉宽踩边路牵制对方边卫；两名攻击中场/内收球员插进**左/右半空间（肋部）**接球渗透；中锋牵制对方双中卫。
  3. **强侧吸引 → 弱侧打击**：一侧局部配合把对手防线吸过去，弱侧边路或半空间自然露出大片空当，一脚斜向转移直接打穿！
${req.sceneContext ? `\n【当前 3D 演播台真实阵容】\n${req.sceneContext}\n（若提到具体球队/球星，优先引用当前场上真实球员名字，并注意红衣与蓝衣区分！）` : ''}

【输出格式硬要求】
1. 第 1 行写：标题：<简短吸睛的节目标题，10~18字>
2. 从第 2 行起，每段只用以下格式（系统会自动在最前面加固定片头，不要再写“大家好我是阿琨”自我介绍）：
   ${mode === 'jiankun' ? '阿琨：<纯口播台词>' : '小宁子：<纯口播台词>\n阿琨：<纯口播台词>'}
3. 共写约 ${segmentCount} 段对话。小宁子每段 20~55 字（短促皮实爱插嘴），阿琨每段 50~105 字（连贯好笑有干货）。
4. 严禁输出任何括号动作提示（如（笑）【拍桌】）、Markdown 符号（**、#、-）或解释说明。`;

  const writerUser = `本期选题：${req.topic}
${req.matchContext ? `参考比赛/背景事实（仅基于此展开，不瞎编比分）：\n${req.matchContext}` : '类型：足球战术科普/经典打法拆解（不要编造虚拟近期比分）'}
互动搞笑浓度：${req.comedyLevel ?? 'high'}

请直接输出标题与纯口播对话稿。`;

  let rawDraft: string;
  let modelUsed = llm.model;

  if (llm.chosen === 'gemini') {
    const r = await callGeminiText(writerSystem, writerUser, llm.apiKey, llm.model, temperature);
    rawDraft = r.text;
    modelUsed = r.modelUsed;
  } else {
    rawDraft = await callOpenAiText(writerSystem, writerUser, llm.apiKey, llm.baseUrl, llm.model, temperature);
  }

  let finalText = rawDraft;
  let polished = false;

  // 第二道工序：去 AI 味口语洗稿（把书面味、总结腔和拗口长句改成真人口语）
  if (wantPolish) {
    const polishSystem = `你是资深短视频口播改稿编辑，专治“AI 书面味”。
请把下面这篇足球口播稿润色得更像**真人在麦克风前脱口而出**，同时保留原意和战术知识点：
1. 砍掉所有 AI 套话（如“这就是为什么”“换句话说”“综上所述”“不仅如此”“教科书级”“生生撕开”）。
2. 把一口气念不完的长句拆成有气口、有停顿的短句；允许自然的口语反问和接茬感。
3. 严禁出现括号动作提示和 Markdown 符号；不要照抄“挤地铁/抢包子/罚跑十圈”等老梗；保持「标题：...」以及「阿琨：... / 小宁子：...」逐行格式不变。`;

    try {
      if (llm.chosen === 'gemini') {
        const pr = await callGeminiText(polishSystem, rawDraft, llm.apiKey, modelUsed, 0.72);
        if (pr.text.length > 40) {
          finalText = pr.text;
          polished = true;
        }
      } else {
        const pr = await callOpenAiText(polishSystem, rawDraft, llm.apiKey, llm.baseUrl, modelUsed, 0.72);
        if (pr.length > 40) {
          finalText = pr;
          polished = true;
        }
      }
    } catch {
      // 润色失败时优雅保留初稿，不阻断创作
    }
  }

  const parsed = parseDialogueScriptText(finalText, mode === 'zhuning' ? 'zhuning' : 'jiankun');
  if (parsed.lines.length === 0) {
    throw new Error('编剧返回的口播稿为空，请重试或检查模型配置');
  }

  return {
    title: parsed.title || `阿琨聊球：${req.topic.slice(0, 18)}`,
    lines: parsed.lines,
    scriptText: formatDialogueScriptText(parsed.lines),
    polished,
    providerUsed: llm.chosen,
    modelUsed,
  };
}

/** 第 2 步：严格锁定用户确认/手改后的纯口播台词，只让导播模型配好 3D 运镜、阵型与 word_anchor */
export async function directScriptToTimeline(
  req: DirectFromScriptRequest
): Promise<ShowrunnerResult> {
  await loadLocalEnvIfPresent();
  const mode: ShowMode = req.mode ?? 'jiankun-zhuning-talk';
  const includeIntro = req.includeStandardIntro ?? true;
  const res = req.resolution ?? { width: 1920, height: 1080, fps: 60 };
  const allowedSpeakers =
    mode === 'jiankun' ? ['jiankun'] : mode === 'zhuning' ? ['zhuning'] : ['jiankun', 'zhuning'];

  const parsed = parseDialogueScriptText(
    req.scriptText,
    mode === 'zhuning' ? 'zhuning' : 'jiankun'
  );
  if (parsed.lines.length === 0) {
    throw new Error('口播台词为空，请先生成或输入台词（格式：阿琨：... / 小宁子：...）');
  }

  const cast = await loadCastProfiles(req.castPaths);
  const finalTitle = req.title || parsed.title || `阿琨聊球：${req.topic.slice(0, 18)}`;

  // 离线 Mock 导播兜底：把用户每句台词配上平滑的交替机位与战术高亮
  if (req.mock) {
    const camCycle: CameraPreset[] = [
      'broadcast_main',
      'behind_goal_high',
      'tactical_orbit',
      'top_down_2d',
    ];
    const mockRaw: MasterTimeline = {
      schema_version: '1.0.0',
      project_id: `ep_script_${Date.now()}`,
      meta: {
        title: finalTitle,
        resolution: res,
        cast: { jiankun: 'config/cast/jiankun.json', zhuning: 'config/cast/zhuning.json' },
      },
      segments: parsed.lines.map((line, i) => ({
        segment_id: `seg_${String(i + 1).padStart(3, '0')}`,
        dialogue: {
          speaker_id: line.speaker_id,
          text: line.text,
          emotion: line.speaker_id === 'zhuning' ? 'playful' : 'engaged',
          pause_after_ms: 280,
        },
        audio: {
          status: 'pending',
          abs_start_ms: null,
          abs_end_ms: null,
          duration_ms: null,
          word_timestamps: [],
        },
        layout: { mode: 'tactics_full' },
        tactics_cues: [
          {
            cue_id: `cam_${i + 1}`,
            trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
            action: 'set_camera',
            params: {
              preset: camCycle[i % camCycle.length],
              target_zone: i % 2 === 0 ? 'CENTER_CIRCLE' : 'MID_ATT_LHS',
              duration_ms: 1200,
            },
          },
        ],
        broll_cues: [],
      })),
    };
    return {
      timeline: prependIntroIfNeeded(mockRaw, mode, includeIntro, cast),
      warnings: [],
      providerUsed: 'mock',
      modelUsed: 'offline-mock-director',
    };
  }

  const llm = resolveLlmConfig(req);
  const lockedPayload = parsed.lines.map((l, idx) => ({
    segment_id: `seg_${String(idx + 1).padStart(3, '0')}`,
    speaker_id: l.speaker_id,
    text: l.text,
  }));

  const directorSystem = `你是 JIANKUN 3D 足球战术演播台的「金牌战术导播（Director）」。
编剧和用户已经定稿了所有口播台词。你的**唯一职责**是为这 ${lockedPayload.length} 段定稿台词编排**100% 与台词严丝合缝、绝不错位、画面干净利落**的 3D 战术动画指令，输出严格合法的 MasterTimeline v1.0.0 纯 JSON。

${req.sceneContext ? `【当前 3D 球场真实阵容与颜色（极度重要，绝不能操控错队！）】\n${req.sceneContext}\n` : ''}
【核心铁律 1：统一使用底图精确区号 Z1~Z20，彻底消灭错位！】
- 球场底图上直接印着 1~20 的真实数字，所有 \`move_player\`、\`batch_move_players\`、\`pass_ball\`、\`draw_arrow\`、\`set_camera\` 的 \`target_zone\` **必须优先使用 \`Z1\`~\`Z20\`**（与底图数字绝对一致，不做镜像翻转，人踩哪格、就亮哪格！）：
  - 左端（左禁区深度）：\`Z1\`(左上边)、\`Z2\`(左大禁区)、\`Z3\`(左下边)
  - 左半场（后场/组织区）：上边路 \`Z4\`/\`Z5\`、左肋 \`Z6\`、中路 \`Z7\`、右肋 \`Z8\`、下边路 \`Z9\`/\`Z10\`
  - 右半场（主队从左向右的进攻半场！）：上边路 \`Z11\`/\`Z12\`、**左肋半空间 \`Z13\`**、**黄金14区中路 \`Z14\`**、**右肋半空间 \`Z15\`**、下边路 \`Z16\`/\`Z17\`
  - 右端（对方禁区深度）：\`Z18\`(右上角)、**\`Z20\`(右大禁区)**、\`Z19\`(右下角)
- **高亮格号与球员落位 100% 绑定**：如果这句把球员移去 \`Z12\` 和 \`Z13\`，\`highlight_zone\` 就只能点 \`["12", "13"]\`！**严禁把人移去一个区却点亮另一个对角线区；严禁一次点亮超过 5 个格子！**

【核心铁律 2：认准主角球队，每段只演 1 个清晰教学画面！】
- 先核对上方真实阵容：若蓝衣曼城是主队（\`team="home"\`，左攻右），就**全程操控 \`HOME_*\` 蓝衣曼城**演示瓜迪奥拉 20 区进攻（右半场进攻区 \`Z11\`–\`Z20\`）；若蓝衣曼城是客队（\`team="away"\`，右攻左），则操控 \`AWAY_*\` 攻左半场 \`Z1\`–\`Z10\`。
- **每段切换新概念前必须先 \`clear_annotations\`**（清空上一段残留的箭头、旧高亮和旧聚焦，保持演播室画面干净清爽！）。
- **必须用动作+聚焦把概念“演出来”，而不是原地空喊**：
  1. **演「校队扎堆/挤成一团」**：把主角队 4 名进攻球员用 \`batch_move_players\` 全挤进**同一个格子**（如全塞进 \`Z12\`），点亮 \`["12"]\` 并 \`focus_players\` 聚焦这 4 人，一秒看穿“挤成一坨传不出去”！
  2. **演「瓜迪奥拉 20 区五通道拉开（3-2-5）」**：切 \`top_down_2d\` 全景俯视，把蓝衣 5 名前场精准分散站进五条不同通道（例如左攻右时：多库 \`HOME_LW\`→\`Z12\`、福登 \`HOME_AM\`→\`Z13\`、哈兰德 \`HOME_CF\`→\`Z20\`或\`Z14\`、恩佐 \`HOME_DM2\`→\`Z15\`、塞梅尼奥 \`HOME_RW\`→\`Z17\`，双后腰护在 \`Z6\`/\`Z8\`），点亮核心通道 \`["13","14","15"]\`！
  3. **演「铁律：纵道最多 2 人 / 横线最多 3 人」**：直接用 \`focus_players\` 聚焦**同一条纵道上的 2 个人**（例如 \`Z5\`+\`Z12\` 的 2 人，点亮 \`["5","12"]\`）或**同一条横线上的 3 个人**（例如 \`Z13\`+\`Z14\`+\`Z15\` 的 3 人，点亮 \`["13","14","15"]\`），让观众直接数人头看懂铁律！
  4. **演「强侧吸引 → 弱侧空当转移 → 绝杀」**：先让球和蓝衣在强侧 \`Z12\`/\`Z13\` 配合（聚焦 2~3 人），然后点亮弱侧空当 \`["17"]\`（或 \`["16","17"]\`），用 \`pass_ball\` + 黄色长传箭头 \`draw_arrow(from_player_id -> to_player_id, color:"#fbbf24")\` 直接打到弱侧边锋，再传进 \`Z20\` 中锋完成致命一击！

【硬红线】
1. 必须严格输出与输入完全一致的 ${lockedPayload.length} 个 segments，**严禁增删段落，严禁改写 dialogue.text 的任何一个字**！
2. 严禁输出像素坐标！空间位置优先用 \`Z1\`~\`Z20\`，合法 ZoneId 列表：${VALID_ZONES.join(', ')}
3. 5 大语义机位 preset：${VALID_CAMERA_PRESETS.join(', ')}（默认用 top_down_2d / broadcast_main / behind_goal_high / tactical_orbit 展现多人空间，慎用 player_vision_ots）。
4. 可用 tactics_cues.action 规范：
   ${JSON.stringify(DIRECTOR_TOOL_SPEC, null, 2)}
5. 所有 audio 字段固定为 { "status": "pending", "abs_start_ms": null, "abs_end_ms": null, "duration_ms": null, "word_timestamps": [] }，所有 resolved_abs_ms 为 null。
6. 每个 tactics_cues 元素的标准结构示例（trigger 必须包含 type 字段）：
   {
     "cue_id": "cue_1_1",
     "trigger": { "type": "word_anchor", "match_text": "挤成一团", "offset_ms": 0, "resolved_abs_ms": null },
     "action": "batch_move_players",
     "params": {
       "duration_ms": 1000,
       "intents": [
         { "player_id": "HOME_LW", "team": "home", "target_zone": "Z12" },
         { "player_id": "HOME_AM", "team": "home", "target_zone": "Z12" },
         { "player_id": "HOME_CF", "team": "home", "target_zone": "Z12" },
         { "player_id": "HOME_DM2", "team": "home", "target_zone": "Z12" }
       ],
       "focus_players": ["HOME_LW", "HOME_AM", "HOME_CF", "HOME_DM2"]
     }
   }`;

  const directorUser = `节目主题：${req.topic}
节目标题：${finalTitle}
目标分辨率：${res.width}x${res.height}@${res.fps}fps

以下为已定稿台词（请逐段配齐 3D 运镜 tactics_cues 并直接输出合法 MasterTimeline JSON）：
${JSON.stringify(lockedPayload, null, 2)}`;

  let rawJsonText: string;
  let modelUsed = llm.model;
  if (llm.chosen === 'gemini') {
    const r = await callGeminiJson(directorSystem, directorUser, llm.apiKey, llm.model, 0.35);
    rawJsonText = r.text;
    modelUsed = r.modelUsed;
  } else {
    rawJsonText = await callOpenAiJson(
      directorSystem,
      directorUser,
      llm.apiKey,
      llm.baseUrl,
      llm.model,
      0.35
    );
  }

  const rawObj = JSON.parse(stripJsonFences(rawJsonText)) as Record<string, unknown>;
  // 强制回填用户定稿的每一字台词和说话人，确保 100% 忠实于用户手改文本
  if (Array.isArray(rawObj.segments)) {
    const rawSegs = rawObj.segments as Array<Record<string, unknown>>;
    rawObj.segments = lockedPayload.map((locked, idx) => {
      const existing = rawSegs[idx] && typeof rawSegs[idx] === 'object' ? rawSegs[idx] : {};
      const exDlg =
        existing.dialogue && typeof existing.dialogue === 'object'
          ? (existing.dialogue as Record<string, unknown>)
          : {};
      return {
        ...existing,
        segment_id: locked.segment_id,
        dialogue: {
          ...exDlg,
          speaker_id: locked.speaker_id,
          text: locked.text,
        },
      };
    });
  }

  const { timeline, warnings } = sanitizeAndValidateTimeline(rawObj, allowedSpeakers);
  timeline.meta.title = finalTitle;
  return {
    timeline: prependIntroIfNeeded(timeline, mode, includeIntro, cast),
    warnings,
    providerUsed: llm.chosen,
    modelUsed,
  };
}

/** 测试当前配置的大模型 API 连通性（极小 Token 消耗） */
export async function testLlmConnection(override?: {
  provider?: ShowrunnerProvider;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}): Promise<{ ok: true; provider: 'gemini' | 'openai'; model: string; latencyMs: number; reply: string }> {
  await loadLocalEnvIfPresent();
  const llm = resolveLlmConfig(override ?? {});
  const t0 = Date.now();
  let reply = '';
  let usedModel = llm.model;

  if (llm.chosen === 'gemini') {
    const r = await callGeminiText(
      'You are a connection test probe.',
      'Reply with exactly OK',
      llm.apiKey,
      llm.model,
      0
    );
    reply = r.text;
    usedModel = r.modelUsed;
  } else {
    reply = await callOpenAiText(
      'You are a connection test probe.',
      'Reply with exactly OK',
      llm.apiKey,
      llm.baseUrl,
      llm.model,
      0,
      16
    );
  }

  return {
    ok: true,
    provider: llm.chosen,
    model: usedModel,
    latencyMs: Date.now() - t0,
    reply: reply.slice(0, 40),
  };
}

// ==========================================
// 7. 直接运行 CLI 入口
// ==========================================

async function runCli(): Promise<void> {
  const args = process.argv.slice(2);
  const topicParts: string[] = [];
  let mock = false;
  let mode: ShowMode = 'jiankun-zhuning-talk';
  let outFile = '';

  for (const arg of args) {
    if (arg === '--mock') mock = true;
    else if (arg.startsWith('--mode=')) mode = arg.slice(7) as ShowMode;
    else if (arg.startsWith('--out=')) outFile = arg.slice(6);
    else topicParts.push(arg);
  }

  const topic = topicParts.join(' ').trim() || '边后卫内收怎么帮球队打穿低位 4-4-2 防守';
  console.log(`🎬 总编导启动 | 主题: ${topic} | 模式: ${mode}${mock ? ' (离线 Mock)' : ''}`);

  const result = await generateShowScript({ topic, mode, mock });

  const targetOut =
    outFile || resolve(PROJECT_ROOT, 'out/scripts', `${result.timeline.project_id}.draft.json`);
  await mkdir(dirname(targetOut), { recursive: true });
  await writeFile(targetOut, JSON.stringify(result.timeline, null, 2), 'utf-8');

  console.log(`✅ 剧本草案已生成 (${result.providerUsed}/${result.modelUsed})`);
  console.log(`📄 输出路径: ${targetOut}`);
  console.log(`🗣️ 段落数: ${result.timeline.segments.length}`);
  if (result.warnings.length > 0) {
    console.log('⚠️ 协议守门员自动修复提醒:');
    for (const w of result.warnings) console.log('  -', w);
  }
  for (const seg of result.timeline.segments) {
    console.log(
      `  [${seg.segment_id}] ${seg.dialogue.speaker_id}: ${seg.dialogue.text} (cues=${seg.tactics_cues.length})`
    );
  }
}

const isDirectEntry =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isDirectEntry) {
  runCli().catch((err) => {
    console.error('❌ 总编导生成失败:', err);
    process.exit(1);
  });
}
