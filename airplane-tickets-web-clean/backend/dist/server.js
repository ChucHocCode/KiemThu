"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const client_1 = require("@prisma/client");
// Routes
const auth_routes_1 = __importDefault(require("./routes/auth.routes"));
const ticket_routes_1 = __importDefault(require("./routes/ticket.routes"));
const booking_routes_1 = __importDefault(require("./routes/booking.routes"));
const transaction_routes_1 = __importDefault(require("./routes/transaction.routes"));
const payment_routes_1 = __importDefault(require("./routes/payment.routes"));
dotenv_1.default.config();
const app = (0, express_1.default)();
const port = process.env.PORT || 3001;
// Middleware
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.use(express_1.default.urlencoded({ extended: true }));
// Initialize Prisma Client
exports.prisma = new client_1.PrismaClient();
// Routes
app.use('/api/auth', auth_routes_1.default);
app.use('/api/tickets', ticket_routes_1.default);
app.use('/api/bookings', booking_routes_1.default);
app.use('/api/transactions', transaction_routes_1.default);
app.use('/api/payments', payment_routes_1.default);
// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});
// Root check for quick browser verification
app.get('/', (req, res) => {
    res.json({
        status: 'OK',
        message: 'Backend is running',
        health: '/api/health',
    });
});
// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({
        error: 'Internal Server Error',
        message: err.message || 'An unexpected error occurred',
    });
});
// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Route not found' });
});
// Start server
const startServer = async () => {
    try {
        // Test Prisma connection
        await exports.prisma.$connect();
        console.log('✓ Database connected');
        app.listen(port, () => {
            console.log(`✓ Server running on http://localhost:${port}`);
        });
    }
    catch (error) {
        console.error('✗ Failed to start server:', error);
        process.exit(1);
    }
};
startServer();
// Graceful shutdown
process.on('SIGTERM', async () => {
    await exports.prisma.$disconnect();
    process.exit(0);
});
//# sourceMappingURL=server.js.map