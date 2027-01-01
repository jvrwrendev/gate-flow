import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { detectionApi } from '@/services/detectionApi'
import { Skeleton } from '@/components/ui/Skeleton'

// Authenticated capture images are fetched as blobs (an <img> tag cannot send the bearer token).
// Cache object URLs per path so polling the history table does not repeatedly download images.
const blobUrlCache = new Map<string, Promise<string>>()

function resolveImage(src: string): Promise<string> {
  if (/^(data:|blob:|https?:)/i.test(src)) return Promise.resolve(src)
  const cached = blobUrlCache.get(src)
  if (cached) return cached
  const request = detectionApi.imageBlob(src).then((blob) => URL.createObjectURL(blob))
  request.catch(() => {
    if (blobUrlCache.get(src) === request) blobUrlCache.delete(src)
  })
  blobUrlCache.set(src, request)
  return request
}

export function CaptureImage({
  src,
  alt,
  className,
  placeholderClassName,
  onClick,
  title,
  fallbackText = 'No image',
}: {
  src?: string | null
  alt: string
  className?: string
  placeholderClassName?: string
  onClick?: () => void
  title?: string
  fallbackText?: string
}) {
  const [resolved, setResolved] = useState<string | null>(() => (src && /^(data:|blob:|https?:)/i.test(src) ? src : null))
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(Boolean(src))

  useEffect(() => {
    let cancelled = false
    if (!src) {
      setResolved(null)
      setFailed(false)
      setLoading(false)
      return
    }
    if (/^(data:|blob:|https?:)/i.test(src)) {
      setResolved(src)
      setFailed(false)
      setLoading(false)
      return
    }
    setLoading(true)
    setFailed(false)
    resolveImage(src)
      .then((url) => {
        if (cancelled) return
        setResolved(url)
        setFailed(false)
      })
      .catch(() => {
        if (cancelled) return
        setResolved(null)
        setFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [src])

  if (!src || failed) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 rounded border border-dashed border-slate-200 bg-slate-50 text-center text-[10px] text-slate-400',
          className,
          placeholderClassName,
        )}
        title={title || fallbackText}
      >
        <ImageOff className="h-4 w-4" />
        <span>{fallbackText}</span>
      </div>
    )
  }

  if (loading && !resolved) {
    return <Skeleton className={cn('rounded border border-slate-200', className)} title={title || alt} aria-label={`Loading ${alt}`} />
  }

  return (
    <img
      src={resolved || undefined}
      alt={alt}
      title={title}
      onClick={onClick}
      className={cn(className, onClick && 'cursor-pointer')}
      onError={() => setFailed(true)}
    />
  )
}
