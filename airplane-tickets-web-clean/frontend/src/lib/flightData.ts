export type AirportCode = 'HAN' | 'SGN' | 'DAD' | 'PQC' | 'CXR';
export type AirlineName = 'Vietnam Airlines' | 'Vietjet Air' | 'Bamboo Airways';

export interface AirportOption {
  code: AirportCode;
  name: string;
}

export interface FlightOption {
  id: string;
  airline: AirlineName;
  departure: AirportCode;
  arrival: AirportCode;
  departTime: string;
  arriveTime: string;
  duration: string;
  basePrice: number;
  stops: number;
}

export interface PopularRoute {
  from: AirportCode;
  to: AirportCode;
  city: string;
  tag: string;
}

export const AIRPORTS: AirportOption[] = [
  { code: 'HAN', name: 'Ha Noi (HAN)' },
  { code: 'SGN', name: 'TP HCM - Sai Gon (SGN)' },
  { code: 'DAD', name: 'Da Nang (DAD)' },
  { code: 'PQC', name: 'Phu Quoc (PQC)' },
  { code: 'CXR', name: 'Nha Trang (CXR)' },
];

export const POPULAR_ROUTES: PopularRoute[] = [
  { from: 'HAN', to: 'SGN', city: 'Sai Gon', tag: 'Pho bien nhat' },
  { from: 'SGN', to: 'DAD', city: 'Da Nang', tag: 'Uu dai cuoi tuan' },
  { from: 'HAN', to: 'PQC', city: 'Phu Quoc', tag: 'Bien mua he' },
  { from: 'SGN', to: 'CXR', city: 'Nha Trang', tag: 'Dat som gia tot' },
];

const AIRLINES: AirlineName[] = ['Vietnam Airlines', 'Vietjet Air', 'Bamboo Airways'];
const AIRLINE_CODE: Record<AirlineName, string> = {
  'Vietnam Airlines': 'VN',
  'Vietjet Air': 'VJ',
  'Bamboo Airways': 'QH',
};

const DAILY_DEPARTURE_TIMES = [
  '06:00',
  '07:30',
  '09:00',
  '10:45',
  '12:30',
  '14:15',
  '16:00',
  '18:30',
  '20:45',
];

const ROUTE_BASE_FARE: Record<string, number> = {
  'HAN-SGN': 1500000,
  'SGN-HAN': 1520000,
  'SGN-DAD': 890000,
  'DAD-SGN': 920000,
  'HAN-PQC': 1800000,
  'PQC-HAN': 1780000,
  'SGN-CXR': 750000,
  'CXR-SGN': 770000,
};

const durationMinutesForRoute = (from: AirportCode, to: AirportCode): number => {
  const key = `${from}-${to}`;
  const preset: Record<string, number> = {
    'HAN-SGN': 108,
    'SGN-HAN': 112,
    'SGN-DAD': 95,
    'DAD-SGN': 97,
    'HAN-PQC': 130,
    'PQC-HAN': 128,
    'SGN-CXR': 75,
    'CXR-SGN': 76,
  };

  if (preset[key]) return preset[key];

  const hash = key.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return 70 + (hash % 70);
};

const addMinutes = (hhmm: string, deltaMinutes: number): string => {
  const [hourRaw, minuteRaw] = hhmm.split(':');
  const total = Number(hourRaw) * 60 + Number(minuteRaw) + deltaMinutes;
  const normalized = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = String(Math.floor(normalized / 60)).padStart(2, '0');
  const m = String(normalized % 60).padStart(2, '0');
  return `${h}:${m}`;
};

const toDurationLabel = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
};

const fallbackBaseFare = (from: AirportCode, to: AirportCode): number => {
  const key = `${from}-${to}`;
  const hash = key.split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return 800000 + (hash % 9) * 90000;
};

const buildRouteFlights = (from: AirportCode, to: AirportCode, routeIndex: number): FlightOption[] => {
  const routeKey = `${from}-${to}`;
  const base = ROUTE_BASE_FARE[routeKey] || fallbackBaseFare(from, to);
  const durationMinutes = durationMinutesForRoute(from, to);

  return DAILY_DEPARTURE_TIMES.map((departTime, idx) => {
    const airline = AIRLINES[(routeIndex + idx) % AIRLINES.length];
    const priceDrift = (idx % 4) * 45000;
    const basePrice = base + priceDrift;

    return {
      id: `${AIRLINE_CODE[airline]}-${from}-${to}-${departTime.replace(':', '')}`,
      airline,
      departure: from,
      arrival: to,
      departTime,
      arriveTime: addMinutes(departTime, durationMinutes),
      duration: toDurationLabel(durationMinutes),
      basePrice,
      stops: 0,
    };
  });
};

const buildAllFlights = (): FlightOption[] => {
  const flights: FlightOption[] = [];
  const codes = AIRPORTS.map((item) => item.code);
  let routeIndex = 0;

  for (const from of codes) {
    for (const to of codes) {
      if (from === to) continue;
      flights.push(...buildRouteFlights(from, to, routeIndex));
      routeIndex += 1;
    }
  }

  return flights;
};

export const FLIGHT_DATABASE: FlightOption[] = buildAllFlights();

export const getRouteMinPrice = (from: AirportCode, to: AirportCode): number => {
  const routeFlights = FLIGHT_DATABASE.filter((flight) => flight.departure === from && flight.arrival === to);
  if (routeFlights.length === 0) return 0;
  return Math.min(...routeFlights.map((flight) => flight.basePrice));
};

export const getAirportLabel = (code: AirportCode): string => {
  const airport = AIRPORTS.find((item) => item.code === code);
  return airport ? airport.name : code;
};
