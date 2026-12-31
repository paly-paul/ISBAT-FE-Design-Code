'use client'
import { Fragment, useRef, useState } from 'react'
import { ScrollTable } from '@/components/ScrollTable'
import { useImportOutline, usePreviewOutlineImport } from '@/hooks/academic/useCourseUnits'
import { AuthError } from '@/lib/api/client'
import type { CourseUnitOutline } from '@/lib/api/academic/courseUnit'
import type { OutlineImportStatus } from '@/lib/api/academic/courseUnitOutlines'

// Import Excel on the Course Outline step (post-courseunit-outline-import.md):
// pick a file → preview what changes (nothing saved) → Confirm sends the same
// file again. Rendered only while open, so it always starts empty.

const STATUS: Record<OutlineImportStatus, { label: string; badge: string }> = {
  0: { label: 'Unchanged', badge: 'badge-grey' },
  1: { label: 'Added', badge: 'badge-green' },
  2: { label: 'Updated', badge: 'badge-amber' },
  3: { label: 'Moved', badge: 'badge-blue' },
}

function errorLines(error: Error): string[] {
  if (error instanceof AuthError && error.errors?.length) return error.errors
  return [error.message || 'Something went wrong. Please try again.']
}

function Was({ value }: { value: string | number }) {
  return <div style={{ fontSize: 11.5, color: 'var(--g500)' }}>was {value}</div>
}

interface Props {
  courseUnitGuid: string
  onClose: () => void
  onImported: (outlines: CourseUnitOutline[]) => void
}

export function CourseOutlineImportModal({ courseUnitGuid, onClose, onImported }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const previewMut = usePreviewOutlineImport()
  const importMut = useImportOutline()

  const preview = previewMut.data
  const busy = previewMut.isPending || importMut.isPending
  const error = importMut.error ?? previewMut.error

  function pickFile(next: File | undefined) {
    if (!next) return
    setFile(next)
    importMut.reset()
    previewMut.mutate({ courseUnitGuid, file: next })
  }

  function handleConfirm() {
    if (!file || !preview?.canImport) return
    importMut.mutate({ courseUnitGuid, file }, { onSuccess: onImported })
  }

  return (
    <div className="modal-overlay open" id="cu-outline-import-modal">
      <div className="modal modal-80 modal-flex">
        <div className="modal-hdr modal-hdr-blue">
          <div className="modal-title"><i className="lni lni-upload"></i> Import Course Outline</div>
          <button className="modal-close" onClick={onClose} disabled={importMut.isPending} aria-label="Close"><i className="lni lni-close"></i></button>
        </div>

        <div className="modal-scroll">
          <div className="flex items-center gap-3 flex-wrap">
            <button type="button" className="btn btn-neu" onClick={() => inputRef.current?.click()} disabled={busy}>
              <i className="lni lni-upload"></i> {file ? 'Replace file' : 'Choose file'}
            </button>
            {/* Cleared on click so picking the same file again still fires onChange. */}
            <input ref={inputRef} type="file" accept=".xlsx,.xls" className="hidden" aria-label="Outline Excel file" onClick={e => { e.currentTarget.value = '' }} onChange={e => pickFile(e.target.files?.[0])} />
            <span className="text-sm text-g500">{file ? file.name : '.xlsx or .xls · max 5 MB'}</span>
            {previewMut.isPending && <span className="text-sm text-g500"><i className="lni lni-spinner-arrow spin" aria-hidden="true"></i> Checking the file…</span>}
          </div>
          <p className="text-sm text-g500" style={{ margin: '10px 0 0' }}>
            The import adds and updates topics. It never deletes any. Download a fresh template before each import.
          </p>

          {error && (
            <div className="danger-box flex-col mt-4 text-sm" role="alert">
              {errorLines(error).map((line, i) => <div key={i} style={{ whiteSpace: 'pre-line' }}>{line}</div>)}
            </div>
          )}

          {preview && (
            <>
              {preview.errors.length === 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  <span className="badge badge-green">{preview.addedCount} added</span>
                  <span className="badge badge-amber">{preview.updatedCount} updated</span>
                  <span className="badge badge-blue">{preview.movedCount} moved</span>
                  <span className="badge badge-grey">{preview.unchangedCount} unchanged</span>
                </div>
              )}

              {preview.errors.length > 0 && (
                <div className="danger-box flex-col mt-4 text-sm" role="alert">
                  <strong>Nothing can be imported until these are fixed:</strong>
                  {preview.errors.map((e, i) => <div key={i}>{e.rowNumber != null ? `Row ${e.rowNumber}: ` : ''}{e.message}</div>)}
                </div>
              )}

              {preview.chapters.length > 0 && (
                <div className="mt-4">
                  <ScrollTable className="no-sticky-col">
                    <table>
                      <thead>
                        <tr><th>Study Sequence</th><th>Topic Code</th><th>Topic</th><th>No of Classes</th><th>Status</th></tr>
                      </thead>
                      <tbody>
                        {preview.chapters.map(ch => (
                          <Fragment key={ch.chapter}>
                            <tr style={{ background: 'var(--g100)' }}>
                              <td colSpan={5}>
                                <strong>Chapter {ch.chapter}: {ch.chapterName}</strong>
                                {ch.isNew && <span className="badge badge-green" style={{ marginLeft: 8 }}>New</span>}
                                {ch.previousChapterName != null && ch.previousChapterName !== ch.chapterName && <Was value={ch.previousChapterName} />}
                              </td>
                            </tr>
                            {ch.topics.map((t, i) => (
                              <tr key={t.topicCode ?? `new-${i}`}>
                                {/* The number can change on a topic that is otherwise Unchanged. */}
                                <td>
                                  {t.studySequence}
                                  {t.previousStudySequence != null && t.previousStudySequence !== t.studySequence && <Was value={t.previousStudySequence} />}
                                </td>
                                <td className="font-mono">{t.topicCode ?? '—'}</td>
                                <td style={{ whiteSpace: 'pre-line' }}>
                                  {t.description}
                                  {t.status !== 0 && t.previousDescription != null && t.previousDescription !== t.description && <Was value={t.previousDescription} />}
                                </td>
                                <td>
                                  {t.taughtBy}
                                  {t.previousTaughtBy != null && t.previousTaughtBy !== t.taughtBy && <Was value={t.previousTaughtBy} />}
                                </td>
                                <td>
                                  <span className={`badge ${STATUS[t.status].badge}`}>{STATUS[t.status].label}</span>
                                  {t.previousChapter != null && t.previousChapter !== ch.chapter && <Was value={`in chapter ${t.previousChapter}`} />}
                                </td>
                              </tr>
                            ))}
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </ScrollTable>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-neu" onClick={onClose} disabled={importMut.isPending}>Cancel</button>
          <span className="flex-1"></span>
          <button className="btn btn-primary" onClick={handleConfirm} disabled={!preview?.canImport || busy}>
            <i className="lni lni-checkmark"></i> {importMut.isPending ? 'Importing…' : 'Confirm Import'}
          </button>
        </div>
      </div>
    </div>
  )
}
