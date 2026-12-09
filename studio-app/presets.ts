import type { StudioPlayer } from '@studio3d/types.js';
import type { MasterTimeline } from '@types-core/timeline.js';

export type ScenePresetId = 'mci_mun' | 'mun_mci' | 'ars_liv' | '325_442' | 'empty';

export interface ScenePreset {
  id: ScenePresetId;
  homeColor: string;
  awayColor: string;
  players: StudioPlayer[];
  ball: { x: number; y: number };
}

export const SCENE_PRESETS: Record<ScenePresetId, ScenePreset> = {
  mci_mun: {
    id: 'mci_mun',
    homeColor: '#38bdf8',
    awayColor: '#e11d48',
    ball: { x: 46, y: 50 },
    players: [
      // 蓝衣曼城 2026-27 主力 11 人（主队，从左向右顺应 1 -> 20 自然方向进攻）
      { id: 'HOME_GK', team: 'home', number: 1, role: 'GK', name: '多纳鲁马', x: 7, y: 50 },
      { id: 'HOME_LB', team: 'home', number: 24, role: 'LB', name: '格瓦迪奥尔', x: 30, y: 24 },
      { id: 'HOME_LCB', team: 'home', number: 3, role: 'CB', name: '迪亚斯', x: 26, y: 42 },
      { id: 'HOME_RCB', team: 'home', number: 6, role: 'CB', name: '格伊', x: 26, y: 58 },
      { id: 'HOME_RB', team: 'home', number: 27, role: 'RB', name: '努内斯', x: 30, y: 76 },
      { id: 'HOME_DM1', team: 'home', number: 5, role: 'DM', name: '安德森', x: 42, y: 44 },
      { id: 'HOME_DM2', team: 'home', number: 17, role: 'CM', name: '恩佐', x: 56, y: 68 },
      { id: 'HOME_AM', team: 'home', number: 47, role: 'AM', name: '福登', x: 58, y: 31 },
      { id: 'HOME_LW', team: 'home', number: 11, role: 'LW', name: '多库', x: 68, y: 12 },
      { id: 'HOME_RW', team: 'home', number: 42, role: 'RW', name: '塞梅尼奥', x: 68, y: 88 },
      { id: 'HOME_CF', team: 'home', number: 9, role: 'CF', name: '哈兰德', x: 76, y: 50 },
      // 红衣曼联 2026-27 主力 11 人（客队，规整 4-4-2 防守落位在右半场）
      { id: 'AWAY_GK', team: 'away', number: 1, role: 'GK', name: '拉门斯', x: 93, y: 50 },
      { id: 'AWAY_RB', team: 'away', number: 2, role: 'RB', name: '达洛特', x: 82, y: 22 },
      { id: 'AWAY_CB1', team: 'away', number: 4, role: 'CB', name: '德里赫特', x: 83, y: 41 },
      { id: 'AWAY_CB2', team: 'away', number: 6, role: 'CB', name: '利马', x: 83, y: 59 },
      { id: 'AWAY_LB', team: 'away', number: 3, role: 'LB', name: '马兹拉维', x: 82, y: 78 },
      { id: 'AWAY_RW', team: 'away', number: 19, role: 'RW', name: '姆贝莫', x: 70, y: 24 },
      { id: 'AWAY_DM', team: 'away', number: 20, role: 'DM', name: '巴莱巴', x: 71, y: 42 },
      { id: 'AWAY_CM', team: 'away', number: 37, role: 'CM', name: '梅努', x: 71, y: 58 },
      { id: 'AWAY_LW', team: 'away', number: 10, role: 'LW', name: '库尼亚', x: 70, y: 76 },
      { id: 'AWAY_AM', team: 'away', number: 8, role: 'AM', name: 'B费', x: 58, y: 43 },
      { id: 'AWAY_CF', team: 'away', number: 30, role: 'CF', name: '谢什科', x: 58, y: 57 },
    ],
  },
  mun_mci: {
    id: 'mun_mci',
    homeColor: '#e11d48',
    awayColor: '#38bdf8',
    ball: { x: 46, y: 42 },
    players: [
      // 曼联 2026-27 赛季主力 11 人（主队，左攻右）
      { id: 'HOME_GK', team: 'home', number: 1, role: 'GK', name: '拉门斯', x: 7, y: 50 },
      { id: 'HOME_LB', team: 'home', number: 3, role: 'LB', name: '马兹拉维', x: 24, y: 16 },
      { id: 'HOME_LCB', team: 'home', number: 6, role: 'CB', name: '利马', x: 22, y: 38 },
      { id: 'HOME_RCB', team: 'home', number: 4, role: 'CB', name: '德里赫特', x: 22, y: 62 },
      { id: 'HOME_RB', team: 'home', number: 2, role: 'RB', name: '达洛特', x: 26, y: 84 },
      { id: 'HOME_DM1', team: 'home', number: 20, role: 'DM', name: '巴莱巴', x: 38, y: 42 },
      { id: 'HOME_DM2', team: 'home', number: 37, role: 'CM', name: '梅努', x: 42, y: 60 },
      { id: 'HOME_AM', team: 'home', number: 8, role: 'AM', name: 'B费', x: 58, y: 50 },
      { id: 'HOME_LW', team: 'home', number: 10, role: 'LW', name: '库尼亚', x: 64, y: 18 },
      { id: 'HOME_RW', team: 'home', number: 19, role: 'RW', name: '姆贝莫', x: 64, y: 82 },
      { id: 'HOME_CF', team: 'home', number: 30, role: 'CF', name: '谢什科', x: 75, y: 50 },
      // 曼城 2026-27 赛季主力 11 人（客队，右攻左）
      { id: 'AWAY_GK', team: 'away', number: 1, role: 'GK', name: '多纳鲁马', x: 93, y: 50 },
      { id: 'AWAY_RB', team: 'away', number: 27, role: 'RB', name: '努内斯', x: 76, y: 18 },
      { id: 'AWAY_CB1', team: 'away', number: 3, role: 'CB', name: '迪亚斯', x: 80, y: 39 },
      { id: 'AWAY_CB2', team: 'away', number: 6, role: 'CB', name: '格伊', x: 80, y: 61 },
      { id: 'AWAY_LB', team: 'away', number: 24, role: 'LB', name: '格瓦迪奥尔', x: 76, y: 82 },
      { id: 'AWAY_DM', team: 'away', number: 5, role: 'DM', name: '安德森', x: 65, y: 42 },
      { id: 'AWAY_CM', team: 'away', number: 17, role: 'CM', name: '恩佐', x: 63, y: 60 },
      { id: 'AWAY_AM', team: 'away', number: 47, role: 'AM', name: '福登', x: 52, y: 50 },
      { id: 'AWAY_RW', team: 'away', number: 42, role: 'RW', name: '塞梅尼奥', x: 48, y: 16 },
      { id: 'AWAY_LW', team: 'away', number: 11, role: 'LW', name: '多库', x: 48, y: 84 },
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

/** 供管线面板一键试播的 JIANKUN & ZHUNING 父子搞笑互动 MasterTimeline 示例 */
export const DEMO_MASTER_TIMELINE: MasterTimeline = {
  schema_version: '1.0.0',
  project_id: 'ep_001_jiankun_zhuning',
  meta: {
    title: '父子聊球：边后卫内收为什么不会被体育老师罚跑十圈？',
    resolution: { width: 1920, height: 1080, fps: 60 },
    cast: {
      jiankun: 'config/cast/jiankun.json',
      zhuning: 'config/cast/zhuning.json',
    },
  },
  segments: [
    {
      segment_id: 'intro_001',
      dialogue: {
        speaker_id: 'jiankun',
        text: '大家好，我是战术大师阿琨！',
        emotion: 'confident',
        pause_after_ms: 140,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 1800,
        word_timestamps: [{ word: '大家好，我是战术大师阿琨！', start_ms: 0, end_ms: 1800 }],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'intro_cam_01',
          trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'top_down_2d', target_zone: 'CENTER_CIRCLE', duration_ms: 900 },
        },
      ],
      broll_cues: [],
    },
    {
      segment_id: 'intro_002',
      dialogue: {
        speaker_id: 'zhuning',
        text: '别信他啦，他踢球跑两步就喘，我是小宁子！',
        emotion: 'playful',
        pause_after_ms: 280,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 2300,
        word_timestamps: [
          { word: '别信他啦，他踢球跑两步就喘，我是小宁子！', start_ms: 0, end_ms: 2300 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'intro_cam_02',
          trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'broadcast_main', target_zone: 'CENTER_CIRCLE', duration_ms: 1100 },
        },
      ],
      broll_cues: [],
    },
    {
      segment_id: 'seg_001',
      dialogue: {
        speaker_id: 'zhuning',
        text: '爸你真的假的啦，今天讲边后卫内收喔？我上次踢左后卫偷跑去中圈想射门，结果被体育老师罚跑十圈耶！',
        emotion: 'playful',
        pause_after_ms: 350,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 4200,
        word_timestamps: [
          { word: '爸你真的假的啦，今天讲边后卫内收喔？', start_ms: 0, end_ms: 1800 },
          { word: '我上次踢左后卫偷跑去中圈想射门，结果被体育老师罚跑十圈耶！', start_ms: 1900, end_ms: 4200 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'cam_open',
          trigger: { type: 'seg_start', offset_ms: 0, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'broadcast_main', target_zone: 'CENTER_CIRCLE', duration_ms: 1100 },
        },
        {
          cue_id: 'focus_lb',
          trigger: { type: 'word_anchor', match_text: '左后卫', offset_ms: -100, resolved_abs_ms: null },
          action: 'move_player',
          params: {
            player_id: 'HOME_LB',
            team: 'home',
            target_zone: 'MID_DEF_LW',
            duration_ms: 900,
            focus_players: ['HOME_LB'],
          },
        },
      ],
      broll_cues: [],
    },
    {
      segment_id: 'seg_002',
      dialogue: {
        speaker_id: 'jiankun',
        text: '各位观众朋友听听看，这小子整个就是超扯！人家边后卫内收是收进肋部当第二个后腰，就像早高峰挤地铁先占中路空位一样啦！',
        emotion: 'amused',
        pause_after_ms: 380,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 4800,
        word_timestamps: [
          { word: '各位观众朋友听听看，这小子整个就是超扯！', start_ms: 0, end_ms: 1900 },
          { word: '人家边后卫内收是收进肋部当第二个后腰，', start_ms: 2000, end_ms: 3400 },
          { word: '就像早高峰挤地铁先占中路空位一样啦！', start_ms: 3500, end_ms: 4800 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'cam_5ch',
          trigger: { type: 'word_anchor', match_text: '边后卫内收', offset_ms: -200, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'behind_goal_high', target_zone: 'MID_ATT_LHS', duration_ms: 1400 },
        },
        {
          cue_id: 'move_lb_in',
          trigger: { type: 'word_anchor', match_text: '收进肋部', offset_ms: 0, resolved_abs_ms: null },
          action: 'move_player',
          params: {
            player_id: 'HOME_LB',
            team: 'home',
            target_zone: 'MID_DEF_LHS',
            duration_ms: 1200,
            focus_players: ['HOME_LB', 'HOME_AM', 'HOME_CF'],
          },
        },
        {
          cue_id: 'run_arrow',
          trigger: { type: 'word_anchor', match_text: '收进肋部', offset_ms: 100, resolved_abs_ms: null },
          action: 'draw_arrow',
          params: { from_zone: 'MID_DEF_LW', to_zone: 'MID_DEF_LHS', color: '#f43f5e', dashed: true },
        },
      ],
      broll_cues: [],
    },
    {
      segment_id: 'seg_003',
      dialogue: {
        speaker_id: 'jiankun',
        text: '中场人数一占优，直接一脚斜塞打进十四号区，前腰回头一看全是空当，对面门将连叹气都来不及喔！',
        emotion: 'excited',
        pause_after_ms: 450,
      },
      audio: {
        status: 'resolved',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 4400,
        word_timestamps: [
          { word: '中场人数一占优，', start_ms: 0, end_ms: 1200 },
          { word: '直接一脚斜塞打进十四号区，', start_ms: 1300, end_ms: 2700 },
          { word: '前腰回头一看全是空当，对面门将连叹气都来不及喔！', start_ms: 2800, end_ms: 4400 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'hl_14',
          trigger: { type: 'word_anchor', match_text: '十四号区', offset_ms: -200, resolved_abs_ms: null },
          action: 'highlight_zone',
          params: { clear: true, zone_keys: ['13', '18'] },
        },
        {
          cue_id: 'arrow_pass',
          trigger: { type: 'word_anchor', match_text: '斜塞', offset_ms: 0, resolved_abs_ms: null },
          action: 'draw_arrow',
          params: { from_zone: 'MID_DEF_LHS', to_zone: 'ZONE_14', color: '#38bdf8', dashed: false },
        },
        {
          cue_id: 'pass_ball',
          trigger: { type: 'word_anchor', match_text: '斜塞', offset_ms: 150, resolved_abs_ms: null },
          action: 'pass_ball',
          params: { target_zone: 'ZONE_14', duration_ms: 900 },
        },
        {
          cue_id: 'cam_orbit',
          trigger: { type: 'seg_ratio', ratio: 0.6, resolved_abs_ms: null },
          action: 'set_camera',
          params: { preset: 'tactical_orbit', target_zone: 'ZONE_14', duration_ms: 1400 },
        },
      ],
      broll_cues: [],
    },
  ],
};
