import {
  TacticalCoordinateMapper,
  type PlayerIntent,
  type Point,
  type SubAlign,
  type TeamSide,
  type ZoneId,
} from './tacticalMapper.js';
import type { StudioPlayer } from '../studio3d/types.js';

export type FormationName = '4-3-3' | '4-4-2' | '4-2-3-1' | '3-2-5' | '3-4-3' | '5-3-2';

interface FormationSlot {
  role: string;
  defaultNumber: number;
  zone: ZoneId;
  subAlign?: SubAlign;
}

/**
 * 基于 20 区语义坐标的标准足球阵型预设表（主队从左向右视角；客队自动做 180° 中心对称镜像）
 */
export const FORMATION_PRESETS: Record<FormationName, FormationSlot[]> = {
  '4-3-3': [
    { role: 'GK', defaultNumber: 1, zone: 'OWN_SIX_YARD', subAlign: 'center' },
    { role: 'LB', defaultNumber: 3, zone: 'BUILD_LW', subAlign: 'forward' },
    { role: 'LCB', defaultNumber: 4, zone: 'BUILD_LHS', subAlign: 'center' },
    { role: 'RCB', defaultNumber: 5, zone: 'BUILD_RHS', subAlign: 'center' },
    { role: 'RB', defaultNumber: 2, zone: 'BUILD_RW', subAlign: 'forward' },
    { role: 'DM', defaultNumber: 6, zone: 'MID_DEF_CEN', subAlign: 'center' },
    { role: 'LCM', defaultNumber: 8, zone: 'MID_ATT_LHS', subAlign: 'back' },
    { role: 'RCM', defaultNumber: 10, zone: 'MID_ATT_RHS', subAlign: 'back' },
    { role: 'LW', defaultNumber: 11, zone: 'ATT_LW', subAlign: 'back' },
    { role: 'CF', defaultNumber: 9, zone: 'ATT_CEN', subAlign: 'center' },
    { role: 'RW', defaultNumber: 7, zone: 'ATT_RW', subAlign: 'back' },
  ],
  '4-4-2': [
    { role: 'GK', defaultNumber: 1, zone: 'OWN_SIX_YARD', subAlign: 'center' },
    { role: 'LB', defaultNumber: 3, zone: 'BUILD_LW', subAlign: 'center' },
    { role: 'LCB', defaultNumber: 4, zone: 'BUILD_LHS', subAlign: 'center' },
    { role: 'RCB', defaultNumber: 5, zone: 'BUILD_RHS', subAlign: 'center' },
    { role: 'RB', defaultNumber: 2, zone: 'BUILD_RW', subAlign: 'center' },
    { role: 'LM', defaultNumber: 11, zone: 'MID_DEF_LW', subAlign: 'forward' },
    { role: 'LCM', defaultNumber: 6, zone: 'MID_DEF_LHS', subAlign: 'forward' },
    { role: 'RCM', defaultNumber: 8, zone: 'MID_DEF_RHS', subAlign: 'forward' },
    { role: 'RM', defaultNumber: 7, zone: 'MID_DEF_RW', subAlign: 'forward' },
    { role: 'ST', defaultNumber: 9, zone: 'MID_ATT_LHS', subAlign: 'forward' },
    { role: 'ST', defaultNumber: 10, zone: 'MID_ATT_RHS', subAlign: 'forward' },
  ],
  '4-2-3-1': [
    { role: 'GK', defaultNumber: 1, zone: 'OWN_SIX_YARD', subAlign: 'center' },
    { role: 'LB', defaultNumber: 3, zone: 'BUILD_LW', subAlign: 'forward' },
    { role: 'LCB', defaultNumber: 4, zone: 'BUILD_LHS', subAlign: 'center' },
    { role: 'RCB', defaultNumber: 5, zone: 'BUILD_RHS', subAlign: 'center' },
    { role: 'RB', defaultNumber: 2, zone: 'BUILD_RW', subAlign: 'forward' },
    { role: 'DM', defaultNumber: 6, zone: 'MID_DEF_LHS', subAlign: 'inside' },
    { role: 'DM', defaultNumber: 8, zone: 'MID_DEF_RHS', subAlign: 'inside' },
    { role: 'LW', defaultNumber: 11, zone: 'MID_ATT_LW', subAlign: 'forward' },
    { role: 'AM', defaultNumber: 10, zone: 'ZONE_14', subAlign: 'back' },
    { role: 'RW', defaultNumber: 7, zone: 'MID_ATT_RW', subAlign: 'forward' },
    { role: 'CF', defaultNumber: 9, zone: 'ATT_CEN', subAlign: 'center' },
  ],
  '3-2-5': [
    { role: 'GK', defaultNumber: 1, zone: 'OWN_SIX_YARD', subAlign: 'center' },
    { role: 'LCB', defaultNumber: 4, zone: 'MID_DEF_LHS', subAlign: 'back' },
    { role: 'CB', defaultNumber: 5, zone: 'MID_DEF_CEN', subAlign: 'back' },
    { role: 'RCB', defaultNumber: 3, zone: 'MID_DEF_RHS', subAlign: 'back' },
    { role: 'DM', defaultNumber: 6, zone: 'MID_DEF_LHS', subAlign: 'forward' },
    { role: 'DM', defaultNumber: 8, zone: 'MID_DEF_RHS', subAlign: 'forward' },
    { role: 'LW', defaultNumber: 11, zone: 'ATT_LW', subAlign: 'center' },
    { role: 'AM', defaultNumber: 10, zone: 'ATT_LHS', subAlign: 'back' },
    { role: 'CF', defaultNumber: 9, zone: 'ATT_CEN', subAlign: 'center' },
    { role: 'AM', defaultNumber: 7, zone: 'ATT_RHS', subAlign: 'back' },
    { role: 'RW', defaultNumber: 17, zone: 'ATT_RW', subAlign: 'center' },
  ],
  '3-4-3': [
    { role: 'GK', defaultNumber: 1, zone: 'OWN_SIX_YARD', subAlign: 'center' },
    { role: 'LCB', defaultNumber: 4, zone: 'BUILD_LHS', subAlign: 'forward' },
    { role: 'CB', defaultNumber: 5, zone: 'BUILD_CEN', subAlign: 'center' },
    { role: 'RCB', defaultNumber: 3, zone: 'BUILD_RHS', subAlign: 'forward' },
    { role: 'LWB', defaultNumber: 12, zone: 'MID_DEF_LW', subAlign: 'forward' },
    { role: 'LCM', defaultNumber: 6, zone: 'MID_DEF_LHS', subAlign: 'inside' },
    { role: 'RCM', defaultNumber: 8, zone: 'MID_DEF_RHS', subAlign: 'inside' },
    { role: 'RWB', defaultNumber: 2, zone: 'MID_DEF_RW', subAlign: 'forward' },
    { role: 'LW', defaultNumber: 11, zone: 'ATT_LHS', subAlign: 'wide' },
    { role: 'CF', defaultNumber: 9, zone: 'ATT_CEN', subAlign: 'center' },
    { role: 'RW', defaultNumber: 7, zone: 'ATT_RHS', subAlign: 'wide' },
  ],
  '5-3-2': [
    { role: 'GK', defaultNumber: 1, zone: 'OWN_SIX_YARD', subAlign: 'center' },
    { role: 'LWB', defaultNumber: 3, zone: 'BUILD_LW', subAlign: 'forward' },
    { role: 'LCB', defaultNumber: 4, zone: 'BUILD_LHS', subAlign: 'back' },
    { role: 'CB', defaultNumber: 5, zone: 'BUILD_CEN', subAlign: 'back' },
    { role: 'RCB', defaultNumber: 6, zone: 'BUILD_RHS', subAlign: 'back' },
    { role: 'RWB', defaultNumber: 2, zone: 'BUILD_RW', subAlign: 'forward' },
    { role: 'LCM', defaultNumber: 8, zone: 'MID_DEF_LHS', subAlign: 'center' },
    { role: 'CM', defaultNumber: 16, zone: 'MID_DEF_CEN', subAlign: 'center' },
    { role: 'RCM', defaultNumber: 10, zone: 'MID_DEF_RHS', subAlign: 'center' },
    { role: 'ST', defaultNumber: 9, zone: 'MID_ATT_LHS', subAlign: 'forward' },
    { role: 'ST', defaultNumber: 11, zone: 'MID_ATT_RHS', subAlign: 'forward' },
  ],
};

export function normalizeFormationName(raw: string): FormationName {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (cleaned in FORMATION_PRESETS) return cleaned as FormationName;
  if (cleaned.startsWith('3-2-5') || cleaned.startsWith('2-3-5')) return '3-2-5';
  if (cleaned.startsWith('4-2-3-1')) return '4-2-3-1';
  if (cleaned.startsWith('4-4-2')) return '4-4-2';
  if (cleaned.startsWith('3-4-3') || cleaned.startsWith('3-4-2-1')) return '3-4-3';
  if (cleaned.startsWith('5-3-2') || cleaned.startsWith('5-4-1')) return '5-3-2';
  return '4-3-3';
}

export interface FormationMovePlan {
  moves: Array<{ playerId: string; to: Point }>;
  createdPlayers: StudioPlayer[];
}

/**
 * 将某支球队平滑排布到指定阵型：
 * - 场上已有该队球员时保留原有姓名/号码/ID，仅平滑移动至对应阵型坐标（GK 锁定门将位）
 * - 场上球员不足或空球场时自动补齐缺位球员
 */
export function planFormationForTeam(
  team: TeamSide,
  formationRaw: string,
  existingPlayers: StudioPlayer[],
  mapper = new TacticalCoordinateMapper({ minPlayerDistY: 6.5 })
): FormationMovePlan {
  const formation = normalizeFormationName(formationRaw);
  const slots = FORMATION_PRESETS[formation];

  const intents: PlayerIntent[] = slots.map((slot, idx) => ({
    player_id: `SLOT_${idx}`,
    team,
    target_zone: slot.zone,
    sub_align: slot.subAlign ?? 'center',
    perspective: 'team_relative',
  }));

  const resolvedSlots = mapper.resolveBatch(intents);
  const teamPlayers = existingPlayers.filter((p) => p.team === team);

  const gkExisting = teamPlayers.find((p) => p.role.toUpperCase() === 'GK');
  const outfieldExisting = teamPlayers
    .filter((p) => p !== gkExisting)
    .sort((a, b) => (team === 'home' ? a.x - b.x : b.x - a.x));

  const moves: Array<{ playerId: string; to: Point }> = [];
  const createdPlayers: StudioPlayer[] = [];
  let outfieldIdx = 0;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const targetPt: Point = { x: resolvedSlots[i].x, y: resolvedSlots[i].y };

    if (slot.role === 'GK') {
      if (gkExisting) {
        moves.push({ playerId: gkExisting.id, to: targetPt });
      } else {
        createdPlayers.push({
          id: `${team.toUpperCase()}_GK`,
          team,
          number: 1,
          role: 'GK',
          name: team === 'home' ? '主门将' : '客门将',
          x: targetPt.x,
          y: targetPt.y,
        });
      }
      continue;
    }

    const existing = outfieldExisting[outfieldIdx++];
    if (existing) {
      moves.push({ playerId: existing.id, to: targetPt });
    } else {
      createdPlayers.push({
        id: `${team.toUpperCase()}_${slot.role}_${i}`,
        team,
        number: slot.defaultNumber,
        role: slot.role,
        name: `${team === 'home' ? '主' : '客'}${slot.role}`,
        x: targetPt.x,
        y: targetPt.y,
      });
    }
  }

  return { moves, createdPlayers };
}
