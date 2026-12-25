import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { cn } from '@/lib/utils'

export type OverlayBoxInput = { x: number; y: number; width: number; height: number }
export type OverlayMarker = {
  box: OverlayBoxInput
  label: string
  tone?: 'plate' | 'vehicle'
}

type ContentRect = { left: number; top: number; width: number; height: number }
type LayerRect = { left: number; top: number; width: number; height: number }

/** Rect (in viewport coordinates) occupied by object-contain media inside its element. */
export function computeContainedContentRect(mediaRect: { left: number; top: number; width: number; height: number }, intrinsicWidth: number, intrinsicHeight: number): ContentRect | null {
  if (!(mediaRect.width > 0) || !(mediaRect.height > 0) || !(intrinsicWidth > 0) || !(intrinsicHeight > 0)) return null
  const mediaAspect = intrinsicWidth / intrinsicHeight
  let width = mediaRect.width
  let height = width / mediaAspect
  if (height > mediaRect.height) {
    height = mediaRect.height
    width = height * mediaAspect
  }
  return {
    left: mediaRect.left + (mediaRect.width - width) / 2,
    top: mediaRect.top + (mediaRect.height - height) / 2,
    width,
    height,
  }
}

/**
 * Project a detection box from analyzed-frame pixel coordinates into the rendered media content rect.
 * The result is relative to the overlay layer (not the viewport), so it works with scrolling and fullscreen.
 */
export function projectBoxToLayer(args: {
  box: OverlayBoxInput
  sourceWidth: number
  sourceHeight: number
  content: ContentRect
  layer: LayerRect
}): ContentRect | null {
  const { box, sourceWidth, sourceHeight, content, layer } = args
  if (!(box.width > 0) || !(box.height > 0) || !(sourceWidth > 0) || !(sourceHeight > 0)) return null
  const left = content.left - layer.left + (box.x / sourceWidth) * content.width
  const top = content.top - layer.top + (box.y / sourceHeight) * content.height
  const width = (box.width / sourceWidth) * content.width
  const height = (box.height / sourceHeight) * content.height
  if (![left, top, width, height].every(Number.isFinite)) return null
  return { left, top, width, height }
}

type LayerGeometry = { content: ContentRect; layer: LayerRect }

function useMediaGeometry(
  layerRef: RefObject<HTMLDivElement | null>,
  media: HTMLVideoElement | HTMLImageElement | null,
  sourceSize: { width: number; height: number } | undefined,
  tick: number,
) {
  const [geometry, setGeometry] = useState<LayerGeometry | null>(null)
  const sourceW = sourceSize?.width || 0
  const sourceH = sourceSize?.height || 0

  useEffect(() => {
    let raf = 0
    let disposed = false

    const update = () => {
      if (disposed) return
      const layer = layerRef.current
      if (!layer) return
      const layerBounds = layer.getBoundingClientRect()
      if (!(layerBounds.width > 0) || !(layerBounds.height > 0)) {
        setGeometry(null)
        return
      }
      if (!media) {
        // No media element yet: still draw the centered guide once the frame size is known.
        if (sourceW > 0 && sourceH > 0) {
          const content = computeContainedContentRect(layerBounds, sourceW, sourceH)
          setGeometry(prev => {
            if (!content) return null
            if (prev && Math.abs(prev.content.left - content.left) < 0.5 && Math.abs(prev.content.top - content.top) < 0.5 && Math.abs(prev.content.width - content.width) < 0.5 && Math.abs(prev.content.height - content.height) < 0.5) return prev
            return { content, layer: { left: layerBounds.left, top: layerBounds.top, width: layerBounds.width, height: layerBounds.height } }
          })
        } else {
          setGeometry(null)
        }
        return
      }

      const mediaBounds = media.getBoundingClientRect()
      const intrinsicWidth = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth
      const intrinsicHeight = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight
      // Prefer the media's actual intrinsic aspect ratio for object-contain geometry; fall back to the
      // analyzed frame dimensions if the browser has not decoded intrinsic dimensions yet.
      const content = computeContainedContentRect(mediaBounds, intrinsicWidth || sourceW, intrinsicHeight || sourceH)
      if (!content) return
      setGeometry(prev => {
        if (
          prev
          && Math.abs(prev.content.left - content.left) < 0.5
          && Math.abs(prev.content.top - content.top) < 0.5
          && Math.abs(prev.content.width - content.width) < 0.5
          && Math.abs(prev.content.height - content.height) < 0.5
          && Math.abs(prev.layer.left - layerBounds.left) < 0.5
          && Math.abs(prev.layer.top - layerBounds.top) < 0.5
          && Math.abs(prev.layer.width - layerBounds.width) < 0.5
          && Math.abs(prev.layer.height - layerBounds.height) < 0.5
        ) return prev
        return {
          content,
          layer: { left: layerBounds.left, top: layerBounds.top, width: layerBounds.width, height: layerBounds.height },
        }
      })
    }

    const scheduleUpdate = () => {
      if (raf) return
      raf = window.requestAnimationFrame(() => { raf = 0; update() })
    }

    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleUpdate) : null
    if (layerRef.current && observer) observer.observe(layerRef.current)
    if (media && observer) observer.observe(media)
    window.addEventListener('resize', scheduleUpdate)
    document.addEventListener('fullscreenchange', scheduleUpdate)
    const mediaEvents = ['loadedmetadata', 'loadeddata', 'canplay', 'resize', 'load']
    for (const eventName of mediaEvents) media?.addEventListener(eventName, scheduleUpdate)
    // Catches fullscreen transitions, stream attachment, and layout changes from tab/panel changes.
    const interval = window.setInterval(update, 180)

    return () => {
      disposed = true
      if (raf) window.cancelAnimationFrame(raf)
      observer?.disconnect()
      window.removeEventListener('resize', scheduleUpdate)
      document.removeEventListener('fullscreenchange', scheduleUpdate)
      for (const eventName of mediaEvents) media?.removeEventListener(eventName, scheduleUpdate)
      window.clearInterval(interval)
    }
  }, [layerRef, media, sourceW, sourceH, tick])

  return geometry
}

function labelPlacement(args: {
  rect: ContentRect
  content: ContentRect
  layer: LayerRect
  label: string
}): { style: CSSProperties; inside: boolean } {
  const { rect, content, layer, label } = args
  const contentLeft = content.left - layer.left
  const contentTop = content.top - layer.top
  const contentRight = contentLeft + content.width
  const contentBottom = contentTop + content.height
  const maxWidth = Math.max(72, Math.min(240, content.width - 12))
  const estimatedWidth = Math.min(maxWidth, label.length * 6.4 + 20)
  const clampedLeft = Math.max(contentLeft + 6, Math.min(rect.left, contentRight - 6 - estimatedWidth))
  const labelLeftRelativeToBox = clampedLeft - rect.left

  const aboveTop = rect.top - 25
  const belowTop = rect.top + rect.height + 5
  if (rect.top >= contentTop + 27) {
    return { style: { left: labelLeftRelativeToBox, top: aboveTop - rect.top, maxWidth }, inside: false }
  }
  if (belowTop + 22 <= contentBottom) {
    return { style: { left: labelLeftRelativeToBox, top: belowTop - rect.top, maxWidth }, inside: false }
  }
  // Very tall box: place the label inside the box top-left so it stays readable.
  return { style: { left: 4, top: 3, maxWidth: Math.max(48, rect.width - 8) }, inside: true }
}

function ScanningGuide({ content, layer, label }: { content: ContentRect; layer: LayerRect; label?: string }) {
  const contentW = content.width
  const contentH = content.height
  if (!(contentW > 20) || !(contentH > 20)) return null
  const guideW = Math.max(120, Math.min(420, contentW * 0.34))
  const guideH = Math.max(52, Math.min(132, contentH * 0.22))
  const centerX = content.left - layer.left + contentW / 2
  const centerY = content.top - layer.top + contentH / 2
  const left = centerX - guideW / 2
  const top = centerY - guideH / 2
  const corner = 'pointer-events-none absolute h-4 w-4 border-sky-300/90'
  return (
    <div
      data-scanning-guide
      aria-hidden="true"
      className="pointer-events-none absolute rounded-md border border-dashed border-white/35 bg-white/[0.025] shadow-[inset_0_0_24px_rgba(125,211,252,0.06)]"
      style={{ left, top, width: guideW, height: guideH }}
    >
      <span className={cn(corner, 'left-0 top-0 rounded-tl border-l-2 border-t-2')} />
      <span className={cn(corner, 'right-0 top-0 rounded-tr border-r-2 border-t-2')} />
      <span className={cn(corner, 'bottom-0 left-0 rounded-bl border-b-2 border-l-2')} />
      <span className={cn(corner, 'bottom-0 right-0 rounded-br border-b-2 border-r-2')} />
      <span className="gateguard-scanline pointer-events-none absolute left-2 right-2 h-px bg-sky-300/80 shadow-[0_0_8px_rgba(125,211,252,0.85)]" />
      <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 select-none text-[10px] font-medium uppercase tracking-[0.16em] text-white/55">
        Plate capture area
      </span>
      {label && (
        <span className="pointer-events-none absolute -top-6 left-1/2 max-w-[260px] -translate-x-1/2 truncate rounded bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white/85">
          {label}
        </span>
      )}
    </div>
  )
}

/**
 * Shared overlay layer for the live monitor and upload preview. It renders:
 *  - a centered scanning guide (visual only, never used as the plate coordinate system), and
 *  - actual detection boxes aligned to the rendered media content rect.
 */
export function DetectionOverlay({
  media,
  sourceSize,
  markers,
  tick = 0,
  showGuide = true,
  guideLabel,
  className,
}: {
  media: HTMLVideoElement | HTMLImageElement | null
  sourceSize?: { width: number; height: number }
  markers: OverlayMarker[]
  tick?: number
  showGuide?: boolean
  guideLabel?: string
  className?: string
}) {
  const layerRef = useRef<HTMLDivElement | null>(null)
  const geometry = useMediaGeometry(layerRef, media, sourceSize, tick)

  const resolvedSource = useMemo(() => {
    if (sourceSize && sourceSize.width > 0 && sourceSize.height > 0) return sourceSize
    if (media instanceof HTMLVideoElement && media.videoWidth > 0 && media.videoHeight > 0) {
      return { width: media.videoWidth, height: media.videoHeight }
    }
    if (media instanceof HTMLImageElement && media.naturalWidth > 0 && media.naturalHeight > 0) {
      return { width: media.naturalWidth, height: media.naturalHeight }
    }
    return null
  }, [sourceSize, media])

  const renderedMarkers = geometry && resolvedSource
    ? markers.map((marker, index) => {
      const rect = projectBoxToLayer({
        box: marker.box,
        sourceWidth: resolvedSource.width,
        sourceHeight: resolvedSource.height,
        content: geometry.content,
        layer: geometry.layer,
      })
      if (!rect) return null
      const isPlate = marker.tone === 'plate'
      const placement = labelPlacement({ rect, content: geometry.content, layer: geometry.layer, label: marker.label })
      return (
        <div
          key={`${marker.tone || 'box'}-${index}`}
          data-overlay-box={marker.tone || 'vehicle'}
          className={cn(
            'absolute rounded-sm border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.28)]',
            isPlate ? 'border-sky-400 bg-sky-400/[0.04]' : 'border-emerald-400/90 bg-emerald-400/[0.03]',
          )}
          style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
        >
          <span
            data-overlay-label
            className={cn(
              'absolute block overflow-hidden text-ellipsis whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold leading-4 shadow-sm backdrop-blur-[1px]',
              placement.inside ? 'bg-slate-950/80' : '',
              isPlate ? 'bg-sky-950/85 text-sky-100' : 'bg-emerald-950/85 text-emerald-100',
            )}
            style={placement.style}
          >
            {marker.label}
          </span>
        </div>
      )
    })
    : null

  return (
    <div ref={layerRef} data-detection-overlay className={cn('pointer-events-none absolute inset-0 z-10 overflow-hidden', className)}>
      {geometry && showGuide && <ScanningGuide content={geometry.content} layer={geometry.layer} label={guideLabel} />}
      {renderedMarkers}
    </div>
  )
}

export function markersFromEvent(event: {
  boxes?: Array<{ classLabel: string; confidence: number; x: number; y: number; width: number; height: number }>
  plate?: { boxes?: Array<{ label?: string; confidence?: number; x: number; y: number; width: number; height: number }>; plateNumber?: string | null }
} | null | undefined): OverlayMarker[] {
  if (!event) return []
  const markers: OverlayMarker[] = []
  for (const box of event.boxes || []) {
    markers.push({
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      label: `${box.classLabel || 'Vehicle'} ${Math.round((box.confidence || 0) * 100)}%`,
      tone: 'vehicle',
    })
  }
  for (const box of event.plate?.boxes || []) {
    const confidence = box.confidence != null ? ` ${Math.round((Number(box.confidence) || 0) * 100)}%` : ''
    const plate = event.plate?.plateNumber ? ` ${event.plate.plateNumber}` : ''
    markers.push({
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      label: `Plate${plate}${confidence}`,
      tone: 'plate',
    })
  }
  return markers
}
