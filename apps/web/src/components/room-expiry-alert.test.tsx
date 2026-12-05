import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ROOM_EXPIRY_WARNING_MS, RoomExpiryAlertDialog } from './room-expiry-alert'

class MockNotification {
  static permission: NotificationPermission = 'granted'
  static instances: MockNotification[] = []
  title: string
  options?: NotificationOptions
  onclick: (() => void) | null = null
  closed = false

  constructor(title: string, options?: NotificationOptions) {
    this.title = title
    this.options = options
    MockNotification.instances.push(this)
  }

  close() {
    this.closed = true
  }
}

describe('RoomExpiryAlertDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-05T12:00:00.000Z'))
    MockNotification.permission = 'granted'
    MockNotification.instances = []
    vi.stubGlobal('Notification', MockNotification)
    vi.stubGlobal('isSecureContext', true)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('abre o AlertDialog e dispara notificação do sistema ao faltar 2 minutos', () => {
    const createdAt = new Date(Date.now() - 10 * 60_000).toISOString()
    const expiresAt = new Date(Date.now() + ROOM_EXPIRY_WARNING_MS + 5_000).toISOString()

    render(
      <RoomExpiryAlertDialog
        enabled
        roomSlug="sala-teste"
        createdAt={createdAt}
        expiresAt={expiresAt}
        onExtend={vi.fn()}
      />,
    )

    expect(screen.queryByText('Sala expirando em breve')).not.toBeInTheDocument()
    expect(MockNotification.instances).toHaveLength(0)

    act(() => {
      vi.advanceTimersByTime(6_000)
    })

    expect(screen.getByText('Sala expirando em breve')).toBeInTheDocument()
    expect(MockNotification.instances).toHaveLength(1)
    expect(MockNotification.instances[0]?.title).toBe('Sala expirando em breve')
    expect(MockNotification.instances[0]?.options?.tag).toBe('watchdesk-expiry-sala-teste')

    // Não dispara novamente nos segundos seguintes para o mesmo expiresAt
    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    expect(MockNotification.instances).toHaveLength(1)
  })

  it('chama onExtend ao clicar no botão de estender e volta a alertar no novo prazo', () => {
    const onExtend = vi.fn()
    const createdAt = new Date(Date.now() - 10 * 60_000).toISOString()
    const firstExpiresAt = new Date(Date.now() + 90_000).toISOString()

    const { rerender } = render(
      <RoomExpiryAlertDialog
        enabled
        roomSlug="sala-teste"
        createdAt={createdAt}
        expiresAt={firstExpiresAt}
        onExtend={onExtend}
      />,
    )

    expect(screen.getByText('Sala expirando em breve')).toBeInTheDocument()
    expect(MockNotification.instances).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Estender +30 min' }))
    expect(onExtend).toHaveBeenCalledWith(30)

    // Atualiza expiresAt para +30 minutos (fora da janela de 2 minutos)
    const nextExpiresAt = new Date(Date.now() + 30 * 60_000).toISOString()
    rerender(
      <RoomExpiryAlertDialog
        enabled
        roomSlug="sala-teste"
        createdAt={createdAt}
        expiresAt={nextExpiresAt}
        onExtend={onExtend}
      />,
    )

    expect(screen.queryByText('Sala expirando em breve')).not.toBeInTheDocument()

    // Avança até faltar menos de 2 minutos para o novo prazo
    act(() => {
      vi.advanceTimersByTime(28 * 60_000 + 2_000)
    })

    expect(screen.getByText('Sala expirando em breve')).toBeInTheDocument()
    expect(MockNotification.instances).toHaveLength(2)
  })
})
