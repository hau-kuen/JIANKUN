import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { computeCameraPose } from '../director/cameraController.js';
import type { CameraPreset } from '../types/timeline.js';
import type { Point } from '../director/tacticalMapper.js';
import type {
  BroadcastCameraId,
  CameraEasing,
  CameraKeyframe,
  CameraMotionPresetId,
} from './types.js';

export const BROADCAST_CAMERAS: Record<BroadcastCameraId, CameraKeyframe> = {
  top_vertical: {
    position: { x: 0, y: 118, z: 0.05 },
    target: { x: 0, y: 0, z: 0 },
    fov: 46,
  },
  top_horizontal: {
    position: { x: 0, y: 92, z: 0.05 },
    target: { x: 0, y: 0, z: 0 },
    fov: 44,
  },
  broadcast_main: {
    position: { x: 0, y: 34, z: 62 },
    target: { x: 0, y: 0, z: 0 },
    fov: 38,
  },
  behind_goal_5ch: {
    position: { x: -72, y: 24, z: 0 },
    target: { x: 10, y: 0, z: 0 },
    fov: 42,
  },
  zone_14_front: {
    position: { x: 16, y: 16, z: 32 },
    target: { x: 30, y: 0, z: 0 },
    fov: 36,
  },
  corner_30: {
    position: { x: -48, y: 28, z: 48 },
    target: { x: 10, y: 0, z: -2 },
    fov: 40,
  },
  touchline_low: {
    position: { x: 8, y: 8.5, z: 42 },
    target: { x: 18, y: 0.5, z: -4 },
    fov: 44,
  },
  dugout: {
    position: { x: -16, y: 4.2, z: 38 },
    target: { x: 24, y: 1.2, z: -2 },
    fov: 48,
  },
};

interface ActiveTransition {
  from: CameraKeyframe;
  to: CameraKeyframe;
  startTime: number;
  durationMs: number;
  easing: CameraEasing;
  orbit360?: boolean;
}

export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private transition: ActiveTransition | null = null;
  private keyframeA: CameraKeyframe | null = null;
  private keyframeB: CameraKeyframe | null = null;
  private microDriftEnabled = false;
  private driftAnchor: CameraKeyframe | null = null;
  private driftStartMs = 0;

  constructor(domElement: HTMLElement, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 450);
    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 10;
    this.controls.maxDistance = 180;

    this.applyKeyframeImmediate(BROADCAST_CAMERAS.broadcast_main);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public getCurrentKeyframe(): CameraKeyframe {
    return {
      position: { x: this.camera.position.x, y: this.camera.position.y, z: this.camera.position.z },
      target: { x: this.controls.target.x, y: this.controls.target.y, z: this.controls.target.z },
      fov: this.camera.fov,
    };
  }

  public setMicroDrift(enabled: boolean): void {
    this.microDriftEnabled = enabled;
    if (enabled) {
      this.driftAnchor = this.getCurrentKeyframe();
      this.driftStartMs = performance.now();
    }
  }

  public setKeyframeA(): CameraKeyframe {
    this.keyframeA = this.getCurrentKeyframe();
    return this.keyframeA;
  }

  public setKeyframeB(): CameraKeyframe {
    this.keyframeB = this.getCurrentKeyframe();
    return this.keyframeB;
  }

  public playAB(durationMs = 2600, easing: CameraEasing = 'smooth'): boolean {
    if (!this.keyframeA || !this.keyframeB) return false;
    this.applyKeyframeImmediate(this.keyframeA);
    this.transitionTo(this.keyframeB, durationMs, easing);
    return true;
  }

  /** 对接 JIANKUN 统一时间轴协议的 5 大语义机位 */
  public moveToSemanticPreset(
    preset: CameraPreset,
    targetPoint: Point = { x: 50, y: 50 },
    durationMs = 1200,
    easing: CameraEasing = 'smooth'
  ): void {
    const pose = computeCameraPose({
      preset,
      targetPoint,
      transition: durationMs <= 50 ? 'cut' : 'crane_smooth',
      duration_ms: durationMs,
    });
    this.transitionTo(
      {
        position: pose.position,
        target: pose.lookAt,
        fov: pose.fov,
      },
      durationMs,
      easing
    );
  }

  /** 8 组广播机位快切 */
  public moveToBroadcast(
    id: BroadcastCameraId,
    durationMs = 950,
    easing: CameraEasing = 'smooth'
  ): void {
    this.transitionTo(BROADCAST_CAMERAS[id], durationMs, easing);
  }

  /** 6 组演播室一键预设运镜 */
  public playMotionPreset(
    id: CameraMotionPresetId,
    durationMs = 3000,
    easing: CameraEasing = 'smooth'
  ): void {
    switch (id) {
      case 'vertical_to_front_3d':
        this.applyKeyframeImmediate(BROADCAST_CAMERAS.top_vertical);
        this.transitionTo(BROADCAST_CAMERAS.broadcast_main, durationMs, easing);
        break;
      case 'horizontal_to_angled_30':
        this.applyKeyframeImmediate(BROADCAST_CAMERAS.top_horizontal);
        this.transitionTo(BROADCAST_CAMERAS.corner_30, durationMs, easing);
        break;
      case 'top_to_behind_goal_push':
        this.applyKeyframeImmediate(BROADCAST_CAMERAS.top_horizontal);
        this.transitionTo(BROADCAST_CAMERAS.behind_goal_5ch, durationMs, easing);
        break;
      case 'broadcast_to_zone14':
        this.applyKeyframeImmediate(BROADCAST_CAMERAS.broadcast_main);
        this.transitionTo(BROADCAST_CAMERAS.zone_14_front, durationMs, easing);
        break;
      case 'flank_low_flyby':
        this.applyKeyframeImmediate({
          position: { x: -45, y: 9, z: 38 },
          target: { x: -10, y: 0.5, z: 18 },
          fov: 44,
        });
        this.transitionTo(
          {
            position: { x: 42, y: 9.5, z: 36 },
            target: { x: 35, y: 0.5, z: 4 },
            fov: 40,
          },
          durationMs,
          easing
        );
        break;
      case 'studio_orbit_360': {
        const start: CameraKeyframe = {
          position: { x: 0, y: 36, z: 68 },
          target: { x: 0, y: 0, z: 0 },
          fov: 40,
        };
        this.applyKeyframeImmediate(start);
        this.transition = {
          from: start,
          to: start,
          startTime: performance.now(),
          durationMs,
          easing,
          orbit360: true,
        };
        break;
      }
    }
  }

  public transitionTo(
    to: CameraKeyframe,
    durationMs = 1000,
    easing: CameraEasing = 'smooth'
  ): void {
    if (durationMs <= 16) {
      this.transition = null;
      this.applyKeyframeImmediate(to);
      this.driftAnchor = { ...to };
      this.driftStartMs = performance.now();
      return;
    }
    this.transition = {
      from: this.getCurrentKeyframe(),
      to,
      startTime: performance.now(),
      durationMs,
      easing,
    };
  }

  public tick(nowMs: number): void {
    if (this.transition) {
      const tr = this.transition;
      const rawT = Math.min(1, (nowMs - tr.startTime) / tr.durationMs);
      const t =
        tr.easing === 'linear'
          ? rawT
          : rawT < 0.5
            ? 4 * rawT * rawT * rawT
            : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      if (tr.orbit360) {
        const angle = t * Math.PI * 2;
        const radius = 68;
        this.camera.position.set(Math.sin(angle) * radius, 36, Math.cos(angle) * radius);
        this.controls.target.set(0, 0, 0);
        this.camera.fov = tr.from.fov;
        this.camera.updateProjectionMatrix();
      } else {
        this.camera.position.set(
          THREE.MathUtils.lerp(tr.from.position.x, tr.to.position.x, t),
          THREE.MathUtils.lerp(tr.from.position.y, tr.to.position.y, t),
          THREE.MathUtils.lerp(tr.from.position.z, tr.to.position.z, t)
        );
        this.controls.target.set(
          THREE.MathUtils.lerp(tr.from.target.x, tr.to.target.x, t),
          THREE.MathUtils.lerp(tr.from.target.y, tr.to.target.y, t),
          THREE.MathUtils.lerp(tr.from.target.z, tr.to.target.z, t)
        );
        this.camera.fov = THREE.MathUtils.lerp(tr.from.fov, tr.to.fov, t);
        this.camera.updateProjectionMatrix();
      }

      if (rawT >= 1) {
        this.transition = null;
        this.driftAnchor = this.getCurrentKeyframe();
        this.driftStartMs = nowMs;
      }
    } else if (this.microDriftEnabled && this.driftAnchor) {
      // 电影感微漂移：镜头到位后极轻微缓慢推进与呼吸摆动，避免画面僵死
      const elapsedSec = (nowMs - this.driftStartMs) / 1000;
      const swayX = Math.sin(elapsedSec * 0.35) * 0.9;
      const pushY = Math.sin(elapsedSec * 0.22) * 0.35;
      this.camera.position.set(
        this.driftAnchor.position.x + swayX,
        Math.max(2.5, this.driftAnchor.position.y + pushY),
        this.driftAnchor.position.z
      );
    }

    this.controls.update();
  }

  private applyKeyframeImmediate(kf: CameraKeyframe): void {
    this.camera.position.set(kf.position.x, kf.position.y, kf.position.z);
    this.controls.target.set(kf.target.x, kf.target.y, kf.target.z);
    this.camera.fov = kf.fov;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  public dispose(): void {
    this.controls.dispose();
  }
}
