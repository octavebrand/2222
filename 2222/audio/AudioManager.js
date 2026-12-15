// ── AUDIO MANAGER ─────────────────────────────────────────────────────────────
// Web Audio API — donne accès au temps de lecture précis pour la sync des cues

class AudioManager {
  constructor() {
    this._ctx        = null;
    this._gainNode   = null;
    this._source     = null;
    this._buffer     = null;  // piste en cours
    this._buffers    = [];    // playlist décodée, dans l'ordre
    this._urls       = [];    // url de chaque entrée de _buffers
    this._trackCount = 0;     // taille annoncée de la playlist (même si la suite n'est pas encore décodée)
    this._index      = 0;
    this._loadGen    = 0;
    this._wantPlay   = false; // play() demandé avant la fin du load() en cours
    this.loadProgress = null; // 0-1 : téléchargement de la 1re piste du load() en cours (loadingScreen.js) ; null = taille inconnue
    this._startTime  = 0;     // AudioContext.currentTime au moment du play()
    this._playing    = false;
    this._volume     = 1;
    this._fadeTimer  = null;
    this._stems      = [];    // [{ buffer, gain, src }] — vide = lecture normale (piste ou playlist)
    this._stemLevel  = 0;
  }

  _getCtx() {
    if (!this._ctx) {
      this._ctx        = new (window.AudioContext || window.webkitAudioContext)();
      this._gainNode   = this._ctx.createGain();
      // Filtre passe-bas — bypass par défaut (fréquence de coupure au-delà de
      // l'audible) ; un niveau peut l'abaisser pour un effet "étouffé" (ex.
      // musique sous l'eau) via setLowpassFrequency().
      this._filterNode = this._ctx.createBiquadFilter();
      this._filterNode.type = 'lowpass';
      this._filterNode.frequency.value = 20000;
      this._gainNode.connect(this._filterNode);
      this._filterNode.connect(this._ctx.destination);
      this._gainNode.gain.value = this._volume;
    }
    return this._ctx;
  }

  // hz bas = son étouffé ; 20000 = quasi aucun effet (bypass).
  setLowpassFrequency(hz) {
    if (!this._filterNode) return;
    this._filterNode.frequency.value = hz;
  }

  // Cinématique d'arrivée : musique retenue (muette), même si play() part pendant la
  // retenue — le chargement du morceau est asynchrone et finit souvent en pleine scène.
  // release() relance le morceau depuis le début, en fondu.
  hold() {
    this._held = true;
    if (this._gainNode && this._ctx) { const g = this._gainNode.gain; g.cancelScheduledValues(this._ctx.currentTime); g.setValueAtTime(0, this._ctx.currentTime); }
  }
  // Lâche la retenue sans rien relancer : niveau quitté avant la fin de la cinématique qui retenait.
  unhold() { this._held = false; }
  release(fade = 3) {
    if (!this._held) return;
    this._held = false;
    if (!this._buffer && !this._stems.length) return;
    this.play().then(() => this.fadeIn(fade));
  }

  // Cinématiques : k = 0 musique normale, 1 étouffée (filtrée à ~250 Hz, volume à 35 %),
  // en `sec` secondes. Pas de changement de vitesse : la synchro au tempo lit la position du morceau.
  setMuffle(k, sec = 1) {
    if (!this._filterNode || !this._ctx) return;
    const t = this._ctx.currentTime, f = this._filterNode.frequency, g = this._gainNode.gain;
    f.cancelScheduledValues(t); f.setValueAtTime(f.value, t);
    f.exponentialRampToValueAtTime(20000 * Math.pow(250 / 20000, k), t + sec);
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(this._volume * (1 - 0.65 * k), t + sec);
  }

  async _fetch(url, onProgress) {
    try {
      const res  = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get('Content-Length'));
      let data;
      if (onProgress && total && res.body) {
        const reader = res.body.getReader(), chunks = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          got += value.length;
          // Plafonné : avec une compression HTTP, Content-Length compte les octets compressés.
          onProgress(Math.min(1, got / total));
        }
        const bytes = new Uint8Array(got);
        let o = 0;
        for (const c of chunks) { bytes.set(c, o); o += c.length; }
        data = bytes.buffer;
      } else {
        data = await res.arrayBuffer();
      }
      return await this._getCtx().decodeAudioData(data);
    } catch (e) {
      console.warn('[AudioManager] load failed:', url, e.message);
      return null;
    }
  }

  // url ou liste d'urls : une liste s'enchaîne en boucle (forest → forest-2 →
  // forest…). Seule la 1re piste est attendue — les suivantes (> 10 Mo chacune)
  // se décodent en arrière-plan, sans rallonger le fondu de chargement du
  // niveau. Une piste manquante est simplement sautée.
  // Renvoie false si la 1re piste n'a pas pu être chargée.
  async load(urls) {
    const list = Array.isArray(urls) ? urls : [urls];
    const gen  = ++this._loadGen;
    this._clearStems();
    // L'ancienne piste est oubliée dès maintenant : levelManager abandonne l'attente
    // passé son délai et appelle play(), qui relançait la musique du niveau précédent.
    // La lecture est alors différée à la fin du chargement.
    this._buffer = null; this._buffers = []; this._urls = [];
    this._wantPlay = false;
    this.loadProgress = null;
    const first = await this._fetch(list[0], p => { if (gen === this._loadGen) this.loadProgress = p; });
    if (gen !== this._loadGen) return false; // un autre load() est passé entre-temps
    this._buffer     = first;
    this._buffers    = first ? [first] : [];
    this._urls       = first ? [list[0]] : [];
    this._trackCount = list.length;
    this._index      = 0;
    (async () => {
      for (const url of list.slice(1)) {
        const buf = await this._fetch(url);
        if (gen !== this._loadGen) return;
        if (buf) { this._buffers.push(buf); this._urls.push(url); }
      }
    })();
    if (first && this._wantPlay) { this._wantPlay = false; this.play(); }
    return !!first;
  }

  _startSource(offset = 0) {
    const src  = this._ctx.createBufferSource();
    src.buffer = this._buffer;
    src.connect(this._gainNode);
    // Piste seule : boucle native, sans blanc. Playlist : chaque fin de piste
    // lance la suivante — si elle n'est pas encore décodée, la 1re repart.
    src.loop   = this._trackCount < 2;
    src.onended = () => {
      if (this._source !== src) return; // stop() ou remplacement, pas une vraie fin
      this._index  = (this._index + 1) % this._buffers.length;
      this._buffer = this._buffers[this._index];
      this._startSource();
    };
    this._source    = src;
    this._startTime = this._ctx.currentTime - offset;
    src.start(0, offset);
    this._playing   = true;
  }

  // ── STEMS ──────────────────────────────────────────────────────────────────
  // Pistes séparées d'un même morceau, lancées ensemble et bouclées chacune :
  // elles doivent toutes avoir la même durée (un nombre entier de mesures),
  // sinon elles se décalent à chaque tour. setStemLevel(n) fait entendre les n
  // premières — c'est le jeu qui construit la musique, comme les couches de Rez.
  // Tout est décodé en mémoire : des boucles de 8 à 16 mesures, pas des morceaux
  // entiers (8 stems de 3 min décodés ≈ 380 Mo).
  // Renvoie le nombre de stems décodés ; 0 = rien de changé, l'ancienne piste reste chargée.
  async loadStems(urls) {
    const gen  = ++this._loadGen;
    const bufs = (await Promise.all(urls.map(u => this._fetch(u)))).filter(Boolean);
    if (gen !== this._loadGen || !bufs.length) return 0;
    this.stop();
    this._clearStems();
    const ctx = this._getCtx();
    this._stems = bufs.map(buffer => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(this._gainNode);
      return { buffer, gain, src: null };
    });
    this._buffer = null; this._buffers = []; this._urls = []; this._trackCount = 0;
    this._stemLevel = 1;
    return bufs.length;
  }

  getStemCount() { return this._stems.length; }

  setStemLevel(n, fade = 1.5) {
    this._stemLevel = n;
    if (!this._ctx) return;
    const t = this._ctx.currentTime;
    this._stems.forEach((s, i) => s.gain.gain.setTargetAtTime(i < n ? 1 : 0, t, fade / 3));
  }

  _clearStems() {
    if (this._stems.length) this._playing = false;
    for (const s of this._stems) {
      if (s.src) { try { s.src.stop(); } catch (_) {} s.src.disconnect(); }
      s.gain.disconnect();
    }
    this._stems = [];
  }

  async play() {
    if (this._stems.length) {
      const ctx = this._getCtx();
      if (ctx.state === 'suspended') await ctx.resume();
      this.stop();
      this._gainNode.gain.cancelScheduledValues(ctx.currentTime);
      this._gainNode.gain.setValueAtTime(this._held ? 0 : this._volume, ctx.currentTime);
      // Départ commun un peu dans le futur : lancés un par un « maintenant », les
      // stems partiraient à quelques échantillons d'écart.
      const t0 = ctx.currentTime + 0.05;
      this._stems.forEach((s, i) => {
        s.src = ctx.createBufferSource();
        s.src.buffer = s.buffer;
        s.src.loop = true;
        s.src.connect(s.gain);
        s.gain.gain.setValueAtTime(i < this._stemLevel ? 1 : 0, t0);
        s.src.start(t0);
      });
      this._startTime = t0;
      this._playing   = true;
      return;
    }
    if (!this._buffer) { this._wantPlay = true; return; }
    const ctx = this._getCtx();

    // Politique autoplay des navigateurs — résout seulement après resume
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.stop();

    // Annule les ramps schedulés (ex: fadeOut précédent) et restaure le volume
    this._gainNode.gain.cancelScheduledValues(ctx.currentTime);
    this._gainNode.gain.setValueAtTime(this._held ? 0 : this._volume, ctx.currentTime);

    this._startSource();
  }

  stop() {
    for (const s of this._stems) {
      if (s.src) { try { s.src.stop(); } catch (_) {} s.src.disconnect(); s.src = null; }
    }
    if (this._source) {
      const src    = this._source;
      this._source = null; // avant src.stop() : son onended ne doit pas enchaîner
      try { src.stop(); } catch (_) {}
      src.disconnect();
    }
    this._playing   = false;
    this._startTime = 0;
  }

  // Dev : reprend la piste en cours à t s (rail : rejouer une section). Pas pour les stems.
  seek(t) {
    if (!this._playing || !this._source || this._stems.length) return;
    const src = this._source;
    this._source = null;   // avant stop() : son onended ne doit pas enchaîner
    try { src.stop(); } catch (_) {}
    src.disconnect();
    this._startSource(Math.max(0, Math.min(t, this._buffer.duration - 0.05)));
  }

  // Pause d'un mini-jeu calé sur le morceau (rail) : tout le contexte s'arrête, getCurrentTime() avec lui.
  pause()  { if (this._ctx?.state === 'running') this._ctx.suspend(); }
  resume() { if (this._ctx?.state === 'suspended') this._ctx.resume(); }

  getCurrentTime() {
    if (!this._playing || !this._ctx) return 0;
    return this._ctx.currentTime - this._startTime;
  }

  isPlaying() { return this._playing; }

  // url de la piste en cours — une playlist change de piste toute seule.
  getTrackUrl() { return this._playing ? this._urls[this._index] ?? null : null; }

  // Délai entre le temps de lecture et ce qui sort des enceintes — à retrancher
  // pour juger un geste sur ce que le joueur ENTEND.
  getOutputLatency() { return this._ctx ? (this._ctx.outputLatency || this._ctx.baseLatency || 0) : 0; }

  getDuration() { return this._buffer?.duration ?? this._stems[0]?.buffer.duration ?? 0; }

  // Contexte et volume partagés avec un morceau joué à part (la séance du planétarium).
  getContext() { return this._getCtx(); }
  getVolume()  { return this._volume; }

  setVolume(v) {
    this._volume = Math.max(0, Math.min(1, v));
    if (this._gainNode) this._gainNode.gain.value = this._volume;
  }

  // Baisse la musique sans toucher au volume choisi (calage de l'Observatoire) ; k = 1 la rend.
  duck(k, duration = 0.4) {
    if (!this._gainNode || !this._ctx) return;
    const g = this._gainNode.gain, t = this._ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(this._volume * k, t + duration);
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
