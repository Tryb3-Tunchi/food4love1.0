// What the "this device" notification panel shows, as ONE plain-language state. Pure (no browser
// access) so every state of the journey can be tested. Never mentions technical terms.
//
// Food4Love is installed as an ordinary web app (manifest.json only: no Trusted Web Activity, no
// Digital Asset Links, no native wrapper), so on Android it runs as a browser-made WebAPK. A web page
// has no supported way to open its own Android or iPhone notification settings: Android settings
// screens are not "browsable", so Chrome refuses intent: links to them, and they would also need the
// WebAPK's generated package name, which a page cannot read. iOS has no settings link for web apps.
// So blocked states show short device-specific steps and the app re-checks by itself on return.
//
// Android has TWO switches, and the page can only read the browser's one:
//   1. the phone's per-app switch (App info > Notifications), and
//   2. the browser's site permission for Food4Love (Chrome / Samsung Internet site settings).
// The first blocked screen points at (1). If the person comes back and the browser STILL reports
// "blocked" (or keeps suppressing the request), the next screen points at (2) instead of repeating
// a step they have already done.
//
// Decisions use the LIVE permission: once it reads "granted", old permission warnings disappear.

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

export type BrowserFamily = 'chrome' | 'samsung' | 'safari' | 'other'

// enable:    first tap (asks for permission only if it was never decided)
// recheck:   READS the permission only, never asks
// retry:     setup again after a failure that was not about permission (never asks: permission
//            is already granted whenever this is offered)
// ask_again: a fresh, explicit permission request, offered only while permission is undecided
export type DeviceAction = 'enable' | 'retry' | 'recheck' | 'ask_again'

// Result of the last "Check again" / return to the app (null = not checked since the last attempt)
export type RecheckState = 'denied' | 'still_default' | null

export interface DeviceViewInput {
  support: PushSupport | 'checking'
  enrolledKnown: boolean
  enrolled: boolean
  onHere: boolean // this browser holds a subscription and a stored device id
  serverConfirmed: boolean | null // the server lists this device for this account (null = loading)
  busy: boolean
  busyStage: ActivationUiStage | null
  permission: 'default' | 'granted' | 'denied' | null // LIVE value
  lastFailure: ActivationResult | null
  recheck: RecheckState
  permissionFailures: number // permission-related failures since this screen opened
  shownHere: boolean // a Food4Love notification was really displayed on this device
  device: DeviceKind
  browser: BrowserFamily
  site: string // this site's host name, shown in browser-setting steps
}

export interface DeviceView {
  state: DeviceState
  title: string
  body: string
  action: DeviceAction | null
  actionLabel: string | null
  guide: string[] | null // numbered steps for changing a setting
  guideOpen: boolean // false: the steps sit behind a "How do I allow them?" tap
  important: boolean // keep on screen (scroll into view, announce politely)
}

export function deviceKind(platform: string, installed: boolean): DeviceKind {
  if (platform === 'android')
    return installed ? 'android_app' : 'android_browser'
  if (platform === 'ios') return 'iphone_app'
  return 'computer'
}

export function browserFamily(userAgent: string): BrowserFamily {
  if (/SamsungBrowser\//.test(userAgent)) return 'samsung'
  if (/(Chrome|CriOS)\//.test(userAgent)) return 'chrome'
  if (/Safari\//.test(userAgent)) return 'safari'
  return 'other'
}

const COME_BACK = 'Come back here. Food4Love finishes setting up by itself.'

// Level 1: the phone's own switch for Food4Love (or the browser's, outside an installed app)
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

// Level 2: the browser's site permission (Android only has two levels; iPhone has one)
export function siteGuide(
  device: DeviceKind,
  browser: BrowserFamily,
  site: string,
): string[] {
  if (device === 'iphone_app' || device === 'computer')
    return allowGuide(device)
  if (browser === 'samsung')
    return [
      'Open Samsung Internet, tap the menu (three lines), then Settings.',
      'Tap Sites and downloads, then Notifications.',
      `Find ${site} and allow it.`,
      COME_BACK,
    ]
  return [
    'Open Chrome, tap the menu (three dots), then Settings.',
    'Tap Site settings, then Notifications.',
    `Find ${site} and set it to Allow.`,
    COME_BACK,
  ]
}

function browserName(browser: BrowserFamily) {
  return browser === 'samsung'
    ? 'Samsung Internet'
    : browser === 'chrome'
      ? 'Chrome'
      : 'Your browser'
}

function whereToAllow(device: DeviceKind) {
  if (device === 'iphone_app')
    return 'Allow notifications for Food4Love in iPhone Settings.'
  if (device === 'android_app')
    return 'Allow notifications for Food4Love in your phone settings.'
  return 'Allow notifications for this site in your browser settings.'
}

export function isPermissionFailure(result: ActivationResult | null) {
  if (!result || result.ok) return false
  return (
    result.reason === 'denied' ||
    result.reason === 'no_prompt' ||
    result.reason === 'dismissed' ||
    (result.reason === 'timeout' && result.stage === 'permission')
  )
}

export function deviceView(input: DeviceViewInput): DeviceView {
  const none = {
    action: null,
    actionLabel: null,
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
      title: 'Notifications are on',
      body: input.shownHere
        ? 'Alerts have appeared on this device.'
        : 'This device is registered. Send a test to see an alert appear.',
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
        guideOpen: false,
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

  const failure = input.lastFailure
  const granted = input.permission === 'granted'

  // Permission reads "granted" but the phone still refused to set up alerts (Android's per-app
  // switch is the usual cause). Try again never asks for permission here: it is already granted.
  if (
    granted &&
    failure &&
    !failure.ok &&
    failure.reason === 'subscribe_refused'
  )
    return {
      state: 'blocked',
      title: 'Your phone is still blocking alerts',
      body: activationMessage(failure),
      action: 'retry',
      actionLabel: 'Try again',
      guide:
        input.device === 'android_app'
          ? allowGuide('android_app')
          : siteGuide(input.device, input.browser, input.site),
      guideOpen: true,
      important: true,
    }

  // Permission problems only while the LIVE permission is not granted.
  if (
    !granted &&
    (input.permission === 'denied' ||
      input.recheck !== null ||
      isPermissionFailure(failure))
  ) {
    const undecided = input.permission === 'default'
    // undecided again (back from settings, or the box was closed): ask once more, from a tap
    if (
      undecided &&
      input.permissionFailures < 2 &&
      (input.recheck === 'still_default' ||
        (failure && !failure.ok && failure.reason === 'dismissed'))
    )
      return {
        state: 'blocked',
        title: 'One more step',
        body: 'Tap Allow notifications, then choose Allow.',
        action: 'ask_again',
        actionLabel: 'Allow notifications',
        guide: null,
        guideOpen: false,
        important: true,
      }
    // the first step did not change what the browser reports: point at the browser's setting
    if (
      input.recheck === 'denied' ||
      (undecided && input.permissionFailures >= 2)
    )
      return {
        state: 'blocked',
        title: 'Still blocked',
        body:
          input.device === 'android_app' || input.device === 'android_browser'
            ? `Your phone setting may already be on. ${browserName(input.browser)} is still blocking notifications for Food4Love.`
            : whereToAllow(input.device),
        action: 'recheck',
        actionLabel: 'Check again',
        guide: siteGuide(input.device, input.browser, input.site),
        guideOpen: true,
        important: true,
      }
    return {
      state: 'blocked',
      title: 'Notifications need permission',
      body: whereToAllow(input.device),
      action: 'recheck',
      actionLabel: 'Check again',
      guide: allowGuide(input.device),
      guideOpen: false,
      important: true,
    }
  }

  // a genuine setup failure (permission is granted, or the failure was not about permission)
  if (failure && !failure.ok && !isPermissionFailure(failure))
    return {
      state: 'failed',
      title: 'Notifications could not be set up',
      body: activationMessage(failure),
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
