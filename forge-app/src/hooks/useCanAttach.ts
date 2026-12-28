import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { inviteCode } from "../ai/InviteCode";

/** Whether Forge can listen to a voice note or look at a photo on this phone. */
export function useCanAttach(): boolean {
  const status = useSyncExternalStore(inviteCode.subscribe, inviteCode.status);
  return status === "on" && Platform.OS !== "web";
}
