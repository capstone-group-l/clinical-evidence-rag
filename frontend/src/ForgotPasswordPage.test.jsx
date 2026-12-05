import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ForgotPasswordPage from "./ForgotPasswordPage";
import { supabase } from "./supabase";

function renderPage() {
  render(
    <MemoryRouter>
      <ForgotPasswordPage />
    </MemoryRouter>,
  );
}

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

afterEach(() => vi.clearAllMocks());

describe("ForgotPasswordPage", () => {
  test("asks Supabase to send the reset email", async () => {
    supabase.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    renderPage();
    fill("Email", " a@example.com ");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "a reset link is on its way",
    );
    expect(supabase.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      "a@example.com",
      { redirectTo: window.location.origin + "/reset-password" },
    );
  });

  test("shows an error when Supabase fails", async () => {
    supabase.auth.resetPasswordForEmail.mockResolvedValue({
      error: { message: "boom" },
    });
    renderPage();
    fill("Email", "a@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not send the reset email.",
    );
  });
});
