import type { MasterTimeline, CueTrigger, Segment } from '../types/timeline.js';

/**
 * 根据已生成的 TTS 字级时间戳，将整份脚本中所有 tactics_cues 和 broll_cues
 * 的相对锚点水合为全局绝对毫秒（resolved_abs_ms）。
 */
export function hydrateTimeline(timeline: MasterTimeline): MasterTimeline {
  let cursorMs = 0;

  for (const seg of timeline.segments) {
    if (seg.audio.status !== 'resolved' || seg.audio.duration_ms == null) {
      throw new Error(`Segment ${seg.segment_id} 尚未完成 TTS 音频定标`);
    }

    seg.audio.abs_start_ms = cursorMs;
    seg.audio.abs_end_ms = cursorMs + seg.audio.duration_ms;

    for (const cue of seg.tactics_cues) {
      cue.trigger.resolved_abs_ms = resolveTrigger(cue.trigger, seg, cursorMs);
    }

    for (const broll of seg.broll_cues) {
      broll.trigger.resolved_abs_ms = resolveTrigger(broll.trigger, seg, cursorMs);
    }

    cursorMs = seg.audio.abs_end_ms + (seg.dialogue.pause_after_ms ?? 300);
  }

  return timeline;
}

function resolveTrigger(
  trigger: CueTrigger,
  seg: Segment,
  segAbsStartMs: number
): number {
  const offset = trigger.offset_ms ?? 0;

  if (trigger.type === 'seg_start') {
    return Math.max(0, segAbsStartMs + offset);
  }

  if (trigger.type === 'seg_ratio') {
    const ratio = trigger.ratio ?? 0;
    const dur = seg.audio.duration_ms ?? 0;
    return Math.max(0, Math.round(segAbsStartMs + dur * ratio + offset));
  }

  // word_anchor：在 word_timestamps 中查找包含关键词的片段
  if (trigger.type === 'word_anchor' && trigger.match_text) {
    const matched = seg.audio.word_timestamps.find((w) =>
      w.word.includes(trigger.match_text!)
    );
    if (matched) {
      return Math.max(0, segAbsStartMs + matched.start_ms + offset);
    }
  }

  // 兜底：未匹配到关键词时退回段首
  return Math.max(0, segAbsStartMs + offset);
}
