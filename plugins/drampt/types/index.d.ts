/** One sketch the person sent: paths relative to the project; `glb` when it came from 3D, `video` for a recorded video. */
export type Sketch = { png: string; svg: string; note: string; glb?: string; video?: string }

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
