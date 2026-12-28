import { useEffect, useState, type ReactNode } from "react";
import { Animated, type ViewStyle } from "react-native";

type Props = { children: ReactNode; style?: ViewStyle; delay?: number; duration?: number };

/** Something new rising into place. For moments that come once, not for screens opened all day. */
export default function FadeInView({ children, style, delay = 0, duration = 400 }: Props) {
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const rising = Animated.timing(shown, { toValue: 1, duration, delay, useNativeDriver: true });
    rising.start();
    return () => rising.stop();
  }, [shown, duration, delay]);

  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[style, { opacity: shown, transform: [{ translateY }] }]}>{children}</Animated.View>;
}
