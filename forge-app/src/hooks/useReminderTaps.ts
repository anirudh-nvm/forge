import { useEffect, useEffectEvent } from "react";

/** Opens the promise a tapped reminder is about, also when the tap is what opened the app. */
export function useReminderTaps(open: (commitmentId: string) => void): void {
  const openIt = useEffectEvent(open);
  useEffect(() => {
    let left = false;
    let stop = () => {};
    import("../engine/NotificationEngine")
      .then((engine) => {
        if (!left) stop = engine.onReminderTap((id) => openIt(id));
      })
      .catch(() => {});
    return () => {
      left = true;
      stop();
    };
  }, []);
}
