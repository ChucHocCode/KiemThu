import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import "../styles/Auth.css";

interface LoginPageProps {
  onSwitchToRegister: () => void;
}

export const LoginPage = ({ onSwitchToRegister }: LoginPageProps) => {
  const { t } = useLanguage();
  const { login, isLoading, error } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setLocalError("");

    if (!email || !password) {
      setLocalError(t("error.required"));
      return;
    }

    try {
      await login(email, password);
    } catch (err) {
      setLocalError(error || "Login failed");
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-modal">
        <div className="auth-close-btn">×</div>
        <h1 className="auth-title">{t("login.title")}</h1>

        {(localError || error) && (
          <div className="auth-error">{localError || error}</div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <input
            type="text"
            placeholder={t("login.email")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="auth-input"
          />

          <input
            type="password"
            placeholder={t("login.password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="auth-input"
          />

          <button type="submit" className="auth-button">
            {isLoading ? "Đang xử lý..." : t("login.button")}
          </button>
        </form>

        <div className="auth-divider">{t("login.or")}</div>

        <div className="auth-socials">
          <button className="auth-social-btn google">
            <span>G</span> {t("login.google")}
          </button>
        </div>

        <div className="auth-footer">
          <p>
            {t("login.noAccount")}
            <button
              type="button"
              className="auth-link"
              onClick={onSwitchToRegister}
            >
              {t("login.signup")}
            </button>
          </p>
          <button type="button" className="auth-link forgot-password">
            {t("login.forgotPassword")}
          </button>
        </div>
      </div>
    </div>
  );
};
