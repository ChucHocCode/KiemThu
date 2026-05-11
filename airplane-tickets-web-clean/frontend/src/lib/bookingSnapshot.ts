export interface BookingSnapshot {
  ticketCode: string;
  bookingMeta: unknown;
  bookingDraft: {
    contactInfo: unknown;
    passengers: unknown[];
  };
  selectedFlight: unknown;
  activeSearchParams: unknown;
}

const STORAGE_KEY = 'bookingSnapshotsByCode';

function normalizeTicketCode(value: string): string {
  return value.trim().toUpperCase();
}

function readSnapshots(): Record<string, BookingSnapshot> {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw) as Record<string, BookingSnapshot>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSnapshots(next: Record<string, BookingSnapshot>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function saveBookingSnapshot(snapshot: BookingSnapshot) {
  const ticketCode = normalizeTicketCode(snapshot.ticketCode);
  if (!ticketCode) return;

  const snapshots = readSnapshots();
  snapshots[ticketCode] = {
    ...snapshot,
    ticketCode,
  };
  writeSnapshots(snapshots);
}

export function getBookingSnapshot(ticketCode: string): BookingSnapshot | null {
  const normalized = normalizeTicketCode(ticketCode);
  if (!normalized) return null;

  const snapshots = readSnapshots();
  return snapshots[normalized] ?? null;
}

export function applyBookingSnapshot(ticketCode: string): boolean {
  const snapshot = getBookingSnapshot(ticketCode);
  if (!snapshot) return false;

  localStorage.setItem('currentTicketCode', snapshot.ticketCode);
  localStorage.setItem('currentBookingMeta', JSON.stringify(snapshot.bookingMeta));
  localStorage.setItem('bookingDraft', JSON.stringify(snapshot.bookingDraft));

  if (snapshot.selectedFlight) {
    localStorage.setItem('selectedFlight', JSON.stringify(snapshot.selectedFlight));
  }

  if (snapshot.activeSearchParams) {
    localStorage.setItem('activeSearchParams', JSON.stringify(snapshot.activeSearchParams));
  }

  return true;
}
