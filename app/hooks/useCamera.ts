"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import type { CameraState } from '../types'

function stopStreamTracks(stream: MediaStream | null) {
  if (!stream) return
  stream.getTracks().forEach((track) => {
    track.stop()
  })
}

function getCameraErrorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Camera permission was denied. Please allow camera access in your browser settings and try again.'
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No camera was found on this device. Connect a camera and try again.'
      case 'NotReadableError':
      case 'TrackStartError':
        return 'Your camera is already in use by another application. Close it and try again.'
      case 'OverconstrainedError':
      case 'ConstraintNotSatisfiedError':
        return 'Your camera does not support the requested video settings.'
      case 'SecurityError':
        return 'Camera access is blocked in this browser context. Please use HTTPS or localhost.'
      case 'AbortError':
        return 'Camera initialization was interrupted. Please try again.'
      default:
        return `Unable to access camera (${err.name}). Please check permissions and try again.`
    }
  }

  return 'Unable to access camera. Please allow camera permission and try again.'
}

export function useCamera() {
  const [cameraState, setCameraState] = useState<CameraState>({
    stream: null,
    error: null,
    isActive: false,
  })
  const [isLoading, setIsLoading] = useState(false)
  const [isReady, setIsReady] = useState(false)

  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const mountedRef = useRef(true)
  const attemptIdRef = useRef(0)

  const stopCamera = useCallback(() => {
    attemptIdRef.current += 1
    stopStreamTracks(streamRef.current)
    streamRef.current = null

    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    if (mountedRef.current) {
      setIsLoading(false)
      setIsReady(false)
      setCameraState({
        stream: null,
        error: null,
        isActive: false,
      })
    }
  }, [])

  const startCamera = useCallback(async () => {
    const attemptId = ++attemptIdRef.current

    // Release any previous stream before requesting a new one
    stopStreamTracks(streamRef.current)
    streamRef.current = null

    if (videoRef.current) {
      videoRef.current.srcObject = null
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      if (mountedRef.current) {
        setIsLoading(false)
        setIsReady(false)
        setCameraState({
          stream: null,
          error:
            'Camera access is unavailable. Make sure you are using HTTPS or localhost in a supported browser.',
          isActive: false,
        })
      }
      return
    }

    if (mountedRef.current) {
      setIsLoading(true)
      setIsReady(false)
      setCameraState({
        stream: null,
        error: null,
        isActive: false,
      })
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 1280 },
          facingMode: 'user',
        },
        audio: false,
      })

      // If unmounted or superseded by a newer attempt/stopCamera, release immediately
      if (!mountedRef.current || attemptId !== attemptIdRef.current) {
        stopStreamTracks(stream)
        return
      }

      streamRef.current = stream
      setIsLoading(false)
      setCameraState({
        stream,
        error: null,
        isActive: true,
      })
    } catch (err) {
      if (!mountedRef.current || attemptId !== attemptIdRef.current) {
        return
      }

      console.error('Camera error:', err)
      setIsLoading(false)
      setIsReady(false)
      setCameraState({
        stream: null,
        error: getCameraErrorMessage(err),
        isActive: false,
      })
    }
  }, [])

  // Sync the active MediaStream to the <video> element after renders (fixes TRY AGAIN recovery)
  useEffect(() => {
    const video = videoRef.current
    const stream = cameraState.stream

    if (!video || !stream || cameraState.error) {
      return
    }

    if (video.srcObject !== stream) {
      video.srcObject = stream
    }

    const markReadyIfAvailable = () => {
      if (
        mountedRef.current &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        setIsReady(true)
      }
    }

    const handleTrackEnded = () => {
      if (!mountedRef.current) return
      stopStreamTracks(streamRef.current)
      streamRef.current = null
      setIsReady(false)
      setCameraState({
        stream: null,
        error: 'Camera connection was lost. Please reconnect your camera and try again.',
        isActive: false,
      })
    }

    const videoTrack = stream.getVideoTracks()[0]
    video.addEventListener('loadedmetadata', markReadyIfAvailable)
    video.addEventListener('loadeddata', markReadyIfAvailable)
    video.addEventListener('canplay', markReadyIfAvailable)
    video.addEventListener('playing', markReadyIfAvailable)
    videoTrack?.addEventListener('ended', handleTrackEnded)

    // Explicitly start playback after reattaching srcObject on retry
    video.play().catch(() => {
      // Autoplay rejections are harmless here because <video> is muted + playsInline
    })
    markReadyIfAvailable()

    return () => {
      video.removeEventListener('loadedmetadata', markReadyIfAvailable)
      video.removeEventListener('loadeddata', markReadyIfAvailable)
      video.removeEventListener('canplay', markReadyIfAvailable)
      video.removeEventListener('playing', markReadyIfAvailable)
      videoTrack?.removeEventListener('ended', handleTrackEnded)
    }
  }, [cameraState.stream, cameraState.error])

  // Always clean up any active stream on unmount (including React Strict Mode checks)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      attemptIdRef.current += 1
      stopStreamTracks(streamRef.current)
      streamRef.current = null
    }
  }, [])

  return {
    videoRef,
    cameraState,
    isLoading,
    isReady: isReady && Boolean(cameraState.stream) && !cameraState.error,
    startCamera,
    stopCamera,
  }
}