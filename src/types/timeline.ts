export type { ZoneId, SubAlign } from '../director/tacticalMapper.js';

export type CameraPreset =
  | 'top_down_2d'
  | 'broadcast_main'
  | 'behind_goal_high'
  | 'player_vision_ots'
  | 'tactical_orbit';

export type LayoutMode =
  | 'dual_studio'
  | 'tactics_full'
  | 'tactics_main_with_pip'
  | 'broll_full';

export interface WordTimestamp {
  word: string;
  start_ms: number;
  end_ms: number;
}

export interface CueTrigger {
  type: 'word_anchor' | 'seg_start' | 'seg_ratio';
  match_text?: string;
  ratio?: number;
  offset_ms?: number;
  resolved_abs_ms: number | null; // 由 hydrator 在阶段 2 自动回填
}

export interface TacticsCue {
  cue_id: string;
  trigger: CueTrigger;
  action:
    | 'set_formation'
    | 'move_player'
    | 'batch_move_players'
    | 'pass_ball'
    | 'draw_arrow'
    | 'highlight_zone'
    | 'set_camera'
    | 'clear_annotations';
  params: Record<string, unknown>;
}

export interface BrollCue {
  cue_id: string;
  trigger: CueTrigger;
  duration_ms: number;
  display_mode: 'pip_top_right' | 'full_screen';
  search_intent: {
    query: string;
    media_type: 'image' | 'video' | 'image_or_video';
    avoid_watermark: boolean;
  };
  resolved_asset: {
    status: 'pending' | 'ready' | 'failed';
    file_path?: string;
    clip_in_ms?: number;
    clip_out_ms?: number;
    motion_effect?: 'none' | 'ken_burns_zoom_in' | 'ken_burns_pan';
  };
}

export interface Segment {
  segment_id: string;
  dialogue: {
    speaker_id: string;
    text: string;
    emotion: string;
    pause_after_ms: number;
  };
  audio: {
    status: 'pending' | 'resolved';
    file_path?: string;
    abs_start_ms: number | null;
    abs_end_ms: number | null;
    duration_ms: number | null;
    word_timestamps: WordTimestamp[];
  };
  layout: {
    mode: LayoutMode;
  };
  tactics_cues: TacticsCue[];
  broll_cues: BrollCue[];
}

export interface MasterTimeline {
  schema_version: '1.0.0';
  project_id: string;
  meta: {
    title: string;
    resolution: { width: number; height: number; fps: number };
    cast: Record<string, string>;
  };
  segments: Segment[];
}
