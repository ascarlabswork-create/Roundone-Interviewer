import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InterviewNotesAutosave, NOTES_AUTOSAVE_MS } from './useInterviewNotes.ts'

const FIRST_DRAFT = 'Hi, this is Madhan'
const LATEST_DRAFT = "Hi, this is Madhan\nI'm from Hyderabad"

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks() {
  await Promise.resolve()
  await Promise.resolve()
}

describe('InterviewNotesAutosave', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('persists the latest edit when autosave fires before the first write finishes', async () => {
    const firstWrite = deferred<string>()
    const persist = vi
      .fn<(notes: string) => Promise<string>>()
      .mockImplementationOnce(() => firstWrite.promise)
      .mockImplementation(async (notes) => notes)
    const autosave = new InterviewNotesAutosave({
      load: async () => '',
      persist,
      onChange: () => {},
    })
    await autosave.start()

    autosave.update(FIRST_DRAFT)
    const firstSave = autosave.save()
    await flushMicrotasks()
    expect(persist).toHaveBeenCalledTimes(1)
    expect(persist).toHaveBeenCalledWith(FIRST_DRAFT)
    expect(autosave.saveState).toBe('saving')

    autosave.update(LATEST_DRAFT)
    expect(autosave.value).toBe(LATEST_DRAFT)
    expect(autosave.saveState).toBe('saving')

    await vi.advanceTimersByTimeAsync(NOTES_AUTOSAVE_MS)
    expect(persist).toHaveBeenCalledTimes(1)

    firstWrite.resolve(FIRST_DRAFT)
    await firstSave
    await flushMicrotasks()

    expect(persist).toHaveBeenCalledTimes(2)
    expect(persist).toHaveBeenNthCalledWith(2, LATEST_DRAFT)
    expect(autosave.getSnapshot()).toEqual({
      value: LATEST_DRAFT,
      saveState: 'saved',
      error: null,
    })
    autosave.dispose()
  })

  it('persists the latest edit when Save is clicked again before the first write finishes', async () => {
    const firstWrite = deferred<string>()
    const persist = vi
      .fn<(notes: string) => Promise<string>>()
      .mockImplementationOnce(() => firstWrite.promise)
      .mockImplementation(async (notes) => notes)
    const autosave = new InterviewNotesAutosave({
      load: async () => '',
      persist,
      onChange: () => {},
    })
    await autosave.start()

    autosave.update(FIRST_DRAFT)
    const firstSave = autosave.save()
    await flushMicrotasks()
    autosave.update(LATEST_DRAFT)
    const secondSave = autosave.save()
    await flushMicrotasks()

    expect(persist).toHaveBeenCalledTimes(1)
    firstWrite.resolve(FIRST_DRAFT)
    await Promise.all([firstSave, secondSave])

    expect(persist).toHaveBeenCalledTimes(2)
    expect(persist).toHaveBeenNthCalledWith(2, LATEST_DRAFT)
    expect(autosave.getSnapshot()).toEqual({
      value: LATEST_DRAFT,
      saveState: 'saved',
      error: null,
    })
    autosave.dispose()
  })

  it('does not start a duplicate write when Save is clicked again with unchanged text', async () => {
    const firstWrite = deferred<string>()
    const persist = vi.fn<(notes: string) => Promise<string>>().mockImplementation(() => firstWrite.promise)
    const autosave = new InterviewNotesAutosave({
      load: async () => '',
      persist,
      onChange: () => {},
    })
    await autosave.start()

    autosave.update(FIRST_DRAFT)
    const firstSave = autosave.save()
    await flushMicrotasks()
    const secondSave = autosave.save()
    await flushMicrotasks()

    expect(persist).toHaveBeenCalledTimes(1)
    firstWrite.resolve(FIRST_DRAFT)
    await Promise.all([firstSave, secondSave])

    expect(persist).toHaveBeenCalledTimes(1)
    expect(autosave.saveState).toBe('saved')

    await autosave.save()
    expect(persist).toHaveBeenCalledTimes(1)
    autosave.dispose()
  })

  it('keeps the draft after a failed save and does not retry in a loop', async () => {
    const persist = vi
      .fn<(notes: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('Could not save your notes.'))
      .mockImplementation(async (notes) => notes)
    const autosave = new InterviewNotesAutosave({
      load: async () => '',
      persist,
      onChange: () => {},
    })
    await autosave.start()

    autosave.update(LATEST_DRAFT)
    await autosave.save()

    expect(autosave.getSnapshot()).toEqual({
      value: LATEST_DRAFT,
      saveState: 'error',
      error: 'Could not save your notes.',
    })
    expect(persist).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(NOTES_AUTOSAVE_MS * 4)
    expect(persist).toHaveBeenCalledTimes(1)
    expect(autosave.value).toBe(LATEST_DRAFT)

    await autosave.save()
    expect(persist).toHaveBeenCalledTimes(2)
    expect(autosave.getSnapshot()).toEqual({
      value: LATEST_DRAFT,
      saveState: 'saved',
      error: null,
    })
    autosave.dispose()
  })

  it('does not show Saved until the current editor text is persisted', async () => {
    const firstWrite = deferred<string>()
    const secondWrite = deferred<string>()
    const persist = vi
      .fn<(notes: string) => Promise<string>>()
      .mockImplementationOnce(() => firstWrite.promise)
      .mockImplementationOnce(() => secondWrite.promise)
    const autosave = new InterviewNotesAutosave({
      load: async () => '',
      persist,
      onChange: () => {},
    })
    await autosave.start()

    autosave.update(FIRST_DRAFT)
    const saving = autosave.save()
    await flushMicrotasks()
    autosave.update(LATEST_DRAFT)

    firstWrite.resolve(FIRST_DRAFT)
    await flushMicrotasks()
    expect(persist).toHaveBeenCalledTimes(2)
    expect(autosave.saveState).toBe('saving')
    expect(autosave.value).toBe(LATEST_DRAFT)

    secondWrite.resolve(LATEST_DRAFT)
    await saving
    expect(autosave.saveState).toBe('saved')
    autosave.dispose()
  })
})
