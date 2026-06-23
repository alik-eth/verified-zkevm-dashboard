import type { Core } from 'cytoscape'

declare global {
  interface Window {
    /** Dev-only handle to the live cytoscape instance (set in GraphView). */
    __cy?: Core
  }
}

export {}
