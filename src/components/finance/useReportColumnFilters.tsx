'use client'
import { useState } from 'react'
import { GuidColumnFilter } from '@/components/GuidColumnFilter'
import { useCurrencyDropdownOptions } from '@/hooks/finance/useCurrencies'
import { useFinanceEnum } from '@/hooks/finance/useFinanceEnum'
import { REPORT_PAYMODE_LABEL, REPORT_SOURCE_LABEL, reportChipValue } from '@/lib/reportFormat'

type ColumnKey = 'sources' | 'payTypes' | 'currencyGuids'

// The same fields on every report's preview query and export body; a report
// only shows the headers it supports.
export interface ReportColumnFilters {
  sources?: number[]
  payTypes?: number[]
  currencyGuids?: string[]
}

const LABEL: Record<ColumnKey, string> = { sources: 'Source', payTypes: 'Paymode', currencyGuids: 'Currency' }

// Column header filters of the finance reports (Transaction, Discount,
// Outstanding). Each list loads the first time its filter opens. `onChange`
// gets the filters in the API's own shape, to merge into the saved report
// filters so later pages and the export use them too.
export function useReportColumnFilters(
  sourceEnum: 'transaction-report-sources' | 'discount-report-sources',
  onChange: (filters: ReportColumnFilters) => void,
) {
  const [values, setValues] = useState<Record<ColumnKey, string[]>>({ sources: [], payTypes: [], currencyGuids: [] })
  const [openKey, setOpenKey] = useState<ColumnKey | null>(null)

  const sourcesQuery = useFinanceEnum(sourceEnum, openKey === 'sources')
  const payTypesQuery = useFinanceEnum('payment-types', openKey === 'payTypes')
  const currenciesQuery = useCurrencyDropdownOptions(openKey === 'currencyGuids')

  const options: Record<ColumnKey, { value: string; label: string }[]> = {
    sources: (sourcesQuery.data ?? []).map(s => ({ value: String(s.value), label: REPORT_SOURCE_LABEL[s.value] ?? s.name })),
    payTypes: (payTypesQuery.data ?? []).map(t => ({ value: String(t.value), label: REPORT_PAYMODE_LABEL[t.value] ?? t.name })),
    currencyGuids: (currenciesQuery.data ?? []).map(c => ({ value: c.currencyGuid, label: c.currencyCode })),
  }
  const loading: Record<ColumnKey, boolean> = {
    sources: sourcesQuery.isLoading, payTypes: payTypesQuery.isLoading, currencyGuids: currenciesQuery.isLoading,
  }

  function toFilters(v: Record<ColumnKey, string[]>): ReportColumnFilters {
    return {
      sources: v.sources.length ? v.sources.map(Number).sort() : undefined,
      payTypes: v.payTypes.length ? v.payTypes.map(Number).sort() : undefined,
      currencyGuids: v.currencyGuids.length ? v.currencyGuids : undefined,
    }
  }

  function apply(next: Record<ColumnKey, string[]>) {
    setOpenKey(null)
    setValues(next)
    onChange(toFilters(next))
  }

  function header(key: ColumnKey) {
    return (
      <GuidColumnFilter
        label={LABEL[key]}
        options={options[key]}
        isLoading={loading[key]}
        isOpen={openKey === key}
        activeFilter={values[key]}
        onToggle={e => { e.stopPropagation(); setOpenKey(o => (o === key ? null : key)) }}
        onSelect={vals => apply({ ...values, [key]: vals })}
        onClear={() => apply({ ...values, [key]: [] })}
        onClose={() => setOpenKey(null)}
      />
    )
  }

  const activeKeys = (Object.keys(values) as ColumnKey[]).filter(k => values[k].length > 0)

  return {
    filters: toFilters(values),
    isActive: activeKeys.length > 0,
    clear: () => apply({ sources: [], payTypes: [], currencyGuids: [] }),
    // For the page's Reset, which drops the report too: no onChange.
    reset: () => { setOpenKey(null); setValues({ sources: [], payTypes: [], currencyGuids: [] }) },
    chips: activeKeys.map(k => ({ label: LABEL[k], value: reportChipValue(options[k], values[k], 'selected') })),
    header,
  }
}
