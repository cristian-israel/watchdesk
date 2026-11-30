import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Camera, Maximize2, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type StageItem = {
  slot: number
  label: string
  stream: MediaStream
  /** Preview local — sem áudio no elemento */
  muted?: boolean
  onStop?: () => void
}

async function applyVideoSink(el: HTMLVideoElement, sinkId: string) {
  const video = el as HTMLVideoElement & {
    setSinkId?: (id: string) => Promise<void>
  }
  if (typeof video.setSinkId !== 'function') return
  try {
    await video.setSinkId(sinkId)
  } catch {
    /* device inválido — mantém default */
  }
}

function StageVideo({
  item,
  large,
  outputDeviceId = '',
  className,
  onCapture,
}: {
  item: StageItem
  large?: boolean
  outputDeviceId?: string
  className?: string
  onCapture?: (dataUrl: string) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [userMuted, setUserMuted] = useState(false)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)

  const hasAudio = !item.muted && item.stream.getAudioTracks().length > 0
  // Miniaturas (!large) são sempre mudas para evitar áudio duplicado/triplicado no DOM.
  const effectiveMuted = !large || Boolean(item.muted) || userMuted || autoplayBlocked

  useEffect(() => {
    setUserMuted(false)
    setAutoplayBlocked(false)
  }, [item.slot, item.stream])

  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    if (el.srcObject !== item.stream) {
      el.srcObject = item.stream
    }
    el.muted = effectiveMuted
    void el.play().catch((err) => {
      if (
        !effectiveMuted &&
        err instanceof DOMException &&
        err.name === 'NotAllowedError'
      ) {
        setAutoplayBlocked(true)
        el.muted = true
        void el.play().catch(() => {
          /* ok */
        })
      }
    })
  }, [item.stream, effectiveMuted])

  useEffect(() => {
    const el = videoRef.current
    if (!el || !large) return
    void applyVideoSink(el, outputDeviceId)
  }, [outputDeviceId, large])

  useEffect(() => {
    function resume() {
      const el = videoRef.current
      if (!el || !el.srcObject || !el.paused) return
      void el.play().catch(() => {
        /* ok */
      })
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') resume()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', resume)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', resume)
    }
  }, [])

  function unlockAudio() {
    const el = videoRef.current
    setAutoplayBlocked(false)
    setUserMuted(false)
    if (el) {
      el.muted = false
      void el.play().catch(() => {
        /* ok */
      })
    }
  }

  return (
    <div className={cn('relative overflow-hidden rounded-xl bg-black', className)}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={effectiveMuted}
        className={cn(
          'block bg-black object-contain',
          large ? 'h-full w-full' : 'aspect-video w-full',
        )}
      />
      {large && autoplayBlocked && hasAudio ? (
        <div className="absolute inset-x-0 top-12 flex justify-center">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="gap-1.5 rounded-full bg-black/75 px-3 text-xs text-white shadow-md hover:bg-black/90"
            onClick={unlockAudio}
          >
            <Volume2 className="size-3.5" />
            Ativar som da tela
          </Button>
        </div>
      ) : null}
      <div
        className={cn(
          'pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-linear-to-t from-black/70 to-transparent',
          large ? 'px-3 py-2.5' : 'px-1.5 py-1',
        )}
      >
        <span className={cn('truncate text-white', large ? 'text-xs' : 'text-[10px]')}>
          {item.label}
        </span>
        {item.onStop && large ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="pointer-events-auto h-7 shrink-0 rounded-full bg-white/15 text-white hover:bg-white/25"
            onClick={(e) => {
              e.stopPropagation()
              item.onStop?.()
            }}
          >
            Parar
          </Button>
        ) : null}
      </div>
      {large ? (
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          {hasAudio ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 rounded-full bg-black/55 px-2.5 text-xs text-white hover:bg-black/70"
              onClick={() => {
                if (autoplayBlocked) {
                  unlockAudio()
                } else {
                  setUserMuted((m) => !m)
                }
              }}
              title={effectiveMuted ? 'Ativar som desta tela' : 'Silenciar esta tela'}
            >
              {effectiveMuted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
              {effectiveMuted ? 'Sem som' : 'Som'}
            </Button>
          ) : null}
          {onCapture ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-7 gap-1 rounded-full bg-black/55 px-2.5 text-xs text-white hover:bg-black/70"
              onClick={() => {
                const el = videoRef.current
                if (!el || !el.videoWidth || !el.videoHeight) return
                const c = document.createElement('canvas')
                c.width = el.videoWidth
                c.height = el.videoHeight
                const ctx = c.getContext('2d')
                if (!ctx) return
                ctx.drawImage(el, 0, 0, c.width, c.height)
                onCapture(c.toDataURL('image/png'))
              }}
              title="Tirar print desta tela e enviar no chat"
            >
              <Camera className="size-3" />
              Print
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-7 gap-1 rounded-full bg-black/55 px-2.5 text-xs text-white hover:bg-black/70"
            onClick={() => {
              const el = videoRef.current
              if (el) void el.requestFullscreen?.()
            }}
          >
            <Maximize2 className="size-3" />
            Tela cheia
          </Button>
        </div>
      ) : null}
    </div>
  )
}

type Props = {
  items: StageItem[]
  empty?: ReactNode
  className?: string
  outputDeviceId?: string
  onCapture?: (dataUrl: string) => void
}

export function StageBoard({ items, empty, className, outputDeviceId = '', onCapture }: Props) {
  const [focusSlot, setFocusSlot] = useState<number | null>(null)

  useEffect(() => {
    if (!items.length) {
      setFocusSlot(null)
      return
    }
    if (focusSlot == null || !items.some((i) => i.slot === focusSlot)) {
      setFocusSlot(items[0]!.slot)
    }
  }, [items, focusSlot])

  if (!items.length) {
    return <div className={cn('flex h-full min-h-0 items-center justify-center', className)}>{empty}</div>
  }

  const focused = items.find((i) => i.slot === focusSlot) ?? items[0]!
  const showStrip = items.length > 1

  return (
    <div className={cn('flex h-full min-h-0 flex-col md:flex-row', className)}>
      <div className="relative min-h-0 min-w-0 flex-1 p-2 sm:p-3">
        <StageVideo
          item={focused}
          large
          outputDeviceId={outputDeviceId}
          onCapture={onCapture}
          className="h-full w-full rounded-2xl ring-1 ring-white/10"
        />
      </div>

      {showStrip ? (
        <>
          {/* Desktop: coluna à direita */}
          <aside className="hidden w-44 shrink-0 flex-col gap-2 overflow-y-auto border-l border-white/10 p-2 md:flex lg:w-52">
            {items.map((item) => {
              const selected = item.slot === focused.slot
              return (
                <button
                  key={item.slot}
                  type="button"
                  title={item.label}
                  onClick={() => setFocusSlot(item.slot)}
                  className={cn(
                    'overflow-hidden rounded-xl text-left transition',
                    selected ? 'ring-2 ring-primary' : 'ring-1 ring-white/15 hover:ring-white/35',
                  )}
                >
                  <StageVideo item={item} className="rounded-xl" />
                </button>
              )
            })}
          </aside>

          {/* Mobile: faixa embaixo */}
          <div className="flex shrink-0 gap-2 overflow-x-auto border-t border-white/10 p-2 md:hidden">
            {items.map((item) => {
              const selected = item.slot === focused.slot
              return (
                <button
                  key={item.slot}
                  type="button"
                  title={item.label}
                  onClick={() => setFocusSlot(item.slot)}
                  className={cn(
                    'w-36 shrink-0 overflow-hidden rounded-xl',
                    selected ? 'ring-2 ring-primary' : 'ring-1 ring-white/15',
                  )}
                >
                  <StageVideo item={item} className="rounded-xl" />
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </div>
  )
}
