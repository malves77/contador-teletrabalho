import React from 'react'
import { Calendar, ChevronLeft, ChevronRight, CornerUpRight, Settings as SettingsIcon } from 'lucide-react'
import type { SemesterInfo } from '../types'

export const REPORT_BUTTON_LABEL = 'Exportar relatório CSV até hoje'

interface HeaderProps {
  currentSemester: SemesterInfo
  onPrevSemester: () => void
  onNextSemester: () => void
  onOpenSettings: () => void
  onExportReport: () => void
  reportDisabled?: boolean
  reportDisabledReason?: string
}

export const Header: React.FC<HeaderProps> = ({
  currentSemester,
  onPrevSemester,
  onNextSemester,
  onOpenSettings,
  onExportReport,
  reportDisabled,
  reportDisabledReason,
}) => {
  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Title + compact CSV export */}
          <div className="flex items-center justify-between gap-2 w-full sm:w-auto min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-100">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 leading-tight">
                  Contador de Teletrabalho
                </h1>
                <p className="text-xs text-slate-500 font-medium leading-snug">
                  Gestão de quota e planeamento semestral
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onExportReport}
              disabled={reportDisabled}
              aria-label={REPORT_BUTTON_LABEL}
              aria-describedby={reportDisabled ? 'report-disabled-reason' : undefined}
              title={REPORT_BUTTON_LABEL}
              className="shrink-0 min-w-[44px] min-h-[44px] px-2.5 flex items-center justify-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:text-slate-600"
            >
              <CornerUpRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
              <span aria-hidden="true">CSV</span>
            </button>
          </div>

          {/* Semester Navigator & Settings */}
          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <div className="flex items-center bg-slate-100/80 p-1 rounded-xl border border-slate-200/80 min-w-0 flex-1 sm:flex-none">
              <button
                onClick={onPrevSemester}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-all shrink-0"
                title="Semestre anterior"
                aria-label="Semestre anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 sm:px-3 flex-1 min-w-0 text-center leading-tight text-xs sm:text-sm font-semibold text-slate-800 sm:whitespace-nowrap">
                {currentSemester.label}
              </span>
              <button
                onClick={onNextSemester}
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition-all shrink-0"
                title="Próximo semestre"
                aria-label="Próximo semestre"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 px-3 py-2 shrink-0 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-all shadow-2xs hover:border-slate-300"
              title="Definições"
            >
              <SettingsIcon className="w-4 h-4 text-slate-500" />
              <span className="hidden sm:inline">Definições</span>
            </button>
          </div>
        </div>

        {reportDisabled && reportDisabledReason && (
          <p id="report-disabled-reason" className="mt-2 text-xs text-slate-500 leading-snug">
            {reportDisabledReason}
          </p>
        )}
      </div>
    </header>
  )
}
