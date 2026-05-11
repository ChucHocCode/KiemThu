const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3001/api';

const parseApiError = async (res: Response, fallback: string): Promise<never> => {
  let message = fallback;
  try {
    const data = await res.json();
    message = data?.error || data?.message || data?.reason || fallback;
  } catch {
    // keep fallback
  }
  throw new Error(message);
};

const getAuthHeader = (): Record<string, string> => {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const api = {
  // Auth endpoints
  auth: {
    login: async (email: string, password: string) => {
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) throw new Error('Login failed');
      return res.json();
    },
    register: async (name: string, email: string, phone: string, password: string) => {
      const res = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, password }),
      });
      if (!res.ok) throw new Error('Registration failed');
      return res.json();
    },
    getMe: async () => {
      const res = await fetch(`${API_BASE_URL}/auth/me`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch user');
      return res.json();
    },
    logout: async () => {
      const res = await fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Logout failed');
      return res.json();
    },
  },

  // Ticket endpoints
  tickets: {
    list: async (code?: string) => {
      const query = code ? `?code=${encodeURIComponent(code)}` : '';
      const res = await fetch(`${API_BASE_URL}/tickets${query}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch tickets');
      return res.json();
    },
    create: async (payload: {
      passenger: string;
      email?: string;
      phone?: string;
      dob?: string;
      passport?: string;
      price: number;
      flightDate: string;
      flightTime: string;
      departureCity: string;
      arrivalCity: string;
      status?: string;
    }) => {
      const res = await fetch(`${API_BASE_URL}/tickets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return parseApiError(res, 'Failed to create ticket');
      return res.json();
    },
    getByCode: async (code: string) => {
      const res = await fetch(`${API_BASE_URL}/tickets/${code}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch ticket');
      return res.json();
    },
    refund: async (
      code: string,
      reason: string,
      payload?: {
        passengerName?: string;
        passengerNames?: string[];
        passengerType?: 'adult' | 'child' | 'infant';
        passengerTypes?: Array<'adult' | 'child' | 'infant'>;
        groupPassengerTypes?: Array<'adult' | 'child' | 'infant'>;
      },
    ) => {
      const res = await fetch(`${API_BASE_URL}/tickets/${code}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ reason, ...payload }),
      });
      if (!res.ok) return parseApiError(res, 'Failed to refund ticket');
      return res.json();
    },
    exchange: async (
      code: string,
      newFlightDate: string,
      newFlightTime: string,
      reason: string,
      payload?: {
        passengerNames?: string[];
        passengerTypes?: Array<'adult' | 'child' | 'infant'>;
        groupPassengerTypes?: Array<'adult' | 'child' | 'infant'>;
        cabinFrom?: 'economy' | 'business' | 'first';
        cabinTo?: 'economy' | 'business' | 'first';
      },
    ) => {
      const res = await fetch(`${API_BASE_URL}/tickets/${code}/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ newFlightDate, newFlightTime, reason, ...payload }),
      });
      if (!res.ok) return parseApiError(res, 'Failed to exchange ticket');
      return res.json();
    },
  },

  // Booking endpoints
  bookings: {
    create: async (flightId: string, passengerId: string, seatNumber: string, pickupDate?: string) => {
      const res = await fetch(`${API_BASE_URL}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ flightId, passengerId, seatNumber, pickupDate }),
      });
      if (!res.ok) throw new Error('Failed to create booking');
      return res.json();
    },
    getByUser: async (userId: string) => {
      const res = await fetch(`${API_BASE_URL}/bookings/user/${userId}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch bookings');
      return res.json();
    },
    update: async (bookingId: string, status: string) => {
      const res = await fetch(`${API_BASE_URL}/bookings/${bookingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Failed to update booking');
      return res.json();
    },
    cancel: async (bookingId: string) => {
      const res = await fetch(`${API_BASE_URL}/bookings/${bookingId}`, {
        method: 'DELETE',
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to cancel booking');
      return res.json();
    },
  },

  // Payment endpoints
  payments: {
    create: async (ticketCode: string, amount: number, method: string, status?: string) => {
      const res = await fetch(`${API_BASE_URL}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ ticketCode, amount, method, status }),
      });
      if (!res.ok) return parseApiError(res, 'Failed to create payment');
      return res.json();
    },
    getById: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/payments/${id}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch payment');
      return res.json();
    },
    updateStatus: async (id: string, status: string) => {
      const res = await fetch(`${API_BASE_URL}/payments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) return parseApiError(res, 'Failed to update payment');
      return res.json();
    },
    createQrSession: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/payments/${id}/qr-session`, {
        method: 'POST',
        headers: { ...getAuthHeader() },
      });
      if (!res.ok) return parseApiError(res, 'Failed to create QR session');
      return res.json();
    },
    getQrSession: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/payments/${id}/qr-session`, {
        headers: { ...getAuthHeader() },
      });
      if (!res.ok) return parseApiError(res, 'Failed to fetch QR session');
      return res.json();
    },
    createExtraFee: async (ticketCode: string, amount: number, description: string) => {
      const res = await fetch(`${API_BASE_URL}/payments/extra-fee`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
        body: JSON.stringify({ ticketCode, amount, description }),
      });
      if (!res.ok) return parseApiError(res, 'Failed to create extra fee payment');
      return res.json();
    },
    getUserPayments: async (userId: string) => {
      const res = await fetch(`${API_BASE_URL}/payments/user/${userId}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch payments');
      return res.json();
    },
  },

  // Transaction endpoints
  transactions: {
    getById: async (id: string) => {
      const res = await fetch(`${API_BASE_URL}/transactions/${id}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch transaction');
      return res.json();
    },
    getByTicket: async (code: string) => {
      const res = await fetch(`${API_BASE_URL}/transactions/ticket/${code}`, {
        headers: getAuthHeader(),
      });
      if (!res.ok) throw new Error('Failed to fetch ticket transactions');
      return res.json();
    },
  },
};
