import { hydrateTimeline } from './hydrator.js';
import { TacticalCoordinateMapper } from '../director/tacticalMapper.js';
import { computeCameraPose } from '../director/cameraController.js';
import type { MasterTimeline } from '../types/timeline.js';

// 模拟一份经过阶段 2（TTS 完成）的最小测试数据，验证流水线闭环
const demoTimeline: MasterTimeline = {
  schema_version: '1.0.0',
  project_id: 'ep_001_demo',
  meta: {
    title: '边后卫内收撕裂低位防守演示',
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
        text: '你看左后卫一内收，肋部空当直接就露出来了。',
        emotion: 'excited',
        pause_after_ms: 300,
      },
      audio: {
        status: 'resolved',
        file_path: 'out/audio/seg_001.wav',
        abs_start_ms: null,
        abs_end_ms: null,
        duration_ms: 4200,
        word_timestamps: [
          { word: '你看左后卫一内收', start_ms: 0, end_ms: 1900 },
          { word: '肋部空当直接就露出来了', start_ms: 2000, end_ms: 4200 },
        ],
      },
      layout: { mode: 'tactics_full' },
      tactics_cues: [
        {
          cue_id: 'cam_01',
          trigger: {
            type: 'word_anchor',
            match_text: '内收',
            offset_ms: -200,
            resolved_abs_ms: null,
          },
          action: 'set_camera',
          params: { preset: 'behind_goal_high', target_zone: 'MID_ATT_LHS' },
        },
      ],
      broll_cues: [],
    },
  ],
};

function main() {
  const hydrated = hydrateTimeline(demoTimeline);
  const firstCue = hydrated.segments[0].tactics_cues[0];
  console.log(
    '✅ 时间轴水合完成，首个机位指令触发时间(ms):',
    firstCue.trigger.resolved_abs_ms
  );

  const mapper = new TacticalCoordinateMapper({ minPlayerDistY: 7.0 });
  const focusPoint = mapper.resolveSingle({
    player_id: 'HOME_LB',
    team: 'home',
    target_zone: 'MID_ATT_LHS',
    sub_align: 'center',
  });
  console.log('📍 MID_ATT_LHS 语义焦点映射(0-100):', focusPoint);

  const resolvedPlayers = mapper.resolveBatch([
    { player_id: 'HOME_10', team: 'home', target_zone: 'ZONE_14', sub_align: 'center' },
    { player_id: 'HOME_8', team: 'home', target_zone: 'ZONE_14', sub_align: 'center' },
    {
      player_id: 'AWAY_6',
      team: 'away',
      target_zone: 'ZONE_14',
      perspective: 'camera_absolute',
    },
    {
      player_id: 'AWAY_LW',
      team: 'away',
      target_zone: 'ATT_LW',
      perspective: 'team_relative',
    },
  ]);
  console.log('⚽ 批量防重叠与镜像解析结果:', resolvedPlayers);

  const pose = computeCameraPose({
    preset: 'behind_goal_high',
    targetPoint: focusPoint,
    transition: 'crane_smooth',
    duration_ms: 1200,
  });
  console.log('🎥 计算后的 3D 摄像机姿态:', pose);
}

main();
