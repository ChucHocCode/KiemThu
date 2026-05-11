"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const server_1 = require("../server");
const router = (0, express_1.Router)();
const PAYMENT_WINDOW_MS = 60 * 60 * 1000;
const QR_SESSION_TTL_MS = 5 * 60 * 1000;
const PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS = 20 * 60 * 1000;
const qrSessionsByTransaction = new Map();
const randomToken = () => {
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
const isExpiredUnpaidTicket = (ticket) => {
    if (ticket.status === "ACTIVE")
        return false;
    if (ticket.status !== "HELD" && ticket.status !== "PENDING")
        return false;
    const now = Date.now();
    const createdAt = new Date(ticket.createdAt).getTime();
    return now - createdAt > PAYMENT_WINDOW_MS;
};
const parseTicketDepartureDateTime = (ticket) => {
    const base = new Date(ticket.flightDate);
    if (Number.isNaN(base.getTime()))
        return null;
    const [hourRaw, minuteRaw] = String(ticket.flightTime || "").split(":");
    const hour = Number.parseInt(hourRaw, 10);
    const minute = Number.parseInt(minuteRaw, 10);
    if (Number.isNaN(hour) || Number.isNaN(minute))
        return null;
    base.setHours(hour, minute, 0, 0);
    return base;
};
const hasReachedPaymentCutoff = (ticket) => {
    const departureAt = parseTicketDepartureDateTime(ticket);
    if (!departureAt)
        return false;
    const cutoffAt = departureAt.getTime() - PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS;
    return Date.now() >= cutoffAt;
};
const formatDepartureDateTime = (ticket) => {
    const departureAt = parseTicketDepartureDateTime(ticket);
    if (!departureAt)
        return `${ticket.flightTime}`;
    const hh = String(departureAt.getHours()).padStart(2, "0");
    const mm = String(departureAt.getMinutes()).padStart(2, "0");
    const dd = String(departureAt.getDate()).padStart(2, "0");
    const month = String(departureAt.getMonth() + 1).padStart(2, "0");
    const yyyy = departureAt.getFullYear();
    return `${hh}:${mm} ${dd}/${month}/${yyyy}`;
};
const deleteIfExpiredUnpaid = async (ticket) => {
    if (!isExpiredUnpaidTicket(ticket))
        return false;
    await server_1.prisma.ticket.delete({ where: { code: ticket.code } });
    return true;
};
router.post("/:id/qr-session", async (req, res) => {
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
        const transaction = await server_1.prisma.transaction.findUnique({
            where: { id: transactionId },
            include: { ticket: true },
        });
        if (!transaction) {
            return res
                .status(404)
                .json({
                error: `Khong tim thay giao dich thanh toan #${transactionId}`,
            });
        }
        if (transaction.type !== "PAYMENT") {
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
        const session = {
            transactionId,
            ticketCode: transaction.ticketCode,
            token,
            expiresAt,
            confirmed: false,
            decision: "PENDING",
        };
        qrSessionsByTransaction.set(transactionId, session);
        const baseUrl = `${req.protocol}://${req.get("host")}`;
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
    }
    catch (error) {
        console.error("Create QR session error:", error);
        return res
            .status(500)
            .json({ error: "Khong the tao ma QR xac nhan thanh toan" });
    }
});
router.get("/:id/qr-session", async (req, res) => {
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
    }
    catch (error) {
        console.error("Get QR session error:", error);
        return res
            .status(500)
            .json({ error: "Khong the lay trang thai xac nhan QR" });
    }
});
router.get("/qr/confirm", (req, res) => {
    try {
        cleanupQrSessions();
        const tokenRaw = req.query.token;
        const token = typeof tokenRaw === "string" ? tokenRaw.trim() : "";
        if (!token) {
            return res.status(400).send("<h2>Xac nhan that bai: thieu token QR</h2>");
        }
        let found = null;
        for (const session of qrSessionsByTransaction.values()) {
            if (session.token === token) {
                found = session;
                break;
            }
        }
        if (!found) {
            return res
                .status(404)
                .send("<h2>Xac nhan that bai: QR khong hop le hoac da het han</h2>");
        }
        if (Date.now() > found.expiresAt) {
            qrSessionsByTransaction.delete(found.transactionId);
            return res.status(410).send("<h2>Xac nhan that bai: QR da het han</h2>");
        }
        return res.status(200).send(`
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Xac nhan thanh toan QR</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; line-height: 1.5; }
            .wrap { max-width: 520px; margin: 0 auto; border: 1px solid #d9e0ea; border-radius: 10px; padding: 16px; }
            .actions { display: flex; gap: 10px; margin-top: 16px; }
            button { height: 40px; border-radius: 8px; border: 0; padding: 0 16px; font-weight: 700; cursor: pointer; }
            .approve { background: #2a66b8; color: #fff; }
            .reject { background: #efefef; color: #2b2b2b; border: 1px solid #d0d7e2; }
          </style>
        </head>
        <body>
          <div class="wrap">
            <h2>Xac nhan thanh toan</h2>
            <p>Ban dang xac nhan giao dich #${found.transactionId} cho ve ${found.ticketCode}.</p>
            <p>Neu dong y, nhan "Dong y thanh toan". Neu khong, nhan "Tu choi".</p>
            <div class="actions">
              <form method="POST" action="/api/payments/qr/decision">
                <input type="hidden" name="token" value="${encodeURIComponent(token)}" />
                <input type="hidden" name="action" value="approve" />
                <button class="approve" type="submit">Dong y thanh toan</button>
              </form>
              <form method="POST" action="/api/payments/qr/decision">
                <input type="hidden" name="token" value="${encodeURIComponent(token)}" />
                <input type="hidden" name="action" value="reject" />
                <button class="reject" type="submit">Tu choi</button>
              </form>
            </div>
          </div>
        </body>
      </html>
    `);
    }
    catch (error) {
        console.error("QR confirm error:", error);
        return res.status(500).send("<h2>Xac nhan that bai: loi he thong</h2>");
    }
});
router.post("/qr/decision", (req, res) => {
    try {
        cleanupQrSessions();
        const tokenRaw = req.body?.token;
        const actionRaw = req.body?.action;
        const token = typeof tokenRaw === "string" ? decodeURIComponent(tokenRaw).trim() : "";
        const action = typeof actionRaw === "string" ? actionRaw.trim().toLowerCase() : "";
        if (!token || (action !== "approve" && action !== "reject")) {
            return res
                .status(400)
                .send("<h2>Xu ly that bai: du lieu xac nhan khong hop le</h2>");
        }
        let found = null;
        for (const session of qrSessionsByTransaction.values()) {
            if (session.token === token) {
                found = session;
                break;
            }
        }
        if (!found) {
            return res
                .status(404)
                .send("<h2>Xu ly that bai: QR khong hop le hoac da het han</h2>");
        }
        if (Date.now() > found.expiresAt) {
            qrSessionsByTransaction.delete(found.transactionId);
            return res.status(410).send("<h2>Xu ly that bai: QR da het han</h2>");
        }
        if (action === "approve") {
            found.confirmed = true;
            found.confirmedAt = Date.now();
            found.decision = "APPROVED";
            found.rejectedAt = undefined;
            qrSessionsByTransaction.set(found.transactionId, found);
            return res
                .status(200)
                .send("<h2>Ban da dong y thanh toan</h2><p>Quay lai trang thanh toan tren may tinh de hoan tat.</p>");
        }
        found.confirmed = false;
        found.confirmedAt = undefined;
        found.decision = "REJECTED";
        found.rejectedAt = Date.now();
        qrSessionsByTransaction.set(found.transactionId, found);
        return res
            .status(200)
            .send("<h2>Ban da tu choi thanh toan</h2><p>Giao dich se khong duoc hoan tat.</p>");
    }
    catch (error) {
        console.error("QR decision error:", error);
        return res.status(500).send("<h2>Xu ly that bai: loi he thong</h2>");
    }
});
// Create payment transaction
router.post("/", async (req, res) => {
    try {
        const { ticketCode, amount, method, status } = req.body;
        if (!ticketCode || !amount || !method) {
            return res.status(400).json({
                error: "Khong the thanh toan: thieu thong tin bat buoc (ticketCode, amount, method)",
            });
        }
        const normalizedAmount = Number(amount);
        if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0) {
            return res.status(400).json({
                error: "Khong the thanh toan: so tien thanh toan khong hop le",
            });
        }
        const ticket = await server_1.prisma.ticket.findUnique({
            where: { code: ticketCode },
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
        const completedPayment = await server_1.prisma.transaction.findFirst({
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
        const pendingPayment = await server_1.prisma.transaction.findFirst({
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
        const transaction = await server_1.prisma.transaction.create({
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
    }
    catch (error) {
        console.error("Create payment error:", error);
        res.status(500).json({ error: "Failed to create payment" });
    }
});
// Get payment by ID
router.get("/:id", async (req, res) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const transactionId = parseInt(id, 10);
        if (isNaN(transactionId)) {
            return res.status(400).json({ error: "Invalid transaction ID" });
        }
        const transaction = await server_1.prisma.transaction.findUnique({
            where: { id: transactionId },
        });
        if (!transaction) {
            return res.status(404).json({ error: "Payment not found" });
        }
        res.json({
            success: true,
            data: transaction,
        });
    }
    catch (error) {
        console.error("Get payment error:", error);
        res.status(500).json({ error: "Failed to fetch payment" });
    }
});
// Update payment status
router.patch("/:id", async (req, res) => {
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
        const existing = await server_1.prisma.transaction.findUnique({
            where: { id: transactionId },
            include: { ticket: true },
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
        const transaction = await server_1.prisma.transaction.update({
            where: { id: transactionId },
            data: { status },
        });
        if (status === "COMPLETED") {
            if (hasReachedPaymentCutoff(existing.ticket)) {
                return res.status(409).json({
                    error: `Khong the hoan tat thanh toan: da qua han thanh toan (truoc gio cat canh 20 phut). Gio bay: ${formatDepartureDateTime(existing.ticket)}`,
                });
            }
            await server_1.prisma.ticket.update({
                where: { code: transaction.ticketCode },
                data: { status: "ACTIVE" },
            });
        }
        if (status === "FAILED") {
            await server_1.prisma.ticket.update({
                where: { code: transaction.ticketCode },
                data: { status: "HELD" },
            });
        }
        res.json({
            success: true,
            message: "Payment updated",
            data: transaction,
        });
    }
    catch (error) {
        console.error("Update payment error:", error);
        res.status(500).json({ error: "Failed to update payment" });
    }
});
exports.default = router;
//# sourceMappingURL=payment.routes.js.map