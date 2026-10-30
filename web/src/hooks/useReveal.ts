import { useEffect, useRef } from 'react'

/**
 * Staggered entrance for a section's parts: every descendant marked
 * `data-reveal` rises into place once, in order, when the section enters
 * the screen. Without IntersectionObserver everything is shown at once, and
 * `prefers-reduced-motion` drops the travel in CSS (index.css).
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const parts = [...root.querySelectorAll<HTMLElement>('[data-reveal]')]
    parts.forEach((part, i) => part.style.setProperty('--reveal-i', String(i)))
    if (!('IntersectionObserver' in window)) {
      parts.forEach((part) => part.classList.add('is-visible'))
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        parts.forEach((part) => part.classList.add('is-visible'))
        observer.disconnect()
      },
      { threshold: 0.15 },
    )
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  return ref
}
