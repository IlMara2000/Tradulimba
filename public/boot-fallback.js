// Il messaggio di caricamento è solo transitorio. Se l'app non si avvia entro
// otto secondi, mostra il fallback statico con un esempio verificato nel repo.
window.setTimeout(() => {
  const root = document.getElementById('root')
  if (!root || !root.querySelector('.boot-fallback--loading')) return
  const template = document.getElementById('boot-static-fallback')
  if (!template) return
  root.replaceChildren(template.content.cloneNode(true))
}, 8000)
