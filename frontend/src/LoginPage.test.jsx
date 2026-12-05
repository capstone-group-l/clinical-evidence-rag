import { afterEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import LoginPage from "./LoginPage";
import { useAuth } from "./auth-context";
import { supabase } from "./supabase";

vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));
useAuth.mockReturnValue({
  session: null,
  loading: false,
  clearAccessError: vi.fn(),
});

function renderLogin(state) {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/login", state }]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<p>Ask page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

afterEach(() => vi.clearAllMocks());

describe("LoginPage", () => {
  test("shows a message after a password reset", () => {
    renderLogin({ passwordReset: true });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Password updated. Log in with your new password.",
    );
  });

  test("shows an error when the login fails", async () => {
    supabase.auth.signInWithPassword.mockResolvedValue({
      error: { code: "invalid_credentials", status: 400 },
    });
    renderLogin();
    fill("Email", "a@example.com");
    fill("Password", "wrong-password");
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Wrong email or password.",
    );
  });

  test("goes to the Ask page once the user is approved", () => {
    useAuth.mockReturnValueOnce({
      session: { access_token: "t" },
      loading: false,
    });
    renderLogin();
    expect(screen.getByText("Ask page")).toBeInTheDocument();
  });

  test("stays on the login page with a message when access is denied", () => {
    useAuth.mockReturnValueOnce({
      session: null,
      loading: false,
      accessError: "Your account is waiting for admin approval.",
      clearAccessError: vi.fn(),
    });
    renderLogin();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your account is waiting for admin approval.",
    );
    expect(screen.queryByText("Ask page")).not.toBeInTheDocument();
  });

  test("asks the user to confirm their email after signing up", async () => {
    supabase.auth.signUp.mockResolvedValue({ error: null });
    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: /sign up/i }));
    fill("Name", "Juan del Pueblo");
    fill("Email", "a@example.com");
    fill("Password", "secret123");
    fill("Confirm password", "secret123");
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(await screen.findByText(/check your email/i)).toBeInTheDocument();
  });

  test("shows an error when the passwords do not match", async () => {
    renderLogin();
    fireEvent.click(screen.getByRole("button", { name: /sign up/i }));
    fill("Name", "Juan del Pueblo");
    fill("Email", "a@example.com");
    fill("Password", "secret123");
    fill("Confirm password", "different123");
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Passwords do not match.",
    );
    expect(supabase.auth.signUp).not.toHaveBeenCalled();
  });
});
