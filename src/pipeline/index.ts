import { generateShowScript } from './showrunner.js';
import { voiceAndHydrateTimeline } from '../voice/pipelineVoice.js';
import { TacticalCoordinateMapper } from '../director/tacticalMapper.js';
import { computeCameraPose } from '../director/cameraController.js';

async function main() {
  // 阶段 1：总编导生成 jiankun + zhuning 父子搞笑互动 MasterTimeline 草案（离线 mock 验通协议）
  const draftResult = await generateShowScript({
    topic: '边后卫内收怎么帮球队打穿低位 4-4-2 防守',
    mode: 'jiankun-zhuning-talk',
    mock: true,
  });

  console.log(
    `🎬 阶段1 剧本草案生成完毕: ${draftResult.timeline.meta.title} (${draftResult.timeline.segments.length} 段, warnings=${draftResult.warnings.length})`
  );

  // 阶段 2：配音定标与时间轴水合（干跑模式按中文语速估算时长；配置 GEMINI_API_KEY 后将直连 Gemini 原生 TTS 并缓存 WAV）
  const voiced = await voiceAndHydrateTimeline(draftResult.timeline, {
    dryRunEstimate: true,
  });

  const lastSeg = voiced.timeline.segments[voiced.timeline.segments.length - 1];
  console.log(
    `✅ 阶段2 时间轴水合完成，总时长(ms): ${lastSeg.audio.abs_end_ms}，首段触发 cues:`
  );
  for (const seg of voiced.timeline.segments.slice(0, 2)) {
    const cueSummary = seg.tactics_cues
      .map((c) => `${c.cue_id}@${c.trigger.resolved_abs_ms}ms(${c.action})`)
      .join(', ');
    console.log(`  [${seg.segment_id}] ${seg.dialogue.speaker_id}: ${cueSummary}`);
  }

  // 阶段 3：验证 20 区坐标映射 + 防重叠 + 3D 摄像机姿态计算
  const mapper = new TacticalCoordinateMapper({ minPlayerDistY: 7.0 });
  const focusPoint = mapper.resolveSingle({
    player_id: 'HOME_LB',
    team: 'home',
    target_zone: 'MID_DEF_LHS',
    sub_align: 'inside',
  });
  const pose = computeCameraPose({
    preset: 'behind_goal_high',
    targetPoint: focusPoint,
    transition: 'crane_smooth',
    duration_ms: 1400,
  });
  console.log('📍 MID_DEF_LHS(inside) 坐标(0-100):', focusPoint);
  console.log('🎥 对应 3D 摄像机姿态:', pose);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
