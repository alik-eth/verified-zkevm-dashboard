// cytoscape-fcose ships no type declarations; it default-exports a layout ext.
declare module 'cytoscape-fcose' {
  import type cytoscape from 'cytoscape'
  const ext: cytoscape.Ext
  export default ext
}
