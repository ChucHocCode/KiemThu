"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const server_1 = require("../server");
const router = (0, express_1.Router)();
// GET /api/transactions/:id - Tra cứu giao dịch
router.get('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const transaction = await server_1.prisma.transaction.findUnique({
            where: { id: parseInt(id) },
        });
        if (!transaction) {
            return res.status(404).json({ error: 'Transaction not found' });
        }
        res.json({
            success: true,
            data: transaction,
        });
    }
    catch (error) {
        console.error('Get transaction error:', error);
        res.status(500).json({ error: 'Failed to fetch transaction' });
    }
});
// GET /api/transactions/ticket/:code - Lấy tất cả giao dịch của vé
router.get('/ticket/:code', async (req, res) => {
    try {
        const { code } = req.params;
        const transactions = await server_1.prisma.transaction.findMany({
            where: { ticketCode: code },
            orderBy: { createdAt: 'desc' },
        });
        res.json({
            success: true,
            data: transactions,
        });
    }
    catch (error) {
        console.error('Get ticket transactions error:', error);
        res.status(500).json({ error: 'Failed to fetch transactions' });
    }
});
exports.default = router;
//# sourceMappingURL=transaction.routes.js.map