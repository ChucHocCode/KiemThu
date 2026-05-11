import { Router, Request, Response } from 'express';
import { prisma } from '../server';

const router = Router();
const PAYMENT_WINDOW_MS = 60 * 60 * 1000;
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

const getPaymentExpiryCutoff = (): Date => {
  return new Date(Date.now() - PAYMENT_WINDOW_MS);
};

const purgeExpiredUnpaidTickets = async (): Promise<void> => {
  await prisma.ticket.deleteMany({
    where: {
      status: { in: ['HELD', 'PENDING'] },
      createdAt: { lte: getPaymentExpiryCutoff() },
    },
  });
};

type PassengerType = 'adult' | 'child' | 'infant';

const PASSENGER_WEIGHT: Record<PassengerType, number> = {
  adult: 1,
  child: 0.75,
  infant: 0.1,
};

const CABIN_MULTIPLIER: Record<'economy' | 'business' | 'first', number> = {
  economy: 1,
  business: 1.5,
  first: 2,
};

const normalizePassengerType = (value: unknown): PassengerType => {
  if (value === 'child' || value === 'infant') return value;
  return 'adult';
};

const normalizePassengerName = (value: unknown, fallback: string): string => {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return fallback;
};

const buildPassengerKey = (name: string, type: PassengerType): string => {
  return `${name.toLowerCase()}::${type}`;
};

const encodePassengerSelection = (selection: Array<{ name: string; type: PassengerType }>): string => {
  const normalized = selection.map((item) => `${item.name}|${item.type}`);
  return Buffer.from(JSON.stringify(normalized), 'utf8').toString('base64');
};

const decodePassengerSelection = (encoded: string): string[] => {
  try {
    const raw = Buffer.from(encoded, 'base64').toString('utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
};

const extractProcessedPassengerKeys = (description: string | null | undefined): Set<string> => {
  const keys = new Set<string>();
  if (!description) return keys;

  const marker = 'PAX_B64=';
  const start = description.indexOf(marker);
  if (start < 0) return keys;

  const afterMarker = description.slice(start + marker.length);
  const encoded = afterMarker.split(' | ')[0]?.trim();
  if (!encoded) return keys;

  for (const item of decodePassengerSelection(encoded)) {
    const [rawName, rawType] = item.split('|');
    const name = normalizePassengerName(rawName, 'Hanh khach');
    const type = normalizePassengerType(rawType);
    keys.add(buildPassengerKey(name, type));
  }

  return keys;
};

const mergeProcessedPassengerKeys = (transactions: Array<{ description: string | null }>): Set<string> => {
  const all = new Set<string>();
  for (const tx of transactions) {
    const partial = extractProcessedPassengerKeys(tx.description);
    partial.forEach((key) => all.add(key));
  }
  return all;
};

const resolvePassengerTypes = (value: unknown): PassengerType[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => normalizePassengerType(item));
};

const getWeightTotal = (types: PassengerType[]): number => {
  const total = types.reduce((sum, type) => sum + PASSENGER_WEIGHT[type], 0);
  return total > 0 ? total : 0;
};

const resolvePassengerSelection = (
  passengerNames: unknown,
  passengerTypes: unknown,
  fallbackName: string,
): Array<{ name: string; type: PassengerType; key: string }> => {
  const names = Array.isArray(passengerNames) ? passengerNames : [];
  const types = Array.isArray(passengerTypes) ? passengerTypes : [];

  const maxLen = Math.max(names.length, types.length, 1);
  const resolved = new Map<string, { name: string; type: PassengerType; key: string }>();

  for (let i = 0; i < maxLen; i++) {
    const fallback = maxLen === 1 ? fallbackName : `${fallbackName} ${i + 1}`;
    const name = normalizePassengerName(names[i], fallback);
    const type = normalizePassengerType(types[i]);
    const key = buildPassengerKey(name, type);
    if (!resolved.has(key)) {
      resolved.set(key, { name, type, key });
    }
  }

  return Array.from(resolved.values());
};

const parseFlightDateTime = (flightDate: Date, flightTime: string): Date => {
  const dt = new Date(flightDate);
  const [hourRaw, minuteRaw] = String(flightTime).split(':');
  const hour = Number.parseInt(hourRaw, 10);
  const minute = Number.parseInt(minuteRaw, 10);

  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    dt.setHours(23, 59, 59, 999);
    return dt;
  }

  dt.setHours(hour, minute, 0, 0);
  return dt;
};

const formatFlightDateTime = (flightDate: Date, flightTime: string): string => {
  const dt = parseFlightDateTime(flightDate, flightTime);
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const yyyy = dt.getFullYear();

  return `${hh}:${mm} ngày ${dd}/${month}/${yyyy}`;
};

const isUniqueTicketCodeError = (error: unknown): boolean => {
  if (!error) return false;
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String((error as { message: unknown }).message)
    : String(error);

  return /unique|duplicate|constraint/i.test(message) && /code/i.test(message);
};

const generateTicketCode = (): string => {
  const random = Math.floor(100000 + Math.random() * 900000);
  return `TK${random}`;
};

// GET /api/tickets - List tickets (optional search by code)
router.get('/', async (req: Request, res: Response) => {
  try {
    await purgeExpiredUnpaidTickets();

    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';

    const tickets = await prisma.ticket.findMany({
      where: code
        ? {
            code: {
              contains: code,
            },
          }
        : undefined,
      select: ticketBaseSelect,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({
      success: true,
      data: tickets,
    });
  } catch (error) {
    console.error('List tickets error:', error);
    res.status(500).json({ error: 'Failed to list tickets' });
  }
});

// POST /api/tickets - Create ticket for booking hold
router.post('/', async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const contactInfo = typeof body.contactInfo === 'object' && body.contactInfo ? body.contactInfo : {};

    const passenger = body.passenger || body.passengerName || body.name || contactInfo.name;
    const email = body.email || contactInfo.email;
    const phone = body.phone || contactInfo.phone;
    const dob = body.dob || contactInfo.dob;
    const passport = body.passport || body.cccd || contactInfo.passport || contactInfo.cccd;
    const price = body.price ?? body.amount ?? body.finalTotal ?? body.total;
    const flightDate = body.flightDate || body.departureDate || body.departDate || body.date;
    const flightTime = body.flightTime || body.departTime || body.time;
    const departureCity = body.departureCity || body.from;
    const arrivalCity = body.arrivalCity || body.to;
    const status = body.status;

    if (!passenger || !price || !flightDate || !flightTime || !departureCity || !arrivalCity) {
      return res.status(400).json({ error: 'Missing required ticket fields' });
    }

    await purgeExpiredUnpaidTickets();

    const normalizedPassenger = String(passenger).trim();
    const normalizedFlightTime = String(flightTime).trim();
    const normalizedDepartureCity = String(departureCity).trim();
    const normalizedArrivalCity = String(arrivalCity).trim();
    const normalizedPrice = Number(price);

    if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
      return res.status(400).json({ error: 'Gia ve khong hop le' });
    }

    const normalizedDob = dob ? new Date(dob) : null;
    if (normalizedDob && Number.isNaN(normalizedDob.getTime())) {
      return res.status(400).json({ error: 'Ngay sinh khong hop le' });
    }

    if (normalizedDob) {
      const dobCheck = new Date(normalizedDob);
      dobCheck.setHours(0, 0, 0, 0);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (dobCheck.getTime() > today.getTime()) {
        return res.status(400).json({ error: 'Ngay sinh khong duoc lon hon ngay hien tai' });
      }
    }

    const flightDateObj = new Date(flightDate);
    if (Number.isNaN(flightDateObj.getTime())) {
      return res.status(400).json({ error: 'Ngay bay khong hop le' });
    }

    const normalizedDepartureAt = parseFlightDateTime(flightDateObj, normalizedFlightTime);
    if (normalizedDepartureAt.getTime() - Date.now() <= PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS) {
      return res.status(400).json({
        error: 'Da qua han thanh toan (can thanh toan truoc gio bay 20 phut).',
      });
    }

    const requestFlightDate = new Date(flightDateObj);
    requestFlightDate.setHours(0, 0, 0, 0);

    // Nếu khách đã có chuyến cùng hành trình và chưa bay thì chặn đặt trùng.
    const now = new Date();
    const recentRangeStart = new Date();
    recentRangeStart.setFullYear(recentRangeStart.getFullYear() - 2);

    const existingTickets = await prisma.ticket.findMany({
      where: {
        passenger: normalizedPassenger,
        departureCity: normalizedDepartureCity,
        arrivalCity: normalizedArrivalCity,
        status: { in: ['ACTIVE'] },
        createdAt: { gte: recentRangeStart },
      },
      select: ticketBaseSelect,
      orderBy: { createdAt: 'desc' },
    });

    const upcomingDuplicate = existingTickets.find((item) => {
      const itemFlightDateTime = parseFlightDateTime(item.flightDate, item.flightTime);
      const itemFlightDate = new Date(item.flightDate);
      itemFlightDate.setHours(0, 0, 0, 0);
      const isSameFlightDate = itemFlightDate.getTime() === requestFlightDate.getTime();
      const isSameFlightTime = String(item.flightTime).trim() === normalizedFlightTime;

      return isSameFlightDate && isSameFlightTime && itemFlightDateTime.getTime() > now.getTime();
    });

    if (upcomingDuplicate) {
      const message = `Khách hàng ${upcomingDuplicate.passenger} đã có chuyến bay vào lúc ${formatFlightDateTime(
        upcomingDuplicate.flightDate,
        upcomingDuplicate.flightTime,
      )} của hãng Vietnam Airlines từ ${upcomingDuplicate.departureCity} đến ${upcomingDuplicate.arrivalCity}.`;

      return res.status(409).json({
        error: message,
        conflict: {
          code: upcomingDuplicate.code,
          passenger: upcomingDuplicate.passenger,
          flightDate: upcomingDuplicate.flightDate,
          flightTime: upcomingDuplicate.flightTime,
          departureCity: upcomingDuplicate.departureCity,
          arrivalCity: upcomingDuplicate.arrivalCity,
          airline: 'Vietnam Airlines',
        },
      });
    }

    let ticket: any = null;
    let lastError: unknown = null;

    for (let attempt = 0; attempt < 10; attempt++) {
      const code = generateTicketCode();

      const baseTicketData = {
        code,
        passenger: normalizedPassenger,
        price: normalizedPrice,
        flightDate: flightDateObj,
        flightTime: normalizedFlightTime,
        departureCity: normalizedDepartureCity,
        arrivalCity: normalizedArrivalCity,
        status: status || 'HELD',
      } as const;

      const detailTicketData = {
        ...baseTicketData,
        email: email || null,
        phone: phone || null,
        dob: normalizedDob,
        passport: passport || null,
      };

      try {
        try {
          ticket = await prisma.ticket.create({
            data: detailTicketData as any,
            select: ticketBaseSelect,
          });
        } catch (detailWriteError) {
          if (isUniqueTicketCodeError(detailWriteError)) {
            lastError = detailWriteError;
            continue;
          }

          // Backward compatibility for DBs that have not applied passenger detail migrations yet.
          try {
            ticket = await prisma.ticket.create({
              data: baseTicketData as any,
              select: ticketBaseSelect,
            });
          } catch (fallbackError) {
            if (isUniqueTicketCodeError(fallbackError)) {
              lastError = fallbackError;
              continue;
            }
            throw fallbackError;
          }
        }

        if (ticket) break;
      } catch (attemptError) {
        lastError = attemptError;
        throw attemptError;
      }
    }

    if (!ticket) {
      console.error('Create ticket exhausted retries:', lastError);
      return res.status(500).json({ error: 'Khong the tao ve, vui long thu lai sau' });
    }

    res.status(201).json({
      success: true,
      data: ticket,
    });
  } catch (error) {
    console.error('Create ticket error:', error);
    const detail = error instanceof Error ? error.message : String(error);
    res.status(500).json({
      error: 'Failed to create ticket',
      ...(process.env.NODE_ENV !== 'production' ? { detail } : {}),
    });
  }
});

// GET /api/tickets/:code - Tra cứu vé theo mã
router.get('/:code', async (req: Request, res: Response) => {
  try {
    await purgeExpiredUnpaidTickets();

    const { code } = req.params as { code: string };

    const ticket = await prisma.ticket.findUnique({
      where: { code },
      select: {
        ...ticketBaseSelect,
        transactions: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!ticket) {
      return res.status(404).json({ error: 'Ticket not found' });
    }

    // Return ticket with transaction history
    res.json({
      success: true,
      data: {
        ...ticket,
        status: ticket.status, // ACTIVE, REFUNDED, EXCHANGED, EXPIRED
      },
    });
  } catch (error) {
    console.error('Get ticket error:', error);
    res.status(500).json({ error: 'Failed to fetch ticket' });
  }
});

// POST /api/tickets/:code/refund - Hoàn vé
router.post('/:code/refund', async (req: Request, res: Response) => {
  try {
    const { code } = req.params as { code: string };
    const { reason, passengerNames, passengerTypes, groupPassengerTypes } = req.body as {
      reason?: string;
      passengerNames?: unknown[];
      passengerTypes?: unknown[];
      groupPassengerTypes?: unknown[];
    };

    // 1. Kiểm tra vé tồn tại
    const ticket = await prisma.ticket.findUnique({
      where: { code },
      select: ticketBaseSelect,
    });

    if (!ticket) {
      return res.status(404).json({
        error: `Khong the hoan ve: khong tim thay ve ${code}`,
        reason: 'Ma ve khong ton tai trong he thong',
      });
    }

    // 2. Kiểm tra trạng thái vé có thể hoàn không
    if (ticket.status !== 'ACTIVE' && ticket.status !== 'EXCHANGED') {
      return res.status(400).json({
        error: `Khong the hoan ve: trang thai ve hien tai la ${ticket.status}`,
        reason: 'Chi ve o trang thai ACTIVE/EXCHANGED moi duoc hoan',
      });
    }

    // 3. Chuẩn hóa danh sách hành khách và chặn hoàn trùng
    const selection = resolvePassengerSelection(passengerNames, passengerTypes, ticket.passenger || 'Hanh khach');
    if (selection.length === 0) {
      return res.status(400).json({
        error: 'Khong the hoan ve: chua chon hanh khach can hoan',
        reason: 'Can chon it nhat 1 hanh khach',
      });
    }

    const previousRefundTransactions = await prisma.transaction.findMany({
      where: {
        ticketCode: code,
        type: 'REFUND',
        status: 'COMPLETED',
      },
      select: { description: true },
    });

    const processedPassengerKeys = mergeProcessedPassengerKeys(previousRefundTransactions);
    const availableSelection = selection.filter((item) => !processedPassengerKeys.has(item.key));
    const duplicated = selection.filter((item) => processedPassengerKeys.has(item.key));
    if (availableSelection.length === 0) {
      return res.json({
        success: true,
        message: 'Passengers already refunded before, no new refund created',
        data: {
          ticket,
          refundedPassenger: duplicated.map((item) => item.name).join(', '),
          transaction: null,
        },
      });
    }

    const selectedTypes = availableSelection.map((item) => item.type);
    const selectedWeight = getWeightTotal(selectedTypes);
    if (selectedWeight <= 0) {
      return res.status(400).json({
        error: 'Khong the hoan ve: nhom hanh khach chon khong hop le',
        reason: 'Khong tinh duoc trong so hanh khach de tinh phi hoan',
      });
    }

    const normalizedGroupTypes = resolvePassengerTypes(groupPassengerTypes);
    const groupWeight = Math.max(getWeightTotal(normalizedGroupTypes), selectedWeight);

    // Ticket.price là nguồn chuẩn: phí hoàn tính theo nhóm hành khách được chọn trên lần xử lý hiện tại.
    const basePrice = Math.max(0, Math.round(ticket.price));
    const targetFare = Math.max(0, Math.round((basePrice * selectedWeight) / groupWeight));
    const refundFee = Math.round(targetFare * 0.1);
    const processingFee = 300000;
    const refundAmount = Math.max(0, targetFare - refundFee - processingFee);

    const shouldCloseTicket = selectedWeight >= groupWeight;

    // 5. Cập nhật trạng thái vé
    const updatedTicket = await prisma.ticket.update({
      where: { code },
      data: {
        status: shouldCloseTicket ? 'REFUNDED' : 'ACTIVE',
      },
      select: ticketBaseSelect,
    });

    // 6. Ghi lịch sử giao dịch
    const resolvedPassengerNames = availableSelection.map((item) => item.name);
    const resolvedPassengerTypes = availableSelection.map((item) => item.type);
    const encodedSelection = encodePassengerSelection(
      availableSelection.map((item) => ({ name: item.name, type: item.type })),
    );

    const transaction = await prisma.transaction.create({
      data: {
        ticketCode: code,
        type: 'REFUND',
        amount: refundAmount,
        fee: refundFee + processingFee,
        status: 'COMPLETED',
        description:
          [
            resolvedPassengerNames.length > 0 ? `Passenger: ${resolvedPassengerNames.join(', ')}` : null,
            resolvedPassengerTypes.length > 0 ? `Type: ${resolvedPassengerTypes.join(', ')}` : null,
            `PAX_B64=${encodedSelection}`,
            reason || 'Customer request',
          ]
            .filter(Boolean)
            .join(' | '),
      },
    });

    res.json({
      success: true,
      message: 'Refund processed successfully',
      data: {
        ticket: updatedTicket,
        refundedPassenger: resolvedPassengerNames.join(', '),
        transaction: {
          id: transaction.id,
          type: transaction.type,
          amount: transaction.amount,
          fee: transaction.fee,
          status: transaction.status,
        },
      },
    });
  } catch (error) {
    console.error('Refund ticket error:', error);
    res.status(500).json({ error: 'Failed to process refund' });
  }
});

// POST /api/tickets/:code/exchange - Đổi vé
router.post('/:code/exchange', async (req: Request, res: Response) => {
  try {
    const EXCHANGE_MIN_NOTICE_MS = 2 * 60 * 60 * 1000;
    const { code } = req.params as { code: string };
    const {
      newFlightDate,
      newFlightTime,
      reason,
      passengerNames,
      passengerTypes,
      groupPassengerTypes,
      cabinFrom,
      cabinTo,
    } = req.body as {
      newFlightDate?: string;
      newFlightTime?: string;
      reason?: string;
      passengerNames?: unknown[];
      passengerTypes?: unknown[];
      groupPassengerTypes?: unknown[];
      cabinFrom?: 'economy' | 'business' | 'first';
      cabinTo?: 'economy' | 'business' | 'first';
    };

    // 1. Kiểm tra vé tồn tại
    const ticket = await prisma.ticket.findUnique({
      where: { code },
      select: ticketBaseSelect,
    });

    if (!ticket) {
      return res.status(404).json({
        error: `Khong the doi ve: khong tim thay ve ${code}`,
        reason: 'Ma ve khong ton tai trong he thong',
      });
    }

    // 2. Kiểm tra trạng thái vé có thể đổi không
    if (ticket.status !== 'ACTIVE' && ticket.status !== 'EXCHANGED') {
      return res.status(400).json({
        error: `Khong the doi ve: trang thai ve hien tai la ${ticket.status}`,
        reason: 'Chi ve o trang thai ACTIVE/EXCHANGED moi duoc doi',
      });
    }

    // 3. Chuẩn hóa danh sách hành khách và chặn đổi trùng hành khách
    const selection = resolvePassengerSelection(passengerNames, passengerTypes, ticket.passenger || 'Hanh khach');
    if (selection.length === 0) {
      return res.status(400).json({
        error: 'Khong the doi ve: chua chon hanh khach can doi',
        reason: 'Can chon it nhat 1 hanh khach',
      });
    }

    const previousExchangeTransactions = await prisma.transaction.findMany({
      where: {
        ticketCode: code,
        type: 'EXCHANGE',
        status: 'COMPLETED',
      },
      select: { description: true },
    });

    const processedPassengerKeys = mergeProcessedPassengerKeys(previousExchangeTransactions);
    const availableSelection = selection.filter((item) => !processedPassengerKeys.has(item.key));
    const duplicated = selection.filter((item) => processedPassengerKeys.has(item.key));
    if (availableSelection.length === 0) {
      return res.json({
        success: true,
        message: 'Passengers already exchanged before, no new exchange created',
        data: {
          ticket,
          transaction: null,
          skippedPassenger: duplicated.map((item) => item.name),
        },
      });
    }

    if (newFlightDate) {
      const parsedDate = new Date(`${newFlightDate}T00:00:00`);
      if (isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          error: 'Khong the doi ve: ngay bay moi khong hop le',
          reason: 'Dinh dang ngay hop le la YYYY-MM-DD',
        });
      }
    }

    if (newFlightTime && !/^([01]\d|2[0-3]):([0-5]\d)$/.test(newFlightTime)) {
      return res.status(400).json({
        error: 'Khong the doi ve: gio bay moi khong hop le',
        reason: 'Dinh dang gio hop le la HH:MM (24h)',
      });
    }

    if (newFlightDate || newFlightTime) {
      const effectiveDate = newFlightDate || ticket.flightDate.toISOString().slice(0, 10);
      const effectiveTime = newFlightTime || ticket.flightTime;
      const targetDateTime = new Date(`${effectiveDate}T${effectiveTime}:00`);

      if (isNaN(targetDateTime.getTime())) {
        return res.status(400).json({
          error: 'Khong the doi ve: khong the xac dinh thoi gian bay moi',
          reason: 'Can cung cap ngay/gio bay hop le de doi ve',
        });
      }

      const minExchangeDateTime = new Date(Date.now() + EXCHANGE_MIN_NOTICE_MS);
      if (targetDateTime.getTime() < minExchangeDateTime.getTime()) {
        return res.status(400).json({
          error: 'Khong the doi ve: chuyen bay moi phai cach hien tai it nhat 2 gio',
          reason: 'Vui long chon chuyen bay khoi hanh sau toi thieu 2 gio tinh tu hien tai',
        });
      }
    }

    const from = cabinFrom && CABIN_MULTIPLIER[cabinFrom] ? cabinFrom : 'economy';
    const to = cabinTo && CABIN_MULTIPLIER[cabinTo] ? cabinTo : from;
    const cabinRatio = CABIN_MULTIPLIER[to] / CABIN_MULTIPLIER[from];
    const normalizedGroupTypes = resolvePassengerTypes(groupPassengerTypes);
    const selectedTypes = availableSelection.map((item) => item.type);
    const selectedWeight = getWeightTotal(selectedTypes);
    const groupWeight = Math.max(getWeightTotal(normalizedGroupTypes), selectedWeight);
    const fullFare = Math.max(0, Math.round(ticket.price));
    const baseFare = Math.max(0, Math.round((fullFare * selectedWeight) / groupWeight));
    const projectedFare = Math.max(0, Math.round(baseFare * cabinRatio));

    const selectedPassengerCount = availableSelection.length;
    const exchangeServiceFee = selectedPassengerCount * 50000;
    const exchangeSettlementAmount = projectedFare - baseFare + exchangeServiceFee;

    const shouldMarkExchanged = selectedWeight >= groupWeight;

    // 5. Cập nhật vé
    const updatedTicket = await prisma.ticket.update({
      where: { code },
      data: {
        status: shouldMarkExchanged ? 'EXCHANGED' : 'ACTIVE',
        flightDate: newFlightDate ? new Date(newFlightDate) : ticket.flightDate,
        flightTime: newFlightTime || ticket.flightTime,
      },
      select: ticketBaseSelect,
    });

    const resolvedPassengerNames = availableSelection.map((item) => item.name);
    const resolvedPassengerTypes = availableSelection.map((item) => item.type);
    const encodedSelection = encodePassengerSelection(
      availableSelection.map((item) => ({ name: item.name, type: item.type })),
    );

    // 6. Ghi lịch sử giao dịch
    const transaction = await prisma.transaction.create({
      data: {
        ticketCode: code,
        type: 'EXCHANGE',
        amount: exchangeSettlementAmount,
        fee: exchangeServiceFee,
        status: 'COMPLETED',
        description:
          [
            resolvedPassengerNames.length > 0 ? `Passenger: ${resolvedPassengerNames.join(', ')}` : null,
            resolvedPassengerTypes.length > 0 ? `Type: ${resolvedPassengerTypes.join(', ')}` : null,
            `PAX_B64=${encodedSelection}`,
            `Cabin: ${from} -> ${to}`,
            exchangeSettlementAmount > 0
              ? `Need collect: ${exchangeSettlementAmount}`
              : exchangeSettlementAmount < 0
                ? `Need refund: ${Math.abs(exchangeSettlementAmount)}`
                : 'No fare difference',
            reason || 'Customer request',
          ]
            .filter(Boolean)
            .join(' | '),
      },
    });

    res.json({
      success: true,
      message: 'Exchange processed successfully',
      data: {
        ticket: updatedTicket,
        transaction: {
          id: transaction.id,
          type: transaction.type,
          amount: transaction.amount,
          fee: transaction.fee,
          status: transaction.status,
          newFlightDate: updatedTicket.flightDate,
        },
      },
    });
  } catch (error) {
    console.error('Exchange ticket error:', error);
    res.status(500).json({ error: 'Failed to process exchange' });
  }
});

export default router;
