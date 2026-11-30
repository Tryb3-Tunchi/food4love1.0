// What the "this device" notification panel shows, as ONE plain-language state. Pure (no browser
// access) so every state of the journey can be tested. Never mentions technical terms.
//
// There is no supported way for a web app to open its own Android or iPhone notification settings
// (Android settings links need the installed app's internal package name, which a web app cannot
// read, and Chrome does not open them from pages). So blocked states show a short step-by-step guide
// instead, and the app re-checks by itself when the person comes back.

import type { ActivationResult, ActivationUiStage } from '@/lib/push/activation'
import { activationMessage } from '@/lib/push/activation'
import type { PushSupport } from '@/lib/push/support'

export type DeviceState =
  | 'checking'
  | 'unavailable' // this browser/phone cannot receive them, or not offered to this account yet
  | 'install_first' // iPhone/iPad in Safari: must be added to the Home Screen first
  | 'off'
  | 'waiting' // the permission question is open
  | 'blocked' // permission refused, or the phone did not show the question
  | 'setting_up'
  | 'enabled'
  | 'failed'

export type DeviceKind =
  'android_app' | 'android_browser' | 'iphone_app' | 'computer'

export type DeviceAction = 'enable' | 'retry' | 'recheck' | null

export interface DeviceViewInput {
  support: PushSupport | 'checking'
  enrolledKnown: boolean
  enrolled: boolean
  onHere: boolean
  busy: boolean
  busyStage: ActivationUiStage | null
  permission: 'default' | 'granted' | 'denied' | null
  lastFailure: ActivationResult | null
  device: DeviceKind
}

export interface DeviceView {
  state: DeviceState
  title: string
  body: string
  action: DeviceAction
  actionLabel: string | null
  guide: string[] | null // numbered steps, shown when the person has to change a phone setting
  important: boolean // keep on screen (scroll into view, announce politely)
}

export function deviceKind(platform: string, installed: boolean): DeviceKind {
  if (platform === 'android')
    return installed ? 'android_app' : 'android_browser'
  if (platform === 'ios') return 'iphone_app'
  return 'computer'
}

const WHY =
  'Turn them on to get alerts about messages, matches and bookings, even when Food4Love is closed.'
const COME_BACK =
  'Come back to Food4Love. It notices the change and finishes setting up by itself.'

export function allowGuide(device: DeviceKind): string[] {
  switch (device) {
    case 'android_app':
      return [
        'Press and hold the Food4Love icon on your home screen.',
        'Tap App info (the small "i" icon).',
        'Tap Notifications.',
        'Turn on Allow notifications.',
        COME_BACK,
      ]
    case 'android_browser':
      return [
        'Tap the icon to the left of the web address at the top of the screen.',
        'Tap Permissions (or Site settings), then Notifications.',
        'Choose Allow.',
        COME_BACK,
      ]
    case 'iphone_app':
      return [
        'Open the Settings app.',
        'Tap Notifications, then Food4Love.',
        'Turn on Allow Notifications.',
        COME_BACK,
      ]
    default:
      return [
        'Click the icon to the left of the web address.',
        'Find Notifications and choose Allow.',
        COME_BACK,
      ]
  }
}

function blockedByPermission(result: ActivationResult | null) {
  if (!result || result.ok) return false
  return (
    result.reason === 'denied' ||
    result.reason === 'no_prompt' ||
    (result.reason === 'timeout' && result.stage === 'permission')
  )
}

export function deviceView(input: DeviceViewInput): DeviceView {
  const none = {
    action: null,
    actionLabel: null,
    guide: null,
    important: false,
  }
  if (input.support === 'checking')
    return {
      state: 'checking',
      title: 'Checking this device…',
      body: '',
      ...none,
    }
  if (input.onHere)
    return {
      state: 'enabled',
      title: 'Notifications are on for this device',
      body: 'You will get alerts here about messages, matches and bookings.',
      ...none,
    }
  if (input.support === 'needs-install-ios')
    return {
      state: 'install_first',
      title: 'Add Food4Love to your Home Screen first',
      body: 'On iPhone and iPad, notifications only work in the Food4Love app on your Home Screen.',
      action: null,
      actionLabel: null,
      guide: [
        'In Safari, tap the Share button (the square with an arrow).',
        'Tap Add to Home Screen, then Add.',
        'Open Food4Love from your Home Screen and turn notifications on there.',
      ],
      important: false,
    }
  if (
    input.support === 'unsupported' ||
    input.support === 'insecure' ||
    input.support === 'ios-too-old'
  )
    return {
      state: 'unavailable',
      title: 'Notifications are not available here',
      body:
        input.support === 'ios-too-old'
          ? 'Notifications need iOS or iPadOS 16.4 or later. You will still see every update in the app.'
          : 'This browser cannot show Food4Love notifications. You will still see every update in the app.',
      ...none,
    }
  if (input.enrolledKnown && !input.enrolled)
    return {
      state: 'unavailable',
      title: 'Notifications are not available for your account yet',
      body: 'You will still see every update in the app.',
      ...none,
    }

  if (input.busy) {
    if (input.busyStage === 'permission')
      return {
        state: 'waiting',
        title: 'Waiting for your answer…',
        body: 'Your phone is asking whether Food4Love may send notifications. Choose Allow.',
        ...none,
        important: true,
      }
    if (input.busyStage === 'permission_slow')
      return {
        state: 'waiting',
        title: 'No question on your screen?',
        body: 'Your phone may be blocking it. You can turn notifications on in your phone settings instead:',
        action: null,
        actionLabel: null,
        guide: allowGuide(input.device),
        important: true,
      }
    return {
      state: 'setting_up',
      title: 'Setting up notifications…',
      body: 'This usually takes a few seconds.',
      ...none,
      important: true,
    }
  }

  if (input.permission === 'denied' || blockedByPermission(input.lastFailure))
    return {
      state: 'blocked',
      title: 'Notifications are turned off',
      body: `Notifications are turned off for Food4Love on this device. ${WHY}`,
      action: 'recheck',
      actionLabel: 'I have turned them on',
      guide: allowGuide(input.device),
      important: true,
    }

  if (input.lastFailure && !input.lastFailure.ok)
    return {
      state: 'failed',
      title: 'Notifications could not be set up',
      body: activationMessage(input.lastFailure),
      action: 'retry',
      actionLabel: 'Try again',
      guide: null,
      important: true,
    }

  return {
    state: 'off',
    title: 'Notifications are off on this device',
    body: WHY,
    action: 'enable',
    actionLabel: 'Enable notifications',
    guide: null,
    important: false,
  }
}
