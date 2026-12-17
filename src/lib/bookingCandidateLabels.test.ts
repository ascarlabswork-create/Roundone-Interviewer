import { describe, expect, it } from 'vitest'
import { interviewSkillsLabel, targetRoleLabel } from './bookingCandidateLabels.ts'

describe('booking candidate labels', () => {
  it('shows the saved target role and hides a blank role', () => {
    expect(targetRoleLabel('Backend Developer')).toBe('Target role: Backend Developer')
    expect(targetRoleLabel('  ')).toBeNull()
    expect(targetRoleLabel(null)).toBeNull()
  })

  it('shows only the skills saved for that booking', () => {
    expect(interviewSkillsLabel(['Python', 'SQL'])).toBe('Interview skills: Python, SQL')
    expect(interviewSkillsLabel([])).toBeNull()
  })
})
