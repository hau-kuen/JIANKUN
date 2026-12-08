import { hydrateTimeline } from '../pipeline/hydrator.js';
import {
  TacticalCoordinateMapper,
  type PlayerIntent,
  type Point,
  type TeamSide,
  type ZoneId,
} from '../director/tacticalMapper.js';
import type { CameraPreset, MasterTimeline, TacticsCue } from '../types/timeline.js';
import type { StudioPlayer } from './types.js';

export interface TimelineDispatchTarget {
  setCameraPreset(preset: CameraPreset, targetPoint?: Point, durationMs?: number): void;
  setFormation(team: TeamSide, formation: string, durationMs?: number): void;
  movePlayer(playerId: string, to: Point, durationMs?: number): void;
  passBall(to: Point, durationMs?: number): void;
  setFocus(playerIds: string[]): void;
  clearFocus(): void;
  highlightZoneKey(zoneKey: string): void;
  clearZoneHighlights(): void;
  drawPassArrow(from: Point, to: Point, color?: string, dashed?: boolean): void;
  clearAnnotations(): void;
  setSubtitle(speaker: string, text: string, speaking: boolean): void;
  clearSubtitle(): void;
  playSegmentAudio?(speaker: string, text: string, audioUrl?: string): void;
  stopAudio?(): void;
  getPlayers(): StudioPlayer[];
}

/**
 * 将 JIANKUN 的 MasterTimeline / TacticsCue + 20 区语义坐标系桥接到 3D 演播台
 */
export class TimelineAdapter {
  private readonly mapper = new TacticalCoordinateMapper({ minPlayerDistY: 7.0 });
  private timers: number[] = [];

  public dispatchCue(cue: TacticsCue, target: TimelineDispatchTarget): void {
    const p = cue.params;

    switch (cue.action) {
      case 'set_camera': {
        const preset = (p.preset as CameraPreset) ?? 'broadcast_main';
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 1200;
        let focusPt: Point = { x: 50, y: 50 };
        if (typeof p.target_zone === 'string') {
          focusPt = this.mapper.resolveSingle({
            player_id: '__cam__',
            team: (p.team as TeamSide) ?? 'home',
            target_zone: p.target_zone as ZoneId,
            perspective: 'camera_absolute',
          });
        } else if (
          typeof p.x === 'number' &&
          typeof p.y === 'number'
        ) {
          focusPt = { x: p.x, y: p.y };
        }
        target.setCameraPreset(preset, focusPt, duration);
        break;
      }

      case 'move_player': {
        const playerId = String(p.player_id ?? '');
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 900;
        if (!playerId) break;
        if (typeof p.target_zone === 'string') {
          const existing = target.getPlayers().find((pl) => pl.id === playerId);
          const pt = this.mapper.resolveSingle({
            player_id: playerId,
            team: (p.team as TeamSide) ?? existing?.team ?? 'home',
            target_zone: p.target_zone as ZoneId,
            perspective: (p.perspective as 'team_relative' | 'camera_absolute') ?? 'camera_absolute',
          });
          target.movePlayer(playerId, pt, duration);
        } else if (typeof p.x === 'number' && typeof p.y === 'number') {
          target.movePlayer(playerId, { x: p.x, y: p.y }, duration);
        }
        if (Array.isArray(p.focus_players)) {
          target.setFocus(p.focus_players.map(String));
        }
        break;
      }

      case 'batch_move_players': {
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 1000;
        const intents = Array.isArray(p.intents) ? (p.intents as PlayerIntent[]) : [];
        if (intents.length > 0) {
          const resolved = this.mapper.resolveBatch(intents);
          for (const pl of resolved) {
            target.movePlayer(pl.player_id, { x: pl.x, y: pl.y }, duration);
          }
        }
        break;
      }

      case 'pass_ball': {
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 750;
        if (typeof p.to_player_id === 'string') {
          const dest = target.getPlayers().find((pl) => pl.id === p.to_player_id);
          if (dest) target.passBall({ x: dest.x, y: dest.y }, duration);
        } else if (typeof p.target_zone === 'string') {
          const pt = this.mapper.resolveSingle({
            player_id: '__ball__',
            team: 'home',
            target_zone: p.target_zone as ZoneId,
            perspective: 'camera_absolute',
          });
          target.passBall(pt, duration);
        } else if (typeof p.x === 'number' && typeof p.y === 'number') {
          target.passBall({ x: p.x, y: p.y }, duration);
        }
        break;
      }

      case 'draw_arrow': {
        const color = typeof p.color === 'string' ? p.color : '#38bdf8';
        const dashed = Boolean(p.dashed);
        const fromPt = this.resolveEndpoint(p.from_zone, p.from_point, target);
        const toPt = this.resolveEndpoint(p.to_zone, p.to_point, target);
        if (fromPt && toPt) {
          target.drawPassArrow(fromPt, toPt, color, dashed);
        }
        break;
      }

      case 'highlight_zone': {
        if (p.clear === true) target.clearZoneHighlights();
        if (typeof p.zone_key === 'string') target.highlightZoneKey(p.zone_key);
        if (Array.isArray(p.zone_keys)) {
          for (const k of p.zone_keys) target.highlightZoneKey(String(k));
        }
        break;
      }

      case 'clear_annotations': {
        target.clearAnnotations();
        target.clearFocus();
        target.clearZoneHighlights();
        break;
      }

      case 'set_formation': {
        const team = (p.team as TeamSide) === 'away' ? 'away' : 'home';
        const formation = typeof p.formation === 'string' ? p.formation : '4-3-3';
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 1100;
        target.setFormation(team, formation, duration);
        break;
      }
    }
  }

  public playTimeline(timeline: MasterTimeline, target: TimelineDispatchTarget): Promise<void> {
    this.stop();
    const copy: MasterTimeline = JSON.parse(JSON.stringify(timeline));
    const hydrated = hydrateTimeline(copy);

    return new Promise((resolve) => {
      let maxEndMs = 0;

      for (const seg of hydrated.segments) {
        const startMs = seg.audio.abs_start_ms ?? 0;
        const endMs = seg.audio.abs_end_ms ?? startMs + 3000;
        maxEndMs = Math.max(maxEndMs, endMs);

        // 字幕条与解说音频同步
        this.schedule(startMs, () => {
          target.setSubtitle(seg.dialogue.speaker_id, seg.dialogue.text, true);
          target.playSegmentAudio?.(
            seg.dialogue.speaker_id,
            seg.dialogue.text,
            seg.audio.file_path
          );
        });

        for (const cue of seg.tactics_cues) {
          const triggerMs = cue.trigger.resolved_abs_ms ?? startMs;
          this.schedule(triggerMs, () => {
            this.dispatchCue(cue, target);
          });
        }
      }

      this.schedule(maxEndMs + 350, () => {
        target.clearSubtitle();
        resolve();
      });
    });
  }

  public stop(): void {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];
  }

  private schedule(delayMs: number, fn: () => void): void {
    const id = window.setTimeout(fn, Math.max(0, delayMs));
    this.timers.push(id);
  }

  private resolveEndpoint(
    zone: unknown,
    point: unknown,
    _target: TimelineDispatchTarget
  ): Point | null {
    if (typeof zone === 'string') {
      return this.mapper.resolveSingle({
        player_id: '__arrow__',
        team: 'home',
        target_zone: zone as ZoneId,
        perspective: 'camera_absolute',
      });
    }
    if (point && typeof point === 'object' && 'x' in point && 'y' in point) {
      const pt = point as Point;
      return { x: Number(pt.x), y: Number(pt.y) };
    }
    return null;
  }
}
