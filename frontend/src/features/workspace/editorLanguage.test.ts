import { describe, it, expect } from 'vitest'
import { languageForPath } from './editorLanguage'

describe('languageForPath', () => {
  it('maps common extensions to their Monaco language id', () => {
    expect(languageForPath('/repo/src/index.ts')).toBe('typescript')
    expect(languageForPath('/repo/src/App.tsx')).toBe('typescript')
    expect(languageForPath('/repo/src/main.go')).toBe('go')
    expect(languageForPath('/repo/package.json')).toBe('json')
    expect(languageForPath('/repo/README.md')).toBe('markdown')
    expect(languageForPath('/repo/styles.css')).toBe('css')
  })

  it('is case-insensitive on the extension', () => {
    expect(languageForPath('/repo/Main.GO')).toBe('go')
  })

  it('falls back to plaintext for an unrecognized extension', () => {
    expect(languageForPath('/repo/notes.xyz')).toBe('plaintext')
  })

  it('falls back to plaintext for an extension-less file', () => {
    expect(languageForPath('/repo/LICENSE')).toBe('plaintext')
  })

  it('treats a dotfile (dot at index 0) as extension-less, not as an extension', () => {
    expect(languageForPath('/repo/.gitignore')).toBe('plaintext')
  })

  it('recognizes a bare "Dockerfile" by name', () => {
    expect(languageForPath('/repo/Dockerfile')).toBe('dockerfile')
  })

  it('uses only the last path segment, not the whole path', () => {
    expect(languageForPath('/repo/src/nested/dir.with.dots/index.ts')).toBe('typescript')
  })
})
