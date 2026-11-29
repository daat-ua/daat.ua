// Page transitions, the part that runs before the first paint (src/scripts/page-transition.ts has the rest):
// inlined at the top of <body> by Base.astro, its hash in the CSP computed from this file (astro.config.mjs).
(() => {
  try {
    const key = "daat:page-transition";
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    const note = JSON.parse(raw);
    if (Date.now() - note.at > 5000) return;
    // less motion asked for since the click: a plain fade, whatever the link chose
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) note.kind = "fade";
    window.__pageTransition = note;
    document.documentElement.dataset.pt = note.kind;
    setTimeout(() => {
      if (!window.__pageTransitionDone) delete document.documentElement.dataset.pt;
    }, 4000);
  } catch {
    // storage refused: the page shows as usual
  }
})();
