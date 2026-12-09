import { describe, expect, it } from "vitest";
import { isDarkBaseMap, styles } from "../Map";

const idOf = (name: string) => styles.find((s) => s.name === name)?.id ?? "";

describe("isDarkBaseMap", () => {
  it.each(["Satellite Map", "World Imagery"])("%s is dark", (name) => {
    expect(isDarkBaseMap(idOf(name))).toBe(true);
  });

  it.each(["Street Map", "Topographic Map"])("%s is light", (name) => {
    expect(isDarkBaseMap(idOf(name))).toBe(false);
  });

  it("treats an unknown style id as light", () => {
    expect(isDarkBaseMap("does-not-exist")).toBe(false);
  });
});
