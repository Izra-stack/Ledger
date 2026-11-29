import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { apiFetch } from '../../api/client'
import closeIcon from '../../assets/icons/Close.svg'
import { displayInventoryDate, productId, type InventoryProduct } from '../../data/inventory'

const movements = {
  in: { title: 'Record stock in', label: 'Quantity received', review: 'Confirm stock in', kind: 'Stock in' },
  out: { title: 'Record stock out', label: 'Quantity released', review: 'Confirm stock out', kind: 'Stock out' },
  adjust: { title: 'Adjust stock', label: 'Corrected quantity', review: 'Confirm stock adjustment', kind: 'Stock adjustment' },
} as const
export type InventoryAction = 'add' | 'edit' | keyof typeof movements

const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2, minimumFractionDigits: 0 })

export default function StaffInventoryDialog({ action, product, products, close, saved, select }: {
  action: InventoryAction
  product?: InventoryProduct & { expiryIso?: string | null }
  products: (InventoryProduct & { expiryIso?: string | null })[]
  close: () => void
  saved: (focusId: string) => void
  select: (record: InventoryProduct) => void
}) {
  const [review, setReview] = useState(false)
  const [duplicate, setDuplicate] = useState<InventoryProduct>()
  const [name, setName] = useState(product?.name ?? '')
  const [code, setCode] = useState(product?.code ?? '')
  const [price, setPrice] = useState(product?.unitPrice?.toString() ?? '')
  const [expiry, setExpiry] = useState(() => {
    if (product?.expiryIso) return product.expiryIso
    if (!product?.expiry) return ''
    const parsed = new Date(product.expiry + ' UTC')
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10)
  })
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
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

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')

    if (movement) {
      if (!product?.id || !reason.trim() || !Number.isSafeInteger(after) || after < 0) return
      if (!review) { setReview(true); return }
      setBusy(true)
      try {
        await apiFetch(`/api/products/${product.id}/movements`, {
          method: 'POST',
          body: JSON.stringify({ action, quantity: amount, reason: reason.trim() }),
        })
        saved(productId(product))
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not update stock.')
      } finally {
        setBusy(false)
      }
      return
    }

    const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!name.trim() || !code.trim() || !Number.isFinite(Number(price))) return
    const match = products.find(item => item !== product &&
      (normalized(item.name) === normalized(name) || normalized(item.code) === normalized(code)))
    if (match) { setDuplicate(match); return }
    if (!review) { setReview(true); return }

    setBusy(true)
    try {
      const payload = {
        name: name.trim(),
        code: code.trim(),
        unit,
        unitPrice: Number(price),
        expiry: expiry || null,
      }
      if (product?.id) {
        await apiFetch(`/api/products/${product.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        saved(productId(product))
      } else {
        const res = await apiFetch<{ product: InventoryProduct }>('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        saved(productId(res.product))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save product.')
    } finally {
      setBusy(false)
    }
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
      <form onSubmit={(event) => void next(event)}>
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
        {error && <p role="alert">{error}</p>}
        <footer>
          {(review || duplicate) && <button type="button" onClick={() => { setReview(false); setDuplicate(undefined); setError('') }}>Back</button>}
          {duplicate ? <button type="button" className="staff-stock-primary" onClick={() => select(duplicate)}>Open existing product</button>
            : <button type="submit" className="staff-stock-primary" disabled={busy}>{movement
              ? (review ? (action === 'adjust' ? 'Confirm adjustment' : movement.review) : 'Continue')
              : action === 'add' ? (review ? 'Add product' : 'Review product') : (review ? 'Save changes' : 'Review changes')}</button>}
        </footer>
      </form>
    </dialog>
  )
}
