import { useEffect, useState } from "react";
import { AppState } from "react-native";

const MINUTE = 60_000;

/** The time, to the minute. Plans are made of minutes, so nothing on a screen needs to change more often. */
export function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      timer = setTimeout(tick, MINUTE - (Date.now() % MINUTE));
    };
    timer = setTimeout(tick, MINUTE - (Date.now() % MINUTE));
    // Timers stand still while the phone is in a pocket.
    const subscription = AppState.addEventListener("change", (state) => state === "active" && tick());
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, []);
  return now;
}
