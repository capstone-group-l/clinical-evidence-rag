import { useState } from "react";
import { Link } from "react-router-dom";
import ScreenReaderStatus from "./screen-reader-status";
import { supabase } from "./supabase";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: window.location.origin + "/reset-password" },
      );
      if (error) {
        setError("Could not send the reset email. Please try again.");
      } else {
        setInfo("If that email has an account, a reset link is on its way.");
      }
    } catch {
      setError("Could not send the reset email. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  let buttonLabel = "Send reset link";
  let announcement = "";
  if (submitting) {
    buttonLabel = "Sending...";
    announcement = "Sending reset link, please wait.";
  }

  return (
    <main>
      <ScreenReaderStatus message={announcement} />
      <h1>Clinical Evidence RAG</h1>
      <div className="intro">
        <p>
          Enter your email and we will send you a link to reset your password.
        </p>
      </div>

      <form className="query-form" onSubmit={handleSubmit}>
        <label htmlFor="email">Email</label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          readOnly={submitting}
          onChange={(e) => setEmail(e.target.value)}
        />

        <div className="form-footer">
          <Link to="/login" className="link-button">
            Back to log in
          </Link>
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

      {info && (
        <div className="status status-info" role="status">
          <p>{info}</p>
        </div>
      )}
    </main>
  );
}
