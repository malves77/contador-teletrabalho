import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act, render, screen, fireEvent } from '@testing-library/react'
import App from '../App'
import { useContadorState } from '../hooks/useContadorState'
import { getSemesterInfo } from '../utils/dateUtils'
import {
  buildReportCsv,
  buildReportRows,
  CSV_BOM,
  escapeCsvField,
  getReportRange,
  isReportAvailable,
  reportFileName,
} from '../utils/report'
import type { AppSettings, DayRecordsMap } from '../types'

const baseSettings: AppSettings = {
  quota: 60,
  habitualOfficeDays: [1, 4],
  initialBalances: {},
  customDates: [],
}

const S2 = getSemesterInfo(2026, 2) // 2026-07-01 .. 2026-12-31
const S1 = getSemesterInfo(2026, 1)

describe('Relatório CSV · intervalo e ficheiro', () => {
  it('semestre atual termina hoje e inclui hoje; nome do ficheiro usa a última data abrangida', () => {
    const range = getReportRange(S2, '2026-12-03')
    expect(range).toEqual({ start: '2026-07-01', end: '2026-12-03' })
    expect(reportFileName(S2, '2026-12-03')).toBe('teletrabalho-2026-S2-ate-2026-12-03.csv')
    const rows = buildReportRows(S2, {}, baseSettings, '2026-12-03')
    expect(rows[rows.length - 1].date).toBe('2026-12-03')
    expect(rows[rows.length - 1].dateDisplay).toBe('03/12/2026')
    expect(rows[rows.length - 1].weekday).toBe('Quinta-feira')
  })

  it('semestre passado inclui o semestre completo', () => {
    expect(getReportRange(S1, '2026-12-03')).toEqual({ start: '2026-01-01', end: '2026-06-30' })
    expect(reportFileName(S1, '2026-12-03')).toBe('teletrabalho-2026-S1-ate-2026-06-30.csv')
    const rows = buildReportRows(S1, {}, baseSettings, '2026-12-03')
    expect(rows[0].date).toBe('2026-01-01')
    expect(rows[rows.length - 1].date).toBe('2026-06-30')
  })

  it('semestre futuro não tem relatório', () => {
    const future = getSemesterInfo(2027, 1)
    expect(isReportAvailable(future, '2026-12-03')).toBe(false)
    expect(getReportRange(future, '2026-12-03')).toBeNull()
    expect(reportFileName(future, '2026-12-03')).toBeNull()
    expect(buildReportRows(future, {}, baseSettings, '2026-12-03')).toEqual([])
    // O primeiro dia do semestre já conta como decorrido
    expect(isReportAvailable(future, '2027-01-01')).toBe(true)
  })

  it('só inclui dias úteis (segunda a sexta), por ordem cronológica, sem repetições', () => {
    const rows = buildReportRows(S2, {}, baseSettings, '2026-12-03')
    const dates = rows.map((r) => r.date)
    expect(dates).toEqual([...dates].sort())
    expect(new Set(dates).size).toBe(dates.length)
    expect(rows.some((r) => r.weekday === 'Sábado' || r.weekday === 'Domingo')).toBe(false)
  })
})

describe('Relatório CSV · estados e observações', () => {
  it('distingue escritório, teletrabalho, férias, feriados, encerramentos e sem registo', () => {
    const settings: AppSettings = {
      ...baseSettings,
      customDates: [{ id: 'c1', date: '2026-11-20', name: 'Ponte', type: 'closure' }],
    }
    const records: DayRecordsMap = {
      '2026-11-02': { date: '2026-11-02', type: 'office', source: 'manual' },
      '2026-11-03': { date: '2026-11-03', type: 'telework', source: 'manual' },
      '2026-11-04': { date: '2026-11-04', type: 'vacation', source: 'manual' },
    }
    const rows = buildReportRows(S2, records, settings, '2026-12-03')
    const byDate = Object.fromEntries(rows.map((r) => [r.date, r]))

    expect(byDate['2026-11-02'].status).toBe('Escritório')
    expect(byDate['2026-11-03'].status).toBe('Teletrabalho')
    expect(byDate['2026-11-04'].status).toBe('Férias')
    expect(byDate['2026-11-05'].status).toBe('Sem registo')
    // 2026-11-01 é domingo e Todos os Santos: fora do relatório. 2026-12-01 é terça-feira.
    expect(byDate['2026-11-01']).toBeUndefined()
    expect(byDate['2026-12-01']).toMatchObject({ status: 'Feriado', notes: 'Restauração da Independência' })
    expect(byDate['2026-10-05']).toMatchObject({ status: 'Feriado', notes: 'Implantação da República' })
    expect(byDate['2026-11-20']).toMatchObject({ status: 'Encerramento', notes: 'Ponte' })
  })

  it('feriado adicional aparece como Feriado com o nome nas observações', () => {
    const settings: AppSettings = {
      ...baseSettings,
      customDates: [{ id: 'h', date: '2026-11-18', name: 'Feriado local', type: 'holiday' }],
    }
    const rows = buildReportRows(S2, {}, settings, '2026-12-03')
    expect(rows.find((r) => r.date === '2026-11-18')).toMatchObject({
      status: 'Feriado',
      notes: 'Feriado local',
    })
  })

  it('saldo inicial: dias abrangidos identificados com a data de corte; estados guardados preservados', () => {
    const settings: AppSettings = {
      ...baseSettings,
      initialBalances: { '2026-S2': { usedDays: 42, cutOffDate: '2026-10-31', enabled: true } },
    }
    const records: DayRecordsMap = {
      '2026-10-30': { date: '2026-10-30', type: 'office', source: 'manual' },
      '2026-11-02': { date: '2026-11-02', type: 'telework', source: 'manual' },
    }
    const rows = buildReportRows(S2, records, settings, '2026-12-03')
    const byDate = Object.fromEntries(rows.map((r) => [r.date, r]))

    // Sem registo e abrangido pelo saldo inicial
    expect(byDate['2026-10-29']).toMatchObject({
      status: 'Incluído no saldo inicial',
      notes: 'Data de corte do saldo inicial: 31/10/2026',
    })
    // Registo guardado preserva o estado individual
    expect(byDate['2026-10-30']).toMatchObject({
      status: 'Escritório',
      notes: 'Abrangido pelo saldo inicial até 31/10/2026',
    })
    // O próprio dia de corte (sábado) não é dia útil; o dia seguinte útil já não está abrangido
    expect(byDate['2026-11-02']).toMatchObject({ status: 'Teletrabalho', notes: '' })
    expect(byDate['2026-11-03']).toMatchObject({ status: 'Sem registo', notes: '' })
    // Feriado antes do corte mantém a identificação do feriado
    expect(byDate['2026-10-05']).toMatchObject({
      status: 'Feriado',
      notes: 'Implantação da República',
    })
  })

  it('saldo inicial desativado ou de outro semestre não afeta o relatório', () => {
    const disabled: AppSettings = {
      ...baseSettings,
      initialBalances: { '2026-S2': { usedDays: 42, cutOffDate: '2026-10-31', enabled: false } },
    }
    const other: AppSettings = {
      ...baseSettings,
      initialBalances: { '2026-S1': { usedDays: 42, cutOffDate: '2026-03-31', enabled: true } },
    }
    for (const s of [disabled, other]) {
      const rows = buildReportRows(S2, {}, s, '2026-12-03')
      expect(rows.some((r) => r.status === 'Incluído no saldo inicial')).toBe(false)
    }
  })

  it('feriado mantém a identificação mesmo com um registo guardado nessa data', () => {
    const records: DayRecordsMap = {
      '2026-12-01': { date: '2026-12-01', type: 'telework', source: 'manual' },
    }
    const row = buildReportRows(S2, records, baseSettings, '2026-12-03').find((r) => r.date === '2026-12-01')!
    expect(row.status).toBe('Feriado')
    expect(row.notes).toBe('Restauração da Independência')
  })

  it('teletrabalho planeado cuja data já chegou aparece como Teletrabalho; dias por preencher ficam Sem registo', () => {
    const records: DayRecordsMap = {
      '2026-12-02': { date: '2026-12-02', type: 'telework', source: 'plan' },
      '2026-12-03': { date: '2026-12-03', type: 'office', source: 'manual' },
    }
    const rows = buildReportRows(S2, records, baseSettings, '2026-12-03')
    const csv = buildReportCsv(rows).slice(1).split('\r\n')
    expect(csv).toContain('01/12/2026;Terça-feira;Feriado;Restauração da Independência')
    expect(csv).toContain('02/12/2026;Quarta-feira;Teletrabalho;')
    expect(csv).toContain('03/12/2026;Quinta-feira;Escritório;')
    expect(rows.find((r) => r.date === '2026-11-30')?.status).toBe('Sem registo')
  })
})

describe('Relatório CSV · formato', () => {
  it('usa BOM UTF-8, separador ;, CRLF, cabeçalhos e acentos corretos', () => {
    const rows = buildReportRows(S2, {}, baseSettings, '2026-12-03')
    const csv = buildReportCsv(rows)
    expect(csv.startsWith(CSV_BOM)).toBe(true)
    const lines = csv.slice(1).split('\r\n')
    expect(lines[0]).toBe('Data;Dia da semana;Estado;Observações')
    expect(lines[lines.length - 1]).toBe('')
    expect(lines).toContain('03/12/2026;Quinta-feira;Sem registo;')
    expect(lines).toContain('01/12/2026;Terça-feira;Feriado;Restauração da Independência')
    // 4 colunas em todas as linhas de dados (sem campos com separador por escapar)
    for (const line of lines.slice(1, -1)) expect(line.split(';')).toHaveLength(4)
    expect(lines.length - 2).toBe(rows.length)
  })

  it('trata aspas, separadores, quebras de linha e fórmulas do Excel', () => {
    expect(escapeCsvField('simples')).toBe('simples')
    expect(escapeCsvField('com;ponto e vírgula')).toBe('"com;ponto e vírgula"')
    expect(escapeCsvField('disse "olá"')).toBe('"disse ""olá"""')
    expect(escapeCsvField('linha1\nlinha2')).toBe('"linha1\nlinha2"')
    expect(escapeCsvField('linha1\r\nlinha2')).toBe('"linha1\r\nlinha2"')
    expect(escapeCsvField('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"')
    expect(escapeCsvField('+1')).toBe('"\'+1"')
    expect(escapeCsvField('-1')).toBe('"\'-1"')
    expect(escapeCsvField('@SUM(A1)')).toBe('"\'@SUM(A1)"')
    expect(escapeCsvField('\t=1')).toBe('"\'\t=1"')
    expect(escapeCsvField('')).toBe('')

    const settings: AppSettings = {
      ...baseSettings,
      customDates: [{ id: 'x', date: '2026-11-18', name: '=1+1;"mau"\nnome', type: 'closure' }],
    }
    const csv = buildReportCsv(buildReportRows(S2, {}, settings, '2026-12-03'))
    expect(csv).toContain('18/11/2026;Quarta-feira;Encerramento;"\'=1+1;""mau""\nnome"')
  })
})

describe('Relatório CSV · semanas pendentes antes da exportação', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => vi.useRealTimers())

  it('processa o fecho semanal pendente e reflete-o no relatório', () => {
    vi.setSystemTime(new Date('2026-11-11T12:00:00Z')) // quarta-feira
    const { result } = renderHook(() =>
      useContadorState({ initialFirstUsedWeekKey: 'week-2026-11-08' })
    )
    act(() => {
      result.current.setDayRecord('2026-11-09', 'office')
      result.current.setDayRecord('2026-11-12', 'office')
    })
    expect(result.current.records['2026-11-10']).toBeUndefined()

    // A app esteve aberta/fechada e já passou o sábado (14 nov) sem novo evento de foco
    vi.setSystemTime(new Date('2026-11-16T12:00:00Z')) // segunda-feira
    let data!: ReturnType<typeof result.current.prepareReportData>
    act(() => {
      data = result.current.prepareReportData()
    })
    expect(data.today).toBe('2026-11-16')
    expect(data.records['2026-11-10']).toMatchObject({ type: 'telework', source: 'auto_closed' })
    expect(data.records['2026-11-13']).toMatchObject({ type: 'telework', source: 'auto_closed' })
    expect(data.records['2026-11-09'].type).toBe('office')

    const rows = buildReportRows(S2, data.records, data.settings, data.today)
    const byDate = Object.fromEntries(rows.map((r) => [r.date, r.status]))
    expect(byDate['2026-11-10']).toBe('Teletrabalho')
    expect(byDate['2026-11-13']).toBe('Teletrabalho')
    expect(byDate['2026-11-16']).toBe('Sem registo')
    // O estado da app também foi atualizado (e é idempotente)
    expect(result.current.records['2026-11-10']?.type).toBe('telework')
    expect(Object.keys(result.current.closedWeeks)).toContain('week-2026-11-08')
    let again!: ReturnType<typeof result.current.prepareReportData>
    act(() => {
      again = result.current.prepareReportData()
    })
    expect(again.records).toEqual(data.records)
  })
})

describe('Relatório CSV · botão', () => {
  beforeEach(() => localStorage.clear())

  it('exporta o semestre atual com BOM, nome correto e acentos', async () => {
    let captured: Blob | null = null
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn((b: Blob) => {
      captured = b
      return 'blob:mock'
    })
    URL.revokeObjectURL = vi.fn()
    const downloads: string[] = []
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloads.push(this.download)
      })
    try {
      render(<App />)
      const button = screen.getByRole('button', { name: 'Exportar relatório CSV até hoje' })
      expect(button).toBeEnabled()
      fireEvent.click(button)

      expect(downloads).toHaveLength(1)
      expect(downloads[0]).toMatch(/^teletrabalho-\d{4}-S[12]-ate-\d{4}-\d{2}-\d{2}\.csv$/)
      expect(captured).not.toBeNull()
      expect(captured!.type).toContain('text/csv')
      const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(captured!)
      })
      const bytes = new Uint8Array(buffer)
      expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf])
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
      expect(text.startsWith('\uFEFFData;Dia da semana;Estado;Observações\r\n')).toBe(true)
      expect(await screen.findByText(/Relatório exportado · teletrabalho-/)).toBeInTheDocument()
    } finally {
      clickSpy.mockRestore()
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
    }
  })

  it('num semestre futuro o botão fica desativado e explica porquê', () => {
    render(<App />)
    const next = screen.getByRole('button', { name: 'Próximo semestre' })
    fireEvent.click(next)
    fireEvent.click(next)
    const button = screen.getByRole('button', { name: 'Exportar relatório CSV até hoje' })
    expect(button).toBeDisabled()
    expect(screen.getByText(/ainda não existem dias decorridos/i)).toBeInTheDocument()
  })
})

describe('Relatório CSV · posição no cabeçalho', () => {
  beforeEach(() => localStorage.clear())

  it('botão compacto «CSV» está no cabeçalho com tooltip e nome acessível, e não na barra de ações', () => {
    render(<App />)
    const button = screen.getByRole('button', { name: 'Exportar relatório CSV até hoje' })
    expect(button).toHaveAttribute('title', 'Exportar relatório CSV até hoje')
    expect(button).toHaveTextContent(/^CSV$/)
    expect(screen.getByRole('banner')).toContainElement(button)
    expect(button.className).toContain('min-w-[44px]')
    expect(button.className).toContain('min-h-[44px]')
    expect(screen.queryByText('Exportar relatório CSV')).not.toBeInTheDocument()
    const actionButton = screen.getByRole('button', { name: /Distribuir dias restantes/i })
    expect(actionButton.parentElement).not.toContainElement(button)
  })
})
