import { useMemo } from "react";

import { View, Text, StyleSheet, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";

import { BirdSVG } from "../ui/Svgs";
import { formatDateLong, isoToFlagEmoji } from "../../util/helpers";
import { useTheme, ThemeColors } from "../../store/theme-context";
import { nestedActions, nestedButton } from "../../util/nestedButton";
import ProfileAvatar from "../Profile/ProfileAvatar";
import { useProfileDisplay } from "../../hooks/Profile/useProfileDisplay";
import {
  AppStackNavigationProp,
  IconType,
  Profile,
  RatingItem,
} from "../../types";
const useStyles = (Colors: ThemeColors) =>
  useMemo(() => stylesFn(Colors), [Colors]);

interface RatingCardProps {
  item: RatingItem;
  // Selection for comparison. Without `onToggle` the checkbox is not drawn.
  isSelected?: boolean;
  onToggle?: () => void;
  profile: Profile | null;
  // Replaces the default jump into the profile's statistics (the photo rating
  // opens the photo collection instead).
  onPress?: () => void;
  // Ionicons name drawn instead of the bird next to the count.
  countIcon?: IconType;
}

const RatingCard = ({
  item,
  isSelected = false,
  onToggle,
  profile,
  onPress,
  countIcon,
}: RatingCardProps) => {
  const { t } = useTranslation();
  const { Colors } = useTheme();
  const styles = useStyles(Colors);
  const navigation = useNavigation<AppStackNavigationProp>();

  const { fullName } = useProfileDisplay({
    firstName: item.first_name,
    lastName: item.last_name,
    username: item.username,
  });

  const dateText = formatDateLong(item.last_update);
  const territoryFlag = item.territory_code
    ? isoToFlagEmoji(item.territory_code)
    : null;

  const handlePress = () => {
    if (onPress) {
      onPress();
      return;
    }
    if (profile?.user === item.profile_id) {
      navigation.navigate("Stat");
    } else {
      navigation.navigate("UserStat", { profileId: item.profile_id });
    }
  };
  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressedCard,
        isSelected && styles.selectedCard,
      ]}
      onPress={handlePress}
      accessibilityState={onToggle ? { selected: isSelected } : undefined}
      {...nestedActions([
        onToggle && {
          name: "toggle",
          label: isSelected
            ? t("remove_from_comparison")
            : t("select_for_comparison"),
          onPress: onToggle,
        },
      ])}
    >
      <View style={styles.row}>
        <ProfileAvatar
          // The 150px thumbnail, not the full-size original the camera
          // produced — a page of this list is up to a hundred rows. The
          // fallback covers a row that predates the field (an offline cache
          // written by an earlier version, or a backend not deployed yet).
          avatar={item.avatar_thumbnail ?? item.avatar}
          firstName={item.first_name}
          lastName={item.last_name}
          username={item.username}
          size={64}
          borderRadius={12}
          style={styles.image}
        />

        <View style={styles.content}>
          <View style={styles.titleRow}>
            <View style={styles.titleLeft}>
              {/* The server's place, not index + 1: under any sort other
                  than species count the row position is not a place. Rows
                  from a cache predating the field show no number. */}
              {item.rank != null && (
                <Text style={styles.index}>{item.rank}.</Text>
              )}
              {territoryFlag && (
                <Text style={styles.flag}>{territoryFlag}</Text>
              )}
              <Text style={styles.title} numberOfLines={1}>
                {fullName}
              </Text>
            </View>
          </View>

          <View style={styles.countRow}>
            {countIcon ? (
              <Ionicons name={countIcon} size={16} color={Colors.textMain} />
            ) : (
              <BirdSVG size={16} color={Colors.textMain} />
            )}
            <Text style={styles.countNum}>{item.seen_qty}</Text>
          </View>

          <View style={styles.metaRow}>
            <Text style={styles.metaText}>
              {t("last_update")} {dateText}
            </Text>
          </View>
        </View>

        {onToggle && (
          <Pressable
            style={styles.addIcon}
            onPress={onToggle}
            hitSlop={8}
            {...nestedButton(t("select_for_comparison"), isSelected)}
          >
            <Ionicons
              name={isSelected ? "checkbox" : "square-outline"}
              size={28}
              color={isSelected ? Colors.main100 : Colors.textSecondary}
            />
          </Pressable>
        )}
      </View>
    </Pressable>
  );
};

export default RatingCard;

const stylesFn = (Colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      backgroundColor: Colors.primary100,
      borderRadius: 12,
      padding: 7,
      marginBottom: 4,
      shadowColor: Colors.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 2 },
      elevation: 2,
      borderWidth: 1,
      borderColor: Colors.primary100,
    },

    pressedCard: {
      opacity: 0.85,
    },

    selectedCard: {
      backgroundColor: Colors.main300,
      borderColor: Colors.main100,
    },

    row: {
      flexDirection: "row",
    },

    image: {
      marginRight: 8,
    },

    content: {
      flex: 1,
    },

    titleRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
    },
    titleLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flexShrink: 1,
    },
    index: {
      fontSize: 12,
      color: Colors.textSecondary,
      flexShrink: 1,
    },
    title: {
      fontSize: 15,
      fontWeight: "600",
      color: Colors.textMain,
      flex: 1,
    },

    flag: {
      fontSize: 14,
    },

    metaRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: 4,
    },

    metaText: {
      fontSize: 12,
      color: Colors.textSecondary,
    },

    addIcon: {
      justifyContent: "center",
      alignSelf: "stretch",
      paddingLeft: 8,
    },

    countRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: 2,
      marginBottom: 2,
    },
    countNum: {
      fontSize: 20,
      fontWeight: "600",
      color: Colors.textMain,
    },
  });
