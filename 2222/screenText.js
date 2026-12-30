// Un texte à la fois : rien ne s'affiche de soi-même (rappel, consigne, bulle d'annonce, appel) sans demander ici
// si l'écran est libre. Le pendant d'isFreeSpot (world.js) pour le texte.
import { isMonologueShowing } from './monologue.js';
import { isCinematicPlaying } from './cinematics/index.js';
import { isAnyMenuOpen } from './player.js';
import { isShopOpen } from './idle.js';
import { isLevelLoading } from './levelManager.js';
import { isHintShowing } from './worldHint.js';
import { isToastShowing } from './materialToast.js';

// own : la bulle de celui qui demande, qui ne se gêne pas elle-même. Les bulles de ceux qui appellent (`edge`,
// worldHint.js) ne comptent pas : ce sont elles qui s'effacent devant le reste.
export const isScreenFree = own =>
  !isLevelLoading() && !isCinematicPlaying() && !isShopOpen && !isAnyMenuOpen() && !isMonologueShowing() &&
  !isHintShowing(own) && !isToastShowing() && !document.getElementById('terminus-overlay') &&
  !document.getElementById('dialogue')?.classList.contains('visible');
