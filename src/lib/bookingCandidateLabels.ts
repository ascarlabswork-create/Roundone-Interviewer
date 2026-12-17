export function targetRoleLabel(targetRole: string | null | undefined) {
  const value = targetRole?.trim() ?? ''
  return value ? `Target role: ${value}` : null
}

export function interviewSkillsLabel(skills: readonly string[]) {
  const listed = skills.map((skill) => skill.trim()).filter(Boolean)
  return listed.length > 0 ? `Interview skills: ${listed.join(', ')}` : null
}
