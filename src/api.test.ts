import { expect, it } from "vitest";
import { ApiError, apiErrorMessage } from "./api";

it("uses a server message when present and falls back for other errors", () => {
  expect(apiErrorMessage(new ApiError("Invalid request", 400), "Try again")).toBe("Invalid request");
  expect(apiErrorMessage(new ApiError("", 400), "Try again")).toBe("Try again");
  expect(apiErrorMessage(new Error("Network details"), "Try again")).toBe("Try again");
});
