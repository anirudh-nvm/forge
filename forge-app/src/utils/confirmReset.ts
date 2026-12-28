import { Alert } from "react-native";

/** Starting over can't be undone, so it takes a second tap. */
export function confirmReset(reset: () => Promise<void>): void {
  Alert.alert("reset forge?", "this clears everything and starts fresh.", [
    { text: "cancel", style: "cancel" },
    { text: "reset", style: "destructive", onPress: () => void reset() },
  ]);
}
