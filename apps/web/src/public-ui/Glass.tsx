import { createContext, useContext, type ComponentProps, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { Switch } from '@/components/liquid-glass/controls/Switch'

export const PlainGlass = createContext(false)

export function LensGroup({
  className,
  label,
  children,
}: {
  className: string
  label: string
  children: ReactNode
}) {
  const props = { className: 'lens-group ' + className, 'aria-label': label }
  return useContext(PlainGlass) ? (
    <div role="group" {...props}>
      {children}
    </div>
  ) : (
    <GlassButtonGroup surface="liquid" tint={0.28} size="lg" {...props}>
      {children}
    </GlassButtonGroup>
  )
}
export function Segment(props: ComponentProps<'button'>) {
  return useContext(PlainGlass) ? <button type="button" {...props} /> : <GlassButtonGroupItem {...props} />
}
export function Divider() {
  return useContext(PlainGlass) ? <i className="hairline" /> : <GlassButtonGroupSeparator />
}
export function Action({ children, ...props }: ComponentProps<'button'>) {
  return useContext(PlainGlass) ? (
    <button type="button" {...props}>
      {children}
    </button>
  ) : (
    <GlassButton asChild material="tinted" tempo="quick" pull={false}>
      <button type="button" {...props}>
        {children}
      </button>
    </GlassButton>
  )
}
export function Choice<T extends string>({
  label,
  values,
  current,
  choose,
}: {
  label: string
  values: { value: T; label: string }[]
  current: T
  choose: (v: T) => void
}) {
  return useContext(PlainGlass) ? (
    <div className="tabs" aria-label={label}>
      {values.map((v) => (
        <button key={v.value} aria-pressed={current === v.value} onClick={() => choose(v.value)}>
          {v.label}
        </button>
      ))}
    </div>
  ) : (
    <GlassTabs
      size="lg"
      surface="liquid"
      className="glass-choice"
      highlightClassName="bg-[#7f98ce]/40 shadow-[inset_0_1px_2px_#f6f6ff80]"
      aria-label={label}
      options={values}
      value={current}
      onValueChange={choose}
    />
  )
}
export function Toggle({
  label,
  on,
  change,
  disabled = false,
  native = false,
}: {
  label: string
  on: boolean
  change: (checked: boolean) => void
  disabled?: boolean
  native?: boolean
}) {
  const plain = useContext(PlainGlass)
  return plain || native ? (
    <label className="pref">
      {label}
      <input
        type="checkbox"
        checked={on}
        disabled={disabled}
        onChange={(e) => change(e.currentTarget.checked)}
      />
    </label>
  ) : (
    <div className="glass-toggle">
      <Switch
        labelSide="left"
        label={label}
        theme="dark"
        color="#5186d9"
        disabled={disabled}
        checked={on}
        onChange={change}
      />
    </div>
  )
}
