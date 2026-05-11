import { useState } from "react";
import "../styles/Contact.css";

interface ContactPageProps {
  onNavigate?: (page: string) => void;
}

export const ContactPage = (_props: ContactPageProps) => {
  const [expandedFaqIndex, setExpandedFaqIndex] = useState<number | null>(null);
  const [successMessage, setSuccessMessage] = useState("");

  const handleFaqToggle = (index: number) => {
    setExpandedFaqIndex(expandedFaqIndex === index ? null : index);
  };

  const handleContactAction = (method: string) => {
    setSuccessMessage(
      `Đã yêu cầu liên hệ qua ${method}. Đội ngũ hỗ trợ sẽ liên lạc với bạn sớm nhất`,
    );
    setTimeout(() => setSuccessMessage(""), 4000);
  };

  return (
    <div className="contact-page">
      <div className="contact-container">
        <div className="contact-header">
          <h1>Liên hệ với chúng tôi</h1>
          <p className="contact-subtitle">
            Chúng tôi luôn sẵn sàng hỗ trợ bạn 24/7
          </p>
        </div>

        {successMessage && (
          <div
            style={{
              backgroundColor: "#d4edda",
              color: "#155724",
              padding: "12px 16px",
              borderRadius: "4px",
              marginBottom: "16px",
              fontSize: "14px",
              border: "1px solid #c3e6cb",
            }}
          >
            ✓ {successMessage}
          </div>
        )}

        <div className="contact-content">
          {/* Contact Info Section */}
          <section className="contact-section">
            <h2>Thông tin liên hệ</h2>

            <div className="info-grid">
              <div
                className="info-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleContactAction("Điện thoại")}
              >
                <div className="info-icon">☎️</div>
                <h3>Điện thoại</h3>
                <p>Gọi chúng tôi để hỗ trợ ngay lập tức</p>
                <strong>1900-8686 (Miễn phí)</strong>
                <small>Từ thứ 2 đến chủ nhật, 07:00 - 22:00</small>
              </div>

              <div
                className="info-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleContactAction("Email")}
              >
                <div className="info-icon">✉️</div>
                <h3>Email</h3>
                <p>Gửi email để được hỗ trợ chi tiết</p>
                <strong>support@skyblue.vn</strong>
                <small>Chúng tôi sẽ phản hồi trong vòng 24h</small>
              </div>
            </div>
          </section>

          {/* FAQ Section */}
          <section className="contact-section">
            <h2>Câu hỏi thường gặp</h2>

            <div className="faq-list">
              {[
                {
                  question: "Làm thế nào để đổi vé?",
                  answer:
                    'Bạn có thể đổi vé qua trang "Hoàn vé/Đổi vé" trong tài khoản của mình. Vui lòng đảm bảo đổi vé trước 24h trước giờ khởi hành.',
                },
                {
                  question: "Chính sách hoàn vé của bạn là gì?",
                  answer:
                    "Chúng tôi cung cấp hoàn vé 90% giá vé gốc nếu hoàn vé trước 24h trước giờ khởi hành. Sau thời gian này, vé không hoàn được.",
                },
                {
                  question: "Tôi phải làm gì nếu quên mật khẩu?",
                  answer:
                    'Bạn có thể khôi phục mật khẩu bằng cách nhấp vào "Quên mật khẩu?" trên trang đăng nhập. Một liên kết đặt lại sẽ được gửi đến email của bạn.',
                },
                {
                  question: "Khi nào tôi sẽ nhận được vé điện tử?",
                  answer:
                    "Sau khi thanh toán thành công, vé điện tử sẽ được gửi đến email và SMS của bạn trong vòng 5 phút.",
                },
                {
                  question: "Có hỗ trợ cho những người khuyết tật không?",
                  answer:
                    "Có, chúng tôi cung cấp hỗ trợ đặc biệt cho những người khuyết tật. Vui lòng liên hệ với chúng tôi qua điện thoại hoặc chat để biết thêm chi tiết.",
                },
              ].map((faqItem, index) => (
                <div key={index} className="faq-item">
                  <div
                    className="faq-question"
                    onClick={() => handleFaqToggle(index)}
                    style={{ cursor: "pointer" }}
                  >
                    <strong>{faqItem.question}</strong>
                    <span>{expandedFaqIndex === index ? "−" : "+"}</span>
                  </div>
                  {expandedFaqIndex === index && (
                    <div className="faq-answer">{faqItem.answer}</div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Service Info */}
          <section className="contact-section service-info">
            <h2>Dịch vụ của chúng tôi</h2>
            <div className="service-grid">
              <div
                className="service-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleContactAction("Dịch vụ đặt vé nhanh")}
              >
                <h3>Đặt Vé Nhanh Chóng</h3>
                <p>
                  Đặt vé máy bay chỉ trong vài phút với giao diện đơn giản và dễ
                  sử dụng.
                </p>
              </div>
              <div
                className="service-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleContactAction("Dịch vụ giá tốt")}
              >
                <h3>Giá Tốt Nhất</h3>
                <p>
                  Chúng tôi cam kết cung cấp giá vé cạnh tranh và các khuyến mãi
                  hấp dẫn.
                </p>
              </div>
              <div
                className="service-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleContactAction("Hỗ trợ 24/7")}
              >
                <h3>Hỗ Trợ 24/7</h3>
                <p>
                  Đội ngũ hỗ trợ của chúng tôi luôn sẵn sàng trợ giúp bạn bất cứ
                  lúc nào.
                </p>
              </div>
              <div
                className="service-card"
                style={{ cursor: "pointer" }}
                onClick={() => handleContactAction("Thanh toán an toàn")}
              >
                <h3>Thanh Toán An Toàn</h3>
                <p>
                  Các giao dịch thanh toán được mã hóa và bảo vệ bằng công nghệ
                  SSL.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
