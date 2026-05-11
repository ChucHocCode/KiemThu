import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import "../styles/Payment.css";
import { api } from "../lib/api";
import {
  applyBookingSnapshot,
  saveBookingSnapshot,
} from "../lib/bookingSnapshot";

interface PaymentPageProps {
  onNavigate: (page: string) => void;
}

const HOLD_WINDOW_MS = 60 * 60 * 1000;
const PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS = 20 * 60 * 1000;

const formatDateTimeVi = (date: Date): string => {
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${min} ${dd}/${mm}/${yyyy}`;
};

const formatRemain = (ms: number): string => {
  const safe = Math.max(0, ms);
  const totalSeconds = Math.floor(safe / 1000);
  const hh = Math.floor(totalSeconds / 3600);
  const mm = Math.floor((totalSeconds % 3600) / 60);
  const ss = totalSeconds % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
};

const parseTicketDepartureAt = (ticket: any): Date | null => {
  if (!ticket?.flightDate || !ticket?.flightTime) return null;
  const base = new Date(ticket.flightDate);
  if (Number.isNaN(base.getTime())) return null;

  const [hourRaw, minuteRaw] = String(ticket.flightTime).split(":");
  const hour = Number.parseInt(hourRaw, 10);
  const minute = Number.parseInt(minuteRaw, 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;

  base.setHours(hour, minute, 0, 0);
  return base;
};

const extractCompletedPaymentId = (message: string): number | null => {
  const match = message.match(/#(\d+)/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isNaN(parsed) ? null : parsed;
};


export const PaymentPage = ({ onNavigate }: PaymentPageProps) => {
  const [processing, setProcessing] = useState(false);
  const [stage, setStage] = useState<"select" | "qr" | "result">("select");
  const [result, setResult] = useState<"success" | "failed">("success");
  const [ticketCode, setTicketCode] = useState(() => {
    const intent = sessionStorage.getItem('paymentIntent') || '';
    sessionStorage.removeItem('paymentIntent');
    if (!intent) localStorage.removeItem('currentTicketCode');
    return intent;
  });
  const [ticket, setTicket] = useState<any>(null);
  const [transaction, setTransaction] = useState<any>(null);
  const [bookingMeta, setBookingMeta] = useState<any>(null);
  const [error, setError] = useState("");
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [timeLeftSeconds, setTimeLeftSeconds] = useState(600);
  const [nowTick, setNowTick] = useState(Date.now());

  const [qrDecision, setQrDecision] = useState<"PENDING" | "APPROVED" | "REJECTED">("PENDING");
  const [qrImageDataUrl, setQrImageDataUrl] = useState("");
  const [qrConfirmUrl, setQrConfirmUrl] = useState("");
  const transactionRef = useRef<any>(null);
  const stageRef = useRef<"select" | "qr" | "result">("select");

  useEffect(() => { transactionRef.current = transaction; }, [transaction]);
  useEffect(() => { stageRef.current = stage; }, [stage]);

  const parseStoredJson = (raw: string | null) => {
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  };

  // Timer countdown effect
  useEffect(() => {
    if (stage !== "qr") {
      setTimeLeftSeconds(600);
      return;
    }

    let interval: ReturnType<typeof setInterval> | null = null;
    let isPageVisible = true;

    const handleVisibilityChange = () => {
      isPageVisible = document.visibilityState === "visible";
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    interval = setInterval(() => {
      setTimeLeftSeconds((prev) => {
        if (prev <= 1) {
          // Time expired
          if (isPageVisible) {
            setStage("result");
            setResult("failed");
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (interval) clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [stage]);

  const normalizeCode = (value: string | null | undefined) =>
    String(value || "")
      .trim()
      .toUpperCase();

  const clearLocalBookingHistory = () => {
    localStorage.removeItem("activeSearchParams");
    localStorage.removeItem("selectedFlight");
    localStorage.removeItem("currentBookingMeta");
    localStorage.removeItem("bookingDraft");
    localStorage.removeItem("currentTicketCode");
  };

  const resetStateLikeLogoClick = () => {
    clearLocalBookingHistory();
    setTicketCode("");
    setBookingMeta(null);
    setTicket(null);
    setError("");
  };

  const totalPrice = bookingMeta?.finalTotal || (ticket ? ticket.price : 0);
  const discountAmount = Number(bookingMeta?.discountAmount || 0);
  const originalTotal = Number(
    bookingMeta?.originalTotal ||
      (discountAmount > 0 ? totalPrice + discountAmount : totalPrice),
  );
  const discountCode = bookingMeta?.discountCode || null;
  const passengerDetails = bookingMeta?.passengerDetails || {
    adult: bookingMeta?.passengers || 1,
    child: 0,
    infant: 0,
  };

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const holdCreatedAt = ticket?.createdAt ? new Date(ticket.createdAt) : null;
  const holdExpiresAtMs =
    holdCreatedAt && !Number.isNaN(holdCreatedAt.getTime())
      ? holdCreatedAt.getTime() + HOLD_WINDOW_MS
      : null;
  const holdRemainingMs =
    holdExpiresAtMs !== null ? holdExpiresAtMs - nowTick : null;
  const isHoldExpired = holdRemainingMs !== null ? holdRemainingMs <= 0 : false;

  const departureAt = parseTicketDepartureAt(ticket);
  const paymentCutoffAtMs = departureAt
    ? departureAt.getTime() - PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS
    : null;
  const cutoffRemainingMs =
    paymentCutoffAtMs !== null ? paymentCutoffAtMs - nowTick : null;
  const isPastCutoff =
    cutoffRemainingMs !== null ? cutoffRemainingMs <= 0 : false;
  useEffect(() => {
    if (stage !== "qr" || !transaction?.id) return;
    let cancelled = false;
    setQrDecision("PENDING");
    setQrImageDataUrl("");
    setQrConfirmUrl("");
    setError("");

    (async () => {
      try {
        const res = await api.payments.createQrSession(String(transaction.id));
        if (cancelled) return;
        const { confirmUrl } = res.data;
        setQrConfirmUrl(confirmUrl);
        const dataUrl = await QRCode.toDataURL(confirmUrl, { width: 220, margin: 1 });
        if (cancelled) return;
        setQrImageDataUrl(dataUrl);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không thể tạo mã QR");
      }
    })();

    return () => { cancelled = true; };
  }, [stage, transaction?.id]);

  useEffect(() => {
    if (stage !== "qr" || !transaction?.id || !qrImageDataUrl) return;
    let active = true;

    const poll = async () => {
      if (!active) return;
      try {
        const res = await api.payments.getQrSession(String(transaction.id));
        const { decision, expired } = res.data;
        if (!active) return;
        if (expired || decision === "REJECTED") { setQrDecision("REJECTED"); return; }
        if (decision === "APPROVED") { setQrDecision("APPROVED"); return; }
      } catch { /* ignore poll errors */ }
    };

    const interval = setInterval(poll, 2500);
    return () => { active = false; clearInterval(interval); };
  }, [stage, transaction?.id, qrImageDataUrl]);

  useEffect(() => {
    if (stageRef.current !== "qr") return;
    if (qrDecision === "APPROVED") {
      const txId = transactionRef.current?.id;
      if (!txId) return;
      setProcessing(true);
      api.payments.updateStatus(String(txId), "COMPLETED")
        .then(() => {
          clearLocalBookingHistory();
          setResult("success");
          setStage("result");
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Lỗi hoàn tất thanh toán");
          setResult("failed");
          setStage("result");
        })
        .finally(() => setProcessing(false));
    } else if (qrDecision === "REJECTED") {
      setResult("failed");
      setStage("result");
    }
  }, [qrDecision]);

  useEffect(() => {
    if (ticketCode) {
      applyBookingSnapshot(ticketCode);
    }

    const raw = localStorage.getItem("currentBookingMeta");
    if (!raw) {
      setBookingMeta(null);
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      if (
        !ticketCode ||
        !parsed?.ticketCode ||
        parsed.ticketCode === ticketCode
      ) {
        setBookingMeta(parsed);
      } else {
        setBookingMeta(null);
      }
    } catch {
      setBookingMeta(null);
    }
  }, [ticketCode]);

  useEffect(() => {
    const loadCurrentTicket = async () => {
      if (!ticketCode) return;
      try {
        const response = await api.tickets.getByCode(ticketCode);
        setTicket(response.data);
      } catch {
        // keep form usable even if ticket not found
      }
    };

    loadCurrentTicket();
  }, [ticketCode]);

  useEffect(() => {
    setAgreedTerms(false);
  }, [ticket?.code]);

  const handleSearchTicket = async () => {
    if (!ticketCode.trim()) {
      setError("Vui lòng nhập mã vé");
      return;
    }

    setError("");
    try {
      const response = await api.tickets.getByCode(
        ticketCode.trim().toUpperCase(),
      );
      setTicket(response.data);
      localStorage.setItem("currentTicketCode", response.data.code);
      setTicketCode(response.data.code);

      const restored = applyBookingSnapshot(response.data.code);
      if (restored) {
        const restoredMeta = localStorage.getItem("currentBookingMeta");
        if (restoredMeta) {
          try {
            setBookingMeta(JSON.parse(restoredMeta));
          } catch {
            setBookingMeta(null);
          }
        }
      }
    } catch (err) {
      setTicket(null);
      setError(err instanceof Error ? err.message : "Không tìm thấy vé");
    }
  };

  const handlePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (processing) return;
    if (!ticket) {
      setError("Vui lòng tra cứu vé trước khi thanh toán");
      return;
    }

    if (isHoldExpired) {
      setError(
        "Đơn giữ chỗ đã quá 1 giờ và đã bị hủy. Vui lòng đặt lại chuyến mới.",
      );
      return;
    }

    if (isPastCutoff) {
      setError("Đã quá hạn thanh toán (cần thanh toán trước giờ bay 20 phút).");
      return;
    }

    if (!agreedTerms) {
      setError("Vui lòng tick xác nhận đồng ý điều kiện thanh toán trước khi tiếp tục.");
      return;
    }

    setProcessing(true);
    setError("");

    try {
      const methodLabel = "QR";
      const response = await api.payments.create(
        ticket.code,
        totalPrice,
        methodLabel,
        "PENDING",
      );
      setTransaction(response.data);

      setStage("qr");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Tạo giao dịch thất bại";
      if (message.includes("da co giao dich thanh cong")) {
        const existingPaymentId = extractCompletedPaymentId(message);
        if (existingPaymentId) {
          try {
            await api.payments.updateStatus(String(existingPaymentId), "COMPLETED");
          } catch {
            // Ignore self-heal failures and continue showing paid result.
          }
        }
        setTransaction(existingPaymentId ? { id: existingPaymentId } : null);
        setResult("success");
        setStage("result");
        setError("");
        return;
      }

      setError(message);
    } finally {
      setProcessing(false);
    }
  };

  const handleBackToBooking = () => {
    const code = normalizeCode(ticket?.code || ticketCode);
    if (!code) {
      setError("Vui lòng nhập mã vé trước khi quay lại sửa thông tin");
      return;
    }

    const restored = applyBookingSnapshot(code);
    if (!restored) {
      const fallbackMeta = parseStoredJson(
        localStorage.getItem("currentBookingMeta"),
      );
      const fallbackDraft = parseStoredJson(
        localStorage.getItem("bookingDraft"),
      );
      const fallbackFlight = parseStoredJson(
        localStorage.getItem("selectedFlight"),
      );
      const fallbackSearch = parseStoredJson(
        localStorage.getItem("activeSearchParams"),
      );

      const fallbackMetaTicketCode =
        fallbackMeta && typeof fallbackMeta === "object"
          ? normalizeCode((fallbackMeta as { ticketCode?: string }).ticketCode)
          : "";

      const canReuseLocalFormData =
        fallbackMeta &&
        typeof fallbackMeta === "object" &&
        fallbackDraft &&
        typeof fallbackDraft === "object" &&
        (!fallbackMetaTicketCode || fallbackMetaTicketCode === code);

      if (canReuseLocalFormData) {
        saveBookingSnapshot({
          ticketCode: code,
          bookingMeta: fallbackMeta,
          bookingDraft: {
            contactInfo:
              (fallbackDraft as { contactInfo?: Record<string, unknown> })
                .contactInfo || {},
            passengers:
              (fallbackDraft as { passengers?: Array<Record<string, unknown>> })
                .passengers || [],
          },
          selectedFlight:
            fallbackFlight && typeof fallbackFlight === "object"
              ? fallbackFlight
              : null,
          activeSearchParams:
            fallbackSearch && typeof fallbackSearch === "object"
              ? fallbackSearch
              : null,
        });
        applyBookingSnapshot(code);
      } else {
        const currentPassengerDetails = bookingMeta?.passengerDetails || {
          adult: 1,
          child: 0,
          infant: 0,
          total: 1,
        };

        const rebuiltContactInfo = {
          name: ticket?.passenger || "",
          email: ticket?.email || "",
          phone: ticket?.phone || "",
          dob: ticket?.dob
            ? new Date(ticket.dob).toISOString().slice(0, 10)
            : "",
          passport: ticket?.passport || "",
          gender: "male",
        };

        const rebuiltSelectedFlight = {
          id: `REBUILD-${code}`,
          airline: "Vietnam Airlines",
          departure:
            ticket?.departureCity ||
            bookingMeta?.selectedFlight?.departure ||
            "HAN",
          arrival:
            ticket?.arrivalCity ||
            bookingMeta?.selectedFlight?.arrival ||
            "SGN",
          departTime:
            ticket?.flightTime ||
            bookingMeta?.selectedFlight?.departTime ||
            "07:00",
          arriveTime: bookingMeta?.selectedFlight?.arriveTime || "09:00",
          duration: bookingMeta?.selectedFlight?.duration || "02:00",
          basePrice: Number(
            ticket?.price ||
              bookingMeta?.selectedFlight?.basePrice ||
              bookingMeta?.subTotal ||
              0,
          ),
          stops: Number(bookingMeta?.selectedFlight?.stops || 0),
        };

        const rebuiltMeta = {
          ticketCode: code,
          contactInfo: rebuiltContactInfo,
          passengers: [],
          tripType: bookingMeta?.tripType || "oneWay",
          departDate: ticket?.flightDate
            ? new Date(ticket.flightDate).toISOString().slice(0, 10)
            : bookingMeta?.departDate || new Date().toISOString().slice(0, 10),
          returnDate: bookingMeta?.returnDate || null,
          totalPassengers: Number(currentPassengerDetails.total || 1),
          passengerDetails: currentPassengerDetails,
          cabinClass: bookingMeta?.cabinClass || "economy",
          selectedSeat: bookingMeta?.selectedSeat || null,
          selectedFlight: rebuiltSelectedFlight,
          outboundPrice: Number(
            bookingMeta?.outboundPrice || ticket?.price || 0,
          ),
          returnPrice: Number(bookingMeta?.returnPrice || 0),
          seatFee: Number(bookingMeta?.seatFee || 0),
          subTotal: Number(bookingMeta?.subTotal || ticket?.price || 0),
          taxFee: Number(bookingMeta?.taxFee || 0),
          finalTotal: Number(bookingMeta?.finalTotal || ticket?.price || 0),
        };

        saveBookingSnapshot({
          ticketCode: code,
          bookingMeta: rebuiltMeta,
          bookingDraft: {
            contactInfo: rebuiltContactInfo,
            passengers: [],
          },
          selectedFlight: rebuiltSelectedFlight,
          activeSearchParams: {
            tripType: rebuiltMeta.tripType,
            from: rebuiltSelectedFlight.departure,
            to: rebuiltSelectedFlight.arrival,
            departDate: rebuiltMeta.departDate,
            returnDate: rebuiltMeta.returnDate,
            cabin: rebuiltMeta.cabinClass,
            passengerDetails: rebuiltMeta.passengerDetails,
            passengers: rebuiltMeta.totalPassengers,
          },
        });

        applyBookingSnapshot(code);
      }
    }

    onNavigate("booking");
  };

  if (stage === "result") {
    return (
      <div className="payment-page">
        <div className="payment-container">
          <h1 className="page-title-primary">
            Kết quả thanh toán & cập nhật trạng thái vé
          </h1>
          <div className="result-layout">
            <section
              className={`result-card ${result === "success" ? "success" : "failed"}`}
            >
              <div className="result-icon">
                {result === "success" ? (
                  <div className="success-tick">✓</div>
                ) : (
                  <div className="failed-icon">✕</div>
                )}
              </div>
              <h2>
                {result === "success"
                  ? "Thanh toán thành công!"
                  : "Thanh toán thất bại / Quá thời gian"}
              </h2>
              <p>
                Giao dịch #{transaction?.id ?? "---"} ·{" "}
                {totalPrice.toLocaleString("vi-VN")} đ
              </p>

              <div className="result-block">
                <h3>Trạng thái giao dỏ</h3>
                <div className="result-chip">
                  {result === "success"
                    ? "Đã thanh toán thành công"
                    : "Thanh toán thất bại hoặc không nhận được kết quả"}
                </div>
              </div>

              <div className="result-block">
                <h3>Trạng thái vé</h3>
                <div className="result-chip">
                  {result === "success"
                    ? "Đã xuất vé · E-ticket gửi qua Email / SMS"
                    : "Đã quá thời gian giữ chỗ"}
                </div>
              </div>

              <div className="result-actions">
                {result === "success" ? (
                  <>
                    <button
                      className="btn-primary"
                      onClick={() => {
                        resetStateLikeLogoClick();
                        onNavigate("status");
                      }}
                    >
                      Xem vé điện tử
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => onNavigate("refund-exchange")}
                    >
                      Hoàn / đổi vé
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="btn-primary"
                      onClick={() => {
                        setStage("select");
                        setResult("success");
                      }}
                    >
                      Thanh toán lại
                    </button>
                    <button
                      className="btn-secondary"
                      onClick={() => onNavigate("booking")}
                    >
                      Quay lại đổi giờ/chuyến
                    </button>
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  if (stage === "qr") {
    return (
      <div className="payment-page">
        <div className="payment-container">
          <h1 className="page-title-primary">
            Thanh toán bằng QR Code
          </h1>

          <div className="qr-layout">
            <section className="qr-left">
              <h3 style={{ margin: "0 0 8px", fontSize: "16px" }}>Thông tin thanh toán</h3>
              <div className="field-row">
                <span>Mã giao dịch</span>
                <strong>#{transaction?.id ?? "---"}</strong>
              </div>
              <div className="field-row">
                <span>Mã vé</span>
                <strong>{ticket?.code || ticketCode || "---"}</strong>
              </div>
              <div className="field-row">
                <span>Hành khách</span>
                <strong>{ticket?.passenger || "---"}</strong>
              </div>
              <div className="field-row">
                <span>Hành trình</span>
                <strong>{ticket ? `${ticket.departureCity} → ${ticket.arrivalCity}` : "---"}</strong>
              </div>
              <div className="field-row">
                <span>Số tiền</span>
                <strong className="amount-highlight">{totalPrice.toLocaleString("vi-VN")} đ</strong>
              </div>
              <div className="field-row">
                <span>Phương thức</span>
                <strong>QR ngân hàng</strong>
              </div>
              <div className="field-row">
                <span>Thời gian còn lại</span>
                <strong className={timeLeftSeconds < 60 ? "time-critical" : ""}>
                  {Math.floor(timeLeftSeconds / 60)}:{String(timeLeftSeconds % 60).padStart(2, "0")}
                </strong>
              </div>
              <div className="field-row">
                <span>Trạng thái</span>
                <strong className={`qr-status-badge qr-status-${qrDecision.toLowerCase()}`}>
                  {qrDecision === "PENDING" ? "Chờ xác nhận" : qrDecision === "APPROVED" ? "Đã xác nhận" : "Từ chối"}
                </strong>
              </div>
            </section>

            <section className="qr-right">
              <h3>Quét QR bằng điện thoại để thanh toán</h3>
              <div className="qr-box">
                {qrImageDataUrl ? (
                  <img
                    className="qr-image"
                    src={qrImageDataUrl}
                    alt={`QR thanh toán cho vé ${ticket?.code || ticketCode || "---"}`}
                  />
                ) : (
                  <div className="qr-loading">
                    <span className="qr-spinner" />
                    Đang tạo mã QR...
                  </div>
                )}
              </div>

              <div className="qr-status-text">
                {qrDecision === "PENDING" && qrImageDataUrl && !processing && (
                  <span className="qr-waiting">
                    <span className="qr-spinner" />
                    Đang chờ xác nhận từ điện thoại...
                  </span>
                )}
                {(qrDecision === "APPROVED" || processing) && (
                  <span className="qr-approved">
                    <span className="qr-spinner" />
                    Đang hoàn tất thanh toán...
                  </span>
                )}
              </div>

              {qrConfirmUrl && (
                <div className="link-box" title={qrConfirmUrl}>
                  {qrConfirmUrl.length > 55 ? `${qrConfirmUrl.slice(0, 52)}...` : qrConfirmUrl}
                </div>
              )}

              {error && (
                <div className="error-message">
                  <strong>Lỗi:</strong> {error}
                </div>
              )}

              <div className="form-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  disabled={processing}
                  onClick={() => {
                    setStage("select");
                    setError("");
                    setQrDecision("PENDING");
                    setQrImageDataUrl("");
                    setQrConfirmUrl("");
                  }}
                >
                  Hủy thanh toán
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="payment-page">
      <div className="payment-container">
        <h1 className="page-title-primary">
          Chọn vé / đơn đặt chỗ cần thanh toán
        </h1>

        <div className="ticket-search">
          <input
            placeholder="VD: TK123456"
            value={ticketCode}
            onChange={(e) => setTicketCode(e.target.value.toUpperCase())}
          />
          <input
            placeholder="email@example.com"
            readOnly
            value={ticket?.passenger || ""}
          />
          <button type="button" onClick={handleSearchTicket}>
            Tìm đặt chỗ
          </button>
        </div>

        {error && <div className="error-message">{error}</div>}

        <div className="ticket-table">
          <div className="ticket-row header">
            <span>Mã đặt chỗ / Hành khách</span>
            <span>Hành trình</span>
            <span>Trạng thái đặt chỗ</span>
            <span></span>
          </div>
          {ticket && (
            <div className="ticket-row">
              <span>
                {ticket.code} · {ticket.passenger}
              </span>
              <span>
                {ticket.departureCity} → {ticket.arrivalCity} ·{" "}
                {ticket.flightTime}
              </span>
              <span>{ticket.status}</span>
              <button
                onClick={() => {
                  localStorage.setItem("currentTicketCode", ticket.code);
                  setStage("select");
                }}
              >
                Chọn thanh toán
              </button>
            </div>
          )}
        </div>

        <div className="payment-layout">
          <section className="booking-summary">
            <h2>Thong tin don dat cho</h2>
            <div className="summary-item">
              <span>
                {ticket?.code || "---"} · {ticket?.passenger || "---"}
              </span>
              <strong>{totalPrice.toLocaleString("vi-VN")} đ</strong>
            </div>
            <div className="summary-item">
              <span>
                {ticket
                  ? `${ticket.departureCity} → ${ticket.arrivalCity}`
                  : "---"}{" "}
                · {passengerDetails.adult || 0} NL,{" "}
                {passengerDetails.child || 0} TE, {passengerDetails.infant || 0}{" "}
                EB
              </span>
              <strong>
                {paymentCutoffAtMs !== null
                  ? `Thanh toán trước ${formatDateTimeVi(new Date(paymentCutoffAtMs))}`
                  : "Thanh toán trước giờ bay 20 phút"}
              </strong>
            </div>
            {bookingMeta?.tripType === "roundTrip" && (
              <div className="summary-item">
                <span>Khứ hồi (chiều về 80% chiều đi)</span>
                <strong>
                  {(bookingMeta?.returnPrice || 0).toLocaleString("vi-VN")} đ
                </strong>
              </div>
            )}
            {discountAmount > 0 && (
              <div className="summary-item">
                <span>Khuyen mai ({discountCode || "PROMO"})</span>
                <strong>-{discountAmount.toLocaleString("vi-VN")} đ</strong>
              </div>
            )}
            {discountAmount > 0 && (
              <div className="summary-item">
                <span>Tong truoc giam</span>
                <strong>{originalTotal.toLocaleString("vi-VN")} đ</strong>
              </div>
            )}
            <div className="summary-total">
              <span>Tổng cộng</span>
              <strong>{totalPrice.toLocaleString("vi-VN")} đ</strong>
            </div>

            <div
              className={`deadline-notice ${isHoldExpired || isPastCutoff ? "critical" : ""}`}
            >
              <p>
                Giữ chỗ tối đa 1 giờ kể từ lúc tạo đơn.{" "}
                {holdRemainingMs !== null
                  ? `Còn lại: ${formatRemain(holdRemainingMs)}`
                  : "Chưa xác định thời gian giữ chỗ"}
              </p>
              <p>
                Thanh toán phải trước giờ cất cánh 20 phút.{" "}
                {paymentCutoffAtMs !== null
                  ? `Hạn cuối: ${formatDateTimeVi(new Date(paymentCutoffAtMs))}${cutoffRemainingMs !== null ? ` (còn ${formatRemain(cutoffRemainingMs)})` : ""}`
                  : "Không xác định được hạn cuối do thiếu giờ bay"}
              </p>
              {(isHoldExpired || isPastCutoff) && (
                <p>
                  Đơn hiện không còn đủ điều kiện thanh toán. Vui lòng quay lại
                  đặt chỗ mới.
                </p>
              )}
            </div>
          </section>

          <section className="payment-form">
            <h2>Chon phuong thuc thanh toan online</h2>
            <form onSubmit={handlePayment}>
              <div className="payment-fields">
                <label>Phuong thuc thanh toan</label>
                <div className="method-single">QR ngan hang</div>
              </div>

              <div className="payment-fields">
                <label>Ngan hang / Cong thanh toan</label>
                <select>
                  <option>VNPay / Napas</option>
                </select>

                <label>Xac nhan thanh toan</label>
                <label className="terms-check">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => {
                      setAgreedTerms(e.target.checked);
                      if (e.target.checked) setError("");
                    }}
                  />
                  <span>
                    Toi dong y dieu kien gia ve & dieu kien hoan / doi
                  </span>
                </label>
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={handleBackToBooking}
                >
                  Huy thanh toan
                </button>
                <button
                  type="submit"
                  className="btn-pay"
                >
                  {processing ? "Dang xu ly..." : "Tiep tuc thanh toan"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
