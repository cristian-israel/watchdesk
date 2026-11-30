import { useEffect, useState } from 'react'
import { formatRemaining, roomExtendInfo } from '@/lib/api'
import { cn } from '@/lib/utils'

export function RoomExpiryCountdown({
  expiresAt,
  createdAt,
  className,
  onExtend,
  extending,
}: {
  expiresAt: string | null | undefined
  createdAt?: string | null
  className?: string
  onExtend?: (minutes: number) => void
  extending?: boolean
}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!expiresAt) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [expiresAt])

  if (!expiresAt) return null

  const end = new Date(expiresAt).getTime()
  const remainingMs = Math.max(0, end - now)
  const urgent = remainingMs > 0 && remainingMs <= 60_000
  const gone = remainingMs <= 0
  const ext = roomExtendInfo({ createdAt, expiresAt }, 30, now)

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={cn(
          'font-mono text-xs tabular-nums',
          gone ? 'text-destructive' : urgent ? 'text-amber-500' : 'text-muted-foreground',
          className,
        )}
        title="Tempo até a sala expirar"
      >
        {gone ? 'Expirada' : formatRemaining(remainingMs)}
      </span>
      {onExtend && !gone && ext.canExtend ? (
        <button
          type="button"
          disabled={extending}
          onClick={() => onExtend(ext.addMinutes)}
          title={
            ext.addMinutes < 30
              ? `Adicionar +${ext.addMinutes} min (restante até o limite de 24h)`
              : 'Adicionar +30 min (limite de 24h)'
          }
          className="rounded border border-border bg-background/60 px-1.5 py-0.5 font-mono text-[11px] leading-none text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          {extending ? '…' : `+${ext.addMinutes}m`}
        </button>
      ) : null}
    </span>
  )
}
