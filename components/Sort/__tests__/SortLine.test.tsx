jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));

import { fireEvent, render, screen } from "@testing-library/react-native";
import en from "../../../locales/en.json";
import ru from "../../../locales/ru.json";
import { sortOptionsList } from "../../../util/sortOptionsList";
import { sortLabelKey } from "../../../util/sortLabel";
import SortLine from "../SortLine";

const onPress = jest.fn();

beforeEach(() => jest.clearAllMocks());

it("names the current order and opens the sheet on a tap", async () => {
  await render(<SortLine sort="-date_time" onPress={onPress} />);

  expect(screen.getByText("sort_date_newest")).toBeOnTheScreen();
  expect(
    screen.getByRole("button", { name: "sorting: sort_date_newest" }),
  ).toBeOnTheScreen();

  await fireEvent.press(screen.getByTestId("sort-button"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("waits for the saved order rather than show a line without a name", async () => {
  await render(<SortLine sort={null} onPress={onPress} />);
  expect(screen.queryByTestId("sort-button")).not.toBeOnTheScreen();
});

// A new sort option without a name would show as its raw value in the sheet and
// lose the whole line above the list.
it.each([
  "Stat", "UserStat", "Observations", "DiaryDetail", "Diaries", "Places",
  "Community", "Rating", "PhotoRating", "PhotoCollection",
  "PhotoCollectionMissing", "Checklist", "Taxonomy", "Territory",
  "TerritoryCompare", "RatingsCompare", "PlacesDropdown", "CountriesDropdown",
  "SpeciesDropdown",
])("has a translated name for every order of %s", (screenName) => {
  const options = sortOptionsList(screenName);
  expect(options.length).toBeGreaterThan(0);
  for (const { value } of options) {
    const key = sortLabelKey(value) as string;
    expect(en).toHaveProperty(key, expect.any(String));
    expect(ru).toHaveProperty(key, expect.any(String));
  }
});

// The choices of the website's own list forms (myweb/forms.py): their links
// open in the app, and an order without a name would be dropped.
it.each([
  "ioc_id", "date_time", "name", "species_name", "observation_count",
  "observations", "created_at", "favourite", "diary_count",
])("has a name for the website's %s order, both ways", (value) => {
  for (const sort of [value, `-${value}`]) {
    const key = sortLabelKey(sort) as string;
    expect(en).toHaveProperty(key, expect.any(String));
    expect(ru).toHaveProperty(key, expect.any(String));
  }
});
