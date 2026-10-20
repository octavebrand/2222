// Le jeu ne se joue que sur ordinateur, mais le trafic Instagram/Shorts arrive
// sur téléphone : on y met l'écoute en avant et on transforme « Jouer » en
// « envoie-toi le lien » pour que la visite ne soit pas perdue.
if (matchMedia('(pointer: coarse)').matches) {
  document.querySelectorAll('[data-touch-note]').forEach(el => el.hidden = false);

  const play   = document.querySelector('.cta [data-play]');
  const listen = document.querySelector('.cta [data-listen]');
  play.classList.remove('btn-primary');
  listen.classList.add('btn-primary');
  listen.after(play);

  const gameUrl = new URL('jouer/', location.href).href;
  document.querySelectorAll('[data-play]').forEach(el => {
    el.textContent = el.classList.contains('btn') ? 'Envoie-toi le lien du jeu' : 'Envoie-toi le lien →';
    el.addEventListener('click', async e => {
      e.preventDefault();
      if (navigator.share) {
        try { await navigator.share({ title: 'SOFTBODY', text: 'À jouer sur ordinateur', url: gameUrl }); } catch {}
        return;
      }
      try {
        await navigator.clipboard.writeText(gameUrl);
        el.textContent = 'Lien copié';
      } catch {
        location.href = gameUrl;
      }
    });
  });
}
