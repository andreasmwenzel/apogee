import type { Player } from './identity.ts'

function escapeName(name: string) {
  return name
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export function accountPage(player?: Player, notice = '') {
  const content = player
    ? `
    <h1>Pilot account</h1>
    <form method="post" action="/account">
      <label for="name">Display name</label>
      <div><input id="name" name="name" autocomplete="nickname" required maxlength="32" value="${escapeName(player.displayName)}"><button>Save</button></div>
    </form>
    <a href="/systems">Solar systems</a>
    <a class="local" href="/play">Play Apogee</a>
    <form method="post" action="/logout"><button class="signout">Sign out</button></form>`
    : `
    <h1>Apogee</h1>
    <p>Sign in with your invited pilot account.</p>
    <a href="/login">Sign in</a>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="icon" href="data:,"><title>Apogee · Pilot account</title>
  <style>
  *{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;
  background:radial-gradient(ellipse at 50% 125%,#1767ae,#0d213e 45%,#040915 78%);color:#edf6ff;font:16px/1.5 system-ui}
  main{width:min(90vw,25rem);padding:2rem;border:1px solid #31445b;border-radius:1rem;background:#091628}
  strong{color:#87daff;letter-spacing:.2em;font-size:.76rem}h1{margin:.45rem 0 1.2rem;line-height:1.15}
  p,label{color:#b8cce2}div{display:flex;gap:.5rem;margin:.4rem 0 1.4rem}
  input,button,a{font:inherit;border:1px solid #50637b;border-radius:.45rem;padding:.6rem .85rem;background:#112840;color:inherit}
  input{min-width:0;width:100%;background:#050f20}button,a{cursor:pointer;font-weight:600}
  a{display:block;text-align:center;background:#89dfff;color:#07182b;text-decoration:none}
  .local{margin-top:.6rem;background:#112840;color:#edf6ff}
  .signout{padding:.7rem 0 0;background:none;border:none;color:#b8cce2}
  [role=status]{color:#ffe0a3}
  </style></head><body><main><strong>APOGEE / PRIVATE FLIGHT</strong>
  ${notice ? '<p role="status">' + escapeName(notice) + '</p>' : ''}${content}</main></body></html>`
}
