jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});

import { render, screen } from "@testing-library/react-native";
import NotificationCard from "../NotificationCard";
import { AppNotification } from "../../../types";

const notification = (type: string): AppNotification => ({
  id: 1,
  // A type this build does not know, as the backend may send one.
  type: type as AppNotification["type"],
  title: "Title",
  body: "Body",
  data: {},
  is_read: false,
  created_at: "2026-12-18T10:00:00Z",
});

// Regression: the icon was looked up by type with no fallback, so a single
// row of an unknown type took the whole notification list down.
it("renders a notification of a type it does not know", async () => {
  await render(
    <NotificationCard item={notification("rating")} onPress={jest.fn()} />,
  );

  expect(screen.getByText("Title")).toBeOnTheScreen();
});
