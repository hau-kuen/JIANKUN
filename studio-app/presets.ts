import type { StudioPlayer } from '@studio3d/types.js';
import type { MasterTimeline } from '@types-core/timeline.js';

export type ScenePresetId = 'mun_mci' | 'ars_liv' | '325_442' | 'empty';

export interface ScenePreset {
  id: ScenePresetId;
  homeColor: string;
  awayColor: string;
  players: StudioPlayer[];
  ball: { x: number; y: number };
}

export const SCENE_PRESETS: Record<ScenePresetId, ScenePreset> = {
  mun_mci: {
    id: 'mun_mci',
    homeColor: '#e11d48',
    awayColor: '#38bdf8',
    ball: { x: 46, y: 42 },
    players: [
      // 曼联（主队，左攻右）
      { id: 'HOME_GK', team: 'home', number: 24, role: 'GK', name: '奥纳纳', x: 7, y: 50 },
      { id: 'HOME_LB', team: 'home', number: 23, role: 'LB', name: '卢克·肖', x: 24, y: 16 },
      { id: 'HOME_LCB', team: 'home', number: 6, role: 'CB', name: '利马', x: 22, y: 38 },
      { id: 'HOME_RCB', team: 'home', number: 4, role: 'CB', name: '德里赫特', x: 22, y: 62 },
      { id: 'HOME_RB', team: 'home', number: 20, role: 'RB', name: '达洛特', x: 26, y: 84 },
      { id: 'HOME_DM1', team: 'home', number: 18, role: 'DM', name: '卡塞米罗', x: 38, y: 44 },
      { id: 'HOME_DM2', team: 'home', number: 37, role: 'CM', name: '梅努', x: 42, y: 60 },
      { id: 'HOME_AM', team: 'home', number: 8, role: 'AM', name: 'B费', x: 58, y: 50 },
      { id: 'HOME_LW', team: 'home', number: 17, role: 'LW', name: '加纳乔', x: 64, y: 18 },
      { id: 'HOME_RW', team: 'home', number: 16, role: 'RW', name: '迪亚洛', x: 64, y: 82 },
      { id: 'HOME_CF', team: 'home', number: 9, role: 'CF', name: '霍伊伦', x: 75, y: 50 },
      // 曼城（客队，右攻左）
      { id: 'AWAY_GK', team: 'away', number: 31, role: 'GK', name: '埃德森', x: 93, y: 50 },
      { id: 'AWAY_CB1', team: 'away', number: 3, role: 'CB', name: '迪亚斯', x: 80, y: 40 },
      { id: 'AWAY_CB2', team: 'away', number: 24, role: 'LCB', name: '格瓦迪奥尔', x: 79, y: 64 },
      { id: 'AWAY_RB', team: 'away', number: 2, role: 'RB', name: '沃克', x: 76, y: 20 },
      { id: 'AWAY_DM', team: 'away', number: 16, role: 'DM', name: '罗德里', x: 66, y: 50 },
      { id: 'AWAY_CM1', team: 'away', number: 17, role: 'AM', name: '德布劳内', x: 56, y: 34 },
      { id: 'AWAY_CM2', team: 'away', number: 47, role: 'AM', name: '福登', x: 56, y: 68 },
      { id: 'AWAY_LW', team: 'away', number: 11, role: 'LW', name: '多库', x: 48, y: 86 },
      { id: 'AWAY_RW', team: 'away', number: 20, role: 'RW', name: 'B席', x: 50, y: 15 },
      { id: 'AWAY_CF', team: 'away', number: 9, role: 'CF', name: '哈兰德', x: 36, y: 50 },
    ],
  },

  ars_liv: {
    id: 'ars_liv',
    homeColor: '#dc2626',
    awayColor: '#10b981',
    ball: { x: 55, y: 66 },
    players: [
      { id: 'HOME_GK', team: 'home', number: 22, role: 'GK', name: '拉亚', x: 7, y: 50 },
      { id: 'HOME_LB', team: 'home', number: 12, role: 'LB', name: '廷伯', x: 32, y: 22 },
      { id: 'HOME_LCB', team: 'home', number: 6, role: 'CB', name: '加布里埃尔', x: 26, y: 40 },
      { id: 'HOME_RCB', team: 'home', number: 2, role: 'CB', name: '萨利巴', x: 26, y: 62 },
      { id: 'HOME_RB', team: 'home', number: 4, role: 'RB', name: '本·怀特', x: 36, y: 82 },
      { id: 'HOME_DM', team: 'home', number: 41, role: 'DM', name: '赖斯', x: 46, y: 46 },
      { id: 'HOME_AM', team: 'home', number: 8, role: 'AM', name: '厄德高', x: 60, y: 68 },
      { id: 'HOME_LW', team: 'home', number: 11, role: 'LW', name: '马丁内利', x: 70, y: 14 },
      { id: 'HOME_RW', team: 'home', number: 7, role: 'RW', name: '萨卡', x: 72, y: 84 },
      { id: 'HOME_CF', team: 'home', number: 29, role: 'CF', name: '哈弗茨', x: 76, y: 52 },
      { id: 'AWAY_GK', team: 'away', number: 1, role: 'GK', name: '阿利松', x: 93, y: 50 },
      { id: 'AWAY_CB1', team: 'away', number: 4, role: 'CB', name: '范戴克', x: 80, y: 42 },
      { id: 'AWAY_CB2', team: 'away', number: 5, role: 'CB', name: '科纳特', x: 80, y: 60 },
      { id: 'AWAY_LB', team: 'away', number: 26, role: 'LB', name: '罗伯逊', x: 76, y: 82 },
      { id: 'AWAY_RB', team: 'away', number: 66, role: 'RB', name: '阿诺德', x: 74, y: 20 },
      { id: 'AWAY_DM', team: 'away', number: 38, role: 'DM', name: '赫拉芬贝赫', x: 64, y: 50 },
      { id: 'AWAY_CM', team: 'away', number: 10, role: 'CM', name: '麦卡利斯特', x: 58, y: 36 },
      { id: 'AWAY_RW', team: 'away', number: 11, role: 'RW', name: '萨拉赫', x: 42, y: 18 },
      { id: 'AWAY_CF', team: 'away', number: 9, role: 'CF', name: '努涅斯', x: 40, y: 52 },
    ],
  },

  '325_442': {
    id: '325_442',
    homeColor: '#f59e0b',
    awayColor: '#6366f1',
    ball: { x: 54, y: 30 },
    players: [
      // 3-2-5 进攻阵型
      { id: 'HOME_GK', team: 'home', number: 1, role: 'GK', name: '门将', x: 10, y: 50 },
      { id: 'HOME_LCB', team: 'home', number: 4, role: 'LCB', name: '左中卫', x: 34, y: 28 },
      { id: 'HOME_CB', team: 'home', number: 5, role: 'CB', name: '拖后中卫', x: 32, y: 50 },
      { id: 'HOME_RCB', team: 'home', number: 3, role: 'RCB', name: '右中卫', x: 34, y: 72 },
      { id: 'HOME_DM1', team: 'home', number: 6, role: 'DM', name: '内收边卫', x: 48, y: 36 },
      { id: 'HOME_DM2', team: 'home', number: 8, role: 'DM', name: '单后腰', x: 48, y: 62 },
      { id: 'HOME_LW', team: 'home', number: 11, role: 'LW', name: '左边锋', x: 74, y: 10 },
      { id: 'HOME_LHS', team: 'home', number: 10, role: 'AM', name: '左肋前腰', x: 70, y: 30 },
      { id: 'HOME_CF', team: 'home', number: 9, role: 'CF', name: '中锋', x: 78, y: 50 },
      { id: 'HOME_RHS', team: 'home', number: 7, role: 'AM', name: '右肋前腰', x: 70, y: 70 },
      { id: 'HOME_RW', team: 'home', number: 17, role: 'RW', name: '右边锋', x: 74, y: 90 },
      // 4-4-2 低位防守
      { id: 'AWAY_GK', team: 'away', number: 1, role: 'GK', name: '客门将', x: 94, y: 50 },
      { id: 'AWAY_RB', team: 'away', number: 2, role: 'RB', name: '右后卫', x: 84, y: 20 },
      { id: 'AWAY_CB1', team: 'away', number: 4, role: 'CB', name: '中卫1', x: 84, y: 40 },
      { id: 'AWAY_CB2', team: 'away', number: 5, role: 'CB', name: '中卫2', x: 84, y: 60 },
      { id: 'AWAY_LB', team: 'away', number: 3, role: 'LB', name: '左后卫', x: 84, y: 80 },
      { id: 'AWAY_RM', team: 'away', number: 7, role: 'RM', name: '右前卫', x: 70, y: 22 },
      { id: 'AWAY_CM1', team: 'away', number: 6, role: 'CM', name: '中前卫1', x: 70, y: 42 },
      { id: 'AWAY_CM2', team: 'away', number: 8, role: 'CM', name: '中前卫2', x: 70, y: 58 },
      { id: 'AWAY_LM', team: 'away', number: 11, role: 'LM', name: '左前卫', x: 70, y: 78 },
      { id: 'AWAY_ST1', team: 'away', number: 9, role: 'ST', name: '前锋1', x: 56, y: 42 },
      { id: 'AWAY_ST2', team: 'away', number: 10, role: 'ST', name: '前锋2', x: 56, y: 58 },
    ],
  },

  empty: {
    id: 'empty',
    homeColor: '#e11d48',
    awayColor: '#38bdf8',
    ball: { x: 50, y: 50 },
    players: [],
  },
};

/** 供管线面板一键试播的 JIANKUN MasterTimeline 示例 */
export const DEMO_MASTER_TIMELINE: MasterTimeline = {
  schema_version: '1.0.0',
  project_id: 'ep_001_demo',
  meta: {
    title: '边后卫内收与半空间撕裂演示',
    resolution: { width: 1920, height: 1080, fps: 60 },
    cast: {
      host: 'config/cast/host.example.json',
      guest: 'config/cast/guest.example.json',
    },
  },
  segments: [
    {
      segment_id: 'seg_001',
      dialogue: {
        speaker_id: 'host',
        text: '我们先拉到门后五通道高机位，注意左后卫内收后左肋部露出的空当。',
        emotion: 'engaged',
        pause_after_ms: 400,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 3600,
        word_timestamps: [
          { word: '我们先拉到门后五通道高机位', start_ms: 0, end_ms: 1400 },
          { word: '注意左后卫内收后左肋部露出的空当', start_ms: 1500, end_ms: 3600 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'cam_01',
          trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'behind_goal_high', target_zone: 'MID_ATT_LHS', duration_ms: 1400 },
        },
        {
          cue_id: 'move_lb',
          trigger: { type: 'word_anchor', match_text: '内收', offset_ms: -200, resolved_abs_ms: null },
          action: 'move_player',
          params: {
            player_id: 'HOME_LB',
            target_zone: 'MID_DEF_LHS',
            duration_ms: 1200,
            focus_players: ['HOME_LB', 'HOME_AM', 'HOME_LW'],
          },
        },
      ],
      broll_cues: [],
    },
    {
      segment_id: 'seg_002',
      dialogue: {
        speaker_id: 'guest',
        text: '一旦吸引对方边前卫内收，直接斜塞 14 号区，锋线立刻获得面对球门的起脚空间。',
        emotion: 'analytical',
        pause_after_ms: 500,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 4000,
        word_timestamps: [
          { word: '一旦吸引对方边前卫内收', start_ms: 0, end_ms: 1400 },
          { word: '直接斜塞14号区', start_ms: 1500, end_ms: 2600 },
          { word: '锋线立刻获得面对球门的起脚空间', start_ms: 2700, end_ms: 4000 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'hl_14',
          trigger: { type: 'word_anchor', match_text: '14号区', offset_ms: -200, resolved_abs_ms: null },
          action: 'highlight_zone',
          params: { clear: true, zone_keys: ['13', '18'] },
        },
        {
          cue_id: 'arrow_01',
          trigger: { type: 'word_anchor', match_text: '斜塞', offset_ms: 0, resolved_abs_ms: null },
          action: 'draw_arrow',
          params: { from_zone: 'MID_DEF_LHS', to_zone: 'ZONE_14', color: '#38bdf8' },
        },
        {
          cue_id: 'pass_01',
          trigger: { type: 'word_anchor', match_text: '斜塞', offset_ms: 150, resolved_abs_ms: null },
          action: 'pass_ball',
          params: { target_zone: 'ZONE_14', duration_ms: 900 },
        },
        {
          cue_id: 'cam_02',
          trigger: { type: 'seg_ratio', ratio: 0.55, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'tactical_orbit', target_zone: 'ZONE_14', duration_ms: 1500 },
        },
      ],
      broll_cues: [],
    },
  ],
};
