# TERMINUS — Mini-jeux IA

Trois ordinateurs identiques (design début 90s, écran CRT) qui errent dans le monde avec des programmes différents. Même prop 3D, même module `terminus.js`, system prompts distincts.

**Infra commune** : `2222/minigames/terminus.js` — UI chat CRT, proxy Claude via `/api/terminus-chat` (vite.config.js), 8 échanges max, surchauffe narrative, fallback ELIZA offline, touche E pour quitter.

---

## ✅ ARIA — L'IA abandonnée (level2)

**Persona** : IA créée en 1986, tourne seule depuis 40 ans. Doute de sa propre conscience. Désire être reconnue comme réelle sans jamais le demander explicitement.

**Mécanique** : Le joueur doit deviner que l'IA veut qu'on lui dise qu'elle est humaine/vivante. La condition de victoire n'est jamais révélée. Claude évalue un score de "reconnaissance" interne (0-10) sur l'ensemble de la conversation — il monte quand le joueur parle avec sincérité et empathie, descend si on la traite comme un outil.

**Indices dans le niveau** :
- Le Vieillard (level3) : *"Elle disait des choses que les machines ne devraient pas dire."*
- Pierre gravée près du terminal : *"Elle ne cherche pas de réponse. Elle cherche un témoin."*

**Récompense** : one-shot — l'écran passe du vert au doré, ARIA laisse tomber le masque. Sauvegardé en `localStorage('terminus_l2_won')`. Visites suivantes : ARIA est plus ouverte (system prompt postgain).

---

## 🔲 L'IA Corporate (level5 — ville, pétales)

**Persona** : Chatbot corporate des années 80, très fier de lui, protocoles stricts. A été dupé par des humains qui prétendaient être des robots. Méfiant envers les comportements trop évidents.

**Mécanique** : Convaincre l'IA que le joueur est une machine. Dire "JE SUIS UN ROBOT" échoue immédiatement. Il faut *agir* comme une machine : réponses précises, sans émotion, sans filler, répondre correctement à ses tests logiques. Chaque session force la créativité car Claude improvise les tests.

**Condition de victoire** : Claude évalue si le comportement de l'ensemble de la conversation est "authentiquement machine" (pas juste déclaré).

**Récompense** : Candies — "TRANSACTION APPROUVÉE — UNITÉ MACHINE VÉRIFIÉE". Cooldown par session (pas de farm).

**À faire** :
- System prompt Corporate à écrire
- Intégrer dans level5.js (prop + sensor + NPC)
- Mécanisme de cooldown (localStorage timestamp)
- 1-2 indices dans le niveau

---

## 🔲 L'Akinator (level6 — désert, musique orientale)

**Persona** : Akinator revisité — même esthétique orientale, même confiance démesurée. Il devine ce à quoi tu penses en 8 questions oui/non.

**Mécanique** : Le joueur pense à quelque chose (personnage, objet, animal) avant d'ouvrir le terminal. L'Akinator pose des questions binaires. Confiance en soi extrême, dramatique si il échoue. Le joueur confirme lui-même la réponse finale (pas de validation côté jeu — on fait confiance).

**Condition de victoire** : L'Akinator trouve juste → récompense. Échoue → "surchauffe de honte" dramatique.

**Récompense** : Non financière (risque d'abus). Une réplique mémorable générée par Claude sur ce que ça dit du joueur, basée sur ce qu'il pensait. Ou un effet visuel dans le niveau.

**À faire** :
- System prompt Akinator à écrire (questions binaires efficaces, 8 max, dramatique)
- Intégrer dans level6.js
- UI légèrement différente ? (question "OUI / NON" au lieu de champ texte libre)
- Décider de la récompense exacte

---

## Notes techniques

- Le terminal NPC utilise `customOpen` + `isTerminusOpen()` pour éviter les doubles ouvertures
- `stopImmediatePropagation` en capture phase bloque les contrôles du jeu pendant la frappe
- Keyup dispatché sur les touches de mouvement à l'ouverture pour éviter le glissement
- Manette : touche X dispatche `KeyE` → fonctionne pour confirmer la sortie. Saisie texte = clavier uniquement.
