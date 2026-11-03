// ── CUE MANAGER ───────────────────────────────────────────────────────────────
// Lit la timeline de cues d'un morceau et déclenche les événements au bon moment

import { audioManager }        from './AudioManager.js';
import { scene }               from '../world.js';
import { ambLight }            from '../sky.js';
import { setBPM }              from '../beat.js';
import { setDanceMode }        from '../npc.js';

// Cues gameplay/effets propres à un mini-jeu (ex. impact du runner sur un
// drop) — CueManager reste agnostique des niveaux/mini-jeux : plutôt que
// d'importer leur code ici (mauvais sens de dépendance), le mini-jeu
// s'enregistre à son load() et se désenregistre à son unload(). Un type de
// cue custom non enregistré tombe simplement dans le warning par défaut,
// comme un type inconnu classique.
const _customHandlers = {};

// Temps (s) d'une mesure du morceau, d'après ses bpmBeats (4/4, mesure 1 = 1er temps) :
// les cues s'écrivent { bar, beat? } au lieu de { t } (chorégraphie du rail, minigames/rail/).
// bar peut être fractionnaire (32.9 = un dixième de mesure avant la 33).
export function barToTime(track, bar, beat = 1) {
  const b = track.bpmBeats;
  const iv = (b[3] - b[0]) / 3;
  return b[0] + ((bar - 1) * 4 + (beat - 1)) * iv;
}
export function registerCueHandler(type, fn)  { _customHandlers[type] = fn; }
export function unregisterCueHandler(type)    { delete _customHandlers[type]; }

class CueManager {
  constructor() {
    this._cues          = [];
    this._bpm           = 120;
    this._beatInterval  = 60 / 120;
    this._lastBeatTime  = 0;    // timestamp du 1er beat dans la piste
    this._transitions   = [];   // transitions visuelles en cours { prop, target, duration, elapsed, onTick }
    this._calibrated    = false;
  }

  loadTrack(trackData) {
    // Remet les cues à zéro
    this.reset();
    this._calibrated = false;

    // Calcul BPM depuis 4 timestamps de beats réels. ⚠ l'ancienne condition
    // (every v > 0) rejetait un 1er beat légitimement à t=0 (cas de
    // neon-circuit.js) — 4 timestamps strictement croissants est la vraie
    // condition (rejette aussi le sentinel [0,0,0,0] placeholder, puisque
    // 0 > 0 est faux).
    const b = trackData.bpmBeats;
    if (b && b.length === 4 && b[1] > b[0] && b[2] > b[1] && b[3] > b[2]) {
      const [t1, t2, t3, t4] = b;
      const avgInterval = ((t2 - t1) + (t3 - t2) + (t4 - t3)) / 3;
      this._bpm          = 60 / avgInterval;
      this._beatInterval = avgInterval;
      this._lastBeatTime = t1;
      this._calibrated   = true;
      setBPM(this._bpm);
    }

    // Clone les cues avec fired: false
    this._cues = (trackData.cues || []).map(c => ({ ...c, t: c.t ?? barToTime(trackData, c.bar, c.beat), fired: false }));
  }

  // true seulement si loadTrack a reçu 4 timestamps réels et croissants —
  // sert à ne PAS caler un effet continu sur le beat quand ce n'est QUE le
  // repli 120 BPM par défaut (un pulse à un tempo qui ne correspond à rien
  // serait pire que pas de pulse du tout).
  isBeatCalibrated() { return this._calibrated; }

  reset() {
    this._cues.forEach(c => { c.fired = false; });
    this._transitions = [];
  }

  // Saut dans le morceau (dev, rail) : les cues d'avant t sont tenues pour jouées, celles d'après rejoueront.
  seek(t) {
    for (const c of this._cues) c.fired = c.t < t;
    this._transitions = [];
  }

  getBPM()       { return this._bpm; }
  getBeatOrigin() { return this._lastBeatTime; }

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
        if (_customHandlers[cue.type]) { _customHandlers[cue.type](cue); break; }
        console.warn('[CueManager] unknown cue type:', cue.type);
    }
  }
}

export const cueManager = new CueManager();
