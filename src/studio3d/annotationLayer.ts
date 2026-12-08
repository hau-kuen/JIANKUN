import * as THREE from 'three';
import {
  PITCH_LENGTH_M,
  PITCH_WIDTH_M,
  pitchPctToWorld,
  type AnnotationRecord,
  type StudioPlayer,
  type TacticalOverlays,
} from './types.js';
import type { Point } from '../director/tacticalMapper.js';

interface PulseEntry {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  speed: number;
}

export class AnnotationLayer {
  public readonly group = new THREE.Group();
  private readonly userGroup = new THREE.Group();
  private readonly overlayGroup = new THREE.Group();

  private records: AnnotationRecord[] = [];
  private pulses: PulseEntry[] = [];
  private overlays: TacticalOverlays = {
    showHomeOffsideLine: false,
    showAwayOffsideLine: false,
    showHomeCompactHull: false,
    showAwayCompactHull: false,
  };

  constructor() {
    this.group.add(this.overlayGroup, this.userGroup);
  }

  public getRecords(): AnnotationRecord[] {
    return [...this.records];
  }

  public addAnnotation(record: AnnotationRecord, players: StudioPlayer[]): void {
    this.records.push(record);
    this.rebuildUserAnnotations(players);
  }

  public undo(players: StudioPlayer[]): boolean {
    if (this.records.length === 0) return false;
    this.records.pop();
    this.rebuildUserAnnotations(players);
    return true;
  }

  public clear(players: StudioPlayer[]): void {
    this.records = [];
    this.rebuildUserAnnotations(players);
  }

  public setOverlays(patch: Partial<TacticalOverlays>, players: StudioPlayer[]): void {
    this.overlays = { ...this.overlays, ...patch };
    this.rebuildLiveOverlays(players);
  }

  public getOverlays(): TacticalOverlays {
    return { ...this.overlays };
  }

  /** 当球员拖拽或动画跑位时，同步刷新所有绑定球员的标注与实时战术层 */
  public syncWithPlayers(players: StudioPlayer[]): void {
    const hasPlayerBound = this.records.some((r) => r.playerIds && r.playerIds.length > 0);
    if (hasPlayerBound) {
      this.rebuildUserAnnotations(players);
    }
    if (
      this.overlays.showHomeOffsideLine ||
      this.overlays.showAwayOffsideLine ||
      this.overlays.showHomeCompactHull ||
      this.overlays.showAwayCompactHull
    ) {
      this.rebuildLiveOverlays(players);
    }
  }

  public tick(nowMs: number): void {
    const sec = nowMs / 1000;
    for (const p of this.pulses) {
      const t = (sec * p.speed) % 1;
      p.mesh.position.lerpVectors(p.from, p.to, t);
    }
  }

  private rebuildUserAnnotations(players: StudioPlayer[]): void {
    this.clearGroup(this.userGroup);
    this.pulses = [];
    const byId = new Map(players.map((p) => [p.id, p]));

    for (const rec of this.records) {
      switch (rec.type) {
        case 'spotlight': {
          const p = rec.playerIds?.[0] ? byId.get(rec.playerIds[0]) : undefined;
          if (!p) break;
          const w = pitchPctToWorld({ x: p.x, y: p.y });
          this.addSpotlightMesh(w.x, w.z, rec.color);
          break;
        }
        case 'pass_arrow':
        case 'run_arrow': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 2) {
            this.addArrow(pts[0], pts[pts.length - 1], rec.color, rec.type === 'run_arrow', rec.type === 'pass_arrow');
          }
          break;
        }
        case 'vision_cone': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 2) {
            this.addVisionCone(pts[0], pts[1], rec.color, rec.angleDeg ?? 58);
          }
          break;
        }
        case 'space_ellipse': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 1) {
            const center = pts[0];
            const rx = rec.radiusX ?? 8;
            const ry = rec.radiusY ?? 5.5;
            this.addSpaceEllipse(center, rx, ry, rec.color);
          }
          break;
        }
        case 'zone_rect': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 2) {
            this.addZoneRect(pts[0], pts[1], rec.color);
          }
          break;
        }
        case 'formation_chain': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 2) {
            this.addFormationChain(pts, rec.color, Boolean(rec.dashed));
          }
          break;
        }
        case 'closed_polygon': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 3) {
            this.addClosedPolygon(pts, rec.color, this.userGroup, 0.2);
          }
          break;
        }
        case 'distance_ruler': {
          const pts = this.resolvePoints(rec, byId);
          if (pts.length >= 2) {
            this.addDistanceRuler(pts[0], pts[1], rec.color);
          }
          break;
        }
      }
    }
  }

  private rebuildLiveOverlays(players: StudioPlayer[]): void {
    this.clearGroup(this.overlayGroup);

    if (this.overlays.showHomeOffsideLine) {
      // 主队防守左门，最后一名外场防守队员（排除 GK）决定客队进攻越位线
      const defenders = players.filter((p) => p.team === 'home' && p.role.toUpperCase() !== 'GK');
      if (defenders.length > 0) {
        const lastDef = defenders.reduce((min, p) => (p.x < min.x ? p : min), defenders[0]);
        this.addOffsideLine(lastDef.x, '#f43f5e', 'left');
      }
    }

    if (this.overlays.showAwayOffsideLine) {
      // 客队防守右门，最后一名外场防守队员（排除 GK）决定主队进攻越位线
      const defenders = players.filter((p) => p.team === 'away' && p.role.toUpperCase() !== 'GK');
      if (defenders.length > 0) {
        const lastDef = defenders.reduce((max, p) => (p.x > max.x ? p : max), defenders[0]);
        this.addOffsideLine(lastDef.x, '#38bdf8', 'right');
      }
    }

    if (this.overlays.showHomeCompactHull) {
      const outfield = players
        .filter((p) => p.team === 'home' && p.role.toUpperCase() !== 'GK')
        .map((p) => ({ x: p.x, y: p.y }));
      const hull = computeConvexHull(outfield);
      if (hull.length >= 3) {
        this.addClosedPolygon(hull, '#f43f5e', this.overlayGroup, 0.14);
      }
    }

    if (this.overlays.showAwayCompactHull) {
      const outfield = players
        .filter((p) => p.team === 'away' && p.role.toUpperCase() !== 'GK')
        .map((p) => ({ x: p.x, y: p.y }));
      const hull = computeConvexHull(outfield);
      if (hull.length >= 3) {
        this.addClosedPolygon(hull, '#38bdf8', this.overlayGroup, 0.14);
      }
    }
  }

  private resolvePoints(rec: AnnotationRecord, byId: Map<string, StudioPlayer>): Point[] {
    if (rec.playerIds && rec.playerIds.length > 0) {
      const out: Point[] = [];
      for (const id of rec.playerIds) {
        const p = byId.get(id);
        if (p) out.push({ x: p.x, y: p.y });
      }
      return out;
    }
    return rec.points ?? [];
  }

  private addSpotlightMesh(wx: number, wz: number, color: string): void {
    // 演播聚光灯柱 + 地面柔和光晕
    const coneMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2, 16, 28, 1, true), coneMat);
    cone.position.set(wx, 8.05, wz);
    this.userGroup.add(cone);

    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(3.2, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false })
    );
    disc.rotation.order = 'YXZ';
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(wx, 0.045, wz);
    this.userGroup.add(disc);
  }

  private addArrow(
    fromPt: Point,
    toPt: Point,
    color: string,
    dashed: boolean,
    withPulse: boolean
  ): void {
    const a = pitchPctToWorld(fromPt);
    const b = pitchPctToWorld(toPt);
    const start = new THREE.Vector3(a.x, 0.07, a.z);
    const end = new THREE.Vector3(b.x, 0.07, b.z);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.4) return;

    const lineGeo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const lineMat = dashed
      ? new THREE.LineDashedMaterial({ color, dashSize: 1.4, gapSize: 0.9 })
      : new THREE.LineBasicMaterial({ color });
    const line = new THREE.Line(lineGeo, lineMat);
    if (dashed) line.computeLineDistances();
    this.userGroup.add(line);

    // 贴地实心箭头头部
    const headShape = new THREE.Shape();
    headShape.moveTo(0, 1.4);
    headShape.lineTo(-0.85, -0.7);
    headShape.lineTo(0.85, -0.7);
    headShape.closePath();

    const headMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(headShape),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthWrite: false })
    );
    headMesh.rotation.order = 'YXZ';
    headMesh.rotation.x = -Math.PI / 2;
    headMesh.rotation.y = Math.atan2(dir.x, -dir.z);
    headMesh.position.set(end.x, 0.08, end.z);
    this.userGroup.add(headMesh);

    if (withPulse) {
      const pulseMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 12),
        new THREE.MeshBasicMaterial({ color: '#ffffff' })
      );
      pulseMesh.position.copy(start);
      this.userGroup.add(pulseMesh);
      this.pulses.push({ mesh: pulseMesh, from: start, to: end, speed: 0.75 });
    }
  }

  private addVisionCone(fromPt: Point, toPt: Point, color: string, angleDeg: number): void {
    const a = pitchPctToWorld(fromPt);
    const b = pitchPctToWorld(toPt);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const radius = Math.max(4, Math.hypot(dx, dz));
    const halfRad = ((angleDeg / 2) * Math.PI) / 180;
    const baseAngle = Math.atan2(-dz, dx);

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.absarc(0, 0, radius, baseAngle - halfRad, baseAngle + halfRad, false);
    shape.lineTo(0, 0);

    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(shape, 28),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(a.x, 0.055, a.z);
    this.userGroup.add(mesh);
  }

  /** 带 45° 斜纹阴影与微光边的空间空当椭圆（严格贴地） */
  private addSpaceEllipse(centerPt: Point, rxM: number, rzM: number, color: string): void {
    const c = pitchPctToWorld(centerPt);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 512, 512);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(256, 256, 234, 234, 0, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(color, 0.16);
    ctx.fill();
    ctx.clip();

    // 45° 斜纹阴影
    ctx.strokeStyle = hexToRgba(color, 0.34);
    ctx.lineWidth = 6;
    for (let i = -512; i < 1024; i += 28) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i - 512, 512);
      ctx.stroke();
    }
    ctx.restore();

    // 微光外边
    ctx.beginPath();
    ctx.ellipse(256, 256, 234, 234, 0, 0, Math.PI * 2);
    ctx.strokeStyle = hexToRgba(color, 0.85);
    ctx.lineWidth = 8;
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(rxM * 2, rzM * 2),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
    );
    mesh.rotation.order = 'YXZ';
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(c.x, 0.05, c.z);
    this.userGroup.add(mesh);
  }

  private addZoneRect(p1: Point, p2: Point, color: string): void {
    const a = pitchPctToWorld(p1);
    const b = pitchPctToWorld(p2);
    const w = Math.max(1.5, Math.abs(b.x - a.x));
    const h = Math.max(1.5, Math.abs(b.z - a.z));
    const cx = (a.x + b.x) / 2;
    const cz = (a.z + b.z) / 2;

    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false })
    );
    fill.rotation.order = 'YXZ';
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(cx, 0.05, cz);
    this.userGroup.add(fill);

    const edges = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(cx - w / 2, 0.065, cz - h / 2),
        new THREE.Vector3(cx + w / 2, 0.065, cz - h / 2),
        new THREE.Vector3(cx + w / 2, 0.065, cz + h / 2),
        new THREE.Vector3(cx - w / 2, 0.065, cz + h / 2),
      ]),
      new THREE.LineBasicMaterial({ color })
    );
    this.userGroup.add(edges);
  }

  /** 阵型链 / 压迫包围线（开放折线，无双圆圈，严格贴地） */
  private addFormationChain(pts: Point[], color: string, dashed: boolean): void {
    const vectors = pts.map((p) => {
      const w = pitchPctToWorld(p);
      return new THREE.Vector3(w.x, 0.075, w.z);
    });
    const geo = new THREE.BufferGeometry().setFromPoints(vectors);
    const mat = dashed
      ? new THREE.LineDashedMaterial({ color, dashSize: 1.5, gapSize: 0.9 })
      : new THREE.LineBasicMaterial({ color });
    const line = new THREE.Line(geo, mat);
    if (dashed) line.computeLineDistances();
    this.userGroup.add(line);
  }

  private addClosedPolygon(
    pts: Point[],
    color: string,
    targetGroup: THREE.Group,
    opacity: number
  ): void {
    const worldPts = pts.map((p) => pitchPctToWorld(p));
    const shape = new THREE.Shape();
    shape.moveTo(worldPts[0].x, -worldPts[0].z);
    for (let i = 1; i < worldPts.length; i++) {
      shape.lineTo(worldPts[i].x, -worldPts[i].z);
    }
    shape.closePath();

    const fill = new THREE.Mesh(
      new THREE.ShapeGeometry(shape),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    fill.rotation.order = 'YXZ';
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.045;
    targetGroup.add(fill);

    const loopPts = worldPts.map((w) => new THREE.Vector3(w.x, 0.07, w.z));
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(loopPts),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 })
    );
    targetGroup.add(border);
  }

  /** 动态球员间距标尺（实时显示 FIFA 真实米数） */
  private addDistanceRuler(p1: Point, p2: Point, color: string): void {
    const a = pitchPctToWorld(p1);
    const b = pitchPctToWorld(p2);
    const distM = Math.hypot(b.x - a.x, b.z - a.z);

    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(a.x, 0.08, a.z),
        new THREE.Vector3(b.x, 0.08, b.z),
      ]),
      new THREE.LineDashedMaterial({ color, dashSize: 0.9, gapSize: 0.6 })
    );
    line.computeLineDistances();
    this.userGroup.add(line);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 72;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(8, 15, 29, 0.86)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(14, 10, 228, 52, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 32px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${distM.toFixed(1)}m`, 128, 36);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    sprite.position.set((a.x + b.x) / 2, 1.1, (a.z + b.z) / 2);
    sprite.scale.set(4.8, 1.35, 1);
    sprite.renderOrder = 25;
    this.userGroup.add(sprite);
  }

  private addOffsideLine(xPct: number, color: string, behindSide: 'left' | 'right'): void {
    const wx = ((xPct - 50) / 100) * PITCH_LENGTH_M;
    const halfW = PITCH_WIDTH_M / 2;

    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(wx, 0.075, -halfW),
        new THREE.Vector3(wx, 0.075, halfW),
      ]),
      new THREE.LineDashedMaterial({ color, dashSize: 1.6, gapSize: 1.0 })
    );
    line.computeLineDistances();
    this.overlayGroup.add(line);

    // 防线身后纵深带
    const edgeX = behindSide === 'left' ? -PITCH_LENGTH_M / 2 : PITCH_LENGTH_M / 2;
    const depthW = Math.abs(wx - edgeX);
    if (depthW > 0.5) {
      const band = new THREE.Mesh(
        new THREE.PlaneGeometry(depthW, PITCH_WIDTH_M),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.08,
          depthWrite: false,
        })
      );
      band.rotation.order = 'YXZ';
      band.rotation.x = -Math.PI / 2;
      band.position.set((wx + edgeX) / 2, 0.035, 0);
      this.overlayGroup.add(band);
    }
  }

  private clearGroup(grp: THREE.Group): void {
    while (grp.children.length > 0) {
      const obj = grp.children[0];
      grp.remove(obj);
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => m.dispose());
        } else {
          if ('map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose();
          mat.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    }
  }

  public dispose(): void {
    this.clearGroup(this.userGroup);
    this.clearGroup(this.overlayGroup);
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
}

/** Andrew 单调链二维凸包算法，用于计算阵型紧凑块 */
function computeConvexHull(points: Point[]): Point[] {
  if (points.length <= 2) return points;
  const pts = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o: Point, a: Point, b: Point) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}
