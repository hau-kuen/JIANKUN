/**
 * 3D 演播台浏览器端音频播放器：
 * 1. 若分镜带有已合成的 .wav URL，通过 Web Audio API 播放并输出 MediaStream 给 WebM 录制器合轨
 * 2. 若本地试播尚无 .wav，则自动使用浏览器 Web Speech API 按 jiankun/zhuning 区分语速与音调兜底朗读
 */
export class StudioAudioPlayer {
  private ctx: AudioContext | null = null;
  private destNode: MediaStreamAudioDestinationNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private muted = false;

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getAudioStream(): MediaStream | undefined {
    this.ensureContext();
    return this.destNode?.stream;
  }

  public async playSegment(
    speakerId: string,
    text: string,
    audioUrl?: string
  ): Promise<void> {
    if (this.muted) return;

    // 优先播放真实 TTS WAV（支持混入 WebM 录制音轨）
    if (audioUrl && /^(\/|https?:|blob:|data:)/i.test(audioUrl)) {
      try {
        this.ensureContext();
        if (this.ctx!.state === 'suspended') {
          await this.ctx!.resume();
        }
        const resp = await fetch(audioUrl);
        if (resp.ok) {
          const arr = await resp.arrayBuffer();
          const audioBuf = await this.ctx!.decodeAudioData(arr);
          const source = this.ctx!.createBufferSource();
          source.buffer = audioBuf;
          source.connect(this.ctx!.destination);
          if (this.destNode) source.connect(this.destNode);
          this.activeSources.push(source);
          source.onended = () => {
            const idx = this.activeSources.indexOf(source);
            if (idx >= 0) this.activeSources.splice(idx, 1);
          };
          source.start();
          return;
        }
      } catch {
        // 读取失败则平滑降级到浏览器 Web Speech
      }
    }

    // 兜底：浏览器原生中文语音试听（不消耗任何 API Token）
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-TW';
      if (speakerId === 'zhuning') {
        utter.pitch = 1.38;
        utter.rate = 1.16;
      } else {
        utter.pitch = 0.86;
        utter.rate = 1.04;
      }
      window.speechSynthesis.speak(utter);
    }
  }

  public stop(): void {
    for (const s of this.activeSources) {
      try {
        s.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources = [];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.destNode = null;
    }
  }

  private ensureContext(): void {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.destNode = this.ctx.createMediaStreamDestination();
    }
  }
}
