import { arrangePhotoCollection } from "../photoCollection";
import { PhotoCollectionRow } from "../../types";

const photo = (
  id: number,
  name: string,
  date: string | null,
  ioc_id?: number,
): PhotoCollectionRow => ({
  kind: "photographed",
  species_data: { id, name_lang: name, name_latin: `Latin${id}`, ioc_id },
  observation_id: id,
  photo: null,
  hidden: date === null,
  photos_count: 1,
  date,
});
const missing = (id: number, observations_count: number): PhotoCollectionRow => ({
  kind: "missing",
  species_data: { id, name_lang: `Bird${id}` },
  observations_count,
  last_seen: null,
});

const rows = [
  photo(1, "Owl", "2026-05-01", 30),
  photo(2, "Coot", null, 10),
  photo(3, "Wren", "2026-06-01", 20),
  missing(4, 2),
  missing(5, 7),
];
const ids = (
  tab: "photographed" | "missing",
  sort: string | null,
  search = "",
) => arrangePhotoCollection(rows, tab, sort, search).map((r) => r.species_data.id);

describe("arrangePhotoCollection", () => {
  it.each([
    ["-date", [3, 1, 2]],
    // The undated placeholder stays last in either direction.
    ["date", [1, 3, 2]],
    ["name", [2, 1, 3]],
    ["-name", [3, 1, 2]],
    ["ioc_id", [2, 3, 1]],
    ["-ioc_id", [1, 3, 2]],
  ])("sorts the photographed by %s", (sort, expected) => {
    expect(ids("photographed", sort)).toEqual(expected);
  });

  it("dates a species by its first frame, not by the chosen cover", () => {
    const [owl, , wren] = rows;
    // The owl's cover is now its latest frame.
    const covered = { ...owl, date: "2026-07-01", first_date: "2026-05-01" };
    expect(
      arrangePhotoCollection(
        [covered as PhotoCollectionRow, wren],
        "photographed",
        "-date",
        "",
      ).map((r) => r.species_data.id),
    ).toEqual([3, 1]);
  });

  it("sorts the missing by how often they were seen", () => {
    expect(ids("missing", "-observations")).toEqual([5, 4]);
    expect(ids("missing", "observations")).toEqual([4, 5]);
  });

  it("keeps the server's order for an unknown sort and leaves the input alone", () => {
    expect(ids("photographed", "-observations")).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.species_data.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("searches by the local and the Latin name, ignoring case", () => {
    expect(ids("photographed", null, " oWl ")).toEqual([1]);
    expect(ids("photographed", null, "latin3")).toEqual([3]);
    expect(ids("photographed", null, "zzz")).toEqual([]);
  });
});
