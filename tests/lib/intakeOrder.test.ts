// Intake order, used by the intake filters (Student Master, part 1).
import { describe, expect, it } from 'vitest'
import { compareIntakeLabels } from '@/lib/intakeOrder'

describe('compareIntakeLabels', () => {
  it('orders by code when both have one', () => {
    expect(compareIntakeLabels('A', 'B', 20272, 20271)).toBeGreaterThan(0)
  })
  it('otherwise orders by year, then Spring, Summer, Fall, Winter', () => {
    const labels = ['Winter 2026', 'Spring 2027', 'Fall 2026', 'Summer 2026', 'Spring 2026']
    expect(labels.sort((a, b) => compareIntakeLabels(a, b))).toEqual(['Spring 2026', 'Summer 2026', 'Fall 2026', 'Winter 2026', 'Spring 2027'])
  })
})
