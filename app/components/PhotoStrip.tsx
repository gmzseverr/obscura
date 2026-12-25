"use client"

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { Photo } from '../types'
import { formatStripDate, STRIP_LAYOUT } from '../lib/photoProcessing'

interface PhotoStripProps {
  photos: Photo[]
  onDownload: () => Promise<void> | void
  onRetake: () => void
}

export default function PhotoStrip({
  photos,
  onDownload,
  onRetake,
}: PhotoStripProps) {
  const containerRef = useRef<HTMLElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const buttonsRef = useRef<HTMLDivElement>(null)

  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  useEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline()

      tl.fromTo(
        stripRef.current,
        {
          y: -600,
          rotation: 0,
          opacity: 0,
        },
        {
          y: 0,
          rotation: -1.5,
          opacity: 1,
          duration: 1.8,
          ease: 'elastic.out(1, 0.6)',
        }
      )

      tl.fromTo(
        buttonsRef.current,
        {
          opacity: 0,
          y: 20,
        },
        {
          opacity: 1,
          y: 0,
          duration: 0.5,
          ease: 'power2.out',
        },
        '-=0.5'
      )
    }, containerRef)

    return () => ctx.revert()
  }, [])

  const captureDate = photos[0]?.timestamp
    ? new Date(photos[0].timestamp)
    : new Date()
  const formattedDate = formatStripDate(captureDate)

  const handleDownloadClick = async () => {
    if (isDownloading) return
    setDownloadError(null)
    setIsDownloading(true)

    try {
      await onDownload()
    } catch (err) {
      console.error('Download strip error:', err)
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'Failed to export photo strip. Please try again.'
      )
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <main
      ref={containerRef}
      className="relative min-h-screen flex items-center justify-center bg-[#0d0d0d] overflow-x-hidden py-6"
    >
      {/* Analog Effects */}
      <div className="analog-overlay" />
      <div className="vignette" />
      <div className="scanlines" />

      <div className="relative z-10 w-full flex flex-col items-center justify-center gap-3 px-4">
        {/* Photo Strip — renders pre-processed frames matching exported JPEG 1:1 */}
        <div
          ref={stripRef}
          className="relative shadow-2xl opacity-0 flex-shrink-0 overflow-hidden"
          style={{
            backgroundColor: STRIP_LAYOUT.paperColor,
            width: 'clamp(132px, 16vw, 156px)',
            padding: '10px 8px 8px',
          }}
        >
          {/* Subtle matte paper fiber texture matching canvas export */}
          <div
            className="absolute inset-0 pointer-events-none opacity-45"
            style={{
              backgroundImage: `repeating-linear-gradient(
                90deg,
                transparent,
                rgba(0, 0, 0, 0.015) 1px,
                transparent 6px
              )`,
            }}
          />

          {/* Photos — exact pixels match the downloaded JPEG */}
          <div className="relative space-y-1.5">
            {photos.map((photo, index) => (
              <div
                key={photo.id}
                className="relative w-full bg-[#111111] overflow-hidden"
                style={{ aspectRatio: '1/1' }}
              >
                <img
                  src={photo.dataUrl}
                  alt={`Photo ${index + 1}`}
                  className="w-full h-full object-cover block"
                />
              </div>
            ))}
          </div>

          {/* Footer — preserves original capture timestamp */}
          <div className="relative mt-2 text-center">
            <p className="font-mono text-[7px] tracking-[1px] text-[#4f4f4b]">
              {formattedDate}
            </p>
            <p className="font-mono text-[6px] tracking-[1.5px] text-[#8b8b85] mt-0.5">
              OBSCURA
            </p>
          </div>
        </div>

        {/* Inline export error */}
        {downloadError && (
          <p
            role="alert"
            className="text-red-400 font-mono text-[10px] tracking-wide text-center max-w-xs"
          >
            {downloadError}
          </p>
        )}

        {/* Buttons - Compact */}
        <div
          ref={buttonsRef}
          className="flex gap-2.5 z-20 opacity-0 flex-shrink-0"
        >
          <button
            type="button"
            onClick={handleDownloadClick}
            disabled={isDownloading}
            className="group relative cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="absolute -inset-0.5 bg-white/10 blur-sm opacity-0 group-hover:group-enabled:opacity-100 transition" />
            <div className="relative px-4 py-1.5 border border-white/40 group-hover:group-enabled:border-white transition">
              <span className="block text-[10px] tracking-[0.2em] font-mono text-white/80 group-hover:group-enabled:text-white">
                {isDownloading ? 'SAVING...' : 'DOWNLOAD'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onRetake}
            disabled={isDownloading}
            className="group relative cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="absolute -inset-0.5 bg-white/10 blur-sm opacity-0 group-hover:group-enabled:opacity-100 transition" />
            <div className="relative px-4 py-1.5 border border-white/40 group-hover:group-enabled:border-white transition">
              <span className="block text-[10px] tracking-[0.2em] font-mono text-white/80 group-hover:group-enabled:text-white">
                RETAKE
              </span>
            </div>
          </button>
        </div>
      </div>
    </main>
  )
}