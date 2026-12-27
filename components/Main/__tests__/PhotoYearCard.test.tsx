// Photo year on the main screen: a new feature has to be seen without being
// looked for (PHOTO_YEAR_PLAN.md). The card shares the collection screen's
// query, and with no counted photos yet it advertises instead of showing zero.
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("../../../store/filters-context", () => ({
  useFilters: () => ({ territory: 7, date: null }),
}));
jest.mock("../../../store/language-context", () => ({
  useLanguage: () => ({ language: "en" }),
}));
jest.mock("@expo/vector-icons", () => {
  const { Text } = require("react-native");
  return {
    Ionicons: ({ name }: { name: string }) => <Text>{`icon-${name}`}</Text>,
  };
});
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));
jest.mock("@tanstack/react-query", () => ({ useQuery: jest.fn() }));
jest.mock("../../../util/fetches", () => ({ fetchPhotoCollection: jest.fn() }));

import { fireEvent, render, screen } from "@testing-library/react-native";
import { useQuery } from "@tanstack/react-query";
import { createNavigationMock } from "../../../screens/test-utils";
import PhotoYearCard from "../PhotoYearCard";

const mockNavigation = createNavigationMock();
const mockUseQuery = useQuery as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockUseQuery.mockReturnValue({ data: undefined });
});

it("advertises the feature until there is something to count", async () => {
  mockUseQuery.mockReturnValue({ data: { count: 0, rank: null, results: [] } });
  await render(<PhotoYearCard />);

  expect(screen.getByTestId("photo-year-card-subtitle")).toHaveTextContent(
    "photo_year_card_teaser",
  );
});

it("shows the user's photographed species and place", async () => {
  mockUseQuery.mockReturnValue({ data: { count: 12, rank: 3, results: [] } });
  await render(<PhotoYearCard />);

  expect(screen.getByTestId("photo-year-card-subtitle")).toHaveTextContent(
    'photo_collection_species_count:{"count":12} · photo_collection_rank:{"rank":3}',
  );
});

it("uses the collection screen's query key, so the cache is shared", async () => {
  await render(<PhotoYearCard />);

  expect(mockUseQuery).toHaveBeenCalledWith(
    expect.objectContaining({
      queryKey: ["PhotoCollection", "me", { territory: 7, date: null }, "en"],
    }),
  );
});

it("is named after the period it counts", async () => {
  // Shared filters: with "all time" it is no "photo year" (PHOTO_YEAR_PLAN.md).
  await render(<PhotoYearCard />);

  expect(screen.getByTestId("photo-year-card-title")).toHaveTextContent("photo_rating");
});

it("opens the photo rating and the own collection", async () => {
  await render(<PhotoYearCard />);

  await fireEvent.press(screen.getByTestId("photo-year-card"));
  expect(mockNavigation.navigate).toHaveBeenCalledWith("PhotoRating");

  await fireEvent.press(screen.getByTestId("photo-year-card-collection"));
  expect(mockNavigation.navigate).toHaveBeenCalledWith("PhotoCollection", {});
});
