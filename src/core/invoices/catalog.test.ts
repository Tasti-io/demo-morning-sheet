import { describe, expect, it } from "vitest";
import { CATALOG, catalogItem, matchItem } from "./catalog.js";

describe("catalog matching", () => {
  it("two suppliers' wording joins to one item", () => {
    expect(matchItem("MOZZ SHRD WHL MLK 5/2.5KG")).toBe(matchItem("Cheese Mozzarella Shredded 25LB"));
    expect(matchItem("MOZZ SHRD WHL MLK 5/2.5KG")).toBe("mozzarella");
  });
  it("an item nobody registered stays unmatched", () => {
    expect(matchItem("CROISSANT BUTTER PREPROOF 48CT")).toBeNull();
  });
  it("both chicken descriptions in the sample land on one item", () => {
    expect(matchItem("CHKN THGH BNLS SKNLS 4KG")).toBe("chicken-thigh");
    expect(matchItem("Chicken Bnls Thigh, fresh")).toBe("chicken-thigh");
  });
  it("a printed item code settles it before any words are read", () => {
    expect(matchItem("SOMETHING ELSE ENTIRELY", "5058014")).toBe("blue-cheese");
    expect(matchItem("BLUE CHEESE", " 5058014 ")).toBe("blue-cheese");
  });
  it("an unknown code falls back to the words", () => {
    expect(matchItem("OAT BEV BARISTA 12X1L", "999")).toBe("oat-milk");
  });
  it("nothing to match is null", () => {
    expect(matchItem("")).toBeNull();
    expect(matchItem(null)).toBeNull();
  });
  it("every entry has a unique id and a lookup", () => {
    const ids = CATALOG.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(catalogItem(id)?.id).toBe(id);
    expect(catalogItem("nope")).toBeNull();
  });
});
