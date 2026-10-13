import * as React from 'react'
import { Card } from './Card'

export interface StatCardProps {
  label: string
  value: string | number
  subtext?: string
  subtitle?: string
  trend?: {
    value: number
    label: string
    positive?: boolean
  }
  icon?: React.ReactNode
}

export function StatCard({ label, value, subtext, subtitle, trend, icon }: StatCardProps) {
  const displaySubtext = subtext || subtitle
  return (
    <Card className="p-4 lg:p-6 flex flex-col justify-between border-slate-800 bg-slate-900/60 backdrop-blur">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</h3>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-white">{value}</p>
        </div>
        {icon && (
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
            {icon}
          </div>
        )}
      </div>
      {(displaySubtext || trend) && (
        <div className="mt-4 flex items-center text-xs">
          {trend && (
            <span className={`font-medium mr-2 ${trend.positive !== false ? 'text-emerald-400' : 'text-rose-400'}`}>
              {trend.positive !== false ? '+' : '-'}{Math.abs(trend.value)}%
            </span>
          )}
          <span className="text-slate-400">{trend ? trend.label : displaySubtext}</span>
        </div>
      )}
    </Card>
  )
}
