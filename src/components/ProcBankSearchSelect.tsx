'use client'
import { SearchSelect } from '@/components/SearchSelect'
import { useActiveProcBankDropdown, useAllProcBankDropdown } from '@/hooks/finance/useProcBanks'
import type { ProcBankDropdownItem } from '@/lib/api/finance/procBank'

interface Props {
  value: string
  onChange: (procBankGuid: string) => void
  disabled?: boolean
  placeholder?: string
  showAccountCode?: boolean
  // The record's own bank name, shown when its bank is in neither dropdown
  // (a blocked bank is left out of /proc-banks/dropdown entirely).
  selectedLabel?: string | null
}

// Active bank-account picker. The value is a ProcBank guid, not a generic
// Banks master row. Loads GET /proc-banks/dropdown?activeOnly=true (login
// only, unpaged) — not the paged /proc-banks list, which needs the Proc Bank
// master's permission and 403'd on Payment Console and the payment edit
// popups. SearchSelect filters the full list as you type.
export function ProcBankSearchSelect({ value, onChange, disabled, placeholder = 'Select bank', showAccountCode = false, selectedLabel }: Props) {
  const query = useActiveProcBankDropdown()
  const toOption = (b: ProcBankDropdownItem) => ({ value: b.procBankGuid, label: showAccountCode ? `${b.bankName} — ${b.accountCode}` : b.bankName })
  const options = (query.data ?? []).map(toOption)

  // A record's existing bank may no longer be Active — look it up in the
  // full dropdown (inactive included) so its name still shows.
  const selectedMissing = !!value && !query.isLoading && !options.some(o => o.value === value)
  const { data: allBanks } = useAllProcBankDropdown(selectedMissing)
  const selectedBank = selectedMissing ? allBanks?.find(b => b.procBankGuid.toLowerCase() === value.toLowerCase()) : undefined
  if (selectedBank) options.unshift(toOption(selectedBank))
  else if (selectedMissing && selectedLabel) options.unshift({ value, label: selectedLabel })

  return (
    <SearchSelect
      placeholder={placeholder}
      options={options}
      value={value}
      onChange={onChange}
      disabled={disabled}
      isLoading={query.isLoading}
    />
  )
}
