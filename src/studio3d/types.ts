import type { CameraPreset, MasterTimeline, TacticsCue } from '../types/timeline.js';
import type { Point, TeamSide, ZoneId } from '../director/tacticalMapper.js';

export type PitchZoneSystem = '20-zone' | '18-zone';
export type PitchTheme = 'deep_blue' | 'dark_green' | 'classic_green';
export type PlayerPosture = 'flat' | 'tilted' | 'billboard';
export type CameraEasing = 'smooth' | 'linear';

export type BroadcastCameraId =
  | 'top_vertical'
  | 'top_horizontal'
  | 'broadcast_main'
  | 'behind_goal_5ch'
  | 'zone_14_front'
  | 'corner_30'
  | 'touchline_low'
  | 'dugout';

export type CameraMotionPresetId =
  | 'vertical_to_front_3d'
  | 'horizontal_to_angled_30'
  | 'top_to_behind_goal_push'
  | 'broadcast_to_zone14'
  | 'flank_low_flyby'
  | 'studio_orbit_360';

export type AnnotationToolId =
  | 'drag'
  | 'focus'
  | 'spotlight'
  | 'pass_arrow'
  | 'run_arrow'
  | 'vision_cone'
  | 'space_ellipse'
  | 'zone_rect'
  | 'formation_chain'
  | 'closed_polygon'
  | 'distance_ruler';

export interface StudioPlayer {
  id: string;
  team: TeamSide;
  number: number;
  role: string; // 如 CF, AM, CB, AWB, GK
  name: string; // 中文或英文名
  color?: string; // 覆盖队色
  x: number; // 0-100 球场百分比
  y: number; // 0-100 球场百分比
}

export interface StudioBall {
  x: number;
  y: number;
  visible: boolean;
}

export interface PitchConfig {
  zoneSystem: PitchZoneSystem;
  theme: PitchTheme;
  brightness: number; // 0.4 ~ 1.4
  zoneNumberOpacity: number; // 0 ~ 0.65
  showChannelGuides: boolean;
  showWatermark: boolean;
  watermarkText: string;
  showAttackDirection: boolean;
  highlightedZones: string[]; // '20-zone' 索引(1-20) 或 '18-zone' 索引(1-18) 或 ZoneId
}

export interface TacticalOverlays {
  showHomeOffsideLine: boolean;
  showAwayOffsideLine: boolean;
  showHomeCompactHull: boolean;
  showAwayCompactHull: boolean;
}

export interface AnnotationRecord {
  id: string;
  type:
    | 'spotlight'
    | 'pass_arrow'
    | 'run_arrow'
    | 'vision_cone'
    | 'space_ellipse'
    | 'zone_rect'
    | 'formation_chain'
    | 'closed_polygon'
    | 'distance_ruler';
  color: string;
  points?: Point[];
  playerIds?: string[];
  dashed?: boolean;
  radius?: number;
  angleDeg?: number;
  radiusX?: number;
  radiusY?: number;
}

export interface SubtitleOverlayState {
  visible: boolean;
  speaker: string;
  text: string;
  speaking: boolean;
}

export interface StudioOptions {
  homeColor?: string;
  awayColor?: string;
  watermarkText?: string;
  initialTheme?: PitchTheme;
  initialZoneSystem?: PitchZoneSystem;
  onPlayerSelected?: (player: StudioPlayer | null) => void;
  onPlayerMoved?: (player: StudioPlayer, zoneLabel: string) => void;
  onZoneClicked?: (zoneLabel: string) => void;
  onStateChange?: () => void;
}

export interface CameraKeyframe {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fov: number;
}

export interface TacticalStudioPlugin {
  mount(container: HTMLElement): void;
  destroy(): void;
  resize(): void;
  dispatch(cue: TacticsCue): void;
  playTimeline(timeline: MasterTimeline): Promise<void>;
  stopTimeline(): void;
  setCameraPreset(preset: CameraPreset, targetPoint?: Point, durationMs?: number): void;
  setBroadcastCamera(id: BroadcastCameraId, durationMs?: number): void;
  playCameraMotion(id: CameraMotionPresetId, durationMs?: number, easing?: CameraEasing): void;
  setFocus(playerIds: string[]): void;
  clearFocus(): void;
  exportPng(filename?: string): string;
  startRecording(audioStream?: MediaStream): void;
  stopRecording(): Promise<Blob>;
}

export const PITCH_LENGTH_M = 105;
export const PITCH_WIDTH_M = 68;

/** 0-100 球场逻辑坐标 -> Three.js 世界坐标 (米，Y=0) */
export function pitchPctToWorld(pt: Point): { x: number; z: number } {
  return {
    x: ((pt.x - 50) / 100) * PITCH_LENGTH_M,
    z: ((pt.y - 50) / 100) * PITCH_WIDTH_M,
  };
}

/** Three.js 世界坐标 -> 0-100 球场逻辑坐标 */
export function worldToPitchPct(x: number, z: number): Point {
  return {
    x: Math.max(0, Math.min(100, (x / PITCH_LENGTH_M) * 100 + 50)),
    y: Math.max(0, Math.min(100, (z / PITCH_WIDTH_M) * 100 + 50)),
  };
}

/** 根据当前分区体系计算某 0-100 坐标对应的区号标签 */
export function getZoneLabelAt(pt: Point, system: PitchZoneSystem): string {
  if (system === '18-zone') {
    const col = Math.min(5, Math.max(0, Math.floor((pt.x / 100) * 6)));
    const row = Math.min(2, Math.max(0, Math.floor((pt.y / 100) * 3)));
    // 从左(己方)到右(对方) 6 排 × 3 列（上左、中、下右）=> 1..18，第 5 排中路为 14 区
    const zoneNum = col * 3 + row + 1;
    return `18区 #${zoneNum}`;
  }
  const depths = ['BUILD', 'MID_DEF', 'MID_ATT', 'ATT'];
  const dIdx = Math.min(3, Math.max(0, Math.floor((pt.x / 100) * 4)));
  let cIdx = 2;
  if (pt.y < 18) cIdx = 0;
  else if (pt.y < 37) cIdx = 1;
  else if (pt.y < 63) cIdx = 2;
  else if (pt.y < 82) cIdx = 3;
  else cIdx = 4;
  const channels = ['LW', 'LHS', 'CEN', 'RHS', 'RW'];
  const zoneNum = dIdx * 5 + cIdx + 1;
  return `20区 #${zoneNum} (${depths[dIdx]}_${channels[cIdx]})`;
}

export type HighlightSemanticPreset = 'half_spaces' | 'central_corridor' | 'zone_14' | 'clear';

export type StudioZoneId = ZoneId;
