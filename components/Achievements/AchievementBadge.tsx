import { StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Path, Text as SvgText } from "react-native-svg";

import { useTheme } from "../../store/theme-context";

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

// The chains differ by the icon, not by the colour: six colours side by side
// said nothing and belonged to no other screen.
const CHAIN_ICONS: Record<string, IconName> = {
  species: "bird",
  year_species: "calendar-star",
  country_year_species: "map-marker-star",
  photo_species: "camera",
  countries: "earth",
  families: "feather",
  weeks: "fire",
};
// Chains come from the server, which can add one before this build knows it.
const FALLBACK_ICON: IconName = "trophy-variant";

// A regular hexagon standing on its corner, centred in a 100×100 box.
const HEXAGON = "M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z";
// Two sides of 44 and four of √(38² + 22²).
const PERIMETER = 2 * 44 + 4 * Math.hypot(38, 22);

interface Props {
  chain: string;
  level: number;
  // A goal is pale, an earned level is filled.
  earned?: boolean;
  // 0 to 1: the outline fills up clockwise from the top. Left out — no outline.
  progress?: number;
  size?: number;
}

const AchievementBadge = ({
  chain,
  level,
  earned = false,
  progress,
  size = 56,
}: Props) => {
  const { Colors } = useTheme();
  const fill = earned ? Colors.main100 : Colors.main300;
  const ink = earned ? Colors.textOpposite : Colors.mainInk;

  return (
    <View
      style={{ width: size, height: size }}
      testID={`achievement-badge-${chain}-${level}`}
      // The title next to the badge says the number again, with its unit.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path
          d={HEXAGON}
          fill={fill}
          // Without progress it is of the same colour and only rounds the
          // corners.
          stroke={progress == null ? fill : Colors.imageBg}
          strokeWidth={6}
          strokeLinejoin="round"
        />
        {/* Not at zero: a round cap would still leave a dot. */}
        {!!progress && (
          <Path
            testID={`achievement-badge-progress-${chain}-${level}`}
            d={HEXAGON}
            fill="none"
            stroke={Colors.main100}
            strokeWidth={6}
            strokeLinejoin="round"
            strokeLinecap="round"
            strokeDasharray={[PERIMETER * progress, PERIMETER]}
          />
        )}
        <SvgText
          x={50}
          y={77}
          fontSize={25}
          fontWeight="700"
          textAnchor="middle"
          fill={ink}
        >
          {String(level)}
        </SvgText>
      </Svg>
      <View style={[styles.icon, { top: size * 0.17 }]}>
        <MaterialCommunityIcons
          name={CHAIN_ICONS[chain] ?? FALLBACK_ICON}
          size={size * 0.34}
          color={ink}
        />
      </View>
    </View>
  );
};

export default AchievementBadge;

const styles = StyleSheet.create({
  icon: { position: "absolute", left: 0, right: 0, alignItems: "center" },
});
