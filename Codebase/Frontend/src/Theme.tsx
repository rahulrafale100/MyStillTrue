import { useEffect, useRef, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'

const themes = {
  Pink: '#C64B83', Green: '#136D57', Indigo: '#6454CF', Ocean: '#237DAB',
  Lilac: '#986BBF', Coral: '#C35149', Amber: '#B97716', Graphite: '#566276',
}

export function usePreference(key: string, fallback: string) {
  const [value, setValue] = useState(() => {
    try { return localStorage.getItem(key) ?? fallback } catch { return fallback }
  })
  return [value, (next: string) => {
    setValue(next)
    try { localStorage.setItem(key, next) } catch { /* Private browsing can disable storage. */ }
  }] as const
}

export function Theme({ color, change }: {color: string; change: (color: string) => void}) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!anchor.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  return <div ref={anchor} className="theme-anchor" onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
    <button className="outline theme-trigger" aria-expanded={open} aria-label="Change theme color" onClick={() => setOpen(!open)}>
      <span className="theme-swatch" /><span className="theme-label">Theme</span><ChevronDown className="theme-chevron" />
    </button>
    {open && <section className="theme-panel" aria-label="Theme color preferences">
      <div className="theme-panel-header"><div><h3>Make it yours</h3><p>Choose an accent color.</p></div>
        <button className="iconbtn theme-close" aria-label="Close theme picker" onClick={() => setOpen(false)}><X /></button></div>
      <div className="theme-grid">{Object.entries(themes).map(([label, value]) =>
        <button key={label} className="theme-option" aria-pressed={color === value} onClick={() => change(value)}>
          <span className="swatch" style={{background: value}} />{label}
          {color === value && <span className="theme-tick">✓</span>}
        </button>)}</div>
      <form className="custom-color" onSubmit={event => {
        event.preventDefault()
        change(String(new FormData(event.currentTarget).get('hex')).toUpperCase())
      }}>
        <label htmlFor="hex">Custom color</label><div>
          <input type="color" aria-label="Pick color" value={color} onChange={e => change(e.target.value.toUpperCase())} />
          <input key={color} type="text" id="hex" name="hex" required defaultValue={color} pattern="#[0-9a-fA-F]{6}" />
          <button className="outline">Apply</button></div>
        <p>Your preference is saved in this browser.</p>
      </form>
    </section>}
  </div>
}
