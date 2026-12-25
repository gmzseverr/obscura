import type { Photo } from '../types'
import {
  drawPaperTexture,
  formatStripDate,
  STRIP_LAYOUT,
} from './photoProcessing'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () =>
      reject(new Error('Failed to load one of the captured photos for export.'))
    img.src = src
  })
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode photo strip as JPEG.'))
          return
        }
        resolve(blob)
      },
      'image/jpeg',
      quality
    )
  })
}

async function waitForFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 400)),
    ])
  } catch {
    // Fall back to system monospace silently
  }
}

export async function downloadPhotoStrip(photos: Photo[]): Promise<void> {
  if (photos.length === 0) {
    throw new Error('No photos available to download.')
  }

  const { photoSize, padding, gap, footerHeight } = STRIP_LAYOUT
  const width = photoSize + padding * 2
  const height =
    padding * 2 +
    photos.length * photoSize +
    (photos.length - 1) * gap +
    footerHeight

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Could not initialize canvas context for export.')
  }

  // Load all images before painting so failures abort cleanly
  const images = await Promise.all(photos.map((photo) => loadImage(photo.dataUrl)))
  await waitForFonts()

  // Matte vintage paper background
  drawPaperTexture(ctx, width, height)

  // Draw already-processed 1:1 frames directly for exact preview parity
  images.forEach((img, index) => {
    const x = padding
    const y = padding + index * (photoSize + gap)

    // Subtle dark hairline border matching analog photo frame
    ctx.fillStyle = '#111111'
    ctx.fillRect(x, y, photoSize, photoSize)
    ctx.drawImage(img, x, y, photoSize, photoSize)
  })

  // Footer preserves the original capture timestamp
  const captureDate = photos[0]?.timestamp
    ? new Date(photos[0].timestamp)
    : new Date()
  const dateText = formatStripDate(captureDate)

  const footerTop = height - footerHeight
  const centerX = width / 2

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  ctx.font = '400 24px "IBM Plex Mono", "Courier New", monospace'
  ctx.fillStyle = '#4f4f4b'
  ctx.fillText(dateText, centerX, footerTop + footerHeight * 0.42)

  ctx.font = '400 18px "IBM Plex Mono", "Courier New", monospace'
  ctx.fillStyle = '#8b8b85'
  ctx.fillText('OBSCURA', centerX, footerTop + footerHeight * 0.72)

  const blob = await canvasToJpegBlob(canvas, 0.92)
  const objectUrl = URL.createObjectURL(blob)

  try {
    const link = document.createElement('a')
    const fileStamp = captureDate.toISOString().slice(0, 10)
    link.download = `obscura-${fileStamp}-${Date.now()}.jpg`
    link.href = objectUrl
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    // Delay revocation slightly so browsers (notably Safari) finish reading the blob
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  }
}