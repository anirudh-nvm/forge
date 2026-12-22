import * as Notifications from "expo-notifications";
import { displayTitle, type Commitment } from "../types/commitment";
import { dayMinutesNow, parseTimeToMinutes as sharedTimeToMinutes } from "../utils/timeUtils";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

function parseTimeToMinutes(timeStr: string): number {
  // Shared parser: 12–4 AM is tonight, the end of today's plan.
  if (!/\d/.test(timeStr)) return -1;
  return sharedTimeToMinutes(timeStr);
}

function scheduledDate(timeStr: string): Date {
  // Up after midnight, today's plan still counts from the day before.
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, now.getHours() * 60 + now.getMinutes() - dayMinutesNow(now));
  const minutes = parseTimeToMinutes(timeStr);
  if (minutes < 0) return today;
  return new Date(today.getTime() + minutes * 60 * 1000);
}

export async function requestPermission(): Promise<boolean> {
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === "granted") return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

export async function hasPermission(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === "granted";
}

export async function scheduleCommitmentReminder(
  commitment: Commitment
): Promise<string | null> {
  const has = await hasPermission();
  if (!has) return null;

  const triggerDate = scheduledDate(commitment.startTime);
  if (triggerDate.getTime() <= Date.now()) return null;

  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: "it's time.",
      body: `${displayTitle(commitment)} starts now.`,
      data: { commitmentId: commitment.id, type: "commitment_start" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerDate,
    },
  });

  return id;
}

export async function scheduleFollowUp(
  commitment: Commitment
): Promise<string | null> {
  const has = await hasPermission();
  if (!has) return null;

  const triggerDate = scheduledDate(commitment.endTime);
  if (triggerDate.getTime() <= Date.now()) return null;

  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: "how did it go?",
      body: `did you complete ${displayTitle(commitment).toLowerCase()}?`,
      data: { commitmentId: commitment.id, type: "follow_up" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerDate,
    },
  });

  return id;
}

export async function scheduleMorningBrief(
  summary: string
): Promise<string | null> {
  const has = await hasPermission();
  if (!has) return null;

  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: "good morning.",
      body: summary || "your day is ready. take a look.",
      data: { type: "morning_brief" },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: 8,
      minute: 0,
    },
  });

  return id;
}

export async function schedulePlanReminders(
  commitments: Commitment[]
): Promise<void> {
  await cancelAllScheduled();

  for (const c of commitments) {
    if (c.completed) continue;
    await scheduleCommitmentReminder(c);
    await scheduleFollowUp(c);
  }
}

export async function cancelAllScheduled(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

export async function cancelById(id: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(id);
}

export async function getAllScheduled(): Promise<Notifications.NotificationRequest[]> {
  return Notifications.getAllScheduledNotificationsAsync();
}
