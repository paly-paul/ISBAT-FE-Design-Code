import { apiGetBlob, apiPostForm, apiPut } from '../client'
import { writeWorkbook } from '@/lib/xlsx'
import { CourseUnitOutline, getCourseUnitDetailsByGuid } from './courseUnit'

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'

// See put-courseunit-outlines-by-courseunit.md — courseUnitOutlineGuid/
// courseUnitTopicGuid are the diff key: null (or a guid that doesn't match
// an existing row) creates a new chapter/topic, a matching guid updates it
// in place. Whatever's NOT included in the request is soft-deleted, so this
// always has to carry the full desired state, not just what changed.
export interface UpsertCourseUnitOutlineTopicInput {
  courseUnitTopicGuid: string | null
  courseUnitTopicDetails: string
  studySequence: number
  // Backend confirmed this is a plain 1-15 number now, not a real
  // employeeGuid — was a lookup into the employee list before; the UI's own
  // Taught By dropdown is a flat 1-15 list rather than calling useEmployees.
  // Key name is a best-effort guess (matches the local Topic.taughtBy field
  // name) — flag for confirmation if the real wire key differs.
  taughtBy: number
}

export interface UpsertCourseUnitOutlineInput {
  courseUnitOutlineGuid: string | null
  chapter: number
  chapterName: string
  topics: UpsertCourseUnitOutlineTopicInput[]
}

// PUT /api/v1/academic/courseunit-outlines/by-courseunit/{courseUnitGuid} —
// now the only way to write a course unit's chapters/topics. POST
// /courseunits and PUT /courseunits/:guid both explicitly exclude Outlines
// from their own payloads (see post-courseunit.md / put-courseunit.md) —
// createCourseUnit/updateCourseUnit in courseUnit.ts call this right after,
// using the course unit's real guid.
//
// Body is a raw JSON array, not wrapped in an object — apiPut just
// JSON.stringifies whatever's passed as the body, so passing the array
// directly is correct here (no extra wrapping needed).
export function upsertCourseUnitOutlines(courseUnitGuid: string, outlines: UpsertCourseUnitOutlineInput[]): Promise<CourseUnitOutline[]> {
  if (MOCK_AUTH) {
    return Promise.resolve(outlines.map((o, oi) => ({
      courseUnitOutlineGuid: o.courseUnitOutlineGuid ?? `${courseUnitGuid}-${oi}`,
      courseUnitGuid,
      chapter: o.chapter,
      chapterName: o.chapterName,
      topics: o.topics.map((t, ti) => ({
        courseUnitTopicGuid: t.courseUnitTopicGuid ?? `${courseUnitGuid}-${oi}-${ti}`,
        courseUnitTopicCode: `MOCK_${oi + 1}_${ti + 1}`,
        courseUnitTopicDetails: t.courseUnitTopicDetails,
        studySequence: t.studySequence,
        taughtBy: t.taughtBy,
      })),
    })))
  }
  return apiPut<CourseUnitOutline[]>(`/api/v1/academic/courseunit-outlines/by-courseunit/${courseUnitGuid}`, outlines)
}

// ── Excel import ────────────────────────────────────────────────────────────
// get-courseunit-outline-import-template.md, post-courseunit-outline-import.md.
// The import only adds and updates topics; it never deletes.

// 0 Unchanged, 1 Added, 2 Updated, 3 Moved
export type OutlineImportStatus = 0 | 1 | 2 | 3

export interface OutlineImportTopic {
  topicCode: string | null   // null for a new topic
  status: OutlineImportStatus
  description: string
  previousDescription: string | null
  taughtBy: number
  previousTaughtBy: number | null
  studySequence: number
  previousStudySequence: number | null
  previousChapter: number | null
}

export interface OutlineImportChapter {
  chapter: number
  chapterName: string
  previousChapterName: string | null
  isNew: boolean
  topics: OutlineImportTopic[]
}

export interface OutlineImportPreview {
  courseUnitGuid: string
  courseUnitCode: string
  courseUnitName: string
  canImport: boolean
  addedCount: number
  updatedCount: number
  movedCount: number
  unchangedCount: number
  errors: { rowNumber: number | null; message: string }[]
  chapters: OutlineImportChapter[]
}

const importPath = (courseUnitGuid: string) => `/api/v1/academic/courseunit-outlines/by-courseunit/${courseUnitGuid}/import`

function fileForm(file: File): FormData {
  const formData = new FormData()
  formData.append('file', file)
  return formData
}

// The file itself, already filled with the saved outline.
export async function downloadOutlineTemplate(courseUnitGuid: string): Promise<{ blob: Blob; filename: string | null }> {
  if (MOCK_AUTH) {
    const { courseUnit, outlines } = await getCourseUnitDetailsByGuid(courseUnitGuid)
    const rows = outlines.flatMap(o => o.topics.map(t => [t.courseUnitTopicCode, o.chapter, o.chapterName, t.courseUnitTopicDetails, t.taughtBy, t.studySequence]))
    return {
      blob: writeWorkbook('Outline', [['SLNO', 'ID', 'CHAPTER', 'CHAPTERNAME', 'DESCRIPTION', 'CLASSCOUNT', 'STUDYSEQ'], ...rows.map((r, i) => [i + 1, ...r])]),
      filename: `${courseUnit.courseUnitCode}_outline.xlsx`,
    }
  }
  return apiGetBlob(`${importPath(courseUnitGuid)}-template`)
}

// Saves nothing. Row errors come back as 200 with canImport = false. The mock
// doesn't read the file: it returns the saved outline as unchanged.
export async function previewOutlineImport(courseUnitGuid: string, file: File): Promise<OutlineImportPreview> {
  if (MOCK_AUTH) {
    const { courseUnit, outlines } = await getCourseUnitDetailsByGuid(courseUnitGuid)
    return {
      courseUnitGuid, courseUnitCode: courseUnit.courseUnitCode, courseUnitName: courseUnit.courseUnitName,
      canImport: true, addedCount: 0, updatedCount: 0, movedCount: 0,
      unchangedCount: outlines.reduce((n, o) => n + o.topics.length, 0),
      errors: [],
      chapters: outlines.map(o => ({
        chapter: o.chapter, chapterName: o.chapterName, previousChapterName: null, isNew: false,
        topics: o.topics.map(t => ({
          topicCode: t.courseUnitTopicCode, status: 0 as const,
          description: t.courseUnitTopicDetails, previousDescription: null,
          taughtBy: t.taughtBy, previousTaughtBy: null,
          studySequence: t.studySequence, previousStudySequence: t.studySequence, previousChapter: null,
        })),
      })),
    }
  }
  return apiPostForm<OutlineImportPreview>(`${importPath(courseUnitGuid)}?preview=true`, fileForm(file))
}

// The same file again, this time saved. Returns the saved outline.
export async function importOutline(courseUnitGuid: string, file: File): Promise<CourseUnitOutline[]> {
  if (MOCK_AUTH) return (await getCourseUnitDetailsByGuid(courseUnitGuid)).outlines
  return apiPostForm<CourseUnitOutline[]>(importPath(courseUnitGuid), fileForm(file))
}
