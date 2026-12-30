const mockShowMenu = jest.fn();
const mockHide = jest.fn();
jest.mock("../../../services/bottomSheet", () => ({
  BottomSheet: {
    showMenu: (payload: unknown) => mockShowMenu(payload),
    hide: () => mockHide(),
  },
}));
jest.mock("../../../services/i18n", () => ({
  __esModule: true,
  default: { t: (key: string) => key },
}));

import { overflowButton, OverflowItem, shareButton } from "../overflowMenu";

const compare: OverflowItem = {
  label: "compare",
  icon: "git-compare-outline",
  onPress: jest.fn(),
};
const remove: OverflowItem = {
  label: "delete",
  icon: "trash-outline",
  onPress: jest.fn(),
  opensAnotherSheet: true,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe("overflowButton", () => {
  it("opens the menu with the rows whose condition holds", () => {
    const button = overflowButton([compare, { ...remove, condition: false }]);

    // One row is enough for a menu: the row's label is the point of it.
    expect(button).toMatchObject({
      condition: true,
      icon: "ellipsis-horizontal",
      testID: "overflow-button",
    });
    button.onPress?.();
    const { items } = mockShowMenu.mock.calls[0][0];
    expect(items.map((item: OverflowItem) => item.label)).toEqual(["compare"]);
  });

  it("closes the sheet before a row acts, unless the row opens its own", () => {
    overflowButton([compare, remove]).onPress?.();
    const { items } = mockShowMenu.mock.calls[0][0];

    items[1].onPress();
    expect(mockHide).not.toHaveBeenCalled();
    expect(remove.onPress).toHaveBeenCalledTimes(1);

    items[0].onPress();
    expect(mockHide).toHaveBeenCalledTimes(1);
    expect(compare.onPress).toHaveBeenCalledTimes(1);
  });

  it("is hidden when no row is left", () => {
    expect(overflowButton([{ ...compare, condition: false }]).condition).toBe(
      false,
    );
  });
});

describe("shareButton", () => {
  it("shares straight from the header, with a name for the icon", () => {
    const onPress = jest.fn();
    const button = shareButton({ onPress });

    expect(button).toMatchObject({
      condition: true,
      icon: "share-social-outline",
      accessibilityLabel: "share",
      testID: "share-button",
    });
    button.onPress?.();
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(mockShowMenu).not.toHaveBeenCalled();
  });

  it("is hidden where there is nothing to share", () => {
    expect(shareButton({ onPress: jest.fn(), condition: false }).condition).toBe(
      false,
    );
  });
});
