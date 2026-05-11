import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import "../styles/Header.css";

interface HeaderProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

export const Header = ({ currentPage, onNavigate }: HeaderProps) => {
  const { user, logout, isAuthenticated } = useAuth();
  const { language, setLanguage } = useLanguage();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const hasCurrentTicket = Boolean(localStorage.getItem("currentTicketCode"));
  const canOpenPayment = hasCurrentTicket;

  const displayName = user?.name || user?.email || "User";
  const userInitials =
    displayName
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U";

  const handleNavigateMenu = (page: string) => {
    if (page === "payment" && !canOpenPayment) {
      return;
    }

    onNavigate(page);
  };

  const handleLogout = () => {
    logout();
    onNavigate("home");
    setShowUserMenu(false);
  };

  const handleLogoClick = () => {
    // Reset all booking state
    localStorage.removeItem("activeSearchParams");
    localStorage.removeItem("selectedFlight");
    localStorage.removeItem("currentBookingMeta");
    localStorage.removeItem("bookingDraft");
    localStorage.removeItem("currentTicketCode");

    // Navigate to home
    onNavigate("home");
  };

  if (!isAuthenticated) {
    return null;
  }

  return (
    <header className="header">
      <div className="header-top">
        <div
          className="brand"
          onClick={handleLogoClick}
          style={{ cursor: "pointer" }}
        >
          <div className="brand-mark" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M17.8 19.2L16 11l3.5-6.1A2 2 0 0 0 15.4 2H4c-.9 0-1.8.5-2.3 1.3L.5 9c-.7 1.2-.7 2.8 0 4l3.2 5.7c.5.8 1.4 1.3 2.3 1.3h11.4a2 2 0 0 0 1.8-1.1m-4-4l2-4m0 0l2-4m-11 11l-5 5m0 0v-5m0 5h5"></path>
            </svg>
          </div>
          <div className="brand-text">
            <h1>Skyblue</h1>
            <p>Dịch vụ vé máy bay nhanh chóng và tiện lợi</p>
          </div>
        </div>

        <div className="header-tools">
          <button
            className="locale-chip"
            onClick={() => setLanguage(language === "vi" ? "en" : "vi")}
          >
            <span className="flag">VN</span>
            <span>VND | {language.toUpperCase()}</span>
          </button>

          <div className="user-menu">
            <button
              className="icon-user"
              onClick={() => setShowUserMenu(!showUserMenu)}
              aria-label={`Open user menu for ${displayName}`}
            >
              <span className="user-avatar-text">{userInitials}</span>
              <span className="user-label">{displayName}</span>
            </button>

            {showUserMenu && (
              <div className="dropdown-menu">
                <button
                  onClick={() => {
                    onNavigate("home");
                    setShowUserMenu(false);
                  }}
                >
                  {user?.name || user?.email}
                </button>
                <button onClick={handleLogout}>Đăng xuất</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="header-nav-wrap">
        <nav className="header-nav">
          <button
            className={`nav-link ${currentPage === "home" ? "active" : ""}`}
            onClick={() => handleNavigateMenu("home")}
          >
            Tìm kiếm chuyến bay
          </button>
          <button
            className={`nav-link ${currentPage === "booking" ? "active" : ""}`}
            onClick={() => handleNavigateMenu("booking")}
          >
            Đặt vé & giữ chỗ
          </button>
          <button
            className={`nav-link ${currentPage === "payment" ? "active" : ""} ${!canOpenPayment ? "disabled" : ""}`}
            onClick={() => handleNavigateMenu("payment")}
            aria-disabled={!canOpenPayment}
            title={!canOpenPayment ? "Vui lòng hoàn tất giữ chỗ trước khi thanh toán" : ""}
          >
            Thanh toán
          </button>
          <button
            className={`nav-link ${currentPage === "status" ? "active" : ""}`}
            onClick={() => handleNavigateMenu("status")}
          >
            Trạng thái vé
          </button>
          <button
            className={`nav-link ${currentPage === "refund-exchange" ? "active" : ""}`}
            onClick={() => handleNavigateMenu("refund-exchange")}
          >
            Hoàn vé/Đổi vé
          </button>
          <button
            className={`nav-link ${currentPage === "contact" ? "active" : ""}`}
            onClick={() => handleNavigateMenu("contact")}
          >
            Liên Hệ
          </button>
        </nav>
      </div>
    </header>
  );
};
