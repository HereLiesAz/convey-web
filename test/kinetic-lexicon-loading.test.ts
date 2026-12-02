import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const VERB_BLOB = [
  '##SYN',
  '00000001\t9\tmove quickly using the legs on a path',
  '##LEM',
  'run\t00000001',
  '##EXC',
  '##REF',
].join('\n')

const NOUN_BLOB = [
  '##SYN',
  '00000001\t18\t1\t0\tan animal that runs on four legs',
  '##LEM',
  'cheetah\t00000001',
  '##EXC',
].join('\n')

// A bundled-data module whose first read fails the way a dropped connection does and whose
// later reads succeed.
function flaky(blob: string): { module: { default: string }; reads: () => number } {
  let reads = 0
  const module = {
    get default(): string {
      reads++
      if (reads === 1) throw new Error('network down')
      return blob
    },
  }
  return { module, reads: () => reads }
}

beforeEach(() => {
  vi.resetModules()
})

afterEach(() => {
  vi.doUnmock('../src/kinetic/data/verb-data.txt?raw')
  vi.doUnmock('../src/kinetic/data/noun-data.txt?raw')
})

describe('lexicon loading', () => {
  it('does not cache a failed verb load, so a second call fetches again and succeeds', async () => {
    const verb = flaky(VERB_BLOB)
    vi.doMock('../src/kinetic/data/verb-data.txt?raw', () => verb.module)
    const { loadConveyVerbData, classify } = await import('../src/kinetic/verb.js')

    await expect(loadConveyVerbData()).rejects.toThrow('network down')
    expect(() => classify('run')).toThrow()

    await loadConveyVerbData()
    expect(verb.reads()).toBe(2)
    expect(classify('run')).toBe('Motion')
  })

  it('does not cache a failed noun load, so a second call fetches again and succeeds', async () => {
    const noun = flaky(NOUN_BLOB)
    vi.doMock('../src/kinetic/data/noun-data.txt?raw', () => noun.module)
    const { loadConveyNounData, classify } = await import('../src/kinetic/noun.js')

    await expect(loadConveyNounData()).rejects.toThrow('network down')
    await loadConveyNounData()
    expect(noun.reads()).toBe(2)
    expect(classify('cheetah')?.animacy).toBe('Animate')
  })

  it('loadConveyLexicons rejects on a failure and then succeeds on retry', async () => {
    const verb = flaky(VERB_BLOB)
    vi.doMock('../src/kinetic/data/verb-data.txt?raw', () => verb.module)
    vi.doMock('../src/kinetic/data/noun-data.txt?raw', () => ({ default: NOUN_BLOB }))
    const { loadConveyLexicons, lexiconsLoaded } = await import('../src/kinetic/lexicons.js')

    await expect(loadConveyLexicons()).rejects.toThrow('network down')
    expect(lexiconsLoaded()).toBe(false)
    await loadConveyLexicons()
    expect(lexiconsLoaded()).toBe(true)
  })

  it('an explicit blob replaces previously loaded data', async () => {
    const { loadConveyVerbData, classify } = await import('../src/kinetic/verb.js')
    await loadConveyVerbData(VERB_BLOB)
    expect(classify('run')).toBe('Motion')
    await loadConveyVerbData(VERB_BLOB.replace('run\t', 'sprint\t'))
    expect(classify('run')).toBe('Unclassified')
    expect(classify('sprint')).toBe('Motion')
  })

  it('subscribers hear about each load, including one that happens before they subscribe', async () => {
    const { loadConveyVerbData } = await import('../src/kinetic/verb.js')
    const { subscribeLexicons } = await import('../src/kinetic/lexicon-state.js')
    const heard = vi.fn()
    const stop = subscribeLexicons(heard)
    await loadConveyVerbData(VERB_BLOB)
    expect(heard).toHaveBeenCalledTimes(1)
    stop()
    await loadConveyVerbData(VERB_BLOB)
    expect(heard).toHaveBeenCalledTimes(1)

    const late = vi.fn()
    const stopLate = subscribeLexicons(late)
    await Promise.resolve()
    expect(late).toHaveBeenCalledTimes(1)
    stopLate()
  })
})
