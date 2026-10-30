import { NavLink } from 'react-router-dom'
import { ExploreMenu } from './ExploreMenu'

export function Navbar() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <NavLink to="/" className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand text-sm font-bold text-white">
            G
          </span>
          <span className="text-lg font-semibold tracking-tight text-ink">GeoClick</span>
        </NavLink>

        <ExploreMenu />
      </div>
    </header>
  )
}
