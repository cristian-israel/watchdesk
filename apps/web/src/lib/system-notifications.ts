export type SystemNotificationPermission = NotificationPermission | 'unsupported'

export function isSystemNotificationSupported(): boolean {
  if (typeof window === 'undefined') return false
  if (!('Notification' in window)) return false
  if (typeof window.isSecureContext === 'boolean' && !window.isSecureContext) return false
  return true
}

export function getSystemNotificationPermission(): SystemNotificationPermission {
  if (!isSystemNotificationSupported()) return 'unsupported'
  return window.Notification.permission
}

export async function requestSystemNotificationPermission(): Promise<SystemNotificationPermission> {
  if (!isSystemNotificationSupported()) return 'unsupported'
  if (window.Notification.permission !== 'default') {
    return window.Notification.permission
  }
  try {
    return await window.Notification.requestPermission()
  } catch {
    return window.Notification.permission
  }
}

export function sendSystemNotification(
  title: string,
  options?: NotificationOptions,
): Notification | null {
  if (!isSystemNotificationSupported()) return null
  if (window.Notification.permission !== 'granted') return null
  try {
    const notification = new window.Notification(title, {
      requireInteraction: true,
      ...options,
    })
    notification.onclick = () => {
      try {
        window.focus()
      } catch {
        /* ignore */
      }
      notification.close()
    }
    return notification
  } catch {
    return null
  }
}

