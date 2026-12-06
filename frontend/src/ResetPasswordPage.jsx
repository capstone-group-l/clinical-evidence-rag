import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "./auth-context";
import ScreenReaderStatus from "./screen-reader-status";
import { supabase } from "./supabase";

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const { accessError } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      );
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(
          "Could not update the password. The link may have expired, request a new one.",
        );
        return;
      }

      await supabase.auth.signOut();
      navigate("/login", { replace: true, state: { passwordReset: true } });
    } catch {
      setError(
        "Could not update the password. The link may have expired, request a new one.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (accessError) {
    return (
      <main>
        <h1>Clinical Evidence RAG</h1>
        <div className="status status-error" role="alert">
          <p>{accessError}</p>
        </div>
        <div className="form-footer">
          <Link to="/login" className="link-button">
            Back to log in
          </Link>
        </div>
      </main>
    );
  }

  let buttonLabel = "Save new password";
  let announcement = "";
  if (submitting) {
    buttonLabel = "Saving...";
    announcement = "Saving new password, please wait.";
  }

  return (
    <main>
      <ScreenReaderStatus message={announcement} />
      <h1>Clinical Evidence RAG</h1>
      <div className="intro">
        <p>Choose a new password.</p>
      </div>

      <form className="query-form" onSubmit={handleSubmit}>
        <label htmlFor="password">New password</label>
        <input
          id="password"
          type="password"
          autoComplete="new-password"
          required
          value={password}
          readOnly={submitting}
          onChange={(e) => setPassword(e.target.value)}
        />

        <label htmlFor="confirm-password">Confirm password</label>
        <input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          readOnly={submitting}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />

        <div className="form-footer form-footer-end">
          <button type="submit" className="ask-button" disabled={submitting}>
            {submitting && <span className="spinner" />}
            {buttonLabel}
          </button>
        </div>
      </form>

      {error && (
        <div className="status status-error" role="alert">
          <p>{error}</p>
        </div>
      )}
    </main>
  );
}
