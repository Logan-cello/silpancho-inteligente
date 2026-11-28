import { describe, expect, it } from "vitest";
import { AxiosError, AxiosHeaders } from "axios";
import { errorMessage } from "./api";
import i18n from "./i18n";

function failure(status: number, detail: string) {
  return new AxiosError(
    "request failed",
    "ERR_BAD_REQUEST",
    undefined,
    undefined,
    {
      status,
      statusText: "Conflict",
      data: { detail },
      headers: {},
      config: { headers: new AxiosHeaders() },
    },
  );
}
describe("API conflict messages", () => {
  it("does not classify idempotency, cancellation or duplicate users as stock errors", async () => {
    for (const language of ["es", "en"]) {
      await i18n.changeLanguage(language);
      for (const detail of [
        "request_id payload conflict",
        "Order cannot be cancelled",
        "Username already exists",
        "No stock snapshot for legacy order",
      ])
        expect(errorMessage(failure(409, detail))).toBe(i18n.t("conflict"));
      expect(errorMessage(failure(409, "Insufficient stock for INS-01"))).toBe(
        i18n.t("insufficientStock"),
      );
      expect(
        errorMessage(failure(409, "Inventario insuficiente: INS-01")),
      ).toBe(i18n.t("insufficientStock"));
    }
  });
  it("preserves existing login, validation and provider error behavior", () => {
    expect(errorMessage(failure(401, "Unauthorized"), "login")).toBe(
      i18n.t("invalidCredentials"),
    );
    expect(errorMessage(failure(422, "Invalid quantity"))).toBe(
      i18n.t("invalidInput"),
    );
    expect(errorMessage(failure(503, "Unavailable"), "groq")).toBe(
      i18n.t("groqUnavailable"),
    );
  });
});
