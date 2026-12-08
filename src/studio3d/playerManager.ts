import * as THREE from 'three';
import {
  pitchPctToWorld,
  type PlayerPosture,
  type StudioBall,
  type StudioPlayer,
} from './types.js';
import type { Point, TeamSide } from '../director/tacticalMapper.js';

interface PlayerVisual {
  data: StudioPlayer;
  root: THREE.Group;
  jerseyMesh: THREE.Mesh;
  jerseyMaterial: THREE.MeshLambertMaterial;
  shadowMesh: THREE.Mesh;
  roleSprite: THREE.Sprite;
  nameSprite: THREE.Sprite;
  baseColorHex: string;
}

interface ActiveMove {
  targetId: string; // player id or '__ball__'
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startTime: number;
  durationMs: number;
}

export class PlayerManager {
  public readonly group = new THREE.Group();
  public readonly ballGroup = new THREE.Group();

  private readonly visuals = new Map<string, PlayerVisual>();
  private readonly focusedIds = new Set<string>();
  private readonly activeMoves: ActiveMove[] = [];

  private homeColor: string;
  private awayColor: string;
  private posture: PlayerPosture = 'tilted';
  private scaleFactor = 1.0;
  private ball: StudioBall = { x: 50, y: 50, visible: true };
  private ballMesh: THREE.Mesh;

  constructor(homeColor = '#e11d48', awayColor = '#38bdf8') {
    this.homeColor = homeColor;
    this.awayColor = awayColor;

    // 创建 3D 足球 + 柔和阴影
    const ballTex = this.createBallTexture();
    const ballMat = new THREE.MeshLambertMaterial({ map: ballTex });
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 16), ballMat);
    this.ballMesh.position.y = 0.62;
    this.ballMesh.castShadow = true;
    this.ballMesh.userData = { isBall: true };

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.72, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false })
    );
    ballShadow.rotation.order = 'YXZ';
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.position.y = 0.03;

    this.ballGroup.add(this.ballMesh, ballShadow);
    this.group.add(this.ballGroup);
    this.syncBallPosition();
  }

  public getTeamColors(): { home: string; away: string } {
    return { home: this.homeColor, away: this.awayColor };
  }

  public setTeamColor(team: TeamSide, hex: string): void {
    if (team === 'home') this.homeColor = hex;
    else this.awayColor = hex;
    for (const v of this.visuals.values()) {
      if (v.data.team === team && !v.data.color) {
        this.rebuildPlayerAppearance(v);
      }
    }
    this.applyFocusVisuals();
  }

  public setPosture(posture: PlayerPosture): void {
    this.posture = posture;
    for (const v of this.visuals.values()) {
      this.applyPostureToVisual(v);
    }
  }

  public getPosture(): PlayerPosture {
    return this.posture;
  }

  public setScale(scale: number): void {
    this.scaleFactor = Math.max(0.6, Math.min(1.8, scale));
    this.applyFocusVisuals();
  }

  public getScale(): number {
    return this.scaleFactor;
  }

  public setPlayers(players: StudioPlayer[]): void {
    this.clearPlayers();
    for (const p of players) {
      this.addPlayer(p);
    }
    this.applyFocusVisuals();
  }

  public clearPlayers(): void {
    for (const v of this.visuals.values()) {
      this.disposeVisual(v);
      this.group.remove(v.root);
    }
    this.visuals.clear();
    this.focusedIds.clear();
  }

  public addPlayer(player: StudioPlayer): void {
    if (this.visuals.has(player.id)) {
      this.updatePlayer(player.id, player);
      return;
    }

    const root = new THREE.Group();
    root.userData = { playerId: player.id };

    const colorHex = player.color ?? (player.team === 'home' ? this.homeColor : this.awayColor);
    const jerseyTex = this.createMatteJerseyTexture(colorHex, player.number);
    // 审美红线：清爽哑光，禁止亚克力反光与透明塑料壳
    const jerseyMaterial = new THREE.MeshLambertMaterial({
      map: jerseyTex,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const jerseyGeo = new THREE.PlaneGeometry(2.7, 2.9);
    const jerseyMesh = new THREE.Mesh(jerseyGeo, jerseyMaterial);
    jerseyMesh.userData = { playerId: player.id };

    // 脚下柔和深色圆底阴影（绝不使用刺眼黄圈或双层框）
    const shadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(1.35, 24),
      new THREE.MeshBasicMaterial({
        color: 0x020617,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    shadowMesh.rotation.order = 'YXZ';
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.03;

    const roleSprite = this.createFramelessTextSprite(player.role, colorHex, 44, true);
    const nameSprite = this.createFramelessTextSprite(player.name, colorHex, 40, false);

    root.add(shadowMesh, jerseyMesh, roleSprite, nameSprite);
    this.group.add(root);

    const visual: PlayerVisual = {
      data: { ...player },
      root,
      jerseyMesh,
      jerseyMaterial,
      shadowMesh,
      roleSprite,
      nameSprite,
      baseColorHex: colorHex,
    };

    const w = pitchPctToWorld({ x: player.x, y: player.y });
    root.position.set(w.x, 0, w.z);
    this.applyPostureToVisual(visual);
    this.visuals.set(player.id, visual);
    this.applyFocusVisuals();
  }

  public removePlayer(id: string): void {
    const v = this.visuals.get(id);
    if (!v) return;
    this.disposeVisual(v);
    this.group.remove(v.root);
    this.visuals.delete(id);
    this.focusedIds.delete(id);
    this.applyFocusVisuals();
  }

  public updatePlayer(id: string, patch: Partial<StudioPlayer>): void {
    const v = this.visuals.get(id);
    if (!v) return;
    v.data = { ...v.data, ...patch };
    const w = pitchPctToWorld({ x: v.data.x, y: v.data.y });
    v.root.position.set(w.x, 0, w.z);

    if (
      patch.number !== undefined ||
      patch.role !== undefined ||
      patch.name !== undefined ||
      patch.color !== undefined ||
      patch.team !== undefined
    ) {
      this.rebuildPlayerAppearance(v);
    }
    this.applyFocusVisuals();
  }

  public getPlayer(id: string): StudioPlayer | null {
    const v = this.visuals.get(id);
    return v ? { ...v.data } : null;
  }

  public getAllPlayers(): StudioPlayer[] {
    return Array.from(this.visuals.values()).map((v) => ({ ...v.data }));
  }

  public getPickableObjects(): THREE.Object3D[] {
    const objs: THREE.Object3D[] = [this.ballMesh];
    for (const v of this.visuals.values()) {
      objs.push(v.jerseyMesh);
    }
    return objs;
  }

  public setBallPosition(pt: Point, visible = true): void {
    this.ball = { x: pt.x, y: pt.y, visible };
    this.syncBallPosition();
  }

  public getBall(): StudioBall {
    return { ...this.ball };
  }

  /** 平滑移动球员或足球 */
  public animateMove(targetId: string, to: Point, durationMs = 900): void {
    let fromX = 50;
    let fromY = 50;
    if (targetId === '__ball__') {
      fromX = this.ball.x;
      fromY = this.ball.y;
    } else {
      const v = this.visuals.get(targetId);
      if (!v) return;
      fromX = v.data.x;
      fromY = v.data.y;
    }
    // 覆盖同目标旧动画
    const existingIdx = this.activeMoves.findIndex((m) => m.targetId === targetId);
    if (existingIdx >= 0) this.activeMoves.splice(existingIdx, 1);

    if (durationMs <= 16) {
      if (targetId === '__ball__') this.setBallPosition(to, true);
      else this.updatePlayer(targetId, { x: to.x, y: to.y });
      return;
    }

    this.activeMoves.push({
      targetId,
      fromX,
      fromY,
      toX: to.x,
      toY: to.y,
      startTime: performance.now(),
      durationMs,
    });
  }

  /** 电影级明暗聚焦（单人/多人），无黄圈无外框 */
  public setFocus(ids: string[]): void {
    this.focusedIds.clear();
    for (const id of ids) {
      if (this.visuals.has(id)) this.focusedIds.add(id);
    }
    this.applyFocusVisuals();
  }

  public toggleFocus(id: string, multi = false): void {
    if (!this.visuals.has(id)) return;
    if (!multi) {
      if (this.focusedIds.size === 1 && this.focusedIds.has(id)) {
        this.focusedIds.clear();
      } else {
        this.focusedIds.clear();
        this.focusedIds.add(id);
      }
    } else {
      if (this.focusedIds.has(id)) this.focusedIds.delete(id);
      else this.focusedIds.add(id);
    }
    this.applyFocusVisuals();
  }

  public clearFocus(): void {
    this.focusedIds.clear();
    this.applyFocusVisuals();
  }

  public getFocusedIds(): string[] {
    return Array.from(this.focusedIds);
  }

  public tick(camera: THREE.Camera, nowMs: number): boolean {
    let moved = false;

    // 1. 驱动球员/足球平滑插值
    for (let i = this.activeMoves.length - 1; i >= 0; i--) {
      const m = this.activeMoves[i];
      const rawT = Math.min(1, (nowMs - m.startTime) / m.durationMs);
      const t = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
      const cx = m.fromX + (m.toX - m.fromX) * t;
      const cy = m.fromY + (m.toY - m.fromY) * t;
      if (m.targetId === '__ball__') {
        this.ball.x = cx;
        this.ball.y = cy;
        this.syncBallPosition();
      } else {
        const v = this.visuals.get(m.targetId);
        if (v) {
          v.data.x = cx;
          v.data.y = cy;
          const w = pitchPctToWorld({ x: cx, y: cy });
          v.root.position.set(w.x, 0, w.z);
        }
      }
      moved = true;
      if (rawT >= 1) this.activeMoves.splice(i, 1);
    }

    // 2. billboard 模式下球衣始终朝向镜头
    if (this.posture === 'billboard') {
      for (const v of this.visuals.values()) {
        v.jerseyMesh.quaternion.copy(camera.quaternion);
      }
    }

    return moved;
  }

  private applyPostureToVisual(v: PlayerVisual): void {
    const j = v.jerseyMesh;
    j.rotation.set(0, 0, 0);
    if (this.posture === 'flat') {
      j.rotation.order = 'YXZ';
      j.rotation.x = -Math.PI / 2;
      j.position.set(0, 0.08, 0);
      v.roleSprite.position.set(0, 0.55, -2.05);
      v.nameSprite.position.set(0, 0.55, 2.05);
    } else if (this.posture === 'tilted') {
      // 微倾 35° 立牌（面向南侧主看台 +Z）
      j.rotation.order = 'YXZ';
      j.rotation.x = -(35 * Math.PI) / 180;
      j.position.set(0, 1.32, 0);
      v.roleSprite.position.set(0, 3.05, 0);
      v.nameSprite.position.set(0, 0.38, 1.65);
    } else {
      j.position.set(0, 1.55, 0);
      v.roleSprite.position.set(0, 3.35, 0);
      v.nameSprite.position.set(0, 0.35, 1.45);
    }
  }

  private applyFocusVisuals(): void {
    const hasFocus = this.focusedIds.size > 0;
    for (const [id, v] of this.visuals.entries()) {
      const isFocused = !hasFocus || this.focusedIds.has(id);
      if (isFocused) {
        const boost = hasFocus ? 1.12 : 1.0;
        v.root.scale.setScalar(this.scaleFactor * boost);
        v.jerseyMaterial.color.setRGB(1, 1, 1);
        v.jerseyMaterial.opacity = 1.0;
        v.roleSprite.visible = Boolean(v.data.role);
        v.nameSprite.visible = Boolean(v.data.name);
        (v.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.52;
      } else {
        // 审美红线：无关球员压暗至 ~22% 亮度、轻微缩小并隐藏文字标签
        v.root.scale.setScalar(this.scaleFactor * 0.9);
        v.jerseyMaterial.color.setRGB(0.22, 0.22, 0.24);
        v.jerseyMaterial.opacity = 0.88;
        v.roleSprite.visible = false;
        v.nameSprite.visible = false;
        (v.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.2;
      }
    }
  }

  private rebuildPlayerAppearance(v: PlayerVisual): void {
    const colorHex =
      v.data.color ?? (v.data.team === 'home' ? this.homeColor : this.awayColor);
    v.baseColorHex = colorHex;

    v.jerseyMaterial.map?.dispose();
    v.jerseyMaterial.map = this.createMatteJerseyTexture(colorHex, v.data.number);
    v.jerseyMaterial.needsUpdate = true;

    v.root.remove(v.roleSprite, v.nameSprite);
    (v.roleSprite.material as THREE.SpriteMaterial).map?.dispose();
    (v.roleSprite.material as THREE.SpriteMaterial).dispose();
    (v.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
    (v.nameSprite.material as THREE.SpriteMaterial).dispose();

    v.roleSprite = this.createFramelessTextSprite(v.data.role, colorHex, 44, true);
    v.nameSprite = this.createFramelessTextSprite(v.data.name, colorHex, 40, false);
    v.root.add(v.roleSprite, v.nameSprite);
    this.applyPostureToVisual(v);
  }

  /** 绘制清爽哑光立体球衣（带细腻竖条纹、领口/袖口滚边与居中大号白色号码） */
  private createMatteJerseyTexture(hexColor: string, number: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 280;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 球衣外轮廓路径
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(88, 28); // 左领口
    ctx.quadraticCurveTo(128, 52, 168, 28); // 领口弧线
    ctx.lineTo(228, 66); // 右肩
    ctx.lineTo(212, 126); // 右袖口外侧
    ctx.lineTo(186, 114); // 右腋下
    ctx.lineTo(184, 252); // 右下摆
    ctx.lineTo(72, 252); // 左下摆
    ctx.lineTo(70, 114); // 左腋下
    ctx.lineTo(44, 126); // 左袖口外侧
    ctx.lineTo(28, 66); // 左肩
    ctx.closePath();

    ctx.fillStyle = hexColor;
    ctx.fill();

    // 细腻哑光竖条纹（裁切在球衣内）
    ctx.clip();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.10)';
    for (let x = 32; x < 230; x += 24) {
      ctx.fillRect(x, 20, 10, 240);
    }
    // 顶部柔和自然受光渐变（非反光塑料，而是布料立体感）
    const shade = ctx.createLinearGradient(0, 24, 0, 256);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    shade.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 256, 280);
    ctx.restore();

    // 领口与袖口清爽滚边
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(88, 30);
    ctx.quadraticCurveTo(128, 54, 168, 30);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(44, 124);
    ctx.lineTo(29, 68);
    ctx.moveTo(212, 124);
    ctx.lineTo(227, 68);
    ctx.stroke();

    // 居中大号白色号码
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 94px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.fillText(String(number), 128, 152);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** 无框同色文字 Sprite（严格不画背景框） */
  private createFramelessTextSprite(
    text: string,
    hexColor: string,
    fontSize: number,
    bold: boolean
  ): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 84;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (text) {
      ctx.font = `${bold ? '800' : '700'} ${fontSize}px "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // 柔和暗影保证在任意草坪亮度下清晰可读，但无底框
      ctx.shadowColor = 'rgba(2, 6, 23, 0.92)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = hexColor;
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(5.4, 1.42, 1);
    sprite.renderOrder = 20;
    return sprite;
  }

  private createBallTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#0f172a';
    for (let x = 24; x < 256; x += 52) {
      for (let y = 24; y < 128; y += 52) {
        ctx.beginPath();
        ctx.arc(x + ((y / 52) % 2) * 24, y, 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private syncBallPosition(): void {
    const w = pitchPctToWorld({ x: this.ball.x, y: this.ball.y });
    this.ballGroup.position.set(w.x, 0, w.z);
    this.ballGroup.visible = this.ball.visible;
  }

  private disposeVisual(v: PlayerVisual): void {
    v.jerseyMesh.geometry.dispose();
    v.jerseyMaterial.map?.dispose();
    v.jerseyMaterial.dispose();
    v.shadowMesh.geometry.dispose();
    (v.shadowMesh.material as THREE.Material).dispose();
    (v.roleSprite.material as THREE.SpriteMaterial).map?.dispose();
    (v.roleSprite.material as THREE.SpriteMaterial).dispose();
    (v.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
    (v.nameSprite.material as THREE.SpriteMaterial).dispose();
  }

  public dispose(): void {
    this.clearPlayers();
  }
}
