/** The parts of react-native the app uses, without a phone: plain elements a test can read and tap. */
import { createElement, useImperativeHandle, type ReactNode, type Ref } from "react";
import { device, type AlertButton } from "./device";

type Props = Record<string, unknown> & { children?: ReactNode };

export const View = "View";
export const Text = "Text";
export const TextInput = "TextInput";
export const Image = "Image";
export const KeyboardAvoidingView = "View";
export const ActivityIndicator = "ActivityIndicator";

type Pressed<T> = T | ((state: { pressed: boolean }) => T);

/** As it looks with no finger on it. */
export function Pressable({ style, children, ...props }: Props & { style?: Pressed<unknown>; children?: Pressed<ReactNode> }) {
  const still = <T,>(value: Pressed<T>) => (typeof value === "function" ? (value as (state: { pressed: boolean }) => T)({ pressed: false }) : value);
  return createElement("Pressable", { ...props, style: still(style) }, still(children));
}

export function ScrollView({ ref, ...props }: Props & { ref?: Ref<unknown> }) {
  useImperativeHandle(ref, () => ({ scrollToEnd: () => {}, scrollTo: () => {} }));
  return createElement("ScrollView", props);
}

export function Modal({ visible, ...props }: Props & { visible?: boolean }) {
  return visible ? createElement("Modal", props) : null;
}

export const StyleSheet = { create: <T,>(styles: T): T => styles, hairlineWidth: 0.5 };
export const Dimensions = { get: () => ({ width: 390, height: 844 }) };
export const useWindowDimensions = () => ({ width: 390, height: 844, fontScale: 1 });
export const Platform = { OS: "ios" };
export const Keyboard = { dismiss: () => {} };
export const Linking = {
  openSettings: async () => {},
  openURL: async (url: string) => void device.pages.push(url),
};

export const Alert = {
  alert: (title: string, message?: string, buttons: AlertButton[] = [{ text: "OK" }]) => {
    device.alert = { title, message, buttons };
  },
};

export const AppState = {
  addEventListener: (_: "change", listener: (state: string) => void) => {
    device.onAppState.add(listener);
    return { remove: () => void device.onAppState.delete(listener) };
  },
};

class Value {
  constructor(public now: number) {}
  interpolate() {
    return this;
  }
}
type Motion = { ms: number; end: () => void; start: (done?: () => void) => void; stop: () => void };

/** Takes the time it would on a phone, then jumps to the end. */
function motion(ms: number, end: () => void): Motion {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    ms,
    end,
    start: (done) => {
      timer = setTimeout(() => {
        end();
        done?.();
      }, ms);
    },
    stop: () => clearTimeout(timer),
  };
}

export const Animated = {
  Value,
  View: "View",
  timing: (value: Value, { toValue, duration = 500, delay = 0 }: { toValue: number; duration?: number; delay?: number }) =>
    motion(delay + duration, () => {
      value.now = toValue;
    }),
  parallel: (all: Motion[]) => motion(Math.max(...all.map((m) => m.ms)), () => all.forEach((m) => m.end())),
  /** Goes on until stopped, so it never ends by itself. */
  loop: (_: Motion): Pick<Motion, "start" | "stop"> => ({ start: () => {}, stop: () => {} }),
};

/** A style the way a phone reads it: the last one wins, however deep they are nested. */
export function styleOf(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(styleOf));
  return style && typeof style === "object" ? (style as Record<string, unknown>) : {};
}

/** A style's opacity right now. */
export function opacityOf(style: unknown): number {
  const opacity = styleOf(style).opacity as number | Value | undefined;
  // By shape, not class: the app gets its own copy of this file each time it starts.
  return typeof opacity === "object" ? opacity.now : (opacity ?? 1);
}
