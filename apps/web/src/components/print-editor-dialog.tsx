import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Circle,
  RectangleHorizontal,
  Send,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type ShapeTool = 'circle' | 'square' | 'rect' | 'arrow'

type Shape = {
  tool: ShapeTool
  color: string
  x1: number
  y1: number
  x2: number
  y2: number
}

export const PRINT_COLORS = [
  { name: 'Vermelho', value: '#ef4444' },
  { name: 'Laranja', value: '#f97316' },
  { name: 'Amarelo', value: '#eab308' },
  { name: 'Verde', value: '#22c55e' },
  { name: 'Ciano', value: '#06b6d4' },
  { name: 'Azul', value: '#3b82f6' },
  { name: 'Roxo', value: '#d946ef' },
  { name: 'Branco', value: '#ffffff' },
] as const

const TOOLS: { id: ShapeTool; label: string; icon: typeof Circle }[] = [
  { id: 'circle', label: 'Círculo', icon: Circle },
  { id: 'square', label: 'Quadrado', icon: Square },
  { id: 'rect', label: 'Retângulo', icon: RectangleHorizontal },
  { id: 'arrow', label: 'Flecha', icon: ArrowUpRight },
]

const MAX_EXPORT_DIM = 1280

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, lineWidth: number) {
  ctx.save()
  ctx.strokeStyle = shape.color
  ctx.lineWidth = lineWidth
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const dx = shape.x2 - shape.x1
  const dy = shape.y2 - shape.y1

  if (shape.tool === 'rect') {
    ctx.strokeRect(shape.x1, shape.y1, dx, dy)
  } else if (shape.tool === 'square') {
    const side = Math.max(Math.abs(dx), Math.abs(dy))
    const w = dx < 0 ? -side : side
    const h = dy < 0 ? -side : side
    ctx.strokeRect(shape.x1, shape.y1, w, h)
  } else if (shape.tool === 'circle') {
    const rx = Math.abs(dx) / 2
    const ry = Math.abs(dy) / 2
    const cx = shape.x1 + dx / 2
    const cy = shape.y1 + dy / 2
    if (rx > 0.5 && ry > 0.5) {
      ctx.beginPath()
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (shape.tool === 'arrow') {
    const headLen = Math.max(12, lineWidth * 4)
    const angle = Math.atan2(dy, dx)
    ctx.beginPath()
    ctx.moveTo(shape.x1, shape.y1)
    ctx.lineTo(shape.x2, shape.y2)
    ctx.moveTo(shape.x2, shape.y2)
    ctx.lineTo(
      shape.x2 - headLen * Math.cos(angle - Math.PI / 6),
      shape.y2 - headLen * Math.sin(angle - Math.PI / 6),
    )
    ctx.moveTo(shape.x2, shape.y2)
    ctx.lineTo(
      shape.x2 - headLen * Math.cos(angle + Math.PI / 6),
      shape.y2 - headLen * Math.sin(angle + Math.PI / 6),
    )
    ctx.stroke()
  }

  ctx.restore()
}

type Props = {
  imageSrc: string | null
  onClose: () => void
  onSend: (payload: { body: string; imageData: string }) => void
}

export function PrintEditorDialog({ imageSrc, onClose, onSend }: Props) {
  const [tool, setTool] = useState<ShapeTool>('rect')
  const [color, setColor] = useState<string>(PRINT_COLORS[0].value)
  const [shapes, setShapes] = useState<Shape[]>([])
  const [draft, setDraft] = useState<Shape | null>(null)
  const [caption, setCaption] = useState('')
  const [ready, setReady] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const drawingRef = useRef(false)

  // Carrega a imagem sempre que imageSrc mudar
  useEffect(() => {
    if (!imageSrc) {
      imgRef.current = null
      setShapes([])
      setDraft(null)
      setCaption('')
      setReady(false)
      return
    }
    let cancelled = false
    const img = new Image()
    img.onload = () => {
      if (cancelled) return
      imgRef.current = img
      setShapes([])
      setDraft(null)
      setReady(true)
    }
    img.src = imageSrc
    return () => {
      cancelled = true
    }
  }, [imageSrc])

  // Redesenha o canvas (imagem + formas + rascunho)
  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const img = imgRef.current
    if (!canvas || !img) return

    const w = img.naturalWidth || img.width
    const h = img.naturalHeight || img.height
    if (!w || !h) return

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)

    const lineWidth = Math.max(3, Math.round(Math.min(w, h) * 0.0045))
    for (const s of shapes) drawShape(ctx, s, lineWidth)
    if (draft) drawShape(ctx, draft, lineWidth)
  }, [shapes, draft])

  useEffect(() => {
    if (ready) redraw()
  }, [ready, redraw])

  // Atalho Ctrl+Z para desfazer
  useEffect(() => {
    if (!imageSrc) return
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (document.activeElement?.tagName === 'INPUT') return
        e.preventDefault()
        setShapes((prev) => prev.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [imageSrc])

  function pointOnCanvas(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / (rect.width || 1)
    const scaleY = canvas.height / (rect.height || 1)
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    const pt = pointOnCanvas(e)
    drawingRef.current = true
    setDraft({ tool, color, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y })
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return
    const pt = pointOnCanvas(e)
    setDraft((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null))
  }

  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return
    drawingRef.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ok */
    }
    setDraft((prev) => {
      if (prev && (Math.abs(prev.x2 - prev.x1) > 4 || Math.abs(prev.y2 - prev.y1) > 4)) {
        setShapes((list) => [...list, prev])
      }
      return null
    })
  }

  function exportImage(): string | null {
    const srcCanvas = canvasRef.current
    if (!srcCanvas || !srcCanvas.width || !srcCanvas.height) return null

    const scale = Math.min(1, MAX_EXPORT_DIM / Math.max(srcCanvas.width, srcCanvas.height))
    const outW = Math.max(1, Math.round(srcCanvas.width * scale))
    const outH = Math.max(1, Math.round(srcCanvas.height * scale))

    const out = document.createElement('canvas')
    out.width = outW
    out.height = outH
    const ctx = out.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(srcCanvas, 0, 0, outW, outH)

    const webp = out.toDataURL('image/webp', 0.82)
    if (webp.startsWith('data:image/webp')) return webp
    return out.toDataURL('image/jpeg', 0.82)
  }

  function handleSubmit(e?: FormEvent) {
    e?.preventDefault()
    const imageData = exportImage()
    if (!imageData) return
    onSend({ body: caption.trim(), imageData })
    onClose()
  }

  return (
    <Dialog open={Boolean(imageSrc)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[94dvh] max-h-[94dvh] w-[96vw] max-w-[96vw] flex-col gap-2.5 p-3 sm:max-w-[96vw] sm:p-4">
        <DialogHeader className="space-y-0.5">
          <DialogTitle className="text-base">Enviar print no chat</DialogTitle>
          <DialogDescription className="text-xs">
            Desenhe formas (só contorno) sobre a imagem e envie direto no chat.
          </DialogDescription>
        </DialogHeader>

        {/* Barra de ferramentas: formas + cores + desfazer/limpar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-2">
          <div className="flex items-center gap-1" role="group" aria-label="Formas">
            {TOOLS.map(({ id, label, icon: Icon }) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={tool === id ? 'default' : 'ghost'}
                className="h-8 gap-1.5 px-2.5 text-xs"
                onClick={() => setTool(id)}
                title={label}
              >
                <Icon className="size-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </Button>
            ))}
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="Cores">
            {PRINT_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                title={c.name}
                aria-label={c.name}
                onClick={() => setColor(c.value)}
                className={cn(
                  'size-6 rounded-full border border-black/25 transition-transform',
                  color === c.value ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-background' : 'hover:scale-105',
                )}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs"
              disabled={!shapes.length}
              onClick={() => setShapes((prev) => prev.slice(0, -1))}
              title="Desfazer (Ctrl+Z)"
            >
              <Undo2 className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-xs"
              disabled={!shapes.length}
              onClick={() => setShapes([])}
              title="Limpar anotações"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>

        {/* Área do canvas */}
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-black/95 p-1">
          <canvas
            ref={canvasRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className="max-h-full max-w-full cursor-crosshair touch-none object-contain"
          />
        </div>

        {/* Legenda + Enviar */}
        <form className="flex items-center gap-2" onSubmit={handleSubmit}>
          <Input
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Legenda opcional…"
            maxLength={500}
          />
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!ready} className="gap-1.5">
            <Send className="size-3.5" />
            Enviar
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

