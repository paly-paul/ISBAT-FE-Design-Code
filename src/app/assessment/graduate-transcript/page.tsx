'use client'

import { useMemo } from 'react'
import { useIntakesDropdown, useCurrentAcademicIntake } from '@/hooks/academic/useIntakes'
import { useProgramDropdown } from '@/hooks/academic/useProgramMaster'
import { TranscriptGenerator } from './_components/TranscriptGenerator'

// Graduate Transcript (graduate-transcript-page.md) — every intake and
// individual programme (program-master/dropdown -> programGuid).
// The HEC/HECHS-only version is /assessment/hec-graduate-transcript.
export default function GraduateTranscriptPage() {
  const { data: intakes = [], isLoading: intakesLoading } = useIntakesDropdown()
  const { data: currentIntake } = useCurrentAcademicIntake()
  const { data: programs = [], isLoading: programsLoading } = useProgramDropdown()
  const defaultIntakeGuid = currentIntake?.intakeGuid ?? intakes.find(i => i.currentIntake)?.intakeGuid
  const programOptions = useMemo(
    () => programs.map(p => ({ value: p.programGuid, label: `${p.programCode} · ${p.programName}` })),
    [programs],
  )

  return (
    <TranscriptGenerator
      title="Graduate Transcript"
      subtitle="Bulk-generate official, QR-verifiable graduate transcript certificates."
      intakeOptions={intakes.map(i => ({ value: i.intakeGuid, label: i.description ? `${i.description} (${i.intakeCode})` : String(i.intakeCode) }))}
      intakesLoading={intakesLoading}
      programOptions={programOptions}
      programsLoading={programsLoading}
      defaultIntakeGuid={defaultIntakeGuid}
    />
  )
}
