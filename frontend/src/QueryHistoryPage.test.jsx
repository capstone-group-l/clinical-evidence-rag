import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import QueryHistoryPage from "./QueryHistoryPage";
import { getQueryHistory } from "./api";
import { useAuth } from "./auth-context";

vi.mock("./api", () => ({ getQueryHistory: vi.fn() }));
vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Query history page", () => {
  test("shows saved questions, answers, time, and cited chunks", async () => {
    useAuth.mockReturnValue({ session: { access_token: "token" } });
    getQueryHistory.mockResolvedValue([
      {
        query_id: "query-1",
        query_text: "What is hypertension?",
        response_text: "A stub answer.",
        created_at: "2026-01-02T03:04:05Z",
        sources: [
          {
            chunk: {
              id: "chunk-1",
              title: "Evidence source",
              text: "Relevant evidence.",
              source_url: "https://example.org",
            },
            supported: true,
          },
        ],
      },
    ]);

    render(<QueryHistoryPage />);

    expect(
      await screen.findByText("What is hypertension?"),
    ).toBeInTheDocument();
    expect(screen.getByText("A stub answer.")).toBeInTheDocument();
    expect(screen.getByText(/2026/)).toBeInTheDocument();
    expect(screen.getByText(/Evidence source/)).toBeInTheDocument();
    expect(screen.getByText("Relevant evidence.")).toBeInTheDocument();
    expect(getQueryHistory).toHaveBeenCalledWith("token");
  });
});
