import { useEffect, useMemo, useState } from "react";
import "../styles/Booking.css";
import { api } from "../lib/api";
import { saveBookingSnapshot } from "../lib/bookingSnapshot";
import {
  PROMOTION_RULES,
  evaluatePromotion,
  normalizePromotionCode,
} from "../lib/promotions";

interface BookingPageProps {
  onNavigate: (page: string) => void;
}

interface FlightOption {
  id: string;
  airline: "Vietnam Airlines" | "Vietjet Air" | "Bamboo Airways";
  departure: string;
  arrival: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  basePrice: number;
  stops: number;
}

interface SeatOption {
  code: string;
  name: string;
  description: string;
  surcharge: number;
}

type SeatTier = "standard" | "flex" | "priority";

interface SeatLayoutCell {
  seatNumber: string;
  tier: SeatTier;
  occupied: boolean;
  row: number;
  column: string;
}

const cabinMultipliers: Record<string, number> = {
  economy: 1.0,
  business: 1.5,
  firstClass: 2.0,
};

const seatOptionsByAirline: Record<string, SeatOption[]> = {
  "Vietnam Airlines": [
    {
      code: "VN-SAVER",
      name: "Saver Seat",
      description: "Ghế tiêu chuẩn, chọn chỗ ngồi trước miễn phí 1 lần.",
      surcharge: 0,
    },
    {
      code: "VN-FLEX",
      name: "Flex Seat",
      description: "Ghế gần cửa lên xuống, đổi chuyến linh hoạt hơn.",
      surcharge: 120000,
    },
    {
      code: "VN-PRIORITY",
      name: "Priority Comfort",
      description: "Ghế ưu tiên hàng trước, ưu tiên lên máy bay.",
      surcharge: 220000,
    },
  ],
  "Vietjet Air": [
    {
      code: "VJ-ECO",
      name: "Eco Seat",
      description: "Ghế tiết kiệm tiêu chuẩn, tối ưu chi phí.",
      surcharge: 0,
    },
    {
      code: "VJ-DELUXE",
      name: "Deluxe Seat",
      description: "Ghế chân rộng hơn, ưu tiên quầy thủ tục.",
      surcharge: 90000,
    },
    {
      code: "VJ-SKYBOSS",
      name: "Sky Priority Seat",
      description: "Ghế rộng và gói dịch vụ linh hoạt kèm hành lý.",
      surcharge: 180000,
    },
  ],
  "Bamboo Airways": [
    {
      code: "QH-SMART",
      name: "Smart Seat",
      description: "Ghế tiêu chuẩn, phù hợp di chuyển ngắn.",
      surcharge: 0,
    },
    {
      code: "QH-PLUS",
      name: "Plus Seat",
      description: "Ghế trung tâm thân máy bay, êm và ổn định.",
      surcharge: 100000,
    },
    {
      code: "QH-BUS",
      name: "Business Zone Seat",
      description: "Ghế vùng ưu tiên với quyền lợi phục vụ nhanh.",
      surcharge: 210000,
    },
  ],
};

const seatColumns = ["A", "B", "C", "D", "E", "F"];

const seatPackageTierByCode: Record<string, SeatTier> = {
  "VN-SAVER": "standard",
  "VJ-ECO": "standard",
  "QH-SMART": "standard",
  "VN-FLEX": "flex",
  "VJ-DELUXE": "flex",
  "QH-PLUS": "flex",
  "VN-PRIORITY": "priority",
  "VJ-SKYBOSS": "priority",
  "QH-BUS": "priority",
};

const seatTierLabel: Record<SeatTier, string> = {
  standard: "Tiêu chuẩn",
  flex: "Linh hoạt",
  priority: "Ưu tiên",
};

const seatTierHint: Record<SeatTier, string> = {
  standard: "Ghế khu vực tiêu chuẩn",
  flex: "Ghế trung tâm, linh hoạt",
  priority: "Ghế hàng trước/ưu tiên",
};

const resolveSeatTierByRow = (row: number): SeatTier => {
  if (row <= 3) return "priority";
  if (row <= 8) return "flex";
  return "standard";
};

const resolvePackageTier = (seatCode?: string): SeatTier => {
  if (!seatCode) return "standard";
  return seatPackageTierByCode[seatCode] || "standard";
};

const resolveAllowedSeatTiers = (seatCode?: string): SeatTier[] => {
  const tier = resolvePackageTier(seatCode);
  if (tier === "priority") return ["standard", "flex", "priority"];
  if (tier === "flex") return ["standard", "flex"];
  return ["standard"];
};

const buildSeatLayout = (flightId: string): SeatLayoutCell[] => {
  const hash = flightId
    .split("")
    .reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const seats: SeatLayoutCell[] = [];

  for (let row = 1; row <= 20; row += 1) {
    for (let colIndex = 0; colIndex < seatColumns.length; colIndex += 1) {
      const column = seatColumns[colIndex];
      const seatNumber = `${row}${column}`;
      const tier = resolveSeatTierByRow(row);
      const occupied = (hash + row * 11 + colIndex * 17) % 9 === 0;

      seats.push({
        seatNumber,
        tier,
        occupied,
        row,
        column,
      });
    }
  }

  return seats;
};

const formatCurrency = (price: number) => `${price.toLocaleString("vi-VN")} đ`;

const airportCityMap: Record<string, string> = {
  HAN: "Ha Noi",
  SGN: "TP HCM",
  DAD: "Da Nang",
  PQC: "Phu Quoc",
  CXR: "Nha Trang",
  BKK: "Bangkok",
};

const weekdayShortMap = ["CN", "Th 2", "Th 3", "Th 4", "Th 5", "Th 6", "Th 7"];

const formatFlightDate = (isoDate: string): string => {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;

  const weekday = weekdayShortMap[date.getDay()] || "";
  return `${weekday}, ${date.getDate()} thg ${date.getMonth() + 1} ${date.getFullYear()}`;
};

interface PassengerInfo {
  name: string;
  email: string;
  phone: string;
  dob: string;
  passport: string;
  gender: "male" | "female";
}

type PassengerType = "adult" | "child" | "infant";

const passengerTypeLabels: Record<PassengerType, string> = {
  adult: "Người lớn",
  child: "Trẻ em",
  infant: "Em bé",
};

interface AgeConfirmDialog {
  passengerIndex: number;
  passengerArrayIndex: number | null;
  dob: string;
  expectedType: PassengerType;
  detectedType: PassengerType;
}

type PendingAgeConfirmAction = "goStep2" | "goStep4" | "checkout" | null;

const defaultPassengerInfo: PassengerInfo = {
  name: "",
  email: "",
  phone: "",
  dob: "",
  passport: "",
  gender: "male",
};

export const BookingPage = ({ onNavigate }: BookingPageProps) => {
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [bookingCode, setBookingCode] = useState(
    localStorage.getItem("currentTicketCode") || "---",
  );

  const [contactInfo, setContactInfo] = useState<PassengerInfo>(() => {
    const draft = localStorage.getItem("bookingDraft");
    if (draft) {
      try {
        const parsed = JSON.parse(draft);
        return parsed.contactInfo || { ...defaultPassengerInfo };
      } catch {
        // fall through to default object
      }
    }

    return { ...defaultPassengerInfo };
  });

  const [passengers, setPassengers] = useState<PassengerInfo[]>([]);
  const [activePassengerIndex, setActivePassengerIndex] = useState(0);
  const [passengerTypeOverrides, setPassengerTypeOverrides] = useState<
    Record<number, PassengerType>
  >({});
  const [ageConfirmDialog, setAgeConfirmDialog] =
    useState<AgeConfirmDialog | null>(null);
  const [pendingAgeConfirmAction, setPendingAgeConfirmAction] =
    useState<PendingAgeConfirmAction>(null);

  const searchContext = useMemo(() => {
    const raw = localStorage.getItem("activeSearchParams");
    if (!raw) {
      return {
        tripType: "oneWay",
        from: "HAN",
        to: "SGN",
        departDate: new Date().toISOString().split("T")[0],
        returnDate: null,
        cabin: "economy",
        passengerDetails: { adult: 1, child: 0, infant: 0, total: 1 },
      };
    }

    try {
      const parsed = JSON.parse(raw);
      const detail = parsed?.passengerDetails || {
        adult: parsed?.passengers || 1,
        child: 0,
        infant: 0,
        total: parsed?.passengers || 1,
      };
      const normalizedDetail = {
        adult: Number(detail.adult) || 1,
        child: Number(detail.child) || 0,
        infant: Number(detail.infant) || 0,
        total: 0,
      };
      normalizedDetail.total =
        normalizedDetail.adult +
        normalizedDetail.child +
        normalizedDetail.infant;

      return {
        tripType: parsed?.tripType || "oneWay",
        from: parsed?.from || "HAN",
        to: parsed?.to || "SGN",
        departDate:
          parsed?.departDate || new Date().toISOString().split("T")[0],
        returnDate: parsed?.returnDate || null,
        cabin: parsed?.cabin || "economy",
        passengerDetails: normalizedDetail,
      };
    } catch {
      return {
        tripType: "oneWay",
        from: "HAN",
        to: "SGN",
        departDate: new Date().toISOString().split("T")[0],
        returnDate: null,
        cabin: "economy",
        passengerDetails: { adult: 1, child: 0, infant: 0, total: 1 },
      };
    }
  }, []);

  const [selectedFlight] = useState<FlightOption | null>(() => {
    const raw = localStorage.getItem("selectedFlight");
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return {
        id: parsed.id,
        airline: parsed.airline,
        departure: parsed.departure,
        arrival: parsed.arrival,
        departTime: parsed.departTime,
        arriveTime: parsed.arriveTime,
        duration: parsed.duration,
        basePrice: parsed.basePrice || parsed.price,
        stops: parsed.stops || 0,
      };
    } catch {
      return null;
    }
  });

  const [selectedSeat, setSelectedSeat] = useState<SeatOption | null>(null);
  const [selectedSeatPositions, setSelectedSeatPositions] = useState<string[]>(
    [],
  );
  const [promoInput, setPromoInput] = useState(
    () => localStorage.getItem("activePromotionCode") || "",
  );
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(
    () => {
      const stored = localStorage.getItem("activePromotionCode");
      return stored ? normalizePromotionCode(stored) : null;
    },
  );
  const [promoFeedback, setPromoFeedback] = useState("");

  const fromAirportCode = selectedFlight?.departure || searchContext.from;
  const toAirportCode = selectedFlight?.arrival || searchContext.to;
  const fromCity = airportCityMap[fromAirportCode] || fromAirportCode;
  const toCity = airportCityMap[toAirportCode] || toAirportCode;
  const tripDirectionLabel =
    searchContext.tripType === "roundTrip" &&
    fromAirportCode === searchContext.to
      ? "Chuyến bay về"
      : "Chuyến bay đi";
  const stopLabel =
    (selectedFlight?.stops || 0) === 0
      ? "Bay thẳng"
      : `${selectedFlight?.stops} điểm dừng`;
  const flightDateLabel = formatFlightDate(searchContext.departDate);
  const activeSeatOptions =
    seatOptionsByAirline[selectedFlight?.airline || ""] || [];
  const seatLayout = useMemo(
    () => buildSeatLayout(selectedFlight?.id || "NO-FLIGHT"),
    [selectedFlight?.id],
  );
  const seatRows = useMemo(() => {
    const grouped = new Map<number, SeatLayoutCell[]>();

    seatLayout.forEach((seat) => {
      const rowSeats = grouped.get(seat.row) || [];
      rowSeats.push(seat);
      grouped.set(seat.row, rowSeats);
    });

    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [seatLayout]);
  const allowedSeatTiers = useMemo(
    () => resolveAllowedSeatTiers(selectedSeat?.code),
    [selectedSeat?.code],
  );
  const selectableSeatSet = useMemo(() => {
    return new Set(
      seatLayout
        .filter(
          (seat) => !seat.occupied && allowedSeatTiers.includes(seat.tier),
        )
        .map((seat) => seat.seatNumber),
    );
  }, [seatLayout, allowedSeatTiers]);
  // Initialize passengers array when total passenger count changes
  useEffect(() => {
    const count = searchContext.passengerDetails.total;
    // Hành khách 1 = contactInfo, nên chỉ tạo từ hành khách 2 trở đi (count - 1 passengers)
    const passengersCount = Math.max(0, count - 1);
    let newPassengers = [...passengers];

    // Create passenger forms for each passenger (2 onwards)
    if (newPassengers.length < passengersCount) {
      // Add more passengers
      for (let i = newPassengers.length; i < passengersCount; i++) {
        newPassengers.push({ ...defaultPassengerInfo });
      }
    } else if (newPassengers.length > passengersCount) {
      // Remove excess passengers
      newPassengers = newPassengers.slice(0, passengersCount);
    }

    setPassengers(newPassengers);
  }, [searchContext.passengerDetails.total]);

  useEffect(() => {
    if (passengers.length === 0) {
      setActivePassengerIndex(0);
      return;
    }

    if (activePassengerIndex > passengers.length - 1) {
      setActivePassengerIndex(passengers.length - 1);
    }
  }, [passengers.length, activePassengerIndex]);

  useEffect(() => {
    const totalCount = searchContext.passengerDetails.total;
    setPassengerTypeOverrides((prev) => {
      const next = Object.entries(prev).reduce<Record<number, PassengerType>>(
        (acc, [key, value]) => {
          const index = Number(key);
          if (index < totalCount) {
            acc[index] = value;
          }
          return acc;
        },
        {},
      );
      return next;
    });
  }, [searchContext.passengerDetails.total]);

  // Save booking draft
  useEffect(() => {
    localStorage.setItem(
      "bookingDraft",
      JSON.stringify({ contactInfo, passengers }),
    );
  }, [contactInfo, passengers]);

  // Set default seat
  useEffect(() => {
    const flight = selectedFlight;
    if (!flight) return;
    const defaultSeat = seatOptionsByAirline[flight.airline]?.[0] || null;
    setSelectedSeat(defaultSeat);
  }, [selectedFlight]);

  const plannedPassengerTypes = useMemo<PassengerType[]>(() => {
    const plan: PassengerType[] = [];
    for (let i = 0; i < searchContext.passengerDetails.adult; i++)
      plan.push("adult");
    for (let i = 0; i < searchContext.passengerDetails.child; i++)
      plan.push("child");
    for (let i = 0; i < searchContext.passengerDetails.infant; i++)
      plan.push("infant");
    return plan;
  }, [searchContext.passengerDetails]);

  const resolvedPassengerTypes = useMemo<PassengerType[]>(() => {
    return plannedPassengerTypes.map(
      (type, index) => passengerTypeOverrides[index] || type,
    );
  }, [plannedPassengerTypes, passengerTypeOverrides]);

  const passengerDetails = useMemo(() => {
    return resolvedPassengerTypes.reduce(
      (acc, type) => {
        acc[type] += 1;
        acc.total += 1;
        return acc;
      },
      { adult: 0, child: 0, infant: 0, total: 0 },
    );
  }, [resolvedPassengerTypes]);

  const isRoundTrip =
    searchContext.tripType === "roundTrip" && Boolean(searchContext.returnDate);
  const cabinMultiplier = cabinMultipliers[searchContext.cabin] || 1;

  const chargeableUnits =
    passengerDetails.adult * 1 +
    passengerDetails.child * 0.75 +
    passengerDetails.infant * 0.1;

  const seatChargeUnits = passengerDetails.adult + passengerDetails.child;
  const requiredSeatCount = Math.max(seatChargeUnits, 1);

  useEffect(() => {
    setSelectedSeatPositions((prev) => {
      const filtered = prev.filter((seatNo) => selectableSeatSet.has(seatNo));
      const limited = filtered.slice(0, requiredSeatCount);
      if (
        limited.length === prev.length &&
        limited.every((seatNo, index) => seatNo === prev[index])
      ) {
        return prev;
      }
      return limited;
    });
  }, [selectableSeatSet, requiredSeatCount]);

  const calculateFare = (
    flight: FlightOption | null,
    seat: SeatOption | null,
  ) => {
    if (!flight) {
      return {
        outboundPrice: 0,
        returnPrice: 0,
        seatFee: 0,
        subTotal: 0,
        taxFee: 0,
        finalTotal: 0,
      };
    }

    const outboundPrice = Math.round(
      flight.basePrice * cabinMultiplier * (chargeableUnits || 1),
    );
    const returnPrice = isRoundTrip ? Math.round(outboundPrice * 0.8) : 0;
    const seatFee = (seat?.surcharge || 0) * Math.max(seatChargeUnits, 1);
    const subTotal = outboundPrice + returnPrice + seatFee;
    const taxFee = Math.round(subTotal * 0.1);
    const finalTotal = subTotal + taxFee;

    return {
      outboundPrice,
      returnPrice,
      seatFee,
      subTotal,
      taxFee,
      finalTotal,
    };
  };

  const fare = calculateFare(selectedFlight, selectedSeat);

  const appliedPromotion = useMemo(() => {
    if (!appliedPromoCode) return null;

    return evaluatePromotion(appliedPromoCode, {
      tripType: searchContext.tripType,
      cabin: searchContext.cabin,
      departDate: searchContext.departDate,
      adult: passengerDetails.adult,
      child: passengerDetails.child,
      infant: passengerDetails.infant,
      totalBeforeDiscount: fare.finalTotal,
    });
  }, [appliedPromoCode, searchContext, passengerDetails, fare.finalTotal]);

  const discountAmount = appliedPromotion?.eligible
    ? appliedPromotion.discountAmount
    : 0;
  const payableTotal = Math.max(0, fare.finalTotal - discountAmount);

  const eligiblePromotionOptions = useMemo(() => {
    return PROMOTION_RULES.map((rule) =>
      evaluatePromotion(rule.code, {
        tripType: searchContext.tripType,
        cabin: searchContext.cabin,
        departDate: searchContext.departDate,
        adult: passengerDetails.adult,
        child: passengerDetails.child,
        infant: passengerDetails.infant,
        totalBeforeDiscount: fare.finalTotal,
      }),
    ).filter(
      (item): item is NonNullable<ReturnType<typeof evaluatePromotion>> =>
        Boolean(item && item.eligible),
    );
  }, [searchContext, passengerDetails, fare.finalTotal]);

  const isValidPhone = /^\d{10}$/.test(contactInfo.phone);
  const isValidCitizenId = /^\d{12}$/.test(contactInfo.passport);
  const todayDateStr = new Date().toISOString().split("T")[0];
  const customerName = contactInfo.name || "Khách hàng";
  const activePassenger = passengers[activePassengerIndex] || null;
  const activePassengerNumber = activePassengerIndex + 2;

  const getPassengerLabelByIndex = (index: number) => {
    const type = resolvedPassengerTypes[index] || "adult";
    return passengerTypeLabels[type];
  };

  const updatePassengerField = (
    index: number,
    field: keyof PassengerInfo,
    value: string | PassengerInfo["gender"],
  ) => {
    setPassengers((prev) => {
      const next = [...prev];
      if (!next[index]) {
        return prev;
      }
      next[index] = {
        ...next[index],
        [field]: value,
      };
      return next;
    });
  };

  const calculateAgeFromDob = (dob: string) => {
    const today = new Date();
    const dobDate = new Date(dob);
    let age = today.getFullYear() - dobDate.getFullYear();
    const monthDiff = today.getMonth() - dobDate.getMonth();
    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < dobDate.getDate())
    ) {
      age -= 1;
    }
    return age;
  };

  const resolvePassengerTypeFromDob = (dob: string): PassengerType => {
    const age = calculateAgeFromDob(dob);
    if (age < 2) return "infant";
    if (age < 12) return "child";
    return "adult";
  };

  const removePassengerTypeOverride = (index: number) => {
    setPassengerTypeOverrides((prev) => {
      if (!(index in prev)) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
  };

  const queueAgeTypeConfirmation = (
    passengerIndex: number,
    dob: string,
    passengerArrayIndex: number | null,
  ) => {
    if (!dob) {
      removePassengerTypeOverride(passengerIndex);
      return null;
    }

    const expectedType = plannedPassengerTypes[passengerIndex] || "adult";
    const detectedType = resolvePassengerTypeFromDob(dob);

    if (expectedType === detectedType) {
      removePassengerTypeOverride(passengerIndex);
      return null;
    }

    setAgeConfirmDialog((current) => {
      if (
        current &&
        current.passengerIndex === passengerIndex &&
        current.dob === dob &&
        current.detectedType === detectedType
      ) {
        return current;
      }

      return {
        passengerIndex,
        passengerArrayIndex,
        dob,
        expectedType,
        detectedType,
      };
    });

    return `Vui lòng xác nhận ngày sinh của hành khách ${passengerIndex + 1}.`;
  };

  const handleConfirmAgeType = () => {
    if (!ageConfirmDialog) return;
    setPassengerTypeOverrides((prev) => ({
      ...prev,
      [ageConfirmDialog.passengerIndex]: ageConfirmDialog.detectedType,
    }));
    setAgeConfirmDialog(null);
    setError("");
  };

  const handleRejectAgeType = () => {
    if (!ageConfirmDialog) return;

    const { passengerIndex, passengerArrayIndex } = ageConfirmDialog;
    removePassengerTypeOverride(passengerIndex);

    if (passengerArrayIndex === null) {
      setContactInfo((prev) => ({ ...prev, dob: "" }));
    } else {
      setPassengers((prev) => {
        const next = [...prev];
        if (next[passengerArrayIndex]) {
          next[passengerArrayIndex] = { ...next[passengerArrayIndex], dob: "" };
        }
        return next;
      });
    }

    setAgeConfirmDialog(null);
    setError(
      `Vui lòng nhập lại ngày sinh cho hành khách ${passengerIndex + 1}.`,
    );
    setPendingAgeConfirmAction(null);
  };

  useEffect(() => {
    if (ageConfirmDialog) return;
    if (!pendingAgeConfirmAction) return;

    const action = pendingAgeConfirmAction;
    setPendingAgeConfirmAction(null);

    if (action === "goStep2") {
      goStep2();
      return;
    }

    if (action === "goStep4") {
      goStep4();
      return;
    }

    if (action === "checkout") {
      handleHoldSeatAndCheckout();
    }
  }, [ageConfirmDialog, pendingAgeConfirmAction]);

  const validateContactInfo = () => {
    if (
      !contactInfo.name ||
      !contactInfo.email ||
      !contactInfo.phone ||
      !contactInfo.dob ||
      !contactInfo.passport
    ) {
      return "Vui lòng điền đầy đủ các trường bắt buộc cho thông tin liên hệ";
    }

    if (!isValidPhone) {
      return "Số điện thoại phải đủ đúng 10 chữ số";
    }

    if (!isValidCitizenId) {
      return "Số CCCD phải đúng 12 chữ số";
    }

    if (contactInfo.dob > todayDateStr) {
      return "Ngày sinh của khách hàng không được lớn hơn ngày hiện tại";
    }

    const dobValidation = queueAgeTypeConfirmation(0, contactInfo.dob, null);
    if (dobValidation) {
      return dobValidation;
    }

    return null;
  };

  useEffect(() => {
    if (!appliedPromoCode || !appliedPromotion) return;
    if (appliedPromotion.eligible) return;

    setPromoFeedback(
      appliedPromotion.reason ||
        `Mã ${appliedPromoCode} không còn đủ điều kiện.`,
    );
    setAppliedPromoCode(null);
    localStorage.removeItem("activePromotionCode");
  }, [appliedPromoCode, appliedPromotion]);

  const handleApplyPromotionCode = () => {
    const normalizedCode = normalizePromotionCode(promoInput);
    if (!normalizedCode) {
      setPromoFeedback("Vui lòng nhập mã ưu đãi.");
      return;
    }

    if (normalizedCode === "BIZFLEX" && searchContext.cabin === "economy") {
      setAppliedPromoCode(null);
      localStorage.removeItem("activePromotionCode");
      setPromoFeedback(
        "Mã BIZFLEX chỉ áp dụng cho hạng Thương gia hoặc Hạng nhất. Hạng hiện tại của bạn là Phổ thông.",
      );
      return;
    }

    const result = evaluatePromotion(normalizedCode, {
      tripType: searchContext.tripType,
      cabin: searchContext.cabin,
      departDate: searchContext.departDate,
      adult: passengerDetails.adult,
      child: passengerDetails.child,
      infant: passengerDetails.infant,
      totalBeforeDiscount: fare.finalTotal,
    });

    if (!result) {
      setPromoFeedback(`Mã ${normalizedCode} không tồn tại.`);
      return;
    }

    if (!result.eligible) {
      setAppliedPromoCode(null);
      localStorage.removeItem("activePromotionCode");
      setPromoFeedback(
        result.reason || `Mã ${normalizedCode} chưa đủ điều kiện.`,
      );
      return;
    }

    setAppliedPromoCode(result.code);
    localStorage.setItem("activePromotionCode", result.code);
    setPromoInput(result.code);
    setPromoFeedback(
      `Đã áp dụng mã ${result.code}: giảm ${formatCurrency(result.discountAmount)}.`,
    );
  };

  const handleRemovePromotionCode = () => {
    setAppliedPromoCode(null);
    setPromoInput("");
    setPromoFeedback("Da bo ma uu dai hien tai.");
    localStorage.removeItem("activePromotionCode");
  };

  const validateAllPassengers = () => {
    // Hành khách 1 = contactInfo (tự động), không cần validate
    // Kiểm tra hành khách 2+
    for (let i = 0; i < passengers.length; i++) {
      const p = passengers[i];
      if (!p.name || !p.dob || !p.gender || !p.passport) {
        return `Vui lòng điền đầy đủ thông tin hành khách ${i + 2}`;
      }
      if (!/^\d{12}$/.test(p.passport)) {
        return `Số CCCD của hành khách ${i + 2} phải đúng 12 chữ số`;
      }
      if (p.dob > todayDateStr) {
        return `Ngày sinh của hành khách ${i + 2} không được lớn hơn ngày hiện tại`;
      }
      const dobValidation = queueAgeTypeConfirmation(i + 1, p.dob, i);
      if (dobValidation) {
        return dobValidation;
      }
    }
    return null;
  };

  const goStep2 = () => {
    if (ageConfirmDialog) {
      setError(
        `Vui lòng xác nhận ngày sinh của hành khách ${ageConfirmDialog.passengerIndex + 1}.`,
      );
      setPendingAgeConfirmAction("goStep2");
      return;
    }

    const contactValidation = validateContactInfo();
    if (contactValidation) {
      setError(contactValidation);
      if (contactValidation.includes("Vui lòng xác nhận ngày sinh")) {
        setPendingAgeConfirmAction("goStep2");
      }
      return;
    }

    const passengerValidation = validateAllPassengers();
    if (passengerValidation) {
      setError(passengerValidation);
      if (passengerValidation.includes("Vui lòng xác nhận ngày sinh")) {
        setPendingAgeConfirmAction("goStep2");
      }
      return;
    }

    setError("");
    setCurrentStep(2);
  };

  const goStep3 = () => {
    if (!selectedSeat) {
      setError("Vui lòng chọn gói ghế trước khi tiếp tục");
      return;
    }
    if (selectedSeatPositions.length < requiredSeatCount) {
      setError(
        `Vui lòng chọn đủ ${requiredSeatCount} ghế phù hợp trước khi tiếp tục`,
      );
      return;
    }
    setError("");
    setCurrentStep(3);
  };

  const goStep4 = () => {
    if (ageConfirmDialog) {
      setError(
        `Vui lòng xác nhận ngày sinh của hành khách ${ageConfirmDialog.passengerIndex + 1}.`,
      );
      setPendingAgeConfirmAction("goStep4");
      return;
    }

    const contactValidation = validateContactInfo();
    if (contactValidation) {
      setError(contactValidation);
      if (contactValidation.includes("Vui lòng xác nhận ngày sinh")) {
        setPendingAgeConfirmAction("goStep4");
      }
      return;
    }

    const passengerValidation = validateAllPassengers();
    if (passengerValidation) {
      setError(passengerValidation);
      if (passengerValidation.includes("Vui lòng xác nhận ngày sinh")) {
        setPendingAgeConfirmAction("goStep4");
      }
      return;
    }

    if (!selectedSeat) {
      setError("Vui lòng chọn gói ghế trước khi tiếp tục");
      return;
    }
    if (selectedSeatPositions.length < requiredSeatCount) {
      setError(
        `Vui lòng chọn đủ ${requiredSeatCount} ghế phù hợp trước khi tiếp tục`,
      );
      return;
    }

    setError("");
    setCurrentStep(4);
  };

  const handleHoldSeatAndCheckout = async () => {
    if (loading) {
      setError("Hệ thống đang xử lý giữ chỗ, vui lòng đợi.");
      return;
    }

    if (ageConfirmDialog) {
      setError(
        `Vui lòng xác nhận ngày sinh của hành khách ${ageConfirmDialog.passengerIndex + 1}.`,
      );
      setPendingAgeConfirmAction("checkout");
      return;
    }

    if (
      !selectedFlight ||
      !selectedSeat ||
      selectedSeatPositions.length < requiredSeatCount
    ) {
      setError(
        `Không tìm thấy đầy đủ thông tin chuyến bay, gói ghế hoặc ${requiredSeatCount} vị trí ghế`,
      );
      return;
    }

    const contactValidation = validateContactInfo();
    if (contactValidation) {
      setError(contactValidation);
      if (contactValidation.includes("Vui lòng xác nhận ngày sinh")) {
        setPendingAgeConfirmAction("checkout");
      }
      return;
    }

    const passengerValidation = validateAllPassengers();
    if (passengerValidation) {
      setError(passengerValidation);
      if (passengerValidation.includes("Vui lòng xác nhận ngày sinh")) {
        setPendingAgeConfirmAction("checkout");
      }
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await api.tickets.create({
        passenger: contactInfo.name,
        email: contactInfo.email,
        phone: contactInfo.phone,
        dob: contactInfo.dob,
        passport: contactInfo.passport,
        price: payableTotal,
        flightDate: searchContext.departDate,
        flightTime: selectedFlight.departTime,
        departureCity: selectedFlight.departure,
        arrivalCity: selectedFlight.arrival,
        status: "HELD",
      });

      localStorage.setItem("currentTicketCode", response.data.code);
      localStorage.setItem(
        "currentBookingMeta",
        JSON.stringify({
          ticketCode: response.data.code,
          contactInfo,
          passengers,
          tripType: searchContext.tripType,
          departDate: searchContext.departDate,
          returnDate: searchContext.returnDate,
          totalPassengers: passengerDetails.total,
          passengerDetails,
          cabinClass: searchContext.cabin,
          selectedSeat,
          selectedSeatPosition: selectedSeatPositions[0] || null,
          selectedSeatPositions,
          selectedFlight,
          outboundPrice: fare.outboundPrice,
          returnPrice: fare.returnPrice,
          seatFee: fare.seatFee,
          subTotal: fare.subTotal,
          taxFee: fare.taxFee,
          originalTotal: fare.finalTotal,
          discountCode: appliedPromotion?.eligible
            ? appliedPromotion.code
            : null,
          discountTitle: appliedPromotion?.eligible
            ? appliedPromotion.title
            : null,
          discountAmount,
          finalTotal: payableTotal,
        }),
      );

      localStorage.setItem(
        "selectedFlight",
        JSON.stringify({
          ...selectedFlight,
          tripType: searchContext.tripType,
          departDate: searchContext.departDate,
          returnDate: searchContext.returnDate,
          totalPassengers: passengerDetails.total,
          passengerDetails,
          cabinClass: searchContext.cabin,
          basePrice: selectedFlight.basePrice,
          outboundPrice: fare.outboundPrice,
          returnPrice: fare.returnPrice,
          seatFee: fare.seatFee,
          subTotal: fare.subTotal,
          taxFee: fare.taxFee,
          originalTotal: fare.finalTotal,
          discountCode: appliedPromotion?.eligible
            ? appliedPromotion.code
            : null,
          discountAmount,
          grandTotal: payableTotal,
          seatOption: selectedSeat,
          seatPosition: selectedSeatPositions.join(", "),
          seatPositions: selectedSeatPositions,
        }),
      );

      saveBookingSnapshot({
        ticketCode: response.data.code,
        bookingMeta: {
          ticketCode: response.data.code,
          contactInfo,
          passengers,
          tripType: searchContext.tripType,
          departDate: searchContext.departDate,
          returnDate: searchContext.returnDate,
          totalPassengers: passengerDetails.total,
          passengerDetails,
          cabinClass: searchContext.cabin,
          selectedSeat,
          selectedSeatPosition: selectedSeatPositions[0] || null,
          selectedSeatPositions,
          selectedFlight,
          outboundPrice: fare.outboundPrice,
          returnPrice: fare.returnPrice,
          seatFee: fare.seatFee,
          subTotal: fare.subTotal,
          taxFee: fare.taxFee,
          originalTotal: fare.finalTotal,
          discountCode: appliedPromotion?.eligible
            ? appliedPromotion.code
            : null,
          discountTitle: appliedPromotion?.eligible
            ? appliedPromotion.title
            : null,
          discountAmount,
          finalTotal: payableTotal,
        },
        bookingDraft: {
          contactInfo,
          passengers,
        },
        selectedFlight: {
          ...selectedFlight,
          tripType: searchContext.tripType,
          departDate: searchContext.departDate,
          returnDate: searchContext.returnDate,
          totalPassengers: passengerDetails.total,
          passengerDetails,
          cabinClass: searchContext.cabin,
          basePrice: selectedFlight.basePrice,
          outboundPrice: fare.outboundPrice,
          returnPrice: fare.returnPrice,
          seatFee: fare.seatFee,
          subTotal: fare.subTotal,
          taxFee: fare.taxFee,
          originalTotal: fare.finalTotal,
          discountCode: appliedPromotion?.eligible
            ? appliedPromotion.code
            : null,
          discountAmount,
          grandTotal: payableTotal,
          seatOption: selectedSeat,
          seatPosition: selectedSeatPositions.join(", "),
          seatPositions: selectedSeatPositions,
        },
        activeSearchParams: {
          tripType: searchContext.tripType,
          from: searchContext.from,
          to: searchContext.to,
          departDate: searchContext.departDate,
          returnDate: searchContext.returnDate,
          cabin: searchContext.cabin,
          promoCode: appliedPromotion?.eligible ? appliedPromotion.code : null,
          passengerDetails,
          passengers: passengerDetails.total,
        },
      });

      setBookingCode(response.data.code);
      sessionStorage.setItem("paymentIntent", response.data.code);
      onNavigate("payment");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Booking failed");
    } finally {
      setLoading(false);
    }
  };

  if (!selectedFlight) {
    return (
      <div className="booking-page">
        <div className="booking-content">
          <h1 className="page-title-primary">Đặt vé & Giữ chỗ</h1>
          <div className="panel">
            <h2>Chưa có chuyến bay được chọn</h2>
            <p className="panel-note">
              Vui lòng quay lại trang tìm kiếm để chọn chuyến bay trước khi thực
              hiện đặt vé.
            </p>
            <div className="form-actions" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn-confirm"
                onClick={() => onNavigate("search")}
              >
                Quay lại tìm kiếm chuyến bay
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="booking-page">
      <div className="booking-content">
        <h1 className="page-title-primary">Đặt vé & Giữ chỗ</h1>
        <p className="booking-subtitle">
          Quy trình 4 bước: nhập thông tin khách, chọn chỗ, xác nhận, giữ chỗ
        </p>

        <div className="booking-steps">
          <div className={`step ${currentStep >= 1 ? "active" : ""}`}>
            <span>1</span>
            <strong>Nhập thông tin khách</strong>
          </div>
          <div className={`step ${currentStep >= 2 ? "active" : ""}`}>
            <span>2</span>
            <strong>Chọn chỗ</strong>
          </div>
          <div className={`step ${currentStep >= 3 ? "active" : ""}`}>
            <span>3</span>
            <strong>Xác nhận</strong>
          </div>
          <div className={`step ${currentStep >= 4 ? "active" : ""}`}>
            <span>4</span>
            <strong>Giữ chỗ</strong>
          </div>
        </div>

        <div className="booking-layout">
          <section className="booking-form-pane">
            <div className="trip-summary-card">
              <div className="trip-summary-top">
                <span className="trip-summary-badge">{tripDirectionLabel}</span>
                <p className="trip-summary-city">
                  {fromCity} đến {toCity}
                </p>
              </div>

              <div className="trip-summary-main">
                <div className="trip-summary-airline">
                  {selectedFlight.airline}
                </div>
                <div className="trip-summary-content">
                  <h3>
                    <span className="trip-segment">
                      {selectedFlight.departure} ➜ {selectedFlight.arrival}
                    </span>
                    <span className="trip-segment">{flightDateLabel}</span>
                  </h3>
                  <p>
                    <span className="trip-segment">
                      {selectedFlight.departTime} - {selectedFlight.arriveTime}
                    </span>
                    <span className="trip-segment">
                      {selectedFlight.duration}
                    </span>
                    <span className="trip-segment">{stopLabel}</span>
                  </p>
                </div>
              </div>
            </div>

            {currentStep === 1 && (
              <>
                <div className="panel">
                  <h2>Thông tin liên hệ (nhận vé/phiếu thanh toán)</h2>
                  <p className="panel-note">
                    Vé điện tử/phiếu thanh toán sẽ được gửi qua email và SMS sau
                    khi thanh toán thành công.
                  </p>

                  {error && <div className="error-message">{error}</div>}

                  <div className="form-grid two">
                    <div className="field">
                      <label>Họ tên*</label>
                      <input
                        type="text"
                        value={contactInfo.name}
                        onChange={(e) =>
                          setContactInfo({
                            ...contactInfo,
                            name: e.target.value,
                          })
                        }
                        placeholder="Nhập họ tên"
                      />
                    </div>
                    <div className="field">
                      <label>Email*</label>
                      <input
                        type="email"
                        value={contactInfo.email}
                        onChange={(e) =>
                          setContactInfo({
                            ...contactInfo,
                            email: e.target.value,
                          })
                        }
                        placeholder="email@example.com"
                      />
                    </div>
                    <div className="field">
                      <label>Điện thoại di động*</label>
                      <input
                        type="tel"
                        value={contactInfo.phone}
                        onChange={(e) => {
                          const digitsOnly = e.target.value
                            .replace(/\D/g, "")
                            .slice(0, 10);
                          setContactInfo({ ...contactInfo, phone: digitsOnly });
                        }}
                        placeholder="0912345678"
                        maxLength={10}
                      />
                      {contactInfo.phone.length > 0 && !isValidPhone && (
                        <small className="field-error">
                          Số điện thoại phải đủ 10 chữ số
                        </small>
                      )}
                    </div>
                    <div className="field">
                      <label>Ngày sinh*</label>
                      <input
                        type="date"
                        value={contactInfo.dob}
                        onChange={(e) => {
                          const value = e.target.value;
                          setContactInfo({ ...contactInfo, dob: value });
                          if (value && value <= todayDateStr) {
                            queueAgeTypeConfirmation(0, value, null);
                          }
                        }}
                        max={todayDateStr}
                      />
                    </div>
                  </div>

                  <div className="warning-box" style={{ marginTop: 14 }}>
                    Vui lòng nhập tên bằng tiếng Anh không dấu, chính xác như
                    trên giấy tờ tùy thân.
                  </div>

                  <div className="form-grid two">
                    <div className="field">
                      <label>Giới tính*</label>
                      <select
                        value={contactInfo.gender}
                        onChange={(e) =>
                          setContactInfo({
                            ...contactInfo,
                            gender: e.target.value as "male" | "female",
                          })
                        }
                      >
                        <option value="male">Nam</option>
                        <option value="female">Nữ</option>
                      </select>
                    </div>
                    <div className="field full">
                      <label>Số CCCD*</label>
                      <input
                        type="text"
                        value={contactInfo.passport}
                        onChange={(e) => {
                          const digitsOnly = e.target.value
                            .replace(/\D/g, "")
                            .slice(0, 12);
                          setContactInfo({
                            ...contactInfo,
                            passport: digitsOnly,
                          });
                        }}
                        placeholder="012345678901"
                        maxLength={12}
                      />
                      {contactInfo.passport.length > 0 && !isValidCitizenId && (
                        <small className="field-error">
                          Số CCCD phải đúng 12 chữ số
                        </small>
                      )}
                    </div>
                  </div>

                  <div className="info-box" style={{ marginTop: 14 }}>
                    Chưa cần thông tin hộ chiếu của bạn khi đặt vé. Tuy nhiên,
                    vì có thể cần đi tích hoặc quá cảnh; hãy đảm bảo mang theo
                    hộ chiếu còn hạn tối thiểu 6 tháng sau ngày khởi hành.
                  </div>
                </div>

                <div className="panel panel-passenger">
                  <h2>Thông tin hành khách</h2>

                  <div className="passenger-sequence-card">
                    <h3>
                      Hành khách 1 - {getPassengerLabelByIndex(0)} (Đại diện vé)
                    </h3>

                    <div className="warning-box">
                      Vui lòng nhập tên bằng tiếng Anh không dấu (không có ký tự
                      đặc biệt), chính xác như trên giấy tờ tùy thân.
                    </div>

                    <div className="form-grid two">
                      <div className="field">
                        <label>Họ tên*</label>
                        <input
                          type="text"
                          value={contactInfo.name}
                          onChange={(e) =>
                            setContactInfo({
                              ...contactInfo,
                              name: e.target.value,
                            })
                          }
                          placeholder="NGUYEN VAN A"
                        />
                      </div>
                      <div className="field">
                        <label>Giới tính*</label>
                        <select
                          value={contactInfo.gender}
                          onChange={(e) =>
                            setContactInfo({
                              ...contactInfo,
                              gender: e.target.value as "male" | "female",
                            })
                          }
                        >
                          <option value="male">Nam</option>
                          <option value="female">Nữ</option>
                        </select>
                      </div>
                      <div className="field">
                        <label>Ngày sinh*</label>
                        <input
                          type="date"
                          value={contactInfo.dob}
                          onChange={(e) => {
                            const value = e.target.value;
                            setContactInfo({ ...contactInfo, dob: value });
                            if (value && value <= todayDateStr) {
                              queueAgeTypeConfirmation(0, value, null);
                            }
                          }}
                          max={todayDateStr}
                        />
                      </div>
                      <div className="field">
                        <label>Số CCCD*</label>
                        <input
                          type="text"
                          value={contactInfo.passport}
                          onChange={(e) => {
                            const digitsOnly = e.target.value
                              .replace(/\D/g, "")
                              .slice(0, 12);
                            setContactInfo({
                              ...contactInfo,
                              passport: digitsOnly,
                            });
                          }}
                          placeholder="012345678901"
                          maxLength={12}
                        />
                      </div>
                    </div>
                  </div>

                  {passengers.length > 0 && (
                    <>
                      <div className="passenger-nav-row">
                        {passengers.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className={`passenger-nav-btn ${activePassengerIndex === idx ? "active" : ""}`}
                            onClick={() => setActivePassengerIndex(idx)}
                          >
                            Hành khách {idx + 2}
                          </button>
                        ))}
                      </div>

                      {activePassenger && (
                        <div className="passenger-sequence-card">
                          <h3>
                            Hành khách {activePassengerNumber} -{" "}
                            {getPassengerLabelByIndex(
                              activePassengerNumber - 1,
                            )}
                          </h3>

                          <div className="warning-box">
                            Vui lòng nhập tên bằng tiếng Anh không dấu (không có
                            ký tự đặc biệt), chính xác như trên giấy tờ tùy
                            thân.
                          </div>

                          <div className="form-grid two">
                            <div className="field">
                              <label>Họ tên*</label>
                              <input
                                type="text"
                                value={activePassenger.name || ""}
                                onChange={(e) =>
                                  updatePassengerField(
                                    activePassengerIndex,
                                    "name",
                                    e.target.value,
                                  )
                                }
                                placeholder="NGUYEN VAN A"
                              />
                            </div>
                            <div className="field">
                              <label>Giới tính*</label>
                              <select
                                value={activePassenger.gender || "male"}
                                onChange={(e) =>
                                  updatePassengerField(
                                    activePassengerIndex,
                                    "gender",
                                    e.target.value as "male" | "female",
                                  )
                                }
                              >
                                <option value="male">Nam</option>
                                <option value="female">Nữ</option>
                              </select>
                            </div>
                            <div className="field">
                              <label>Ngày sinh*</label>
                              <input
                                type="date"
                                value={activePassenger.dob || ""}
                                onChange={(e) => {
                                  const value = e.target.value;
                                  updatePassengerField(
                                    activePassengerIndex,
                                    "dob",
                                    value,
                                  );
                                  if (value && value <= todayDateStr) {
                                    queueAgeTypeConfirmation(
                                      activePassengerIndex + 1,
                                      value,
                                      activePassengerIndex,
                                    );
                                  }
                                }}
                                max={todayDateStr}
                              />
                            </div>
                            <div className="field">
                              <label>Số CCCD*</label>
                              <input
                                type="text"
                                value={activePassenger.passport || ""}
                                onChange={(e) => {
                                  const digitsOnly = e.target.value
                                    .replace(/\D/g, "")
                                    .slice(0, 12);
                                  updatePassengerField(
                                    activePassengerIndex,
                                    "passport",
                                    digitsOnly,
                                  );
                                }}
                                placeholder="012345678901"
                                maxLength={12}
                              />
                            </div>
                          </div>

                          <div className="passenger-sequence-actions">
                            <button
                              type="button"
                              className="btn-cancel"
                              onClick={() =>
                                setActivePassengerIndex((prev) =>
                                  Math.max(0, prev - 1),
                                )
                              }
                            >
                              Hành khách trước
                            </button>
                            <button
                              type="button"
                              className="btn-confirm"
                              onClick={() =>
                                setActivePassengerIndex((prev) =>
                                  Math.min(passengers.length - 1, prev + 1),
                                )
                              }
                            >
                              Hành khách tiếp theo
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="panel panel-service">
                  <h2>Nhu yếu phẩm chuyến bay</h2>
                  <div className="baggage-card">
                    <div className="baggage-title-row">
                      <strong>Hành lý</strong>
                      <span>Hạn mức hành lý hiện tại của bạn</span>
                    </div>
                    <p>Xếp đồ thôi! Bạn có thể mang 1 x 23 kg hành lý/khách.</p>
                    <small>
                      1. {selectedFlight.departure} - {selectedFlight.arrival} ·
                      Khoang 7kg/khách · 1 kiện 23kg/khách
                    </small>
                  </div>
                </div>

                <div className="form-actions">
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={() => onNavigate("search")}
                  >
                    Quay lại chọn chuyến
                  </button>
                  <button
                    type="button"
                    className="btn-confirm"
                    onClick={goStep2}
                  >
                    Tiếp tục
                  </button>
                </div>
              </>
            )}

            {currentStep === 2 && (
              <div className="panel">
                <h2>Bước 2: Chọn chỗ theo hãng</h2>
                <p className="panel-note">
                  Chuyến đã chọn thuộc hãng {selectedFlight.airline}. Chỉ gói
                  ghế cùng hãng mới khả dụng.
                </p>

                {error && <div className="error-message">{error}</div>}

                <div className="seat-option-list">
                  {activeSeatOptions.map((option) => {
                    const checked = selectedSeat?.code === option.code;
                    return (
                      <label
                        key={option.code}
                        className={`seat-option ${checked ? "checked" : ""}`}
                      >
                        <input
                          type="radio"
                          name="seatOption"
                          checked={checked}
                          onChange={() => setSelectedSeat(option)}
                        />
                        <div>
                          <strong>
                            {option.name} (+{formatCurrency(option.surcharge)}
                            /khách trả phí)
                          </strong>
                          <small>{option.description}</small>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="seat-picker-card">
                  <div className="seat-picker-head">
                    <h3>Chọn vị trí ngồi</h3>
                    <p>
                      Gói {selectedSeat?.name || "---"} cho phép:{" "}
                      {allowedSeatTiers
                        .map((tier) => seatTierLabel[tier])
                        .join(", ")}
                    </p>
                  </div>

                  <div className="seat-picker-legend">
                    <span className="legend-chip standard">Tiêu chuẩn</span>
                    <span className="legend-chip flex">Linh hoạt</span>
                    <span className="legend-chip priority">Ưu tiên</span>
                    <span className="legend-chip selected">Đã chọn</span>
                    <span className="legend-chip occupied">Đã có người</span>
                  </div>

                  <div className="seat-map-cabin">
                    {seatRows.map(([row, seats]) => {
                      const left = seats.filter((seat) =>
                        ["A", "B", "C"].includes(seat.column),
                      );
                      const right = seats.filter((seat) =>
                        ["D", "E", "F"].includes(seat.column),
                      );

                      return (
                        <div key={row} className="seat-map-row">
                          <span className="seat-row-label">{row}</span>
                          {left.map((seat) => {
                            const selectable = selectableSeatSet.has(
                              seat.seatNumber,
                            );
                            const selected = selectedSeatPositions.includes(
                              seat.seatNumber,
                            );
                            const stateClass = seat.occupied
                              ? "occupied"
                              : selected
                                ? "selected"
                                : selectable
                                  ? "available"
                                  : "blocked";

                            return (
                              <button
                                key={seat.seatNumber}
                                type="button"
                                className={`seat-map-cell ${seat.tier} ${stateClass}`}
                                title={`${seat.seatNumber} - ${seatTierHint[seat.tier]}`}
                                onClick={() => {
                                  if (!selectable) {
                                    setError(`Ghế ${seat.seatNumber} không khả dụng với gói ghế hiện tại.`);
                                    return;
                                  }

                                  if (selected) {
                                    setSelectedSeatPositions((prev) =>
                                      prev.filter(
                                        (seatNo) => seatNo !== seat.seatNumber,
                                      ),
                                    );
                                    setError("");
                                    return;
                                  }

                                  if (
                                    selectedSeatPositions.length >=
                                    requiredSeatCount
                                  ) {
                                    setError(
                                      `Bạn đã chọn đủ ${requiredSeatCount} ghế. Bỏ chọn một ghế để đổi.`,
                                    );
                                    return;
                                  }

                                  setSelectedSeatPositions((prev) => [
                                    ...prev,
                                    seat.seatNumber,
                                  ]);
                                  setError("");
                                }}
                              >
                                {seat.seatNumber}
                              </button>
                            );
                          })}
                          <span className="seat-map-aisle" aria-hidden="true" />
                          {right.map((seat) => {
                            const selectable = selectableSeatSet.has(
                              seat.seatNumber,
                            );
                            const selected = selectedSeatPositions.includes(
                              seat.seatNumber,
                            );
                            const stateClass = seat.occupied
                              ? "occupied"
                              : selected
                                ? "selected"
                                : selectable
                                  ? "available"
                                  : "blocked";

                            return (
                              <button
                                key={seat.seatNumber}
                                type="button"
                                className={`seat-map-cell ${seat.tier} ${stateClass}`}
                                title={`${seat.seatNumber} - ${seatTierHint[seat.tier]}`}
                                onClick={() => {
                                  if (!selectable) {
                                    setError(`Ghế ${seat.seatNumber} không khả dụng với gói ghế hiện tại.`);
                                    return;
                                  }

                                  if (selected) {
                                    setSelectedSeatPositions((prev) =>
                                      prev.filter(
                                        (seatNo) => seatNo !== seat.seatNumber,
                                      ),
                                    );
                                    setError("");
                                    return;
                                  }

                                  if (
                                    selectedSeatPositions.length >=
                                    requiredSeatCount
                                  ) {
                                    setError(
                                      `Bạn đã chọn đủ ${requiredSeatCount} ghế. Bỏ chọn một ghế để đổi.`,
                                    );
                                    return;
                                  }

                                  setSelectedSeatPositions((prev) => [
                                    ...prev,
                                    seat.seatNumber,
                                  ]);
                                  setError("");
                                }}
                              >
                                {seat.seatNumber}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  <p className="seat-picker-note">
                    Ghế đã chọn ({selectedSeatPositions.length}/
                    {requiredSeatCount}):{" "}
                    <strong>
                      {selectedSeatPositions.length > 0
                        ? selectedSeatPositions.join(", ")
                        : "Chưa chọn"}
                    </strong>
                  </p>
                </div>

                <div className="form-actions">
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={() => setCurrentStep(1)}
                  >
                    Quay lại thông tin khách
                  </button>
                  <button
                    type="button"
                    className="btn-confirm"
                    onClick={goStep3}
                  >
                    Tiếp tục xác nhận
                  </button>
                </div>
              </div>
            )}

            {currentStep === 3 && (
              <div className="panel">
                <h2>Bước 3: Xác nhận thông tin</h2>

                {error && <div className="error-message">{error}</div>}

                <div className="confirm-grid">
                  <div className="confirm-block">
                    <h3>Thông tin chuyến bay</h3>
                    <p>
                      <strong>{selectedFlight.airline}</strong>
                    </p>
                    <p>
                      {selectedFlight.departure} {selectedFlight.departTime} →{" "}
                      {selectedFlight.arrival} {selectedFlight.arriveTime}
                    </p>
                    <p>
                      Khởi hành:{" "}
                      {new Date(searchContext.departDate).toLocaleDateString(
                        "vi-VN",
                      )}
                    </p>
                    {isRoundTrip && searchContext.returnDate && (
                      <p>
                        Ngày về:{" "}
                        {new Date(searchContext.returnDate).toLocaleDateString(
                          "vi-VN",
                        )}
                      </p>
                    )}
                    <p>Gói ghế: {selectedSeat?.name || "---"}</p>
                    <p>
                      Vị trí ghế:{" "}
                      {selectedSeatPositions.length > 0
                        ? selectedSeatPositions.join(", ")
                        : "---"}
                    </p>
                  </div>
                  <div className="confirm-block">
                    <h3>Thông tin liên hệ (Đại diện vé)</h3>
                    <p>{contactInfo.name || "---"}</p>
                    <p>{contactInfo.email || "---"}</p>
                    <p>{contactInfo.phone || "---"}</p>
                    <p>
                      <strong>
                        Hành khách: {passengerDetails.total} người
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="price-breakdown">
                  <div>
                    <span>Chiều đi</span>
                    <strong>{formatCurrency(fare.outboundPrice)}</strong>
                  </div>
                  {isRoundTrip && (
                    <div>
                      <span>Chiều về (80% chiều đi)</span>
                      <strong>{formatCurrency(fare.returnPrice)}</strong>
                    </div>
                  )}
                  <div>
                    <span>Phụ phí ghế ({selectedSeat?.name || "Seat"})</span>
                    <strong>{formatCurrency(fare.seatFee)}</strong>
                  </div>
                  <div>
                    <span>Thuế & phí</span>
                    <strong>{formatCurrency(fare.taxFee)}</strong>
                  </div>
                  {discountAmount > 0 && (
                    <div>
                      <span>Khuyen mai ({appliedPromotion?.code})</span>
                      <strong>-{formatCurrency(discountAmount)}</strong>
                    </div>
                  )}
                  <div className="final">
                    <span>Tổng cộng</span>
                    <strong>{formatCurrency(payableTotal)}</strong>
                  </div>
                </div>

                <div className="confirm-block" style={{ marginTop: 10 }}>
                  <h3>Ma uu dai</h3>
                  <div className="promo-suggest-row">
                    <select
                      className="promo-suggest-select"
                      value={
                        eligiblePromotionOptions.some(
                          (item) =>
                            item.code === normalizePromotionCode(promoInput),
                        )
                          ? normalizePromotionCode(promoInput)
                          : ""
                      }
                      onChange={(e) => {
                        setPromoInput(e.target.value);
                        setPromoFeedback("");
                      }}
                    >
                      <option value="">Chọn mã ưu đãi có thể dùng</option>
                      {eligiblePromotionOptions.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.code} - {item.discountLabel}
                        </option>
                      ))}
                    </select>
                  </div>
                  {eligiblePromotionOptions.length === 0 && (
                    <small className="promo-feedback">
                      Hiện chưa có mã ưu đãi phù hợp với hành trình này.
                    </small>
                  )}
                  <div className="promo-inline-row">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) =>
                        setPromoInput(e.target.value.toUpperCase())
                      }
                      placeholder="Nhap ma uu dai"
                    />
                    <button
                      type="button"
                      className="btn-confirm"
                      onClick={handleApplyPromotionCode}
                    >
                      Ap dung
                    </button>
                  </div>
                  {appliedPromotion?.eligible && (
                    <div className="promo-inline-note">
                      {appliedPromotion.code} - {appliedPromotion.discountLabel}
                      <button
                        type="button"
                        className="btn-cancel"
                        style={{ marginTop: 8 }}
                        onClick={handleRemovePromotionCode}
                      >
                        Bo ma
                      </button>
                    </div>
                  )}
                  {promoFeedback && (
                    <small className="promo-feedback">{promoFeedback}</small>
                  )}
                </div>

                <div className="form-actions">
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={() => setCurrentStep(2)}
                  >
                    Quay lại chọn chỗ
                  </button>
                  <button
                    type="button"
                    className="btn-confirm"
                    onClick={goStep4}
                  >
                    Tiếp tục giữ chỗ
                  </button>
                </div>
              </div>
            )}

            {currentStep === 4 && (
              <div className="panel">
                <h2>Bước 4: Giữ chỗ</h2>
                <p className="panel-note">
                  Sau khi giữ chỗ thành công, hệ thống sẽ chuyển sang trang
                  thanh toán để hoàn tất xuất vé.
                </p>

                {error && <div className="error-message">{error}</div>}

                <div className="confirm-block" style={{ marginTop: 12 }}>
                  <h3>Tóm tắt giữ chỗ</h3>
                  <p>
                    {selectedFlight.id} · {selectedFlight.airline}
                  </p>
                  <p>
                    {contactInfo.name} · {contactInfo.phone}
                  </p>
                  <p>Gói ghế: {selectedSeat?.name || "---"}</p>
                  <p>
                    Vị trí ghế:{" "}
                    {selectedSeatPositions.length > 0
                      ? selectedSeatPositions.join(", ")
                      : "---"}
                  </p>
                  {discountAmount > 0 && (
                    <p>
                      Giảm giá:{" "}
                      <strong>-{formatCurrency(discountAmount)}</strong>
                    </p>
                  )}
                  <p>
                    Tổng tiền tạm tính:{" "}
                    <strong>{formatCurrency(payableTotal)}</strong>
                  </p>
                </div>

                <div className="form-actions" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={() => {
                      if (loading) return;
                      setCurrentStep(3);
                    }}
                  >
                    Quay lại xác nhận
                  </button>
                  <button
                    type="button"
                    className="btn-confirm"
                    onClick={() => {
                      if (loading) return;
                      handleHoldSeatAndCheckout();
                    }}
                  >
                    {loading ? "Đang giữ chỗ..." : "Giữ chỗ và đến thanh toán"}
                  </button>
                </div>
              </div>
            )}
          </section>

          <aside className="booking-summary-card">
            <h3>Chi tiết đặt chỗ</h3>
            <div className="summary-flight">
              <strong>{selectedFlight.airline}</strong>
              <span>{`${bookingCode} - ${customerName}`}</span>
              <div className="summary-times">
                <span>
                  {selectedFlight.departTime} {selectedFlight.departure}
                </span>
                <span>
                  {selectedFlight.arriveTime} {selectedFlight.arrival}
                </span>
              </div>
            </div>

            <div className="summary-row">
              <span>Hành khách</span>
              <strong>
                {passengerDetails.adult} NL, {passengerDetails.child} TE,{" "}
                {passengerDetails.infant} EB
              </strong>
            </div>
            <div className="summary-row">
              <span>Gói ghế</span>
              <strong>{selectedSeat?.name || "Chưa chọn"}</strong>
            </div>
            <div className="summary-row">
              <span>Vị trí ghế</span>
              <strong>
                {selectedSeatPositions.length > 0
                  ? selectedSeatPositions.join(", ")
                  : "Chưa chọn"}
              </strong>
            </div>
            <div className="summary-row">
              <span>Tạm tính</span>
              <strong>{formatCurrency(fare.subTotal)}</strong>
            </div>
            <div className="summary-row">
              <span>Thuế & phí</span>
              <strong>{formatCurrency(fare.taxFee)}</strong>
            </div>
            {discountAmount > 0 && (
              <div className="summary-row">
                <span>Khuyen mai ({appliedPromotion?.code})</span>
                <strong>-{formatCurrency(discountAmount)}</strong>
              </div>
            )}
            <div className="summary-total">
              <span>Tổng cộng</span>
              <strong>{formatCurrency(payableTotal)}</strong>
            </div>
          </aside>
        </div>

        {ageConfirmDialog && (
          <div className="age-confirm-overlay" role="dialog" aria-modal="true">
            <div className="age-confirm-modal">
              <h3>Xác nhận ngày sinh hành khách</h3>
              <p>
                Hành khách {ageConfirmDialog.passengerIndex + 1} có đúng sinh
                ngày <strong>{ageConfirmDialog.dob}</strong> không?
              </p>
              <p>
                Hệ thống xác định:{" "}
                <strong>
                  {passengerTypeLabels[ageConfirmDialog.detectedType]}
                </strong>
              </p>
              <p>
                Nhóm bạn đã chọn:{" "}
                <strong>
                  {passengerTypeLabels[ageConfirmDialog.expectedType]}
                </strong>
              </p>
              <p className="age-confirm-note">
                Chọn <strong>Đúng</strong> để tự động chuyển nhóm tuổi theo ngày
                sinh, hoặc chọn <strong>Nhập lại</strong> để nhập ngày sinh
                khác.
              </p>
              <div className="age-confirm-actions">
                <button
                  type="button"
                  className="btn-cancel"
                  onClick={handleRejectAgeType}
                >
                  Nhập lại
                </button>
                <button
                  type="button"
                  className="btn-confirm"
                  onClick={handleConfirmAgeType}
                >
                  Đúng
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
