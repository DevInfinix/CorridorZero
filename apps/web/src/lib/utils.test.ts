import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("combines classes", () => {
    expect(cn("p-2", "text-sm")).toBe("p-2 text-sm");
  });
});
