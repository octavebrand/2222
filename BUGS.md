# BUGS — SOFTBODY

Liste des bugs trouvés par l'audit (oct. 2026). Première passe de corrections le 2026-10-20 : 🔴, 🟠 et correctifs courts.
Notes de correction : B04/B05/B41 réglés en rechargeant la page sur Select (manette) ; B13 → prix sur la data actuelle ; B11 → 50 000 chacun ; B42 → formule des courses avec `CAVE_PAR = 40` provisoire (`levels/cave.js`) ; B29 → la borne revient à la piste par défaut si l'inédit manque, le mp3 reste à créer ; B03 → rang 12 forcé seulement en dev.
Numéros de ligne relevés sur le commit `51777fa` : ils peuvent dériver.

**Gravité** : 🔴 critique (sauvegarde, blocage, crash) · 🟠 majeur (visible en jeu, fuite qui grossit) · 🟡 perf · ⚪ mineur
**Statut** : `[ ]` à corriger · `[x]` corrigé · `[~]` à trancher · `[-]` écarté
**Vérif** : ✔ relu dans le code · ○ trouvé par un agent, pas encore relu

## Avancement de l'audit

| Périmètre | État |
|---|---|
| Noyau (main, levelManager, save, portails, joueur, monde, ciel) | ✅ fait |
| Économie et interface (idle, shop, director, npc, dialogues) | ✅ fait (non lus : raceLobby côté éco, streaks, monologue, worldHint, tutorial, transmissionScreen, powerLoss, jukebox) |
| Moteur du runner | ✅ fait (non lus : path.js, fin d'obstacles.js) |
| Circuits du runner, raceLobby, level7 | ✅ fait |
| Audio et antenne | ✅ fait (non lus : antenna.js en partie, écran de transmission, save de l'antenne et de l'Observatoire, levelAntenna.js l. 1-440) |
| Mode de tir de l'île, boucle de jeu | ✅ fait (non lus : missions.js en survol, offrandes et compagnon d'items.js, sounds.js) |
| Mode de tir de l'île, ennemis | ✅ fait (non lus : units.js l. 1-370, silhouettes ; tunneling des kamikazes à dt élevé) |
| Veillée | ⏸ reporté (grosses modifs à venir) |
| Forêt et cinématiques | ✅ fait (non lus : dance.js en partie — génération de partition, effets 3D ; vegetation.js et vestiges.js en partie) |
| Océan, spores, sonar | ⏭ non audité (code ancien, déjà audité) |
| Île et mode photo | ⏭ non audité (code ancien, déjà audité) |
| Montagnes, espace, désert | ⏭ non audité (code ancien, déjà audité) |
| Ville, restaurant, rail shooter, petits mini-jeux | ⏭ non audité (code ancien, déjà audité) |
| Caverne, arène, glacier | ✅ fait (non vu : rattrapage de la hauteur du sol dans player.js, utile pour B45) |

Piste transversale non vérifiée : un niveau qui oublie, dans son `unload`, de remettre à zéro les réglages de player.js (`setSurfaceFn`, `setMoveMods`, `setShooterView`, `setJumpBlocked`, `setPhiRangeOverride`, `setCamYawLocked`) ou de sky.js (`lockDayTime`, `setSunAzimuthOffset`) les ferait fuir dans le niveau suivant : `loadLevel` ne les réinitialise pas.

---

## Noyau

### B01 🔴 [x] ✔ Le mode exploration écrase la vraie sauvegarde
- **Où** : `2222/saveManager.js:49`. Appelants sans garde : `levels/forest.js:33`, `ocean.js:29`, `mountains.js:27`, `space.js:30`, `desert.js:26`, `city.js:27`, `island.js:485` et `606`.
- **Scénario** : partie avancée → « Exploration » → finir un sonar, ou arriver sur island (module optique). `save()` écrit l'état d'exploration par-dessus la vraie partie.
- **Correctif** : `if (_explorationMode) return;` en tête de `save()`.

### B02 🔴 [x] ✔ `[` / `]` changent de niveau sans condition
- **Où** : `2222/main.js:327-328`, `2222/levelManager.js:154`
- **Scénario** : sur l'écran-titre, `]` (touche `$` en AZERTY, à côté d'Entrée) charge ocean, puis sauvegarde l'état vide. En jeu, ces touches ouvrent les niveaux verrouillés (RUNNER, ARENA, GLACIER), même pendant un dialogue, une cinématique ou la Veillée.
- **Correctif** : `import.meta.env.DEV && gameStarted` sur les touches, `if (!gameStarted) return` avant le `save` de `loadLevel`.

### B03 🔴 [x] ✔ Rang de Veillée forcé à 12 à chaque chargement
- **Où** : `2222/saveManager.js:116` (`setVeilleeRank(12)` marqué TEMPORAIRE)
- **Scénario** : tout « Continuer » passe au rang 12, puis le `save()` suivant l'écrit. Retirer la ligne plus tard ne répare pas les sauvegardes déjà écrites.
- **Correctif** : supprimer la ligne, ou la réserver à `import.meta.env.DEV`.

### B04 🔴 [x] ○ Select (manette) puis « Continuer » recharge la sauvegarde du démarrage
- **Où** : `2222/main.js:107` et `273` (`_saved` lu une seule fois), `417-421`
- **Scénario** : jouer 30 min → Select → reprendre en mode continuer. La progression de la session est annulée, puis écrasée par l'autosave. La récolte hors ligne est recréditée. Le mode exploration n'est pas non plus remis à false.
- **Correctif** : appeler `loadSave()` au clic plutôt que `_saved`.

### B05 🟠 [x] ○ Un 2e démarrage de partie laisse les anciens portails dans la scène
- **Où** : `2222/main.js:233`, `2222/portals.js:46-53`
- **Scénario** : Select → reprise. Trois portails morts restent en scène avec leurs 3 PointLights, et ça s'accumule à chaque fois. « Nouvelle partie » ne remet à zéro ni la Veillée (rang, fragments) ni le mode de tir de l'île.
- **Correctif** : `disposePortals(scene)` en tête de `spawnAllPortals`, et réinitialiser Veillée et shooter dans le chemin « nouvelle partie ».

### B06 🟠 [x] ○ Le bonus de saut des spores (↑↑) est effacé au sol
- **Où** : `2222/player.js:614`
- **Scénario** : bonus pris, le HUD affiche « ↑↑ », mais aucun saut supplémentaire depuis le sol : `jumpsLeft` est réécrit à chaque frame sans `getJumpBuff()`.
- **Correctif** : `jumpsLeft = 1 + upgrades.extraJumps + getJumpBuff();`

### B07 🟠 [x] ○ Le mode CRT 240p saute au redimensionnement
- **Où** : `2222/world.js:149-153`
- **Scénario** : activer 240p → Cmd+F ou redimensionner. Retour en pleine résolution alors que le bouton indique toujours « activé ».
- **Correctif** : ignorer le resize si `body.classList.contains('crt-mode')`, ou réappliquer `_applyCRT`.

### B08 ⚪ [x] ○ Une erreur dans le `load()` d'un niveau laisse l'écran noir pour de bon
- **Où** : `2222/levelManager.js:105-158` (`try/finally` sans `catch`, `fadeOut()` dans le `try`)
- **Correctif** : `catch (e) { console.error(e); }` et `fadeOut()` dans le `finally`.

### B09 ⚪ [x] ○ Touches qui restent enfoncées après un alt-tab
- **Où** : `2222/player.js:176-181`
- **Correctif** : `window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });`

## Économie et interface

### B10 🔴 [x] ✔ Un dialogue de PNJ survit au changement de niveau, et la course de la Sphère peut bloquer les portails
- **Où** : `2222/npc.js:59-64` (frappe et `scheduleAutoClose`), `npc.js:182-185` (`onDialogueEnd` → `race.start`). Aucun `closeDialogue()` dans `levelManager.js`.
- **Scénario** : parler à la Sphère rouge (ocean, space) → prendre un portail pendant la réplique. La boîte reste affichée, puis la fermeture automatique lance la course sur un PNJ déjà retiré : portails bloqués et chrono figé jusqu'au rechargement de la page.
- **Correctif** : `closeDialogue()` dans `loadLevel` avant `unload`. Par sécurité, `setPortalsBlocked(false)` au chargement.

### B11 🔴 [x] ✔ Montre et parapluie gratuits
- **Où** : `2222/idle.js:337-339` (« DEV TEMPORAIRE »)
- **Correctif** : vrais prix avant le déploiement.

### B12 🟠 [x] ✔ `openDialogueRaw` ne coupe pas la frappe en cours et perd le callback précédent
- **Où** : `2222/npc.js:70-82`
- **Scénario** : réplique de PNJ en cours → toucher un portail verrouillé. Le message du portail s'affiche, mais la réplique continue de s'écrire derrière, puis `onDialogueEnd` peut lancer la course de la Sphère. Plausible aussi : le `onClose` d'un mini-jeu (pacte, danse, jukebox, radio) n'est jamais appelé.
- **Correctif** : `clearInterval(_typewriterIv)` en tête, et appeler ou chaîner l'ancien callback avant de le remplacer.

### B13 ⚪ [x] ✔ Prix du bouclier indexé sur le record de data
- **Où** : `2222/idle.js:328` (`_peakData * 0.08`), alors que CLAUDE.md dit « data × % »
- **À trancher** : c'est peut-être voulu contre l'abus « je dépense tout puis j'achète pas cher ». Si oui, corriger CLAUDE.md.

### B14 ⚪ [x] ○ Restaurer une sauvegarde ne remet pas l'état à zéro avant
- **Où** : `2222/idle.js:280-302` (`_restoreFromSave`)
- **Scénario** : un champ absent d'une vieille sauvegarde garde la valeur en mémoire de la session (ex. upgrades d'exploration). Ne touche que les sauvegardes anciennes.
- **Correctif** : `resetGame()` en tête de `_restoreFromSave`.

## Runner (moteur)

### B15 🟠 [x] ✔ L'écran de fin de course se ferme tout seul
- **Où** : `2222/minigames/runner/hud.js:265-270` (`dismiss` ne filtre pas `e.repeat`)
- **Scénario** : finir en tenant ↑. La répétition clavier ferme l'écran au bout de 400 ms : temps, record et gain à peine visibles.
- **Correctif** : `if (e.repeat) return;`

### B16 🟠 [x] ○ Décompte joué derrière l'écran noir, chrono qui recule
- **Où** : `2222/minigames/runner/index.js:943-944`, `566`, `969-978` (appelé depuis `main.js:500` pendant l'`await` de `levelManager.js:156-163`)
- **Scénario** : en prod, mp3 lourd → 3-2-1-GO invisible sous l'overlay, départ parfait impossible. Si la musique démarre moins de 3 s après le GO, le chrono perd ce délai : temps faussé, record possible.
- **Correctif** : ne faire avancer `_countT` qu'une fois l'audio lancé, et geler `animateRunner` pendant le chargement.

### B17 🟠 [x] ✔ Combo near-miss farmable
- **Où** : `2222/minigames/runner/index.js:1312-1319`, `obstacles.js:386-397`
- **Scénario** : longer un cube à moins de 2,2 u donne un near-miss toutes les 0,4 s, soit ×3 de gain en 4 s, et +4 de vitesse à chacun.
- **Correctif** : un near-miss par obstacle, compté à la sortie de la zone.

### B18 🟠 [x] ○ Circuit Espace : Échap avant de mourir encaisse le gain
- **Où** : `2222/minigames/runner/index.js:276`, `585`, `599-613`
- **Scénario** : coque à 1 PV → Échap. L'issue vaut 'timeout' au lieu de 'defeat' : gain complet et record possible.
- **Correctif** : drapeau d'abandon. En mode tir, un abandon compte comme une défaite.

### B19 ⚪ [x] ○ Moteurs audibles pendant l'écran de résultat
- **Où** : `2222/minigames/runner/index.js:935-940`
- **Correctif** : couper `run-engine` et `run-engine-opp{i}` dans `_endRace`.

### B20 ⚪ [x] ✔ Le shop des courses affiche « [R] FERMER », mais seul Tab le ferme
- **Où** : `2222/minigames/runner/shop.js:40`
- **Correctif** : afficher « [TAB] FERMER ».

## Runner (circuits)

### B21 🟡 [ ] ✔ Circuit Neon : 7 PointLights
- **Où** : `2222/minigames/runner/track.js:177-183` (6 lumières, plus `_playerLight`)
- **Correctif** : halos MeshBasic additifs instanciés (comme `_buildLamps` de track6), ou 2 lumières au maximum.

### B22 🟡 [ ] ✔ Décor reconstruit à chaque course sans libérer l'ancien
- **Où** : `track.js:206-211`, `track2.js:502-507`, `track4.js:457-461`, `track5.js:619-623` (dans `2222/minigames/runner/`)
- **Scénario** : `dispose` remet `_inScene = false`, donc le cache prévu ne sert jamais. Chaque course reconstruit tout sans libérer géométries, matériaux et CanvasTexture. À mesurer avec `renderer.info.memory` après 5 courses.
- **Correctif** : ne plus remettre `_inScene` à false (et `_resetState()` pour track4), ou faire un vrai dispose comme track6/track7.

### B23 ⚪ [x] ○ Récolte Océan : un écouteur clavier peut survivre et redonner les spores
- **Où** : `2222/minigames/runner/oceanSpores.js:438-455`
- **Scénario** : valider en moins de 400 ms. L'écouteur ajouté après coup n'est jamais retiré, et la prochaine pression sur Espace rappelle `done()`, ce qui redonne les spores.
- **Correctif** : drapeau `closed` dans `done()`, et annuler le timer au clic.

## Mode de tir de l'île (ennemis et cinématiques de départ)

### B24 🟠 [x] ✔ Cinématique de départ relançable pendant qu'elle se joue
- **Où** : `2222/minigames/islandShooter/abduction.js:17`, `timeTravel.js:47` (aucune garde)
- **Scénario** : choisir L'arène ou L'ère glaciaire à la radio. Pendant les 4,5 s, la radio reste visible et à portée : E puis Entrée relancent la cinématique. Le 1er groupe (soucoupe, ou cadrans + poussière) reste dans la scène pour toujours. Selon le moment, le FOV reste élargi pour de bon, l'écran reste blanc (flash jamais retiré) ou le joueur monte encore plus haut.
- **Correctif** : `if (_s) return;` dans `playAbduction`, `if (_g) return;` dans `playTimeTravel`. Ou masquer la radio dès le lancement côté island.js.

### B25 ⚪ [x] ○ Un drone recyclé dans la frame qui suit sa mort reste rattaché à son ancienne formation
- **Où** : `2222/minigames/islandShooter/air.js:139` (filtre `f.members`), `air.js:101` (réutilisation)
- **Scénario** : un drone abattu est réutilisé par une escouade arrivant dans la frame suivante. Il vole avec l'ancienne formation, qui reste en vie sans survivants (dans une gyre d'oiseaux du glacier, `n` est faussé). Fenêtre d'une frame, donc rare.
- **Correctif** : `f.members.filter(d => d.alive && d.form === f && (_bird || !d.diving))`

### B26 ⚪ [ ] ○ La méduse reine peut apparaître dans la terre
- **Où** : `2222/minigames/islandShooter/bosses.js:303` et `326` (repli `{ x: p.x, z: p.z + 30 }` sans test d'eau)
- **Scénario** : boss de la mission 5 avec le joueur au milieu de l'île, loin de toute eau profonde. La reine est cachée dans la colline : verrouillable mais invisible. Plausible, dépend de la taille réelle de l'île.
- **Correctif** : élargir la recherche de `seaSpot`, ou différer l'apparition tant qu'aucun point d'eau n'est trouvé.

## Audio et antenne

### B27 🟠 [x] ✔ Chargement de plus de 20 s : la musique du niveau précédent rejoue dans le nouveau
- **Où** : `2222/audio/AudioManager.js:87-97` et `209-221` (appelant : `levelManager.js:146-148`)
- **Scénario** : web, connexion lente, forêt → océan. Au bout des 20 s de délai, `play()` relance l'ancien `_buffer` (forêt) et le laisse tourner en boucle dans l'océan. Quand le mp3 de l'océan finit de charger, personne ne rappelle `play()`.
- **Correctif** : `_buffer = null; _buffers = []` juste après `++_loadGen`, ou mémoriser « lecture demandée » et jouer à la fin du chargement si la génération est toujours la bonne.

### B28 🟠 [x] ✔ Son absent rechargé en boucle : une requête par image pendant les rafales du Désert
- **Où** : `2222/audio/sfx.js:290-292` (`startSfxLoopInstance` libère la réservation après un échec), `loadBuffer` sans test de `res.ok`
- **Scénario** : Circuit Désert, vent fort → `run-wind-gust.mp3` (absent) est redemandé à chaque image : saccades, onglet réseau saturé, aucun son.
- **Correctif** : mémoriser les échecs dans le Set `_missing` (déjà utilisé par `playSfxOr`) et sortir tout de suite, aussi dans `playSfx`. Ajouter `if (!res.ok) throw` dans `loadBuffer`.

### B29 🟠 [x] ✔ L'inédit « Le Danseur (version longue) » de la borne de la forêt coupe la musique
- **Où** : `2222/audio/cues/forest-dance-full.js:6` → `forest-dance-full.mp3` absent. Comportement d'échec : `AudioManager.js:91-95`.
- **Scénario** : forêt → borne → Inédits → Le Danseur (version longue). La musique s'éteint en fondu et rien ne la remplace.
- **Correctif** : exporter le mp3, ou retirer l'entrée d'`INEDITS`. Côté AudioManager, si la 1re piste échoue, garder l'ancien buffer et renvoyer `false`.

### B30 ⚪ [x] ✔ Effets sonores ponctuels absents : une requête à chaque déclenchement
- **Où** : `2222/audio/sfx.js:39-47` et `79-93` (`playSfx` ne mémorise pas les échecs)
- **Scénario** : en course, chaque near-miss et chaque tour déclenchent une requête qui échoue (plusieurs par seconde).
- **Correctif** : même Set `_missing` que B28. Mettre aussi en cache la promesse de `loadBuffer` (fetchs en double au premier usage).

### B31 ⚪ [ ] ○ Pulsations de la forêt calées sur forest.mp3 pendant forest-2
- **Où** : `2222/audio/AudioManager.js:113-121` (playlist), `2222/audio/CueManager.js:30-53` et `69-73`
- **Scénario** : rester plus de 6 min en forêt. Pendant forest-2, `beatPhase` et `beatPulse` suivent le tempo et le 1er temps de forest.mp3. Visible seulement si forest-2 a un autre tempo ou un autre 1er temps (non mesuré).
- **Correctif** : un `bpmBeats` par piste de playlist, rechargé (avec `reset()` des cues) au changement de piste.

### B32 ⚪ [ ] ○ Morceaux en boucle : l'horloge n'est jamais ramenée au début
- **Où** : `2222/audio/AudioManager.js:223-226` (`getCurrentTime`), `2222/audio/CueManager.js:75-85`
- **Scénario** : les cues ne se rejouent pas au tour suivant, et la phase du beat dérive à chaque tour (île : environ 0,13 beat par tour ; l'océan tombe juste).
- **Correctif** : `(ctx.currentTime - _startTime) % duration` pour une source en boucle, et `cueManager.reset()` quand le temps repasse en arrière.

### Sons à créer (référencés par le code, absents de `public/audio/`)
`forest-dance-full.mp3` · `sfx/run-wind-gust` · `sfx/run-lap` · `sfx/run-near-miss` · `sfx/run-record` · `sfx/run-sheep-land` · `sfx/run-splash` · `sfx/tonnerre` · `sfx/obs-fragment-drop` · `sfx/obs-loot-fragment` · `sfx/obs-vague-tenue`

## Mode de tir de l'île (boucle de jeu)

### B33 🟠 [x] ✔ Meute de loups bloquée si un loup est englouti pendant qu'il prépare son bond
- **Où** : `2222/minigames/islandShooter/index.js:804-807` (et `onKill` l. 589)
- **Scénario** : glacier, mission 4. Un loup s'arrête pour bondir (lumière qui clignote) et un trou du lac l'engloutit. `m.tele` est remis à 0 avant le test, et `pounce` est forcément faux : `pack.busy` reste à true. Le reste de la meute tourne autour du joueur sans plus jamais attaquer jusqu'à la fin de la vague.
- **Correctif** : `if (m.pack && (m.tele > 0 || m.pounce)) m.pack.busy = false;` placé avant `m.tele = 0`.

### B34 ⚪ [x] ○ La couleur d'évolution de l'orbe passe d'une mission à la suivante
- **Où** : `2222/minigames/islandShooter/index.js:212`, `orb.js:61-66` (`_tint` jamais remis à zéro)
- **Scénario** : finir à l'évolution 2 (orbe jaune), relancer : l'orbe reste jaune alors que le HUD et le réticule sont revenus à la forme 1.
- **Correctif** : `_setEvo(0)` au lieu de `_evo = 0` dans `startIslandShooter`, ou `_tint = null` dans `disposeOrb`.

### B35 ⚪ [x] ○ Quitter l'arène ou le glacier sans passer par le bilan laisse le mode de tir actif
- **Où** : `2222/minigames/islandShooter/index.js:1358` (`disposeIslandShooter` n'est appelé que par `levels/island.js:623`, pas par `arena.js:540` ni `glacier.js:452`)
- **Scénario** : aujourd'hui seulement via `[` / `]` (B02). Tab reste capturé, le mode photo et les cinématiques restent bloqués, et le mode ne peut plus être relancé avant un rechargement de la page.
- **Correctif** : `disposeIslandShooter()` dans `unload()` d'arena.js et de glacier.js.

### B36 ⚪ [x] ○ (latent) Le niveau de stems calculé au démarrage peut être écrasé par `play()`
- **Où** : `2222/minigames/islandShooter/index.js:291-293`, branche stems de `AudioManager.play()`
- **Scénario** : invisible tant que `island-shooter` n'a pas de stems. Ensuite, si le décodage finit après la 1re vague, les couches attendues restent muettes jusqu'à la vague suivante (l'événement `setValueAtTime` à t0 + 0,05 l'emporte).
- **Correctif** : `audioManager.setStemLevel(level)` avant `await audioManager.play()`.

## Forêt et cinématiques

### B37 🟠 [x] ✔ Monolithe : la sonde reste figée pour toujours si on change de niveau avant le flash
- **Où** : `2222/levels/forest.js:256` (gel dans `customOpen`), `2222/cinematics/index.js:65` (la file est filtrée par niveau, sans dégel)
- **Scénario** : 1re lecture de la stèle. Pendant les ~3 s du texte, changer de niveau (Select puis Continuer, ou `[` / `]`). La cinématique est retirée de la file, personne n'appelle `setPlayerFrozen(false)`, et la sonde ne peut plus bouger ni sauter.
- **Correctif** : geler dans `def.start()` de monolithFlashback plutôt que dans `customOpen`, ou `setPlayerFrozen(false)` dans `forest.unload()`.

### B38 ⚪ [x] ○ Une cinématique en cours n'est pas abandonnée au changement de niveau
- **Où** : `2222/cinematics/index.js:63-68`
- **Scénario** : changer de niveau pendant l'arrivée ou le flash. La caméra reste pilotée sur des coordonnées de la forêt, puis `end()` remet le brouillard de la forêt et la hauteur du sol de la forêt (sonde téléportée en Y). Dans la caverne, l'antenne, le restaurant, l'arène et le glacier, le brouillard reste faux.
- **Correctif** : `skipCinematic()` au début de `loadLevel`, avant `unload`.

### B39 ⚪ [x] ○ E ouvre les PNJ pendant une cinématique
- **Où** : handler E dans `2222/npc.js:109-120` (le gel ne bloque que le déplacement)
- **Scénario** : pendant le flash du monolithe, E rouvre la stèle par-dessus la cinématique. Près du Danseur, on peut lancer une danse alors que la caméra est pilotée (plausible).
- **Correctif** : `if (isCinematicPlaying()) return;` en tête du handler KeyE.

### B40 ⚪ [ ] ○ Décor de la forêt placé sans `isFreeSpot`
- **Où** : `2222/levels/forest.js:111-116` et `185-204` (`spawnTree`, grappes de colonnes, `scatterDecor`)
- **Scénario** : arbres, colonnes et escaliers poussent au milieu des temples. Un escalier enregistre un collider : on monte des marches à l'intérieur d'un temple.
- **Correctif** : `|| !isFreeSpot(px, pz, 2)` dans `spawnTree` et `scatterDecor`, ou `registerExclusionZone` par temple (nettoyée dans `unload`).

### B41 ⚪ [x] ○ Fuite GPU de l'écran-titre à chaque ouverture du menu en jeu
- **Où** : `2222/introVortex.js:56-66` et `100-103`
- **Scénario** : chaque Select (manette) relance le vortex, qui recrée programme, shaders et buffer sans jamais les supprimer. Petite fuite qui grossit.
- **Correctif** : `gl.deleteProgram(prog); gl.deleteBuffer(buf);` dans la fonction d'arrêt, et supprimer les shaders après le link.

## Caverne, arène, glacier

### B42 🟠 [x] ✔ Caverne : la récompense annoncée n'est pas celle qui est versée
- **Où** : `2222/levels/cave.js:94-102` (`addData(earned)` remplit la jauge, multipliée puis plafonnée)
- **Scénario** : l'écran annonce « + 600 000 DATA », mais le compteur de data ne bouge pas et la jauge saturée absorbe le gain (0 si elle est déjà pleine). À 0 data, le gain vaut toujours 0 (`getData() * 0.015`).
- **Correctif** : `addDataFlat(earned)` comme les courses. Revoir aussi la base `getData() * 0.015`, qui indexe le gain sur la fortune, ce que CLAUDE.md interdit pour les courses.

### B43 ⚪ [x] ✔ Caverne : des points affichés comme des « gemmes »
- **Où** : `2222/levels/cave.js:74`, `101` (cumul l. 333)
- **Scénario** : 3 diamants → « 12 gemmes collectées », et « 12 échantillons » dans le monologue `l8_cave_win`.
- **Correctif** : un compteur `_mgCount` pour le texte, `_mgScore` pour la récompense.

### B44 ⚪ [x] ○ Caverne : deux setTimeout jamais annulés au déchargement
- **Où** : `2222/levels/cave.js:293` (`_startMinigame`, 900 ms), `105-108` (retour forcé vers la ville, 3,5 s)
- **Scénario** : quitter la caverne juste après son arrivée → HUD figé et 9 gemmes dans le niveau suivant. La quitter pendant le bilan → téléportation forcée dans la ville.
- **Correctif** : garder les deux ids et `clearTimeout` dans `unload()`.

### B45 ⚪ [ ] ○ Arène, sol « plateaux » : la colonne sous le joueur reste sans collider pendant 7 s
- **Où** : `2222/levels/arena.js:355-358` (appelé l. 371 et 401)
- **Scénario** : descendre d'un hexagone haut puis y revenir en marchant : on traverse la paroi et on est hissé en haut sans sauter (STEP_MAX = 1,2), jusqu'au tirage suivant. Plausible : dépend du rattrapage de hauteur dans `movePlayer`.
- **Correctif** : ajouter le collider de cette colonne dès que le joueur en sort.

### B46 ⚪ [ ] ○ Arène, sol « plateaux » : les colliders prennent la hauteur finale dès le tirage
- **Où** : `2222/levels/arena.js:358` (`h.to` tout de suite, alors que l'animation dure 1,4 s)
- **Scénario** : mur invisible autour d'une colonne encore au ras du sol, et une colonne qui redescend perd son collider aussitôt.
- **Correctif** : reconstruire les colliders à la fin de l'animation, ou utiliser `max(from, to)` pendant la montée.

### B47 🟡 [x] ✔ La neige ignore le mode léger
- **Où** : `2222/snow.js:8` (`COUNT = 3200`, aucune lecture de quality.js)
- **Scénario** : glacier en mode léger : 3200 flocons alors que le mode promet moins de particules.
- **Correctif** : réduire `COUNT` (ou le `drawRange`) quand le mode léger est actif.
