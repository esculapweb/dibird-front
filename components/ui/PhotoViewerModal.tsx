import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  View,
  StyleSheet,
  Text,
  Pressable,
  FlatList,
  useWindowDimensions,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import IconButton from "./IconButton";
import { IconType } from "../../types";
import { MODAL_SUPPORTED_ORIENTATIONS } from "../../constants/modalOrientations";

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

export interface PhotoViewerItem {
  uri: string;
  credit?: string | null;
}

// A labelled button under the photo; gets the index of the photo on screen.
export interface PhotoViewerAction {
  label: string | ((index: number) => string);
  icon: IconType;
  onPress: (index: number) => void;
  isVisible?: (index: number) => boolean;
  // A spinner instead of the icon; presses are ignored meanwhile.
  loading?: boolean;
  // States a fact about the photo rather than offering something to do.
  disabled?: boolean;
  testID?: string;
}

interface ZoomableImageProps {
  uri: string;
  width: number;
  height: number;
  active: boolean;
  zoomed: boolean;
  onZoomChange: (zoomed: boolean) => void;
}

const ZoomableImage = ({
  uri,
  width,
  height,
  active,
  zoomed,
  onZoomChange,
}: ZoomableImageProps) => {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedTranslateX = useSharedValue(0);
  const savedTranslateY = useSharedValue(0);

  const reset = () => {
    "worklet";
    scale.value = withTiming(1);
    savedScale.value = 1;
    translateX.value = withTiming(0);
    translateY.value = withTiming(0);
    savedTranslateX.value = 0;
    savedTranslateY.value = 0;
    scheduleOnRN(onZoomChange, false);
  };

  // Drop the zoom of a photo the user paged away from. This has to read the
  // shared value rather than the `zoomed` prop: both props are derived from
  // the same `index === currentIndex`, so `zoomed` is always false whenever
  // `active` is — the condition could never hold and the reset never ran,
  // leaving a photo still magnified when the user paged back to it.
  useEffect(() => {
    if (!active && savedScale.value > 1) reset();
  }, [active]);

  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      scale.value = Math.max(1, Math.min(savedScale.value * e.scale, MAX_SCALE));
    })
    .onEnd(() => {
      savedScale.value = scale.value;
      if (scale.value === 1) {
        reset();
      } else {
        scheduleOnRN(onZoomChange, true);
      }
    });

  const panGesture = Gesture.Pan()
    .enabled(zoomed)
    .onUpdate((e) => {
      translateX.value = savedTranslateX.value + e.translationX;
      translateY.value = savedTranslateY.value + e.translationY;
    })
    .onEnd(() => {
      savedTranslateX.value = translateX.value;
      savedTranslateY.value = translateY.value;
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (savedScale.value > 1) {
        reset();
      } else {
        scale.value = withTiming(DOUBLE_TAP_SCALE);
        savedScale.value = DOUBLE_TAP_SCALE;
        scheduleOnRN(onZoomChange, true);
      }
    });

  const composedGesture = Gesture.Simultaneous(
    pinchGesture,
    Gesture.Race(doubleTapGesture, panGesture),
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return (
    <GestureDetector gesture={composedGesture}>
      <Animated.View
        testID="photo-viewer-image"
        style={[{ width, height }, styles.imageWrap, animatedStyle]}
      >
        <Image
          source={{ uri }}
          style={{ width, height }}
          contentFit="contain"
          cachePolicy="disk"
        />
      </Animated.View>
    </GestureDetector>
  );
};

interface PhotoViewerModalProps {
  visible: boolean;
  photos: PhotoViewerItem[];
  initialIndex: number;
  // Names the set of photos, for a caller that swaps it under an open viewer:
  // a new name starts over at initialIndex.
  photosKey?: string;
  onClose: () => void;
  // Actions on someone else's photo (reporting it). Passed only where the
  // photos belong to another user — the community card. Full screen is where
  // the content is actually looked at, so it is where the menu belongs; what
  // is in it is the caller's business.
  onMorePress?: (index: number) => void;
  // Ways on from the photo (its species, its observation).
  actions?: PhotoViewerAction[];
}

const PhotoViewerModal = ({
  visible,
  photos,
  initialIndex,
  photosKey,
  onClose,
  onMorePress,
  actions,
}: PhotoViewerModalProps) => {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const listRef = useRef<FlatList<PhotoViewerItem>>(null);

  // Layout effect: when the photos are swapped under an open viewer, the index
  // of the old set must not reach the screen over the new one ("6 / 2").
  useLayoutEffect(() => {
    if (visible) {
      setCurrentIndex(initialIndex);
      setZoomed(false);
    }
  }, [visible, initialIndex, photosKey]);

  // On rotation the pages are re-laid out at the new width, but the list keeps
  // its old contentOffset (index × the previous width), so it came to rest
  // between two photos while the counter and credit still named the current
  // one. Re-snap to the current page whenever the width changes. currentIndex
  // is left out of the deps on purpose: paging already moves the offset.
  useEffect(() => {
    listRef.current?.scrollToOffset({
      offset: currentIndex * width,
      animated: false,
    });
  }, [width]);

  const handleClose = () => {
    setZoomed(false);
    onClose();
  };

  const handleMomentumScrollEnd = (
    e: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    setCurrentIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  if (photos.length === 0) return null;

  const credit = photos[currentIndex]?.credit;
  const visibleActions = (actions ?? []).filter(
    ({ isVisible }) => !isVisible || isVisible(currentIndex),
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={MODAL_SUPPORTED_ORIENTATIONS}
      onRequestClose={handleClose}
    >
      {/* On Android a <Modal> is a separate native window outside the app's
          root GestureHandlerRootView (App.tsx), so gestures inside it are
          not recognized unless the modal content gets its own root. */}
      <GestureHandlerRootView style={styles.backdrop}>
        <IconButton
          onPress={handleClose}
          icon="close"
          size={30}
          tintColor="#fff"
          style={styles.closeButton}
          accessibilityLabel={t("close")}
          testID="photo-viewer-close"
        />

        {onMorePress && (
          <IconButton
            onPress={() => onMorePress(currentIndex)}
            icon="ellipsis-horizontal"
            size={24}
            tintColor="#fff"
            style={styles.moreButton}
            accessibilityLabel={t("more_actions")}
            testID="photo-viewer-more"
          />
        )}

        <FlatList
          // The list reads initialScrollIndex only when it mounts.
          key={photosKey}
          ref={listRef}
          testID="photo-viewer-list"
          data={photos}
          keyExtractor={(item, i) => `${item.uri}-${i}`}
          renderItem={({ item, index }) => (
            <ZoomableImage
              uri={item.uri}
              width={width}
              height={height}
              active={index === currentIndex}
              zoomed={index === currentIndex && zoomed}
              onZoomChange={setZoomed}
            />
          )}
          horizontal
          pagingEnabled
          scrollEnabled={!zoomed}
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, index) => ({
            length: width,
            offset: width * index,
            index,
          })}
          onMomentumScrollEnd={handleMomentumScrollEnd}
        />

        {photos.length > 1 && (
          <View style={styles.pageIndicator} pointerEvents="none">
            <Text style={styles.pageIndicatorText}>
              {currentIndex + 1} / {photos.length}
            </Text>
          </View>
        )}

        {/* One column, so that the credit stays above the actions when they
            wrap onto a second line on a narrow screen. */}
        <View style={styles.footer} pointerEvents="box-none">
          {!!credit && (
            <View pointerEvents="none">
              <Text style={styles.creditText} numberOfLines={1}>
                {credit}
              </Text>
            </View>
          )}

          {visibleActions.length > 0 && (
            <View style={styles.actions} pointerEvents="box-none">
              {visibleActions.map((action) => (
                <Pressable
                  key={action.testID ?? action.icon}
                  style={styles.action}
                  onPress={() => action.onPress(currentIndex)}
                  disabled={action.loading || action.disabled}
                  accessibilityRole="button"
                  accessibilityState={{ busy: !!action.loading }}
                  testID={action.testID}
                >
                  {action.loading ? (
                    <ActivityIndicator size={18} color="#fff" />
                  ) : (
                    <Ionicons name={action.icon} size={18} color="#fff" />
                  )}
                  <Text style={styles.actionText}>
                    {typeof action.label === "function"
                      ? action.label(currentIndex)
                      : action.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
};

export default PhotoViewerModal;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.95)",
  },
  closeButton: {
    position: "absolute",
    top: 56,
    right: 16,
    zIndex: 10,
  },
  moreButton: {
    position: "absolute",
    top: 58,
    left: 16,
    zIndex: 10,
  },
  imageWrap: {
    justifyContent: "center",
    alignItems: "center",
  },
  pageIndicator: {
    position: "absolute",
    top: 60,
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pageIndicatorText: {
    color: "#fff",
    fontSize: 12,
  },
  footer: {
    position: "absolute",
    bottom: 40,
    left: 16,
    right: 16,
    alignItems: "center",
    gap: 18,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 12,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  actionText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  creditText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
  },
});
