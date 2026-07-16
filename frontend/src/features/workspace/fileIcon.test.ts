import { describe, it, expect } from 'vitest'
import { getFileIconKind } from './fileIcon'

describe('getFileIconKind', () => {
  it('returns folder for any directory regardless of name', () => {
    expect(getFileIconKind('src', true)).toBe('folder')
    expect(getFileIconKind('main.go', true)).toBe('folder')
  })

  it('maps common code extensions to code', () => {
    for (const name of ['index.ts', 'App.tsx', 'main.go', 'script.py', 'server.rb']) {
      expect(getFileIconKind(name, false)).toBe('code')
    }
  })

  it('maps data/config extensions to data', () => {
    expect(getFileIconKind('package.json', false)).toBe('data')
    expect(getFileIconKind('config.yaml', false)).toBe('data')
    expect(getFileIconKind('config.yml', false)).toBe('data')
  })

  it('maps text extensions to text', () => {
    expect(getFileIconKind('README.md', false)).toBe('text')
    expect(getFileIconKind('notes.txt', false)).toBe('text')
  })

  it('maps image extensions to image', () => {
    expect(getFileIconKind('logo.svg', false)).toBe('image')
    expect(getFileIconKind('photo.png', false)).toBe('image')
  })

  it('maps archive extensions to archive', () => {
    expect(getFileIconKind('bundle.zip', false)).toBe('archive')
  })

  it('falls back to generic for unrecognized extensions', () => {
    expect(getFileIconKind('binary.exe', false)).toBe('generic')
    expect(getFileIconKind('noextension', false)).toBe('generic')
  })

  it('is case-insensitive on the extension', () => {
    expect(getFileIconKind('Main.GO', false)).toBe('code')
  })

  it('treats a dotfile like .gitignore as its own extension lookup, not empty', () => {
    // ".gitignore" -> extension "gitignore", unrecognized -> generic (not
    // crashing, not mis-parsed as a file with no extension at all).
    expect(getFileIconKind('.gitignore', false)).toBe('generic')
  })
})
