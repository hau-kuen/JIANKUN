import type { BrollCue } from '../types/timeline.js';

export interface BrollCandidate {
  source_url: string;
  media_type: 'image' | 'video';
  width: number;
  height: number;
  has_watermark: boolean;
  relevance_score: number;
}

export interface BrollResolver {
  /**
   * 根据分镜中的 B-roll 搜索意图检索并筛选素材，回填 resolved_asset
   */
  resolve(cue: BrollCue): Promise<BrollCue>;
}

/**
 * 占位实现：后续接入外部素材检索 API + VLM/CLIP 抽帧筛选 + 防版权防雷过滤
 */
export class PlaceholderBrollResolver implements BrollResolver {
  async resolve(cue: BrollCue): Promise<BrollCue> {
    return {
      ...cue,
      resolved_asset: {
        status: 'pending',
        motion_effect:
          cue.search_intent.media_type === 'image' ? 'ken_burns_zoom_in' : 'none',
      },
    };
  }
}
