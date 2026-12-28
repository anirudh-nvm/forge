/**
 * What the fake phone holds. Kept outside the module registry, so the app can
 * be started again from nothing while the phone stays the same.
 */
export type AlertButton = { text?: string; style?: string; onPress?: () => void };
export type Lit = { title: string; body: string; data: Record<string, unknown> };
export type Permission = "notifications" | "calendar" | "camera" | "microphone";
export type FakeEvent = {
  id: string; calendarId: string; title: string; startDate: string | Date; endDate: string | Date;
  allDay?: boolean; availability?: string; status?: string;
};
type Navigation = {
  canGoBack(): boolean;
  goBack(): void;
  getRootState(): { routes: { name: string }[] } | undefined;
};

const newDevice = () => ({
  saved: new Map<string, string>(),
  /** Set when the phone can't read or write anything. */
  storageDown: false,
  /** How long each read takes. */
  storageMs: 0,
  /** Every value written, oldest first, so a brief overwrite can't hide. */
  writes: [] as { key: string; value: string | null }[],
  onAppState: new Set<(state: string) => void>(),
  /** What they answer when the phone asks. */
  answers: { notifications: true, calendar: true, camera: true, microphone: true } as Record<Permission, boolean>,
  allowed: {} as Partial<Record<Permission, boolean>>,
  /** Permissions the app asked for, in order. */
  asked: [] as Permission[],
  /** What will show on the lock screen. */
  reminders: [] as (Lit & { at: Date })[],
  /** The reminder that opened the app. */
  tapped: null as Lit | null,
  onTap: new Set<(tapped: Lit) => void>(),
  calendars: [{ id: "home" }] as { id: string }[],
  events: [] as FakeEvent[],
  alert: null as { title: string; message?: string; buttons: AlertButton[] } | null,
  /** The phone's own launch screen, still covering the app. */
  covered: false,
  navigation: null as Navigation | null,
  /** Web pages the app opened. */
  pages: [] as string[],
  /** How big each photo, video and recording is, in bytes. */
  fileSize: 1000,
  /** Set when they can't be opened. */
  filesBroken: false,
  /** Files the app deleted. */
  deleted: [] as string[],
  /** What Forge's server says next. With nothing left to say, there is no internet. */
  replies: [] as (string | object | Error)[],
  /** How long each answer takes. */
  mentorMs: 0,
  /** Everything the app asked the server, oldest first. */
  questions: [] as string[],
});

export type Device = ReturnType<typeof newDevice>;

const home = globalThis as { __forgePhone?: Device };
export const device: Device = (home.__forgePhone ??= newDevice());

/** The same phone, as it was when it was bought. */
export function wipe(): void {
  Object.assign(device, newDevice());
}
