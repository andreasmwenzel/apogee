// Keep feedback available even when downloading the application fails.
{
  function element(id: string) {
    const found = document.getElementById(id)
    if (!found) throw new Error('Missing splash element ' + id)
    return found
  }
  const screen = element('startup')
  const note = element('crew-note')
  const lines = [
    'Counting the bolts left over from assembly.',
    'Selene has no atmosphere. The reviews are mixed.',
    'Asking Mission Control which way is up.',
    'Packing enough snacks for the return orbit.',
    'Checking the staging order one more time.',
    'Looking for a pen that works in zero gravity.',
  ]
  let line = Math.floor(Math.random() * lines.length)
  const next = () => (note.textContent = lines[line++ % lines.length])
  next()
  const timer = setInterval(next, 4200)
  function stop() {
    clearInterval(timer)
    window.removeEventListener('error', failed, true)
  }
  function failed(event: Event) {
    if (
      event.target !== window &&
      !(event.target instanceof Element && event.target.matches('script[type=module],link[rel=stylesheet]'))
    )
      return
    stop()
    screen.dataset.failed = 'true'
    const retry = screen.querySelector('a')
    if (retry) retry.hidden = false
    element('startup-step').textContent = 'Apogee couldn’t start'
    note.textContent = ''
  }
  window.addEventListener('error', failed, true)
  screen.addEventListener('ready', stop, { once: true })
}
