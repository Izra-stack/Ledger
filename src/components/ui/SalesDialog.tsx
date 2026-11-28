import { useEffect, useId, useRef } from 'react'
import closeIcon from '../../assets/icons/Close.svg'
import '../../styles/StaffSales.css'

export function SalesDialog({ title, subtitle, children, onClose }: {
  title: string
  subtitle: string
  children: React.ReactNode
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const id = useId()
  useEffect(() => {
    const element = dialog.current!
    const opener = document.activeElement
    element.showModal()
    return () => { element.close(); if (opener instanceof HTMLElement) opener.focus() }
  }, [])
  useEffect(() => { heading.current?.focus() }, [title])

  return (
    <dialog ref={dialog} aria-labelledby={id} className="pos-dialog"
      onCancel={event => { event.preventDefault(); onClose() }}>
      <button type="button" className="pos-close" aria-label="Close dialog" onClick={onClose}><img src={closeIcon} alt="" /></button>
      <h2 id={id} tabIndex={-1} ref={heading}>{title}</h2>
      <p className="pos-subtitle">{subtitle}</p>
      {children}
    </dialog>
  )
}

export function Summary({ rows }: { rows: [string, string][] }) {
  return <dl className="pos-summary">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
}
