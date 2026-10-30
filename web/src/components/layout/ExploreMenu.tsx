import {
  ChatBubbleQuestion,
  Map as MapIcon,
  NavArrowDown,
  PrivacyPolicy,
  QuestionMark,
} from 'iconoir-react'
import { useEffect, useRef, useState, type ComponentType, type SVGProps } from 'react'
import { Link } from 'react-router-dom'

interface MenuItem {
  label: string
  to: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

const MENU_ITEMS: MenuItem[] = [
  { label: 'Explorar mapa', to: '/consultar', icon: MapIcon },
  { label: 'Cómo funciona', to: '/#como-funciona', icon: QuestionMark },
  { label: 'Políticas de uso', to: '/politicas-de-uso', icon: PrivacyPolicy },
  { label: 'FAQ', to: '/faq', icon: ChatBubbleQuestion },
]

export function ExploreMenu() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-dark"
      >
        Explorar mapa
        <NavArrowDown
          width={16}
          height={16}
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <ul
          role="menu"
          className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          {MENU_ITEMS.map(({ label, to, icon: Icon }) => (
            <li key={label} role="none">
              <Link
                to={to}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-3 px-4 py-2 text-sm text-ink hover:bg-brand-light hover:text-brand-dark"
              >
                <Icon width={18} height={18} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
