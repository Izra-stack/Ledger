import type { InventoryProduct } from '../../data/inventory'

export default function StockMovementHistory({ product, title }: {
  product: InventoryProduct
  title: string
}) {
  return (
    <section className="inventory-history">
      <h3>{title}</h3>
      {product.movements?.length ? <ul>
        {product.movements.map((movement, index) => (
          <li key={movement.id ?? index}>
            <div>
              {movement.kind ?? (movement.change < 0 ? 'Stock out' : 'Stock in')}
              <small>{movement.date}</small>
              {movement.reason && <small>{movement.reason}</small>}
            </div>
            <strong>{movement.change < 0 ? '−' : '+'}{Math.abs(movement.change)} {product.unit}</strong>
          </li>
        ))}
      </ul> : <p>No stock movements recorded.</p>}
    </section>
  )
}
