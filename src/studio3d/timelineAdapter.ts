import { hydrateTimeline } from '../pipeline/hydrator.js';
import {
  isGuardiolaZoneId,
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

  /**
   * 球员智能别名解析：
   * 兼容标准 ID (HOME_LB)、常见变体 (HOME_ST/HOME_9/AWAY_CM1)、中文位置 (左后卫/中锋) 或真实姓名 (哈兰德/B费)，
   * 彻底避免因大模型代号微小偏差导致指令静默失效、球员不动。
   */
  private resolvePlayerId(rawId: string, players: StudioPlayer[], teamHint?: TeamSide): string | null {
    const key = rawId.trim();
    if (!key || players.length === 0) return null;

    // 1. 精确 ID 命中
    const exact = players.find((p) => p.id.toLowerCase() === key.toLowerCase());
    if (exact) return exact.id;

    // 2. 按名字或号码命中
    const byName = players.find((p) => p.name && (p.name === key || p.name.includes(key) || key.includes(p.name)));
    if (byName) return byName.id;

    // 3. 解析球队前缀 + 位置角色别名
    const upper = key.toUpperCase();
    const inferredTeam: TeamSide | undefined =
      upper.startsWith('AWAY') || key.includes('客')
        ? 'away'
        : upper.startsWith('HOME') || key.includes('主')
          ? 'home'
          : teamHint;
    const pool = inferredTeam ? players.filter((p) => p.team === inferredTeam) : players;
    if (pool.length === 0) return null;

    // 号码匹配（如 HOME_9 / #10）
    const numMatch = key.match(/(?:_|#)(\d{1,2})$/);
    if (numMatch) {
      const byNum = pool.find((p) => p.number === Number(numMatch[1]));
      if (byNum) return byNum.id;
    }

    const roleAliases: Array<[RegExp, string[]]> = [
      [/GK|门将|守门员/i, ['GK']],
      [/LB|LWB|左后卫|左边卫/i, ['LB', 'LWB', 'CB']],
      [/RB|RWB|右后卫|右边卫/i, ['RB', 'RWB', 'CB']],
      [/LCB|RCB|CB\d?|中卫|中后卫/i, ['CB']],
      [/CDM|DM\d?|后腰/i, ['DM', 'CM']],
      [/CAM|AM\d?|前腰|攻击中场/i, ['AM', 'CM', 'DM']],
      [/CM\d?|中前卫|中场/i, ['CM', 'DM', 'AM']],
      [/LW|LM|左边锋|左翼/i, ['LW', 'LM', 'CF']],
      [/RW|RM|右边锋|右翼/i, ['RW', 'RM', 'CF']],
      [/ST|CF|FW|中锋|前锋/i, ['CF', 'ST', 'AM']],
    ];

    for (const [pattern, roles] of roleAliases) {
      if (pattern.test(key)) {
        // 如果带 2 后缀，优先挑该角色的第 2 位球员（如 CB2 / DM2）
        const preferSecond = /2$/.test(upper);
        const matches = pool.filter((p) => roles.includes(p.role.toUpperCase()));
        if (matches.length > 0) {
          return (preferSecond && matches[1] ? matches[1] : matches[0]).id;
        }
      }
    }

    return null;
  }

  public dispatchCue(cue: TacticsCue, target: TimelineDispatchTarget): void {
    const p = cue.params;
    const players = target.getPlayers();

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
        const rawPlayerId = String(p.player_id ?? '');
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 900;
        const playerId = rawPlayerId
          ? this.resolvePlayerId(rawPlayerId, players, p.team as TeamSide | undefined)
          : null;
        if (playerId) {
          if (typeof p.target_zone === 'string') {
            const existing = players.find((pl) => pl.id === playerId);
            // Z1~Z20 是底图绝对编号，始终不做镜像，保证人踩在对应数字格上；其余相对语义区走 team_relative
            const persp = isGuardiolaZoneId(p.target_zone)
              ? 'camera_absolute'
              : ((p.perspective as 'team_relative' | 'camera_absolute') ?? 'team_relative');
            const pt = this.mapper.resolveSingle({
              player_id: playerId,
              team: (p.team as TeamSide) ?? existing?.team ?? 'home',
              target_zone: p.target_zone as ZoneId,
              sub_align: p.sub_align as 'center' | 'forward' | 'back' | 'wide' | 'inside' | undefined,
              perspective: persp,
            });
            target.movePlayer(playerId, pt, duration);
          } else if (typeof p.x === 'number' && typeof p.y === 'number') {
            target.movePlayer(playerId, { x: p.x, y: p.y }, duration);
          }
        }
        const focusRaw = Array.isArray(p.focus_players)
          ? p.focus_players
          : Array.isArray(p.player_ids)
            ? p.player_ids
            : null;
        if (focusRaw) {
          if (focusRaw.length === 0) {
            target.clearFocus();
          } else {
            const mapped = focusRaw
              .map((id) => this.resolvePlayerId(String(id), players))
              .filter((x): x is string => Boolean(x));
            if (mapped.length > 0) target.setFocus(mapped);
          }
        }
        break;
      }

      case 'batch_move_players': {
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 1000;
        const intents = Array.isArray(p.intents) ? (p.intents as PlayerIntent[]) : [];
        if (intents.length > 0) {
          const normalizedIntents = intents
            .map((intent): PlayerIntent | null => {
              const resolvedId = this.resolvePlayerId(intent.player_id, players, intent.team);
              if (!resolvedId) return null;
              const existing = players.find((pl) => pl.id === resolvedId);
              const persp = isGuardiolaZoneId(String(intent.target_zone))
                ? 'camera_absolute'
                : (intent.perspective ?? 'team_relative');
              return {
                ...intent,
                player_id: resolvedId,
                team: intent.team ?? existing?.team ?? 'home',
                perspective: persp,
              };
            })
            .filter((x): x is PlayerIntent => x !== null);
          if (normalizedIntents.length > 0) {
            const resolved = this.mapper.resolveBatch(normalizedIntents);
            for (const pl of resolved) {
              target.movePlayer(pl.player_id, { x: pl.x, y: pl.y }, duration);
            }
          }
        }
        if (Array.isArray(p.focus_players)) {
          if (p.focus_players.length === 0) {
            target.clearFocus();
          } else {
            const mapped = p.focus_players
              .map((id) => this.resolvePlayerId(String(id), players))
              .filter((x): x is string => Boolean(x));
            if (mapped.length > 0) target.setFocus(mapped);
          }
        }
        break;
      }

      case 'pass_ball': {
        const duration = typeof p.duration_ms === 'number' ? p.duration_ms : 750;
        if (typeof p.to_player_id === 'string') {
          const resolvedId = this.resolvePlayerId(p.to_player_id, players);
          const dest = resolvedId ? players.find((pl) => pl.id === resolvedId) : undefined;
          if (dest) target.passBall({ x: dest.x, y: dest.y }, duration);
        } else if (typeof p.target_zone === 'string') {
          const teamSide = (p.team as TeamSide) ?? 'home';
          const persp = isGuardiolaZoneId(p.target_zone)
            ? 'camera_absolute'
            : ((p.perspective as 'team_relative' | 'camera_absolute') ?? 'team_relative');
          const pt = this.mapper.resolveSingle({
            player_id: '__ball__',
            team: teamSide,
            target_zone: p.target_zone as ZoneId,
            perspective: persp,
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
        const teamSide = (p.team as TeamSide) ?? 'home';
        const persp = (p.perspective as 'team_relative' | 'camera_absolute') ?? 'team_relative';
        const fromPt = this.resolveEndpoint(
          p.from_player_id,
          p.from_zone,
          p.from_point,
          players,
          teamSide,
          persp
        );
        const toPt = this.resolveEndpoint(
          p.to_player_id,
          p.to_zone,
          p.to_point,
          players,
          teamSide,
          persp
        );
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

      const safeCamCycle: CameraPreset[] = [
        'broadcast_main',
        'tactical_orbit',
        'behind_goal_high',
        'top_down_2d',
      ];
      let segIndex = 0;

      for (const seg of hydrated.segments) {
        const startMs = seg.audio.abs_start_ms ?? 0;
        const endMs = seg.audio.abs_end_ms ?? startMs + 3000;
        const durMs = Math.max(1000, endMs - startMs);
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

        // 防死镜保底：若该段无任何画面动作（或超 4 秒无镜头运动），自动补一镜安全中全景运镜，绝不僵死
        const hasCameraOrMove = seg.tactics_cues.some(
          (c) =>
            c.action === 'set_camera' ||
            c.action === 'move_player' ||
            c.action === 'batch_move_players' ||
            c.action === 'set_formation'
        );
        if (!hasCameraOrMove && durMs >= 2600) {
          const fallbackPreset = safeCamCycle[segIndex % safeCamCycle.length];
          this.schedule(startMs + 150, () => {
            target.setCameraPreset(fallbackPreset, { x: 52, y: 50 }, 1500);
          });
        }
        segIndex++;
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
    playerIdRaw: unknown,
    zone: unknown,
    point: unknown,
    players: StudioPlayer[],
    team: TeamSide,
    perspective: 'team_relative' | 'camera_absolute'
  ): Point | null {
    if (typeof playerIdRaw === 'string' && playerIdRaw.trim()) {
      const resolvedId = this.resolvePlayerId(playerIdRaw, players, team);
      const pl = resolvedId ? players.find((p) => p.id === resolvedId) : undefined;
      if (pl) return { x: pl.x, y: pl.y };
    }
    if (typeof zone === 'string') {
      const effectivePersp = isGuardiolaZoneId(zone) ? 'camera_absolute' : perspective;
      return this.mapper.resolveSingle({
        player_id: '__arrow__',
        team,
        target_zone: zone as ZoneId,
        perspective: effectivePersp,
      });
    }
    if (point && typeof point === 'object' && 'x' in point && 'y' in point) {
      const pt = point as Point;
      return { x: Number(pt.x), y: Number(pt.y) };
    }
    return null;
  }
}
