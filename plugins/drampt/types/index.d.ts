/** One sketch the person sent: paths relative to the project. */
export type Sketch = { png: string; svg: string; note: string }

declare module 'claude-code' {
  interface PluginState {
    drampt: {
      /** The sketchpad's address once its server is up, '' before. */
      url: string
      /** A short line for the pane while starting or after a failure. */
      status: string
      /** The last sketch sent, null before the first. */
      last: Shaped<Sketch | null>
    }
  }
}
