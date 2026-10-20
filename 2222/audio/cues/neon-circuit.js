export const track = {
  file: '/audio/neon-circuit.mp3',

  bpmBeats: [0, 0.445, 0.889, 1.333],

  // Structure du morceau (repères donnés le 27/09) : drop 1 seul (pas de
  // buildup avant), puis buildup→drop en paire deux fois.
  // 'impact' : cue custom, gérée par minigames/runner/index.js
  // (registerCueHandler('impact', ...) — secousse caméra + kick de vitesse
  // gratuit). fogShift/danceMode ne servent à rien pendant une course : leur
  // fog est écrasé chaque frame par camera.js (cf memory runner_minigame) —
  // seul lightShift passe (ambLight s'additionne à l'éclairage de la piste).
  cues: [
    // bounceFadeTo/bounceFadeDur (28/09) : le saut sur le beat part plein à
    // CE drop. bouncePeak (29/09) : forme "vallée" plutôt que fondu simple —
    // plein → plancher sur la 1re moitié du temps jusqu'au prochain drop,
    // PUIS plancher → peak (plus haut que le plein normal) sur la 2e moitié,
    // pour arriver déjà haut à l'approche du 2e drop plutôt que rester au
    // plancher jusqu'au bout.
    { t: 14.222,  type: 'impact', shake: 1.5, boost: 14,
      bounceFadeTo: 0.15, bounceFadeDur: 78.222, bouncePeak: 2.0 },        // 1er drop — shake réduit (29/09, était 3.0, "trop fort"), vallée jusqu'au 2e drop
    { t: 85.333,  type: 'lightShift', color: 0x22DDFF, duration: 7.11 },  // 1er buildup → 2e drop
    // Teasers wireframe (28/09) : quelques aperçus qui s'accélèrent vers le
    // drop, pour que le grand bascule à 92.444 se lise comme un aboutissement
    // plutôt qu'un événement sans rapport avec le morceau. 'wireframeBlink' —
    // gérée par minigames/runner/index.js (registerCueHandler).
    { t: 87.6, type: 'wireframeBlink', duration: 0.15 },
    { t: 89.6, type: 'wireframeBlink', duration: 0.15 },
    { t: 90.9, type: 'wireframeBlink', duration: 0.18 },
    { t: 91.7, type: 'wireframeBlink', duration: 0.20 },
    // speedMult (29/09) : +20% de vitesse relatif en plus du boost fixe,
    // spécifique au drop wireframe ("ça fait tellement du bien"). shake
    // volontairement petit ici — le "gros" de ce moment, c'est le saut
    // (bouncePeak du drop précédent) et la vitesse, pas la caméra qui tremble.
    { t: 92.444,  type: 'impact', shake: 0.8, boost: 14, speedMult: 1.2, wireframe: true,
      bounceFadeTo: 0.15, bounceFadeDur: 112.0 },                          // 2e drop — bascule wireframe pour de bon, saut plein → fond jusqu'au 3e drop
    { t: 184.889, type: 'lightShift', color: 0x22DDFF, duration: 19.56 },// 2e buildup → 3e drop
    // slowmoWindup (30/09) : bullet-time bref juste avant le 3e drop, pour
    // le faire sentir venir plutôt que de le subir. Posée (t drop - duration)
    // pour finir pile au drop — cf commentaire _onSlowmoWindupCue dans index.js.
    { t: 204.444 - 0.22, type: 'slowmoWindup', duration: 0.22 },
    // paletteFlash (30/09) : les cubes néon snappent en blanc à l'impact du
    // drop final puis reviennent à leur couleur — cf flashPalette (obstacles.js).
    { t: 204.444, type: 'impact', shake: 1.5, boost: 16, paletteFlash: true }, // 3e drop (final)
  ],
};
