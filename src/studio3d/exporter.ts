import type { SubtitleOverlayState } from './types.js';

/**
 * 负责将 Three.js 画面 + 底部解说字幕条（解说员铭牌 + 动态声波）合成并导出
 * 支持：高清 PNG 截图、纯净运镜/有声 AI 节目 WebM 录制
 */
export class StudioExporter {
  private compositeCanvas: HTMLCanvasElement;
  private compositeCtx: CanvasRenderingContext2D;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private isRecordingFlag = false;

  constructor() {
    this.compositeCanvas = document.createElement('canvas');
    const ctx = this.compositeCanvas.getContext('2d');
    if (!ctx) throw new Error('Unable to create 2D composite canvas');
    this.compositeCtx = ctx;
  }

  public get recording(): boolean {
    return this.isRecordingFlag;
  }

  /** 每帧把 WebGL 画布 + 字幕条合成到输出画布（仅在录制或截图时调用） */
  public drawCompositeFrame(
    webglCanvas: HTMLCanvasElement,
    subtitle: SubtitleOverlayState,
    nowMs: number
  ): void {
    const w = webglCanvas.width;
    const h = webglCanvas.height;
    if (this.compositeCanvas.width !== w || this.compositeCanvas.height !== h) {
      this.compositeCanvas.width = w;
      this.compositeCanvas.height = h;
    }

    const ctx = this.compositeCtx;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(webglCanvas, 0, 0, w, h);

    if (subtitle.visible && subtitle.text) {
      this.drawSubtitleBar(ctx, w, h, subtitle, nowMs);
    }
  }

  public exportPng(
    webglCanvas: HTMLCanvasElement,
    subtitle: SubtitleOverlayState,
    filename = `jiankun_tactics_${Date.now()}.png`
  ): string {
    this.drawCompositeFrame(webglCanvas, subtitle, performance.now());
    const dataUrl = this.compositeCanvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    a.click();
    return dataUrl;
  }

  public startRecording(
    webglCanvas: HTMLCanvasElement,
    subtitle: SubtitleOverlayState,
    audioStream?: MediaStream
  ): void {
    if (this.isRecordingFlag) return;
    this.drawCompositeFrame(webglCanvas, subtitle, performance.now());

    const videoStream = this.compositeCanvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }

    const combined = new MediaStream(tracks);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';

    this.chunks = [];
    this.recorder = new MediaRecorder(combined, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
    });
    this.recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) this.chunks.push(ev.data);
    };
    this.recorder.start(250);
    this.isRecordingFlag = true;
  }

  public stopRecording(autoDownload = true, filename?: string): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.recorder || !this.isRecordingFlag) {
        reject(new Error('No active recording'));
        return;
      }
      const rec = this.recorder;
      rec.onstop = () => {
        this.isRecordingFlag = false;
        const blob = new Blob(this.chunks, { type: rec.mimeType || 'video/webm' });
        if (autoDownload) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename ?? `jiankun_studio_${Date.now()}.webm`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        }
        resolve(blob);
      };
      rec.stop();
    });
  }

  private drawSubtitleBar(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sub: SubtitleOverlayState,
    nowMs: number
  ): void {
    const barH = Math.max(76, Math.round(h * 0.1));
    const padX = Math.round(w * 0.08);
    const barW = w - padX * 2;
    const barY = h - barH - Math.round(h * 0.035);

    ctx.save();
    ctx.fillStyle = 'rgba(8, 15, 29, 0.84)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(padX, barY, barW, barH, 14);
    ctx.fill();
    ctx.stroke();

    // 左侧解说员铭牌 + 动态跳动声波条
    const badgeX = padX + 20;
    const badgeY = barY + barH / 2;
    ctx.fillStyle = '#38bdf8';
    ctx.font = `700 ${Math.round(barH * 0.28)}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const speakerLabel =
      sub.speaker === 'jiankun'
        ? '阿琨'
        : sub.speaker === 'zhuning'
          ? '小宁子'
          : sub.speaker.toUpperCase();
    ctx.fillText(speakerLabel, badgeX, badgeY);

    const waveX = badgeX + ctx.measureText(speakerLabel).width + 16;
    const sec = nowMs / 1000;
    for (let i = 0; i < 5; i++) {
      const amp = sub.speaking
        ? 0.35 + 0.65 * Math.abs(Math.sin(sec * 9 + i * 1.1))
        : 0.25;
      const wh = barH * 0.34 * amp;
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(waveX + i * 7, badgeY - wh / 2, 4, wh);
    }

    // 战术字幕正文
    ctx.fillStyle = '#f8fafc';
    ctx.font = `600 ${Math.round(barH * 0.31)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(sub.text, waveX + 52, badgeY, barW - (waveX - padX) - 72);
    ctx.restore();
  }
}
