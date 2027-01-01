import { useEffect, useState } from 'react'
import { api } from '@/services/api'
import { Skeleton } from '@/components/ui/Skeleton'
import { cn } from '@/lib/utils'

// Camera snapshots are protected by the same optional API bearer token as the rest of /api.
// An <img> cannot add an Authorization header, so fetch the snapshot as a blob first.
export function SnapshotImage({
  src,
  alt,
  className,
  imageRef,
  onLoad,
  onError,
}: {
  src: string
  alt: string
  className?: string
  imageRef?: (node: HTMLImageElement | null) => void
  onLoad?: (event: React.SyntheticEvent<HTMLImageElement>) => void
  onError?: () => void
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    setBlobUrl(null)
    setLoadedSrc(null)
    if (!src) return
    api.getBlob(src)
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setBlobUrl(objectUrl)
        setLoadedSrc(src)
      })
      .catch(() => {
        if (cancelled) return
        setLoadedSrc(src)
        setBlobUrl(null)
        onError?.()
      })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // onError is intentionally not a dependency: snapshot source changes are what should refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  const loading = loadedSrc !== src
  return (
    <>
      {loading && (
        <Skeleton
          className="absolute inset-0 rounded-none border-0 bg-slate-800"
          aria-label={`Loading ${alt}`}
        />
      )}
      <img
        ref={imageRef}
        src={blobUrl || undefined}
        alt={alt}
        className={cn(className, 'transition-opacity duration-200', loading && 'opacity-0')}
        data-snapshot-state={loading ? 'loading' : blobUrl ? 'loaded' : 'error'}
        onLoad={onLoad}
        onError={() => { if (blobUrl) onError?.() }}
      />
    </>
  )
}
