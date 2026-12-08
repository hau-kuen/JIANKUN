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

/**
 * 将 2D 语义焦点 + 机位预设映射为 3D 摄像机目标姿态（单位：米，球场 105m x 68m）
 * 约定：球场中心为 (0, 0, 0)，X 轴为长边，Z 轴为宽边，Y 轴为高度
 */
export function computeCameraPose(cmd: CameraCommand): CameraPose {
  const tx = ((cmd.targetPoint.x - 50) / 100) * 105;
  const tz = ((cmd.targetPoint.y - 50) / 100) * 68;

  switch (cmd.preset) {
    case 'top_down_2d':
      return {
        position: { x: tx, y: 78, z: tz + 0.01 }, // 微偏移避免万向节死锁
        lookAt: { x: tx, y: 0, z: tz },
        fov: 45,
      };
    case 'broadcast_main':
      // 始终锁定在南侧看台 (+Z)，严守 180° 转播越轴红线
      return {
        position: { x: tx * 0.6, y: 26, z: 54 },
        lookAt: { x: tx, y: 0, z: tz },
        fov: 38,
      };
    case 'behind_goal_high':
      return {
        position: { x: -64, y: 22, z: tz * 0.5 },
        lookAt: { x: tx + 15, y: 0, z: tz },
        fov: 42,
      };
    case 'player_vision_ots':
      return {
        position: { x: tx - 6, y: 2.6, z: tz + 1.5 },
        lookAt: { x: tx + 22, y: 1.2, z: tz },
        fov: 55,
      };
    case 'tactical_orbit':
      return {
        position: { x: tx - 14, y: 12, z: tz + 18 },
        lookAt: { x: tx, y: 0, z: tz },
        fov: 40,
      };
  }
}
