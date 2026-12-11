import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ResetPasswordPage from "./ResetPasswordPage";
import { useAuth } from "./auth-context";
import { supabase } from "./supabase";

vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/reset-password"]}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

beforeEach(() => {
  useAuth.mockReturnValue({ accessError: null });
});

afterEach(() => vi.clearAllMocks());

describe("ResetPasswordPage", () => {
  test("shows an error when the passwords do not match", () => {
    renderPage();
    fill("New password", "secret123");
    fill("Confirm password", "secret456");
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Passwords do not match.",
    );
    expect(supabase.auth.updateUser).not.toHaveBeenCalled();
  });

  test("saves the new password, signs out and goes to the login page", async () => {
    supabase.auth.updateUser.mockResolvedValue({ error: null });
    supabase.auth.signOut.mockResolvedValue({ error: null });
    renderPage();
    fill("New password", "secret123");
    fill("Confirm password", "secret123");
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByText("Login page")).toBeInTheDocument();
    expect(supabase.auth.updateUser).toHaveBeenCalledWith({
      password: "secret123",
    });
    expect(supabase.auth.signOut).toHaveBeenCalled();
  });

  test("shows an error when the link has expired", async () => {
    supabase.auth.updateUser.mockResolvedValue({
      error: { message: "Auth session missing!" },
    });
    renderPage();
    fill("New password", "secret123");
    fill("Confirm password", "secret123");
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The link may have expired",
    );
  });

  test("shows the account status instead of the form", () => {
    useAuth.mockReturnValue({
      accessError: "Your account is waiting for admin approval.",
    });
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your account is waiting for admin approval.",
    );
    expect(
      screen.queryByRole("button", { name: "Save new password" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to log in" }),
    ).toHaveAttribute("href", "/login");
  });

  test("shows the rejected status instead of the form", () => {
    useAuth.mockReturnValue({
      accessError: "Your access request was rejected.",
    });
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your access request was rejected.",
    );
    expect(
      screen.queryByRole("button", { name: "Save new password" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to log in" }),
    ).toHaveAttribute("href", "/login");
  });
});
