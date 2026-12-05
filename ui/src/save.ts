// A pending edit remains available for retry until SQLite confirms the write.
export class ProjectSaver {
  private dirty = new Map<string, () => Promise<unknown>>()
  private timer?: number
  private running?: Promise<void>
  constructor(private status: (state: 'dirty' | 'saved' | 'error') => void, private report: (error: Error) => void) {}
  queue(id: string, save: () => Promise<unknown>) {
    this.dirty.set(id, save)
    this.status('dirty')
    window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => { void this.flush().catch(() => {}) }, 180)
  }
  async flush(): Promise<void> {
    window.clearTimeout(this.timer)
    if (this.running) { await this.running; if (this.dirty.size) await this.flush(); return }
    this.running = this.write()
    try { await this.running } finally { this.running = undefined }
  }
  private async write() {
    try {
      while(this.dirty.size) {
        const [id, save] = this.dirty.entries().next().value!
        await save()
        if(this.dirty.get(id)===save) this.dirty.delete(id)
      }
      this.status('saved')
    } catch (error) {
      this.status('error')
      this.report(error as Error)
      throw error
    }
  }
}
