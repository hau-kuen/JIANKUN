import {
  TacticalStudio3D,
  type AnnotationToolId,
  type BroadcastCameraId,
  type CameraEasing,
  type CameraMotionPresetId,
  type HighlightSemanticPreset,
  type PitchTheme,
  type PitchZoneSystem,
  type PlayerPosture,
  type StudioPlayer,
} from '@studio3d/index.js';
import type { MasterTimeline } from '@types-core/timeline.js';
import { DEMO_MASTER_TIMELINE, SCENE_PRESETS, type ScenePresetId } from './presets.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const canvasHost = $<HTMLDivElement>('canvasHost');
const hudStatus = $<HTMLSpanElement>('hudStatus');
const hudZone = $<HTMLSpanElement>('hudZone');
const playerEditor = $<HTMLDivElement>('playerEditor');
const subtitleBar = $<HTMLDivElement>('subtitleBar');
const subSpeaker = $<HTMLSpanElement>('subSpeaker');
const subText = $<HTMLSpanElement>('subText');

let selectedPlayer: StudioPlayer | null = null;
let customPlayerSeq = 1;
let currentPresetId: ScenePresetId = 'mci_mun';

const studio = new TacticalStudio3D({
  initialTheme: 'deep_blue',
  initialZoneSystem: '20-zone',
  watermarkText: '亦嘉光诚',
  onPlayerSelected: (p) => {
    selectedPlayer = p;
    renderPlayerEditor();
  },
  onPlayerMoved: (p, zoneLabel) => {
    hudZone.textContent = `${p.name} (#${p.number} ${p.role}) → ${zoneLabel}`;
  },
  onZoneClicked: (zoneLabel) => {
    hudZone.textContent = `切换高亮：${zoneLabel}`;
  },
  onStateChange: () => {
    syncSubtitleUI();
  },
});

studio.mount(canvasHost);
loadPreset('mci_mun');

// 将实例挂到 window，便于外部脚本或浏览器自动化直接驱动
(window as unknown as { __JIANKUN_STUDIO__: TacticalStudio3D }).__JIANKUN_STUDIO__ = studio;

// ============ 侧边栏折叠与标签切换 ============
const sidebar = $<HTMLElement>('sidebar');
const btnExpand = $<HTMLButtonElement>('btnExpand');

$<HTMLButtonElement>('btnCollapse').addEventListener('click', () => {
  sidebar.classList.add('collapsed');
  btnExpand.classList.remove('hidden');
  setTimeout(() => studio.resize(), 220);
});

btnExpand.addEventListener('click', () => {
  sidebar.classList.remove('collapsed');
  btnExpand.classList.add('hidden');
  setTimeout(() => studio.resize(), 220);
});

document.querySelectorAll<HTMLButtonElement>('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const key = tab.dataset.tab!;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === tab));
    document
      .querySelectorAll<HTMLElement>('.panel')
      .forEach((p) => p.classList.toggle('active', p.dataset.panel === key));
  });
});

// ============ 1. 运镜面板 ============
const inpCamDur = $<HTMLInputElement>('inpCamDur');
const lblCamDur = $<HTMLSpanElement>('lblCamDur');
const selCamEasing = $<HTMLSelectElement>('selCamEasing');

inpCamDur.addEventListener('input', () => {
  lblCamDur.textContent = `${Number(inpCamDur.value).toFixed(1)}s`;
});

document.querySelectorAll<HTMLButtonElement>('[data-motion]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.motion as CameraMotionPresetId;
    const durMs = Number(inpCamDur.value) * 1000;
    const easing = selCamEasing.value as CameraEasing;
    studio.playCameraMotion(id, durMs, easing);
    hudStatus.textContent = `执行预设运镜：${btn.textContent}`;
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.cam as BroadcastCameraId;
    studio.setBroadcastCamera(id, 900);
    hudStatus.textContent = `切至机位：${btn.textContent}`;
  });
});

$<HTMLButtonElement>('btnSetA').addEventListener('click', () => {
  studio.setCameraKeyframeA();
  hudStatus.textContent = '已记录自定义运镜起点 A';
});
$<HTMLButtonElement>('btnSetB').addEventListener('click', () => {
  studio.setCameraKeyframeB();
  hudStatus.textContent = '已记录自定义运镜终点 B';
});
$<HTMLButtonElement>('btnPlayAB').addEventListener('click', () => {
  const ok = studio.playCameraAB(Number(inpCamDur.value) * 1000, selCamEasing.value as CameraEasing);
  hudStatus.textContent = ok ? '正在播放 A → B 自定义运镜' : '请先分别点击「设起点 A」和「设终点 B」';
});
$<HTMLInputElement>('chkMicroDrift').addEventListener('change', (e) => {
  studio.setCameraMicroDrift((e.target as HTMLInputElement).checked);
});

// ============ 2. 球场面板 ============
document.querySelectorAll<HTMLButtonElement>('[data-zone-sys]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sys = btn.dataset.zoneSys as PitchZoneSystem;
    studio.updatePitchConfig({ zoneSystem: sys, highlightedZones: [] });
    setActiveChip('[data-zone-sys]', btn);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const theme = btn.dataset.theme as PitchTheme;
    studio.updatePitchConfig({ theme });
    setActiveChip('[data-theme]', btn);
  });
});

$<HTMLInputElement>('inpBright').addEventListener('input', (e) => {
  const val = Number((e.target as HTMLInputElement).value);
  $<HTMLSpanElement>('lblBright').textContent = `${Math.round(val * 100)}%`;
  studio.updatePitchConfig({ brightness: val });
});

$<HTMLInputElement>('inpNumOp').addEventListener('input', (e) => {
  const val = Number((e.target as HTMLInputElement).value);
  $<HTMLSpanElement>('lblNumOp').textContent = `${Math.round(val * 100)}%`;
  studio.updatePitchConfig({ zoneNumberOpacity: val });
});

document.querySelectorAll<HTMLButtonElement>('[data-hl]').forEach((btn) => {
  btn.addEventListener('click', () => {
    studio.applyHighlightPreset(btn.dataset.hl as HighlightSemanticPreset);
  });
});

$<HTMLInputElement>('chkGuides').addEventListener('change', (e) => {
  studio.updatePitchConfig({ showChannelGuides: (e.target as HTMLInputElement).checked });
});
$<HTMLInputElement>('chkWatermark').addEventListener('change', (e) => {
  studio.updatePitchConfig({ showWatermark: (e.target as HTMLInputElement).checked });
});
$<HTMLInputElement>('chkAttackDir').addEventListener('change', (e) => {
  studio.updatePitchConfig({ showAttackDirection: (e.target as HTMLInputElement).checked });
});

// ============ 3. 球员面板 ============
function loadPreset(id: ScenePresetId): void {
  currentPresetId = id;
  const preset = SCENE_PRESETS[id];
  studio.setTeamColor('home', preset.homeColor);
  studio.setTeamColor('away', preset.awayColor);
  $<HTMLInputElement>('inpHomeColor').value = preset.homeColor;
  $<HTMLInputElement>('inpAwayColor').value = preset.awayColor;
  studio.setPlayers(preset.players);
  studio.setBallPosition(preset.ball, true);
  selectedPlayer = null;
  renderPlayerEditor();
}

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    loadPreset(btn.dataset.preset as ScenePresetId);
    setActiveChip('[data-preset]', btn);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-formation]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const team = ($<HTMLSelectElement>('selFormTeam').value === 'away' ? 'away' : 'home') as
      | 'home'
      | 'away';
    const formation = btn.dataset.formation!;
    studio.setFormation(team, formation, 1100);
    hudStatus.textContent = `${team === 'home' ? '主队' : '客队'}已切换至 ${formation} 阵型`;
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-posture]').forEach((btn) => {
  btn.addEventListener('click', () => {
    studio.setPlayerPosture(btn.dataset.posture as PlayerPosture);
    setActiveChip('[data-posture]', btn);
  });
});

$<HTMLInputElement>('inpScale').addEventListener('input', (e) => {
  const val = Number((e.target as HTMLInputElement).value);
  $<HTMLSpanElement>('lblScale').textContent = `${val.toFixed(2)}x`;
  studio.setPlayerScale(val);
});

$<HTMLInputElement>('inpHomeColor').addEventListener('input', (e) => {
  studio.setTeamColor('home', (e.target as HTMLInputElement).value);
});
$<HTMLInputElement>('inpAwayColor').addEventListener('input', (e) => {
  studio.setTeamColor('away', (e.target as HTMLInputElement).value);
});

$<HTMLButtonElement>('btnAddHome').addEventListener('click', () => {
  const id = `HOME_NEW_${customPlayerSeq++}`;
  studio.addPlayer({ id, team: 'home', number: 19, role: 'CM', name: '新主队员', x: 45, y: 50 });
});
$<HTMLButtonElement>('btnAddAway').addEventListener('click', () => {
  const id = `AWAY_NEW_${customPlayerSeq++}`;
  studio.addPlayer({ id, team: 'away', number: 19, role: 'CM', name: '新客队员', x: 55, y: 50 });
});
$<HTMLButtonElement>('btnClearFocus').addEventListener('click', () => {
  studio.clearFocus();
  hudStatus.textContent = '已恢复全员 100% 亮度';
});

function renderPlayerEditor(): void {
  if (!selectedPlayer) {
    playerEditor.innerHTML = '<div class="hint">在球场点击任意球员即可编辑或聚焦</div>';
    return;
  }
  const p = selectedPlayer;
  playerEditor.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
      <label class="hint">号码<input id="edNum" type="number" value="${p.number}" /></label>
      <label class="hint">位置<input id="edRole" type="text" value="${p.role}" /></label>
    </div>
    <label class="hint" style="display:block;margin-top:6px">名字<input id="edName" type="text" value="${p.name}" /></label>
    <div class="btn-grid-2" style="margin-top:8px">
      <button id="edFocus" class="btn primary">独占聚焦</button>
      <button id="edDelete" class="btn danger">删除球员</button>
    </div>
  `;

  $<HTMLInputElement>('edNum').addEventListener('change', (e) => {
    studio.updatePlayer(p.id, { number: Number((e.target as HTMLInputElement).value) || 0 });
  });
  $<HTMLInputElement>('edRole').addEventListener('change', (e) => {
    studio.updatePlayer(p.id, { role: (e.target as HTMLInputElement).value.trim() });
  });
  $<HTMLInputElement>('edName').addEventListener('change', (e) => {
    studio.updatePlayer(p.id, { name: (e.target as HTMLInputElement).value.trim() });
  });
  $<HTMLButtonElement>('edFocus').addEventListener('click', () => {
    studio.setFocus([p.id]);
    hudStatus.textContent = `电影级聚焦：${p.name} (#${p.number})`;
  });
  $<HTMLButtonElement>('edDelete').addEventListener('click', () => {
    studio.removePlayer(p.id);
  });
}

// ============ 4. 标注工具面板 ============
document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tool = btn.dataset.tool as AnnotationToolId;
    studio.setTool(tool);
    setActiveChip('[data-tool]', btn);
    hudStatus.textContent = `当前工具：${btn.textContent}（Esc 退出，Ctrl+Z 撤销）`;
  });
});

$<HTMLInputElement>('inpAnnoColor').addEventListener('input', (e) => {
  studio.setAnnotationColor((e.target as HTMLInputElement).value);
});
$<HTMLInputElement>('chkChainDash').addEventListener('change', (e) => {
  studio.setChainDashed((e.target as HTMLInputElement).checked);
});
$<HTMLButtonElement>('btnFinishChain').addEventListener('click', () => {
  studio.finishPendingMultiPoint();
});
$<HTMLButtonElement>('btnUndo').addEventListener('click', () => {
  studio.undoAnnotation();
});
$<HTMLButtonElement>('btnClearAnno').addEventListener('click', () => {
  studio.clearAnnotations();
});

$<HTMLInputElement>('chkHomeOffside').addEventListener('change', (e) => {
  studio.setTacticalOverlays({ showHomeOffsideLine: (e.target as HTMLInputElement).checked });
});
$<HTMLInputElement>('chkAwayOffside').addEventListener('change', (e) => {
  studio.setTacticalOverlays({ showAwayOffsideLine: (e.target as HTMLInputElement).checked });
});
$<HTMLInputElement>('chkHomeHull').addEventListener('change', (e) => {
  studio.setTacticalOverlays({ showHomeCompactHull: (e.target as HTMLInputElement).checked });
});
$<HTMLInputElement>('chkAwayHull').addEventListener('change', (e) => {
  studio.setTacticalOverlays({ showAwayCompactHull: (e.target as HTMLInputElement).checked });
});

// ============ 5. 模型控制面板、两步编导与导出 ============
const txtTimeline = $<HTMLTextAreaElement>('txtTimeline');
const txtScriptDraft = $<HTMLTextAreaElement>('txtScriptDraft');
const apiBadge = $<HTMLDivElement>('apiBadge');
const inpTopic = $<HTMLInputElement>('inpTopic');
const selShowMode = $<HTMLSelectElement>('selShowMode');
const inpSegCount = $<HTMLInputElement>('inpSegCount');
const chkPolish = $<HTMLInputElement>('chkPolish');
const chkRealTts = $<HTMLInputElement>('chkRealTts');
const btnGenDraft = $<HTMLButtonElement>('btnGenDraft');
const btnDirectProduce = $<HTMLButtonElement>('btnDirectProduce');
const btnProduceLive = $<HTMLButtonElement>('btnProduceLive');
const btnProduceMock = $<HTMLButtonElement>('btnProduceMock');

// 模型设置抽屉与控件
const btnToggleModelDrawer = $<HTMLButtonElement>('btnToggleModelDrawer');
const modelDrawer = $<HTMLDivElement>('modelDrawer');
const modelPillDot = $<HTMLSpanElement>('modelPillDot');
const modelPillText = $<HTMLSpanElement>('modelPillText');
const cfgShortTag = $<HTMLSpanElement>('cfgShortTag');
const selLlmPreset = $<HTMLSelectElement>('selLlmPreset');
const inpLlmKey = $<HTMLInputElement>('inpLlmKey');
const lblLlmKeyState = $<HTMLSpanElement>('lblLlmKeyState');
const rowVoiceKey = $<HTMLDivElement>('rowVoiceKey');
const inpVoiceKey = $<HTMLInputElement>('inpVoiceKey');
const lblVoiceKeyState = $<HTMLSpanElement>('lblVoiceKeyState');
const inpLlmModel = $<HTMLInputElement>('inpLlmModel');
const inpLlmBaseUrl = $<HTMLInputElement>('inpLlmBaseUrl');
const inpProxy = $<HTMLInputElement>('inpProxy');
const btnSaveCfg = $<HTMLButtonElement>('btnSaveCfg');
const btnTestCfg = $<HTMLButtonElement>('btnTestCfg');
const cfgFeedback = $<HTMLDivElement>('cfgFeedback');

btnToggleModelDrawer.addEventListener('click', () => {
  const isNowOpen = !modelDrawer.classList.toggle('hidden');
  btnToggleModelDrawer.classList.toggle('open', isNowOpen);
});

interface PresetMeta {
  id: string;
  label: string;
  engine: 'gemini' | 'openai';
  baseUrl: string;
  defaultModel: string;
}

interface SafeConfigSnapshot {
  preset: string;
  presetLabel: string;
  engine: 'gemini' | 'openai';
  baseUrl: string;
  model: string;
  proxy: string;
  hasLlmKey: boolean;
  llmKeyMasked: string;
  hasGeminiKey: boolean;
  geminiKeyMasked: string;
  readyForLiveShowrunner: boolean;
  readyForGeminiTts: boolean;
  presets: PresetMeta[];
}

let loadedPresets: PresetMeta[] = [];
let currentDraftTitle = '';

const PRESET_TEAM_LABELS: Record<ScenePresetId, { home: string; away: string }> = {
  mci_mun: { home: '蓝衣曼城', away: '红衣曼联' },
  mun_mci: { home: '红衣曼联', away: '蓝衣曼城' },
  ars_liv: { home: '红衣阿森纳', away: '绿衣利物浦' },
  '325_442': { home: '红衣进攻方(3-2-5)', away: '蓝衣防守方(4-4-2)' },
  empty: { home: '红衣主队', away: '蓝衣客队' },
};

/** 采集当前 3D 球场真实两队颜色、进攻方向与球员名单，供编剧与导播精准选队，绝不操控错队 */
function buildCurrentSceneContext(): string {
  const labels = PRESET_TEAM_LABELS[currentPresetId] ?? { home: '主队', away: '客队' };
  const players = studio.getPlayers();
  const homeList = players
    .filter((p) => p.team === 'home')
    .map((p) => `${p.id}(#${p.number} ${p.role} ${p.name})`)
    .join(', ');
  const awayList = players
    .filter((p) => p.team === 'away')
    .map((p) => `${p.id}(#${p.number} ${p.role} ${p.name})`)
    .join(', ');
  const zoneSys = studio.getPitchConfig().zoneSystem;
  return [
    `当前球场分区底图：${zoneSys === '20-zone' ? '瓜迪奥拉 20 区' : '18 区'}`,
    `- 主队 (team="home")：${labels.home}，进攻方向【从左向右】（进攻半场为 13/14/15/20 区）。球员：${homeList || '无'}`,
    `- 客队 (team="away")：${labels.away}，进攻方向【从右向左】（进攻半场为 6/7/8/2 区）。球员：${awayList || '无'}`,
  ].join('\n');
}

const DRAFT_STORAGE_KEY = 'jiankun_studio_last_script_draft_v1';
const TOPIC_STORAGE_KEY = 'jiankun_studio_last_topic_v1';

// 自动恢复上次未播完/手改过的口播草稿，刷新网页永不丢稿
try {
  const savedDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
  if (savedDraft) txtScriptDraft.value = savedDraft;
  const savedTopic = localStorage.getItem(TOPIC_STORAGE_KEY);
  if (savedTopic) inpTopic.value = savedTopic;
} catch {
  // 忽略隐私模式存储限制
}

txtScriptDraft.addEventListener('input', () => {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, txtScriptDraft.value);
  } catch {
    // ignore
  }
});

inpTopic.addEventListener('input', () => {
  try {
    localStorage.setItem(TOPIC_STORAGE_KEY, inpTopic.value);
  } catch {
    // ignore
  }
});

function formatVoiceWarningTip(warnings?: string[], fallbackCount?: number): string {
  if (!fallbackCount || fallbackCount <= 0) return '';
  const joined = (warnings ?? []).join(' ');
  if (joined.includes('location is not supported')) {
    return ` ⚠️ ${fallbackCount}段配音被地区拦截（请把 Clash 节点切到日本/新加坡/美国）`;
  }
  if (joined.includes('429') || joined.includes('quota') || joined.includes('RESOURCE_EXHAUSTED')) {
    return ` ⚠️ ${fallbackCount}段触发免费层日限额(429)已自动兜底，绑定付费结算可解除`;
  }
  return ` ⚠️ ${fallbackCount}段配音异常已切浏览器兜底`;
}

txtTimeline.value = JSON.stringify(DEMO_MASTER_TIMELINE, null, 2);

function applyPresetUi(presetId: string, overwriteFields: boolean): void {
  const meta = loadedPresets.find((p) => p.id === presetId);
  rowVoiceKey.classList.toggle('hidden', presetId === 'gemini');
  if (meta && overwriteFields) {
    inpLlmModel.value = meta.defaultModel;
    inpLlmBaseUrl.value = meta.baseUrl;
  }
}

async function loadStudioConfig(): Promise<void> {
  try {
    const resp = await fetch('/api/config');
    if (!resp.ok) throw new Error('offline');
    const data = (await resp.json()) as { ok: boolean; config: SafeConfigSnapshot };
    if (!data.ok || !data.config) throw new Error('invalid');

    const cfg = data.config;
    loadedPresets = cfg.presets ?? [];
    selLlmPreset.value = cfg.preset;
    inpLlmModel.value = cfg.model;
    inpLlmBaseUrl.value = cfg.baseUrl;
    inpProxy.value = cfg.proxy;
    inpLlmKey.value = '';
    inpVoiceKey.value = '';
    applyPresetUi(cfg.preset, false);

    lblLlmKeyState.textContent = cfg.hasLlmKey
      ? `（已存 ${cfg.llmKeyMasked || '本地免密'}）`
      : '（未填）';
    lblVoiceKeyState.textContent = cfg.hasGeminiKey
      ? `（已就绪 ${cfg.geminiKeyMasked}）`
      : '（未填，将用浏览器兜底）';
    cfgShortTag.textContent = `${cfg.preset.toUpperCase()} · ${cfg.model}`;
    const presetShort =
      cfg.preset === 'deepseek'
        ? 'DeepSeek'
        : cfg.preset === 'gemini'
          ? 'Gemini'
          : cfg.preset === 'qwen'
            ? 'Qwen'
            : cfg.preset.toUpperCase();
    modelPillText.textContent = `⚙️ ${presetShort}`;
    modelPillDot.classList.toggle('ready', cfg.readyForLiveShowrunner);

    if (!cfg.readyForLiveShowrunner) {
      modelDrawer.classList.remove('hidden');
      btnToggleModelDrawer.classList.add('open');
    }

    if (cfg.readyForLiveShowrunner && cfg.readyForGeminiTts) {
      apiBadge.className = 'status-pill ready';
      apiBadge.textContent = `● 已就绪：写稿 [${cfg.preset}/${cfg.model}] + 配音 [阿琨/小宁子原声]`;
    } else if (cfg.readyForLiveShowrunner) {
      apiBadge.className = 'status-pill ready';
      apiBadge.textContent = `● 写稿已就绪 [${cfg.preset}/${cfg.model}]（配音将使用浏览器试听）`;
    } else {
      apiBadge.className = 'status-pill warn';
      apiBadge.textContent = '● 本地服务在线：请在下方选择服务商并填入 API Key';
    }
  } catch {
    apiBadge.className = 'status-pill';
    apiBadge.textContent = '○ 静态预览模式（双击「启动演播台.bat」启用本地服务）';
    cfgShortTag.textContent = '离线';
    modelPillText.textContent = '⚙️ 离线';
    modelPillDot.classList.remove('ready');
  }
}

selLlmPreset.addEventListener('change', () => {
  applyPresetUi(selLlmPreset.value, true);
  cfgFeedback.textContent = '已切换服务商预设，贴上 API Key 后点「保存设置」即可生效。';
});

btnSaveCfg.addEventListener('click', async () => {
  btnSaveCfg.disabled = true;
  cfgFeedback.textContent = '正在写入本机 .env 并热加载配置...';
  try {
    const resp = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preset: selLlmPreset.value,
        llmKey: inpLlmKey.value.trim() || undefined,
        geminiVoiceKey: inpVoiceKey.value.trim() || undefined,
        model: inpLlmModel.value.trim() || undefined,
        baseUrl: inpLlmBaseUrl.value.trim() || undefined,
        proxy: inpProxy.value.trim(),
      }),
    });
    const data = (await resp.json()) as { ok: boolean; error?: string };
    if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    await loadStudioConfig();
    cfgFeedback.textContent = '✅ 已保存并热生效（无需重启），可直接点「测试连接」或开始写稿。';
  } catch (err) {
    cfgFeedback.textContent = `❌ 保存失败：${(err as Error).message}`;
  } finally {
    btnSaveCfg.disabled = false;
  }
});

btnTestCfg.addEventListener('click', async () => {
  btnTestCfg.disabled = true;
  cfgFeedback.textContent = '正在测试写稿大模型 API 连通性...';
  try {
    const resp = await fetch('/api/config/test', { method: 'POST' });
    const data = (await resp.json()) as {
      ok: boolean;
      error?: string;
      provider?: string;
      model?: string;
      latencyMs?: number;
    };
    if (!resp.ok || !data.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    cfgFeedback.textContent = `✅ 连通成功：${data.provider} / ${data.model}（耗时 ${data.latencyMs}ms）`;
  } catch (err) {
    cfgFeedback.textContent = `❌ 连通失败：${(err as Error).message}`;
  } finally {
    btnTestCfg.disabled = false;
  }
});

void loadStudioConfig();

// 启动时自动载入本地最新一期已合成成片，刷新后直接点「▶ 播演时间轴」即可回放
async function loadLatestHydratedEpisode(): Promise<void> {
  try {
    const resp = await fetch('/api/scripts/latest');
    if (!resp.ok) return;
    const data = (await resp.json()) as { ok: boolean; timeline?: MasterTimeline | null };
    if (!data.ok || !data.timeline) return;
    txtTimeline.value = JSON.stringify(data.timeline, null, 2);
    currentDraftTitle = data.timeline.meta.title;
    // 把正片台词（跳过固定片头）同步进台词编辑框
    const bodyLines = data.timeline.segments
      .filter((s) => !s.segment_id.startsWith('intro_'))
      .map((s) => `${s.dialogue.speaker_id === 'zhuning' ? '小宁子' : '阿琨'}：${s.dialogue.text}`)
      .join('\n\n');
    if (bodyLines) {
      txtScriptDraft.value = bodyLines;
      inpTopic.value = data.timeline.meta.title;
    }
    hudStatus.textContent = `已自动载入最新成片：${data.timeline.meta.title}（点左下「▶ 播演时间轴」直接观看）`;
  } catch {
    // 静态预览模式忽略
  }
}

void loadLatestHydratedEpisode();

function setPipelineBusy(busy: boolean): void {
  btnGenDraft.disabled = busy;
  btnDirectProduce.disabled = busy;
  btnProduceLive.disabled = busy;
  btnProduceMock.disabled = busy;
}

// 第 1 步：生成真人感纯口播稿（可先在文本框改字再拍）
async function runGenerateDraft(forceMock: boolean): Promise<void> {
  const topic = inpTopic.value.trim();
  if (!topic) {
    hudStatus.textContent = '请先输入战术选题或比赛题目';
    return;
  }
  setPipelineBusy(true);
  hudStatus.textContent = forceMock
    ? '正在载入离线样例口播稿...'
    : chkPolish.checked
      ? '第 1 步：编剧正在写稿并做「去 AI 味口语润色」...'
      : '第 1 步：编剧正在生成纯口播稿...';

  try {
    const resp = await fetch('/api/script/draft', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        mode: selShowMode.value,
        segmentCount: Number(inpSegCount.value) || 6,
        sceneContext: buildCurrentSceneContext(),
        polish: chkPolish.checked,
        mock: forceMock,
      }),
    });
    const data = (await resp.json()) as {
      ok: boolean;
      error?: string;
      title?: string;
      scriptText?: string;
      polished?: boolean;
      providerUsed?: string;
      modelUsed?: string;
    };
    if (!resp.ok || !data.ok || !data.scriptText) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    currentDraftTitle = data.title ?? '';
    txtScriptDraft.value = data.scriptText;
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, data.scriptText);
      localStorage.setItem(TOPIC_STORAGE_KEY, topic);
    } catch {
      // ignore
    }
    hudStatus.textContent = `口播稿已自动存档 [${data.providerUsed}/${data.modelUsed}${data.polished ? ' · 已去AI味润色' : ''}] — 可直接改字，满意后点「拍成 3D 并开播」`;
  } catch (err) {
    hudStatus.textContent = `写稿失败：${(err as Error).message}`;
  } finally {
    setPipelineBusy(false);
  }
}

// 第 2 步：锁定用户定稿台词 -> 导播转 3D 运镜 -> 配音并开播
async function runDirectAndProduce(forceMock: boolean): Promise<void> {
  const scriptText = txtScriptDraft.value.trim();
  if (!scriptText) {
    hudStatus.textContent = '台词框还是空的，请先点「第 1 步：生成口播稿」或手动输入台词';
    return;
  }
  setPipelineBusy(true);
  hudStatus.textContent = '第 2 步：导播正在配 3D 运镜并 3 路并发合成阿琨 & 小宁子原声...';

  try {
    const resp = await fetch('/api/script/direct-and-produce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: inpTopic.value.trim(),
        title: currentDraftTitle || undefined,
        scriptText,
        sceneContext: buildCurrentSceneContext(),
        mode: selShowMode.value,
        synthesizeVoice: chkRealTts.checked,
        mock: forceMock,
      }),
    });
    const data = (await resp.json()) as {
      ok: boolean;
      error?: string;
      timeline?: MasterTimeline;
      warnings?: string[];
      providerUsed?: string;
      modelUsed?: string;
      voiceMode?: string;
      cacheHits?: number;
      synthesized?: number;
      fallbackCount?: number;
    };
    if (!resp.ok || !data.ok || !data.timeline) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    txtTimeline.value = JSON.stringify(data.timeline, null, 2);
    const voiceSummary =
      data.voiceMode === 'gemini-tts'
        ? `原声WAV(新合成${data.synthesized ?? 0}/缓存${data.cacheHits ?? 0})`
        : '浏览器语音试听';
    const warnTip = formatVoiceWarningTip(data.warnings, data.fallbackCount);
    hudStatus.textContent = `出片就绪 [${data.providerUsed}/${data.modelUsed} | ${voiceSummary}]${warnTip}`;
    await studio.playTimeline(data.timeline);
    hudStatus.textContent = `播演完成：${data.timeline.meta.title}`;
  } catch (err) {
    hudStatus.textContent = `转 3D 并配音失败：${(err as Error).message}`;
  } finally {
    setPipelineBusy(false);
  }
}

async function runProduce(forceMock: boolean): Promise<void> {
  const topic = inpTopic.value.trim();
  if (!topic) {
    hudStatus.textContent = '请先输入战术选题或比赛题目';
    return;
  }

  setPipelineBusy(true);
  hudStatus.textContent = forceMock
    ? '正在生成阿琨 & 小宁子离线样例剧本...'
    : '正在写稿（去AI味）→ 编排 3D 运镜 → 3 路并发合成原声，请稍候...';

  try {
    const resp = await fetch('/api/produce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        mode: selShowMode.value,
        segmentCount: Number(inpSegCount.value) || 6,
        sceneContext: buildCurrentSceneContext(),
        polish: chkPolish.checked,
        synthesizeVoice: chkRealTts.checked,
        mock: forceMock,
      }),
    });
    const data = (await resp.json()) as {
      ok: boolean;
      error?: string;
      timeline?: MasterTimeline;
      scriptText?: string;
      warnings?: string[];
      providerUsed?: string;
      modelUsed?: string;
      voiceMode?: string;
      cacheHits?: number;
      synthesized?: number;
      fallbackCount?: number;
    };

    if (!resp.ok || !data.ok || !data.timeline) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }

    if (data.scriptText) {
      txtScriptDraft.value = data.scriptText;
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, data.scriptText);
      } catch {
        // ignore
      }
    }
    txtTimeline.value = JSON.stringify(data.timeline, null, 2);
    const voiceSummary =
      data.voiceMode === 'gemini-tts'
        ? `原声WAV(新合成${data.synthesized ?? 0}/缓存${data.cacheHits ?? 0})`
        : '浏览器语音试听';
    const warnTip = formatVoiceWarningTip(data.warnings, data.fallbackCount);
    hudStatus.textContent = `出片就绪 [${data.providerUsed}/${data.modelUsed} | ${voiceSummary}]${warnTip}`;
    await studio.playTimeline(data.timeline);
    hudStatus.textContent = `播演完成：${data.timeline.meta.title}`;
  } catch (err) {
    hudStatus.textContent = `一键出片失败：${(err as Error).message}`;
  } finally {
    setPipelineBusy(false);
  }
}

btnGenDraft.addEventListener('click', () => void runGenerateDraft(false));
btnDirectProduce.addEventListener('click', () => void runDirectAndProduce(false));
btnProduceLive.addEventListener('click', () => void runProduce(false));
btnProduceMock.addEventListener('click', () => void runProduce(true));

$<HTMLButtonElement>('btnRunTimeline').addEventListener('click', async () => {
  try {
    const timeline = JSON.parse(txtTimeline.value) as MasterTimeline;
    hudStatus.textContent = `正在播演时间轴：${timeline.meta.title}`;
    await studio.playTimeline(timeline);
    hudStatus.textContent = '时间轴播演完成';
  } catch (err) {
    hudStatus.textContent = `JSON 解析失败：${(err as Error).message}`;
  }
});

$<HTMLButtonElement>('btnStopTimeline').addEventListener('click', () => {
  studio.stopTimeline();
  hudStatus.textContent = '已停止时间轴播演';
});

$<HTMLButtonElement>('btnExportPng').addEventListener('click', () => {
  studio.exportPng();
  hudStatus.textContent = '已导出高清 PNG 截图';
});

const btnRecord = $<HTMLButtonElement>('btnRecord');
btnRecord.addEventListener('click', async () => {
  if (!studio.isRecording()) {
    studio.startRecording();
    btnRecord.textContent = '■ 停止并下载 WebM';
    hudStatus.textContent = '正在录制演播台 WebM 视频...';
  } else {
    await studio.stopRecording();
    btnRecord.textContent = '● 开始录制 WebM';
    hudStatus.textContent = 'WebM 视频已生成并下载';
  }
});

function syncSubtitleUI(): void {
  const sub = studio.getSubtitle();
  if (sub.visible && sub.text) {
    subtitleBar.classList.remove('hidden');
    subSpeaker.textContent =
      sub.speaker === 'jiankun'
        ? '阿琨'
        : sub.speaker === 'zhuning'
          ? '小宁子'
          : sub.speaker.toUpperCase();
    subText.textContent = sub.text;
  } else {
    subtitleBar.classList.add('hidden');
  }
}

function setActiveChip(selector: string, activeBtn: HTMLButtonElement): void {
  document
    .querySelectorAll<HTMLButtonElement>(selector)
    .forEach((b) => b.classList.toggle('active-chip', b === activeBtn));
}
