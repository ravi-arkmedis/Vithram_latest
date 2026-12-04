interface StatCardProps {
  title: string
  count: number | string
  badgeText: string
  badgeColor: 'red' | 'blue' | 'orange' | 'green' | 'purple'
  accentColor: 'blue' | 'red' | 'orange' | 'green' | 'purple'
  trend?: { value: number; direction: 'up' | 'down' }
}

const accentColorMap = {
  blue: 'border-l-blue-500 bg-gradient-to-br from-blue-50 to-white',
  red: 'border-l-red-500 bg-gradient-to-br from-red-50 to-white',
  orange: 'border-l-orange-500 bg-gradient-to-br from-orange-50 to-white',
  green: 'border-l-green-500 bg-gradient-to-br from-green-50 to-white',
  purple: 'border-l-purple-500 bg-gradient-to-br from-purple-50 to-white',
}

const badgeColorMap = {
  blue: 'bg-blue-100 text-blue-700',
  red: 'bg-red-100 text-red-700',
  orange: 'bg-orange-100 text-orange-700',
  green: 'bg-green-100 text-green-700',
  purple: 'bg-purple-100 text-purple-700',
}

export function StatCard({
  title,
  count,
  badgeText,
  badgeColor,
  accentColor,
  trend,
}: StatCardProps) {
  return (
    <div
      className={`rounded-xl border-l-4 p-6 shadow-sm hover:shadow-md transition-all duration-200 ${accentColorMap[accentColor]}`}
    >
      <div className="flex items-start justify-between mb-4">
        <h3 className="text-slate-600 text-sm font-medium">{title}</h3>
        {trend && (
          <div className={`text-xs font-semibold ${trend.direction === 'up' ? 'text-green-600' : 'text-red-600'}`}>
            {trend.direction === 'up' ? '↑' : '↓'} {Math.abs(trend.value)}%
          </div>
        )}
      </div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-3xl font-bold text-slate-900">{count}</p>
        </div>
        <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap ${badgeColorMap[badgeColor]}`}>
          {badgeText}
        </span>
      </div>
    </div>
  )
}
