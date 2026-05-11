import { Router, Request, Response } from "express";
import os from "os";
import { prisma } from "../server";

const getLocalNetworkIp = (): string => {
  const nets = os.networkInterfaces();
  const candidates: string[] = [];

  for (const iface of Object.values(nets)) {
    for (const net of iface || []) {
      if (net.family !== "IPv4" || net.internal) continue;
      const ip = net.address;
      // Prefer real LAN ranges: 192.168.x.x, 10.x.x.x, 172.16-31.x.x
      if (/^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip)) {
        candidates.unshift(ip); // prioritise
      } else {
        candidates.push(ip);
      }
    }
  }

  return candidates[0] ?? "localhost";
};

const buildConfirmBaseUrl = (req: Request): string => {
  const host = req.get("host") || "localhost:3001";
  const isLocalhost = host.startsWith("localhost") || host.startsWith("127.");
  if (!isLocalhost) return `${req.protocol}://${host}`;
  const port = host.includes(":") ? host.split(":")[1] : "3001";
  return `http://${getLocalNetworkIp()}:${port}`;
};

const router = Router();
const PAYMENT_WINDOW_MS = 60 * 60 * 1000;
const QR_SESSION_TTL_MS = 10 * 60 * 1000;
const PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS = 20 * 60 * 1000;

const ticketBaseSelect = {
  code: true,
  passenger: true,
  price: true,
  flightDate: true,
  flightTime: true,
  departureCity: true,
  arrivalCity: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

type QrSession = {
  transactionId: number;
  ticketCode: string;
  token: string;
  expiresAt: number;
  confirmed: boolean;
  confirmedAt?: number;
  decision: "PENDING" | "APPROVED" | "REJECTED";
  rejectedAt?: number;
};

const qrSessionsByTransaction = new Map<number, QrSession>();

const randomToken = (): string => {
  const seed = `${Date.now()}-${Math.random()}-${Math.random()}`;
  return Buffer.from(seed).toString("base64url").slice(0, 20);
};

const cleanupQrSessions = () => {
  const now = Date.now();
  for (const [transactionId, session] of qrSessionsByTransaction.entries()) {
    if (session.expiresAt < now && !session.confirmed) {
      qrSessionsByTransaction.delete(transactionId);
    }
  }
};

const isExpiredUnpaidTicket = (ticket: {
  status: string;
  createdAt: Date;
}): boolean => {
  if (ticket.status === "ACTIVE") return false;
  if (ticket.status !== "HELD" && ticket.status !== "PENDING") return false;

  const now = Date.now();
  const createdAt = new Date(ticket.createdAt).getTime();
  return now - createdAt > PAYMENT_WINDOW_MS;
};

const parseTicketDepartureDateTime = (ticket: {
  flightDate: Date;
  flightTime: string;
}): Date | null => {
  const base = new Date(ticket.flightDate);
  if (Number.isNaN(base.getTime())) return null;

  const [hourRaw, minuteRaw] = String(ticket.flightTime || "").split(":");
  const hour = Number.parseInt(hourRaw, 10);
  const minute = Number.parseInt(minuteRaw, 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return null;

  base.setHours(hour, minute, 0, 0);
  return base;
};

const hasReachedPaymentCutoff = (ticket: {
  flightDate: Date;
  flightTime: string;
}): boolean => {
  const departureAt = parseTicketDepartureDateTime(ticket);
  if (!departureAt) return false;

  const cutoffAt = departureAt.getTime() - PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS;
  return Date.now() >= cutoffAt;
};

const formatDepartureDateTime = (ticket: {
  flightDate: Date;
  flightTime: string;
}): string => {
  const departureAt = parseTicketDepartureDateTime(ticket);
  if (!departureAt) return `${ticket.flightTime}`;

  const hh = String(departureAt.getHours()).padStart(2, "0");
  const mm = String(departureAt.getMinutes()).padStart(2, "0");
  const dd = String(departureAt.getDate()).padStart(2, "0");
  const month = String(departureAt.getMonth() + 1).padStart(2, "0");
  const yyyy = departureAt.getFullYear();

  return `${hh}:${mm} ${dd}/${month}/${yyyy}`;
};

const errorPage = (msg: string): string => `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Lỗi – SkyBlue</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,sans-serif;background:#fff1f2;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}.card{background:#fff;border-radius:20px;padding:32px 24px;max-width:360px;width:100%;text-align:center;box-shadow:0 8px 32px rgba(220,38,38,.12)}.icon{font-size:56px;margin-bottom:16px}h2{font-size:18px;color:#991b1b;margin-bottom:8px}p{font-size:14px;color:#64748b;line-height:1.5}</style>
</head><body><div class="card"><div class="icon">⚠️</div><h2>Không thể xử lý</h2><p>${msg}</p></div></body></html>`;

const donePage = (msg: string, success: boolean): string => `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${success ? "Xác nhận thành công" : "Đã từ chối"} – SkyBlue</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,sans-serif;background:${success ? "#f0fdf4" : "#fef2f2"};min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}.card{background:#fff;border-radius:20px;padding:32px 24px;max-width:360px;width:100%;text-align:center;box-shadow:0 8px 32px ${success ? "rgba(22,163,74,.12)" : "rgba(220,38,38,.12)"}}.icon{width:72px;height:72px;border-radius:50%;background:${success ? "#16a34a" : "#dc2626"};color:#fff;font-size:40px;display:flex;align-items:center;justify-content:center;margin:0 auto 20px;animation:pop .4s cubic-bezier(.175,.885,.32,1.275)}@keyframes pop{from{transform:scale(0);opacity:0}80%{transform:scale(1.1)}to{transform:scale(1);opacity:1}}h2{font-size:20px;font-weight:800;color:${success ? "#15803d" : "#991b1b"};margin-bottom:10px}p{font-size:14px;color:#64748b;line-height:1.6;white-space:pre-line}</style>
</head><body><div class="card"><div class="icon">${success ? "✓" : "✕"}</div><h2>${success ? "Xác nhận thành công!" : "Đã từ chối"}</h2><p>${msg}</p></div></body></html>`;

const deleteIfExpiredUnpaid = async (ticket: {
  code: string;
  status: string;
  createdAt: Date;
}) => {
  if (!isExpiredUnpaidTicket(ticket)) return false;
  await prisma.ticket.delete({
    where: { code: ticket.code },
    select: { code: true },
  });
  return true;
};

router.post("/:id/qr-session", async (req: Request, res: Response) => {
  try {
    cleanupQrSessions();

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const transactionId = parseInt(id, 10);

    if (isNaN(transactionId)) {
      return res
        .status(400)
        .json({
          error: "Khong the tao QR session: transaction ID khong hop le",
        });
    }

    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { ticket: { select: ticketBaseSelect } },
    });

    if (!transaction) {
      return res
        .status(404)
        .json({
          error: `Khong tim thay giao dich thanh toan #${transactionId}`,
        });
    }

    if (transaction.type !== "PAYMENT" && transaction.type !== "EXCHANGE_FEE") {
      return res
        .status(400)
        .json({ error: "Giao dich hien tai khong phai giao dich thanh toan" });
    }

    if (!transaction.ticket) {
      return res
        .status(404)
        .json({ error: `Khong tim thay ve ${transaction.ticketCode}` });
    }

    if (await deleteIfExpiredUnpaid(transaction.ticket)) {
      return res.status(410).json({
        error: `Khong the tao QR session: ve ${transaction.ticketCode} da qua 1 gio giu cho va bi xoa`,
      });
    }

    const token = randomToken();
    const expiresAt = Date.now() + QR_SESSION_TTL_MS;
    const session: QrSession = {
      transactionId,
      ticketCode: transaction.ticketCode,
      token,
      expiresAt,
      confirmed: false,
      decision: "PENDING",
    };

    qrSessionsByTransaction.set(transactionId, session);
    const baseUrl = buildConfirmBaseUrl(req);
    const confirmUrl = `${baseUrl}/api/payments/qr/confirm?token=${encodeURIComponent(token)}`;

    return res.status(201).json({
      success: true,
      data: {
        transactionId,
        ticketCode: transaction.ticketCode,
        token,
        confirmUrl,
        expiresAt,
        confirmed: false,
        decision: "PENDING",
      },
    });
  } catch (error) {
    console.error("Create QR session error:", error);
    return res
      .status(500)
      .json({ error: "Khong the tao ma QR xac nhan thanh toan" });
  }
});

router.get("/:id/qr-session", async (req: Request, res: Response) => {
  try {
    cleanupQrSessions();

    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const transactionId = parseInt(id, 10);

    if (isNaN(transactionId)) {
      return res
        .status(400)
        .json({
          error: "Khong the lay QR session: transaction ID khong hop le",
        });
    }

    const session = qrSessionsByTransaction.get(transactionId);
    if (!session) {
      return res
        .status(404)
        .json({
          error: `Khong tim thay QR session cho giao dich #${transactionId}`,
        });
    }

    const now = Date.now();
    const expired = now > session.expiresAt;
    return res.json({
      success: true,
      data: {
        transactionId: session.transactionId,
        ticketCode: session.ticketCode,
        expiresAt: session.expiresAt,
        confirmed: session.confirmed,
        confirmedAt: session.confirmedAt || null,
        decision: session.decision,
        rejectedAt: session.rejectedAt || null,
        expired,
      },
    });
  } catch (error) {
    console.error("Get QR session error:", error);
    return res
      .status(500)
      .json({ error: "Khong the lay trang thai xac nhan QR" });
  }
});

router.get("/qr/confirm", async (req: Request, res: Response) => {
  try {
    cleanupQrSessions();

    const tokenRaw = req.query.token;
    const token = typeof tokenRaw === "string" ? tokenRaw.trim() : "";
    if (!token) {
      return res.status(400).send(errorPage("Thiếu mã xác nhận QR"));
    }

    let found: QrSession | null = null;
    for (const session of qrSessionsByTransaction.values()) {
      if (session.token === token) {
        found = session;
        break;
      }
    }

    if (!found) {
      return res.status(404).send(errorPage("Mã QR không hợp lệ hoặc đã hết hạn"));
    }

    if (Date.now() > found.expiresAt) {
      qrSessionsByTransaction.delete(found.transactionId);
      return res.status(410).send(errorPage("Mã QR đã hết hạn, vui lòng quét lại"));
    }

    if (found.decision !== "PENDING") {
      const msg = found.decision === "APPROVED" ? "Giao dịch này đã được xác nhận thành công." : "Giao dịch này đã bị từ chối.";
      return res.status(200).send(donePage(msg, found.decision === "APPROVED"));
    }

    const transaction = await prisma.transaction.findUnique({
      where: { id: found.transactionId },
      include: { ticket: { select: ticketBaseSelect } },
    });

    const amount = transaction?.amount ?? 0;
    const ticket = transaction?.ticket;
    const passenger = ticket?.passenger ?? "---";
    const route = ticket ? `${ticket.departureCity} → ${ticket.arrivalCity}` : "---";
    const flightTime = ticket?.flightTime ?? "---";
    const flightDateStr = ticket?.flightDate ? new Date(ticket.flightDate).toLocaleDateString("vi-VN") : "---";

    return res.status(200).send(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Xác nhận thanh toán – SkyBlue</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#eef2ff;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}
    .card{background:#fff;border-radius:20px;padding:28px 24px;max-width:400px;width:100%;box-shadow:0 8px 32px rgba(42,102,184,.15)}
    .logo{text-align:center;margin-bottom:20px}
    .logo-text{font-size:24px;font-weight:800;color:#2a66b8;letter-spacing:-0.5px}
    .logo-sub{font-size:11px;color:#94a3b8;margin-top:2px}
    h2{font-size:16px;font-weight:700;color:#1e293b;text-align:center;margin-bottom:4px}
    .subtitle{font-size:12px;color:#94a3b8;text-align:center;margin-bottom:20px}
    .amount-block{background:#f0f7ff;border-radius:12px;padding:16px;text-align:center;margin-bottom:20px}
    .amount-label{font-size:12px;color:#64748b;margin-bottom:4px}
    .amount-value{font-size:32px;font-weight:800;color:#2a66b8}
    .info-list{border:1px solid #f1f5f9;border-radius:12px;overflow:hidden;margin-bottom:20px}
    .info-row{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #f1f5f9;font-size:13px}
    .info-row:last-child{border-bottom:none}
    .info-label{color:#64748b}
    .info-value{font-weight:600;color:#1e293b;text-align:right;max-width:60%}
    .actions{display:flex;flex-direction:column;gap:10px}
    .btn-approve{width:100%;padding:16px;background:#2a66b8;color:#fff;border:none;border-radius:12px;font-size:16px;font-weight:700;cursor:pointer;transition:background .15s}
    .btn-approve:active{background:#1f4f95}
    .btn-reject{width:100%;padding:16px;background:#f8fafc;color:#64748b;border:1px solid #e2e8f0;border-radius:12px;font-size:14px;font-weight:600;cursor:pointer}
    .notice{font-size:11px;color:#94a3b8;text-align:center;margin-top:14px;line-height:1.5}
  </style>
</head>
<body>
<div class="card">
  <div class="logo">
    <div class="logo-text">✈ SkyBlue</div>
    <div class="logo-sub">Thanh toán vé máy bay trực tuyến</div>
  </div>
  <h2>Xác nhận thanh toán</h2>
  <div class="subtitle">Kiểm tra thông tin và xác nhận để hoàn tất</div>

  <div class="amount-block">
    <div class="amount-label">Số tiền cần thanh toán</div>
    <div class="amount-value">${amount.toLocaleString("vi-VN")} ₫</div>
  </div>

  <div class="info-list">
    <div class="info-row"><span class="info-label">Hành khách</span><span class="info-value">${passenger}</span></div>
    <div class="info-row"><span class="info-label">Hành trình</span><span class="info-value">${route}</span></div>
    <div class="info-row"><span class="info-label">Ngày bay</span><span class="info-value">${flightDateStr} ${flightTime}</span></div>
    <div class="info-row"><span class="info-label">Mã vé</span><span class="info-value">${found.ticketCode}</span></div>
    <div class="info-row"><span class="info-label">Mã giao dịch</span><span class="info-value">#${found.transactionId}</span></div>
  </div>

  <div class="actions">
    <form method="POST" action="/api/payments/qr/decision">
      <input type="hidden" name="token" value="${encodeURIComponent(token)}"/>
      <input type="hidden" name="action" value="approve"/>
      <button class="btn-approve" type="submit">✓ Xác nhận thanh toán</button>
    </form>
    <form method="POST" action="/api/payments/qr/decision">
      <input type="hidden" name="token" value="${encodeURIComponent(token)}"/>
      <input type="hidden" name="action" value="reject"/>
      <button class="btn-reject" type="submit">Từ chối</button>
    </form>
  </div>
  <p class="notice">Chỉ xác nhận nếu bạn đang thực hiện giao dịch này.<br/>SkyBlue không yêu cầu mật khẩu hay OTP ngân hàng.</p>
</div>
</body>
</html>`);
  } catch (error) {
    console.error("QR confirm error:", error);
    return res.status(500).send(errorPage("Lỗi hệ thống, vui lòng thử lại"));
  }
});

router.post("/qr/decision", (req: Request, res: Response) => {
  try {
    cleanupQrSessions();

    const tokenRaw = req.body?.token;
    const actionRaw = req.body?.action;
    const token =
      typeof tokenRaw === "string" ? decodeURIComponent(tokenRaw).trim() : "";
    const action =
      typeof actionRaw === "string" ? actionRaw.trim().toLowerCase() : "";

    if (!token || (action !== "approve" && action !== "reject")) {
      return res.status(400).send(errorPage("Dữ liệu xác nhận không hợp lệ"));
    }

    let found: QrSession | null = null;
    for (const session of qrSessionsByTransaction.values()) {
      if (session.token === token) {
        found = session;
        break;
      }
    }

    if (!found) {
      return res.status(404).send(errorPage("Mã QR không hợp lệ hoặc đã hết hạn"));
    }

    if (Date.now() > found.expiresAt) {
      qrSessionsByTransaction.delete(found.transactionId);
      return res.status(410).send(errorPage("Mã QR đã hết hạn"));
    }

    if (action === "approve") {
      found.confirmed = true;
      found.confirmedAt = Date.now();
      found.decision = "APPROVED";
      found.rejectedAt = undefined;
      qrSessionsByTransaction.set(found.transactionId, found);
      return res.status(200).send(donePage("Bạn đã xác nhận thanh toán thành công!\nMàn hình máy tính sẽ tự động cập nhật.", true));
    }

    found.confirmed = false;
    found.confirmedAt = undefined;
    found.decision = "REJECTED";
    found.rejectedAt = Date.now();
    qrSessionsByTransaction.set(found.transactionId, found);
    return res.status(200).send(donePage("Bạn đã từ chối giao dịch này.\nGiao dịch sẽ không được hoàn tất.", false));
  } catch (error) {
    console.error("QR decision error:", error);
    return res.status(500).send(errorPage("Lỗi hệ thống, vui lòng thử lại"));
  }
});

// POST /api/payments/extra-fee - for exchange fee payment (no ticket.price validation)
router.post("/extra-fee", async (req: Request, res: Response) => {
  try {
    const { ticketCode, amount, description } = req.body;
    if (!ticketCode || !amount) {
      return res.status(400).json({ error: "Thiếu thông tin: ticketCode và amount" });
    }
    const normalizedAmount = Number(amount);
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({ error: "Số tiền không hợp lệ" });
    }
    const ticket = await prisma.ticket.findUnique({
      where: { code: String(ticketCode) },
      select: ticketBaseSelect,
    });
    if (!ticket) {
      return res.status(404).json({ error: `Không tìm thấy vé ${ticketCode}` });
    }
    const transaction = await prisma.transaction.create({
      data: {
        ticketCode: String(ticketCode),
        type: "EXCHANGE_FEE",
        amount: normalizedAmount,
        fee: Math.round(normalizedAmount * 0.02),
        status: "PENDING",
        description: String(description || "Phí chênh lệch đổi vé"),
      },
    });
    return res.status(201).json({ success: true, data: transaction });
  } catch (error) {
    console.error("Create extra fee error:", error);
    return res.status(500).json({ error: "Không thể tạo giao dịch phí chênh lệch" });
  }
});

// Create payment transaction
router.post("/", async (req: Request, res: Response) => {
  try {
    const { ticketCode, amount, method, status } = req.body;

    if (!ticketCode || !amount || !method) {
      return res.status(400).json({
        error:
          "Khong the thanh toan: thieu thong tin bat buoc (ticketCode, amount, method)",
      });
    }

    const normalizedAmount = Number(amount);
    if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({
        error: "Khong the thanh toan: so tien thanh toan khong hop le",
      });
    }

    const ticket = await prisma.ticket.findUnique({
      where: { code: ticketCode },
      select: ticketBaseSelect,
    });
    if (!ticket) {
      return res
        .status(404)
        .json({
          error: `Khong the thanh toan: khong tim thay ve ${ticketCode}`,
        });
    }

    if (await deleteIfExpiredUnpaid(ticket)) {
      return res.status(410).json({
        error: `Khong the thanh toan: ve ${ticketCode} da qua 1 gio giu cho va bi xoa`,
      });
    }

    if (ticket.status === "ACTIVE") {
      return res
        .status(409)
        .json({
          error: `Khong the thanh toan: ve ${ticketCode} da thanh toan truoc do`,
        });
    }

    if (ticket.status === "REFUNDED" || ticket.status === "EXCHANGED") {
      return res.status(409).json({
        error: `Khong the thanh toan: ve ${ticketCode} dang o trang thai ${ticket.status}, khong cho phep thanh toan`,
      });
    }

    if (ticket.status !== "HELD" && ticket.status !== "PENDING") {
      return res.status(400).json({
        error: `Khong the thanh toan: trang thai ve hien tai la ${ticket.status}, yeu cau HELD/PENDING`,
      });
    }

    if (hasReachedPaymentCutoff(ticket)) {
      return res.status(409).json({
        error: `Khong the thanh toan: da qua han thanh toan (truoc gio cat canh 20 phut). Gio bay: ${formatDepartureDateTime(ticket)}`,
      });
    }

    if (Math.round(ticket.price) !== Math.round(normalizedAmount)) {
      return res.status(400).json({
        error: `Khong the thanh toan: so tien khong khop (yeu cau ${ticket.price}, nhan ${normalizedAmount})`,
      });
    }

    const completedPayment = await prisma.transaction.findFirst({
      where: {
        ticketCode,
        type: "PAYMENT",
        status: "COMPLETED",
      },
      orderBy: { createdAt: "desc" },
    });

    if (completedPayment) {
      return res.status(409).json({
        error: `Khong the thanh toan: ve ${ticketCode} da co giao dich thanh cong (#${completedPayment.id})`,
      });
    }

    const pendingPayment = await prisma.transaction.findFirst({
      where: {
        ticketCode,
        type: "PAYMENT",
        status: "PENDING",
      },
      orderBy: { createdAt: "desc" },
    });

    if (pendingPayment) {
      return res.status(200).json({
        success: true,
        message: `Reused existing pending payment #${pendingPayment.id}`,
        data: pendingPayment,
        reused: true,
      });
    }

    const transaction = await prisma.transaction.create({
      data: {
        ticketCode,
        type: "PAYMENT",
        amount: normalizedAmount,
        fee: Math.round(normalizedAmount * 0.02),
        status: status || "PENDING",
        description: `Payment via ${method}`,
      },
    });

    res.status(201).json({
      success: true,
      message: "Payment created",
      data: transaction,
    });
  } catch (error) {
    console.error("Create payment error:", error);
    res.status(500).json({ error: "Failed to create payment" });
  }
});

// Get payment by ID
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const transactionId = parseInt(id, 10);

    if (isNaN(transactionId)) {
      return res.status(400).json({ error: "Invalid transaction ID" });
    }

    const transaction = await prisma.transaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      return res.status(404).json({ error: "Payment not found" });
    }

    res.json({
      success: true,
      data: transaction,
    });
  } catch (error) {
    console.error("Get payment error:", error);
    res.status(500).json({ error: "Failed to fetch payment" });
  }
});

// Update payment status
router.patch("/:id", async (req: Request, res: Response) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { status } = req.body;
    const transactionId = parseInt(id, 10);

    if (isNaN(transactionId)) {
      return res
        .status(400)
        .json({
          error: "Khong the cap nhat thanh toan: transaction ID khong hop le",
        });
    }

    if (!status) {
      return res
        .status(400)
        .json({ error: "Khong the cap nhat thanh toan: thieu status" });
    }

    const allowedStatuses = new Set(["PENDING", "COMPLETED", "FAILED"]);
    if (!allowedStatuses.has(String(status))) {
      return res.status(400).json({
        error: `Khong the cap nhat thanh toan: status ${status} khong duoc ho tro`,
      });
    }

    const existing = await prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { ticket: { select: ticketBaseSelect } },
    });

    if (!existing) {
      return res
        .status(404)
        .json({
          error: `Khong tim thay giao dich thanh toan #${transactionId}`,
        });
    }

    if (!existing.ticket) {
      return res
        .status(404)
        .json({ error: `Khong tim thay ve ${existing.ticketCode}` });
    }

    if (await deleteIfExpiredUnpaid(existing.ticket)) {
      return res.status(410).json({
        error: `Khong the cap nhat thanh toan: ve ${existing.ticketCode} da qua 1 gio giu cho va bi xoa`,
      });
    }

    if (existing.status === "COMPLETED" && status !== "COMPLETED") {
      return res.status(409).json({
        error: `Khong the cap nhat thanh toan: giao dich #${transactionId} da hoan tat truoc do`,
      });
    }

    if (existing.status === "COMPLETED" && status === "COMPLETED") {
      // Idempotent completion: keep ticket ACTIVE even if previous flow was interrupted.
      await prisma.ticket.update({
        where: { code: existing.ticketCode },
        data: { status: "ACTIVE" },
        select: { code: true, status: true },
      });

      return res.json({
        success: true,
        message: "Payment already completed",
        data: existing,
      });
    }

    if (status === "COMPLETED" && existing.type !== "EXCHANGE_FEE" && hasReachedPaymentCutoff(existing.ticket)) {
      return res.status(409).json({
        error: `Khong the hoan tat thanh toan: da qua han thanh toan (truoc gio cat canh 20 phut). Gio bay: ${formatDepartureDateTime(existing.ticket)}`,
      });
    }

    const transaction = await prisma.transaction.update({
      where: { id: transactionId },
      data: { status },
    });

    if (status === "COMPLETED" && existing.type !== "EXCHANGE_FEE") {
      await prisma.ticket.update({
        where: { code: transaction.ticketCode },
        data: { status: "ACTIVE" },
        select: { code: true, status: true },
      });
    }

    if (status === "FAILED") {
      await prisma.ticket.update({
        where: { code: transaction.ticketCode },
        data: { status: "HELD" },
        select: { code: true, status: true },
      });
    }

    res.json({
      success: true,
      message: "Payment updated",
      data: transaction,
    });
  } catch (error) {
    console.error("Update payment error:", error);
    res.status(500).json({ error: "Failed to update payment" });
  }
});

export default router;
