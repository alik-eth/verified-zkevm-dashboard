// cytoscape-elk ships no type declarations; it default-exports a layout ext.
declare module 'cytoscape-elk' {
  import type cytoscape from 'cytoscape'
  const ext: cytoscape.Ext
  export default ext
}
