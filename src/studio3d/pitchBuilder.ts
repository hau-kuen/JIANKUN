import * as THREE from 'three';
import {
  PITCH_LENGTH_M,
  PITCH_WIDTH_M,
  type HighlightSemanticPreset,
  type PitchConfig,
  type PitchTheme,
} from './types.js';

const THEME_PALETTES: Record<
  PitchTheme,
  {
    surround: string;
    stripes: [string, string, string];
    line: string;
    numberColor: string;
    highlightFill: string;
    highlightEdge: string;
    watermark: string;
  }
> = {
  deep_blue: {
    surround: '#08101c',
    stripes: ['#0e1d33', '#12243e', '#162b4a'],
    line: 'rgba(214, 232, 255, 0.78)',
    numberColor: 'rgba(180, 208, 245, 1)',
    highlightFill: 'rgba(56, 189, 248, 0.24)',
    highlightEdge: 'rgba(125, 211, 252, 0.55)',
    watermark: 'rgba(215, 232, 255, 0.26)',
  },
  dark_green: {
    surround: '#07140f',
    stripes: ['#0f2a1f', '#133326', '#173d2e'],
    line: 'rgba(225, 245, 235, 0.78)',
    numberColor: 'rgba(185, 228, 206, 1)',
    highlightFill: 'rgba(52, 211, 153, 0.24)',
    highlightEdge: 'rgba(110, 231, 183, 0.55)',
    watermark: 'rgba(220, 245, 232, 0.24)',
  },
  classic_green: {
    surround: '#122918',
    stripes: ['#1e4d2b', '#235932', '#286439'],
    line: 'rgba(245, 252, 246, 0.86)',
    numberColor: 'rgba(15, 38, 20, 1)',
    highlightFill: 'rgba(96, 165, 250, 0.26)',
    highlightEdge: 'rgba(147, 197, 253, 0.6)',
    watermark: 'rgba(240, 250, 242, 0.28)',
  },
};

const TEX_W = 2048;
const TEX_H = 1326;

// 瓜迪奥拉（Pep Guardiola）经典 20 区精确几何划分（105m × 68m 标准球场，进攻方向左 -> 右）
// 严格对齐 FIFA 大小禁区线：
// 左端禁区排：1（上边）、2（本方大禁区）、3（下边）
// 左半场：上边路 4/5、左肋 6、中路 7、右肋 8、下边路 9/10
// 右半场：上边路 11/12、左肋 13、中路黄金 14 区、右肋 15、下边路 16/17
// 右端禁区排：18（上边）、20（对方大禁区）、19（下边）
const G20_X1 = 16.5 / PITCH_LENGTH_M; // 左大禁区线 (16.5m)
const G20_X2 = (16.5 + PITCH_LENGTH_M / 2) / 2 / PITCH_LENGTH_M; // 左半场边路中点 (34.5m)
const G20_X3 = 0.5; // 中线 (52.5m)
const G20_X4 = (PITCH_LENGTH_M / 2 + (PITCH_LENGTH_M - 16.5)) / 2 / PITCH_LENGTH_M; // 右半场边路中点 (70.5m)
const G20_X5 = (PITCH_LENGTH_M - 16.5) / PITCH_LENGTH_M; // 右大禁区线 (88.5m)

const G20_Y1 = (PITCH_WIDTH_M - 40.32) / 2 / PITCH_WIDTH_M; // 大禁区上边线延伸 (13.84m / 68m ≈ 0.2035)
const G20_Y2 = (PITCH_WIDTH_M - 18.32) / 2 / PITCH_WIDTH_M; // 小禁区上边线延伸 (24.84m / 68m ≈ 0.3653)
const G20_Y3 = 1 - G20_Y2; // 小禁区下边线延伸 (≈ 0.6347)
const G20_Y4 = 1 - G20_Y1; // 大禁区下边线延伸 (≈ 0.7965)

interface GuardiolaZoneRect {
  key: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** 上下镜像对称且任意相邻两区零撞色的三色草坪编号 */
  toneIdx: 0 | 1 | 2;
}

const GUARDIOLA_20_ZONES: readonly GuardiolaZoneRect[] = [
  // 左端（本方禁区深度 0 -> 16.5m）：1、2（本方大禁区）、3
  { key: '1', x0: 0, x1: G20_X1, y0: 0, y1: G20_Y1, toneIdx: 0 },
  { key: '2', x0: 0, x1: G20_X1, y0: G20_Y1, y1: G20_Y4, toneIdx: 1 },
  { key: '3', x0: 0, x1: G20_X1, y0: G20_Y4, y1: 1, toneIdx: 0 },
  // 左半场（16.5m -> 52.5m）：上边路 4/5、左肋 6、中路 7、右肋 8、下边路 9/10
  { key: '4', x0: G20_X1, x1: G20_X2, y0: 0, y1: G20_Y1, toneIdx: 1 },
  { key: '5', x0: G20_X2, x1: G20_X3, y0: 0, y1: G20_Y1, toneIdx: 0 },
  { key: '6', x0: G20_X1, x1: G20_X3, y0: G20_Y1, y1: G20_Y2, toneIdx: 2 },
  { key: '7', x0: G20_X1, x1: G20_X3, y0: G20_Y2, y1: G20_Y3, toneIdx: 0 },
  { key: '8', x0: G20_X1, x1: G20_X3, y0: G20_Y3, y1: G20_Y4, toneIdx: 2 },
  { key: '9', x0: G20_X1, x1: G20_X2, y0: G20_Y4, y1: 1, toneIdx: 1 },
  { key: '10', x0: G20_X2, x1: G20_X3, y0: G20_Y4, y1: 1, toneIdx: 0 },
  // 右半场（52.5m -> 88.5m）：上边路 11/12、左肋 13、中路黄金 14 区、右肋 15、下边路 16/17
  { key: '11', x0: G20_X3, x1: G20_X4, y0: 0, y1: G20_Y1, toneIdx: 2 },
  { key: '12', x0: G20_X4, x1: G20_X5, y0: 0, y1: G20_Y1, toneIdx: 1 },
  { key: '13', x0: G20_X3, x1: G20_X5, y0: G20_Y1, y1: G20_Y2, toneIdx: 0 },
  { key: '14', x0: G20_X3, x1: G20_X5, y0: G20_Y2, y1: G20_Y3, toneIdx: 1 },
  { key: '15', x0: G20_X3, x1: G20_X5, y0: G20_Y3, y1: G20_Y4, toneIdx: 0 },
  { key: '16', x0: G20_X3, x1: G20_X4, y0: G20_Y4, y1: 1, toneIdx: 2 },
  { key: '17', x0: G20_X4, x1: G20_X5, y0: G20_Y4, y1: 1, toneIdx: 1 },
  // 右端（对方禁区深度 88.5m -> 105m）：18（上边）、20（对方大禁区）、19（下边）
  { key: '18', x0: G20_X5, x1: 1, y0: 0, y1: G20_Y1, toneIdx: 0 },
  { key: '20', x0: G20_X5, x1: 1, y0: G20_Y1, y1: G20_Y4, toneIdx: 2 },
  { key: '19', x0: G20_X5, x1: 1, y0: G20_Y4, y1: 1, toneIdx: 0 },
];

export class PitchBuilder {
  public readonly group = new THREE.Group();
  public readonly pitchMesh: THREE.Mesh;

  private readonly surroundMesh: THREE.Mesh;
  private readonly watermarkGroup = new THREE.Group();
  private readonly attackDirGroup = new THREE.Group();
  private readonly pitchCanvas: HTMLCanvasElement;
  private readonly pitchCtx: CanvasRenderingContext2D;
  private readonly pitchTexture: THREE.CanvasTexture;
  private readonly pitchMaterial: THREE.MeshLambertMaterial;
  private readonly surroundMaterial: THREE.MeshLambertMaterial;

  private config: PitchConfig;

  constructor(initialConfig: PitchConfig) {
    this.config = { ...initialConfig, highlightedZones: [...initialConfig.highlightedZones] };

    // 1. 外围演播室草坪底板（承接边线水印与球门后方区域）
    const surroundGeo = new THREE.PlaneGeometry(PITCH_LENGTH_M + 34, PITCH_WIDTH_M + 26);
    this.surroundMaterial = new THREE.MeshLambertMaterial({ color: 0x08101c });
    this.surroundMesh = new THREE.Mesh(surroundGeo, this.surroundMaterial);
    this.surroundMesh.rotation.order = 'YXZ';
    this.surroundMesh.rotation.x = -Math.PI / 2;
    this.surroundMesh.position.y = -0.04;
    this.surroundMesh.receiveShadow = true;
    this.group.add(this.surroundMesh);

    // 2. 105m x 68m 标准球场平面 + 动态高分 Canvas 纹理
    this.pitchCanvas = document.createElement('canvas');
    this.pitchCanvas.width = TEX_W;
    this.pitchCanvas.height = TEX_H;
    const ctx = this.pitchCanvas.getContext('2d');
    if (!ctx) throw new Error('Unable to acquire 2D canvas context for pitch texture');
    this.pitchCtx = ctx;

    this.pitchTexture = new THREE.CanvasTexture(this.pitchCanvas);
    this.pitchTexture.anisotropy = 8;
    this.pitchTexture.colorSpace = THREE.SRGBColorSpace;

    const pitchGeo = new THREE.PlaneGeometry(PITCH_LENGTH_M, PITCH_WIDTH_M);
    this.pitchMaterial = new THREE.MeshLambertMaterial({ map: this.pitchTexture });
    this.pitchMesh = new THREE.Mesh(pitchGeo, this.pitchMaterial);
    this.pitchMesh.name = 'TacticalPitchSurface';
    this.pitchMesh.rotation.order = 'YXZ';
    this.pitchMesh.rotation.x = -Math.PI / 2;
    this.pitchMesh.position.y = 0;
    this.pitchMesh.receiveShadow = true;
    this.group.add(this.pitchMesh);

    // 3. 左右立体 3D 球门与球网
    this.group.add(this.buildGoal(-PITCH_LENGTH_M / 2, 1));
    this.group.add(this.buildGoal(PITCH_LENGTH_M / 2, -1));

    // 4. 边线防搬运水印（亦嘉光诚）与进攻方向指示
    this.group.add(this.watermarkGroup);
    this.group.add(this.attackDirGroup);
    this.rebuildWatermarks();
    this.buildAttackDirectionIndicator();

    this.redrawPitchTexture();
  }

  public getConfig(): PitchConfig {
    return { ...this.config, highlightedZones: [...this.config.highlightedZones] };
  }

  public updateConfig(partial: Partial<PitchConfig>): void {
    const watermarkChanged =
      partial.watermarkText !== undefined && partial.watermarkText !== this.config.watermarkText;
    const themeChanged = partial.theme !== undefined && partial.theme !== this.config.theme;

    this.config = {
      ...this.config,
      ...partial,
      highlightedZones: partial.highlightedZones
        ? [...partial.highlightedZones]
        : this.config.highlightedZones,
    };

    if (watermarkChanged || themeChanged) {
      this.rebuildWatermarks();
    }
    this.watermarkGroup.visible = this.config.showWatermark;
    this.attackDirGroup.visible = this.config.showAttackDirection;
    this.redrawPitchTexture();
  }

  public toggleZoneHighlight(zoneKey: string): void {
    const idx = this.config.highlightedZones.indexOf(zoneKey);
    if (idx >= 0) {
      this.config.highlightedZones.splice(idx, 1);
    } else {
      this.config.highlightedZones.push(zoneKey);
    }
    this.redrawPitchTexture();
  }

  public applyHighlightPreset(preset: HighlightSemanticPreset): void {
    if (preset === 'clear') {
      this.config.highlightedZones = [];
    } else if (this.config.zoneSystem === '20-zone') {
      if (preset === 'half_spaces') {
        // 瓜迪奥拉 20 区四块标志性半空间（本方半场 6/8 + 进攻半场 13/15）
        this.config.highlightedZones = ['6', '8', '13', '15'];
      } else if (preset === 'central_corridor') {
        // 门到门中轴走廊（本方禁区 2 + 后场中路 7 + 黄金 14 区 + 对方禁区 20）
        this.config.highlightedZones = ['2', '7', '14', '20'];
      } else if (preset === 'zone_14') {
        // 进攻半场大禁区弧顶核心：14 区
        this.config.highlightedZones = ['14'];
      }
    } else {
      // 18-zone: 6 排 × 3 列（1..18）
      if (preset === 'half_spaces') {
        this.config.highlightedZones = ['10', '12', '13', '15'];
      } else if (preset === 'central_corridor') {
        this.config.highlightedZones = ['2', '5', '8', '11', '14', '17'];
      } else if (preset === 'zone_14') {
        this.config.highlightedZones = ['14'];
      }
    }
    this.redrawPitchTexture();
  }

  /** 根据点击草坪的 0-100 逻辑坐标返回对应区号键（用于点亮分区） */
  public getZoneKeyAtPct(xPct: number, yPct: number): string {
    if (this.config.zoneSystem === '18-zone') {
      const col = Math.min(5, Math.max(0, Math.floor((xPct / 100) * 6)));
      const row = Math.min(2, Math.max(0, Math.floor((yPct / 100) * 3)));
      return String(col * 3 + row + 1);
    }
    const nx = Math.min(0.9999, Math.max(0, xPct / 100));
    const ny = Math.min(0.9999, Math.max(0, yPct / 100));
    const found = GUARDIOLA_20_ZONES.find(
      (z) => nx >= z.x0 && nx <= z.x1 && ny >= z.y0 && ny <= z.y1
    );
    return found?.key ?? '14';
  }

  private redrawPitchTexture(): void {
    const ctx = this.pitchCtx;
    const pal = THEME_PALETTES[this.config.theme];

    this.surroundMaterial.color.set(pal.surround);
    this.surroundMaterial.color.multiplyScalar(this.config.brightness);
    this.pitchMaterial.color.setScalar(this.config.brightness);

    ctx.clearRect(0, 0, TEX_W, TEX_H);

    // 1. 三色对称深浅草坪（无网格白线）
    if (this.config.zoneSystem === '20-zone') {
      this.draw20ZoneGrass(ctx, pal);
    } else {
      this.draw18ZoneGrass(ctx, pal);
    }

    // 2. 辅助虚线/通道分隔（可选）
    if (this.config.showChannelGuides) {
      this.drawChannelGuides(ctx, pal);
    }

    // 3. 标准 FIFA 白线
    this.drawFifaLines(ctx, pal.line);

    this.pitchTexture.needsUpdate = true;
  }

  private draw20ZoneGrass(
    ctx: CanvasRenderingContext2D,
    pal: (typeof THEME_PALETTES)[PitchTheme]
  ): void {
    for (const zone of GUARDIOLA_20_ZONES) {
      const x0 = zone.x0 * TEX_W;
      const w = (zone.x1 - zone.x0) * TEX_W;
      const y0 = zone.y0 * TEX_H;
      const h = (zone.y1 - zone.y0) * TEX_H;
      const zoneKey = zone.key;

      // 瓜迪奥拉 20 区三色对称草坪（无网格白线、相邻零撞色）
      ctx.fillStyle = pal.stripes[zone.toneIdx];
      ctx.fillRect(x0, y0, w + 1, h + 1);

      if (this.config.highlightedZones.includes(zoneKey)) {
        ctx.fillStyle = pal.highlightFill;
        ctx.fillRect(x0, y0, w, h);
        ctx.strokeStyle = pal.highlightEdge;
        ctx.lineWidth = 4;
        ctx.strokeRect(x0 + 3, y0 + 3, w - 6, h - 6);
      }

      // 渐隐压印数字（2/20 在大小禁区之间视觉居中，避开点球点与小禁区线）
      if (this.config.zoneNumberOpacity > 0.01) {
        ctx.save();
        const isZ14 = zoneKey === '14';
        ctx.globalAlpha = isZ14
          ? Math.min(0.75, this.config.zoneNumberOpacity * 1.35)
          : this.config.zoneNumberOpacity;
        ctx.fillStyle = pal.numberColor;
        ctx.font = `${isZ14 ? '800 84px' : '700 74px'} "Segoe UI", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const labelX =
          zoneKey === '2'
            ? x0 + w * 0.56
            : zoneKey === '20'
              ? x0 + w * 0.44
              : x0 + w / 2;
        ctx.fillText(zoneKey, labelX, y0 + h / 2);
        ctx.restore();
      }
    }
  }

  private draw18ZoneGrass(
    ctx: CanvasRenderingContext2D,
    pal: (typeof THEME_PALETTES)[PitchTheme]
  ): void {
    const colW = TEX_W / 6;
    const rowH = TEX_H / 3;
    for (let col = 0; col < 6; col++) {
      for (let row = 0; row < 3; row++) {
        const x0 = col * colW;
        const y0 = row * rowH;
        const zoneKey = String(col * 3 + row + 1);

        const toneIdx = (col + row) % 2 === 0 ? 0 : row === 1 ? 2 : 1;
        ctx.fillStyle = pal.stripes[toneIdx];
        ctx.fillRect(x0, y0, colW + 1, rowH + 1);

        if (this.config.highlightedZones.includes(zoneKey)) {
          ctx.fillStyle = pal.highlightFill;
          ctx.fillRect(x0, y0, colW, rowH);
          ctx.strokeStyle = pal.highlightEdge;
          ctx.lineWidth = 4;
          ctx.strokeRect(x0 + 3, y0 + 3, colW - 6, rowH - 6);
        }

        if (this.config.zoneNumberOpacity > 0.01) {
          ctx.save();
          const isZ14 = zoneKey === '14';
          ctx.globalAlpha = isZ14
            ? Math.min(0.75, this.config.zoneNumberOpacity * 1.45)
            : this.config.zoneNumberOpacity;
          ctx.fillStyle = pal.numberColor;
          ctx.font = `${isZ14 ? '800 84px' : '700 74px'} "Segoe UI", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(zoneKey, x0 + colW / 2, y0 + rowH / 2);
          ctx.restore();
        }
      }
    }
  }

  private drawChannelGuides(
    ctx: CanvasRenderingContext2D,
    pal: (typeof THEME_PALETTES)[PitchTheme]
  ): void {
    ctx.save();
    ctx.strokeStyle = pal.line;
    ctx.globalAlpha = 0.2;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([16, 16]);

    if (this.config.zoneSystem === '20-zone') {
      // 瓜迪奥拉 20 区精确参考虚线（严格对齐大小禁区延伸线）：
      // 1) 大禁区上下边线在两大禁区之间延伸（边路与肋部分界）
      for (const yNorm of [G20_Y1, G20_Y4]) {
        const y = yNorm * TEX_H;
        ctx.beginPath();
        ctx.moveTo(G20_X1 * TEX_W, y);
        ctx.lineTo(G20_X5 * TEX_W, y);
        ctx.stroke();
      }
      // 2) 小禁区上下边线在两大禁区之间延伸（划分 6/7/8 与 13/14/15）
      for (const yNorm of [G20_Y2, G20_Y3]) {
        const y = yNorm * TEX_H;
        ctx.beginPath();
        ctx.moveTo(G20_X1 * TEX_W, y);
        ctx.lineTo(G20_X5 * TEX_W, y);
        ctx.stroke();
      }
      // 3) 两大禁区线向边路延伸的短虚线（划分 1/4、3/9、12/18、17/19）
      for (const xNorm of [G20_X1, G20_X5]) {
        const x = xNorm * TEX_W;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, G20_Y1 * TEX_H);
        ctx.moveTo(x, G20_Y4 * TEX_H);
        ctx.lineTo(x, TEX_H);
        ctx.stroke();
      }
      // 4) 半场边路中点垂直短虚线（划分 4/5、9/10、11/12、16/17）
      for (const xNorm of [G20_X2, G20_X4]) {
        const x = xNorm * TEX_W;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, G20_Y1 * TEX_H);
        ctx.moveTo(x, G20_Y4 * TEX_H);
        ctx.lineTo(x, TEX_H);
        ctx.stroke();
      }
    } else {
      for (let r = 1; r < 3; r++) {
        const y = (r / 3) * TEX_H;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(TEX_W, y);
        ctx.stroke();
      }
      for (let c = 1; c < 6; c++) {
        const x = (c / 6) * TEX_W;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, TEX_H);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawFifaLines(ctx: CanvasRenderingContext2D, lineColor: string): void {
    const pxPerM = TEX_W / PITCH_LENGTH_M;
    const pyPerM = TEX_H / PITCH_WIDTH_M;
    const margin = 4;

    ctx.save();
    ctx.strokeStyle = lineColor;
    ctx.fillStyle = lineColor;
    ctx.lineWidth = 4.5;

    // 外边线
    ctx.strokeRect(margin, margin, TEX_W - margin * 2, TEX_H - margin * 2);

    // 中线与中圈（半径 9.15m）
    ctx.beginPath();
    ctx.moveTo(TEX_W / 2, margin);
    ctx.lineTo(TEX_W / 2, TEX_H - margin);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(TEX_W / 2, TEX_H / 2, 9.15 * pxPerM, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(TEX_W / 2, TEX_H / 2, 6, 0, Math.PI * 2);
    ctx.fill();

    // 左右大小禁区、点球点与罚球弧
    const boxW = 16.5 * pxPerM;
    const boxH = 40.32 * pyPerM;
    const sixW = 5.5 * pxPerM;
    const sixH = 18.32 * pyPerM;
    const penDist = 11 * pxPerM;
    const arcR = 9.15 * pxPerM;
    const arcAngle = Math.acos((16.5 - 11) / 9.15);

    // 左侧
    ctx.strokeRect(margin, (TEX_H - boxH) / 2, boxW, boxH);
    ctx.strokeRect(margin, (TEX_H - sixH) / 2, sixW, sixH);
    ctx.beginPath();
    ctx.arc(margin + penDist, TEX_H / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(margin + penDist, TEX_H / 2, arcR, -arcAngle, arcAngle);
    ctx.stroke();

    // 右侧
    ctx.strokeRect(TEX_W - margin - boxW, (TEX_H - boxH) / 2, boxW, boxH);
    ctx.strokeRect(TEX_W - margin - sixW, (TEX_H - sixH) / 2, sixW, sixH);
    ctx.beginPath();
    ctx.arc(TEX_W - margin - penDist, TEX_H / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(TEX_W - margin - penDist, TEX_H / 2, arcR, Math.PI - arcAngle, Math.PI + arcAngle);
    ctx.stroke();

    // 四个角球弧（1m）
    const cornerR = 1.4 * pxPerM;
    ctx.beginPath();
    ctx.arc(margin, margin, cornerR, 0, Math.PI / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(TEX_W - margin, margin, cornerR, Math.PI / 2, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(TEX_W - margin, TEX_H - margin, cornerR, Math.PI, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(margin, TEX_H - margin, cornerR, Math.PI * 1.5, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private buildGoal(xLine: number, inwardDir: 1 | -1): THREE.Group {
    const goal = new THREE.Group();
    const goalWidth = 7.32;
    const goalHeight = 2.44;
    const goalDepth = 2.2;
    const postRadius = 0.08;

    const postMat = new THREE.MeshStandardMaterial({
      color: 0xeef4ff,
      roughness: 0.45,
      metalness: 0.15,
    });

    const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, goalHeight, 12);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(xLine, goalHeight / 2, -goalWidth / 2);
    leftPost.castShadow = true;

    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(xLine, goalHeight / 2, goalWidth / 2);
    rightPost.castShadow = true;

    const barGeo = new THREE.CylinderGeometry(postRadius, postRadius, goalWidth + postRadius * 2, 12);
    const crossbar = new THREE.Mesh(barGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(xLine, goalHeight, 0);
    crossbar.castShadow = true;

    goal.add(leftPost, rightPost, crossbar);

    // 球网
    const netMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.22,
      wireframe: true,
      side: THREE.DoubleSide,
    });
    const backX = xLine - inwardDir * goalDepth;

    const backNet = new THREE.Mesh(new THREE.PlaneGeometry(goalWidth, goalHeight, 14, 5), netMat);
    backNet.position.set(backX, goalHeight / 2, 0);
    backNet.rotation.y = Math.PI / 2;

    const topNet = new THREE.Mesh(new THREE.PlaneGeometry(goalDepth, goalWidth, 4, 14), netMat);
    topNet.position.set(xLine - (inwardDir * goalDepth) / 2, goalHeight, 0);
    topNet.rotation.x = -Math.PI / 2;

    const sideNetGeo = new THREE.PlaneGeometry(goalDepth, goalHeight, 4, 5);
    const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
    sideNetL.position.set(xLine - (inwardDir * goalDepth) / 2, goalHeight / 2, -goalWidth / 2);

    const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
    sideNetR.position.set(xLine - (inwardDir * goalDepth) / 2, goalHeight / 2, goalWidth / 2);

    goal.add(backNet, topNet, sideNetL, sideNetR);
    return goal;
  }

  /**
   * 在南北边线与东西底线外侧草坪平贴黑体加粗斜体「亦嘉光诚」防搬运水印
   * 严格使用 rotation.order = 'YXZ'，绕 X 轴 -Math.PI/2 贴地防翘起
   */
  private rebuildWatermarks(): void {
    while (this.watermarkGroup.children.length > 0) {
      const child = this.watermarkGroup.children[0] as THREE.Mesh;
      child.geometry.dispose();
      const mat = child.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
      this.watermarkGroup.remove(child);
    }

    const pal = THEME_PALETTES[this.config.theme];
    const text = this.config.watermarkText || '亦嘉光诚';

    const createStamp = (x: number, z: number, rotY: number, widthM: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = 'italic 900 72px "Microsoft YaHei", "PingFang SC", "SimHei", sans-serif';
      ctx.fillStyle = pal.watermark;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, canvas.width / 2, canvas.height / 2);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      const heightM = widthM * (canvas.height / canvas.width);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, heightM), mat);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.y = rotY;
      mesh.position.set(x, 0.02, z);
      this.watermarkGroup.add(mesh);
    };

    const halfL = PITCH_LENGTH_M / 2;
    const halfW = PITCH_WIDTH_M / 2;

    // 南北两侧边线外侧草地
    createStamp(-24, halfW + 4.0, 0, 14);
    createStamp(24, halfW + 4.0, 0, 14);
    createStamp(-24, -(halfW + 4.0), Math.PI, 14);
    createStamp(24, -(halfW + 4.0), Math.PI, 14);

    // 东西两侧底线外侧草地
    createStamp(-(halfL + 5.2), 18, Math.PI / 2, 12);
    createStamp(halfL + 5.2, -18, -Math.PI / 2, 12);

    this.watermarkGroup.visible = this.config.showWatermark;
  }

  private buildAttackDirectionIndicator(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(40, 32);
    ctx.lineTo(440, 32);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(465, 32);
    ctx.lineTo(435, 18);
    ctx.lineTo(435, 46);
    ctx.closePath();
    ctx.fill();
    ctx.font = '600 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOME ATTACK DIRECTION →', 240, 22);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), mat);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.025, PITCH_WIDTH_M / 2 + 1.9);
    this.attackDirGroup.add(mesh);
    this.attackDirGroup.visible = this.config.showAttackDirection;
  }

  public dispose(): void {
    this.pitchTexture.dispose();
    this.pitchMaterial.dispose();
    this.surroundMaterial.dispose();
  }
}
