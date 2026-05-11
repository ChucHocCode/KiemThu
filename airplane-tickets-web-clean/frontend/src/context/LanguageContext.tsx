import { createContext, useContext, useState, type ReactNode } from "react";

type Language = "vi" | "en";

interface Translations {
  [key: string]: {
    vi: string;
    en: string;
  };
}

const translations: Translations = {
  // Header
  "header.findFlight": { vi: "Tìm kiếm chuyến bay", en: "Find Flight" },
  "header.booking": { vi: "Đặt vé & giữ chỗ", en: "Booking & Seat Hold" },
  "header.payment": { vi: "Thanh toán", en: "Payment" },
  "header.ticketStatus": { vi: "Trong tài vé", en: "Ticket Status" },
  "header.refundExchange": { vi: "Hoàn vé/Đổi vé", en: "Refund/Exchange" },
  "header.more": { vi: "Thêm", en: "More" },
  "header.language": { vi: "Tiếng Việt", en: "English" },
  "header.logout": { vi: "Đăng xuất", en: "Logout" },
  "header.profile": { vi: "Hồ sơ", en: "Profile" },

  // Login
  "login.title": { vi: "ĐĂNG NHẬP", en: "LOGIN" },
  "login.email": {
    vi: "Nhập số điện thoại hoặc email",
    en: "Enter phone number or email",
  },
  "login.password": { vi: "Nhập mật khẩu", en: "Enter password" },
  "login.button": { vi: "ĐĂNG NHẬP", en: "LOGIN" },
  "login.or": { vi: "Hoặc đăng nhập với", en: "Or login with" },
  "login.google": { vi: "Google", en: "Google" },
  "login.noAccount": {
    vi: "Bạn chưa có tài khoản?",
    en: "Don't have an account?",
  },
  "login.signup": { vi: "Đăng ký mới", en: "Sign Up" },
  "login.forgotPassword": { vi: "Quên mật khẩu?", en: "Forgot password?" },

  // Register
  "register.title": { vi: "TẠI KHOẢN", en: "REGISTER" },
  "register.name": { vi: "Họ và tên", en: "Full Name" },
  "register.email": { vi: "Email", en: "Email" },
  "register.phone": { vi: "Số điện thoại", en: "Phone Number" },
  "register.password": {
    vi: "Mật khẩu, lớn hơn 6 ký tự",
    en: "Password, more than 6 characters",
  },
  "register.recaptcha": {
    vi: "Tôi không phải là người máy",
    en: "I'm not a robot",
  },
  "register.button": { vi: "ĐĂNG KÝ", en: "REGISTER" },
  "register.or": { vi: "Hoặc", en: "Or" },
  "register.googleSignup": {
    vi: "Đăng ký bằng Google",
    en: "Sign up with Google",
  },
  "register.hasAccount": {
    vi: "Bạn có tài khoản?",
    en: "Already have an account?",
  },
  "register.login": { vi: "Đăng nhập", en: "Login" },

  // Home
  "home.findFlight": { vi: "Tìm chuyến bay của bạn", en: "Find your flight" },
  "home.subtitle": {
    vi: "Hàng nghìn chuyến bay mỗi ngày, giá tốt nhất cho bạn",
    en: "Thousands of flights daily, best prices for you",
  },
  "home.oneWay": { vi: "Một chiều", en: "One Way" },
  "home.roundTrip": { vi: "Khứ hồi", en: "Round Trip" },
  "home.from": { vi: "Từ", en: "From" },
  "home.to": { vi: "Đến", en: "To" },
  "home.departure": { vi: "Ngày khởi hành", en: "Departure" },
  "home.return": { vi: "Ngày trở về", en: "Return" },
  "home.passengers": { vi: "1 hành khách", en: "1 passenger" },
  "home.cabin": { vi: "Phổ thông", en: "Economy" },
  "home.search": { vi: "Tìm chuyến bay", en: "Search Flights" },
  "home.popular": { vi: "Tuyến bay phổ biến", en: "Popular Routes" },

  // Search
  "search.filter": { vi: "Bộ lọc", en: "Filter" },
  "search.airline": { vi: "Hãng hàng không", en: "Airline" },
  "search.price": { vi: "Giá", en: "Price" },
  "search.duration": { vi: "Thời gian bay", en: "Duration" },
  "search.departure": { vi: "Giờ khởi hành", en: "Departure Time" },
  "search.results": { vi: "Chuyến bay phù hợp", en: "Matching Flights" },
  "search.back": { vi: "Quay lại tìm kiếm", en: "Back to search" },

  // Errors
  "error.required": { vi: "Không được để trống", en: "This field is required" },
  "error.invalidEmail": { vi: "Email không hợp lệ", en: "Invalid email" },
  "error.passwordShort": {
    vi: "Mật khẩu phải từ 6 ký tự trở lên",
    en: "Password must be at least 6 characters",
  },
  "error.invalidPhone": {
    vi: "Số điện thoại không hợp lệ",
    en: "Invalid phone number",
  },
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(
  undefined,
);

export const LanguageProvider = ({ children }: { children: ReactNode }) => {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem("language");
    return (saved as Language) || "vi";
  });

  const handleSetLanguage = (lang: Language) => {
    setLanguage(lang);
    localStorage.setItem("language", lang);
  };

  const t = (key: string): string => {
    const translation = translations[key];
    if (!translation) {
      console.warn(`Translation missing for: ${key}`);
      return key;
    }
    return translation[language] || key;
  };

  return (
    <LanguageContext.Provider
      value={{ language, setLanguage: handleSetLanguage, t }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return context;
};
