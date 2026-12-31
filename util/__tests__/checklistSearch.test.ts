import { filterChecklistRows } from "../checklistSearch";
import { ChecklistItem } from "../../types";

const row = (
  type: ChecklistItem["type"],
  name: string,
  extra: Partial<ChecklistItem> = {},
): ChecklistItem => ({
  type,
  name_lang: name,
  latin: `${name}-latin`,
  segment: name,
  seen: false,
  status: null,
  thumb: null,
  ...extra,
});

const TREE = [
  row("order", "Hawks"),
  row("family", "Ospreys"),
  row("species", "Osprey"),
  row("family", "Eagles"),
  row("species", "Golden Eagle", { name_ru: "Беркут" }),
  row("order", "Owls"),
  row("family", "True owls"),
  row("species", "Tawny Owl"),
];

const names = (rows: ChecklistItem[]) => rows.map((r) => r.name_lang);

describe("filterChecklistRows", () => {
  it("returns the very same rows for an empty or blank query", () => {
    expect(filterChecklistRows(TREE, "")).toBe(TREE);
    expect(filterChecklistRows(TREE, "  ")).toBe(TREE);
  });

  it("keeps only the headers a match sits under", () => {
    expect(names(filterChecklistRows(TREE, "golden"))).toEqual([
      "Hawks",
      "Eagles",
      "Golden Eagle",
    ]);
  });

  it("finds a species by its name in another app language", () => {
    expect(names(filterChecklistRows(TREE, "беркут"))).toContain(
      "Golden Eagle",
    );
  });

  it("searches a plain list, and rows cached without the extra names", () => {
    const flat = TREE.filter((r) => r.type === "species");
    expect(names(filterChecklistRows(flat, "owl"))).toEqual(["Tawny Owl"]);
  });

  it("leaves nothing, headers included, when no species matches", () => {
    expect(filterChecklistRows(TREE, "penguin")).toEqual([]);
  });
});
