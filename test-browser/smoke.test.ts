import { it, expect } from 'vitest'
it('runs in a real engine', () => {
  const d = document.createElement('div'); d.style.width='10px'; document.body.append(d)
  expect(d.getBoundingClientRect().width).toBe(10)
})
