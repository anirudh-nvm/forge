/**
 * A phone with Forge on it. What's saved stays between openings, the app can
 * be left and come back to, and the clock is ours. Only the device is fake:
 * storage, notifications, the screen and the internet. Everything else is the app.
 */
import { act, useEffect } from "react";
import { createRoot } from "test-renderer";
import { vi } from "vitest";
import { device, wipe } from "./device";

vi.hoisted(() => {
  process.env.EXPO_PUBLIC_FORGE_SERVER_URL = "https://forge.test";
});

vi.mock("react-native", () => import("./native"));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: "View" }));
vi.mock("@react-navigation/native", async () => ({
  ...(await import("@react-navigation/core")),
  NavigationContainer: (await import("./nativeStack")).NavigationContainer,
}));
vi.mock("@react-navigation/native-stack", () => import("./nativeStack"));
vi.mock("expo-symbols", () => ({ SymbolView: "SymbolView" }));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => {
      if (device.storageDown) throw new Error("storage isn't answering");
      if (device.storageMs > 0) await new Promise((r) => setTimeout(r, device.storageMs));
      return device.saved.get(key) ?? null;
    },
    setItem: async (key: string, value: string) => {
      if (device.storageDown) throw new Error("storage isn't answering");
      device.saved.set(key, value);
      device.writes.push({ key, value });
    },
    removeItem: async (key: string) => {
      device.saved.delete(key);
      device.writes.push({ key, value: null });
    },
    multiRemove: async (keys: string[]) => {
      for (const key of keys) device.saved.delete(key);
    },
    getAllKeys: async () => [...device.saved.keys()],
  },
}));

const { may, ask } = {
  may: (what: "notifications" | "calendar") => ({
    granted: device.allowed[what] === true,
    status: device.allowed[what] === undefined ? "undetermined" : device.allowed[what] ? "granted" : "denied",
    canAskAgain: device.allowed[what] === undefined,
  }),
  /** Like a phone, only asks once. */
  ask: (what: "notifications" | "calendar") => {
    if (device.allowed[what] === undefined) {
      device.asked.push(what);
      device.allowed[what] = device.answers[what];
    }
    return may(what);
  },
};

vi.mock("expo-notifications", () => {
  const response = (tapped: { data: Record<string, unknown> }) => ({ notification: { request: { content: tapped } } });
  return {
    SchedulableTriggerInputTypes: { DATE: "date" },
    AndroidImportance: { DEFAULT: 5 },
    setNotificationHandler: () => {},
    setNotificationChannelAsync: async () => null,
    getPermissionsAsync: async () => may("notifications"),
    requestPermissionsAsync: async () => ask("notifications"),
    cancelAllScheduledNotificationsAsync: async () => {
      device.reminders.length = 0;
    },
    scheduleNotificationAsync: async ({ content, trigger }: { content: { title: string; body: string; data: Record<string, unknown> }; trigger: { date: Date } }) => {
      device.reminders.push({ at: trigger.date, title: content.title, body: content.body, data: content.data });
      return String(device.reminders.length);
    },
    getLastNotificationResponse: () => (device.tapped ? response(device.tapped) : null),
    clearLastNotificationResponse: () => {
      device.tapped = null;
    },
    addNotificationResponseReceivedListener: (heard: (r: ReturnType<typeof response>) => void) => {
      const listener = (tapped: { data: Record<string, unknown> }) => heard(response(tapped));
      device.onTap.add(listener);
      return { remove: () => void device.onTap.delete(listener) };
    },
  };
});

vi.mock("expo-calendar", () => ({
  EntityTypes: { EVENT: "event" },
  Availability: { BUSY: "busy", FREE: "free" },
  EventStatus: { CANCELED: "canceled" },
  getCalendarPermissions: async () => may("calendar"),
  requestCalendarPermissions: async () => ask("calendar"),
  getCalendars: async () => device.calendars,
  listEvents: async (ids: string[], start: Date, end: Date) =>
    device.events.filter((e) => ids.includes(e.calendarId) && new Date(e.startDate) < end && new Date(e.endDate) > start),
}));

vi.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: async () => {
    device.covered = true;
    return true;
  },
  hide: () => {
    device.covered = false;
  },
}));

vi.mock("expo-file-system", () => ({
  File: class {
    constructor(private uri: string) {}
    get size() {
      return device.fileSize;
    }
    base64 = async () => {
      if (device.filesBroken) throw new Error("couldn't read the file");
      return "aGVsbG8=";
    };
    delete = () => void device.deleted.push(this.uri);
  },
}));
vi.mock("expo-image-picker", () => ({
  UIImagePickerControllerQualityType: { Medium: 1 },
  VideoExportPreset: { MediumQuality: 2 },
  requestCameraPermissionsAsync: async () => ({ granted: device.answers.camera }),
  launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: "file:///photo.jpg", type: "image" }] }),
  launchCameraAsync: async () => ({ canceled: false, assets: [{ uri: "file:///photo.jpg", type: "image" }] }),
}));
vi.mock("expo-audio", () => {
  const recorder = {
    uri: "file:///voice.m4a",
    prepareToRecordAsync: async () => {},
    record: () => {},
    stop: async () => {},
    getStatus: () => ({ durationMillis: 2000, metering: -20 }),
  };
  return {
    RecordingPresets: { HIGH_QUALITY: {} },
    AudioModule: { requestRecordingPermissionsAsync: async () => ({ granted: device.answers.microphone }) },
    setAudioModeAsync: async () => {},
    useAudioRecorder: () => recorder,
    useAudioRecorderState: () => ({ durationMillis: 2000 }),
  };
});

vi.stubGlobal("fetch", async (url: string, { body }: { body?: string } = {}) => {
  if (url.endsWith("/v1/code")) return new Response(JSON.stringify({ ok: true }));
  device.questions.push(body ?? "");
  const reply = device.replies.shift() ?? new TypeError("Network request failed");
  if (device.mentorMs > 0) await new Promise((r) => setTimeout(r, device.mentorMs));
  if (reply instanceof Error) throw reply;
  const text = typeof reply === "string" ? reply : JSON.stringify(reply);
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { useForge } from "../../src/context/ForgeContext";
import { OpenForge } from "../../src/context/OpenForge";
import { firstScreen } from "../../src/engine/LifecycleEngine";
import { resetForge } from "../../src/engine/ResetEngine";

type Forge = ReturnType<typeof useForge>;

export const saved = {
  put: (key: string, value: unknown) => void device.saved.set(key, JSON.stringify(value)),
  /** For what isn't kept as JSON: dates and yes/no. */
  putText: (key: string, value: string) => void device.saved.set(key, value),
  get: <T,>(key: string): T | null => {
    const value = device.saved.get(key);
    return value === undefined ? null : (JSON.parse(value) as T);
  },
  text: (key: string) => device.saved.get(key) ?? null,
  keys: () => [...device.saved.keys()].sort(),
  /** Everything `key` was set to since the phone was wiped, null where it was removed. */
  history: (key: string) => device.writes.filter((w) => w.key === key).map((w) => (w.value === null ? null : JSON.parse(w.value))),
};

/** A phone nobody has used Forge on. */
export async function wipePhone(): Promise<void> {
  device.storageDown = false;
  await resetForge();
  wipe();
}

/** What the phone was asked for and told to show. */
export const phone = {
  get asked() {
    return [...device.asked];
  },
  /** "7:00 PM it's time. gym starts now." for each reminder, soonest first. */
  get reminders() {
    return [...device.reminders]
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map((r) => `${r.at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })} ${r.title} ${r.body}`);
  },
};

export function breakStorage(): void {
  device.storageDown = true;
}

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

/** Opens Forge without its screens, and waits until it has stopped loading. */
export async function openApp() {
  let forge: Forge | null = null;
  let screen = "";
  function Probe() {
    const value = useForge();
    useEffect(() => {
      forge = value;
    });
    return null;
  }
  const root = createRoot();
  await act(async () => {
    root.render(
      <OpenForge>
        {(opening) => {
          screen = firstScreen(opening);
          return <Probe />;
        }}
      </OpenForge>
    );
  });
  await settle();

  const appState = async (state: string) => {
    await act(async () => device.onAppState.forEach((listener) => listener(state)));
    await settle();
  };
  return {
    get forge(): Forge {
      if (!forge) throw new Error("the app hasn't shown anything yet");
      return forge;
    },
    /** Where the app opened. */
    get screen(): string {
      return screen;
    },
    /** Runs something the user does, and waits for it to finish. */
    do: async (action: (forge: Forge) => unknown) => {
      await act(async () => void (await action(forge!)));
      await settle();
    },
    leave: () => appState("background"),
    comeBack: () => appState("active"),
    close: () => act(async () => root.unmount()),
  };
}
