import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import UsersPage from "./UsersPage";
import { useAuth } from "./auth-context";
import { approveUser, getUsers, rejectUser } from "./api";

vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));
vi.mock("./api", () => ({
  getUsers: vi.fn(),
  approveUser: vi.fn(),
  rejectUser: vi.fn(),
}));

function makeUsers(count, start = 0) {
  return Array.from({ length: count }, (_, i) => ({
    user_id: String(start + i),
    email: `user${start + i}@example.com`,
    role: "user",
    status: "approved",
  }));
}

beforeEach(() => {
  useAuth.mockReturnValue({ session: { access_token: "token" } });
  getUsers.mockImplementation((_token, page) =>
    Promise.resolve({
      users: page === 1 ? makeUsers(25) : makeUsers(5, 25),
      total: 30,
      page,
      page_size: 25,
    }),
  );
});

describe("UsersPage", () => {
  test("shows the first 25 users", async () => {
    render(<UsersPage />);
    expect(await screen.findByText("user0@example.com")).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(26);
    expect(screen.getByText("Page 1 of 2 - 30 users")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  });

  test("goes to the next page", async () => {
    render(<UsersPage />);
    await screen.findByText("user0@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("user25@example.com")).toBeInTheDocument();
    expect(getUsers).toHaveBeenLastCalledWith("token", 2, undefined);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  test("shows an error when loading fails", async () => {
    getUsers.mockRejectedValue(new Error("403"));
    render(<UsersPage />);
    expect(
      await screen.findByText("Could not load users."),
    ).toBeInTheDocument();
  });
});

describe("UsersPage pending requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUsers.mockResolvedValue({
      users: [
        {
          user_id: "7",
          email: "new@example.com",
          role: "user",
          status: "pending",
        },
      ],
      total: 1,
      page: 1,
      page_size: 25,
    });
    approveUser.mockResolvedValue({});
    rejectUser.mockResolvedValue({});
  });

  test("shows pending users with approve and reject buttons", async () => {
    render(<UsersPage pendingOnly />);
    expect(await screen.findByText("new@example.com")).toBeInTheDocument();
    expect(getUsers).toHaveBeenCalledWith("token", 1, "pending");
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });

  test("approves a user and reloads the list", async () => {
    render(<UsersPage pendingOnly />);
    await screen.findByText("new@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(approveUser).toHaveBeenCalledWith("token", "7");
    await waitFor(() => expect(getUsers).toHaveBeenCalledTimes(2));
  });

  test("rejects a user", async () => {
    render(<UsersPage pendingOnly />);
    await screen.findByText("new@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(rejectUser).toHaveBeenCalledWith("token", "7");
  });
});
