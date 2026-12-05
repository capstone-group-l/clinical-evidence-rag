// Tests for the AskPage component (clinical question form). Uses Vitest and React Testing Library.
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import AskPage from "./AskPage";
import { useAuth } from "./auth-context";
import { askQuestion, isPipelineReady } from "./api";

vi.mock("./auth-context", () => ({ useAuth: vi.fn() }));
vi.mock("./api", () => ({
  askQuestion: vi.fn(),
  isPipelineReady: vi.fn().mockResolvedValue(true),
}));
useAuth.mockReturnValue({
  session: { user: { user_metadata: { display_name: "Juan del Pueblo" } } },
});

afterEach(() => {
  cleanup();
  isPipelineReady.mockResolvedValue(true);
  askQuestion.mockReset();
});

describe("Clinical query page", () => {
  test("greets the user by name", () => {
    render(<AskPage />);
    expect(screen.getByText("Hello, Juan del Pueblo")).toBeInTheDocument();
  });

  test("renders the clinical question form", async () => {
    render(<AskPage />);

    expect(
      screen.getByRole("heading", {
        name: "Clinical Evidence RAG",
      }),
    ).toBeInTheDocument();

    expect(screen.getByLabelText("Clinical Question")).toBeInTheDocument();

    await waitFor(() =>
      screen.getByRole("button", {
        name: "Ask",
      }),
    );
  });

  test("Ask button is disabled when the question is too short", async () => {
    render(<AskPage />);

    const questionBox = screen.getByLabelText("Clinical Question");

    const askButton = await waitFor(() =>
      screen.getByRole("button", {
        name: "Ask",
      }),
    );

    expect(askButton).toBeDisabled();

    fireEvent.change(questionBox, {
      target: {
        value: "Hi",
      },
    });

    expect(askButton).toBeDisabled();
  });

  test("Ask button becomes enabled for a valid question", async () => {
    render(<AskPage />);

    const questionBox = screen.getByLabelText("Clinical Question");
    const disclaimer = screen.getByRole("checkbox", {
      name: "I understand that this system provides informational and educational support only and does not replace professional medical judgment, diagnosis, or treatment.",
    });

    const askButton = await waitFor(() =>
      screen.getByRole("button", {
        name: "Ask",
      }),
    );

    fireEvent.change(questionBox, {
      target: {
        value: "What is hypertension?",
      },
    });

    expect(askButton).toBeDisabled();
    fireEvent.click(disclaimer);

    await waitFor(() => expect(askButton).toBeEnabled());
  });
});
