import fs from "fs";
import path from "path";

describe("Home add-expense sheet", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../../app/(tabs)/(home)/index.tsx"),
    "utf8",
  );

  it("is not a child of the Home scroll view, which would take its taps", () => {
    const scrollEnd = source.indexOf("</Animated.ScrollView>");
    const sheet = source.indexOf("<BatchTransactionModal");

    expect(scrollEnd).toBeGreaterThan(-1);
    expect(sheet).toBeGreaterThan(scrollEnd);
  });
});
