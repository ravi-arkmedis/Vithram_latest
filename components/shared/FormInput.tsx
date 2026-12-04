'use client'

import React from 'react'
import { Check, AlertCircle, Eye, EyeOff } from 'lucide-react'

interface FormInputProps {
  label: string
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'tel'
  value: string
  onChange: (value: string) => void
  placeholder?: string
  error?: string
  isValid?: boolean
  required?: boolean
  disabled?: boolean
}

export function FormInput({
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  error,
  isValid,
  required,
  disabled,
}: FormInputProps) {
  const [showPassword, setShowPassword] = React.useState(false)

  const inputType = type === 'password' && showPassword ? 'text' : type

  return (
    <div className="flex flex-col gap-2">
      <label className="text-sm font-semibold text-slate-700">
        {label}
        {required && <span className="text-red-500 ml-1">*</span>}
      </label>

      <div className="relative">
        <input
          type={inputType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className={`w-full px-3.5 py-2.5 rounded-lg border-2 transition-all duration-200 font-medium placeholder:text-slate-400 focus:outline-none ${
            error
              ? 'border-red-300 bg-red-50 focus:border-red-500 focus:ring-2 focus:ring-red-200'
              : isValid
                ? 'border-green-300 bg-green-50 focus:border-green-500 focus:ring-2 focus:ring-green-200'
                : 'border-slate-200 bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-200'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        />

        {type === 'password' && (
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 transition-colors"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}

        {error && (
          <AlertCircle className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-red-500 animate-pulse" />
        )}
        {isValid && !error && (
          <Check className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-green-500 animate-bounce" />
        )}
      </div>

      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}
    </div>
  )
}
