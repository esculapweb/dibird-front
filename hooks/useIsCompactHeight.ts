import { useWindowDimensions } from "react-native";

// Below this window height a phone is on its side: an iPhone in landscape is
// ~400pt tall, while an iPad stays above 700pt in either orientation and keeps
// the regular layout.
export const COMPACT_HEIGHT_MAX = 500;

/** True when the window is too short for the regular stacked chrome (phone landscape). */
export const useIsCompactHeight = () => {
  const { height } = useWindowDimensions();
  return height < COMPACT_HEIGHT_MAX;
};
