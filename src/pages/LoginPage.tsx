import { useState, type FormEvent } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useNavigate } from "react-router-dom";
import logo from "../assets/logo/agriledger-logo.svg";
import openIcon from "../assets/icons/open.svg";
import hideIcon from "../assets/icons/hide.svg";
import { apiFetch, type AuthUser } from "../api/client";
import { firebaseAuth } from "../lib/firebase";
import "../styles/LoginPage.css";

export default function LoginPage({
  onLogin,
}: {
  onLogin?: (user: AuthUser) => void;
}) {
  const navigate = useNavigate();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (!firebaseAuth) {
        throw new Error("Firebase sign-in is not configured. Contact your administrator.");
      }
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      const { user } = await apiFetch<{ user: AuthUser }>("/api/auth/me");
      onLogin?.(user);
      navigate(`/${user.role}/dashboard`, { replace: true });
    } catch (err) {
      if (firebaseAuth?.currentUser) await firebaseAuth.signOut();
      setMessage(
        err instanceof Error ? err.message : "Could not sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <div className="login-layout">
        <div className="login-brand">
          <img
            className="login-logo"
            src={logo}
            alt=""
            width="395"
            height="358"
          />
          <div className="login-brand-copy">
            <p className="login-wordmark">AgriLedger</p>
            <p className="login-description">
              AgriLedger helps your farm business track sales, payments,
              inventory, and farmer records in one place.
            </p>
          </div>
        </div>

        <form
          className="login-form"
          aria-labelledby="login-title"
          onSubmit={(event) => void handleSubmit(event)}
          onChange={() => setMessage("")}
        >
          <h1 id="login-title">Sign in</h1>
          <label className="login-field">
            Email
            <input
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <div className="login-field">
            <label htmlFor="login-password">Password</label>
            <div className="login-password">
              <input
                id="login-password"
                type={passwordVisible ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                className="login-password-toggle"
                type="button"
                aria-controls="login-password"
                aria-label={passwordVisible ? "Hide password" : "Show password"}
                onClick={() => setPasswordVisible((visible) => !visible)}
              >
                <img src={passwordVisible ? hideIcon : openIcon} alt="" />
              </button>
            </div>
          </div>
          <button type="submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <p className="login-status" role="status">
            {message}
          </p>
        </form>
      </div>
    </main>
  );
}
