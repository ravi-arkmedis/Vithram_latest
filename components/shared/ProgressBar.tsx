'use client'

import React from 'react'

interface ProgressBarProps {
  percent: number
  label?: string
  color?: 'blue' | 'green' | 'orange' | 'red'
}

export function ProgressBar({ percent, label, color = 'blue' }: ProgressBarProps) {
  const colorMap = {
    blue: 'bg-blue-600',
    green: 'bg-green-600',
    orange: 'bg-orange-500',
    red: 'bg-red-600',
  }

  const clampedPercent = Math.min(Math.max(percent, 0), 100)

  return (
    <div className="w-full">
      {label && <p className="text-xs font-medium text-slate-600 mb-2">{label}</p>}
      <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
        <div
          className={`h-full ${colorMap[color]} rounded-full transition-all duration-500 ease-out`}
          style={{ width: `${clampedPercent}%` }}
        />
      </div>
      <p className="text-xs text-slate-500 mt-1">{clampedPercent}% Complete</p>
    </div>
  )
}
