import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'

interface ImagePreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  src: string | null
  title?: string
}

export function ImagePreviewDialog({ open, onOpenChange, src, title = 'Image preview' }: ImagePreviewDialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/90 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-50 flex items-center justify-center p-4 outline-none sm:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) onOpenChange(false)
          }}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Full screen image preview</DialogPrimitive.Description>

          {src ? (
            <img
              src={src}
              alt={title}
              className="max-h-[88vh] max-w-[94vw] rounded-lg object-contain shadow-2xl"
            />
          ) : (
            <div className="rounded-lg border border-white/20 bg-white/10 px-5 py-4 text-sm text-white/80">
              Image unavailable. Refresh requests and try again.
            </div>
          )}

          <DialogPrimitive.Close
            className="fixed right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            aria-label="Close image preview"
          >
            <X className="h-5 w-5" />
          </DialogPrimitive.Close>

          {title ? (
            <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1.5 text-sm text-white">
              {title}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
