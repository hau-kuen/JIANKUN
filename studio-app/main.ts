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
loadPreset('mun_mci');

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

// ============ 5. 管线驱动与导出 ============
const txtTimeline = $<HTMLTextAreaElement>('txtTimeline');
const apiBadge = $<HTMLDivElement>('apiBadge');
const inpTopic = $<HTMLInputElement>('inpTopic');
const selShowMode = $<HTMLSelectElement>('selShowMode');
const inpSegCount = $<HTMLInputElement>('inpSegCount');
const chkRealTts = $<HTMLInputElement>('chkRealTts');
const btnProduceLive = $<HTMLButtonElement>('btnProduceLive');
const btnProduceMock = $<HTMLButtonElement>('btnProduceMock');

txtTimeline.value = JSON.stringify(DEMO_MASTER_TIMELINE, null, 2);

async function checkLocalApiHealth(): Promise<void> {
  try {
    const resp = await fetch('/api/health');
    if (!resp.ok) throw new Error('offline');
    const data = (await resp.json()) as {
      readyForLiveShowrunner: boolean;
      readyForGeminiTts: boolean;
    };
    if (data.readyForLiveShowrunner && data.readyForGeminiTts) {
      apiBadge.className = 'status-pill ready';
      apiBadge.textContent = '● 本地出片服务已就绪：大模型编导 + Gemini 原生真声 TTS 可用';
    } else if (data.readyForLiveShowrunner) {
      apiBadge.className = 'status-pill ready';
      apiBadge.textContent = '● 本地编导 API 已就绪（未配 GEMINI_API_KEY，配音将自动使用浏览器试听）';
    } else {
      apiBadge.className = 'status-pill warn';
      apiBadge.textContent = '● 本地服务在线：暂未在 .env 配置密钥，一键生成将自动走离线样例模式';
    }
  } catch {
    apiBadge.className = 'status-pill';
    apiBadge.textContent = '○ 静态预览模式（运行 npm run studio 可启用一键 AI 编导与配音服务）';
  }
}

void checkLocalApiHealth();

async function runProduce(forceMock: boolean): Promise<void> {
  const topic = inpTopic.value.trim();
  if (!topic) {
    hudStatus.textContent = '请先输入战术选题或比赛题目';
    return;
  }

  btnProduceLive.disabled = true;
  btnProduceMock.disabled = true;
  hudStatus.textContent = forceMock
    ? '正在生成阿琨 & 小宁子离线样例剧本...'
    : '总编导正在写剧本并合成阿琨 & 小宁子配音，请稍候...';

  try {
    const resp = await fetch('/api/produce', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic,
        mode: selShowMode.value,
        segmentCount: Number(inpSegCount.value) || 8,
        synthesizeVoice: chkRealTts.checked,
        mock: forceMock,
      }),
    });
    const data = (await resp.json()) as {
      ok: boolean;
      error?: string;
      timeline?: MasterTimeline;
      providerUsed?: string;
      voiceMode?: string;
      cacheHits?: number;
      synthesized?: number;
    };

    if (!resp.ok || !data.ok || !data.timeline) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }

    txtTimeline.value = JSON.stringify(data.timeline, null, 2);
    const voiceSummary =
      data.voiceMode === 'gemini-tts'
        ? `Gemini真声(新合成${data.synthesized ?? 0}/缓存${data.cacheHits ?? 0})`
        : '浏览器语音试听';
    hudStatus.textContent = `出片就绪 [${data.providerUsed} | ${voiceSummary}]，开始有声播演...`;
    await studio.playTimeline(data.timeline);
    hudStatus.textContent = `播演完成：${data.timeline.meta.title}`;
  } catch (err) {
    hudStatus.textContent = `一键出片失败：${(err as Error).message}`;
  } finally {
    btnProduceLive.disabled = false;
    btnProduceMock.disabled = false;
  }
}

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
