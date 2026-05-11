const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

(async () => {
  try {
    const data = {
      code: `TKB${Math.floor(100000 + Math.random() * 900000)}`,
      passenger: 'nguyen thi chuyen',
      price: 1348875,
      flightDate: new Date('2026-03-25'),
      flightTime: '08:20',
      departureCity: 'HAN',
      arrivalCity: 'SGN',
      status: 'HELD',
    };

    const ticket = await prisma.ticket.create({ data });
    console.log('CREATED', ticket.code);
  } catch (e) {
    console.error('ERR', e);
  } finally {
    await prisma.$disconnect();
  }
})();
