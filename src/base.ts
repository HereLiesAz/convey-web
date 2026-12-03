/**
 * The base class every convey-web custom element extends.
 *
 * `class X extends HTMLElement` is evaluated when a module is imported, and `HTMLElement` does
 * not exist on a server, so a bare `extends HTMLElement` makes importing the package from a
 * Next/Nuxt/SvelteKit server module throw `ReferenceError`. This resolves to the real
 * `HTMLElement` in a browser and to an inert stand-in elsewhere; the stand-in is never
 * instantiated, because every `customElements.define` call is guarded by
 * `typeof customElements !== 'undefined'`.
 */
export const ConveyElementBase: typeof HTMLElement =
  typeof HTMLElement === 'undefined' ? (class {} as unknown as typeof HTMLElement) : HTMLElement
