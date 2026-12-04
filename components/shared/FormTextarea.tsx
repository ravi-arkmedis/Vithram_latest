'use client'

import React from 'react'
import { Check, AlertCircle } from 'lucide-react'

interface FormTextareaProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  error?: string
  isValid?: boolean
  required?: boolean
  disabled?: boolean
  rows?: number
}

export function FormTextarea({
  label,
  value,
  onChange,
  placeholder,
  error,
  isValid,
  required,
  disabled,
  rows = 4,
}: FormTextareaProps) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-slate-700">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>

      <div className="relative">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          rows={rows}
          className={`w-full px-3.5 py-2.5 rounded-lg border-2 transition-all duration-200 font-medium placeholder:text-slate-400 focus:outline-none resize-none ${
            error
              ? 'border-red-300 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-200'
              : isValid
                ? 'border-green-300 bg-green-50 focus:border-green-500 focus:ring-2 focus:ring-green-200'
                : 'border-slate-200 bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-200'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        />

        {error && (
          <AlertCircle className="absolute right-3 top-3 w-5 h-5 text-red-500" />
        )}
        {isValid && !error && (
          <Check className="absolute right-3 top-3 w-5 h-5 text-green-500 animate-bounce" />
        )}
      </div>

      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}
    </div>
  )
}
