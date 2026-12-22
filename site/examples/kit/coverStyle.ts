/**
 * The loading screen's own rules (`loadingCover.ts`), written into the kit's shadow layer beside
 * the menu's. They read nothing of the site's stylesheet, which arrives later: the screen is drawn
 * from its first paint, its colours its own, and it shows even while the layer waits for that
 * stylesheet hidden (`overlay.ts`).
 */
export const COVER_STYLE = `
.trillion3d-cover { position: absolute; inset: 0; visibility: visible; pointer-events: auto;
  display: grid; align-content: end; justify-items: center; gap: 12px;
  padding: 0 16px max(40px, 9vh); background: #07080c center / cover no-repeat; color: #f6f3ec;
  font: 500 15px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif; text-align: center;
  transition: opacity 0.9s ease; }
.trillion3d-cover::before { content: ''; position: absolute; inset: 0;
  background: linear-gradient(to top, rgb(0 0 0 / 0.72), rgb(0 0 0 / 0) 55%); }
.trillion3d-cover > * { position: relative; }
.trillion3d-cover.trillion3d-lifted { opacity: 0; pointer-events: none; }
.trillion3d-cover h1 { margin: 0; font-size: clamp(32px, 7vw, 72px); line-height: 1.05;
  font-weight: 800; letter-spacing: 0.01em; text-shadow: 0 2px 24px rgb(0 0 0 / 0.55); }
.trillion3d-cover-bar { box-sizing: border-box; width: min(100%, 440px); height: 6px;
  border-radius: 3px; overflow: hidden; background: rgb(255 255 255 / 0.22); }
.trillion3d-cover-bar > i { display: block; width: 0; height: 100%; background: #f6f3ec;
  transition: width 0.35s ease-out; }
.trillion3d-cover-share { margin-top: -6px; min-height: 1.4em; font-size: 13px;
  font-variant-numeric: tabular-nums; opacity: 0.85; text-shadow: 0 1px 8px rgb(0 0 0 / 0.6); }
.trillion3d-cover p { margin: 0; min-height: 1.4em; font-size: 14px; opacity: 0.85;
  text-shadow: 0 1px 8px rgb(0 0 0 / 0.6); }
@media (prefers-reduced-motion: reduce) {
  .trillion3d-cover, .trillion3d-cover-bar > i { transition: none; } }
`
