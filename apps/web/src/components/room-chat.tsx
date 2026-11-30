import {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Image as ImageIcon, Reply, X } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import type { ChatFeedItem } from '@/lib/chat-feed'
import type { ChatMessage, ChatReplyRef, RosterMember } from '@/lib/signal'
import { cn } from '@/lib/utils'

export type SendChatPayload = {
  body: string
  replyTo?: ChatReplyRef | null
}

type Props = {
  items: ChatFeedItem[]
  onSend: (payload: SendChatPayload) => void
  selfName: string
  selfDeviceId?: string
  members?: RosterMember[]
  onPasteImage?: (dataUrl: string) => void
  disabled?: boolean
}

type MessageRun = {
  type: 'group'
  key: string
  authorName: string
  role: ChatMessage['role']
  mine: boolean
  messages: ChatMessage[]
}

type SystemRun = {
  type: 'system'
  key: string
  text: string
}

type FeedRun = MessageRun | SystemRun

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function isMine(message: ChatMessage, selfName: string, selfDeviceId?: string) {
  if (selfDeviceId && message.authorDeviceId) return message.authorDeviceId === selfDeviceId
  return message.authorName === selfName
}

function buildRuns(items: ChatFeedItem[], selfName: string, selfDeviceId?: string): FeedRun[] {
  const runs: FeedRun[] = []
  for (const item of items) {
    if (item.type === 'system') {
      runs.push({ type: 'system', key: item.id, text: item.text })
      continue
    }
    const last = runs[runs.length - 1]
    const m = item.message
    if (
      last?.type === 'group' &&
      last.authorName === m.authorName &&
      last.role === m.role
    ) {
      last.messages.push(m)
      continue
    }
    runs.push({
      type: 'group',
      key: item.id,
      authorName: m.authorName,
      role: m.role,
      mine: isMine(m, selfName, selfDeviceId),
      messages: [m],
    })
  }
  return runs
}

function entranceClass(side: 'start' | 'end' | 'center') {
  return cn(
    'animate-in fade-in duration-300 fill-mode-both ease-out motion-reduce:animate-none',
    side === 'end' && 'slide-in-from-right-4',
    side === 'start' && 'slide-in-from-left-4',
    side === 'center' && 'slide-in-from-bottom-1',
  )
}

function escapeRegExp(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function findMentionTrigger(value: string, cursor: number) {
  const before = value.slice(0, cursor)
  const match = before.match(/(?:^|\s)@([^\s@]*)$/)
  if (!match) return null
  const query = match[1] ?? ''
  const start = cursor - query.length - 1
  return { start, end: cursor, query }
}

function renderBodyWithMentions(
  body: string,
  memberNames: string[],
  selfName: string,
  mine: boolean,
): ReactNode {
  if (!body) return null
  const names = Array.from(new Set([...memberNames, selfName].filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  )
  const pattern = names.length
    ? new RegExp(`(@(?:${names.map(escapeRegExp).join('|')}|[\\p{L}\\p{N}_.-]+))`, 'giu')
    : /(@[\p{L}\p{N}_.-]+)/giu

  const parts = body.split(pattern)
  const selfLower = selfName.trim().toLowerCase()

  return parts.map((part, i) => {
    if (!part.startsWith('@') || part.length < 2) return part
    const mentioned = part.slice(1).toLowerCase()
    const isSelf = Boolean(selfLower && mentioned === selfLower)
    return (
      <span
        key={i}
        className={cn(
          'rounded px-1 py-0.5 font-semibold',
          mine
            ? isSelf
              ? 'bg-primary-foreground/20 text-primary-foreground'
              : 'bg-primary-foreground/12 text-primary-foreground'
            : isSelf
              ? 'bg-primary/20 text-primary'
              : 'bg-foreground/10 text-foreground',
        )}
      >
        {part}
      </span>
    )
  })
}

export function RoomChat({
  items,
  onSend,
  selfName,
  selfDeviceId,
  members = [],
  onPasteImage,
  disabled,
}: Props) {
  const [text, setText] = useState('')
  const [cursorPos, setCursorPos] = useState(0)
  const [replyTo, setReplyTo] = useState<ChatReplyRef | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [highlightId, setHighlightId] = useState<number | null>(null)
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null)
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set())
  const seenRef = useRef<Set<string>>(new Set())
  const inputRef = useRef<HTMLInputElement>(null)

  const self = selfName.trim()
  const runs = buildRuns(items, self, selfDeviceId)

  const uniqueMembers = useMemo(() => {
    const seen = new Set<string>()
    const list: RosterMember[] = []
    for (const m of members) {
      const key = m.displayName.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      list.push(m)
    }
    return list
  }, [members])

  const memberNames = useMemo(() => uniqueMembers.map((m) => m.displayName), [uniqueMembers])

  const mentionTrigger = useMemo(() => findMentionTrigger(text, cursorPos), [text, cursorPos])

  const mentionCandidates = useMemo(() => {
    if (!mentionTrigger) return []
    const q = mentionTrigger.query.toLowerCase()
    return uniqueMembers.filter((m) => m.displayName.toLowerCase().includes(q))
  }, [mentionTrigger, uniqueMembers])

  useEffect(() => {
    setMentionIndex(0)
  }, [mentionTrigger?.query])

  useEffect(() => {
    if (!items.length) {
      seenRef.current = new Set()
      setFreshIds(new Set())
      return
    }

    const previouslySeen = seenRef.current
    const added: string[] = []
    for (const item of items) {
      if (!previouslySeen.has(item.id)) added.push(item.id)
    }
    seenRef.current = new Set(items.map((item) => item.id))

    // Histórico / troca completa: não anima o lote inteiro.
    const historyBatch = added.length === items.length && items.length > 1
    const initialHistory = !previouslySeen.size && items.length > 1
    if (historyBatch || initialHistory) {
      setFreshIds(new Set())
      return
    }

    if (added.length) setFreshIds(new Set(added))
  }, [items])

  function insertMention(member: RosterMember) {
    if (!mentionTrigger) return
    const next =
      text.slice(0, mentionTrigger.start) +
      `@${member.displayName} ` +
      text.slice(mentionTrigger.end)
    const nextCursor = mentionTrigger.start + member.displayName.length + 2
    setText(next)
    setCursorPos(nextCursor)
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(nextCursor, nextCursor)
      }
    })
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (mentionCandidates.length > 0 && mentionTrigger) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setMentionIndex((i) => (i + 1) % mentionCandidates.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setMentionIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        const picked = mentionCandidates[mentionIndex]
        if (picked) insertMention(picked)
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setCursorPos(0)
        return
      }
    }
    if (e.key === 'Escape' && replyTo) {
      e.preventDefault()
      setReplyTo(null)
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    if (!onPasteImage || disabled) return
    const clipItems = e.clipboardData?.items
    if (!clipItems) return
    for (const item of Array.from(clipItems)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile()
        if (!file) continue
        e.preventDefault()
        const reader = new FileReader()
        reader.onload = () => {
          if (typeof reader.result === 'string') onPasteImage(reader.result)
        }
        reader.readAsDataURL(file)
        return
      }
    }
  }

  function jumpToMessage(id: number) {
    const el = document.querySelector(`[data-chat-msg-id="${id}"]`)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    setHighlightId(id)
    window.setTimeout(() => {
      setHighlightId((cur) => (cur === id ? null : cur))
    }, 1500)
  }

  function startReply(m: ChatMessage) {
    setReplyTo({
      id: m.id,
      authorName: m.authorName,
      body: m.body.slice(0, 140),
      hasImage: Boolean(m.imageData),
    })
    inputRef.current?.focus()
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body || disabled) return
    onSend({ body, replyTo })
    setText('')
    setCursorPos(0)
    setReplyTo(null)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="h-full">
            <MessageScrollerViewport>
              <MessageScrollerContent className="gap-4 px-3 py-3">
                {!items.length ? (
                  <p className="px-1 text-sm text-muted-foreground">Nenhuma mensagem ainda.</p>
                ) : (
                  runs.map((run) => {
                    if (run.type === 'system') {
                      return (
                        <MessageScrollerItem
                          key={run.key}
                          messageId={run.key}
                          className={freshIds.has(run.key) ? entranceClass('center') : undefined}
                        >
                          <p className="py-1 text-center text-xs text-muted-foreground">{run.text}</p>
                        </MessageScrollerItem>
                      )
                    }

                    const align = run.mine ? 'end' : 'start'
                    const lastIndex = run.messages.length - 1

                    return (
                      <MessageGroup key={run.key}>
                        {run.messages.map((m, index) => {
                          const first = index === 0
                          const last = index === lastIndex
                          const feedId = `m-${m.id}`
                          const highlighted = highlightId === m.id
                          return (
                            <MessageScrollerItem
                              key={m.id}
                              messageId={feedId}
                              scrollAnchor={run.mine && last}
                              className={freshIds.has(feedId) ? entranceClass(align) : undefined}
                            >
                              <div
                                data-chat-msg-id={m.id}
                                className={cn(
                                  'group/msg rounded-xl transition-shadow',
                                  highlighted && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                                )}
                              >
                                <Message align={align}>
                                  <MessageAvatar>
                                    {last ? (
                                      <Avatar size="sm">
                                        <AvatarFallback>{initials(m.authorName)}</AvatarFallback>
                                      </Avatar>
                                    ) : null}
                                  </MessageAvatar>
                                  <MessageContent>
                                    {first && !run.mine ? (
                                      <MessageHeader>
                                        {m.authorName}
                                        {m.role === 'host' ? (
                                          <span className="ml-1.5 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                                            Host
                                          </span>
                                        ) : null}
                                      </MessageHeader>
                                    ) : null}

                                    <div
                                      className={cn(
                                        'flex items-center gap-1',
                                        run.mine ? 'flex-row-reverse' : 'flex-row',
                                      )}
                                    >
                                      <Bubble align={align} variant={run.mine ? 'default' : 'muted'}>
                                        <BubbleContent className="space-y-1.5">
                                          {m.replyTo ? (
                                            <button
                                              type="button"
                                              onClick={() => jumpToMessage(m.replyTo!.id)}
                                              className={cn(
                                                'block w-full rounded-md border-l-2 px-2 py-1 text-left text-xs transition-colors',
                                                run.mine
                                                  ? 'border-primary-foreground/50 bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/15'
                                                  : 'border-primary bg-background/60 text-muted-foreground hover:bg-background/90',
                                              )}
                                            >
                                              <span className="block font-semibold">
                                                {m.replyTo.authorName}
                                              </span>
                                              <span className="flex items-center gap-1 truncate opacity-90">
                                                {m.replyTo.hasImage ? (
                                                  <ImageIcon className="size-3 shrink-0" />
                                                ) : null}
                                                <span className="truncate">
                                                  {m.replyTo.body || 'Print'}
                                                </span>
                                              </span>
                                            </button>
                                          ) : null}

                                          {m.imageData ? (
                                            <button
                                              type="button"
                                              onClick={() => setLightboxSrc(m.imageData!)}
                                              className="block overflow-hidden rounded-md"
                                              title="Clique para ampliar"
                                            >
                                              <img
                                                src={m.imageData}
                                                alt={m.body || 'Print compartilhado no chat'}
                                                className="max-h-60 max-w-full cursor-zoom-in rounded-md object-contain"
                                              />
                                            </button>
                                          ) : null}

                                          {m.body ? (
                                            <div className="whitespace-pre-wrap break-words">
                                              {renderBodyWithMentions(
                                                m.body,
                                                memberNames,
                                                self,
                                                run.mine,
                                              )}
                                            </div>
                                          ) : null}
                                        </BubbleContent>
                                      </Bubble>

                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="size-7 shrink-0 p-0 opacity-0 transition-opacity group-hover/msg:opacity-100 focus:opacity-100"
                                        onClick={() => startReply(m)}
                                        title="Responder mensagem"
                                        aria-label="Responder mensagem"
                                      >
                                        <Reply className="size-3.5 text-muted-foreground" />
                                      </Button>
                                    </div>

                                    {last ? (
                                      <MessageFooter>{formatTime(m.createdAt)}</MessageFooter>
                                    ) : null}
                                  </MessageContent>
                                </Message>
                              </div>
                            </MessageScrollerItem>
                          )
                        })}
                      </MessageGroup>
                    )
                  })
                )}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      </div>

      {/* Área inferior: autocomplete @ + barra de resposta + formulário */}
      <div className="relative border-t border-border">
        {mentionCandidates.length > 0 && mentionTrigger ? (
          <div
            role="listbox"
            aria-label="Mencionar participante"
            className="absolute right-2 bottom-full left-2 z-20 mb-1 max-h-44 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-lg"
          >
            {mentionCandidates.map((m, idx) => (
              <button
                key={m.peerId}
                type="button"
                role="option"
                aria-selected={idx === mentionIndex}
                onMouseDown={(e) => {
                  e.preventDefault()
                  insertMention(m)
                }}
                className={cn(
                  'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                  idx === mentionIndex
                    ? 'bg-accent text-accent-foreground'
                    : 'hover:bg-accent/60',
                )}
              >
                <span className="truncate font-medium">@{m.displayName}</span>
                {m.role === 'host' ? (
                  <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground uppercase">
                    Host
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}

        {replyTo ? (
          <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-1.5 text-xs">
            <div className="min-w-0 flex-1 border-l-2 border-primary pl-2">
              <p className="truncate font-semibold text-foreground">
                Respondendo a {replyTo.authorName}
              </p>
              <p className="flex items-center gap-1 truncate text-muted-foreground">
                {replyTo.hasImage ? <ImageIcon className="size-3 shrink-0" /> : null}
                <span className="truncate">{replyTo.body || 'Print'}</span>
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="size-6 shrink-0 p-0"
              onClick={() => setReplyTo(null)}
              aria-label="Cancelar resposta"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ) : null}

        <form className="flex gap-2 p-2" onSubmit={submit}>
          <Input
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setCursorPos(e.target.selectionStart ?? e.target.value.length)
            }}
            onClick={(e) => setCursorPos(e.currentTarget.selectionStart ?? text.length)}
            onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart ?? text.length)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="Mensagem… (use @ para mencionar)"
            maxLength={500}
            disabled={disabled}
          />
          <Button type="submit" disabled={disabled || !text.trim()}>
            Enviar
          </Button>
        </form>
      </div>

      {/* Lightbox para ampliar print clicado no chat */}
      <Dialog open={Boolean(lightboxSrc)} onOpenChange={(open) => !open && setLightboxSrc(null)}>
        <DialogContent className="flex h-[92dvh] max-h-[92dvh] w-[95vw] max-w-[95vw] items-center justify-center border-none bg-black/95 p-2 sm:max-w-[95vw]">
          <DialogTitle className="sr-only">Visualizar print</DialogTitle>
          {lightboxSrc ? (
            <img
              src={lightboxSrc}
              alt="Print ampliado"
              className="max-h-full max-w-full object-contain"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
