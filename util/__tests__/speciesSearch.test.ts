import { matchesSearch, normalizeSearchText } from "../speciesSearch";

describe("normalizeSearchText", () => {
  it("lowercases and treats ё as е", () => {
    expect(normalizeSearchText("Королёк")).toBe("королек");
  });

  it("keeps й distinct from и", () => {
    expect(normalizeSearchText("Сойка")).toBe("сойка");
    expect(normalizeSearchText("Сойка")).not.toBe("соика");
  });

  it("strips Latin accents", () => {
    expect(normalizeSearchText("Grèbe huppé")).toBe("grebe huppe");
  });

  it("treats hyphens and repeated spaces as one space", () => {
    expect(normalizeSearchText("Пеночка-теньковка")).toBe("пеночка теньковка");
    expect(normalizeSearchText("  white   stork ")).toBe("white stork");
  });
});

describe("matchesSearch", () => {
  const cuckoo = ["Cuculus canorus", "Common Cuckoo", "Обыкновенная кукушка"];

  it("finds a species by any of its names", () => {
    expect(matchesSearch("кукушка", cuckoo)).toBe(true);
    expect(matchesSearch("common", cuckoo)).toBe(true);
    expect(matchesSearch("canorus", cuckoo)).toBe(true);
  });

  it("matches a substring regardless of case, ё and hyphens", () => {
    expect(matchesSearch("ОБЫКНОВЁННАЯ", cuckoo)).toBe(true);
    expect(matchesSearch("пеночка теньковка", ["Пеночка-теньковка"])).toBe(
      true,
    );
  });

  it("does not match unrelated names", () => {
    expect(matchesSearch("аист", cuckoo)).toBe(false);
  });

  it("matches everything on an empty or blank query", () => {
    expect(matchesSearch("", cuckoo)).toBe(true);
    expect(matchesSearch("   ", cuckoo)).toBe(true);
  });

  // Responses cached before the backend sent per-language names lack them.
  it("skips missing names", () => {
    expect(matchesSearch("cuckoo", [null, undefined, "", "Common Cuckoo"])).toBe(
      true,
    );
    expect(matchesSearch("cuckoo", [null, undefined])).toBe(false);
  });
});
