import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import closeIcon from '../../assets/icons/Close.svg'
import { displayInventoryDate, productId, type InventoryProduct } from '../../data/inventory'

const movements = {
  in: { title: 'Record stock in', label: 'Quantity received', review: 'Confirm stock in', kind: 'Stock in' },
  out: { title: 'Record stock out', label: 'Quantity released', review: 'Confirm stock out', kind: 'Stock out' },
  adjust: { title: 'Adjust stock', label: 'Corrected quantity', review: 'Confirm stock adjustment', kind: 'Stock adjustment' },
} as const
export type InventoryAction = 'add' | 'edit' | keyof typeof movements

const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2, minimumFractionDigits: 0 })

export default function StaffInventoryDialog({ action, product, products, close, save, select }: {
  action: InventoryAction
  product?: InventoryProduct
  products: InventoryProduct[]
  close: () => void
  save: (record: InventoryProduct) => void
  select: (record: InventoryProduct) => void
}) {
  const [review, setReview] = useState(false)
  const [duplicate, setDuplicate] = useState<InventoryProduct>()
  const [name, setName] = useState(product?.name ?? '')
  const [code, setCode] = useState(product?.code ?? '')
  const [price, setPrice] = useState(product?.unitPrice?.toString() ?? '')
  const [expiry, setExpiry] = useState(product?.expiry ? new Date(product.expiry + ' UTC').toISOString().slice(0, 10) : '')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const id = useId()
  const movement = action === 'add' || action === 'edit' ? undefined : movements[action]
  const before = product?.onHand ?? 0
  const amount = Number(quantity)
  const after = action === 'in' ? before + amount : action === 'out' ? before - amount : amount
  const unit = product?.unit ?? 'units'
  const title = duplicate ? 'Possible duplicate product' : movement
    ? (review ? movement.review + '?' : movement.title)
    : action === 'add' ? (review ? 'Add this product?' : 'Add product')
    : (review ? 'Save product changes?' : 'Edit product')
  const description = duplicate ? 'A saved product matches the name or product code.'
    : movement ? (review ? product?.name : `${product?.name} · ${before} ${unit} on hand`)
    : review ? (action === 'add' ? 'Confirm the new inventory record.' : 'Review the updated product record.')
    : product ? `${product.name} · ${product.code}` : 'Enter product and stock details.'

  useEffect(() => {
    const element = dialog.current!
    const opener = document.activeElement
    element.showModal()
    return () => { element.close(); if (opener instanceof HTMLElement) opener.focus() }
  }, [])

  useEffect(() => {
    if (review || duplicate) heading.current?.focus()
    else dialog.current?.querySelector('input')?.focus()
  }, [review, duplicate])

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (movement) {
      if (!product || !reason.trim() || !Number.isSafeInteger(after) || after < 0) return
      if (review) {
        save({ ...product, onHand: after, movements: [{
          id: crypto.randomUUID(), date: new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date()),
          change: after - before, kind: movement.kind, reason: reason.trim(),
        }, ...(product.movements ?? [])] })
      } else setReview(true)
      return
    }

    const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!name.trim() || !code.trim() || !Number.isFinite(Number(price))) return
    const match = products.find(item => item !== product &&
      (normalized(item.name) === normalized(name) || normalized(item.code) === normalized(code)))
    if (match) { setDuplicate(match); return }
    if (!review) { setReview(true); return }
    const record = { name: name.trim(), code: code.trim(), unitPrice: Number(price), expiry: displayInventoryDate(expiry) }
    save(product ? { ...product, ...record, id: productId(product) }
      : { ...record, id: crypto.randomUUID(), unit, onHand: 0, threshold: 0 })
  }

  const rows = duplicate
    ? [['Matching product', `${duplicate.name} · ${duplicate.code}`], ['Current stock', `${duplicate.onHand} ${duplicate.unit}`]]
    : movement
      ? review ? [[movement.label, `${amount} ${unit}`], ['Stock on hand', `${before} ${unit} → ${after} ${unit}`], ['Reason', reason.trim()]]
        : [['Resulting stock', quantity ? `${after} ${unit}` : '—']]
      : [['Product', `${name.trim()} · ${code.trim()}`], ['Unit price', currency.format(Number(price))], ['Expiry date', displayInventoryDate(expiry)]]

  return (
    <dialog className="staff-stock-dialog" ref={dialog} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); close() }}>
      <button className="staff-stock-close" type="button" onClick={close} aria-label="Close dialog"><img src={closeIcon} alt="" /></button>
      <h2 id={id} tabIndex={-1} ref={heading}>{title}</h2>
      <p>{description}</p>
      <form onSubmit={next}>
        {!review && !duplicate && (movement ? <>
          <label>{movement.label}<input type="number" min={action === 'adjust' ? 0 : 1}
            max={action === 'out' ? before : Number.MAX_SAFE_INTEGER} step="1" required value={quantity}
            onChange={event => setQuantity(event.target.value)} /></label>
          <label>Reason<input required pattern={String.raw`.*\S.*`} value={reason} onChange={event => setReason(event.target.value)} /></label>
        </> : <>
          <label>Name<input required pattern={String.raw`.*\S.*`} value={name} onChange={event => setName(event.target.value)} /></label>
          <label>Product code<input required pattern={String.raw`.*\S.*`} value={code} onChange={event => setCode(event.target.value)} /></label>
          <label>Unit price<input required type="number" min="0" step="0.01" value={price} onChange={event => setPrice(event.target.value)} /></label>
          <label>Expiry date<input required type="date" value={expiry} onChange={event => setExpiry(event.target.value)} /></label>
        </>)}
        {(review || duplicate || movement) && <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        <footer>
          {(review || duplicate) && <button type="button" onClick={() => { setReview(false); setDuplicate(undefined) }}>Back</button>}
          {duplicate ? <button type="button" className="staff-stock-primary" onClick={() => select(duplicate)}>Open existing product</button>
            : <button type="submit" className="staff-stock-primary">{movement
              ? (review ? (action === 'adjust' ? 'Confirm adjustment' : movement.review) : 'Continue')
              : action === 'add' ? (review ? 'Add product' : 'Review product') : (review ? 'Save changes' : 'Review changes')}</button>}
        </footer>
      </form>
    </dialog>
  )
}
