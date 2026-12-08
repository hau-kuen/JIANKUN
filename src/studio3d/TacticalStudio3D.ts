import * as THREE from 'three';
import { PitchBuilder } from './pitchBuilder.js';
import { PlayerManager } from './playerManager.js';
import { CameraRig } from './cameraRig.js';
import { AnnotationLayer } from './annotationLayer.js';
import { TimelineAdapter } from './timelineAdapter.js';
import { StudioExporter } from './exporter.js';
import { StudioAudioPlayer } from './audioPlayer.js';
import { planFormationForTeam } from '../director/formations.js';
import {
  getZoneLabelAt,
  worldToPitchPct,
  type AnnotationToolId,
  type BroadcastCameraId,
  type CameraEasing,
  type CameraMotionPresetId,
  type HighlightSemanticPreset,
  type PitchConfig,
  type PlayerPosture,
  type StudioOptions,
  type StudioPlayer,
  type SubtitleOverlayState,
  type TacticalOverlays,
  type TacticalStudioPlugin,
} from './types.js';
import type { CameraPreset, MasterTimeline, TacticsCue } from '../types/timeline.js';
import type { Point, TeamSide } from '../director/tacticalMapper.js';

/**
 * 可复用的 3D 足球战术运镜演播台核心插件（零 UI 耦合）
 * 既可独立挂载到任意 Web 容器手动操控，也可直接接收 JIANKUN MasterTimeline 自动播演与录片
 */
export class TacticalStudio3D implements TacticalStudioPlugin {
  private readonly options: StudioOptions;
  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private pitchBuilder: PitchBuilder;
  private playerManager: PlayerManager;
  private cameraRig: CameraRig | null = null;
  private annotationLayer: AnnotationLayer;
  private timelineAdapter = new TimelineAdapter();
  private exporter = new StudioExporter();
  private audioPlayer = new StudioAudioPlayer();

  private rafId: number | null = null;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private activeTool: AnnotationToolId = 'drag';
  private activeColor = '#38bdf8';
  private chainDashed = false;
  private draggingId: string | null = null; // player id or '__ball__'
  private pendingPoints: Point[] = [];
  private pendingPlayerIds: string[] = [];
  private selectedPlayerId: string | null = null;

  private subtitle: SubtitleOverlayState = {
    visible: false,
    speaker: '',
    text: '',
    speaking: false,
  };

  private resizeObserver: ResizeObserver | null = null;

  constructor(options: StudioOptions = {}) {
    this.options = options;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060c17);

    // 演播室三点柔光（无刺眼高光，保留哑光布料层次）
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.95);
    const dir = new THREE.DirectionalLight(0xffffff, 0.72);
    dir.position.set(22, 65, 36);
    this.scene.add(hemi, dir);

    this.pitchBuilder = new PitchBuilder({
      zoneSystem: options.initialZoneSystem ?? '20-zone',
      theme: options.initialTheme ?? 'deep_blue',
      brightness: 1.0,
      zoneNumberOpacity: 0.22,
      showChannelGuides: false,
      showWatermark: true,
      watermarkText: options.watermarkText ?? '亦嘉光诚',
      showAttackDirection: true,
      highlightedZones: [],
    });

    this.playerManager = new PlayerManager(
      options.homeColor ?? '#e11d48',
      options.awayColor ?? '#38bdf8'
    );
    this.annotationLayer = new AnnotationLayer();

    this.scene.add(this.pitchBuilder.group, this.annotationLayer.group, this.playerManager.group);
  }

  public mount(container: HTMLElement): void {
    if (this.container) this.destroy();
    this.container = container;

    const width = Math.max(320, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true, // 支持 PNG 截图与 MediaRecorder 合成
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    this.cameraRig = new CameraRig(this.renderer.domElement, width / height);
    this.bindPointerEvents(this.renderer.domElement);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  public resize(): void {
    if (!this.container || !this.renderer || !this.cameraRig) return;
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(240, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.cameraRig.setAspect(w / h);
  }

  public destroy(): void {
    this.timelineAdapter.stop();
    this.audioPlayer.dispose();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.cameraRig?.dispose();
    this.cameraRig = null;
    this.pitchBuilder.dispose();
    this.playerManager.dispose();
    this.annotationLayer.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.container = null;
  }

  // ============== 球场配置 API ==============
  public getPitchConfig(): PitchConfig {
    return this.pitchBuilder.getConfig();
  }

  public updatePitchConfig(partial: Partial<PitchConfig>): void {
    this.pitchBuilder.updateConfig(partial);
    this.options.onStateChange?.();
  }

  public applyHighlightPreset(preset: HighlightSemanticPreset): void {
    this.pitchBuilder.applyHighlightPreset(preset);
    this.options.onStateChange?.();
  }

  // ============== 球员与足球 API ==============
  public setPlayers(players: StudioPlayer[]): void {
    this.playerManager.setPlayers(players);
    this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public getPlayers(): StudioPlayer[] {
    return this.playerManager.getAllPlayers();
  }

  public addPlayer(player: StudioPlayer): void {
    this.playerManager.addPlayer(player);
    this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public removePlayer(id: string): void {
    this.playerManager.removePlayer(id);
    if (this.selectedPlayerId === id) {
      this.selectedPlayerId = null;
      this.options.onPlayerSelected?.(null);
    }
    this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public updatePlayer(id: string, patch: Partial<StudioPlayer>): void {
    this.playerManager.updatePlayer(id, patch);
    this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public setTeamColor(team: TeamSide, hex: string): void {
    this.playerManager.setTeamColor(team, hex);
    this.options.onStateChange?.();
  }

  public setPlayerPosture(posture: PlayerPosture): void {
    this.playerManager.setPosture(posture);
    this.options.onStateChange?.();
  }

  public setPlayerScale(scale: number): void {
    this.playerManager.setScale(scale);
    this.options.onStateChange?.();
  }

  public setBallPosition(pt: Point, visible = true): void {
    this.playerManager.setBallPosition(pt, visible);
  }

  /** 将指定球队一键丝滑切换至标准阵型（4-3-3 / 4-4-2 / 4-2-3-1 / 3-2-5 / 3-4-3 / 5-3-2） */
  public setFormation(team: TeamSide, formation: string, durationMs = 1100): void {
    const plan = planFormationForTeam(team, formation, this.playerManager.getAllPlayers());
    for (const p of plan.createdPlayers) {
      this.playerManager.addPlayer(p);
    }
    for (const m of plan.moves) {
      this.playerManager.animateMove(m.playerId, m.to, durationMs);
    }
    this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public setFocus(playerIds: string[]): void {
    this.playerManager.setFocus(playerIds);
    this.options.onStateChange?.();
  }

  public clearFocus(): void {
    this.playerManager.clearFocus();
    this.options.onStateChange?.();
  }

  public getFocusedIds(): string[] {
    return this.playerManager.getFocusedIds();
  }

  // ============== 机位与运镜 API ==============
  public setCameraPreset(preset: CameraPreset, targetPoint?: Point, durationMs = 1200): void {
    this.cameraRig?.moveToSemanticPreset(preset, targetPoint, durationMs);
  }

  public setBroadcastCamera(id: BroadcastCameraId, durationMs = 950): void {
    this.cameraRig?.moveToBroadcast(id, durationMs);
  }

  public playCameraMotion(
    id: CameraMotionPresetId,
    durationMs = 3000,
    easing: CameraEasing = 'smooth'
  ): void {
    this.cameraRig?.playMotionPreset(id, durationMs, easing);
  }

  public setCameraMicroDrift(enabled: boolean): void {
    this.cameraRig?.setMicroDrift(enabled);
  }

  public setCameraKeyframeA(): void {
    this.cameraRig?.setKeyframeA();
  }

  public setCameraKeyframeB(): void {
    this.cameraRig?.setKeyframeB();
  }

  public playCameraAB(durationMs = 2600, easing: CameraEasing = 'smooth'): boolean {
    return this.cameraRig?.playAB(durationMs, easing) ?? false;
  }

  // ============== 标注工具与实时战术层 API ==============
  public setTool(tool: AnnotationToolId): void {
    this.finishPendingMultiPoint();
    this.activeTool = tool;
    this.pendingPoints = [];
    this.pendingPlayerIds = [];
    this.options.onStateChange?.();
  }

  public getTool(): AnnotationToolId {
    return this.activeTool;
  }

  public setAnnotationColor(hex: string): void {
    this.activeColor = hex;
  }

  public setChainDashed(dashed: boolean): void {
    this.chainDashed = dashed;
  }

  public undoAnnotation(): boolean {
    const ok = this.annotationLayer.undo(this.playerManager.getAllPlayers());
    if (ok) this.options.onStateChange?.();
    return ok;
  }

  public clearAnnotations(): void {
    this.pendingPoints = [];
    this.pendingPlayerIds = [];
    this.annotationLayer.clear(this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public finishPendingMultiPoint(): void {
    const players = this.playerManager.getAllPlayers();
    if (this.activeTool === 'formation_chain' && this.pendingPlayerIds.length >= 2) {
      this.annotationLayer.addAnnotation(
        {
          id: `chain_${Date.now()}`,
          type: 'formation_chain',
          color: this.activeColor,
          playerIds: [...this.pendingPlayerIds],
          dashed: this.chainDashed,
        },
        players
      );
    } else if (this.activeTool === 'closed_polygon' && this.pendingPlayerIds.length >= 3) {
      this.annotationLayer.addAnnotation(
        {
          id: `poly_${Date.now()}`,
          type: 'closed_polygon',
          color: this.activeColor,
          playerIds: [...this.pendingPlayerIds],
        },
        players
      );
    }
    this.pendingPoints = [];
    this.pendingPlayerIds = [];
    this.options.onStateChange?.();
  }

  public setTacticalOverlays(patch: Partial<TacticalOverlays>): void {
    this.annotationLayer.setOverlays(patch, this.playerManager.getAllPlayers());
    this.options.onStateChange?.();
  }

  public getTacticalOverlays(): TacticalOverlays {
    return this.annotationLayer.getOverlays();
  }

  // ============== JIANKUN 时间轴与指令总线 API ==============
  public dispatch(cue: TacticsCue): void {
    this.timelineAdapter.dispatchCue(cue, this.createDispatchTarget());
  }

  public playTimeline(timeline: MasterTimeline): Promise<void> {
    return this.timelineAdapter.playTimeline(timeline, this.createDispatchTarget());
  }

  public stopTimeline(): void {
    this.timelineAdapter.stop();
    this.audioPlayer.stop();
    this.subtitle = { visible: false, speaker: '', text: '', speaking: false };
    this.options.onStateChange?.();
  }

  public setSubtitle(speaker: string, text: string, speaking = true): void {
    this.subtitle = { visible: Boolean(text), speaker, text, speaking };
    this.options.onStateChange?.();
  }

  public getSubtitle(): SubtitleOverlayState {
    return { ...this.subtitle };
  }

  // ============== PNG / WebM 导出 API ==============
  public exportPng(filename?: string): string {
    if (!this.renderer) throw new Error('Studio not mounted');
    return this.exporter.exportPng(this.renderer.domElement, this.subtitle, filename);
  }

  public startRecording(audioStream?: MediaStream): void {
    if (!this.renderer) throw new Error('Studio not mounted');
    const stream = audioStream ?? this.audioPlayer.getAudioStream();
    this.exporter.startRecording(this.renderer.domElement, this.subtitle, stream);
    this.options.onStateChange?.();
  }

  public async stopRecording(): Promise<Blob> {
    const blob = await this.exporter.stopRecording(true);
    this.options.onStateChange?.();
    return blob;
  }

  public isRecording(): boolean {
    return this.exporter.recording;
  }

  // ============== 内部渲染循环与交互 ==============
  private startLoop(): void {
    const loop = (nowMs: number) => {
      this.rafId = requestAnimationFrame(loop);
      if (!this.renderer || !this.cameraRig) return;

      this.cameraRig.tick(nowMs);
      const playersMoved = this.playerManager.tick(this.cameraRig.camera, nowMs);
      if (playersMoved) {
        this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
      }
      this.annotationLayer.tick(nowMs);
      this.renderer.render(this.scene, this.cameraRig.camera);

      if (this.exporter.recording) {
        this.exporter.drawCompositeFrame(this.renderer.domElement, this.subtitle, nowMs);
      }
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private bindPointerEvents(dom: HTMLCanvasElement): void {
    dom.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || !this.cameraRig) return;
      this.updatePointer(ev, dom);
      this.raycaster.setFromCamera(this.pointer, this.cameraRig.camera);

      const hits = this.raycaster.intersectObjects(this.playerManager.getPickableObjects(), false);
      const hitObj = hits[0]?.object;
      const hitPlayerId = hitObj?.userData?.playerId as string | undefined;
      const hitBall = Boolean(hitObj?.userData?.isBall);

      // 工具 ①：拖拽排阵
      if (this.activeTool === 'drag') {
        if (hitBall) {
          this.draggingId = '__ball__';
          this.cameraRig.controls.enabled = false;
          return;
        }
        if (hitPlayerId) {
          this.draggingId = hitPlayerId;
          this.selectedPlayerId = hitPlayerId;
          this.cameraRig.controls.enabled = false;
          this.options.onPlayerSelected?.(this.playerManager.getPlayer(hitPlayerId));
          return;
        }
        // 点击草坪柔和点亮分区（按住 Alt 键或双击以外单击草坪）
        const pt = this.raycastGroundPct();
        if (pt && ev.shiftKey) {
          const key = this.pitchBuilder.getZoneKeyAtPct(pt.x, pt.y);
          this.pitchBuilder.toggleZoneHighlight(key);
          this.options.onZoneClicked?.(getZoneLabelAt(pt, this.pitchBuilder.getConfig().zoneSystem));
        }
        return;
      }

      // 工具 ①：电影级明暗聚焦（按住 Shift 支持多人组合聚焦）
      if (this.activeTool === 'focus') {
        if (hitPlayerId) {
          this.playerManager.toggleFocus(hitPlayerId, ev.shiftKey);
          this.selectedPlayerId = hitPlayerId;
          this.options.onPlayerSelected?.(this.playerManager.getPlayer(hitPlayerId));
          this.options.onStateChange?.();
        } else {
          this.playerManager.clearFocus();
          this.options.onStateChange?.();
        }
        return;
      }

      // 工具 ①：演播聚光灯（绑定球员）
      if (this.activeTool === 'spotlight' && hitPlayerId) {
        this.annotationLayer.addAnnotation(
          {
            id: `spot_${Date.now()}`,
            type: 'spotlight',
            color: this.activeColor,
            playerIds: [hitPlayerId],
          },
          this.playerManager.getAllPlayers()
        );
        this.options.onStateChange?.();
        return;
      }

      // 工具 ④：绑定球员的阵型链 / 封闭多边形 / 间距标尺
      if (
        this.activeTool === 'formation_chain' ||
        this.activeTool === 'closed_polygon' ||
        this.activeTool === 'distance_ruler'
      ) {
        if (!hitPlayerId) return;
        this.pendingPlayerIds.push(hitPlayerId);
        if (this.activeTool === 'distance_ruler' && this.pendingPlayerIds.length === 2) {
          this.annotationLayer.addAnnotation(
            {
              id: `ruler_${Date.now()}`,
              type: 'distance_ruler',
              color: this.activeColor,
              playerIds: [...this.pendingPlayerIds],
            },
            this.playerManager.getAllPlayers()
          );
          this.pendingPlayerIds = [];
          this.options.onStateChange?.();
        } else if (this.activeTool === 'formation_chain' && this.pendingPlayerIds.length >= 8) {
          this.finishPendingMultiPoint();
        } else if (this.activeTool === 'closed_polygon' && this.pendingPlayerIds.length >= 5) {
          this.finishPendingMultiPoint();
        }
        return;
      }

      // 工具 ②③：落点草坪坐标标注
      const pt = this.raycastGroundPct();
      if (!pt) return;

      if (this.activeTool === 'space_ellipse') {
        this.annotationLayer.addAnnotation(
          {
            id: `ellipse_${Date.now()}`,
            type: 'space_ellipse',
            color: this.activeColor,
            points: [pt],
            radiusX: 8.5,
            radiusY: 5.8,
          },
          this.playerManager.getAllPlayers()
        );
        this.options.onStateChange?.();
        return;
      }

      this.pendingPoints.push(pt);
      if (this.pendingPoints.length === 2) {
        const type = this.activeTool as 'pass_arrow' | 'run_arrow' | 'vision_cone' | 'zone_rect';
        this.annotationLayer.addAnnotation(
          {
            id: `${type}_${Date.now()}`,
            type,
            color: this.activeColor,
            points: [...this.pendingPoints],
          },
          this.playerManager.getAllPlayers()
        );
        this.pendingPoints = [];
        this.options.onStateChange?.();
      }
    });

    dom.addEventListener('pointermove', (ev) => {
      if (!this.draggingId || !this.cameraRig) return;
      this.updatePointer(ev, dom);
      this.raycaster.setFromCamera(this.pointer, this.cameraRig.camera);
      const pt = this.raycastGroundPct();
      if (!pt) return;

      if (this.draggingId === '__ball__') {
        this.playerManager.setBallPosition(pt, true);
      } else {
        this.playerManager.updatePlayer(this.draggingId, { x: pt.x, y: pt.y });
        this.annotationLayer.syncWithPlayers(this.playerManager.getAllPlayers());
        const updated = this.playerManager.getPlayer(this.draggingId);
        if (updated) {
          const zoneLabel = getZoneLabelAt(pt, this.pitchBuilder.getConfig().zoneSystem);
          this.options.onPlayerMoved?.(updated, zoneLabel);
        }
      }
    });

    window.addEventListener('pointerup', () => {
      if (this.draggingId && this.cameraRig) {
        this.draggingId = null;
        this.cameraRig.controls.enabled = true;
      }
    });

    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        this.setTool('drag');
      } else if (ev.key === 'Enter') {
        this.finishPendingMultiPoint();
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        this.undoAnnotation();
      }
    });
  }

  private updatePointer(ev: PointerEvent, dom: HTMLCanvasElement): void {
    const rect = dom.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastGroundPct(): Point | null {
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.groundPlane, hit);
    if (!ok) return null;
    return worldToPitchPct(hit.x, hit.z);
  }

  private createDispatchTarget() {
    return {
      setCameraPreset: (preset: CameraPreset, pt?: Point, ms?: number) =>
        this.setCameraPreset(preset, pt, ms),
      setFormation: (team: TeamSide, formation: string, ms?: number) =>
        this.setFormation(team, formation, ms),
      movePlayer: (id: string, to: Point, ms?: number) =>
        this.playerManager.animateMove(id, to, ms),
      passBall: (to: Point, ms?: number) => this.playerManager.animateMove('__ball__', to, ms),
      setFocus: (ids: string[]) => this.setFocus(ids),
      clearFocus: () => this.clearFocus(),
      highlightZoneKey: (key: string) => this.pitchBuilder.toggleZoneHighlight(key),
      clearZoneHighlights: () => this.pitchBuilder.applyHighlightPreset('clear'),
      drawPassArrow: (from: Point, to: Point, color = '#38bdf8', dashed = false) =>
        this.annotationLayer.addAnnotation(
          {
            id: `cue_arrow_${Date.now()}_${Math.random()}`,
            type: dashed ? 'run_arrow' : 'pass_arrow',
            color,
            points: [from, to],
          },
          this.playerManager.getAllPlayers()
        ),
      clearAnnotations: () => this.clearAnnotations(),
      setSubtitle: (speaker: string, text: string, speaking: boolean) =>
        this.setSubtitle(speaker, text, speaking),
      clearSubtitle: () => this.setSubtitle('', '', false),
      playSegmentAudio: (speaker: string, text: string, audioUrl?: string) => {
        void this.audioPlayer.playSegment(speaker, text, audioUrl);
      },
      stopAudio: () => this.audioPlayer.stop(),
      getPlayers: () => this.getPlayers(),
    };
  }
}
