import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { StorageEngine } from "../storage/StorageEngine";

/** Whether this week's letter is waiting. Looked up again each time they come back to the screen. */
export function useUnreadLetter(): boolean {
  const [unread, setUnread] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let left = false;
      StorageEngine.loadWeeklyLetters()
        .then((letters) => {
          const latest = letters[letters.length - 1];
          if (!left) setUnread(!!latest && !latest.readAt);
        })
        .catch(() => {});
      return () => {
        left = true;
      };
    }, [])
  );
  return unread;
}
