'use client'

import React from 'react'
import { TrendingUp, TrendingDown } from 'lucide-react'

interface MiniSparklineProps {
  data: number[]
  color?: 'blue' | 'green' | 'orange' | 'red'
  trend?: 'up' | 'down' | 'neutral'
  label?: string
}

export function MiniSparkline({ data, color = 'blue', trend = 'neutral', label }: MiniSparklineProps) {
  if (!data || data.length === 0) return null

  const min = Math.min(...data)
  const max = Math.max(...data)
  const range = max - min || 1

  // Normalize data to 0-100 scale for SVG
  const normalized = data.map((val) => ((val - min) / range) * 100)

  // Create smooth path
  const pathData = normalized
    .map((val, idx) => `${(idx / (normalized.length - 1)) * 100},${100 - val}`)
    .join(' L ')

  const colorMap = {
    blue: 'stroke-blue-500 fill-blue-50',
    green: 'stroke-green-500 fill-green-50',
    orange: 'stroke-orange-500 fill-orange-50',
    red: 'stroke-red-500 fill-red-50',
  }

  const trendColor = {
    up: 'text-green-600',
    down: 'text-red-600',
    neutral: 'text-slate-400',
  }

  return (
    <div className="flex items-center gap-2">
      <svg width="60" height="24" viewBox="0 0 100 100" className="overflow-visible">
        <polyline
          points={pathData}
          className={`${colorMap[color]} stroke-2 fill-none`}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {label && trend !== 'neutral' && (
        <div className="flex items-center gap-1">
          <span className="text-xs font-medium text-slate-600">{label}</span>
          {trend === 'up' ? (
            <TrendingUp className={`w-3.5 h-3.5 ${trendColor[trend]}`} />
          ) : (
            <TrendingDown className={`w-3.5 h-3.5 ${trendColor[trend]}`} />
          )}
        </div>
      )}
    </div>
  )
}
