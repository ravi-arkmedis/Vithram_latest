'use client'

import React, { useEffect } from 'react'
import { CheckCircle2, X } from 'lucide-react'

interface SuccessConfirmationProps {
  title: string
  message: string
  actionLabel?: string
  onAction?: () => void
  onClose?: () => void
  autoClose?: number
}

export function SuccessConfirmation({
  title,
  message,
  actionLabel,
  onAction,
  onClose,
  autoClose = 5000,
}: SuccessConfirmationProps) {
  useEffect(() => {
    if (autoClose) {
      const timer = setTimeout(() => {
        onClose?.()
      }, autoClose)
      return () => clearTimeout(timer)
    }
  }, [autoClose, onClose])

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-8 relative animate-fade-in">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Success icon with animation */}
        <div className="flex justify-center mb-6">
          <div className="relative">
            <div className="absolute inset-0 bg-green-200 rounded-full animate-pulse opacity-50"></div>
            <CheckCircle2 className="w-16 h-16 text-green-500 relative animate-bounce" />
          </div>
        </div>

        {/* Content */}
        <h2 className="text-2xl font-bold text-slate-900 text-center mb-2">{title}</h2>
        <p className="text-slate-600 text-center mb-6">{message}</p>

        {/* Action button */}
        {actionLabel && (
          <button
            onClick={onAction}
            className="w-full bg-green-600 hover:bg-green-700 active:bg-green-800 text-white font-semibold py-3 rounded-lg transition-all duration-200 shadow-sm hover:shadow-md"
          >
            {actionLabel}
          </button>
        )}

        {/* Progress bar */}
        {autoClose && (
          <div className="mt-6 h-1 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-green-500 rounded-full animate-countdown"
              style={{ animationDuration: `${autoClose}ms` }}
            ></div>
          </div>
        )}
      </div>
    </div>
  )
}
