import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { GlassButton, type GlassButtonProps } from '@/components/liquid-glass/glass-button'

export function ActionButton({ className = 'ya-primary', ...props }: GlassButtonProps) {
  return <GlassButton material="tinted" pull={false} tempo="quick" className={className} {...props} />
}

type ModalProps = {
  title: string
  onCancel: () => void
  children: ReactNode
  close?: ReactNode
}
export function Modal({ title, onCancel, children, close }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog className="ya-modal" ref={ref} aria-labelledby={id} onCancel={onCancel}>
      <div className="ya-spread">
        <h2 id={id}>{title}</h2>
        {close}
      </div>
      {children}
    </dialog>
  )
}
