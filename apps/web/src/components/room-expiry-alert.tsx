import { useEffect, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { ROOM_EXTEND_STEP_MINUTES, formatRemaining, roomExtendInfo } from '@/lib/api'
import { sendSystemNotification } from '@/lib/system-notifications'

export const ROOM_EXPIRY_WARNING_MS = 2 * 60_000

export function RoomExpiryAlertDialog({
  enabled,
  roomSlug,
  expiresAt,
  createdAt,
  extending,
  onExtend,
}: {
  enabled: boolean
  roomSlug: string
  expiresAt: string | null | undefined
  createdAt?: string | null
  extending?: boolean
  onExtend?: (minutes: number) => void | Promise<void>
}) {
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState(false)
  const warnedForRef = useRef<string | null>(null)
  const notificationRef = useRef<Notification | null>(null)

  useEffect(() => {
    if (!enabled || !expiresAt) {
      setOpen(false)
      notificationRef.current?.close()
      notificationRef.current = null
      return
    }

    const tick = () => setNow(Date.now())
    tick()
    const id = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [enabled, expiresAt])

  useEffect(() => {
    if (!enabled || !expiresAt) return
    const end = new Date(expiresAt).getTime()
    if (!Number.isFinite(end)) return
    const remainingMs = end - now

    if (remainingMs <= 0) {
      setOpen(false)
      notificationRef.current?.close()
      notificationRef.current = null
      return
    }

    if (remainingMs > ROOM_EXPIRY_WARNING_MS) {
      setOpen(false)
      notificationRef.current?.close()
      notificationRef.current = null
      if (warnedForRef.current === expiresAt) {
        warnedForRef.current = null
      }
      return
    }

    if (warnedForRef.current !== expiresAt) {
      warnedForRef.current = expiresAt
      setOpen(true)
      notificationRef.current?.close()
      notificationRef.current = sendSystemNotification('Sala expirando em breve', {
        body: `A sala ${roomSlug} será fechada automaticamente em menos de 2 minutos. Clique para voltar e estender o tempo.`,
        tag: `watchdesk-expiry-${roomSlug}`,
      })
    }
  }, [enabled, expiresAt, now, roomSlug])

  useEffect(() => {
    return () => {
      notificationRef.current?.close()
      notificationRef.current = null
    }
  }, [])

  if (!enabled || !expiresAt) return null

  const end = new Date(expiresAt).getTime()
  const remainingMs = Math.max(0, end - now)
  const ext = roomExtendInfo({ createdAt, expiresAt }, ROOM_EXTEND_STEP_MINUTES, now)

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center justify-center gap-2 sm:justify-start">
            <AlertTriangle className="size-4 shrink-0 text-amber-500" />
            Sala expirando em breve
          </AlertDialogTitle>
          <AlertDialogDescription>
            Esta sala será fechada automaticamente em{' '}
            <span className="font-mono font-medium text-foreground">
              {formatRemaining(remainingMs)}
            </span>{' '}
            e todos os participantes serão removidos.
            {ext.atCap ? ' A sala atingiu o limite máximo de 24 horas e não pode mais ser estendida.' : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Entendi</AlertDialogCancel>
          {onExtend && ext.canExtend ? (
            <AlertDialogAction
              disabled={extending}
              onClick={(event) => {
                event.preventDefault()
                void Promise.resolve(onExtend(ext.addMinutes)).then(() => {
                  setOpen(false)
                })
              }}
            >
              {extending ? 'Estendendo…' : `Estender +${ext.addMinutes} min`}
            </AlertDialogAction>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

