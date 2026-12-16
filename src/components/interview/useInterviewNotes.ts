import { useCallback, useEffect, useRef, useState } from 'react'
import { SaveCancelledError, saveTextToComputer } from '../../lib/saveToComputer.ts'
import { getMyInterviewNotes, saveMyInterviewNotes } from '../../services/interviewNotes.ts'

export type NotesSaveState = 'idle' | 'saving' | 'saved' | 'error'

export const NOTES_AUTOSAVE_MS = 1500

export type InterviewNotesSnapshot = {
  value: string
  saveState: NotesSaveState
  error: string | null
}

type InterviewNotesAutosaveOptions = {
  load: () => Promise<string>
  persist: (notes: string) => Promise<string>
  onChange: (snapshot: InterviewNotesSnapshot) => void
  delayMs?: number
}

export class InterviewNotesAutosave {
  value = ''
  saveState: NotesSaveState = 'idle'
  error: string | null = null

  private lastSaved: string | null = null
  private loaded = false
  private disposed = false
  private inFlight = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private drainPromise: Promise<void> | null = null
  private readonly load: () => Promise<string>
  private readonly persist: (notes: string) => Promise<string>
  private readonly onChange: (snapshot: InterviewNotesSnapshot) => void
  private readonly delayMs: number

  constructor(options: InterviewNotesAutosaveOptions) {
    this.load = options.load
    this.persist = options.persist
    this.onChange = options.onChange
    this.delayMs = options.delayMs ?? NOTES_AUTOSAVE_MS
  }

  getSnapshot(): InterviewNotesSnapshot {
    return {
      value: this.value,
      saveState: this.saveState,
      error: this.error,
    }
  }

  async start() {
    try {
      const notes = await this.load()
      if (this.disposed) return
      this.value = notes
      this.lastSaved = notes
      this.loaded = true
      this.error = null
      this.emit()
    } catch (caught: unknown) {
      if (this.disposed) return
      this.error = caught instanceof Error ? caught.message : 'Could not load your notes.'
      this.emit()
    }
  }

  update(next: string) {
    this.value = next
    if (this.inFlight || this.drainPromise) this.saveState = 'saving'
    else this.saveState = next === this.lastSaved ? 'saved' : 'idle'
    this.emit()
    this.clearTimer()
    this.timer = setTimeout(() => {
      this.timer = null
      if (!this.loaded || this.disposed) return
      void this.drain()
    }, this.delayMs)
  }

  async save() {
    this.clearTimer()
    await this.drain()
  }

  clearError() {
    if (this.disposed || this.error === null) return
    this.error = null
    this.emit()
  }

  dispose() {
    this.disposed = true
    this.clearTimer()
  }

  private emit() {
    if (this.disposed) return
    this.onChange(this.getSnapshot())
  }

  private clearTimer() {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private needsSave() {
    return this.lastSaved !== this.value
  }

  private drain() {
    if (this.drainPromise) return this.drainPromise

    this.drainPromise = this.runDrain().finally(() => {
      this.drainPromise = null
    })
    return this.drainPromise
  }

  private async runDrain() {
    while (!this.disposed) {
      const notes = this.value
      if (!this.needsSave()) {
        if (this.loaded) {
          this.saveState = 'saved'
          this.error = null
          this.emit()
        }
        return
      }

      this.inFlight = true
      this.saveState = 'saving'
      this.error = null
      this.emit()

      try {
        const persisted = await this.persist(notes)
        if (this.disposed) return
        this.lastSaved = persisted
        if (this.value === notes && persisted !== notes) {
          this.value = persisted
        }
      } catch (caught: unknown) {
        if (this.disposed) return
        this.saveState = 'error'
        this.error = caught instanceof Error ? caught.message : 'Could not save your notes.'
        this.emit()
        return
      } finally {
        this.inFlight = false
      }

      if (!this.needsSave()) {
        this.saveState = this.value === this.lastSaved ? 'saved' : 'idle'
        this.error = null
        this.emit()
        return
      }
    }
  }
}

export function useInterviewNotes(sessionId: string) {
  const [snapshot, setSnapshot] = useState<InterviewNotesSnapshot>({
    value: '',
    saveState: 'idle',
    error: null,
  })
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const autosaveRef = useRef<InterviewNotesAutosave | null>(null)

  useEffect(() => {
    const autosave = new InterviewNotesAutosave({
      load: async () => {
        const row = await getMyInterviewNotes(sessionId)
        return row?.notes ?? ''
      },
      persist: async (notes) => {
        const row = await saveMyInterviewNotes(sessionId, notes)
        return row.notes
      },
      onChange: setSnapshot,
    })
    autosaveRef.current = autosave
    void autosave.start()
    return () => {
      autosave.dispose()
      if (autosaveRef.current === autosave) autosaveRef.current = null
    }
  }, [sessionId])

  const update = useCallback((next: string) => {
    autosaveRef.current?.update(next)
  }, [])

  const save = useCallback(async () => {
    await autosaveRef.current?.save()
  }, [])

  const saveToComputer = useCallback(
    async (fileName: string) => {
      const notes = autosaveRef.current?.value ?? snapshot.value
      if (!notes.trim()) return
      setExporting(true)
      setExportError(null)
      autosaveRef.current?.clearError()
      try {
        await saveTextToComputer(notes, fileName)
      } catch (caught: unknown) {
        if (caught instanceof SaveCancelledError) return
        setExportError(caught instanceof Error ? caught.message : 'Could not save notes to this computer.')
      } finally {
        setExporting(false)
      }
    },
    [snapshot.value],
  )

  return {
    value: snapshot.value,
    saveState: snapshot.saveState,
    error: exportError ?? snapshot.error,
    exporting,
    update,
    save,
    saveToComputer,
  }
}
