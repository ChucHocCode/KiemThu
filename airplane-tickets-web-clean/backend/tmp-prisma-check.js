const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

(async () => {
  try {
    const data = {
      code: `TKCHK${Math.floor(1000 + Math.random() * 9000)}`,
      passenger: 'nguyen thi chuyen',
      price: 1348875,
      flightDate: new Date('2026-03-25'),
      flightTime: '08:20',
      departureCity: 'HAN',
      arrivalCity: 'SGN',
      status: 'HELD',
      email: 'chuyen@example.com',
      phone: '0376876468',
      dob: new Date('1999-01-02'),
      passport: '012345678901',
    };

    const ticket = await prisma.ticket.create({ data });
    console.log('CREATED', ticket.code);
  } catch (e) {
    console.error('ERR', e);
  } finally {
    await prisma.$disconnect();
  }
})();
