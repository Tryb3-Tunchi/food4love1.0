// What the "this device" notification panel shows, as ONE plain-language state. Pure (no browser
// access) so every state of the journey can be tested. Never mentions technical terms.
//
// Food4Love is installed as an ordinary web app (manifest.json only: no Trusted Web Activity, no
// Digital Asset Links, no native wrapper), so on Android it runs as a browser-made WebAPK. A web page
// has no supported way to open its own Android or iPhone notification settings: Android settings
// screens are not "browsable", so Chrome refuses intent: links to them, and they would also need the
// WebAPK's generated package name, which a page cannot read. iOS has no settings link for web apps.
// So blocked states show short device-specific steps, ALWAYS behind a help link (progressive
// disclosure), and the app re-checks by itself when the person comes back.
//
// Android has TWO switches, and the page can only read the browser's one:
//   1. the phone's per-app switch (App info > Notifications), and
//   2. the browser's site permission for Food4Love (Chrome / Samsung Internet site settings).
// The page cannot tell which one is off. The first blocked screen points at (1). If the person
// comes back and the browser STILL reports "not allowed", the next screen says exactly that (what
// the browser reports) and offers the steps for (2), instead of repeating a step already done.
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

// enable:       first tap (asks for permission only if it was never decided)
// recheck:      READS the permission only, never asks
// retry:        setup again after a failure that was not about permission (never asks)
// ask_again:    a fresh, explicit permission request, offered only while permission is undecided
// stop_waiting: "No box appeared?" while the request is open: stop waiting at once (a late
//               "Allow" is still picked up by the permission watch and the return check)
export type DeviceAction =
  'enable' | 'retry' | 'recheck' | 'ask_again' | 'stop_waiting'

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
  site: string // this site's host name (window.location.host), shown in browser-setting steps
}

export interface DeviceView {
  state: DeviceState
  title: string
  body: string
  action: DeviceAction | null // the ONE primary button
  actionLabel: string | null
  link: { action: DeviceAction; label: string } | null // a quiet secondary text action
  guide: string[] | null // numbered steps, always behind the help link
  guideLabel: string // the help link's text
  guideOpen: boolean // kept for callers; steps start collapsed in every state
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
const HOW = 'How do I allow them?'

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
      : 'your browser'
}

function whereToAllow(device: DeviceKind) {
  if (device === 'iphone_app')
    return 'Allow notifications for Food4Love in iPhone Settings.'
  if (device === 'android_app')
    return 'Allow notifications for Food4Love in your phone settings.'
  return 'Allow notifications for this site in your browser settings.'
}

// After the first step was followed and the browser STILL reports "not allowed". Says only what
// the browser reports; never claims to know which switch is off.
function stillNotAllowed(device: DeviceKind, browser: BrowserFamily) {
  if (device === 'iphone_app')
    return 'Notifications are still off for Food4Love in iPhone Settings.'
  const name = browserName(browser)
  if (device === 'android_app')
    return `Still not allowed here. If App info already allows notifications, check ${name}'s setting too.`
  if (device === 'android_browser')
    return `${name === 'your browser' ? 'Your browser' : name} still doesn't allow notifications for this site.`
  return "Your browser still doesn't allow notifications for this site."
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
    link: null,
    guide: null,
    guideLabel: HOW,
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
  // Compact: no panel, no instructions. Registered is not "delivered": that claim is made only
  // once an alert has really appeared here (the test and "Check this device" show the rest).
  if (input.onHere && input.serverConfirmed === true)
    return {
      state: 'enabled',
      title: 'Enabled on this device',
      body: input.shownHere ? 'Alerts have appeared on this device.' : '',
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
      guideLabel: 'Show me how',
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
    // The browser gives no signal that a prompt is really on screen, so never claim that it is.
    // "No box appeared?" is offered AT ONCE, so nobody has to wait out the time limit; the limit
    // itself stays long enough for a person reading and accepting a real prompt.
    if (
      input.busyStage === 'permission' ||
      input.busyStage === 'permission_slow'
    )
      return {
        state: 'waiting',
        title: 'Asking for permission…',
        body:
          input.busyStage === 'permission'
            ? 'If a box appears, choose Allow.'
            : 'Still waiting. Your phone may be hiding the request.',
        ...none,
        link: { action: 'stop_waiting', label: 'No box appeared?' },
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
      ...none,
      action: 'retry',
      actionLabel: 'Try again',
      guide:
        input.device === 'android_app'
          ? allowGuide('android_app')
          : siteGuide(input.device, input.browser, input.site),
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
        ...none,
        action: 'ask_again',
        actionLabel: 'Allow notifications',
        important: true,
      }
    // the first step did not change what the browser reports: say so, offer the NEXT steps
    if (
      input.recheck === 'denied' ||
      (undecided && input.permissionFailures >= 2)
    )
      return {
        state: 'blocked',
        title: 'Still not allowed',
        body: stillNotAllowed(input.device, input.browser),
        ...none,
        action: 'recheck',
        actionLabel: 'Check again',
        guide: siteGuide(input.device, input.browser, input.site),
        important: true,
      }
    return {
      state: 'blocked',
      title: 'Notifications need permission',
      body: whereToAllow(input.device),
      ...none,
      action: 'recheck',
      actionLabel: 'Check again',
      guide: allowGuide(input.device),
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
