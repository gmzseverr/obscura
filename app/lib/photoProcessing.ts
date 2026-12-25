export const CAPTURE_CONFIG = {
  frameCount: 4,
  countdownSeconds: 3,
  interShotDelayMs: 1500,
  preCaptureDelayMs: 100,
  flashDurationMs: 300,
} as const

export const STRIP_LAYOUT = {
  photoSize: 800,
  padding: 56,
  gap: 36,
  footerHeight: 112,
  paperColor: '#f4f2ec',
} as const

/**
 * CSS preview filter tuned to match the softer pixel-level analog film
 * processing applied during capture in `applyAnalogFilmFilter`.
 */
export const FILM_FILTER_CSS =
  'grayscale(1) contrast(1.18) brightness(1.03) sepia(0.06)'

export interface CropRect {
  sx: number
  sy: number
  sw: number
  sh: number
}

export interface ProcessFrameOptions {
  size?: number
  mirror?: boolean
  seed?: number
}

/**
 * Computes a centered `object-cover` crop rectangle so frames preserve
 * their natural aspect ratio without stretching.
 */
export function computeCenterCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number
): CropRect {
  const sourceRatio = sourceWidth / sourceHeight
  const targetRatio = targetWidth / targetHeight

  if (sourceRatio > targetRatio) {
    const sw = sourceHeight * targetRatio
    return {
      sx: (sourceWidth - sw) / 2,
      sy: 0,
      sw,
      sh: sourceHeight,
    }
  }

  const sh = sourceWidth / targetRatio
  return {
    sx: 0,
    sy: (sourceHeight - sh) / 2,
    sw: sourceWidth,
    sh,
  }
}

export function formatStripDate(date: Date): string {
  const month = date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()
  const day = String(date.getDate()).padStart(2, '0')
  const year = date.getFullYear()
  return `${month} ${day}, ${year}`
}

function createSeededRandom(seed: number): () => number {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value
}

/**
 * Applies a soft, natural silver-gelatin B&W film treatment with fine
 * monochrome grain directly to canvas pixel data so results are identical
 * across browsers (including Safari/iOS where `ctx.filter` can be absent).
 */
export function applyAnalogFilmFilter(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seed = 1
): void {
  const imageData = ctx.getImageData(0, 0, width, height)
  const data = imageData.data
  const rand = createSeededRandom(seed)

  // Soft tone parameters: gentle midtone contrast, lifted matte shadows,
  // rolled highlights, and a whisper of warm paper tone.
  const contrast = 1.18
  const shadowFloor = 12
  const highlightCeiling = 246
  const toneRange = (highlightCeiling - shadowFloor) / 255
  const grainAmount = 9

  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]

    // Normalize and apply gentle contrast around mid-gray
    let value = (luma - 128) * contrast + 128
    value = clampByte(value)

    // Subtle analog S-curve (soft toe & shoulder)
    const n = value / 255
    const curved = n * 0.65 + (n * n * (3 - 2 * n)) * 0.35

    // Map into matte print range and add restrained, fine film grain
    const grain = (rand() - 0.5) * grainAmount
    const base = shadowFloor + curved * 255 * toneRange + grain

    data[i] = clampByte(base + 2)
    data[i + 1] = clampByte(base + 1)
    data[i + 2] = clampByte(base - 2)
  }

  ctx.putImageData(imageData, 0, 0)
}

/**
 * Draws a subtle radial vignette onto a rectangular photo region.
 */
export function drawPhotoVignette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  strength = 0.32
): void {
  const cx = x + width / 2
  const cy = y + height / 2
  const innerRadius = Math.min(width, height) * 0.36
  const outerRadius = Math.hypot(width, height) * 0.56

  const gradient = ctx.createRadialGradient(
    cx,
    cy,
    innerRadius,
    cx,
    cy,
    outerRadius
  )
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
  gradient.addColorStop(1, `rgba(10, 10, 10, ${strength})`)

  ctx.fillStyle = gradient
  ctx.fillRect(x, y, width, height)
}

/**
 * Draws a restrained matte paper fiber/grain texture for the strip background.
 */
export function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seed = 42
): void {
  ctx.fillStyle = STRIP_LAYOUT.paperColor
  ctx.fillRect(0, 0, width, height)

  const rand = createSeededRandom(seed)

  // Very subtle vertical fiber lines matching the analog strip card
  ctx.save()
  ctx.fillStyle = 'rgba(0, 0, 0, 0.012)'
  for (let x = 0; x < width; x += 6) {
    if (rand() > 0.45) {
      ctx.fillRect(x, 0, 1, height)
    }
  }

  // Light paper speckles (kept sparse so the card stays clean)
  const speckCount = Math.floor((width * height) / 1400)
  for (let i = 0; i < speckCount; i++) {
    const px = rand() * width
    const py = rand() * height
    const size = rand() > 0.85 ? 2 : 1
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(0, 0, 0, 0.025)' : 'rgba(255, 255, 255, 0.04)'
    ctx.fillRect(px, py, size, size)
  }
  ctx.restore()
}

/**
 * Captures the current video frame as a center-cropped square PNG data URL
 * with the unified analog B&W film treatment baked in.
 * Returns null if the video element is not ready to produce a valid frame.
 */
export function renderProcessedFrameToDataUrl(
  video: HTMLVideoElement,
  options: ProcessFrameOptions = {}
): string | null {
  const { size = STRIP_LAYOUT.photoSize, mirror = true, seed = Date.now() } =
    options

  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return null
  }

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size

  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  const { sx, sy, sw, sh } = computeCenterCrop(
    video.videoWidth,
    video.videoHeight,
    size,
    size
  )

  ctx.save()
  if (mirror) {
    ctx.translate(size, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, size, size)
  ctx.restore()

  applyAnalogFilmFilter(ctx, size, size, seed)
  drawPhotoVignette(ctx, 0, 0, size, size, 0.32)

  // Export intermediate frames as lossless PNG to avoid double JPEG compression
  return canvas.toDataURL('image/png')
}
