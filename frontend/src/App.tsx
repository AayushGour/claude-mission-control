import './App.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/queryClient'
import { Dashboard } from './features/dashboard'

// Real home screen (design.md §3, T14) — replaces the placeholder shell
// left by T6's fix pass. TanStack Query (Decision D6) is provided once
// here, at the app root, via the single shared `queryClient`.
function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Dashboard />
    </QueryClientProvider>
  )
}

export default App
