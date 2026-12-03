import { apiDelete, apiGet, apiPost, apiPostWithMessage, apiPut, AuthError } from '../client'

// Exit Survey Master (pages/students/exit-survey-master-admin-page.md,
// api/academic-service/students/exit-survey-master/*.md, 2026-12-03) — maintains
// the current active academic intake's exit survey header and its questions,
// consumed by the student portal's exit survey page.

const MOCK_AUTH = process.env.NEXT_PUBLIC_AUTH_MOCK === 'true'
const BASE = '/api/v1/students/exit-survey-master'

export interface ExitSurveyQuestion {
  questionGuid: string
  questionText: string
  questionType: number
  sectionNumber: number
  hasStudentAnswers: boolean
}

export interface ExitSurvey {
  exitSurveyGuid: string
  description: string
  intakeGuid: string | null
  hasQuestions: boolean
  questions: ExitSurveyQuestion[]
}

export interface SaveExitSurveyInput {
  description: string
}

export interface ExitSurveyQuestionInput {
  questionText: string
  questionType: number
}

export interface ExitSurveyQuestionTypeOption {
  code: string
  value: number
  sectionGroup: string
  kind: string
  label: string
}

const SECTION_GROUPS = {
  1: 'Section 1 — Admission Process',
  2: 'Section 2 — Starting of Programme',
  3: 'Section 3 — Academic Delivery',
  4: 'Section 4 — Course Contents',
  5: 'Section 5 — Student Assessment',
  6: 'Section 6 — Learning Resources',
  7: 'Section 7 — Attainment of Learning Outcomes',
  8: 'Section 8 — Overall Satisfaction',
  9: 'Section 9 — Future Plans',
} as const

export const EXIT_SURVEY_SECTION_TITLES: Record<number, string> = {
  ...SECTION_GROUPS,
  10: 'Section 10 — Future Plans',
  11: 'Section 11 — Future Plans',
  12: 'Section 12 — Future Plans',
  13: 'Section 13 — Future Plans',
  92: 'Section 92 — Sub-questions of 9.2',
  93: 'Section 93 — Sub-question of 9.3',
  101: 'Section 101 — Sub-question of 10.1',
}

function typeOpt(code: string, sectionGroup: string, kind: string): ExitSurveyQuestionTypeOption {
  return {
    code,
    value: Number(code),
    sectionGroup,
    kind,
    label: `${code} — ${kind}`,
  }
}

export const EXIT_SURVEY_QUESTION_TYPES: ExitSurveyQuestionTypeOption[] = [
  typeOpt('1.0', SECTION_GROUPS[1], 'Grid'),
  typeOpt('1.1', SECTION_GROUPS[1], 'Fixed (Rating)'),
  typeOpt('1.5', SECTION_GROUPS[1], 'Fixed (Text)'),
  typeOpt('1.6', SECTION_GROUPS[1], 'Grid'),
  typeOpt('1.8', SECTION_GROUPS[1], 'Fixed (Text)'),
  typeOpt('2.0', SECTION_GROUPS[2], 'Grid'),
  typeOpt('2.4', SECTION_GROUPS[2], 'Fixed (Text)'),
  typeOpt('3.0', SECTION_GROUPS[3], 'Grid'),
  typeOpt('3.8', SECTION_GROUPS[3], 'Fixed (Text)'),
  typeOpt('4.0', SECTION_GROUPS[4], 'Grid'),
  typeOpt('4.4', SECTION_GROUPS[4], 'Fixed (Text)'),
  typeOpt('5.0', SECTION_GROUPS[5], 'Grid'),
  typeOpt('5.5', SECTION_GROUPS[5], 'Fixed (Text)'),
  typeOpt('6.0', SECTION_GROUPS[6], 'Grid'),
  typeOpt('6.6', SECTION_GROUPS[6], 'Fixed (Text)'),
  typeOpt('7.0', SECTION_GROUPS[7], 'Grid'),
  typeOpt('7.1', SECTION_GROUPS[7], 'Grid (Sub-section 10)'),
  typeOpt('7.6', SECTION_GROUPS[7], 'Fixed (Text)'),
  typeOpt('8.0', SECTION_GROUPS[8], 'Grid'),
  typeOpt('9.1', SECTION_GROUPS[9], 'Fixed (Yes/No)'),
  typeOpt('9.2', SECTION_GROUPS[9], 'Fixed (Yes/No)'),
  typeOpt('9.3', SECTION_GROUPS[9], 'Fixed (Yes/No)'),
  typeOpt('92.1', SECTION_GROUPS[9], 'Sub-question of 9.2 (Text)'),
  typeOpt('92.2', SECTION_GROUPS[9], 'Sub-question of 9.2 (Text)'),
  typeOpt('93.1', SECTION_GROUPS[9], 'Sub-question of 9.3 (Yes/No)'),
  typeOpt('10.0', SECTION_GROUPS[9], 'Fixed (Yes/No)'),
  typeOpt('10.1', SECTION_GROUPS[9], 'Fixed (Text)'),
  typeOpt('10.2', SECTION_GROUPS[9], 'Fixed (Text)'),
  typeOpt('101.1', SECTION_GROUPS[9], 'Sub-question of 10.1 (Text)'),
  typeOpt('11.0', SECTION_GROUPS[9], 'Fixed (Text)'),
  typeOpt('12.0', SECTION_GROUPS[9], 'Fixed (Text)'),
  typeOpt('13.0', SECTION_GROUPS[9], 'Fixed (Text)'),
]

export function getQuestionTypeMeta(questionType: number): ExitSurveyQuestionTypeOption | undefined {
  return EXIT_SURVEY_QUESTION_TYPES.find(t => Math.abs(t.value - questionType) < 1e-6)
}

export function formatQuestionTypeCode(questionType: number): string {
  const meta = getQuestionTypeMeta(questionType)
  if (meta) return meta.code
  return Number.isInteger(questionType) ? questionType.toFixed(1) : String(questionType)
}

export function getSectionTitle(sectionNumber: number): string {
  return EXIT_SURVEY_SECTION_TITLES[sectionNumber] ?? `Section ${sectionNumber}`
}

// ---- Mock store (NEXT_PUBLIC_AUTH_MOCK=true) --------------------------------
let mockSurvey: ExitSurvey | null = {
  exitSurveyGuid: 'es-mock-current-1',
  description: 'EXIT SURVEY 2026',
  intakeGuid: 'a1b2c3d4-0000-4000-8000-000000000001',
  hasQuestions: true,
  questions: [
    {
      questionGuid: 'esq-mock-1',
      questionText: 'How did you hear about the institution?',
      questionType: 1.0,
      sectionNumber: 1,
      hasStudentAnswers: false,
    },
    {
      questionGuid: 'esq-mock-2',
      questionText: 'Overall rating of the admission process.',
      questionType: 1.1,
      sectionNumber: 1,
      hasStudentAnswers: true,
    },
    {
      questionGuid: 'esq-mock-3',
      questionText: 'Do you plan to pursue further studies within the next 12 months?',
      questionType: 9.2,
      sectionNumber: 9,
      hasStudentAnswers: false,
    },
  ],
}

const mockPreviousQuestions: Omit<ExitSurveyQuestion, 'questionGuid'>[] = [
  {
    questionText: 'How would you rate the orientation and registration process?',
    questionType: 1.0,
    sectionNumber: 1,
    hasStudentAnswers: false,
  },
  {
    questionText: 'Overall rating of the admission process.',
    questionType: 1.1,
    sectionNumber: 1,
    hasStudentAnswers: false,
  },
  {
    questionText: 'Were learning resources and library facilities adequate?',
    questionType: 6.0,
    sectionNumber: 6,
    hasStudentAnswers: false,
  },
]

const fail = (message: string, code = 'failure') => Promise.reject(new AuthError(code, message))

function mockSectionNumber(questionType: number): number {
  const intPart = Math.trunc(questionType)
  if ([9, 10, 11, 12, 13, 92, 93, 101].includes(intPart)) return 9
  return intPart
}

function cloneSurvey(s: ExitSurvey): ExitSurvey {
  const questions = [...s.questions]
    .sort((a, b) => a.questionType - b.questionType)
    .map(q => ({ ...q }))
  return {
    ...s,
    hasQuestions: questions.length > 0,
    questions,
  }
}

export function getCurrentExitSurvey(): Promise<ExitSurvey | null> {
  if (MOCK_AUTH) {
    return Promise.resolve(mockSurvey ? cloneSurvey(mockSurvey) : null)
  }
  return apiGet<ExitSurvey | null>(BASE)
}

export function saveExitSurvey(input: SaveExitSurveyInput): Promise<ExitSurvey> {
  if (MOCK_AUTH) {
    const desc = input.description.trim()
    if (!desc) return fail('Description is required.')
    if (desc.length > 100) return fail('Description must be 100 characters or fewer.')
    const normalized = desc.toUpperCase()
    if (!mockSurvey) {
      mockSurvey = {
        exitSurveyGuid: `es-mock-${Date.now()}`,
        description: normalized,
        intakeGuid: 'a1b2c3d4-0000-4000-8000-000000000001',
        hasQuestions: false,
        questions: [],
      }
    } else {
      mockSurvey = { ...mockSurvey, description: normalized }
    }
    return Promise.resolve(cloneSurvey(mockSurvey))
  }
  return apiPut<ExitSurvey>(BASE, input)
}

export function copyPreviousExitSurvey(exitSurveyGuid: string): Promise<{ message: string | null }> {
  if (MOCK_AUTH) {
    if (!mockSurvey || mockSurvey.exitSurveyGuid !== exitSurveyGuid) {
      return fail('Exit survey not found.', 'not_found')
    }
    if (mockSurvey.questions.length > 0) {
      return fail('The target survey already has questions — copy is not allowed.')
    }
    const baseTs = Date.now()
    mockSurvey = {
      ...mockSurvey,
      hasQuestions: mockPreviousQuestions.length > 0,
      questions: mockPreviousQuestions.map((q, idx) => ({
        ...q,
        questionGuid: `esq-mock-${baseTs}-${idx}`,
      })),
    }
    return Promise.resolve({ message: 'Questions copied from previous survey successfully.' })
  }
  return apiPostWithMessage<null>(`${BASE}/${encodeURIComponent(exitSurveyGuid)}/copy-previous`, {})
    .then(({ message }) => ({ message }))
}

export function addExitSurveyQuestion(
  exitSurveyGuid: string,
  input: ExitSurveyQuestionInput,
): Promise<ExitSurveyQuestion> {
  if (MOCK_AUTH) {
    if (!mockSurvey || mockSurvey.exitSurveyGuid !== exitSurveyGuid) {
      return fail('Exit survey not found.', 'not_found')
    }
    const text = input.questionText.trim()
    if (!text) return fail('Question text is required.')
    if (text.length > 400) return fail('Question text must be 400 characters or fewer.')
    const meta = getQuestionTypeMeta(input.questionType)
    if (!meta) return fail('Unrecognised question type.')
    const created: ExitSurveyQuestion = {
      questionGuid: `esq-mock-${Date.now()}`,
      questionText: text,
      questionType: meta.value,
      sectionNumber: mockSectionNumber(meta.value),
      hasStudentAnswers: false,
    }
    mockSurvey = {
      ...mockSurvey,
      hasQuestions: true,
      questions: [...mockSurvey.questions, created],
    }
    return Promise.resolve({ ...created })
  }
  return apiPost<ExitSurveyQuestion>(`${BASE}/${encodeURIComponent(exitSurveyGuid)}/questions`, input)
}

export function updateExitSurveyQuestion(
  questionGuid: string,
  input: ExitSurveyQuestionInput,
): Promise<ExitSurveyQuestion> {
  if (MOCK_AUTH) {
    if (!mockSurvey) return fail('Question not found.', 'not_found')
    const idx = mockSurvey.questions.findIndex(q => q.questionGuid === questionGuid)
    if (idx === -1) return fail('Question not found.', 'not_found')
    const existing = mockSurvey.questions[idx]
    const text = input.questionText.trim()
    if (!text) return fail('Question text is required.')
    if (text.length > 400) return fail('Question text must be 400 characters or fewer.')
    const meta = getQuestionTypeMeta(input.questionType)
    if (!meta) return fail('Unrecognised question type.')
    if (
      existing.hasStudentAnswers &&
      (text !== existing.questionText || Math.abs(meta.value - existing.questionType) > 1e-6)
    ) {
      return fail('Students have already answered this question; text and type are locked.')
    }
    const updated: ExitSurveyQuestion = {
      ...existing,
      questionText: text,
      questionType: meta.value,
      sectionNumber: mockSectionNumber(meta.value),
    }
    const nextQuestions = [...mockSurvey.questions]
    nextQuestions[idx] = updated
    mockSurvey = { ...mockSurvey, questions: nextQuestions }
    return Promise.resolve({ ...updated })
  }
  return apiPut<ExitSurveyQuestion>(`${BASE}/questions/${encodeURIComponent(questionGuid)}`, input)
}

export function deleteExitSurveyQuestion(questionGuid: string): Promise<void> {
  if (MOCK_AUTH) {
    if (!mockSurvey) return fail('Question not found.', 'not_found')
    const existing = mockSurvey.questions.find(q => q.questionGuid === questionGuid)
    if (!existing) return fail('Question not found.', 'not_found')
    if (existing.hasStudentAnswers) {
      return fail('Students have already answered this question.')
    }
    const remaining = mockSurvey.questions.filter(q => q.questionGuid !== questionGuid)
    mockSurvey = {
      ...mockSurvey,
      hasQuestions: remaining.length > 0,
      questions: remaining,
    }
    return Promise.resolve()
  }
  return apiDelete<void>(`${BASE}/questions/${encodeURIComponent(questionGuid)}`)
}
