import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  computeContainedContentRect,
  DetectionOverlay,
  projectBoxToLayer,
} from './DetectionOverlay'

const viewportRect = (left: number, top: number, width: number, height: number) => ({
  left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON() { return this },
})

describe('detection overlay geometry', () => {
  it('accounts for object-contain letterboxing and maps source pixels into the rendered content rect', () => {
    const content = computeContainedContentRect(viewportRect(0, 0, 800, 400), 640, 640)
    expect(content).toBeTruthy()
    expect(content).toEqual({ left: 200, top: 0, width: 400, height: 400 })

    const mapped = projectBoxToLayer({
      box: { x: 100, y: 200, width: 200, height: 100 },
      sourceWidth: 640,
      sourceHeight: 640,
      content,
      layer: { left: 0, top: 0, width: 800, height: 400 },
    })
    expect(mapped).toEqual({ left: 262.5, top: 125, width: 125, height: 62.5 })
  })

  it('does not force off-center plate boxes into the centered scanning guide', () => {
    const content = computeContainedContentRect(viewportRect(0, 0, 1200, 800), 640, 360)
    expect(content).toEqual({ left: 0, top: 62.5, width: 1200, height: 675 })

    const offsetPlate = projectBoxToLayer({
      box: { x: 40, y: 60, width: 120, height: 36 },
      sourceWidth: 640,
      sourceHeight: 360,
      content,
      layer: { left: 0, top: 0, width: 1200, height: 800 },
    })
    expect(offsetPlate).toBeTruthy()
    const plateCenterX = offsetPlate!.left + offsetPlate!.width / 2
    const contentCenterX = content.left + content.width / 2
    expect(plateCenterX).toBeLessThan(contentCenterX - 100)
    expect(offsetPlate!.left).toBeCloseTo(75, 5)
    expect(offsetPlate!.top).toBeCloseTo(62.5 + 112.5, 5)
  })

  it('handles fullscreen/wide containers and vertical letterboxing', () => {
    // Wide fullscreen container with a 4:3 analyzed frame gets left/right letterbox bars.
    const wide = computeContainedContentRect(viewportRect(0, 0, 1920, 1080), 640, 480)
    expect(wide).toEqual({ left: 240, top: 0, width: 1440, height: 1080 })
    // Tall/portrait container gets top/bottom letterbox bars.
    const tall = computeContainedContentRect(viewportRect(0, 0, 400, 800), 1280, 720)
    expect(tall).toEqual({ left: 0, top: 287.5, width: 400, height: 225 })
  })

  it('renders centered scanning guide plus an aligned, documented plate box and readable label', async () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() =>
      viewportRect(0, 0, 800, 400) as DOMRect,
    )
    const { container } = render(
      <DetectionOverlay
        media={null}
        sourceSize={{ width: 640, height: 640 }}
        showGuide
        guideLabel="Plate scanning guide"
        markers={[
          { box: { x: 100, y: 200, width: 200, height: 100 }, label: 'Plate ABC123 98%', tone: 'plate' },
        ]}
      />,
    )

    await waitFor(() => expect(container.querySelector('[data-overlay-box="plate"]')).toBeTruthy())
    const guide = container.querySelector('[data-scanning-guide]') as HTMLDivElement
    const box = container.querySelector('[data-overlay-box="plate"]') as HTMLDivElement
    expect(guide).toBeTruthy()
    expect(box.style.left).toBe('262.5px')
    expect(box.style.top).toBe('125px')
    expect(box.style.width).toBe('125px')
    expect(box.style.height).toBe('62.5px')
    // The plate box is not centered in the guide/content (actual coordinates preserved).
    expect(box.style.left).not.toBe('337.5px')
    // Guide is centered in the rendered content area (content 200..600 => center x 400).
    expect(parseFloat(guide.style.left) + parseFloat(guide.style.width) / 2).toBeCloseTo(400, 5)
    expect(parseFloat(guide.style.top) + parseFloat(guide.style.height) / 2).toBeCloseTo(200, 5)
    expect(screen.getByText('Plate ABC123 98%')).toBeInTheDocument()
    expect(screen.getByText('Plate scanning guide')).toBeInTheDocument()
    const label = container.querySelector('[data-overlay-label]') as HTMLSpanElement
    expect(parseFloat(label.style.top)).toBeLessThan(0)
    rectSpy.mockRestore()
  })

  it('keeps labels readable for boxes near the top edge and draws vehicle/plate markers', async () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() =>
      viewportRect(0, 0, 800, 400) as DOMRect,
    )
    const { container } = render(
      <DetectionOverlay
        media={null}
        sourceSize={{ width: 640, height: 640 }}
        markers={[
          { box: { x: 10, y: 0, width: 100, height: 40 }, label: 'car 91%', tone: 'vehicle' },
          { box: { x: 540, y: 580, width: 90, height: 40 }, label: 'Plate XYZ 95%', tone: 'plate' },
        ]}
      />,
    )
    await waitFor(() => expect(container.querySelectorAll('[data-overlay-box]').length).toBe(2))
    expect(container.querySelector('[data-scanning-guide]')).toBeTruthy()
    const labels = screen.getAllByText(/car 91%|Plate XYZ 95%/)
    expect(labels.length).toBe(2)
    for (const label of labels) expect(label).toBeVisible()
    rectSpy.mockRestore()
  })
})
