'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Warns before unsaved BOM editor work is lost. `requestLeave` is for the editor's own Cancel;
 * browser unload/refresh and in-app link clicks (sidebar etc.) are intercepted while `dirty`.
 * Call `markSaved()` right before leaving after a successful save so no prompt appears.
 */
export function useUnsavedChangesGuard(dirty: boolean, onLeave: () => void) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const pendingHref = useRef<string | null>(null)
  const savedRef = useRef(false)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty

  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (!dirtyRef.current || savedRef.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    function onClick(e: MouseEvent) {
      if (!dirtyRef.current || savedRef.current) return
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const anchor = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
      const url = new URL(anchor.href, window.location.href)
      if (url.origin !== window.location.origin) return
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      e.preventDefault()
      e.stopPropagation()
      pendingHref.current = url.pathname + url.search + url.hash
      setOpen(true)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [])

  const requestLeave = useCallback(() => {
    if (dirtyRef.current && !savedRef.current) {
      pendingHref.current = null
      setOpen(true)
      return
    }
    onLeave()
  }, [onLeave])

  const markSaved = useCallback(() => {
    savedRef.current = true
  }, [])

  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Discard unsaved changes?</DialogTitle>
          <DialogDescription>
            You have changes in this BOM that have not been saved. If you discard them, nothing is saved and no revision is
            created.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Stay on this page
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              setOpen(false)
              savedRef.current = true
              const href = pendingHref.current
              pendingHref.current = null
              if (href) router.push(href)
              else onLeave()
            }}
          >
            Discard changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  return { requestLeave, markSaved, dialog }
}
