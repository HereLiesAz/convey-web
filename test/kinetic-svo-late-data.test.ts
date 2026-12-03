import { describe, expect, it } from 'vitest'
import '../src/kinetic/svo-scene.js'
import type { ConveySvoSceneElement } from '../src/kinetic/svo-scene.js'
import { loadConveyVerbData } from '../src/kinetic/verb.js'
import { loadConveyNounData } from '../src/kinetic/noun.js'

const VERB_BLOB = [
  '##SYN',
  '00000001\t6\tcatch up to and touch another that is fleeing',
  '##LEM',
  'chase\t00000001',
  '##EXC',
  '##REF',
].join('\n')
const NOUN_BLOB = ['##SYN', '00000001\t18\t1\t0\tan animal', '##LEM', 'cheetah\t00000001', 'gazelle\t00000001', '##EXC'].join('\n')

// Runs in its own file because the lexicon state is module-wide: nothing here may load data first.
describe('convey-svo-scene with lexicons that load after it connects', () => {
  it('shows the whole sentence plainly, then builds the scene by itself when the data arrives', async () => {
    const el = document.createElement('convey-svo-scene') as ConveySvoSceneElement
    el.setAttribute('sentence', 'The cheetah chased the gazelle')
    document.body.appendChild(el)

    expect(el.shadowRoot!.querySelector('.sr')!.textContent).toBe('The cheetah chased the gazelle')
    expect(el.shadowRoot!.querySelector('.subject')).toBeNull()
    expect(el.shadowRoot!.querySelector('convey-kinetic-sentence')).not.toBeNull()

    await loadConveyVerbData(VERB_BLOB)
    await loadConveyNounData(NOUN_BLOB)

    expect(el.shadowRoot!.querySelector('.subject')!.getAttribute('text')).toBe('cheetah')
    expect(el.shadowRoot!.querySelector('.object')!.getAttribute('text')).toBe('gazelle')
    expect(el.shadowRoot!.querySelector('convey-kinetic-sentence')).toBeNull()
  })
})
