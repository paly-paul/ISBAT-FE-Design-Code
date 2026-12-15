// Academic Structure Explorer — MOCK DATA. There is no API for this page yet;
// these figures are copied unchanged from the design file ("Academic
// structure explorer.html"), helpers included, so the page shows exactly
// what the design shows. Swap this module for real API calls once the
// backend provides them — the page only uses what is exported here.

// Course unit code → [name, credits]
export const UNITS: Record<string, [string, number]> = {
  CSC1101: ['Programming Fundamentals', 4], MTH1102: ['Discrete Mathematics', 3], COM1103: ['Communication Skills', 3], ITC1104: ['Computer Fundamentals', 3],
  CSC1201: ['Object-Oriented Programming', 4], DBS1202: ['Database Systems', 4], WEB1203: ['Web Design and Development', 3], MTH1204: ['Statistics and Probability', 3],
  CSC2101: ['Data Structures and Algorithms', 4], NET2102: ['Computer Networks', 4], SEN2103: ['Software Engineering', 3], OSY2104: ['Operating Systems', 3],
  CSC2201: ['Mobile App Development', 3], SEC2202: ['Information Security', 3], AIM2203: ['Artificial Intelligence', 3], PRJ2204: ['Research Methods', 2],
  CSC3101: ['Cloud Computing', 3], CSC3102: ['Machine Learning', 3], ENT3103: ['Entrepreneurship', 2], PRJ3201: ['Final Year Project', 6], INT3202: ['Industrial Training', 4],
  BUS1101: ['Principles of Management', 3], ACC1102: ['Principles of Accounting', 3], ECO1201: ['Microeconomics', 3], MKT1202: ['Principles of Marketing', 3],
  BUS2101: ['Business Statistics', 3], HRM2102: ['Human Resource Management', 3], MIS2203: ['Management Information Systems', 3], FIN2201: ['Financial Management', 3],
  BUS2202: ['Business Law', 3], BUS3101: ['Strategic Management', 3],
}

export interface Program {
  id: string
  fee: string
  name: string
  faculty: string
  years: number
  // Intakes, oldest first ("Jan 2024").
  batches: string[]
  // Semester key ("1.1" = Year 1 · Semester 1) → space-separated unit codes;
  // a trailing * marks an elective.
  cur: Record<string, string>
}

export const PROGRAMS: Program[] = [
  { id: 'BSCCS26', fee: 'HEC-BSCCS.SP.26.INT', name: 'BSc Computer Science', faculty: 'Faculty of Computing', years: 3, batches: ['Jan 2024', 'Sep 2024', 'Jan 2025', 'Sep 2025', 'Jan 2026', 'Sep 2026'],
    cur: { '1.1': 'CSC1101 MTH1102 COM1103 ITC1104', '1.2': 'CSC1201 DBS1202 WEB1203 MTH1204', '2.1': 'CSC2101 NET2102 SEN2103 OSY2104', '2.2': 'CSC2201* SEC2202 AIM2203 PRJ2204', '3.1': 'CSC3101 CSC3102 ENT3103 MIS2203*', '3.2': 'PRJ3201 INT3202' } },
  { id: 'BITICT26', fee: 'HEC-BITICT.SP.26.INT', name: 'Bachelor of Information Technology', faculty: 'Faculty of Computing', years: 3, batches: ['Sep 2024', 'Jan 2025', 'Sep 2025', 'Sep 2026'],
    cur: { '1.1': 'CSC1101 ITC1104 COM1103 BUS1101', '1.2': 'DBS1202 WEB1203 MTH1204 ACC1102*', '2.1': 'NET2102 SEN2103 OSY2104 MIS2203', '2.2': 'SEC2202 CSC2201 PRJ2204 BUS2202*', '3.1': 'CSC3101 ENT3103 AIM2203*', '3.2': 'PRJ3201 INT3202' } },
  { id: 'BBAIBS26', fee: 'HEC-BBAIB.SP.26.INT', name: 'Bachelor of Business Administration in International Business', faculty: 'Faculty of Business', years: 3, batches: ['Jan 2024', 'Jan 2025', 'Sep 2025', 'Jan 2026', 'Sep 2026'],
    cur: { '1.1': 'BUS1101 ACC1102 COM1103 ITC1104', '1.2': 'ECO1201 MKT1202 MTH1204', '2.1': 'BUS2101 HRM2102 MIS2203', '2.2': 'FIN2201 BUS2202 PRJ2204', '3.1': 'BUS3101 ENT3103 CSC3101*', '3.2': 'PRJ3201 INT3202' } },
  { id: 'DIPCS26', fee: 'HEC-DIPCS.SP.26.INT', name: 'Diploma in Computer Science', faculty: 'Faculty of Computing', years: 2, batches: ['Sep 2025', 'Jan 2026', 'Sep 2026'],
    cur: { '1.1': 'CSC1101 ITC1104 COM1103', '1.2': 'CSC1201 DBS1202 WEB1203', '2.1': 'CSC2101 NET2102 OSY2104', '2.2': 'CSC2201 PRJ2204 INT3202' } },
  { id: 'BBAACC26', fee: 'HEC-BBAACC.SP.26.INT', name: 'BBA in Accounting and Finance', faculty: 'Faculty of Business', years: 3, batches: ['Jan 2025', 'Sep 2025', 'Sep 2026'],
    cur: { '1.1': 'BUS1101 ACC1102 COM1103 ITC1104', '1.2': 'ECO1201 MTH1204 MKT1202', '2.1': 'BUS2101 FIN2201 MIS2203', '2.2': 'BUS2202 HRM2102 PRJ2204', '3.1': 'BUS3101 ENT3103', '3.2': 'PRJ3201 INT3202' } },
  { id: 'BSCSE26', fee: 'HEC-BSCSE.SP.26.INT', name: 'BSc Software Engineering', faculty: 'Faculty of Computing', years: 3, batches: ['Sep 2024', 'Sep 2025', 'Jan 2026', 'Sep 2026'],
    cur: { '1.1': 'CSC1101 MTH1102 COM1103 ITC1104', '1.2': 'CSC1201 DBS1202 WEB1203 MTH1204', '2.1': 'CSC2101 SEN2103 OSY2104 NET2102', '2.2': 'CSC2201 SEC2202 PRJ2204', '3.1': 'CSC3101 CSC3102 ENT3103', '3.2': 'PRJ3201 INT3202' } },
]

export const SEMS = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2']

// Which semester (1-based, in SEMS order) each intake is in now.
export const BATCH_NOW: Record<string, number> = { 'Sep 2026': 1, 'Jan 2026': 2, 'Sep 2025': 3, 'Jan 2025': 4, 'Sep 2024': 5, 'Jan 2024': 6 }

export const HEADS: Record<string, string> = { BSCCS26: 'Dr. Sarah Namubiru', BITICT26: 'Mr. Joseph Okello', BBAIBS26: 'Dr. Peter Mugisha', DIPCS26: 'Mr. David Ssempa', BBAACC26: 'Ms. Grace Atim', BSCSE26: 'Mr. David Ssempa' }
export const IN_CHARGE = ['DENIS GEBAWAYA (PT/00088)', 'RUTH ACHIENG (PT/00104)', 'BRIAN KATO (PT/00057)', 'ESTHER NALWOGA (PT/00121)', 'IVAN TUMUSIIME (PT/00073)']

export interface Lecturer {
  id: string
  name: string
  faculty: string
  campuses: string[]
  skills: string[]
  school: string
  // [unit code, term, hours per week]
  teaches: [string, string, number][]
}

export const LECTURERS: Lecturer[] = [
  { id: 'STF0142', name: 'Dr. Sarah Namubiru', faculty: 'Faculty of Computing', campuses: ['Main Campus', 'Town Campus'], skills: ['Programming', 'Databases', 'Algorithms'], school: 'School of Computing', teaches: [['CSC1101', 'Term 1', 4], ['DBS1202', 'Term 2', 4], ['CSC2101', 'Term 1', 3]] },
  { id: 'STF0087', name: 'Mr. Joseph Okello', faculty: 'Faculty of Computing', campuses: ['Main Campus'], skills: ['Networking', 'Cyber security', 'Systems administration'], school: 'School of Computing', teaches: [['NET2102', 'Term 1', 4], ['SEC2202', 'Term 2', 3], ['ITC1104', 'Term 1', 3]] },
  { id: 'STF0098', name: 'Mr. David Ssempa', faculty: 'Faculty of Computing', campuses: ['Town Campus', 'Main Campus', 'Entebbe Campus'], skills: ['Web development', 'Software engineering', 'Cloud computing'], school: 'School of Computing', teaches: [['WEB1203', 'Term 2', 3], ['SEN2103', 'Term 1', 3], ['CSC3101', 'Term 1', 3], ['PRJ3201', 'Term 2', 2]] },
  { id: 'STF0215', name: 'Ms. Grace Atim', faculty: 'Faculty of Business', campuses: ['Main Campus', 'Entebbe Campus'], skills: ['Management', 'Marketing', 'Strategy'], school: 'School of Business', teaches: [['BUS1101', 'Term 1', 3], ['MKT1202', 'Term 2', 3], ['BUS3101', 'Term 1', 3]] },
  { id: 'STF0031', name: 'Dr. Peter Mugisha', faculty: 'Faculty of Business', campuses: ['Town Campus'], skills: ['Accounting', 'Finance', 'Statistics'], school: 'School of Business', teaches: [['ACC1102', 'Term 1', 3], ['FIN2201', 'Term 1', 3], ['BUS2101', 'Term 2', 3]] },
  { id: 'STF0176', name: 'Ms. Aisha Nakato', faculty: 'Faculty of Humanities', campuses: ['Main Campus', 'Town Campus'], skills: ['Communication', 'Academic writing', 'Entrepreneurship'], school: 'School of Languages', teaches: [['COM1103', 'Term 1', 3], ['COM1103', 'Term 2', 3], ['ENT3103', 'Term 2', 2]] },
]

export const SESSION = '2026/2027'
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const NUMW = ['One', 'Two', 'Three', 'Four']

// ── Helpers (same formulas as the design, so the numbers match it) ─────────

export const semLabel = (k: string) => `Year ${k[0]} · Semester ${k[2]}`
export const semShort = (k: string) => `Y${k[0]} · S${k[2]}`
export const semWords = (k: string) => `Year ${NUMW[Number(k[0]) - 1]} - Semester ${NUMW[Number(k[2]) - 1]}`

export interface CurUnit { code: string; elective: boolean }
export const parseUnits = (s: string): CurUnit[] => s.split(' ').map(t => ({ code: t.replace('*', ''), elective: t.endsWith('*') }))

export const hashN = (s: string, m: number) => s.split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7) % m

// Batch code from programme + intake, e.g. BBAIBS + 26 + D/E + A/B.
export function batchCode(p: Program, intake: string): string {
  const [m, y] = intake.split(' ')
  const yy = (Number(y) % 100) + (m === 'Sep' ? 1 : 0)
  const t = hashN(p.id + intake, 3) === 0 ? 'E' : 'D'
  return p.id.replace(/\d+$/, '') + yy + t + (m === 'Sep' ? 'A' : 'B')
}

export const studentsOf = (code: string) => 24 + code.split('').reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 997, 7) % 72

// Intakes of `p` that are in semester `k` now.
export const batchesAt = (p: Program, k: string) => p.batches.filter(b => BATCH_NOW[b] === SEMS.indexOf(k) + 1)

export const uniq = <T,>(a: T[]) => a.filter((x, i) => a.indexOf(x) === i)
export const credits = (list: CurUnit[]) => list.reduce((a, u) => a + UNITS[u.code][1], 0)

export const schoolOf = (code: string) =>
  code.startsWith('COM') ? 'Faculty of Humanities' : /^(BUS|ACC|ECO|MKT|HRM|FIN|MIS|ENT)/.test(code) ? 'Faculty of Business' : 'Faculty of Computing'

// Every place a unit is taught: unit code → [{ programme, semester, elective }].
export interface UnitUse { p: Program; k: string; elective: boolean }
export const UNIT_USES: Record<string, UnitUse[]> = {}
PROGRAMS.forEach(p => Object.keys(p.cur).forEach(k => parseUnits(p.cur[k]).forEach(u => {
  (UNIT_USES[u.code] = UNIT_USES[u.code] || []).push({ p, k, elective: u.elective })
})))

// Every batch, newest intake first within each programme. key = "PROGID|Mon YYYY".
export interface BatchRef { key: string; p: Program; b: string }
export const BATCHES: BatchRef[] = PROGRAMS.flatMap(p => p.batches.slice().reverse().map(b => ({ key: `${p.id}|${b}`, p, b })))
