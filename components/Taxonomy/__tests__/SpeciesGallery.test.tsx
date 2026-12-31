jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));
jest.mock("../../../store/theme-context", () => ({
  useTheme: () => require("../../../screens/mockTheme").mockUseTheme(),
}));
jest.mock("../../../store/profile-context", () => ({
  useProfile: () => ({ profile: mockProfile }),
}));
jest.mock("../../../hooks/useIsCompactHeight", () => ({
  useIsCompactHeight: () => mockCompactHeight,
}));
jest.mock("../../../hooks/useModeration", () => ({
  useModeration: () => ({ report: mockReport }),
}));
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock("@expo/vector-icons", () => {
  const { View } = require("react-native");
  return { Ionicons: View };
});
jest.mock("../../ui/PhotoViewerModal", () => ({
  __esModule: true,
  default: (props: unknown) => {
    mockViewer(props);
    return null;
  },
}));

import { act, fireEvent, render, screen } from "@testing-library/react-native";

import SpeciesGallery from "../SpeciesGallery";
import { SpeciesGalleryPhoto } from "../../../types";

let mockProfile: { user: number } | null;
let mockCompactHeight: boolean;
const mockReport = jest.fn();
const mockNavigate = jest.fn();
const mockViewer = jest.fn();

const SOMEONES = 0;
const FLICKR = 1;
const OWN = 2;
const PHOTOS: SpeciesGalleryPhoto[] = [
  { source: "user", thumb: "o/1.t.jpg", image: "o/1.jpg", author: "Ann", photo_id: 1, observation_id: 101, profile_id: 7 },
  { source: "flickr", thumb: "https://x/t.jpg", image: "/image_taxon/p", author: "" },
  { source: "user", thumb: "o/2.t.jpg", image: "o/2.jpg", author: "Me", photo_id: 2, observation_id: 102, profile_id: 42 },
];

type Action = {
  testID: string;
  onPress: (index: number) => void;
  isVisible: (index: number) => boolean;
};
const viewer = () => mockViewer.mock.calls.at(-1)![0];
const action = (testID: string): Action =>
  viewer().actions.find((a: Action) => a.testID === testID);

beforeEach(() => {
  jest.clearAllMocks();
  mockProfile = { user: 42 };
  mockCompactHeight = false;
});

it("shows a placeholder for a species without photos", async () => {
  await render(<SpeciesGallery photos={[]} />);
  expect(screen.getByTestId("species-photo-placeholder")).toBeOnTheScreen();
});

it("opens the viewer on the tapped photo, with every photo's credit, and closes it", async () => {
  await render(<SpeciesGallery photos={PHOTOS} />);
  expect(viewer().visible).toBe(false);

  await fireEvent.press(screen.getByTestId("species-photo-2"));
  expect(viewer()).toMatchObject({ visible: true, initialIndex: 2 });
  expect(viewer().photos).toEqual([
    { uri: expect.stringContaining("o/1.jpg"), credit: "Ann" },
    { uri: expect.stringContaining("/image_taxon/p"), credit: "" },
    { uri: expect.stringContaining("o/2.jpg"), credit: "Me" },
  ]);

  await act(async () => viewer().onClose());
  expect(viewer().visible).toBe(false);
});

it("shrinks the photos in phone landscape so the tab content fits on screen", async () => {
  const { rerender } = await render(<SpeciesGallery photos={PHOTOS} />);
  expect(screen.getByTestId("species-photo-0")).toHaveStyle({ height: 150 });

  mockCompactHeight = true;
  await rerender(<SpeciesGallery photos={PHOTOS} />);
  expect(screen.getByTestId("species-photo-0")).toHaveStyle({ height: 100 });
});

it("opens someone else's observation in the community, one's own as one's own", async () => {
  await render(<SpeciesGallery photos={PHOTOS} />);
  await fireEvent.press(screen.getByTestId("species-photo-0"));

  await act(async () => action("species-photo-observation").onPress(SOMEONES));
  expect(mockNavigate).toHaveBeenLastCalledWith("CommunityDetail", { observationId: 101 });
  // The viewer is a native modal: left open, it would cover the next screen.
  expect(viewer().visible).toBe(false);

  await act(async () => action("species-photo-observation").onPress(OWN));
  expect(mockNavigate).toHaveBeenLastCalledWith("ObservationDetail", { observationId: 102 });
});

it("lets a user complain about someone else's photo only", async () => {
  await render(<SpeciesGallery photos={PHOTOS} />);
  const report = action("species-photo-report");
  expect(report.isVisible(SOMEONES)).toBe(true);
  expect(report.isVisible(OWN)).toBe(false);

  await act(async () => report.onPress(SOMEONES));
  expect(mockReport).toHaveBeenCalledWith({ photo: 1 });
});

it("offers nothing on a Flickr photo: there is no observation behind it", async () => {
  await render(<SpeciesGallery photos={PHOTOS} />);
  expect(action("species-photo-observation").isVisible(FLICKR)).toBe(false);
  expect(action("species-photo-report").isVisible(FLICKR)).toBe(false);
});

it("gives a guest the photos without the actions, which need an account", async () => {
  mockProfile = null;
  await render(<SpeciesGallery photos={PHOTOS} />);
  expect(viewer().actions).toBeUndefined();
});
