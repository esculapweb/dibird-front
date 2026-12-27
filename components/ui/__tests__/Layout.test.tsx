// Mutable so a test can put the screen under a home indicator / nav bar.
let mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("../../../hooks/useContentWidth", () => ({ useContentWidth: () => 600 }));
jest.mock("../BackgroundScene2", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: () => <View testID="background-scene" /> };
});
jest.mock("react-native-keyboard-aware-scroll-view", () => {
  const { ScrollView } = require("react-native");
  return {
    KeyboardAwareScrollView: (props: Record<string, unknown>) => (
      <ScrollView testID="keyboard-aware-scroll-view" {...props} />
    ),
  };
});

import { render, screen } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import Layout from "../Layout";

it("renders the background scene by default", async () => {
  await render(
    <Layout>
      <Text>content</Text>
    </Layout>,
  );
  expect(screen.getByTestId("background-scene")).toBeOnTheScreen();
});

it("hides the background scene when hideBackground is set", async () => {
  await render(
    <Layout hideBackground>
      <Text>content</Text>
    </Layout>,
  );
  expect(screen.queryByTestId("background-scene")).not.toBeOnTheScreen();
});

describe("container mode", () => {
  it("uses a plain View by default (no keyboard/scroll)", async () => {
    await render(
      <Layout>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.getByText("content")).toBeOnTheScreen();
    expect(screen.queryByTestId("keyboard-aware-scroll-view")).not.toBeOnTheScreen();
  });

  it("uses KeyboardAwareScrollView when withKeyboard is set", async () => {
    await render(
      <Layout withKeyboard>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.getByTestId("keyboard-aware-scroll-view")).toBeOnTheScreen();
    expect(screen.getByText("content")).toBeOnTheScreen();
  });

  it("uses a plain ScrollView when withScroll is set (and withKeyboard isn't)", async () => {
    await render(
      <Layout withScroll>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.queryByTestId("keyboard-aware-scroll-view")).not.toBeOnTheScreen();
    expect(screen.getByText("content")).toBeOnTheScreen();
  });

  it("prefers withKeyboard over withScroll when both are set", async () => {
    await render(
      <Layout withKeyboard withScroll>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.getByTestId("keyboard-aware-scroll-view")).toBeOnTheScreen();
  });
});

describe("top/bottom slots", () => {
  it("renders `top` inside the scrollable/container area", async () => {
    await render(
      <Layout top={<Text>top-slot</Text>}>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.getByText("top-slot")).toBeOnTheScreen();
  });

  it("renders `bottom` only when provided", async () => {
    const { rerender } = await render(
      <Layout>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.queryByText("bottom-slot")).not.toBeOnTheScreen();

    await rerender(
      <Layout bottom={<Text>bottom-slot</Text>}>
        <Text>content</Text>
      </Layout>,
    );
    expect(screen.getByText("bottom-slot")).toBeOnTheScreen();
  });
});

// The scroll view has no testID of its own, so find it by walking the tree.
const scrollProps = () => {
  let node = screen.getByText("content").parent;
  while (node && node.type !== "RCTScrollView") node = node.parent;
  return node?.props ?? {};
};

it("has no refresh control unless the screen asked for one", async () => {
  await render(
    <Layout withScroll>
      <Text>content</Text>
    </Layout>,
  );

  expect(scrollProps().refreshControl).toBeUndefined();
});

it("pulls to refresh when the screen passes a handler", async () => {
  const onRefresh = jest.fn();

  await render(
    <Layout withScroll onRefresh={onRefresh} isRefreshing>
      <Text>content</Text>
    </Layout>,
  );

  const control = scrollProps().refreshControl;
  expect(control.props.refreshing).toBe(true);
  await control.props.onRefresh();
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

describe("bottom inset", () => {
  afterEach(() => {
    mockInsets = { top: 0, bottom: 0, left: 0, right: 0 };
  });

  // Height of the last host view inside the scroll content, if it is a spacer.
  const lastChildHeight = () => {
    let node = screen.getByText("content");
    while (node.parent && node.parent.type !== "RCTScrollView") node = node.parent;
    const items = node.children.filter((c) => typeof c !== "string");
    const last = items[items.length - 1];
    return typeof last === "string" ? undefined : StyleSheet.flatten(last?.props.style)?.height;
  };

  it("ends the scrolled content clear of the home indicator / nav bar", async () => {
    mockInsets = { top: 0, bottom: 24, left: 0, right: 0 };

    await render(
      <Layout withScroll>
        <Text>content</Text>
      </Layout>,
    );

    expect(lastChildHeight()).toBe(24);
  });

  it("adds no spacer when a pinned `bottom` element already clears the inset", async () => {
    mockInsets = { top: 0, bottom: 24, left: 0, right: 0 };

    await render(
      <Layout withScroll bottom={<Text>bottom-slot</Text>}>
        <Text>content</Text>
      </Layout>,
    );

    expect(lastChildHeight()).toBeUndefined();
  });

  it("puts the screen's padding on the scroll content, where Android counts it", async () => {
    await render(
      <Layout withScroll style={{ paddingTop: 24 }}>
        <Text>content</Text>
      </Layout>,
    );

    expect(StyleSheet.flatten(scrollProps().contentContainerStyle)).toMatchObject({
      paddingTop: 24,
    });
    expect(StyleSheet.flatten(scrollProps().style).paddingTop).toBeUndefined();
  });
});
