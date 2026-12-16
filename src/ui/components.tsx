import type { AppState } from '../app/profile.ts'
import type { Measurement } from '../flight/sim.ts'
import type { ComponentChildren, ButtonHTMLAttributes } from 'preact'
import type { IconNode } from 'lucide'
import { createElement as h } from 'preact'
import { Minus, Plus, Scan, Maximize, Minimize } from 'lucide'
export const num = (n: number, p = 0) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', {
        signDisplay: 'negative',
        minimumFractionDigits: p,
        maximumFractionDigits: p,
      })
    : '∞'
export const dist = (n: number) => (Math.abs(n) < 1000 ? num(n) + ' m' : num(n / 1000, 1) + ' km')
export const periapsis = (m: Pick<Measurement, 'pe' | 'ap' | 'vr'>) =>
  m.pe >= 0 ? dist(m.pe) : !Number.isFinite(m.ap) && m.vr > 0 ? 'Escape' : 'Suborbital'
export const time = (t: number) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
    .map((a) => String(a).padStart(2, '0'))
    .join(':')
export function Icon({ i, size = 18 }: { i: IconNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.85"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {i.map(([tag, attrs]) => h(tag, attrs))}
    </svg>
  )
}
export function B({
  a,
  i,
  label,
  size,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  a?: string
  i?: IconNode | null
  label?: string
  size?: number
  children?: ComponentChildren
}) {
  return (
    <button type="button" data-do={a} aria-label={label} title={label} {...props}>
      {i && <Icon i={i} size={size} />}
      {children}
    </button>
  )
}
export function Row({
  i,
  label,
  children,
}: {
  i: IconNode
  label: ComponentChildren
  children: ComponentChildren
}) {
  return (
    <div class="row">
      <Icon i={i} size={16} />
      {label}
      <b>{children}</b>
    </div>
  )
}
export function Zoom({ s, map = false }: { s: AppState; map?: boolean }) {
  return (
    <div class="camera">
      <div class="group">
        <B a="out" i={Minus} label="Zoom out" />
        <B a="resetZoom" i={map ? Scan : null} label="Reset camera" class="zoom">
          {map ? null : Number(s.zoom.toFixed(2)) + '×'}
        </B>
        <B a="in" i={Plus} label="Zoom in" />
      </div>
      {!map && (
        <B a="full" i={document.fullscreenElement ? Minimize : Maximize} label="Full screen" class="group" />
      )}
    </div>
  )
}
