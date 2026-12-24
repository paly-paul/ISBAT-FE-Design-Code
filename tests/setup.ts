import '@testing-library/jest-dom/vitest'
import { afterEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'

// jsdom has no layout: stub the browser APIs the app's components call.
Element.prototype.scrollIntoView = vi.fn()
if (!window.matchMedia) {
  window.matchMedia = (query: string) => ({
    matches: false, media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  }) as MediaQueryList
}
if (!('ResizeObserver' in window)) {
  ;(window as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
}
if (!('IntersectionObserver' in window)) {
  ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {} unobserve() {} disconnect() {} takeRecords() { return [] }
  }
}
if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:mock'
if (!URL.revokeObjectURL) URL.revokeObjectURL = () => {}

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})

// The "How this page works" link in page headers reads the current address, but
// page tests stub next/navigation with only what the page itself uses. It isn't
// what they test, so it renders nothing here.
vi.mock('@/components/HelpPanel', async importOriginal => ({
  ...(await importOriginal<typeof import('@/components/HelpPanel')>()),
  PageHelpButton: () => null,
}))
