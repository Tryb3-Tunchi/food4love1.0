// What the "this device" notification panel shows, as ONE plain-language state. Pure (no browser
// access) so every state of the journey can be tested. Never mentions technical terms.
//
// Food4Love is installed as an ordinary web app (manifest.json only: no Trusted Web Activity, no
// Digital Asset Links, no native wrapper), so on Android it runs as a browser-made WebAPK. A web page
// has no supported way to open its own Android or iPhone notification settings: Android settings
// screens are not "browsable", so Chrome refuses intent: links to them, and they would also need the
// WebAPK's generated package name, which a page cannot read. iOS has no settings link for web apps.
// So blocked states show short device-specific steps (behind one tap) and the app re-checks by
// itself when the person comes back.

import type { ActivationResult, ActivationUiStage } from '@/lib/push/activation'
import { activationMessage } from '@/lib/push/activation'
import type { PushSupport } from '@/lib/push/support'

export type DeviceState =
  | 'checking'
  | 'unavailable' // this browser/phone cannot receive them, or not offered to this account yet
  | 'install_first' // iPhone/iPad in Safari: must be added to the Home Screen first
  | 'off'
  | 'waiting' // the permission request is open
  | 'blocked' // permission refused, or the phone did not show the question
  | 'setting_up'
  | 'enabled'
  | 'failed'

export type DeviceKind =
  'android_app' | 'android_browser' | 'iphone_app' | 'computer'

// enable:  first tap (asks for permission only if it was never decided)
// recheck: READS the permission only, never asks (the old button re-asked and looped)
// retry:   run setup again after a failure that was not about permission
// ask_again: a fresh, explicit permission request, offered only when permission is undecided
export type DeviceAction = 'enable' | 'retry' | 'recheck' | 'ask_again'

// Result of the last "Check again" (null = not checked since the last attempt)
export type RecheckState = 'denied' | 'still_default' | null

export interface DeviceViewInput {
  support: PushSupport | 'checking'
  enrolledKnown: boolean
  enrolled: boolean
  onHere: boolean // this browser holds a subscription and a stored device id
  serverConfirmed: boolean | null // the server lists this device for this account (null = loading)
  busy: boolean
  busyStage: ActivationUiStage | null
  permission: 'default' | 'granted' | 'denied' | null
  lastFailure: ActivationResult | null
  recheck: RecheckState
  shownHere: boolean // a Food4Love notification was really displayed on this device
  mayAskAgain: boolean // false once "Ask me again" was used this visit: no request loops
  device: DeviceKind
}

export interface DeviceView {
  state: DeviceState
  title: string
  body: string
  action: DeviceAction | null
  actionLabel: string | null
  secondary: { action: DeviceAction; label: string } | null
  guide: string[] | null // numbered steps for changing a phone setting
  guideOpen: boolean // false: the steps sit behind a "How do I allow them?" tap
  important: boolean // keep on screen (scroll into view, announce politely)
}

export function deviceKind(platform: string, installed: boolean): DeviceKind {
  if (platform === 'android')
    return installed ? 'android_app' : 'android_browser'
  if (platform === 'ios') return 'iphone_app'
  return 'computer'
}

const COME_BACK = 'Come back here. Food4Love finishes setting up by itself.'

export function allowGuide(device: DeviceKind): string[] {
  switch (device) {
    case 'android_app':
      return [
        'Press and hold the Food4Love icon, then tap App info.',
        'Tap Notifications and turn on Allow notifications.',
        COME_BACK,
      ]
    case 'android_browser':
      return [
        'Tap the icon to the left of the web address, then Permissions.',
        'Set Notifications to Allow.',
        COME_BACK,
      ]
    case 'iphone_app':
      return [
        'Open the Settings app, then Notifications, then Food4Love.',
        'Turn on Allow Notifications.',
        COME_BACK,
      ]
    default:
      return [
        'Click the icon to the left of the web address.',
        'Set Notifications to Allow.',
        COME_BACK,
      ]
  }
}

function whereToAllow(device: DeviceKind) {
  if (device === 'iphone_app')
    return 'Allow notifications for Food4Love in iPhone Settings.'
  if (device === 'android_app')
    return 'Allow notifications for Food4Love in your phone settings.'
  return 'Allow notifications for this site in your browser settings.'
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
    secondary: null,
    guide: null,
    guideOpen: false,
    important: false,
  }
  if (
    input.support === 'checking' ||
    (input.onHere && input.serverConfirmed === null)
  )
    return {
      state: 'checking',
      title: 'Checking this device…',
      body: '',
      ...none,
    }
  // Success only when the SERVER lists this device, not merely because a local id exists.
  // Being registered is not proof that the phone displays alerts: say so until one has appeared.
  if (input.onHere && input.serverConfirmed === true)
    return {
      state: 'enabled',
      title: 'Notifications are set up on this device',
      body: input.shownHere
        ? 'Food4Love alerts have appeared on this device.'
        : 'Send a test to check that alerts appear on this device.',
      ...none,
    }
  if (input.support === 'needs-install-ios')
    return {
      state: 'install_first',
      title: 'Add Food4Love to your Home Screen',
      body: 'On iPhone and iPad, notifications work only in the Food4Love app on your Home Screen.',
      ...none,
      guide: [
        'In Safari, tap Share (the square with an arrow).',
        'Tap Add to Home Screen, then Add.',
        'Open Food4Love from your Home Screen and enable notifications there.',
      ],
      guideOpen: true,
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
    // the browser gives no signal that a prompt is really on screen, so never claim that it is
    if (input.busyStage === 'permission')
      return {
        state: 'waiting',
        title: 'Asking for permission…',
        body: 'If a box appears, choose Allow.',
        ...none,
        important: true,
      }
    if (input.busyStage === 'permission_slow')
      return {
        state: 'waiting',
        title: 'No box on your screen?',
        body: `Your phone may be blocking it. ${whereToAllow(input.device)}`,
        ...none,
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

  if (
    input.permission === 'denied' ||
    input.recheck !== null ||
    blockedByPermission(input.lastFailure)
  ) {
    const blocked = {
      state: 'blocked' as const,
      action: 'recheck' as const,
      actionLabel: 'Check again',
      secondary: null,
      guide: allowGuide(input.device),
      important: true,
    }
    if (input.recheck === 'still_default' && input.permission !== 'denied')
      // neither allowed nor blocked: a fresh request is possible, but only from its own tap
      return {
        ...blocked,
        title: 'Not allowed yet',
        body: `${whereToAllow(input.device)} If you just did, close Food4Love completely and open it again.`,
        secondary: input.mayAskAgain
          ? { action: 'ask_again', label: 'Ask me again' }
          : null,
        guideOpen: true,
      }
    if (input.recheck === 'denied')
      return {
        ...blocked,
        title: 'Still turned off',
        body: whereToAllow(input.device),
        guideOpen: true,
      }
    return {
      ...blocked,
      title: 'Notifications need permission',
      body: whereToAllow(input.device),
      guideOpen: false,
    }
  }

  if (input.lastFailure && !input.lastFailure.ok)
    return {
      state: 'failed',
      title: 'Notifications could not be set up',
      body: activationMessage(input.lastFailure),
      ...none,
      action: 'retry',
      actionLabel: 'Try again',
      important: true,
    }

  const disconnected = input.onHere && input.serverConfirmed === false
  return {
    state: 'off',
    title: disconnected ? 'Reconnect notifications' : 'Stay updated',
    body: disconnected
      ? 'This device is no longer receiving Food4Love alerts.'
      : 'Get alerts about messages, matches and bookings.',
    ...none,
    action: 'enable',
    actionLabel: 'Enable notifications',
  }
}
