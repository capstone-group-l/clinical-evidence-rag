import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { useAuth } from "./auth-context";
import { getUsers } from "./api";

vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));
vi.mock("./api", () => ({
  getQueryHistory: vi.fn(),
  getUsers: vi.fn(),
  approveUser: vi.fn(),
  rejectUser: vi.fn(),
}));

function makeUsers(count, start, status) {
  return Array.from({ length: count }, (_, i) => ({
    user_id: String(start + i),
    email: `user${start + i}@example.com`,
    role: "user",
    status,
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuth.mockReturnValue({
    session: { access_token: "token", user: { email: "a@example.com" } },
    role: "admin",
    loading: false,
  });
  getUsers.mockImplementation((_token, page, status) => {
    if (status === "pending") {
      return Promise.resolve({
        users: makeUsers(1, 100, "pending"),
        total: 1,
        page,
        page_size: 25,
      });
    }
    return Promise.resolve({
      users:
        page === 1
          ? makeUsers(25, 0, "approved")
          : makeUsers(5, 25, "approved"),
      total: 30,
      page,
      page_size: 25,
    });
  });
});

describe("App admin routes", () => {
  test("switching from Users to Requests starts fresh", async () => {
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <App />
      </MemoryRouter>,
    );
    await screen.findByText("user0@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Page 2 of 2 - 30 users");

    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("link", { name: "Requests" }));

    // Old rows must not linger with Approve/Reject buttons while loading.
    expect(screen.queryByText("user25@example.com")).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();

    expect(await screen.findByText("user100@example.com")).toBeInTheDocument();
    expect(getUsers).toHaveBeenLastCalledWith("token", 1, "pending");
    expect(screen.getByText("Page 1 of 1 - 1 users")).toBeInTheDocument();
  });
});
