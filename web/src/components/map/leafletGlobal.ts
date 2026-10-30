import L from 'leaflet'

/**
 * Geoman extends the global `L` when it loads, but bundled Leaflet is a module
 * and sets no global. Importing this file before Geoman provides it; ES modules
 * run in import order, so it must stay above the Geoman import.
 */
;(window as unknown as { L: typeof L }).L = L
