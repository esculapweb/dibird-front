import i18n from "../../services/i18n";
import { compareNames } from "../compareNames";

const names = ["Zosterops", "Ястреб", "Écorcheur", "Ёж", "Abeillia", "Аист", "Ель"];

describe("compareNames", () => {
  it("puts Cyrillic names before Latin ones in Russian", () => {
    expect([...names].sort((a, b) => compareNames(a, b, "ru"))).toEqual([
      "Аист", "Ёж", "Ель", "Ястреб", "Abeillia", "Écorcheur", "Zosterops",
    ]);
  });

  it("keeps Latin names first in English", () => {
    expect([...names].sort((a, b) => compareNames(a, b, "en"))).toEqual([
      "Abeillia", "Écorcheur", "Zosterops", "Аист", "Ёж", "Ель", "Ястреб",
    ]);
  });

  it("goes by the interface language by default", () => {
    const language = i18n.language;
    try {
      i18n.language = "ru";
      expect(compareNames("Ястреб", "Abeillia")).toBeLessThan(0);
      i18n.language = "en";
      expect(compareNames("Ястреб", "Abeillia")).toBeGreaterThan(0);
    } finally {
      i18n.language = language;
    }
  });
});
