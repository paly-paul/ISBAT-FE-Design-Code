'use client'
import { useQuery } from '@tanstack/react-query'
import { SearchSelect } from '@/components/SearchSelect'
import { FieldError } from '@/components/FieldError'
import { optionsLoadError } from '@/lib/loadError'
import { getLedgerDropdown } from '@/lib/api/finance/ledger'

interface Props {
  value: string
  onChange: (ledgerGuid: string) => void
  // Ledgers already on the form, so a saved pick still shows its name while
  // the list loads.
  fallbackOptions?: { value: string; label: string }[]
}

// Ledger picker on GET /finance/ledgers/dropdown (login only, unpaged), not
// the paged GET /ledgers, which needs the Ledger master's permission and
// 403'd for academic users. Every instance shares one cached query, so a form
// with many fee rows makes the request once; SearchSelect filters the full
// list as you type.
export function LedgerSearchSelect({ value, onChange, fallbackOptions = [] }: Props) {
  const query = useQuery({ queryKey: ['finance', 'ledgers', 'dropdown'], queryFn: () => getLedgerDropdown() })
  const loaded = (query.data ?? []).map(l => ({ value: l.ledgerGuid, label: l.ledgerName }))
  const loadedGuids = new Set(loaded.map(o => o.value))

  return (
    <div style={{ minWidth: 0 }}>
      <SearchSelect
        placeholder="— Select Ledger —"
        options={[...loaded, ...fallbackOptions.filter(o => !loadedGuids.has(o.value))]}
        value={value}
        onChange={onChange}
        isLoading={query.isLoading}
      />
      <FieldError msg={optionsLoadError('ledgers', query.isError, query.error)} />
    </div>
  )
}
