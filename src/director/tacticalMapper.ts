// ==========================================
// 1. 类型定义
// ==========================================

export type DepthZone = 'BUILD' | 'MID_DEF' | 'MID_ATT' | 'ATT';
export type ChannelZone = 'LW' | 'LHS' | 'CEN' | 'RHS' | 'RW';
export type GridZoneId = `${DepthZone}_${ChannelZone}`;

export type LandmarkZoneId =
  | 'OWN_BOX'
  | 'OPP_BOX'
  | 'OWN_SIX_YARD'
  | 'OPP_SIX_YARD'
  | 'ZONE_14'
  | 'BYLINE_LEFT'
  | 'BYLINE_RIGHT'
  | 'CENTER_CIRCLE';

export type ZoneId = GridZoneId | LandmarkZoneId;
export type SubAlign = 'center' | 'forward' | 'back' | 'wide' | 'inside';
export type TeamSide = 'home' | 'away';

export interface Point {
  x: number; // 0 (左底线) -> 100 (右底线)
  y: number; // 0 (上边线) -> 100 (下边线)
}

export interface PlayerIntent {
  player_id: string;
  team: TeamSide;
  target_zone: ZoneId;
  sub_align?: SubAlign;
  /**
   * 坐标视角模式：
   * - 'team_relative': 默认，语义区相对于该队自身进攻方向（客队自动做 180° 镜像）
   * - 'camera_absolute': 绝对镜头视角（始终以画面从左向右为进攻方向）
   */
  perspective?: 'team_relative' | 'camera_absolute';
}

export interface ResolvedPlayer extends Point {
  player_id: string;
  team: TeamSide;
  target_zone: ZoneId;
}

// ==========================================
// 2. 20 区网格与特殊地标基础数据
// ==========================================

export interface RectBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

const DEPTH_RANGES: Record<DepthZone, [number, number]> = {
  BUILD: [0, 25],
  MID_DEF: [25, 50],
  MID_ATT: [50, 75],
  ATT: [75, 100],
};

const CHANNEL_RANGES: Record<ChannelZone, [number, number]> = {
  LW: [0, 18],
  LHS: [18, 37],
  CEN: [37, 63],
  RHS: [63, 82],
  RW: [82, 100],
};

const LANDMARKS: Record<LandmarkZoneId, { center: Point; spanX: number; spanY: number }> = {
  OWN_BOX: { center: { x: 10, y: 50 }, spanX: 12, spanY: 36 },
  OPP_BOX: { center: { x: 90, y: 50 }, spanX: 12, spanY: 36 },
  OWN_SIX_YARD: { center: { x: 4, y: 50 }, spanX: 4, spanY: 16 },
  OPP_SIX_YARD: { center: { x: 96, y: 50 }, spanX: 4, spanY: 16 },
  ZONE_14: { center: { x: 78, y: 50 }, spanX: 10, spanY: 20 },
  BYLINE_LEFT: { center: { x: 96, y: 14 }, spanX: 6, spanY: 12 },
  BYLINE_RIGHT: { center: { x: 96, y: 86 }, spanX: 6, spanY: 12 },
  CENTER_CIRCLE: { center: { x: 50, y: 50 }, spanX: 14, spanY: 18 },
};

// ==========================================
// 3. 语义坐标映射核心类
// ==========================================

export interface MapperConfig {
  pitchAspectRatio?: number; // 标准球场长宽比 105 / 68 ≈ 1.544
  minPlayerDistY?: number;   // 棋子间最小间距（以球场高度百分比计，建议 2.2 * 棋子半径）
  pitchPadding?: number;     // 球场边缘安全留白（百分比）
  maxIterations?: number;    // 排斥力最大迭代次数
}

export class TacticalCoordinateMapper {
  private readonly aspectRatio: number;
  private readonly minPlayerDistY: number;
  private readonly padding: number;
  private readonly maxIterations: number;

  constructor(config: MapperConfig = {}) {
    this.aspectRatio = config.pitchAspectRatio ?? 105 / 68;
    this.minPlayerDistY = config.minPlayerDistY ?? 6.5;
    this.padding = config.pitchPadding ?? 2.5;
    this.maxIterations = config.maxIterations ?? 20;
  }

  /**
   * 将单个语义区域 ID 转换为标准进攻方向（左 -> 右）的边界框
   */
  public getZoneBounds(zoneId: ZoneId): RectBounds {
    if (zoneId in LANDMARKS) {
      const lm = LANDMARKS[zoneId as LandmarkZoneId];
      return {
        xMin: lm.center.x - lm.spanX / 2,
        xMax: lm.center.x + lm.spanX / 2,
        yMin: lm.center.y - lm.spanY / 2,
        yMax: lm.center.y + lm.spanY / 2,
      };
    }

    // 解析形如 MID_ATT_LHS 的 20 区网格 ID
    const lastUnderscore = zoneId.lastIndexOf('_');
    const depth = zoneId.slice(0, lastUnderscore) as DepthZone;
    const channel = zoneId.slice(lastUnderscore + 1) as ChannelZone;

    const xRange = DEPTH_RANGES[depth];
    const yRange = CHANNEL_RANGES[channel];
    if (!xRange || !yRange) {
      throw new Error(`Invalid ZoneId: ${zoneId}`);
    }

    return {
      xMin: xRange[0],
      xMax: xRange[1],
      yMin: yRange[0],
      yMax: yRange[1],
    };
  }

  /**
   * 单个球员语义意图 -> 原始百分比坐标（未做防重叠）
   */
  public resolveSingle(intent: PlayerIntent): Point {
    const bounds = this.getZoneBounds(intent.target_zone);
    let x = (bounds.xMin + bounds.xMax) / 2;
    let y = (bounds.yMin + bounds.yMax) / 2;

    const spanX = bounds.xMax - bounds.xMin;
    const spanY = bounds.yMax - bounds.yMin;
    const align = intent.sub_align ?? 'center';

    // 应用九宫格微调（偏移量为该区尺寸的 30%）
    const offsetFactor = 0.3;
    switch (align) {
      case 'forward':
        x += spanX * offsetFactor;
        break;
      case 'back':
        x -= spanX * offsetFactor;
        break;
      case 'wide':
        if (y < 50) y -= spanY * offsetFactor;
        else if (y > 50) y += spanY * offsetFactor;
        break;
      case 'inside':
        if (y < 50) y += spanY * offsetFactor;
        else if (y > 50) y -= spanY * offsetFactor;
        break;
      case 'center':
      default:
        break;
    }

    // 主客队自动镜像：客队从右向左进攻，做 180° 中心对称映射
    const perspective = intent.perspective ?? 'team_relative';
    if (perspective === 'team_relative' && intent.team === 'away') {
      x = 100 - x;
      y = 100 - y;
    }

    return {
      x: this.clamp(x),
      y: this.clamp(y),
    };
  }

  /**
   * 批量解析场上球员坐标，并自动执行同区/近邻防重叠算法
   */
  public resolveBatch(intents: PlayerIntent[]): ResolvedPlayer[] {
    const players: ResolvedPlayer[] = intents.map((intent) => {
      const pt = this.resolveSingle(intent);
      return {
        player_id: intent.player_id,
        team: intent.team,
        target_zone: intent.target_zone,
        x: pt.x,
        y: pt.y,
      };
    });

    this.applyCollisionAvoidance(players);
    return players;
  }

  /**
   * 获取高亮多边形区域的合并外接矩形（供 highlight_zone 使用）
   */
  public getMergedZoneRect(zones: ZoneId[], team: TeamSide = 'home'): RectBounds {
    let xMin = 100;
    let xMax = 0;
    let yMin = 100;
    let yMax = 0;

    for (const z of zones) {
      const b = this.getZoneBounds(z);
      const mapped: RectBounds =
        team === 'away'
          ? {
              xMin: 100 - b.xMax,
              xMax: 100 - b.xMin,
              yMin: 100 - b.yMax,
              yMax: 100 - b.yMin,
            }
          : b;

      xMin = Math.min(xMin, mapped.xMin);
      xMax = Math.max(xMax, mapped.xMax);
      yMin = Math.min(yMin, mapped.yMin);
      yMax = Math.max(yMax, mapped.yMax);
    }

    return { xMin, xMax, yMin, yMax };
  }

  /**
   * 物理纵横比感知的排斥力防重叠算法（Iterative Relaxation）
   */
  private applyCollisionAvoidance(players: ResolvedPlayer[]): void {
    const minDist = this.minPlayerDistY;

    for (let iter = 0; iter < this.maxIterations; iter++) {
      let moved = false;

      for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
          const a = players[i];
          const b = players[j];

          // 转换到以高度为基准的物理等比空间计算距离
          let dxPhys = (b.x - a.x) * this.aspectRatio;
          let dyPhys = b.y - a.y;
          let dist = Math.hypot(dxPhys, dyPhys);

          if (dist < minDist) {
            moved = true;

            // 零距离确定性破局：攻守对位沿 X 轴错开，同队沿角度错开
            if (dist < 0.001) {
              if (a.team !== b.team) {
                dxPhys = a.team === 'home' ? 1 : -1;
                dyPhys = 0.2;
              } else {
                const angle = ((i * 7 + j * 13) % 8) * (Math.PI / 4);
                dxPhys = Math.cos(angle);
                dyPhys = Math.sin(angle);
              }
              dist = Math.hypot(dxPhys, dyPhys);
            }

            const overlap = (minDist - dist) * 0.52; // 略大于 0.5 加速收敛
            const nx = dxPhys / dist;
            const ny = dyPhys / dist;

            // 还原回百分比坐标系施加位移
            const pushX = (nx * overlap) / this.aspectRatio;
            const pushY = ny * overlap;

            a.x = this.clamp(a.x - pushX);
            a.y = this.clamp(a.y - pushY);
            b.x = this.clamp(b.x + pushX);
            b.y = this.clamp(b.y + pushY);
          }
        }
      }

      if (!moved) break; // 全部满足安全间距，提前收敛退出
    }

    // 保留两位小数，方便 JSON 序列化和调试
    for (const p of players) {
      p.x = Math.round(p.x * 100) / 100;
      p.y = Math.round(p.y * 100) / 100;
    }
  }

  private clamp(val: number): number {
    return Math.max(this.padding, Math.min(100 - this.padding, val));
  }
}
