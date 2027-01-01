// lib/notifications.js — phone notifications that need NO server (free Spark plan).
//
// 1. "Starting soon" reminders: when you register for an event, the phone itself
//    schedules reminders (1 day before, 1 hour before, at start). The operating system
//    shows them at the right time even if the app is closed.
// 2. "Results are out": shown instantly when your certificate arrives while the app
//    is open or in the background.
//
// Remote push (from a server) is intentionally NOT used — it needs Cloud Functions
// (Blaze plan) or extra push-service setup.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { toDate } from '../constants/rewards';

const SUPPORTED = Platform.OS === 'android' || Platform.OS === 'ios';
const PREFIX = 'heckfest-reminder:';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const CHANNELS = { reminders: 'event-reminders', results: 'event-results', invites: 'team-invites', queries: 'query-answers' };

const formatTime = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// The reminders scheduled for each event you joined.
const REMINDERS = [
  {
    key: '1d',
    before: DAY,
    content: (r, start) => ({
      title: `⏰ Tomorrow: ${r.eventName}`,
      body: `Starts at ${formatTime(start)}${r.location ? ` · ${r.location}` : ''}. Don't miss it!`,
    }),
  },
  {
    key: '1h',
    before: HOUR,
    content: (r) => ({
      title: `⏰ Starting soon: ${r.eventName}`,
      body: `Starts in 1 hour${r.location ? ` at ${r.location}` : ''}. Get ready!`,
    }),
  },
  {
    key: 'start',
    before: 0,
    content: (r) => ({
      title: `🎉 ${r.eventName} is starting now`,
      body: r.location ? `Head to ${r.location}. Good luck!` : 'Good luck and have fun!',
    }),
  },
];

let handlerSet = false;
export function configureNotifications() {
  if (!SUPPORTED || handlerSet) return;
  handlerSet = true;
  // Show notifications as a banner even when the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

let channelsReady = null;
function ensureChannels() {
  if (Platform.OS !== 'android') return Promise.resolve();
  if (!channelsReady) {
    channelsReady = Promise.all([
      Notifications.setNotificationChannelAsync(CHANNELS.reminders, {
        name: 'Event reminders',
        description: 'Reminders before events you registered for start',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      }),
      Notifications.setNotificationChannelAsync(CHANNELS.results, {
        name: 'Results & certificates',
        description: 'When results are published for events you joined',
        importance: Notifications.AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync(CHANNELS.invites, {
        name: 'Team invitations',
        description: 'When someone invites you to join their team',
        importance: Notifications.AndroidImportance.HIGH,
      }),
      Notifications.setNotificationChannelAsync(CHANNELS.queries, {
        name: 'Answers to your queries',
        description: 'When a problem you reported gets an answer',
        importance: Notifications.AndroidImportance.HIGH,
      }),
    ]).catch((e) => {
      channelsReady = null;
      throw e;
    });
  }
  return channelsReady;
}

// true if we may show notifications. Asks the user only when `ask` is true
// (and only if the system still allows asking).
let asking = null;
export async function ensurePermission({ ask = false } = {}) {
  if (!SUPPORTED) return false;
  await ensureChannels(); // Android 13+ only shows the prompt once a channel exists
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!ask || current.canAskAgain === false) return false;
  if (!asking) asking = Notifications.requestPermissionsAsync().finally(() => { asking = null; });
  const res = await asking;
  return !!res.granted;
}

// The reminders that SHOULD exist right now for these registrations.
function desiredReminders(registrations, now) {
  const out = [];
  registrations.forEach((r) => {
    const start = toDate(r.eventStartDate);
    if (!r.eventId || !start) return;
    REMINDERS.forEach((rem) => {
      const fireAt = start.getTime() - rem.before;
      if (fireAt <= now + 10 * 1000) return; // already passed
      out.push({
        identifier: `${PREFIX}${r.eventId}:${rem.key}`,
        fireAt,
        content: {
          ...rem.content(r, start),
          sound: 'default',
          data: { eventId: r.eventId, kind: 'reminder', fireAt },
        },
      });
    });
  });
  return out;
}

async function scheduledReminders() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.filter((n) => typeof n.identifier === 'string' && n.identifier.startsWith(PREFIX));
}

// Make the phone's scheduled reminders match the user's registrations:
// schedule new ones, move changed ones, cancel ones that are no longer needed.
// Calls are queued so two syncs never run at the same time.
let queue = Promise.resolve();
export function syncEventReminders(registrations) {
  if (!SUPPORTED) return Promise.resolve();
  const run = async () => {
    const now = Date.now();
    const desired = desiredReminders(registrations, now);
    const existing = await scheduledReminders();
    const wanted = new Map(desired.map((d) => [d.identifier, d]));

    // Cancel reminders that are gone or whose time changed.
    for (const n of existing) {
      const d = wanted.get(n.identifier);
      if (!d || n.content?.data?.fireAt !== d.fireAt) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      } else {
        wanted.delete(n.identifier); // already scheduled correctly
      }
    }
    if (wanted.size === 0) return;

    // Only ask for permission when there is actually something to remind about.
    if (!(await ensurePermission({ ask: true }))) return;

    for (const d of wanted.values()) {
      await Notifications.scheduleNotificationAsync({
        identifier: d.identifier,
        content: d.content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: d.fireAt,
          ...(Platform.OS === 'android' ? { channelId: CHANNELS.reminders } : {}),
        },
      });
    }
  };
  queue = queue.then(run).catch((e) => console.warn('Reminder sync failed:', e?.message || e));
  return queue;
}

// Remove every event reminder (on sign-out).
export function cancelAllEventReminders() {
  if (!SUPPORTED) return Promise.resolve();
  const run = async () => {
    const existing = await scheduledReminders();
    for (const n of existing) await Notifications.cancelScheduledNotificationAsync(n.identifier);
  };
  queue = queue.then(run).catch((e) => console.warn('Cancel reminders failed:', e?.message || e));
  return queue;
}

// Show a notification immediately (never asks for permission).
export async function notifyNow({ title, body, data, channel = CHANNELS.results }) {
  if (!SUPPORTED) return;
  try {
    if (!(await ensurePermission())) return;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data, sound: 'default' },
      trigger: Platform.OS === 'android' ? { channelId: channel } : null,
    });
  } catch (e) {
    console.warn('Notification failed:', e?.message || e);
  }
}
