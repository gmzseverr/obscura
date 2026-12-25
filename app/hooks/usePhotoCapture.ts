"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CAPTURE_CONFIG,
  renderProcessedFrameToDataUrl,
  STRIP_LAYOUT,
} from '../lib/photoProcessing'
import type { Photo } from '../types'

interface CaptureCallbacks {
  onCountdown: (count: number) => void
  onFlash: () => void
  onFrameCaptured?: (count: number) => void
  onComplete: (photos: Photo[]) => void
  onError?: (message: string) => void
}

function createPhotoId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `photo-${Date.now()}-${index}`
}

export function usePhotoCapture(
  videoRef: React.RefObject<HTMLVideoElement | null>
) {
  const [isCapturing, setIsCapturing] = useState(false)
  const [capturedCount, setCapturedCount] = useState(0)

  const mountedRef = useRef(true)
  const isCapturingRef = useRef(false)
  const sessionIdRef = useRef(0)
  const pendingTimersRef = useRef<Set<() => void>>(new Set())

  const clearPendingTimers = useCallback(() => {
    pendingTimersRef.current.forEach((cancel) => cancel())
    pendingTimersRef.current.clear()
  }, [])

  const sleep = useCallback((ms: number, sessionId: number): Promise<boolean> => {
    return new Promise((resolve) => {
      if (!mountedRef.current || sessionId !== sessionIdRef.current) {
        resolve(false)
        return
      }

      let timeoutId: ReturnType<typeof setTimeout> | null = null

      const cancel = () => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId)
          timeoutId = null
        }
        resolve(false)
      }

      pendingTimersRef.current.add(cancel)

      timeoutId = setTimeout(() => {
        pendingTimersRef.current.delete(cancel)
        timeoutId = null
        resolve(mountedRef.current && sessionId === sessionIdRef.current)
      }, ms)
    })
  }, [])

  const cancelCapture = useCallback(() => {
    sessionIdRef.current += 1
    clearPendingTimers()
    isCapturingRef.current = false

    if (mountedRef.current) {
      setIsCapturing(false)
      setCapturedCount(0)
    }
  }, [clearPendingTimers])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      sessionIdRef.current += 1
      clearPendingTimers()
      isCapturingRef.current = false
    }
  }, [clearPendingTimers])

  const startCapture = useCallback(
    async ({
      onCountdown,
      onFlash,
      onFrameCaptured,
      onComplete,
      onError,
    }: CaptureCallbacks) => {
      if (isCapturingRef.current) return

      const video = videoRef.current
      if (
        !video ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        video.videoWidth === 0 ||
        video.videoHeight === 0
      ) {
        onError?.('Camera is not ready yet. Please wait a moment and try again.')
        return
      }

      const sessionId = ++sessionIdRef.current
      const isActiveSession = () =>
        mountedRef.current && sessionId === sessionIdRef.current

      isCapturingRef.current = true
      setIsCapturing(true)
      setCapturedCount(0)

      const capturedPhotos: Photo[] = []

      try {
        for (let i = 0; i < CAPTURE_CONFIG.frameCount; i++) {
          for (let count = CAPTURE_CONFIG.countdownSeconds; count > 0; count--) {
            if (!isActiveSession()) return
            onCountdown(count)
            const ok = await sleep(1000, sessionId)
            if (!ok) return
          }

          if (!isActiveSession()) return
          onCountdown(0)
          onFlash()

          const readyAfterFlash = await sleep(
            CAPTURE_CONFIG.preCaptureDelayMs,
            sessionId
          )
          if (!readyAfterFlash) return

          const currentVideo = videoRef.current
          const dataUrl = currentVideo
            ? renderProcessedFrameToDataUrl(currentVideo, {
                size: STRIP_LAYOUT.photoSize,
                mirror: true,
                seed: Date.now() + i * 997,
              })
            : null

          if (!dataUrl) {
            if (isActiveSession()) {
              onError?.(
                'Failed to capture a frame because the camera stream was interrupted. Please try again.'
              )
            }
            return
          }

          const photo: Photo = {
            id: createPhotoId(i),
            dataUrl,
            timestamp: new Date(),
          }

          capturedPhotos.push(photo)

          if (!isActiveSession()) return
          setCapturedCount(capturedPhotos.length)
          onFrameCaptured?.(capturedPhotos.length)

          if (i < CAPTURE_CONFIG.frameCount - 1) {
            const ok = await sleep(CAPTURE_CONFIG.interShotDelayMs, sessionId)
            if (!ok) return
          }
        }

        if (
          isActiveSession() &&
          capturedPhotos.length === CAPTURE_CONFIG.frameCount
        ) {
          onComplete(capturedPhotos)
        }
      } catch (err) {
        console.error('Capture sequence error:', err)
        if (isActiveSession()) {
          onError?.('An unexpected error occurred during capture. Please try again.')
        }
      } finally {
        if (sessionId === sessionIdRef.current) {
          isCapturingRef.current = false
          if (mountedRef.current) {
            onCountdown(0)
            setIsCapturing(false)
          }
        }
      }
    },
    [sleep, videoRef]
  )

  return {
    isCapturing,
    capturedCount,
    startCapture,
    cancelCapture,
  }
}