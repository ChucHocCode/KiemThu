import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import "../styles/Auth.css";

interface RegisterPageProps {
  onSwitchToLogin: () => void;
}

export const RegisterPage = ({ onSwitchToLogin }: RegisterPageProps) => {
  const { t } = useLanguage();
  const { register, isLoading, error } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [recaptcha, setRecaptcha] = useState(false);
  const [localError, setLocalError] = useState("");

  const validateForm = () => {
    if (!name || !email || !phone || !password) {
      setLocalError(t("error.required"));
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setLocalError(t("error.invalidEmail"));
      return false;
    }
    if (password.length < 6) {
      setLocalError(t("error.passwordShort"));
      return false;
    }
    if (!/^[\d\s\-+()]+$/.test(phone) || phone.length < 10) {
      setLocalError(t("error.invalidPhone"));
      return false;
    }
    if (!recaptcha) {
      setLocalError("Please complete reCAPTCHA");
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setLocalError("");

    if (!validateForm()) return;

    try {
      await register(name, email, phone, password);
    } catch (err) {
      setLocalError(error || "Registration failed");
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-modal">
        <div className="auth-close-btn">×</div>
        <h1 className="auth-title">{t("register.title")}</h1>

        {(localError || error) && (
          <div className="auth-error">{localError || error}</div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <input
            type="text"
            placeholder={t("register.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="auth-input"
          />

          <input
            type="email"
            placeholder={t("register.email")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="auth-input"
          />

          <input
            type="tel"
            placeholder={t("register.phone")}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="auth-input"
          />

          <input
            type="password"
            placeholder={t("register.password")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="auth-input"
          />

          <div className="recaptcha-box">
            <input
              type="checkbox"
              id="recaptcha"
              checked={recaptcha}
              onChange={(e) => setRecaptcha(e.target.checked)}
            />
            <label htmlFor="recaptcha">{t("register.recaptcha")}</label>
            <div className="recaptcha-info">
              <small>
                reCAPTCHA
                <br />
                Privacy - Terms
              </small>
            </div>
          </div>

          <button type="submit" className="auth-button">
            {isLoading ? "Đang xử lý..." : t("register.button")}
          </button>
        </form>

        <div className="auth-divider">{t("register.or")}</div>

        <div className="auth-socials">
          <button type="button" className="auth-social-btn google">
            <span>G</span> {t("register.googleSignup")}
          </button>
        </div>

        <div className="auth-footer">
          <p>
            {t("register.hasAccount")}
            <button
              type="button"
              className="auth-link"
              onClick={onSwitchToLogin}
            >
              {t("register.login")}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
