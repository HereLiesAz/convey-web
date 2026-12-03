// Type-level tests for src/act.ts, checked by `npm run typecheck` and `npm run build` (tsconfig.types.json), not
// run by Vitest. Each `@ts-expect-error` fails the typecheck if the line beneath it compiles,
// so these prove the invariants are compile errors, not merely runtime throws.
import { ConveyAct, ConveyActGate, ConveyPlace, type ConveyActWeight } from '../../src/act.js'

const restore = ConveyAct.create({ id: 'message.restore', subject: 'message.41', into: 'inbox' })
const recolour = ConveyAct.alter({ id: 'message.recolour', subject: 'message.41', property: 'colour', target: 'row' })
const send = ConveyAct.send({ id: 'message.send', subject: 'message.41', to: 'recipient' })

// A destroy with an inverse that brings the subject back compiles.
export const remove = ConveyAct.destroy({ id: 'message.delete', subject: 'message.41', target: 'inbox', inverse: restore })
export const unalter = ConveyAct.destroy({ id: 'colour.clear', subject: 'message.41', target: 'row', inverse: recolour })

// @ts-expect-error A destroy without an inverse is a compile error (reversibility.inverse).
ConveyAct.destroy({ id: 'message.delete', subject: 'message.41', target: 'inbox' })

// @ts-expect-error The inverse must be a create or an alter, not a send.
ConveyAct.destroy({ id: 'message.delete', subject: 'message.41', target: 'inbox', inverse: send })

// @ts-expect-error A null inverse is not an inverse; that is what destroyIrreversibly says.
ConveyAct.destroy({ id: 'message.delete', subject: 'message.41', target: 'inbox', inverse: null })

// The named opt-out takes no inverse at all.
export const finalise = ConveyAct.destroyIrreversibly({ id: 'submission.finalise', subject: 'submission.7', target: 'authority' })
// @ts-expect-error destroyIrreversibly has no inverse parameter.
ConveyAct.destroyIrreversibly({ id: 'submission.finalise', subject: 'submission.7', target: 'authority', inverse: restore })

// A create's inverse must be a destroy.
export const undoable = ConveyAct.create({ id: 'm.create', subject: 'message.41', into: 'inbox', inverse: remove })
// @ts-expect-error A create cannot be undone by an alter.
ConveyAct.create({ id: 'm.create', subject: 'message.41', into: 'inbox', inverse: recolour })

// There is no public constructor, and an object of the same shape is not an act.
// @ts-expect-error The constructor is private.
new ConveyAct('x', { kind: 'reveal', target: 'y' }, 'detail', { id: 'x' }, null)
// @ts-expect-error A look-alike object literal is not a ConveyAct (it has no private brand).
ConveyAct.destroy({ id: 'd', subject: 's', target: 't', inverse: { id: 'c', consequence: { kind: 'create', subject: 's', into: 'i', target: 'i' } } })

// A gate needs an address; enter needs a place.
// @ts-expect-error ConveyActGate takes (id, livesAt, condition).
new ConveyActGate('recipient.chosen', () => true)
// @ts-expect-error enter takes a ConveyPlace, not a string.
ConveyAct.enter({ id: 'open', place: 'detail' })
export const open = ConveyAct.enter({ id: 'open', place: ConveyPlace.from('detail', 'row.41') })

// Derivations are typed: the consequence narrows by factory, weight is canon's inertia.
export const subject: string = remove.consequence.subject
export const weight: ConveyActWeight = remove.weight
// @ts-expect-error A reveal's consequence has no subject.
export const none = ConveyAct.reveal({ id: 'more', target: 'list' }).consequence.subject
// @ts-expect-error Emphasis is one of the five levels.
ConveyAct.send({ id: 's', subject: 's', to: 't', emphasis: 'hero' })
