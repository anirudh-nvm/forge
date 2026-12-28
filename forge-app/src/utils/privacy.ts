import { Linking } from "react-native";

/** What Forge does with what people tell it: docs/site/privacy.html, once it's on the web. */
const POLICY = "https://forgeforu.pages.dev/privacy";

export const openPrivacyPolicy = () => void Linking.openURL(POLICY).catch(() => {});
