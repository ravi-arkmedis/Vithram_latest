'use client'

import { useState, useCallback } from 'react'

export interface Toast {
  id: string
  type: 'success' | 'error' | 'info'
  message: string
  duration?: number
}

const toastState: Toast[] = []
let listeners: ((toasts: Toast[]) => void)[] = []
let nextId = 0

export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>(toastState)

  const subscribe = useCallback((callback: (toasts: Toast[]) => void) => {
    listeners.push(callback)
    return () => {
      listeners = listeners.filter(l => l !== callback)
    }
  }, [])

  subscribe((newToasts) => {
    setToasts(newToasts)
  })

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string, duration = 3000) => {
    const id = `toast-${nextId++}`
    const toast: Toast = { id, type, message, duration }
    toastState.push(toast)
    listeners.forEach(l => l([...toastState]))

    if (duration > 0) {
      setTimeout(() => {
        toastState.splice(toastState.findIndex(t => t.id === id), 1)
        listeners.forEach(l => l([...toastState]))
      }, duration)
    }
  }, [])

  return {
    toasts,
    success: (msg: string) => showToast('success', msg),
    error: (msg: string) => showToast('error', msg),
    info: (msg: string) => showToast('info', msg),
  }
}
