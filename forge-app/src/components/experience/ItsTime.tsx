import { StyleSheet, Text, View } from "react-native";
import { Colors } from "../../constants/colors";
import { Type } from "../../constants/typography";
import Heading from "../ui/Heading";
import Countdown from "./Countdown";

type Props = { about: string; name: string; until: string; line: string };

/** One thing and its clock, and nothing else. The same on Today, on the promise and in it. */
export default function ItsTime({ about, name, until, line }: Props) {
  return (
    <View>
      <Heading about={about}>{name}</Heading>
      <Countdown until={until} />
      <Text style={[Type.body, styles.line]}>{line}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ line: { color: Colors.secondary } });
