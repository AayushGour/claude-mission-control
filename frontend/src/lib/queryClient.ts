/**
 * Single shared TanStack Query client (Decision D6, project-context.md:
 * TanStack Query owns backend-derived data). Backend push events
 * (`session:changed`/`session:ended`/`session:discovered`) drive
 * `invalidateQueries` per query hook (see `queries/`) rather than polling,
 * so a conservative `staleTime` here just avoids a redundant extra fetch
 * immediately after mount — it is not the primary freshness mechanism.
 *
 * Single instance, imported everywhere a `QueryClientProvider` is needed
 * (coding-standards.md "config in one place" — no second client created
 * ad hoc in a component or test helper).
 */
import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
})
