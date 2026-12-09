import type { CameraPreset } from '../types/timeline.js';
import type { Point } from './tacticalMapper.js';

export interface CameraPose {
  position: { x: number; y: number; z: number };
  lookAt: { x: number; y: number; z: number };
  fov: number;
}

export interface CameraCommand {
  preset: CameraPreset;
  targetPoint: Point; // 来自 TacticalCoordinateMapper 的 0-100 球场坐标
  transition: 'cut' | 'crane_smooth' | 'dolly_zoom';
  duration_ms: number;
  follow_target?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * 将 2D 语义焦点 + 机位预设映射为 3D 摄像机目标姿态（单位：米，球场 105m x 68m）
 * - 约定：球场中心为 (0, 0, 0)，X 轴为长边，Z 轴为宽边，Y 轴为高度
 * - 全局安全构图框（Safe Framing Clamp）：所有机位均对目标焦点做黄金阻尼收敛，
 *   保持足够中全景景别，避免过度特写单个球员导致跑位出画或大片黑边。
 */
export function computeCameraPose(cmd: CameraCommand): CameraPose {
  const rawX = ((cmd.targetPoint.x - 50) / 100) * 105;
  const rawZ = ((cmd.targetPoint.y - 50) / 100) * 68;

  // 安全构图焦点：绝不贴死底线/边线，始终保留周边 5~8 名球员联动空间
  const safeX = clamp(rawX * 0.55, -24, 24);
  const safeZ = clamp(rawZ * 0.42, -13, 13);

  switch (cmd.preset) {
    case 'top_down_2d':
      // 全景/大半场俯视：高度 96m，仅轻微朝焦点平移，确保阵型与 20 区完整入画
      return {
        position: { x: clamp(rawX * 0.22, -12, 12), y: 96, z: clamp(rawZ * 0.16, -6, 6) + 0.04 },
        lookAt: { x: clamp(rawX * 0.22, -12, 12), y: 0, z: clamp(rawZ * 0.16, -6, 6) },
        fov: 45,
      };
    case 'broadcast_main':
      // 主转播安全中全景：锁定南侧看台 (+Z)，严守 180° 越轴红线，涵盖大半场联动
      return {
        position: { x: safeX * 0.72, y: 34, z: 64 },
        lookAt: { x: safeX, y: 0, z: safeZ * 0.7 },
        fov: 40,
      };
    case 'behind_goal_high':
      // 门后高位五通道视角：完整展示左/右肋部与中路纵深
      return {
        position: { x: -74, y: 26, z: clamp(safeZ * 0.6, -10, 10) },
        lookAt: { x: clamp(safeX + 12, -10, 28), y: 0, z: safeZ * 0.6 },
        fov: 44,
      };
    case 'player_vision_ots':
      // 高位越肩战术视角（替代原 2.6m 贴脸盲视角）：保留临场纵深同时完整看见前方防线与多名队友
      return {
        position: { x: clamp(safeX - 26, -54, 18), y: 12.5, z: clamp(safeZ + 18, -18, 36) },
        lookAt: { x: clamp(safeX + 14, -18, 40), y: 0.8, z: safeZ * 0.7 },
        fov: 46,
      };
    case 'tactical_orbit':
      // 中景战术斜俯视（替代原 25m 近景）：距离 ~48m，重点区域清晰且绝不把跑位球员切出画
      return {
        position: { x: clamp(safeX - 20, -48, 28), y: 25, z: clamp(safeZ + 40, 24, 58) },
        lookAt: { x: safeX, y: 0, z: safeZ * 0.8 },
        fov: 42,
      };
  }
}
