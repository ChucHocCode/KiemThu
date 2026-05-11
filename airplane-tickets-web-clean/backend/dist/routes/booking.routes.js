"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const server_1 = require("../server");
const router = (0, express_1.Router)();
// Create booking/hold seat
router.post('/', async (req, res) => {
    try {
        const { flightId, userId, seatNumber, price, passengerName, passengerEmail, passengerPhone, passengerDOB, passengerPassport } = req.body;
        if (!flightId || !userId || !seatNumber || !price || !passengerName || !passengerEmail || !passengerPhone) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const normalizedPrice = Number(price);
        if (!Number.isFinite(normalizedPrice) || normalizedPrice <= 0) {
            return res.status(400).json({ error: 'Invalid booking price' });
        }
        const normalizedSeatNumber = String(seatNumber).trim().toUpperCase();
        const existingSeatBooking = await server_1.prisma.booking.findFirst({
            where: {
                flightId: String(flightId),
                seatNumber: normalizedSeatNumber,
                status: {
                    in: ['PENDING', 'CONFIRMED'],
                },
            },
            select: { id: true },
        });
        if (existingSeatBooking) {
            return res.status(409).json({ error: `Seat ${normalizedSeatNumber} has already been booked` });
        }
        const booking = await server_1.prisma.booking.create({
            data: {
                flightId: String(flightId),
                userId: String(userId),
                seatNumber: normalizedSeatNumber,
                price: Math.round(normalizedPrice),
                passengerName: String(passengerName).trim(),
                passengerEmail: String(passengerEmail).trim(),
                passengerPhone: String(passengerPhone).trim(),
                passengerDOB: passengerDOB ? new Date(passengerDOB) : undefined,
                passengerPassport: passengerPassport ? String(passengerPassport).trim() : null,
                status: 'PENDING',
            },
        });
        res.status(201).json({
            success: true,
            message: 'Booking created successfully',
            data: booking,
        });
    }
    catch (error) {
        console.error('Create booking error:', error);
        res.status(500).json({ error: 'Failed to create booking' });
    }
});
// Get user bookings
router.get('/user/:userId', async (req, res) => {
    try {
        const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
        const bookings = await server_1.prisma.booking.findMany({
            where: { userId },
            include: {
                flight: true,
                user: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({
            success: true,
            data: bookings,
        });
    }
    catch (error) {
        console.error('Get bookings error:', error);
        res.status(500).json({ error: 'Failed to fetch bookings' });
    }
});
// Update booking
router.patch('/:bookingId', async (req, res) => {
    try {
        const bookingId = Array.isArray(req.params.bookingId) ? req.params.bookingId[0] : req.params.bookingId;
        const { status } = req.body;
        if (!status) {
            return res.status(400).json({ error: 'Status required' });
        }
        const booking = await server_1.prisma.booking.update({
            where: { id: bookingId },
            data: { status },
            include: { flight: true, user: true },
        });
        res.json({
            success: true,
            message: 'Booking updated',
            data: booking,
        });
    }
    catch (error) {
        console.error('Update booking error:', error);
        res.status(500).json({ error: 'Failed to update booking' });
    }
});
// Cancel booking
router.delete('/:bookingId', async (req, res) => {
    try {
        const bookingId = Array.isArray(req.params.bookingId) ? req.params.bookingId[0] : req.params.bookingId;
        await server_1.prisma.booking.delete({
            where: { id: bookingId },
        });
        res.json({
            success: true,
            message: 'Booking cancelled',
        });
    }
    catch (error) {
        console.error('Delete booking error:', error);
        res.status(500).json({ error: 'Failed to cancel booking' });
    }
});
exports.default = router;
//# sourceMappingURL=booking.routes.js.map