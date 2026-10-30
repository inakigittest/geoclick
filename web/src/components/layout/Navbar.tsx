import { NavLink } from 'react-router-dom'
import { BrandMark } from './BrandMark'
import { ExploreMenu } from './ExploreMenu'

export function Navbar() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <NavLink to="/" aria-label="GeoClick!, inicio">
          <BrandMark />
        </NavLink>

        <ExploreMenu />
      </div>
    </header>
  )
}
