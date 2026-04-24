// ── CUE MANAGER ───────────────────────────────────────────────────────────────
// Lit la timeline de cues d'un morceau et déclenche les événements au bon moment

import { audioManager }        from './AudioManager.js';
import { scene }               from '../world.js';
import { ambLight }            from '../sky.js';
import { setBPM }              from '../beat.js';
import { setDanceMode }        from '../npc.js';

class CueManager {
  constructor() {
    this._cues          = [];
    this._bpm           = 120;
    this._beatInterval  = 60 / 120;
    this._lastBeatTime  = 0;    // timestamp du 1er beat dans la piste
    this._transitions   = [];   // transitions visuelles en cours { prop, target, duration, elapsed, onTick }
  }

  loadTrack(trackData) {
    // Remet les cues à zéro
    this.reset();

    // Calcul BPM depuis 4 timestamps de beats réels
    if (trackData.bpmBeats && trackData.bpmBeats.every(v => v > 0)) {
      const [t1, t2, t3, t4] = trackData.bpmBeats;
      const avgInterval = ((t2 - t1) + (t3 - t2) + (t4 - t3)) / 3;
      this._bpm          = 60 / avgInterval;
      this._beatInterval = avgInterval;
      this._lastBeatTime = t1;
      setBPM(this._bpm);
    }

    // Clone les cues avec fired: false
    this._cues = (trackData.cues || []).map(c => ({ ...c, fired: false }));
  }

  reset() {
    this._cues.forEach(c => { c.fired = false; });
    this._transitions = [];
  }

  getBPM()       { return this._bpm; }

  getBeatPhase() {
    const t = audioManager.getCurrentTime();
    if (t < this._lastBeatTime) return 0;
    return ((t - this._lastBeatTime) / this._beatInterval) % 1;
  }

  update(dt) {
    if (!audioManager.isPlaying()) return;
    const t = audioManager.getCurrentTime();

    // Déclenche les cues dont le temps est atteint
    for (const cue of this._cues) {
      if (!cue.fired && t >= cue.t) {
        cue.fired = true;
        this._dispatch(cue);
      }
    }

    // Avance les transitions visuelles
    this._transitions = this._transitions.filter(tr => {
      tr.elapsed += dt;
      const p = Math.min(1, tr.elapsed / tr.duration);
      tr.onTick(p);
      return p < 1;
    });
  }

  _dispatch(cue) {
    switch (cue.type) {

      case 'fadeIn':
        audioManager.fadeIn(cue.duration ?? 1);
        break;

      case 'fadeOut':
        audioManager.fadeOut(cue.duration ?? 1);
        break;

      case 'danceMode':
        setDanceMode(cue.value !== false);
        break;

      case 'lightShift': {
        const fromCol = ambLight.color.clone();
        const toCol   = new (ambLight.color.constructor)().setHex(cue.color);
        const dur     = cue.duration ?? 2;
        this._transitions.push({ elapsed: 0, duration: dur, onTick: p => {
          ambLight.color.lerpColors(fromCol, toCol, p);
        }});
        break;
      }

      case 'fogShift': {
        const fromFogCol  = scene.fog.color.clone();
        const toFogCol    = new (scene.fog.color.constructor)().setHex(cue.color ?? scene.fog.color.getHex());
        const fromNear    = scene.fog.near;
        const fromFar     = scene.fog.far;
        const toNear      = cue.near ?? fromNear;
        const toFar       = cue.far  ?? fromFar;
        const dur         = cue.duration ?? 2;
        this._transitions.push({ elapsed: 0, duration: dur, onTick: p => {
          scene.fog.color.lerpColors(fromFogCol, toFogCol, p);
          scene.fog.near = fromNear + (toNear - fromNear) * p;
          scene.fog.far  = fromFar  + (toFar  - fromFar)  * p;
        }});
        break;
      }

      default:
        console.warn('[CueManager] unknown cue type:', cue.type);
    }
  }
}

export const cueManager = new CueManager();
