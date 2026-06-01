// ── AUDIO MANAGER ─────────────────────────────────────────────────────────────
// Web Audio API — donne accès au temps de lecture précis pour la sync des cues

class AudioManager {
  constructor() {
    this._ctx        = null;
    this._gainNode   = null;
    this._source     = null;
    this._buffer     = null;
    this._startTime  = 0;     // AudioContext.currentTime au moment du play()
    this._playing    = false;
    this._volume     = 1;
    this._fadeTimer  = null;
  }

  _getCtx() {
    if (!this._ctx) {
      this._ctx      = new (window.AudioContext || window.webkitAudioContext)();
      this._gainNode = this._ctx.createGain();
      this._gainNode.connect(this._ctx.destination);
      this._gainNode.gain.value = this._volume;
    }
    return this._ctx;
  }

  async load(url) {
    const ctx = this._getCtx();
    try {
      const res    = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data   = await res.arrayBuffer();
      this._buffer = await ctx.decodeAudioData(data);
    } catch (e) {
      console.warn('[AudioManager] load failed:', url, e.message);
      this._buffer = null;
    }
  }

  async play() {
    if (!this._buffer) return;
    const ctx = this._getCtx();

    // Politique autoplay des navigateurs — résout seulement après resume
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.stop();

    // Annule les ramps schedulés (ex: fadeOut précédent) et restaure le volume
    this._gainNode.gain.cancelScheduledValues(ctx.currentTime);
    this._gainNode.gain.setValueAtTime(this._volume, ctx.currentTime);

    this._source            = ctx.createBufferSource();
    this._source.buffer     = this._buffer;
    this._source.connect(this._gainNode);
    this._source.loop       = true;
    this._startTime         = ctx.currentTime;
    this._source.start(0);
    this._playing           = true;

    this._source.onended = () => { this._playing = false; };
  }

  stop() {
    if (this._source) {
      try { this._source.stop(); } catch (_) {}
      this._source.disconnect();
      this._source = null;
    }
    this._playing   = false;
    this._startTime = 0;
  }

  getCurrentTime() {
    if (!this._playing || !this._ctx) return 0;
    return this._ctx.currentTime - this._startTime;
  }

  isPlaying() { return this._playing; }

  setVolume(v) {
    this._volume = Math.max(0, Math.min(1, v));
    if (this._gainNode) this._gainNode.gain.value = this._volume;
  }

  fadeIn(duration = 1) {
    if (!this._gainNode || !this._ctx) return;
    const g = this._gainNode.gain;
    g.cancelScheduledValues(this._ctx.currentTime);
    g.setValueAtTime(0, this._ctx.currentTime);
    g.linearRampToValueAtTime(this._volume, this._ctx.currentTime + duration);
  }

  fadeOut(duration = 1) {
    if (!this._gainNode || !this._ctx) return;
    const g = this._gainNode.gain;
    g.cancelScheduledValues(this._ctx.currentTime);
    g.setValueAtTime(g.value, this._ctx.currentTime);
    g.linearRampToValueAtTime(0, this._ctx.currentTime + duration);
  }
}

export const audioManager = new AudioManager();
