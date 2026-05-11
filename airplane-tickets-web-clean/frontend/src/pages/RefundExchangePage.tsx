import { useEffect, useState, useMemo, useRef } from 'react';
import QRCode from 'qrcode';
import { api } from '../lib/api';
import '../styles/RefundExchange.css';
import { getBookingSnapshot } from '../lib/bookingSnapshot';
import { FLIGHT_DATABASE, type AirportCode } from '../lib/flightData';

interface RefundExchangePageProps {
  onNavigate: (page: string) => void;
}

const refundReasons = [
  { value: 'personal', label: 'Lý do cá nhân' },
  { value: 'health', label: 'Vấn đề sức khỏe' },
  { value: 'schedule', label: 'Lịch bay thay đổi' },
  { value: 'other', label: 'Lý do khác' },
];

const cabinOptions = [
  { value: 'economy', label: 'Phổ thông', multiplier: 1 },
  { value: 'business', label: 'Thương gia', multiplier: 1.5 },
  { value: 'first', label: 'Hạng nhất', multiplier: 2 },
] as const;

const EXCHANGE_MIN_NOTICE_HOURS = 2;

const formatCurrency = (value: number): string => {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
};

const formatDateForInput = (date: Date): string => {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const parseDateTime = (dateValue: Date | string, hhmm: string): Date => {
  const parsedDate = new Date(dateValue);
  const [hourRaw, minuteRaw] = String(hhmm || '').split(':');
  const hour = Number.parseInt(hourRaw, 10);
  const minute = Number.parseInt(minuteRaw, 10);
  if (Number.isNaN(hour) || Number.isNaN(minute)) {
    parsedDate.setHours(0, 0, 0, 0);
    return parsedDate;
  }

  parsedDate.setHours(hour, minute, 0, 0);
  return parsedDate;
};

export const RefundExchangePage = ({ onNavigate }: RefundExchangePageProps) => {
  const [ticketCode, setTicketCode] = useState(localStorage.getItem('currentTicketCode') || '');
  const [ticketData, setTicketData] = useState<any>(null);
  const [bookingMeta, setBookingMeta] = useState<any>(null);
  const [selectedAction, setSelectedAction] = useState<'refund' | 'exchange' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [sceneMessage, setSceneMessage] = useState('');

  // Refund form
  const [refundReason, setRefundReason] = useState('');
  const [refundNote, setRefundNote] = useState('');

  // Exchange form
  const [exchangeDate, setExchangeDate] = useState('');
  const [selectedNewFlight, setSelectedNewFlight] = useState<any>(null);
  const [selectedPassengerIndexes, setSelectedPassengerIndexes] = useState<number[]>([0]);
  const [selectedExchangePassengerIndexes, setSelectedExchangePassengerIndexes] = useState<number[]>([0]);
  const [exchangeCabinFrom, setExchangeCabinFrom] = useState<'economy' | 'business' | 'first'>('economy');
  const [exchangeCabinTo, setExchangeCabinTo] = useState<'economy' | 'business' | 'first'>('economy');

  // Sub-stage flow
  const [subStage, setSubStage] = useState<'form' | 'bank-info' | 'qr-pay'>('form');

  // Bank account info (for refund or exchange surplus)
  const [bankAccountHolder, setBankAccountHolder] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');

  // QR payment for exchange deficit
  const [exchangeTx, setExchangeTx] = useState<any>(null);
  const [exchangeQrImage, setExchangeQrImage] = useState('');
  const [exchangeQrUrl, setExchangeQrUrl] = useState('');
  const [exchangeQrDecision, setExchangeQrDecision] = useState<'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [exchangeProcessing, setExchangeProcessing] = useState(false);
  const exchangeTxRef = useRef<any>(null);
  const exchangeStageRef = useRef<'form' | 'bank-info' | 'qr-pay'>('form');

  const clearLocalBookingHistory = () => {
    localStorage.removeItem('activeSearchParams');
    localStorage.removeItem('selectedFlight');
    localStorage.removeItem('currentBookingMeta');
    localStorage.removeItem('bookingDraft');
    localStorage.removeItem('currentTicketCode');
  };

  const resetStateLikeLogoClick = () => {
    clearLocalBookingHistory();
    setTicketData(null);
    setTicketCode('');
    setBookingMeta(null);
    setRefundReason('');
    setRefundNote('');
    setExchangeDate('');
    setSelectedNewFlight(null);
    setSelectedAction(null);
    setSelectedPassengerIndexes([0]);
    setSelectedExchangePassengerIndexes([0]);
    setSceneMessage('');
    setError('');
    setSuccess('');
  };

  useEffect(() => {
    const meta = localStorage.getItem('currentBookingMeta');
    if (meta) {
      setBookingMeta(JSON.parse(meta));
    }
  }, []);

  const passengerGroup = useMemo(() => {
    const fallbackSingle = {
      key: 'PAX-1',
      name: ticketData?.passenger || 'Hành khách',
      type: 'adult' as const,
      fare: Number(ticketData?.price || 0),
      email: ticketData?.email || '',
      phone: ticketData?.phone || '',
      dob: ticketData?.dob || '',
      passport: ticketData?.passport || '',
    };

    if (!ticketData) return [fallbackSingle];

    let metaSource = bookingMeta;
    if (!metaSource && ticketData?.code) {
      const snapshot = getBookingSnapshot(String(ticketData.code));
      if (snapshot && snapshot.bookingMeta && typeof snapshot.bookingMeta === 'object') {
        metaSource = snapshot.bookingMeta;
      }
    }

    const contact = metaSource?.contactInfo;
    const others = Array.isArray(metaSource?.passengers) ? metaSource.passengers : [];
    if (!contact) {
      return [fallbackSingle];
    }

    const details = metaSource?.passengerDetails || { adult: 1, child: 0, infant: 0 };
    const adultCount = Number(details.adult || 0);
    const childCount = Number(details.child || 0);
    const infantCount = Number(details.infant || 0);
    const total = adultCount + childCount + infantCount;

    const roleOrder: Array<'adult' | 'child' | 'infant'> = [];
    for (let i = 0; i < adultCount; i++) roleOrder.push('adult');
    for (let i = 0; i < childCount; i++) roleOrder.push('child');
    for (let i = 0; i < infantCount; i++) roleOrder.push('infant');

    const allPassengers = [contact, ...others].slice(0, Math.max(total, 1));
    const outbound = Number(metaSource?.outboundPrice || 0);
    const ret = Number(metaSource?.returnPrice || 0);
    const seatFee = Number(metaSource?.seatFee || 0);

    const chargeableUnits = adultCount + childCount * 0.75 + infantCount * 0.1 || 1;
    const baseUnitFare = (outbound + ret) / chargeableUnits;
    const seatApplicableCount = adultCount + childCount;
    const seatPerPax = seatApplicableCount > 0 ? seatFee / seatApplicableCount : 0;

    const typeMultiplier = (type: 'adult' | 'child' | 'infant') => {
      if (type === 'child') return 0.75;
      if (type === 'infant') return 0.1;
      return 1;
    };

    const inferred = allPassengers.map((item: any, idx: number) => {
      const type = roleOrder[idx] || 'adult';
      const base = Math.round(baseUnitFare * typeMultiplier(type));
      const seat = type === 'infant' ? 0 : Math.round(seatPerPax);
      const subtotal = base + seat;
      const tax = Math.round(subtotal * 0.1);

      return {
        key: `PAX-${idx + 1}`,
        name: item?.name || (idx === 0 ? ticketData?.passenger : `Hành khách ${idx + 1}`),
        type,
        fare: Math.max(0, subtotal + tax),
        email: idx === 0 ? (item?.email || ticketData?.email || '') : item?.email || '',
        phone: idx === 0 ? (item?.phone || ticketData?.phone || '') : item?.phone || '',
        dob: item?.dob || (idx === 0 ? ticketData?.dob || '' : ''),
        passport: item?.passport || (idx === 0 ? ticketData?.passport || '' : ''),
      };
    });

    return inferred.length > 0 ? inferred : [fallbackSingle];
  }, [ticketData, bookingMeta]);

  const selectedPassengers = useMemo(
    () => passengerGroup.filter((_, idx) => selectedPassengerIndexes.includes(idx)),
    [passengerGroup, selectedPassengerIndexes],
  );

  const selectedExchangePassengers = useMemo(
    () => passengerGroup.filter((_, idx) => selectedExchangePassengerIndexes.includes(idx)),
    [passengerGroup, selectedExchangePassengerIndexes],
  );

  const currentFlightDateTime = useMemo(() => {
    if (!ticketData?.flightDate || !ticketData?.flightTime) return null;
    return parseDateTime(ticketData.flightDate, ticketData.flightTime);
  }, [ticketData]);

  const exchangeMinDateTime = useMemo(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() + EXCHANGE_MIN_NOTICE_HOURS * 60);
    if (!currentFlightDateTime) return now;
    return new Date(Math.max(now.getTime(), currentFlightDateTime.getTime()));
  }, [currentFlightDateTime]);

  const exchangeFlightCandidates = useMemo(() => {
    if (!ticketData) return [];

    // Normalize city name → airport code (in case old tickets stored full name)
    const CITY_TO_CODE: Record<string, AirportCode> = {
      'HAN': 'HAN', 'SGN': 'SGN', 'DAD': 'DAD', 'PQC': 'PQC', 'CXR': 'CXR',
      'Ha Noi': 'HAN', 'Ha Noi (HAN)': 'HAN', 'Hanoi': 'HAN',
      'TP HCM - Sai Gon (SGN)': 'SGN', 'Sai Gon': 'SGN', 'Ho Chi Minh': 'SGN', 'TPHCM': 'SGN',
      'Da Nang': 'DAD', 'Da Nang (DAD)': 'DAD',
      'Phu Quoc': 'PQC', 'Phu Quoc (PQC)': 'PQC',
      'Nha Trang': 'CXR', 'Nha Trang (CXR)': 'CXR',
    };
    const toCode = (raw: string): AirportCode | null => {
      const s = raw.trim();
      if (CITY_TO_CODE[s]) return CITY_TO_CODE[s];
      // Try to find a matching code substring
      for (const code of ['HAN', 'SGN', 'DAD', 'PQC', 'CXR'] as AirportCode[]) {
        if (s.includes(code)) return code;
      }
      return null;
    };

    const from = toCode(String(ticketData.departureCity || ''));
    const to = toCode(String(ticketData.arrivalCity || ''));
    if (!from || !to || from === to) return [];

    const routeFlights = FLIGHT_DATABASE.filter((item) => item.departure === from && item.arrival === to);
    if (routeFlights.length === 0) return [];

    const candidates: Array<{
      id: string;
      flightDate: string;
      departTime: string;
      basePrice: number;
      airline: string;
      departure: AirportCode;
      arrival: AirportCode;
      dateTime: Date;
    }> = [];

    const baseline = exchangeMinDateTime;
    const start = new Date(baseline);
    start.setHours(0, 0, 0, 0);

    // 60 days window so the near future always has plenty of options
    for (let dayOffset = 0; dayOffset < 60; dayOffset++) {
      const date = new Date(start);
      date.setDate(start.getDate() + dayOffset);
      const dateLabel = formatDateForInput(date);

      for (const route of routeFlights) {
        const dateTime = parseDateTime(date, route.departTime);
        if (dateTime.getTime() < exchangeMinDateTime.getTime()) {
          continue;
        }

        candidates.push({
          id: `${route.id}-${dateLabel}`,
          flightDate: dateLabel,
          departTime: route.departTime,
          basePrice: route.basePrice,
          airline: route.airline,
          departure: route.departure,
          arrival: route.arrival,
          dateTime,
        });
      }
    }

    return candidates.sort((a, b) => a.dateTime.getTime() - b.dateTime.getTime());
  }, [ticketData, exchangeMinDateTime]);

  const availableFlights = useMemo(() => {
    if (!exchangeDate) return exchangeFlightCandidates;
    return exchangeFlightCandidates.filter((item) => item.flightDate === exchangeDate);
  }, [exchangeDate, exchangeFlightCandidates]);

  const availableExchangeDates = useMemo(
    () => Array.from(new Set(exchangeFlightCandidates.map((item) => item.flightDate))),
    [exchangeFlightCandidates],
  );

  useEffect(() => {
    if (!ticketData) return;
    if (availableExchangeDates.length === 0) {
      if (exchangeDate) setExchangeDate('');
      if (selectedNewFlight) setSelectedNewFlight(null);
      return;
    }

    if (!exchangeDate || !availableExchangeDates.includes(exchangeDate)) {
      setExchangeDate(availableExchangeDates[0]);
      setSelectedNewFlight(null);
    }
  }, [ticketData, exchangeDate, availableExchangeDates, selectedNewFlight]);

  useEffect(() => {
    if (!selectedNewFlight) return;
    if (!availableFlights.some((item) => item.id === selectedNewFlight.id)) {
      setSelectedNewFlight(null);
    }
  }, [availableFlights, selectedNewFlight]);

  useEffect(() => { exchangeTxRef.current = exchangeTx; }, [exchangeTx]);
  useEffect(() => { exchangeStageRef.current = subStage; }, [subStage]);

  // QR session setup for exchange fee payment
  useEffect(() => {
    if (subStage !== 'qr-pay' || !exchangeTx?.id) return;
    let cancelled = false;
    setExchangeQrDecision('PENDING');
    setExchangeQrImage('');
    setExchangeQrUrl('');
    (async () => {
      try {
        const res = await api.payments.createQrSession(String(exchangeTx.id));
        if (cancelled) return;
        const { confirmUrl } = res.data;
        setExchangeQrUrl(confirmUrl);
        const dataUrl = await QRCode.toDataURL(confirmUrl, { width: 220, margin: 1 });
        if (cancelled) return;
        setExchangeQrImage(dataUrl);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Không thể tạo mã QR');
      }
    })();
    return () => { cancelled = true; };
  }, [subStage, exchangeTx?.id]);

  // Poll QR session for exchange fee payment
  useEffect(() => {
    if (subStage !== 'qr-pay' || !exchangeTx?.id || !exchangeQrImage) return;
    let active = true;
    const poll = async () => {
      if (!active) return;
      try {
        const res = await api.payments.getQrSession(String(exchangeTx.id));
        const { decision, expired } = res.data;
        if (!active) return;
        if (expired || decision === 'REJECTED') { setExchangeQrDecision('REJECTED'); return; }
        if (decision === 'APPROVED') { setExchangeQrDecision('APPROVED'); return; }
      } catch { /* ignore */ }
    };
    const interval = setInterval(poll, 2500);
    return () => { active = false; clearInterval(interval); };
  }, [subStage, exchangeTx?.id, exchangeQrImage]);

  // Handle QR decision for exchange fee
  useEffect(() => {
    if (exchangeStageRef.current !== 'qr-pay') return;
    if (exchangeQrDecision === 'APPROVED') {
      const txId = exchangeTxRef.current?.id;
      if (!txId) return;
      setExchangeProcessing(true);
      api.payments.updateStatus(String(txId), 'COMPLETED')
        .then(() => doExchangeRequest())
        .catch(err => setError(err instanceof Error ? err.message : 'Lỗi xác nhận thanh toán'))
        .finally(() => setExchangeProcessing(false));
    } else if (exchangeQrDecision === 'REJECTED') {
      setError('Thanh toán bị từ chối. Vui lòng thử lại.');
      setSubStage('form');
    }
  }, [exchangeQrDecision]);

  const handleSearchTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!ticketCode.trim()) {
      setError('Vui lòng nhập mã đặt chỗ');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const normalizedCode = ticketCode.trim().toUpperCase();
      const result = await api.tickets.getByCode(normalizedCode);
      if (result.success && result.data) {
        if (result.data.status !== 'ACTIVE' && result.data.status !== 'EXCHANGED') {
          setError('Vé này không hỗ trợ hoàn/đổi ở trạng thái hiện tại');
          return;
        }
        setTicketData(result.data);
        const snapshot = getBookingSnapshot(normalizedCode);
        if (snapshot?.bookingMeta && typeof snapshot.bookingMeta === 'object') {
          setBookingMeta(snapshot.bookingMeta);
        }
        const normalizedCabin = String((snapshot?.bookingMeta as any)?.cabinClass || bookingMeta?.cabinClass || 'economy');
        const initialCabin = normalizedCabin === 'business' || normalizedCabin === 'firstClass' || normalizedCabin === 'first'
          ? (normalizedCabin === 'business' ? 'business' : 'first')
          : 'economy';
        setExchangeCabinFrom(initialCabin);
        setExchangeCabinTo(initialCabin);
        const initialDate = formatDateForInput(new Date(result.data.flightDate));
        setExchangeDate(initialDate);
        setSelectedPassengerIndexes([0]);
        setSelectedExchangePassengerIndexes([0]);
        setSelectedAction(null);
        setSceneMessage('');
        localStorage.setItem('currentTicketCode', normalizedCode);
      } else {
        setError('Không tìm thấy thông tin vé');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải thông tin vé');
    } finally {
      setLoading(false);
    }
  };

  const doExchangeRequest = async () => {
    setLoading(true);
    setError('');
    try {
      const targetCode = String(ticketData?.code || ticketCode).trim().toUpperCase();
      const targetFlightDate = exchangeDate || String(ticketData?.flightDate || '').slice(0, 10);
      const targetFlightTime = selectedNewFlight?.departTime || ticketData?.flightTime;
      const result = await api.tickets.exchange(
        targetCode,
        targetFlightDate,
        targetFlightTime,
        refundNote || 'Khách hàng yêu cầu đổi vé',
        {
          passengerNames: selectedExchangePassengers.map((item) => item.name),
          passengerTypes: selectedExchangePassengers.map((item) => item.type),
          groupPassengerTypes: passengerGroup.map((item) => item.type),
          cabinFrom: exchangeCabinFrom,
          cabinTo: exchangeCabinTo,
        },
      );
      if (result.success) {
        setSuccess('Đổi vé thành công!');
        setSceneMessage(`Đã đổi vé ${ticketData?.code} thành công!`);
        setTimeout(() => { resetStateLikeLogoClick(); onNavigate('status'); }, 2000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đổi vé thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!refundReason) { setError('Vui lòng chọn lý do hoàn vé'); return; }
    if (selectedPassengers.length === 0) { setError('Vui lòng chọn ít nhất 1 hành khách cần hoàn vé'); return; }
    // Go to bank info step
    setError('');
    setSubStage('bank-info');
  };

  const handleRefundWithBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!bankAccountHolder.trim()) { setError('Vui lòng nhập tên chủ tài khoản'); return; }
    if (!bankAccountNumber.trim()) { setError('Vui lòng nhập số tài khoản'); return; }
    if (!bankName.trim()) { setError('Vui lòng chọn ngân hàng'); return; }
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const targetCode = String(ticketData?.code || ticketCode).trim().toUpperCase();
      const result = await api.tickets.refund(targetCode, refundReason, {
        passengerNames: selectedPassengers.map((item) => item.name),
        passengerTypes: selectedPassengers.map((item) => item.type),
        groupPassengerTypes: passengerGroup.map((item) => item.type),
      });
      if (result.success) {
        setSuccess(`Hoàn vé thành công! Tiền sẽ được chuyển về tài khoản ${bankAccountNumber} (${bankAccountHolder}) trong 3-5 ngày làm việc.`);
        setSceneMessage(`Đã gửi yêu cầu hoàn vé ${targetCode} thành công!`);
        setTimeout(() => { resetStateLikeLogoClick(); onNavigate('status'); }, 3000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hoàn vé thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (selectedExchangePassengers.length === 0) { setError('Vui lòng chọn ít nhất 1 hành khách cần đổi vé'); return; }
    const targetFlightDate = exchangeDate || String(ticketData?.flightDate || '').slice(0, 10);
    const targetFlightTime = selectedNewFlight?.departTime || ticketData?.flightTime;
    if (!targetFlightDate || !targetFlightTime) { setError('Không xác định được chuyến bay mục tiêu để đổi vé'); return; }
    const targetDateTime = parseDateTime(targetFlightDate, targetFlightTime);
    if (targetDateTime.getTime() < exchangeMinDateTime.getTime()) { setError('Chuyến bay mới phải cách thời điểm hiện tại ít nhất 2 giờ'); return; }
    const hasAnyChange = Boolean(exchangeDate) || Boolean(selectedNewFlight) || exchangeCabinFrom !== exchangeCabinTo;
    if (!hasAnyChange) { setError('Vui lòng chọn ít nhất 1 thay đổi: chuyến bay hoặc hạng ghế'); return; }
    setError('');

    if (exchangePriceDifference === 0) {
      // No price difference — complete directly
      await doExchangeRequest();
    } else if (exchangePriceDifference > 0) {
      // Need to pay extra — go to QR payment
      setLoading(true);
      try {
        const targetCode = String(ticketData?.code || ticketCode).trim().toUpperCase();
        const res = await api.payments.createExtraFee(targetCode, exchangePriceDifference, 'Phí chênh lệch đổi vé');
        setExchangeTx(res.data);
        setSubStage('qr-pay');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tạo giao dịch thanh toán chênh lệch');
      } finally {
        setLoading(false);
      }
    } else {
      // Exchange gives refund — go to bank info
      setSubStage('bank-info');
    }
  };

  const handleExchangeWithBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!bankAccountHolder.trim()) { setError('Vui lòng nhập tên chủ tài khoản'); return; }
    if (!bankAccountNumber.trim()) { setError('Vui lòng nhập số tài khoản'); return; }
    if (!bankName.trim()) { setError('Vui lòng chọn ngân hàng'); return; }
    setLoading(true);
    setError('');
    try {
      await doExchangeRequest();
    } finally {
      setLoading(false);
    }
  };

  // Calculations
  const selectedFare = selectedPassengers.reduce((total, item) => total + Number(item.fare || 0), 0);
  const refundFee = selectedFare ? Math.round(selectedFare * 0.1) : 0;
  const refundAmount = selectedFare ? selectedFare - refundFee - 300000 : 0;

  const selectedExchangeFare = selectedExchangePassengers.reduce((total, item) => total + Number(item.fare || 0), 0);
  const oldBasePrice = Number(bookingMeta?.selectedFlight?.basePrice || ticketData?.price || 1);
  const targetBasePrice = Number(selectedNewFlight?.basePrice || oldBasePrice);
  const routeRatio = oldBasePrice > 0 ? targetBasePrice / oldBasePrice : 1;
  const fromMultiplier = cabinOptions.find((item) => item.value === exchangeCabinFrom)?.multiplier || 1;
  const toMultiplier = cabinOptions.find((item) => item.value === exchangeCabinTo)?.multiplier || 1;
  const cabinRatio = fromMultiplier > 0 ? toMultiplier / fromMultiplier : 1;
  const projectedExchangeFare = Math.max(0, Math.round(selectedExchangeFare * routeRatio * cabinRatio));
  const exchangeServiceFee = selectedExchangePassengers.length * 50000;
  const exchangeSettlementAmount = projectedExchangeFare - selectedExchangeFare + exchangeServiceFee;

  const exchangePriceDifference = exchangeSettlementAmount;
  const minExchangeDate = formatDateForInput(exchangeMinDateTime);

  return (
    <div className="refund-exchange-page">
      {sceneMessage && (
        <div className="scene-toast" role="status" aria-live="polite">
          {sceneMessage}
        </div>
      )}
      <div className="re-container">
        <h1 className="page-title-primary">Yêu cầu Hoàn / Đổi vé</h1>

        {!ticketData ? (
          // SEARCH SECTION
          <div className="search-section">
            <form onSubmit={handleSearchTicket} className="search-form">
              <div className="search-group">
                <input
                  type="text"
                  placeholder="Mã đặt chỗ: VN123456"
                  value={ticketCode}
                  onChange={(e) => setTicketCode(e.target.value.toUpperCase())}
                  className="search-input"
                  maxLength={10}
                />
                <button type="submit" className="search-btn">
                  {loading ? 'Đang tìm...' : 'Tra cứu vé'}
                </button>
              </div>
            </form>
            {error && <div className="error-message">{error}</div>}
          </div>
        ) : (
          // TICKET FOUND - NEW FORM-BASED LAYOUT
          <div className="ticket-form-layout">
            {error && <div className="error-message">{error}</div>}
            {success && <div className="success-message">{success}</div>}

            {/* TICKET INFO SECTION */}
            <div className="ticket-info-section">
              <div className="ticket-header">
                <h3>Yêu cầu Hoàn / Đổi vé</h3>
                <span className="ticket-meta">{ticketData.code} · Còn sạch</span>
              </div>

              <div className="flight-summary">
                <div className="flight-item">
                  <span className="flight-icon">✈️</span>
                  <span className="flight-label">Chuyến bay đi</span>
                </div>

                <div className="route-box">
                  <div className="city-pair">
                    <strong>{ticketData.departureCity}</strong>
                    <span className="arrow">→</span>
                    <strong>{ticketData.arrivalCity}</strong>
                  </div>
                  <div className="date-time">
                    <div className="info-line">
                      <span className="label">Hà Nội</span>
                      <span className="time">{ticketData.flightTime}</span>
                    </div>
                    <div className="info-line">
                      <span className="date">{new Date(ticketData.flightDate).toLocaleDateString('vi-VN')}</span>
                    </div>
                  </div>
                  <div className="date-time right">
                    <div className="info-line">
                      <span className="label">Sài Gòn</span>
                    </div>
                    <div className="info-line">
                      <span className="time">Chuyến bay</span>
                    </div>
                  </div>
                </div>
              </div>

              {bookingMeta?.tripType === 'roundTrip' && (
                <div className="flight-summary">
                  <div className="flight-item">
                    <span className="flight-icon">✈️</span>
                    <span className="flight-label">Chuyến bay về</span>
                  </div>

                  <div className="route-box">
                    <div className="city-pair">
                      <strong>{ticketData.arrivalCity}</strong>
                      <span className="arrow">→</span>
                      <strong>{ticketData.departureCity}</strong>
                    </div>
                    <div className="date-time">
                      <span className="date">{new Date(bookingMeta.returnDate).toLocaleDateString('vi-VN')}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* TAB SELECTOR - SIMPLE BUTTONS */}
            <div className="action-tabs">
              <button
                type="button"
                className={`tab-button ${selectedAction === 'refund' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedAction('refund');
                  setError('');
                }}
              >
                Hoàn vé
              </button>
              <button
                type="button"
                className={`tab-button ${selectedAction === 'exchange' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedAction('exchange');
                  setError('');
                }}
              >
                Đổi vé
              </button>
            </div>

            {/* FORM SECTION */}
            {selectedAction && (
              <div className="form-section">
                {/* BANK ACCOUNT INFO SUB-STAGE */}
                {subStage === 'bank-info' && (
                  <form onSubmit={selectedAction === 'refund' ? handleRefundWithBank : handleExchangeWithBank} className="form-layout">
                    <div className="form-step">
                      <div className="step-number">★</div>
                      <div className="step-content">
                        <h4>{selectedAction === 'refund' ? 'Thông tin tài khoản nhận tiền hoàn' : 'Thông tin tài khoản nhận tiền hoàn chênh lệch'}</h4>
                        <div className="bank-amount-notice">
                          Số tiền hoàn dự kiến: <strong>{formatCurrency(selectedAction === 'refund' ? Math.max(0, refundAmount) : Math.abs(exchangePriceDifference))}</strong>
                        </div>
                        <div className="form-group">
                          <label>Ngân hàng *</label>
                          <select className="form-select" value={bankName} onChange={e => setBankName(e.target.value)} required>
                            <option value="">-- Chọn ngân hàng --</option>
                            {['Vietcombank', 'BIDV', 'Vietinbank', 'Agribank', 'Techcombank', 'MB Bank', 'ACB', 'VPBank', 'TPBank', 'SHB', 'HDBank', 'OCB', 'SeABank', 'MSB', 'Sacombank', 'Khác'].map(b => (
                              <option key={b} value={b}>{b}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Số tài khoản *</label>
                          <input className="form-input" type="text" value={bankAccountNumber} onChange={e => setBankAccountNumber(e.target.value.replace(/\D/g, ''))} placeholder="Nhập số tài khoản" required />
                        </div>
                        <div className="form-group">
                          <label>Tên chủ tài khoản *</label>
                          <input className="form-input" type="text" value={bankAccountHolder} onChange={e => setBankAccountHolder(e.target.value.toUpperCase())} placeholder="NGUYEN VAN A" required />
                        </div>
                        <div className="form-group">
                          <label>Chi nhánh (không bắt buộc)</label>
                          <input className="form-input" type="text" value={bankBranch} onChange={e => setBankBranch(e.target.value)} placeholder="VD: Chi nhánh Hà Nội" />
                        </div>
                        <div className="refund-bank-notice">
                          Tiền sẽ được chuyển về tài khoản trên trong vòng 3–5 ngày làm việc. Vui lòng kiểm tra kỹ thông tin trước khi xác nhận.
                        </div>
                      </div>
                    </div>
                    {error && <div className="error-message">{error}</div>}
                    {success && <div className="success-message">{success}</div>}
                    <div className="form-actions">
                      <button type="button" className="btn-cancel" onClick={() => { setSubStage('form'); setError(''); }}>← Quay lại</button>
                      <button type="submit" className="btn-submit" disabled={loading}>{loading ? 'Đang xử lý...' : 'Xác nhận hoàn tiền'}</button>
                    </div>
                  </form>
                )}

                {/* QR PAYMENT SUB-STAGE for exchange deficit */}
                {subStage === 'qr-pay' && (
                  <div className="form-layout">
                    <div className="form-step">
                      <div className="step-number">★</div>
                      <div className="step-content">
                        <h4>Thanh toán chênh lệch đổi vé</h4>
                        <div className="bank-amount-notice">
                          Số tiền cần thanh toán thêm: <strong style={{color:'#2a66b8'}}>{formatCurrency(exchangePriceDifference)}</strong>
                        </div>
                        <div className="exchange-qr-box">
                          {exchangeQrImage ? (
                            <img src={exchangeQrImage} alt="QR thanh toán" style={{width:200,height:200}} />
                          ) : (
                            <div className="qr-loading-text">Đang tạo mã QR...</div>
                          )}
                        </div>
                        {exchangeQrImage && exchangeQrDecision === 'PENDING' && !exchangeProcessing && (
                          <div className="exchange-qr-status">
                            <span className="qr-spinner" />
                            Quét QR bằng điện thoại và xác nhận thanh toán...
                          </div>
                        )}
                        {(exchangeQrDecision === 'APPROVED' || exchangeProcessing) && (
                          <div className="exchange-qr-status approved">Đang hoàn tất đổi vé...</div>
                        )}
                        {exchangeQrUrl && (
                          <div className="exchange-qr-link">{exchangeQrUrl.length > 50 ? exchangeQrUrl.slice(0, 47) + '...' : exchangeQrUrl}</div>
                        )}
                      </div>
                    </div>
                    {error && <div className="error-message">{error}</div>}
                    <div className="form-actions">
                      <button type="button" className="btn-cancel" disabled={exchangeProcessing} onClick={() => { setSubStage('form'); setExchangeTx(null); setExchangeQrImage(''); setExchangeQrUrl(''); setExchangeQrDecision('PENDING'); setError(''); }}>← Quay lại</button>
                    </div>
                  </div>
                )}

                {selectedAction === 'refund' && subStage === 'form' && (
                  <form onSubmit={handleRefund} className="form-layout">
                    {/* STEP 1: PASSENGER SELECTION */}
                    <div className="form-step">
                      <div className="step-number">1</div>
                      <div className="step-content">
                        <h4>Chọn hành khách cần hoàn vé</h4>
                        <div className="form-group" style={{ marginBottom: 12 }}>
                          <label>Nhóm hành khách theo mã đặt chỗ</label>
                          <select className="form-select" value={ticketData.code} disabled>
                            <option value={ticketData.code}>{ticketData.code} - {passengerGroup.length} hành khách</option>
                          </select>
                        </div>
                        <div className="passenger-selection">
                          {passengerGroup.map((passenger, idx) => (
                            <label className="passenger-box" key={passenger.key} style={{ cursor: 'pointer' }}>
                              <div className="passenger-checkbox">
                                <input
                                  type="checkbox"
                                  name="refundPassenger"
                                  checked={selectedPassengerIndexes.includes(idx)}
                                  onChange={() => {
                                    setSelectedPassengerIndexes((prev) => {
                                      if (prev.includes(idx)) {
                                        return prev.filter((item) => item !== idx);
                                      }
                                      return [...prev, idx].sort((a, b) => a - b);
                                    });
                                  }}
                                />
                              </div>
                              <div className="passenger-details">
                                <div className="passenger-name">
                                  {passenger.name} - {passenger.type === 'adult' ? 'Người lớn' : passenger.type === 'child' ? 'Trẻ em' : 'Em bé'}
                                </div>
                                <div className="passenger-info">Giá vé: {formatCurrency(passenger.fare)}</div>
                                {passenger.email && <div className="passenger-info">Email: {passenger.email}</div>}
                                {passenger.phone && <div className="passenger-info">SĐT: {passenger.phone}</div>}
                                {passenger.dob && <div className="passenger-info">Ngày sinh: {new Date(passenger.dob).toLocaleDateString('vi-VN')}</div>}
                                {passenger.passport && <div className="passenger-info">HCCN: {passenger.passport}</div>}
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* STEP 2: REFUND REASON */}
                    <div className="form-step">
                      <div className="step-number">2</div>
                      <div className="step-content">
                        <h4>Lý do hoàn vé</h4>
                        <div className="form-group">
                          <select
                            value={refundReason}
                            onChange={(e) => setRefundReason(e.target.value)}
                            className="form-select"
                          >
                            <option value="">-- Chọn lý do hoàn vé --</option>
                            {refundReasons.map((reason) => (
                              <option key={reason.value} value={reason.value}>
                                {reason.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Thay đổi lý do nếu cần</label>
                          <div className="form-text">Ghi chú thêm chi tiết (không bắt buộc)</div>
                        </div>
                      </div>
                    </div>

                    {/* STEP 3: REFUND DETAILS */}
                    <div className="form-step">
                      <div className="step-number">3</div>
                      <div className="step-content">
                        <h4>Chi tiết hoàn tiền dự kiến</h4>
                        <div className="price-table">
                          <div className="price-row">
                            <span>
                              Giá vé ban đầu ({selectedPassengers.length > 0 ? `${selectedPassengers.length} hành khách đã chọn` : '0 hành khách'})
                            </span>
                            <strong>{formatCurrency(selectedFare)}</strong>
                          </div>
                          <div className="price-row">
                            <span>Thuê & phí hủy bay (không hoàn lại)</span>
                            <strong>- {formatCurrency(refundFee)}</strong>
                          </div>
                          <div className="price-row">
                            <span>Phí xử lý hoàn vé</span>
                            <strong>- 300,000 đ</strong>
                          </div>
                          <div className="price-row total">
                            <span>Số tiền hoàn thực tế</span>
                            <strong>{formatCurrency(Math.max(0, refundAmount))}</strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* ACTION BUTTONS */}
                    <div className="form-actions">
                      <button
                        type="button"
                        className="btn-cancel"
                        onClick={() => setSelectedAction(null)}
                      >
                        Quay lại
                      </button>
                      <button type="submit" className="btn-submit" disabled={loading}>
                        {loading ? 'Đang xử lý...' : 'Tiếp tục →'}
                      </button>
                    </div>
                  </form>
                )}

                {selectedAction === 'exchange' && subStage === 'form' && (
                  <form onSubmit={handleExchange} className="form-layout">
                    {/* STEP 1: PASSENGER SELECTION */}
                    <div className="form-step">
                      <div className="step-number">1</div>
                      <div className="step-content">
                        <h4>Chọn hành khách cần đổi vé</h4>
                        <div className="passenger-selection">
                          {passengerGroup.map((passenger, idx) => (
                            <label className="passenger-box" key={`exchange-${passenger.key}`} style={{ cursor: 'pointer' }}>
                              <div className="passenger-checkbox">
                                <input
                                  type="checkbox"
                                  name="exchangePassenger"
                                  checked={selectedExchangePassengerIndexes.includes(idx)}
                                  onChange={() => {
                                    setSelectedExchangePassengerIndexes((prev) => {
                                      if (prev.includes(idx)) return prev.filter((item) => item !== idx);
                                      return [...prev, idx].sort((a, b) => a - b);
                                    });
                                  }}
                                />
                              </div>
                              <div className="passenger-details">
                                <div className="passenger-name">
                                  {passenger.name} - {passenger.type === 'adult' ? 'Người lớn' : passenger.type === 'child' ? 'Trẻ em' : 'Em bé'}
                                </div>
                                <div className="passenger-info">Giá vé hiện tại: {formatCurrency(passenger.fare)}</div>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* STEP 2: EXCHANGE DATE */}
                    <div className="form-step">
                      <div className="step-number">2</div>
                      <div className="step-content">
                        <h4>Tùy chọn đổi chỗ ngồi / hạng ghế</h4>
                        <div className="form-group" style={{ marginBottom: 10 }}>
                          <label>Hạng hiện tại</label>
                          <select
                            value={exchangeCabinFrom}
                            onChange={(e) => setExchangeCabinFrom(e.target.value as 'economy' | 'business' | 'first')}
                            className="form-select"
                          >
                            {cabinOptions.map((item) => (
                              <option key={`from-${item.value}`} value={item.value}>{item.label}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group" style={{ marginBottom: 10 }}>
                          <label>Hạng muốn đổi sang</label>
                          <select
                            value={exchangeCabinTo}
                            onChange={(e) => setExchangeCabinTo(e.target.value as 'economy' | 'business' | 'first')}
                            className="form-select"
                          >
                            {cabinOptions.map((item) => (
                              <option key={`to-${item.value}`} value={item.value}>{item.label}</option>
                            ))}
                          </select>
                        </div>
                        <h4>Lý do đổi vé</h4>
                        <div className="form-group">
                          <label>Thay đổi lý do nếu cần</label>
                          <textarea
                            value={refundNote}
                            onChange={(e) => setRefundNote(e.target.value)}
                            placeholder="Ghi chú thêm chi tiết (không bắt buộc)"
                            rows={2}
                            className="form-textarea"
                          />
                        </div>
                      </div>
                    </div>

                    {/* STEP 3: FLIGHT SELECTION */}
                    <div className="form-step">
                      <div className="step-number">3</div>
                      <div className="step-content">
                        <h4>Chọn chuyến bay mới</h4>
                        <div className="form-text" style={{ marginBottom: 8 }}>
                          Chuyến bay mới phải cách thời điểm hiện tại ít nhất {EXCHANGE_MIN_NOTICE_HOURS} giờ. Hiện có {availableExchangeDates.length} ngày bay khả dụng.
                        </div>
                        <div className="form-group">
                          <label>Ngày bay mới</label>
                          <input
                            type="date"
                            value={exchangeDate}
                            onChange={(e) => {
                              setExchangeDate(e.target.value);
                              setSelectedNewFlight(null);
                            }}
                            min={minExchangeDate}
                            className="form-input"
                          />
                        </div>

                        {exchangeDate && availableFlights.length > 0 && (
                          <div className="flights-list">
                            {availableFlights.map((flight) => (
                              <label key={flight.id} className="flight-radio">
                                <input
                                  type="radio"
                                  name="flight"
                                  checked={selectedNewFlight?.id === flight.id}
                                  onChange={() => setSelectedNewFlight(flight)}
                                />
                                <span className="flight-option-text">
                                  <strong>{new Date(flight.flightDate).toLocaleDateString('vi-VN')} · {flight.departTime}</strong> - {formatCurrency(flight.basePrice)} ({flight.airline})
                                </span>
                              </label>
                            ))}
                          </div>
                        )}

                        {exchangeDate && availableFlights.length === 0 && (
                          <div className="empty-message">Không có chuyến bay khả dụng cho ngày này</div>
                        )}
                      </div>
                    </div>

                    {/* STEP 4: EXCHANGE DETAILS */}
                    {(selectedExchangePassengers.length > 0 || selectedNewFlight || exchangeCabinFrom !== exchangeCabinTo) && (
                      <div className="form-step">
                        <div className="step-number">4</div>
                        <div className="step-content">
                          <h4>Chi tiết chênh lệch giá</h4>
                          <div className="price-table">
                            <div className="price-row">
                              <span>Giá vé hiện tại ({selectedExchangePassengers.length} khách)</span>
                              <strong>{formatCurrency(selectedExchangeFare)}</strong>
                            </div>
                            <div className="price-row">
                              <span>Giá dự kiến sau đổi chuyến/hạng</span>
                              <strong>{formatCurrency(projectedExchangeFare)}</strong>
                            </div>
                            <div className="price-row">
                              <span>Phí xử lý đổi vé ({selectedExchangePassengers.length} x 50.000đ)</span>
                              <strong>{formatCurrency(exchangeServiceFee)}</strong>
                            </div>
                            <div className={`price-row ${exchangePriceDifference >= 0 ? 'positive' : 'negative'}`}>
                              <span>Chênh lệch giá</span>
                              <strong>
                                {exchangePriceDifference > 0 ? '+ ' : ''}
                                {formatCurrency(Math.abs(exchangePriceDifference))}
                              </strong>
                            </div>
                            <div className="price-row total">
                              <span>Số tiền thanh toán thêm</span>
                              <strong>
                                {exchangePriceDifference > 0
                                  ? formatCurrency(exchangePriceDifference)
                                  : `Hoàn lại ${formatCurrency(Math.abs(exchangePriceDifference))}`}
                              </strong>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ACTION BUTTONS */}
                    <div className="form-actions">
                      <button
                        type="button"
                        className="btn-cancel"
                        onClick={() => setSelectedAction(null)}
                      >
                        Quay lại
                      </button>
                      <button type="submit" className="btn-submit" disabled={loading}>
                        {loading ? 'Đang xử lý...' : exchangePriceDifference > 0 ? 'Tiếp tục thanh toán →' : exchangePriceDifference < 0 ? 'Tiếp tục nhập tài khoản →' : 'Gửi yêu cầu đổi vé'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
