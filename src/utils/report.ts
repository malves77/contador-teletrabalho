import type { AppSettings, DayRecordsMap, SemesterInfo } from '../types'
import { addDays, DAY_NAMES_FULL_PT, getDayOfWeek, isWeekend, splitISODate } from './dateUtils'
import { getHolidayOrClosureInfo } from './holidays'

export const REPORT_HEADERS = ['Data', 'Dia da semana', 'Estado', 'Observações'] as const
export const CSV_SEPARATOR = ';'
export const CSV_BOM = '\uFEFF'

export type ReportStatus =
  | 'Escritório'
  | 'Teletrabalho'
  | 'Férias'
  | 'Feriado'
  | 'Encerramento'
  | 'Sem registo'
  | 'Incluído no saldo inicial'

export interface ReportRow {
  date: string // YYYY-MM-DD
  dateDisplay: string // DD/MM/AAAA
  weekday: string
  status: ReportStatus
  notes: string
}

const RECORD_LABELS = {
  office: 'Escritório',
  telework: 'Teletrabalho',
  vacation: 'Férias',
} as const

/** YYYY-MM-DD → DD/MM/AAAA */
export function formatDateDDMMYYYY(dateStr: string): string {
  const { year, month, day } = splitISODate(dateStr)
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(year).padStart(4, '0')}`
}

/**
 * Intervalo coberto pelo relatório: do início do semestre até hoje (Lisboa),
 * ou o semestre completo se já terminou. Devolve null num semestre futuro.
 */
export function getReportRange(
  semester: SemesterInfo,
  today: string
): { start: string; end: string } | null {
  if (today < semester.startDate) return null
  return { start: semester.startDate, end: today < semester.endDate ? today : semester.endDate }
}

export function isReportAvailable(semester: SemesterInfo, today: string): boolean {
  return getReportRange(semester, today) !== null
}

/**
 * Uma linha por dia útil (segunda a sexta) do intervalo, por ordem cronológica.
 * Reutiliza as regras de feriados/encerramentos e os registos guardados (incluindo os do fecho semanal).
 */
export function buildReportRows(
  semester: SemesterInfo,
  records: DayRecordsMap,
  settings: AppSettings,
  today: string
): ReportRow[] {
  const range = getReportRange(semester, today)
  if (!range) return []

  const initial = settings.initialBalances?.[semester.key]
  const cutOff = initial && initial.enabled && initial.cutOffDate ? initial.cutOffDate : null

  const cutOffLabel = cutOff ? formatDateDDMMYYYY(cutOff) : ''
  const rows: ReportRow[] = []
  for (let date = range.start; date <= range.end; date = addDays(date, 1)) {
    if (isWeekend(date)) continue

    const info = getHolidayOrClosureInfo(date, settings.customDates)
    const record = records[date]
    const covered = cutOff !== null && date <= cutOff
    let status: ReportStatus
    let notes = ''

    if (info.isClosure) {
      // Feriados e encerramentos mantêm sempre a sua identificação
      status = 'Encerramento'
      notes = info.closureName || 'Encerramento da empresa'
    } else if (info.isHoliday) {
      status = 'Feriado'
      notes = info.holidayName || 'Feriado'
    } else if (record) {
      // Estado efetivamente guardado, mesmo que a data esteja abrangida pelo saldo inicial
      status = RECORD_LABELS[record.type]
      if (covered) notes = `Abrangido pelo saldo inicial até ${cutOffLabel}`
    } else if (covered) {
      status = 'Incluído no saldo inicial'
      notes = `Data de corte do saldo inicial: ${cutOffLabel}`
    } else {
      status = 'Sem registo'
    }

    rows.push({
      date,
      dateDisplay: formatDateDDMMYYYY(date),
      weekday: DAY_NAMES_FULL_PT[getDayOfWeek(date)],
      status,
      notes,
    })
  }
  return rows
}

/**
 * Prepara um campo para CSV: neutraliza texto que o Excel interpretaria como fórmula
 * e aplica aspas quando há separador, aspas ou quebras de linha.
 */
export function escapeCsvField(value: string): string {
  let text = value
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  if (/[;"\r\n]/.test(text) || text !== value) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

/** CSV com separador `;`, quebras CRLF e BOM UTF-8 (abre diretamente no Excel em português). */
export function buildReportCsv(rows: ReportRow[]): string {
  const lines = [REPORT_HEADERS.join(CSV_SEPARATOR)]
  for (const row of rows) {
    lines.push(
      [row.dateDisplay, row.weekday, row.status, row.notes].map(escapeCsvField).join(CSV_SEPARATOR)
    )
  }
  return CSV_BOM + lines.join('\r\n') + '\r\n'
}

/** teletrabalho-AAAA-SN-ate-AAAA-MM-DD.csv */
export function reportFileName(semester: SemesterInfo, today: string): string | null {
  const range = getReportRange(semester, today)
  if (!range) return null
  return `teletrabalho-${semester.key}-ate-${range.end}.csv`
}

/** Descarrega texto como ficheiro (funciona offline). */
export function downloadTextFile(content: string, fileName: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
