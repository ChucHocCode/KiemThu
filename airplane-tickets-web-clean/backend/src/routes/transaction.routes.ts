import { Router, Request, Response } from 'express';
import { prisma } from '../server';

const router = Router();

// GET /api/transactions/:id - Tra cứu giao dịch
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params as { id: string };

    const transaction = await prisma.transaction.findUnique({
      where: { id: parseInt(id) },
    });

    if (!transaction) {
      return res.status(404).json({ error: 'Transaction not found' });
    }

    res.json({
      success: true,
      data: transaction,
    });
  } catch (error) {
    console.error('Get transaction error:', error);
    res.status(500).json({ error: 'Failed to fetch transaction' });
  }
});

// GET /api/transactions/ticket/:code - Lấy tất cả giao dịch của vé
router.get('/ticket/:code', async (req: Request, res: Response) => {
  try {
    const { code } = req.params as { code: string };

    const transactions = await prisma.transaction.findMany({
      where: { ticketCode: code },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      success: true,
      data: transactions,
    });
  } catch (error) {
    console.error('Get ticket transactions error:', error);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

export default router;
