// Same Proxy approach as useContentWidth.test.ts: it overrides just
// useWindowDimensions without eagerly evaluating the rest of react-native.
let mockHeight = 874;
jest.mock("react-native", () => {
  const actual = jest.requireActual("react-native");
  return new Proxy(actual, {
    get(target, prop, receiver) {
      if (prop === "useWindowDimensions") {
        return () => ({ width: 402, height: mockHeight, scale: 3, fontScale: 1 });
      }
      return Reflect.get(target, prop, receiver);
    },
  });
});

import { renderHook } from "@testing-library/react-native";
import { useIsCompactHeight } from "../useIsCompactHeight";

it("is true for a phone on its side", async () => {
  mockHeight = 402;
  const { result } = await renderHook(() => useIsCompactHeight());
  expect(result.current).toBe(true);
});

it("is false for a phone in portrait", async () => {
  mockHeight = 874;
  const { result } = await renderHook(() => useIsCompactHeight());
  expect(result.current).toBe(false);
});

it("is false for an iPad in landscape, which has room for the regular layout", async () => {
  mockHeight = 744;
  const { result } = await renderHook(() => useIsCompactHeight());
  expect(result.current).toBe(false);
});
