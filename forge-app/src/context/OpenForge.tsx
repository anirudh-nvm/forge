import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { inviteCode } from "../ai/InviteCode";
import { dayIsOver, openForge, type Opening } from "../engine/LifecycleEngine";
import { ForgeProvider } from "./ForgeContext";

/**
 * Reads what's saved before showing anything, so no screen ever starts from
 * a stranger's defaults. Coming back to the app on a new day opens it again.
 */
export function OpenForge({ children }: { children: (opening: Opening) => ReactNode }) {
  const [opened, setOpened] = useState<{ opening: Opening; times: number } | null>(null);
  const running = useRef<Promise<void> | null>(null);

  const open = useCallback(() => {
    running.current ??= Promise.all([openForge(), inviteCode.load()])
      .then(([opening]) => setOpened((was) => ({ opening, times: (was?.times ?? 0) + 1 })))
      .finally(() => {
        running.current = null;
      });
    return running.current;
  }, []);

  useEffect(() => {
    void open();
    // Notices a code that was switched off, or back on, since last time.
    void inviteCode.recheck();
    const subscription = AppState.addEventListener("change", async (state) => {
      if (state === "active" && !running.current && (await dayIsOver().catch(() => false))) await open();
    });
    return () => subscription.remove();
  }, [open]);

  if (!opened) return null;
  return (
    <ForgeProvider key={opened.times} opening={opened.opening} reopen={open}>
      {children(opened.opening)}
    </ForgeProvider>
  );
}
