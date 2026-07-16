import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { MetadataBar } from './MetadataBar'
import { getGitDiffStat } from '../../lib/ipc'
import type { SessionDTO } from '../../lib/ipc'

vi.mock('../../lib/ipc', () => ({
  getGitDiffStat: vi.fn(),
}))

const baseSession: SessionDTO = {
  id: 'sess-1',
  title: 'Refactor auth middleware',
  folderPath: '/Users/dev/cmc-backend',
  repo: 'cmc-backend',
  profile: 'work',
  launchTime: Date.now() - 42 * 60_000,
  status: 'running',
  contextCurrent: 82_400,
  contextMax: 128_000,
  branch: 'main',
  notificationState: '',
}

describe('MetadataBar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getGitDiffStat).mockResolvedValue({ added: 0, removed: 0 })
  })

  afterEach(() => {
    cleanup()
  })

  it('renders the branch chip', () => {
    render(<MetadataBar session={baseSession} />)
    expect(screen.getByTestId('workspace-branch-chip')).toHaveTextContent('main')
  })

  it('shows an em dash for branch when the folder is not a git repo', () => {
    render(<MetadataBar session={{ ...baseSession, branch: '' }} />)
    expect(screen.getByTestId('workspace-branch-chip')).toHaveTextContent('—')
  })

  it('renders the profile chip', () => {
    render(<MetadataBar session={baseSession} />)
    expect(screen.getByTestId('workspace-profile-chip')).toHaveTextContent('work')
  })

  it('renders the shared context bar with the same thresholds as the card', () => {
    render(<MetadataBar session={baseSession} />)
    expect(screen.getByTestId('context-bar')).toBeInTheDocument()
  })

  it('renders the duration', () => {
    render(<MetadataBar session={baseSession} />)
    expect(screen.getByTestId('workspace-duration')).toHaveTextContent('Started')
  })

  it('fetches and renders the diff-stat once loaded', async () => {
    vi.mocked(getGitDiffStat).mockResolvedValue({ added: 12, removed: 4 })
    render(<MetadataBar session={baseSession} />)

    await waitFor(() => expect(screen.getByTestId('workspace-diffstat')).toHaveTextContent('+12'))
    expect(screen.getByTestId('workspace-diffstat')).toHaveTextContent('-4')
    expect(getGitDiffStat).toHaveBeenCalledWith('/Users/dev/cmc-backend')
  })

  it('shows an em dash when there is no diff (or not a repo)', async () => {
    vi.mocked(getGitDiffStat).mockResolvedValue({ added: 0, removed: 0 })
    render(<MetadataBar session={baseSession} />)

    await waitFor(() => expect(getGitDiffStat).toHaveBeenCalled())
    expect(screen.getByTestId('workspace-diffstat')).toHaveTextContent('—')
  })

  it('degrades to an em dash (not an error) when the diff-stat call rejects', async () => {
    vi.mocked(getGitDiffStat).mockRejectedValue(new Error('boom'))
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<MetadataBar session={baseSession} />)

    await waitFor(() => expect(getGitDiffStat).toHaveBeenCalled())
    expect(screen.getByTestId('workspace-diffstat')).toHaveTextContent('—')
    errorSpy.mockRestore()
  })
})
