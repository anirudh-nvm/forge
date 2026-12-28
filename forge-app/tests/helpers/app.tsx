/**
 * The whole app on the fake phone, used the way a person uses it: read what's
 * on the screen, tap it, type, and let time pass. `openForge` starts it from
 * nothing, as after closing it completely.
 */
import { act, createElement } from "react";
import { createRoot, type TestInstance, type TestNode } from "test-renderer";
import { vi } from "vitest";
import { forgeDate } from "../../src/day/ForgeDay";
import type { MentorPersonality } from "../../src/onboarding/OnboardingTypes";
import type { TodayPlan } from "../../src/types/todayPlan";
import { phone, saved, wipePhone } from "./phone";
import { device, type AlertButton, type FakeEvent, type Lit, type Permission } from "./device";
import { opacityOf, styleOf } from "./native";

export { saved } from "./phone";

const CLOCK = ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const;

/** A phone nobody has used Forge on. Its clock says `at`, and only moves when a test waits. */
export async function newPhone(at: Date): Promise<void> {
  await wipePhone();
  vi.useFakeTimers({ toFake: [...CLOCK] });
  vi.clearAllTimers();
  vi.setSystemTime(at);
}

/** Someone who has been here before, with this plan for today if they have one. */
export function someoneBack({ plan, lastHere, ...who }: { plan?: TodayPlan; lastHere?: string; userName?: string; lifeDirection?: string; personality?: MentorPersonality } = {}): void {
  saved.putText("forge:onboarding_complete", "true");
  saved.put("forge:user_name", who.userName ?? "ani");
  saved.put("forge:priorities", ["studies", "health"]);
  saved.put("forge:personality", who.personality ?? "supportive");
  if (who.lifeDirection) saved.put("forge:identity", { lifeDirections: [{ title: who.lifeDirection }] });
  if (plan) saved.put("forge:today_plan", plan);
  saved.putText("forge:last_active_date", lastHere ?? forgeDate());
}

const isText = (node: TestNode): node is string => typeof node === "string";
const words = (node: TestNode): string => (isText(node) ? node : node.children.map(words).join(""));
/** Fainter than this can't be read. */
const READABLE = 0.2;

/** What can be read in `node`, one line per text, top to bottom. */
function linesIn(node: TestInstance): string[] {
  if (opacityOf(node.props.style) < READABLE) return [];
  if (node.type === "Text") return [words(node)];
  if (node.type === "TextInput") return [node.props.value || node.props.placeholder || ""];
  return node.children.flatMap((child) => (isText(child) ? [child] : linesIn(child)));
}

const nameOf = (node: TestInstance): string => node.props.accessibilityLabel ?? linesIn(node).join(" ");
const hidden = (node: TestInstance | null): boolean => !!node && (opacityOf(node.props.style) < READABLE || hidden(node.parent));

/** Whether its words sit in the middle, by their own style or by that of what they are in. */
function isCentred(node: TestInstance): boolean {
  if (styleOf(node.props.style).textAlign === "center") return true;
  for (let inside = node, around = node.parent; around; inside = around, around = around.parent) {
    const { flexDirection, justifyContent, alignItems } = styleOf([around.props.style, around.props.contentContainerStyle]);
    if ((flexDirection === "row" ? justifyContent : (styleOf(inside.props.style).alignSelf ?? alignItems)) === "center") return true;
  }
  return false;
}

/** The room before its words: its own, and that of everything it is in. */
function roomBefore(node: TestInstance | null): number {
  if (!node) return 0;
  const room = styleOf([node.props.style, node.props.contentContainerStyle]);
  const first = (...sizes: unknown[]) => Number(sizes.find((size) => size !== undefined) ?? 0);
  return first(room.paddingLeft, room.paddingHorizontal, room.padding) + first(room.marginLeft, room.marginHorizontal, room.margin) + roomBefore(node.parent);
}

/** Opens the app from nothing: no memory but what the phone saved. */
export async function openForge() {
  vi.resetModules();
  device.onAppState.clear();
  device.onTap.clear();
  device.alert = null;
  const { default: App } = await import("../../App");
  // The app loads these on its own a moment later. Ready now, so a test never runs ahead of them.
  await import("../../src/engine/NotificationEngine");
  await import("expo-calendar");
  const errors: unknown[] = [];
  // React says what's wrong out loud: two rows with the same key, a change outside a tap.
  vi.spyOn(console, "error").mockImplementation((...said) => void errors.push(new Error(said.map(String).join(" "))));
  const root = createRoot({ textComponentTypes: ["Text"], onUncaughtError: (e) => errors.push(e), onCaughtError: (e) => errors.push(e) });
  const passing = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
      await new Promise((done) => setImmediate(done));
    });
  await act(async () => root.render(createElement(App)));
  await passing(0);

  /** What is in front of them: a pop-up when one is open, or else the last screen. */
  const front = (): TestInstance => {
    if (errors.length > 0) throw errors[0];
    const [popUp] = root.container.queryAll((n) => n.type === "Modal").reverse();
    return popUp ?? root.container.queryAll((n) => n.type === "Screen" && n.props.showing)[0] ?? root.container;
  };
  const lines = (): string[] => {
    const { alert } = device;
    if (alert) return [alert.title, ...(alert.message ? [alert.message] : []), ...alert.buttons.map((b) => b.text ?? "")];
    return linesIn(front()).filter((line) => line.trim() !== "");
  };
  /** Every piece of text on the screen that isn't inside another. */
  const texts = (): TestInstance[] =>
    front().queryAll((n) => (n.type === "Text" || n.type === "TextInput") && n.parent?.type !== "Text" && !hidden(n) && linesIn(n).some((line) => line.trim() !== ""));
  const showing = () => `\n\nOn the screen:\n${lines().map((l) => `  ${l}`).join("\n")}\n`;

  const only = <T,>(found: T[], what: string): T => {
    if (found.length !== 1) throw new Error(`${found.length === 0 ? "Nothing" : `${found.length} things`} to ${what}.${showing()}`);
    return found[0];
  };

  const answerAlert = (buttons: AlertButton[], label: string) => {
    const { onPress } = only(buttons.filter((b) => b.text === label), `tap "${label}"`);
    device.alert = null;
    onPress?.();
  };

  const app = {
    /** Everything they can read, line by line. */
    lines,
    /** Whether they can read `text` somewhere. */
    sees: (text: string): boolean => lines().some((line) => line.includes(text)),
    /** How often `text` is on the screen as a line of its own. */
    count: (text: string): number => lines().filter((line) => line === text).length,
    /** What sits in the middle instead of starting on the left. */
    get centred(): string[] {
      return texts().filter(isCentred).flatMap(linesIn);
    },
    /** What starts less than `room` from the edge of the screen. */
    closerThan: (room: number): string[] => texts().filter((n) => roomBefore(n) < room).flatMap(linesIn),
    /** What they can tap, by name. */
    get buttons(): string[] {
      if (device.alert) return device.alert.buttons.map((b) => b.text ?? "");
      return front().queryAll((n) => n.type === "Pressable" && !hidden(n) && !n.props.disabled).map(nameOf);
    },
    /** Taps what is called `label`, or has it as one of its lines. */
    async tap(label: string): Promise<void> {
      await act(async () => {
        if (device.alert) return answerAlert(device.alert.buttons, label);
        const all = front().queryAll((n) => n.type === "Pressable" && !hidden(n));
        const exact = all.filter((n) => nameOf(n) === label);
        const target = only(exact.length > 0 ? exact : all.filter((n) => linesIn(n).includes(label)), `tap "${label}"`);
        if (target.props.disabled) throw new Error(`"${label}" can't be tapped right now.${showing()}`);
        // A phone doesn't wait for what a tap sets going.
        Promise.resolve(target.props.onPress?.()).catch((e: unknown) => errors.push(e));
      });
      await passing(0);
    },
    /** Keeps a finger on what is called `label`. */
    async hold(label: string): Promise<void> {
      const target = only(front().queryAll((n) => n.type === "Pressable" && !!n.props.onLongPress && nameOf(n) === label), `hold "${label}"`);
      await act(async () => target.props.onLongPress());
    },
    async type(text: string): Promise<void> {
      const box = only(front().queryAll((n) => n.type === "TextInput" && !hidden(n)), "type in");
      await act(async () => box.props.onChangeText(text));
    },
    /** Lets this much time go by. */
    wait: passing,
    /** Waits until they can read `text`, and says how long that took. */
    async waitFor(text: string, atMost = 20_000): Promise<number> {
      for (let waited = 0; waited <= atMost; waited += 50) {
        if (app.sees(text)) return waited;
        await passing(50);
      }
      throw new Error(`"${text}" never came.${showing()}`);
    },
    /** The swipe back. False when there is nowhere to go back to. */
    async back(): Promise<boolean> {
      const [popUp] = root.container.queryAll((n) => n.type === "Modal").reverse();
      const { navigation } = device;
      if (!popUp && !navigation?.canGoBack()) return false;
      await act(async () => (popUp ? popUp.props.onRequestClose?.() : navigation?.goBack()));
      await passing(0);
      return true;
    },
    /** The screens open right now, oldest first. */
    get open(): string[] {
      return device.navigation?.getRootState()?.routes.map((r) => r.name) ?? [];
    },
    /** Leaves for another app until `at`, then comes back. */
    async leaveUntil(at: Date): Promise<void> {
      await act(async () => device.onAppState.forEach((listener) => listener("background")));
      vi.setSystemTime(at);
      await act(async () => device.onAppState.forEach((listener) => listener("active")));
      await passing(0);
    },
    async tapReminder(tapped: Lit): Promise<void> {
      await act(async () => device.onTap.forEach((listener) => listener(tapped)));
      await passing(0);
    },
    close: () => act(async () => root.unmount()),
  };
  return app;
}
export type App = Awaited<ReturnType<typeof openForge>>;

/** The phone's side of things, for a test to set up. */
export const given = {
  /** Reads take this long. */
  slowStorage: (ms: number) => void (device.storageMs = ms),
  theyAnswer: (what: Permission, yes: boolean) => void (device.answers[what] = yes),
  alreadyAllowed: (what: Permission) => void (device.allowed[what] = true),
  events: (...events: Omit<FakeEvent, "calendarId">[]) => void (device.events = events.map((e) => ({ ...e, calendarId: "home" }))),
  /** The reminder they tapped to open the app. */
  openedFrom: (commitmentId: string) => void (device.tapped = { title: "", body: "", data: { commitmentId, day: forgeDate() } }),
  /** A working invite code, and what the server says to each question in turn. */
  mentor: (...replies: (string | object | Error)[]) => {
    device.saved.set("forge:invite_code", "forge-abcd-efgh");
    device.replies.push(...replies);
  },
  /** Every photo, video and recording is this big. */
  files: (bytes: number) => void (device.fileSize = bytes),
  /** Photos, videos and recordings can't be opened. */
  brokenFiles: () => void (device.filesBroken = true),
  get deletedFiles() {
    return [...device.deleted];
  },
  /** Answers take this long. */
  slowMentor: (ms: number) => void (device.mentorMs = ms),
  get questions() {
    return [...device.questions];
  },
  /** Web pages it opened. */
  get pages() {
    return [...device.pages];
  },
  /** Permissions the phone has asked them for. */
  get asked() {
    return [...device.asked];
  },
  /** What will show on the lock screen, soonest first. */
  get reminders() {
    return phone.reminders;
  },
  /** The same reminders as the phone holds them, to tap. */
  get lit() {
    return [...device.reminders].sort((a, b) => a.at.getTime() - b.at.getTime());
  },
  /** Whether the phone's launch screen still covers the app. */
  get covered() {
    return device.covered;
  },
};
