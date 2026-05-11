import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Upsert sample tickets without deleting existing records.
  const ticket1 = await prisma.ticket.upsert({
    where: { code: 'TK123456' },
    update: {
      passenger: 'Nguyễn Văn A',
      price: 5000000,
      flightDate: new Date('2026-04-15'),
      flightTime: '14:30',
      departureCity: 'Hà Nội',
      arrivalCity: 'Sài Gòn',
    },
    create: {
      code: 'TK123456',
      passenger: 'Nguyễn Văn A',
      price: 5000000,
      flightDate: new Date('2026-04-15'),
      flightTime: '14:30',
      departureCity: 'Hà Nội',
      arrivalCity: 'Sài Gòn',
      status: 'ACTIVE',
    },
  });

  const ticket2 = await prisma.ticket.upsert({
    where: { code: 'TK789012' },
    update: {
      passenger: 'Trần Thị B',
      price: 7500000,
      flightDate: new Date('2026-05-20'),
      flightTime: '08:00',
      departureCity: 'Sài Gòn',
      arrivalCity: 'Đà Nẵng',
    },
    create: {
      code: 'TK789012',
      passenger: 'Trần Thị B',
      price: 7500000,
      flightDate: new Date('2026-05-20'),
      flightTime: '08:00',
      departureCity: 'Sài Gòn',
      arrivalCity: 'Đà Nẵng',
      status: 'ACTIVE',
    },
  });

  const ticket3 = await prisma.ticket.upsert({
    where: { code: 'TK345678' },
    update: {
      passenger: 'Lê Văn C',
      price: 6000000,
      flightDate: new Date('2026-03-10'),
      flightTime: '10:15',
      departureCity: 'Hà Nội',
      arrivalCity: 'Hải Phòng',
      status: 'REFUNDED',
    },
    create: {
      code: 'TK345678',
      passenger: 'Lê Văn C',
      price: 6000000,
      flightDate: new Date('2026-03-10'),
      flightTime: '10:15',
      departureCity: 'Hà Nội',
      arrivalCity: 'Hải Phòng',
      status: 'REFUNDED',
    },
  });

  const existingRefund = await prisma.transaction.findFirst({
    where: {
      ticketCode: ticket3.code,
      type: 'REFUND',
      status: 'COMPLETED',
    },
  });

  if (!existingRefund) {
    await prisma.transaction.create({
      data: {
        ticketCode: ticket3.code,
        type: 'REFUND',
        amount: 5400000,
        fee: 600000,
        status: 'COMPLETED',
        description: 'Hoàn vé theo yêu cầu khách hàng',
      },
    });
  }

  console.log('✓ Seed data created successfully');
  console.log(`  - Created ticket: ${ticket1.code}`);
  console.log(`  - Created ticket: ${ticket2.code}`);
  console.log(`  - Created ticket: ${ticket3.code} (refunded)`);
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
