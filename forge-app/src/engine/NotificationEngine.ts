/** Reminders for today's plan: when each thing starts, and asking how it went. */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { forgeDate } from "../day/ForgeDay";
import { isOnCalendar, isPromise } from "../day/Promises";
import { nameOf, type Commitment } from "../types/commitment";
import type { TodayPlan } from "../types/todayPlan";
import { dayMinutesNow, parseTimeToMinutes } from "../utils/timeUtils";

const CHANNEL = "forge-reminders";

export type Reminder = { at: Date; title: string; body: string; commitmentId: string };

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** A plan time on the clock. Up after midnight, the plan still counts from the day before. */
function clockTime(time: string, now: Date): Date {
  const daysBack = dayMinutesNow(now) >= 24 * 60 ? 1 : 0;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, 0, parseTimeToMinutes(time));
}

/** What is still ahead on the plan. Their calendar does its own reminding, and how it went is only asked about promises. */
export function remindersFor(plan: TodayPlan | null, now: Date): Reminder[] {
  if (!plan) return [];
  const about = (c: Commitment): Reminder[] => [
    { at: clockTime(c.startTime, now), title: "it's time.", body: `${nameOf(c)} starts now.`, commitmentId: c.id },
    ...(isPromise(c)
      ? [{ at: clockTime(c.endTime, now), title: "how did it go?", body: `did you complete ${nameOf(c)}?`, commitmentId: c.id }]
      : []),
  ];
  return plan.commitments.filter((c) => !c.completed && !isOnCalendar(c)).flatMap(about).filter((r) => r.at > now);
}

/** Asks once the day is really on: they've said the plan looks good. */
async function mayRemind(ask: boolean): Promise<boolean> {
  if ((await Notifications.getPermissionsAsync()).granted) return true;
  if (!ask) return false;
  // Android only shows the question once there is a channel.
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL, { name: "reminders", importance: Notifications.AndroidImportance.DEFAULT });
  }
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function replaceReminders(plan: TodayPlan | null): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const reminders = remindersFor(plan, new Date());
  if (reminders.length === 0 || !(await mayRemind(plan?.status === "active"))) return;
  for (const { at, title, body, commitmentId } of reminders) {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { commitmentId, day: forgeDate() } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

let latest: Promise<void> = Promise.resolve();

/** Makes the phone's reminders match the plan. One change at a time, so two quick ones never mix. */
export function keepReminders(plan: TodayPlan | null): Promise<void> {
  latest = latest.then(() => replaceReminders(plan)).catch(() => {});
  return latest;
}

/** Calls `open` with the promise a tapped reminder is about: the one that opened the app, and any after it. */
export function onReminderTap(open: (commitmentId: string) => void): () => void {
  const heard = ({ notification }: Notifications.NotificationResponse) => {
    Notifications.clearLastNotificationResponse();
    const { commitmentId, day } = notification.request.content.data ?? {};
    // Names come back every day, so yesterday's "gym" isn't today's.
    if (typeof commitmentId === "string" && day === forgeDate()) open(commitmentId);
  };
  const first = Notifications.getLastNotificationResponse();
  if (first) heard(first);
  const subscription = Notifications.addNotificationResponseReceivedListener(heard);
  return () => subscription.remove();
}
