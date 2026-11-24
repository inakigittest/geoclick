import { CREDIT_PACKAGES } from './pricing'
import type { CreditMovement, CreditPackage } from './types'

/** A movement and whose balance it changed: a profile id, or `org:<id>` for an organisation's pool. */
export interface OwnedMovement {
  owner: string
  movement: CreditMovement
}

/** Credits a query kept from the lots of one package, and what they cost in pesos. */
export interface LotCharge {
  packageId: string | null
  /** Bought with real money (a gateway in `produccion`); test payments are kept apart in the earnings. */
  real: boolean
  credits: number
  pesos: number
}

interface Lot {
  packageId: string | null
  /** Pesos per credit; 0 when the package is unknown. */
  price: number
  real: boolean
  boughtAt: number
  available: number
  sequence: number
}

interface Piece {
  lot: Lot
  credits: number
}

const isPool = (owner: string) => owner.startsWith('org:')

/**
 * Step 8.3 in TypeScript: the same lots, first in first out, as `lote_credito` in the database, for the sample data and
 * to check one against the other. Purchases are lots at their package's price; a charge takes from the oldest purchase
 * first; a refund goes back to the last lot taken; an assignment hands the pool's lots to the member. Returns, for each
 * query, what it kept from each package.
 */
export function valueQueries(
  entries: OwnedMovement[],
  packages: CreditPackage[] = CREDIT_PACKAGES,
  isReal: (purchase: CreditMovement) => boolean = () => true,
): Map<string, LotCharge[]> {
  // In one transaction the pool's side of an assignment comes first, as in privado.reconstruir_lotes().
  const sorted = [...entries].sort(
    (a, b) => Date.parse(a.movement.createdAt) - Date.parse(b.movement.createdAt) || Number(isPool(b.owner)) - Number(isPool(a.owner)),
  )
  const lots = new Map<string, Lot[]>()
  const taken = new Map<string, Piece[]>()
  const handedOver = new Map<string, Piece[][]>()
  let sequence = 0

  const lotsOf = (owner: string) => {
    if (!lots.has(owner)) lots.set(owner, [])
    return lots.get(owner)!
  }

  function take(owner: string, credits: number): Piece[] {
    const pieces: Piece[] = []
    let missing = credits
    const oldestFirst = lotsOf(owner)
      .filter((lot) => lot.available > 0)
      .sort((a, b) => a.boughtAt - b.boughtAt || a.sequence - b.sequence)
    for (const lot of oldestFirst) {
      if (missing === 0) break
      const credits = Math.min(missing, lot.available)
      lot.available -= credits
      missing -= credits
      pieces.push({ lot, credits })
    }
    if (missing > 0) throw new Error(`Los lotes de ${owner} no alcanzan para ${credits} créditos`)
    return pieces
  }

  for (const { owner, movement } of sorted) {
    if (movement.type === 'compra') {
      const pkg = packages.find((item) => item.id === movement.packageId)
      lotsOf(owner).push({
        packageId: movement.packageId ?? null,
        price: pkg ? pkg.priceClp / pkg.credits : 0,
        real: isReal(movement),
        boughtAt: Date.parse(movement.createdAt),
        available: movement.credits,
        sequence: sequence++,
      })
    } else if (movement.type === 'consumo' && movement.queryId) {
      taken.set(movement.queryId, [...(taken.get(movement.queryId) ?? []), ...take(owner, -movement.credits)])
    } else if (movement.type === 'asignacion' && movement.credits < 0) {
      const pieces = take(owner, -movement.credits)
      if (movement.profileId) handedOver.set(movement.profileId, [...(handedOver.get(movement.profileId) ?? []), pieces])
    } else if (movement.type === 'asignacion') {
      const queue = handedOver.get(owner) ?? []
      const index = queue.findIndex((pieces) => pieces.reduce((sum, piece) => sum + piece.credits, 0) === movement.credits)
      if (index < 0) throw new Error(`La asignación ${movement.id} no tiene su movimiento de la bolsa`)
      const [pieces] = queue.splice(index, 1)
      for (const piece of pieces) {
        lotsOf(owner).push({ ...piece.lot, available: piece.credits, sequence: sequence++ })
      }
    } else if (movement.type === 'devolucion' && movement.queryId) {
      const pieces = taken.get(movement.queryId) ?? []
      let missing = movement.credits
      for (let i = pieces.length - 1; i >= 0 && missing > 0; i--) {
        const credits = Math.min(missing, pieces[i].credits)
        pieces[i].credits -= credits
        pieces[i].lot.available += credits
        missing -= credits
      }
      if (missing > 0) throw new Error(`La devolución ${movement.id} supera lo que tomó la consulta`)
    }
  }

  const result = new Map<string, LotCharge[]>()
  for (const [queryId, pieces] of taken) {
    const byPackage = new Map<string, LotCharge>()
    for (const { lot, credits } of pieces) {
      if (credits === 0) continue
      const key = `${lot.packageId}|${lot.real}`
      const charge = byPackage.get(key) ?? { packageId: lot.packageId, real: lot.real, credits: 0, pesos: 0 }
      charge.credits += credits
      charge.pesos += credits * lot.price
      byPackage.set(key, charge)
    }
    result.set(queryId, [...byPackage.values()])
  }
  return result
}
