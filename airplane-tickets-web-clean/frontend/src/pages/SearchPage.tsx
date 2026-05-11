import { useMemo, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import "../styles/Search.css";
import {
  AIRPORTS,
  FLIGHT_DATABASE,
  POPULAR_ROUTES,
  type AirportCode,
  type FlightOption,
  getRouteMinPrice,
} from "../lib/flightData";

interface SearchPageProps {
  searchParams?: any;
  onSearchFlight: (searchParams: any) => void;
  onNavigate: (page: string) => void;
}

const cabinMultipliers: Record<string, number> = {
  economy: 1.0,
  business: 1.5,
  firstClass: 2.0,
};

const PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS = 20 * 60 * 1000;

const parseLocalFlightDateTime = (flightDate: string, flightTime: string): Date | null => {
  const [yearRaw, monthRaw, dayRaw] = String(flightDate).split("-");
  const [hourRaw, minuteRaw] = String(flightTime).split(":");

  const year = Number(yearRaw);
  const month = Number(monthRaw);
  const day = Number(dayRaw);
  const hour = Number(hourRaw);
  const minute = Number(minuteRaw);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute)
  ) {
    return null;
  }

  return new Date(year, month - 1, day, hour, minute, 0, 0);
};

const isEligibleForPaymentWindow = (
  flightDate: string,
  flightTime: string,
  nowMs: number,
): boolean => {
  const departureAt = parseLocalFlightDateTime(flightDate, flightTime);
  if (!departureAt) return false;
  return departureAt.getTime() - nowMs >= PAYMENT_CUTOFF_BEFORE_DEPARTURE_MS;
};

const formatCurrency = (price: number) => `${price.toLocaleString("vi-VN")} đ`;

const normalizePassengerDetails = (searchParams?: any) => {
  const details = searchParams?.passengerDetails;
  if (details) {
    const adult = Number(details.adult) || 1;
    const child = Number(details.child) || 0;
    const infant = Number(details.infant) || 0;
    return { adult, child, infant, total: adult + child + infant };
  }

  const fallbackTotal = Number(searchParams?.passengers) || 1;
  return { adult: fallbackTotal, child: 0, infant: 0, total: fallbackTotal };
};

const sortFlightsByPrice = (
  flights: FlightOption[],
  sortOrder: "priceAsc" | "priceDesc",
) => {
  return [...flights].sort((a, b) => {
    if (sortOrder === "priceDesc") return b.basePrice - a.basePrice;
    return a.basePrice - b.basePrice;
  });
};

export const SearchPage = ({
  searchParams,
  onSearchFlight,
  onNavigate,
}: SearchPageProps) => {
  const { t } = useLanguage();
  const maxAllowedYear = new Date().getFullYear() + 1;
  const maxAllowedDate = `${maxAllowedYear}-12-31`;
  const isAllFlightsMode = Boolean(searchParams?.autoSearchAll);

  const initialPassengerDetails = useMemo(
    () => normalizePassengerDetails(searchParams),
    [searchParams],
  );

  const [tripType, setTripType] = useState(searchParams?.tripType || "oneWay");
  const [from, setFrom] = useState(searchParams?.from || "HAN");
  const [to, setTo] = useState(searchParams?.to || "SGN");
  const [departDate, setDepartDate] = useState(
    searchParams?.departDate || new Date().toISOString().split("T")[0],
  );
  const [returnDate, setReturnDate] = useState(searchParams?.returnDate || "");
  const [adultCount, setAdultCount] = useState(initialPassengerDetails.adult);
  const [childCount, setChildCount] = useState(initialPassengerDetails.child);
  const [infantCount, setInfantCount] = useState(
    initialPassengerDetails.infant,
  );
  const [cabin, setCabin] = useState(searchParams?.cabin || "economy");
  const [searchError, setSearchError] = useState("");
  const initialAutoSearch = Boolean(searchParams?.autoSearch);
  const initialAutoSearchAll = Boolean(searchParams?.autoSearchAll);
  const [searchedFlights, setSearchedFlights] = useState<FlightOption[]>(() => {
    if (!initialAutoSearch) return [];

    if (initialAutoSearchAll) {
      return sortFlightsByPrice(FLIGHT_DATABASE, "priceAsc");
    }

    const initialFrom = (searchParams?.from || "HAN") as AirportCode;
    const initialTo = (searchParams?.to || "SGN") as AirportCode;
    const initialDepartDate =
      searchParams?.departDate || new Date().toISOString().split("T")[0];
    const nowMs = Date.now();
    return sortFlightsByPrice(
      FLIGHT_DATABASE.filter(
        (flight) =>
          flight.departure === initialFrom &&
          flight.arrival === initialTo &&
          isEligibleForPaymentWindow(initialDepartDate, flight.departTime, nowMs),
      ),
      "priceAsc",
    );
  });
  const [hasSearched, setHasSearched] = useState(initialAutoSearch);
  const [sortOrder, setSortOrder] = useState<"priceAsc" | "priceDesc">(
    "priceAsc",
  );
  const [sortSelection, setSortSelection] = useState<
    "" | "priceAsc" | "priceDesc"
  >("");
  const [stopFilters, setStopFilters] = useState({
    nonstop: false,
    oneStop: false,
  });
  const [airlineFilters, setAirlineFilters] = useState({
    "Vietnam Airlines": false,
    "Vietjet Air": false,
    "Bamboo Airways": false,
    "Pacific Airlines": false,
  });

  const passengers = adultCount + childCount + infantCount;

  const airportCodes = AIRPORTS;

  const popularRoutes = POPULAR_ROUTES.map((route) => ({
    ...route,
    label: `${route.city} (${route.from} - ${route.to})`,
    fromLabel: "Tu",
    price: `${getRouteMinPrice(route.from, route.to).toLocaleString("vi-VN")} đ`,
  }));

  const applyResultFilter = (
    flights: FlightOption[],
    nextFrom: AirportCode,
    nextTo: AirportCode,
    nextDepartDate: string,
    nextSort: "priceAsc" | "priceDesc",
  ): FlightOption[] => {
    const nowMs = Date.now();
    const scoped = flights.filter(
      (flight) =>
        flight.departure === nextFrom &&
        flight.arrival === nextTo &&
        isEligibleForPaymentWindow(nextDepartDate, flight.departTime, nowMs),
    );
    return sortFlightsByPrice(scoped, nextSort);
  };

  const calculateFare = (flight: FlightOption, payload: any) => {
    const detail = payload.passengerDetails;
    const chargeableUnits =
      detail.adult * 1 + detail.child * 0.75 + detail.infant * 0.1;
    const cabinMultiplier = cabinMultipliers[payload.cabin] || 1;
    const outboundPrice = Math.round(
      flight.basePrice * cabinMultiplier * (chargeableUnits || 1),
    );
    const returnPrice =
      payload.tripType === "roundTrip" ? Math.round(outboundPrice * 0.8) : 0;
    const subTotal = outboundPrice + returnPrice;
    const taxFee = Math.round(subTotal * 0.1);
    const finalTotal = subTotal + taxFee;

    return {
      outboundPrice,
      returnPrice,
      subTotal,
      taxFee,
      finalTotal,
    };
  };

  const handleSearchFlights = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError("");

    if (!departDate) {
      setSearchError("Vui lòng chọn ngày khởi hành");
      return;
    }

    if (from === to) {
      setSearchError("Điểm đi và điểm đến phải khác nhau");
      return;
    }

    if (adultCount < 1) {
      setSearchError("Phải có ít nhất 1 người lớn (từ 12 tuổi)");
      return;
    }

    if (infantCount > adultCount) {
      setSearchError("Số em bé (dưới 2 tuổi) không được vượt quá số người lớn");
      return;
    }

    if (passengers > 9) {
      setSearchError("Tổng số hành khách tối đa là 9 người mỗi lần đặt");
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const departDateObj = new Date(departDate);
    departDateObj.setHours(0, 0, 0, 0);
    if (departDateObj.getTime() < today.getTime()) {
      setSearchError("Ngày khởi hành không được là quá khứ");
      return;
    }

    if (departDateObj.getFullYear() > maxAllowedYear) {
      setSearchError(`Năm khởi hành chỉ được tối đa đến ${maxAllowedYear}`);
      return;
    }

    if (tripType === "roundTrip") {
      if (!returnDate) {
        setSearchError("Vui lòng chọn ngày trở về");
        return;
      }

      const returnDateObj = new Date(returnDate);
      returnDateObj.setHours(0, 0, 0, 0);
      const minReturnDate = new Date(departDateObj);
      minReturnDate.setDate(minReturnDate.getDate() + 1);
      minReturnDate.setHours(0, 0, 0, 0);

      if (returnDateObj.getTime() < minReturnDate.getTime()) {
        setSearchError(
          "Ngày trở về phải cách ít nhất 1 ngày sau ngày khởi hành",
        );
        return;
      }

      if (returnDateObj.getFullYear() > maxAllowedYear) {
        setSearchError(`Năm trở về chỉ được tối đa đến ${maxAllowedYear}`);
        return;
      }
    }

    const payload = {
      tripType,
      from,
      to,
      departDate,
      returnDate: tripType === "roundTrip" ? returnDate : null,
      passengers,
      passengerDetails: {
        adult: adultCount,
        child: childCount,
        infant: infantCount,
        total: passengers,
      },
      cabin,
    };

    localStorage.setItem("activeSearchParams", JSON.stringify(payload));
    localStorage.removeItem("selectedFlight");

    const normalizedFrom = from as AirportCode;
    const normalizedTo = to as AirportCode;
    const results = applyResultFilter(
      FLIGHT_DATABASE,
      normalizedFrom,
      normalizedTo,
      departDate,
      sortOrder,
    );
    setSearchedFlights(results);
    setHasSearched(true);
    onSearchFlight(payload);
  };

  const handlePickFlight = (flight: FlightOption) => {
    const payload = {
      tripType,
      from,
      to,
      departDate,
      returnDate: tripType === "roundTrip" ? returnDate : null,
      passengers,
      passengerDetails: {
        adult: adultCount,
        child: childCount,
        infant: infantCount,
        total: passengers,
      },
      cabin,
    };

    const fare = calculateFare(flight, payload);

    localStorage.setItem("activeSearchParams", JSON.stringify(payload));
    localStorage.setItem(
      "selectedFlight",
      JSON.stringify({
        ...flight,
        tripType: payload.tripType,
        departDate: payload.departDate,
        returnDate: payload.returnDate,
        passengers: payload.passengerDetails.total,
        passengerDetails: payload.passengerDetails,
        cabinClass: payload.cabin,
        outboundPrice: fare.outboundPrice,
        returnPrice: fare.returnPrice,
        subTotal: fare.subTotal,
        taxFee: fare.taxFee,
        grandTotal: fare.finalTotal,
      }),
    );

    onSearchFlight(payload);
    onNavigate("booking");
  };

  const handleUsePopularRoute = (fromCode: string, toCode: string) => {
    setFrom(fromCode);
    setTo(toCode);
    setHasSearched(false);
    setSearchedFlights([]);
    setSearchError("");
  };

  const handleTotalPassengersChange = (nextTotal: number) => {
    let nextChild = childCount;
    let nextInfant = infantCount;
    let nextAdult = nextTotal - nextChild - nextInfant;

    // Ensure at least 1 adult by reducing infant/child if needed.
    if (nextAdult < 1) {
      let need = 1 - nextAdult;
      const reduceInfant = Math.min(nextInfant, need);
      nextInfant -= reduceInfant;
      need -= reduceInfant;

      if (need > 0) {
        const reduceChild = Math.min(nextChild, need);
        nextChild -= reduceChild;
      }

      nextAdult = nextTotal - nextChild - nextInfant;
    }

    // Rule: infant count cannot exceed adult count.
    if (nextInfant > nextAdult) {
      nextInfant = nextAdult;
      nextAdult = nextTotal - nextChild - nextInfant;
    }

    setAdultCount(nextAdult);
    setChildCount(nextChild);
    setInfantCount(nextInfant);
  };

  const handleSortChange = (nextSort: "priceAsc" | "priceDesc") => {
    setSortOrder(nextSort);
    if (isAllFlightsMode) {
      setSearchedFlights(sortFlightsByPrice(FLIGHT_DATABASE, nextSort));
      return;
    }

    setSearchedFlights((prev) => sortFlightsByPrice(prev, nextSort));
  };

  const handleToggleStopFilter = (key: "nonstop" | "oneStop") => {
    setStopFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleAirlineFilter = (airline: keyof typeof airlineFilters) => {
    setAirlineFilters((prev) => ({ ...prev, [airline]: !prev[airline] }));
  };

  const handleResetFilters = () => {
    setStopFilters({ nonstop: false, oneStop: false });
    setAirlineFilters({
      "Vietnam Airlines": false,
      "Vietjet Air": false,
      "Bamboo Airways": false,
      "Pacific Airlines": false,
    });
  };

  const filteredFlights = useMemo(() => {
    const activeStops = Object.entries(stopFilters)
      .filter(([, enabled]) => enabled)
      .map(([key]) => key);
    const activeAirlines = Object.entries(airlineFilters)
      .filter(([, enabled]) => enabled)
      .map(([name]) => name);

    return searchedFlights.filter((flight) => {
      const matchStop =
        activeStops.length === 0 ||
        (activeStops.includes("nonstop") && flight.stops === 0) ||
        (activeStops.includes("oneStop") && flight.stops === 1);
      const matchAirline =
        activeAirlines.length === 0 || activeAirlines.includes(flight.airline);

      return matchStop && matchAirline;
    });
  }, [searchedFlights, stopFilters, airlineFilters]);

  return (
    <div className="search-page">
      {!hasSearched ? (
        <>
          <div className="search-hero">
            <h1>Tìm chuyến bay của bạn</h1>
            <p>Hàng nghìn chuyến bay mỗi ngày, giá tốt nhất cho bạn</p>
          </div>

          <section className="search-form-card">
            <form onSubmit={handleSearchFlights}>
              <div className="trip-type-row">
                <label>
                  <input
                    type="radio"
                    value="oneWay"
                    checked={tripType === "oneWay"}
                    onChange={(e) => setTripType(e.target.value)}
                  />
                  Một chiều
                </label>
                <label>
                  <input
                    type="radio"
                    value="roundTrip"
                    checked={tripType === "roundTrip"}
                    onChange={(e) => setTripType(e.target.value)}
                  />
                  Khứ hồi
                </label>
              </div>

              <div className="search-grid-form">
                <div className="form-field">
                  <label>Từ</label>
                  <select
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className="sort-select"
                  >
                    {airportCodes.map((airport) => (
                      <option key={airport.code} value={airport.code}>
                        {airport.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Đến</label>
                  <select
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className="sort-select"
                  >
                    {airportCodes.map((airport) => (
                      <option key={airport.code} value={airport.code}>
                        {airport.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>Ngày khởi hành</label>
                  <input
                    type="date"
                    value={departDate}
                    onChange={(e) => setDepartDate(e.target.value)}
                    min={new Date().toISOString().split("T")[0]}
                    max={maxAllowedDate}
                    required
                    className="sort-select"
                  />
                </div>

                <div className="form-field">
                  <label>
                    {tripType === "roundTrip"
                      ? "Ngày về"
                      : "Ngày về (tùy chọn)"}
                  </label>
                  <input
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    min={
                      departDate
                        ? new Date(
                            new Date(departDate).getTime() +
                              24 * 60 * 60 * 1000,
                          )
                            .toISOString()
                            .split("T")[0]
                        : new Date(new Date().getTime() + 24 * 60 * 60 * 1000)
                            .toISOString()
                            .split("T")[0]
                    }
                    max={maxAllowedDate}
                    className="sort-select"
                    disabled={tripType !== "roundTrip"}
                  />
                </div>

                <div className="form-field">
                  <label>Hành khách</label>
                  <select
                    value={passengers}
                    onChange={(e) =>
                      handleTotalPassengersChange(Number(e.target.value))
                    }
                    className="sort-select"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                      <option key={n} value={n}>
                        {n} hành khách
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label>{t("home.cabin")}</label>
                  <select
                    value={cabin}
                    onChange={(e) => setCabin(e.target.value)}
                    className="sort-select"
                  >
                    <option value="economy">Phổ thông</option>
                    <option value="business">Thương gia</option>
                    <option value="firstClass">Hạng nhất</option>
                  </select>
                </div>
              </div>

              <div className="passenger-inline-grid">
                <div className="form-field">
                  <label>Người lớn</label>
                  <select
                    value={adultCount}
                    onChange={(e) => setAdultCount(Number(e.target.value))}
                    className="sort-select"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label>Trẻ em</label>
                  <select
                    value={childCount}
                    onChange={(e) => setChildCount(Number(e.target.value))}
                    className="sort-select"
                  >
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label>Em bé</label>
                  <select
                    value={infantCount}
                    onChange={(e) => setInfantCount(Number(e.target.value))}
                    className="sort-select"
                  >
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {searchError && <div className="search-error">{searchError}</div>}

              <button type="submit" className="search-submit-btn">
                Tìm chuyến bay
              </button>
            </form>
          </section>

          <section className="popular-routes">
            <h3>Tuyến bay phổ biến</h3>
            <div className="popular-route-grid">
              {popularRoutes.map((route) => (
                <button
                  type="button"
                  key={`${route.from}-${route.to}`}
                  className="popular-route-card"
                  onClick={() => handleUsePopularRoute(route.from, route.to)}
                >
                  <strong>{route.label}</strong>
                  <span>{route.fromLabel}</span>
                  <em>{route.price}</em>
                </button>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          <button
            className="back-btn"
            onClick={() =>
              isAllFlightsMode ? onNavigate("home") : setHasSearched(false)
            }
          >
            {isAllFlightsMode ? "← Quay về trang chủ" : "← Quay lại tìm kiếm"}
          </button>

          <div className="route-summary-bar">
            <div>
              <strong>
                {isAllFlightsMode ? "Tất cả chuyến bay" : `${from} → ${to}`}
              </strong>
              <span>
                {departDate
                  ? new Date(departDate).toLocaleDateString("vi-VN")
                  : "Chưa chọn ngày"}
                {tripType === "roundTrip" && returnDate
                  ? ` - ${new Date(returnDate).toLocaleDateString("vi-VN")}`
                  : ""}
              </span>
            </div>
            <div className="trip-count">
              {passengers} hành khách · Hạng {cabin}
            </div>
          </div>

          <div className="search-layout">
            <aside className="filters-sidebar">
              <h2 className="filter-title">
                <span className="filter-title-icon" aria-hidden="true">
                  ☷
                </span>
                Bộ lọc
              </h2>
              <div className="filter-group">
                <h3>Điểm dừng</h3>
                <label>
                  <input
                    type="checkbox"
                    checked={stopFilters.nonstop}
                    onChange={() => handleToggleStopFilter("nonstop")}
                  />
                  Bay thẳng
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={stopFilters.oneStop}
                    onChange={() => handleToggleStopFilter("oneStop")}
                  />
                  1 điểm dừng
                </label>
              </div>

              <div className="filter-group">
                <h3>Hãng hàng không</h3>
                <label>
                  <input
                    type="checkbox"
                    checked={airlineFilters["Vietnam Airlines"]}
                    onChange={() =>
                      handleToggleAirlineFilter("Vietnam Airlines")
                    }
                  />
                  Vietnam Airlines
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={airlineFilters["Vietjet Air"]}
                    onChange={() => handleToggleAirlineFilter("Vietjet Air")}
                  />
                  VietJet Air
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={airlineFilters["Bamboo Airways"]}
                    onChange={() => handleToggleAirlineFilter("Bamboo Airways")}
                  />
                  Bamboo Airways
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={airlineFilters["Pacific Airlines"]}
                    onChange={() =>
                      handleToggleAirlineFilter("Pacific Airlines")
                    }
                  />
                  Pacific Airlines
                </label>
              </div>

              <button
                type="button"
                className="filter-apply-btn clear"
                onClick={handleResetFilters}
              >
                Xóa bộ lọc
              </button>
            </aside>

            <section className="flights-section">
              <div className="flights-toolbar">
                <div className="sort-dropdown-wrap">
                  <select
                    className="sort-select proposal-select"
                    value={sortSelection}
                    onChange={(e) => {
                      const next = e.target.value as
                        | ""
                        | "priceAsc"
                        | "priceDesc";
                      setSortSelection(next);
                      if (next) {
                        handleSortChange(next);
                      }
                    }}
                  >
                    <option value="">Đề xuất</option>
                    <option value="priceAsc">Tăng dần</option>
                    <option value="priceDesc">Giảm dần</option>
                  </select>
                </div>
              </div>

              <div className="flights-list">
                {filteredFlights.length === 0 && (
                  <div className="empty-note">
                    Không có chuyến bay phù hợp với tiêu chí đã chọn.
                  </div>
                )}

                {filteredFlights.map((flight) => {
                  const fare = calculateFare(flight, {
                    tripType,
                    passengerDetails: {
                      adult: adultCount,
                      child: childCount,
                      infant: infantCount,
                    },
                    cabin,
                  });

                  return (
                    <article className="flight-card" key={flight.id}>
                      <div className="airline-col">
                        <div className="airline-icon">✈</div>
                        <div>
                          <h4>{flight.airline}</h4>
                          <small>{flight.id}</small>
                        </div>
                      </div>

                      <div className="flight-details">
                        <div className="flight-segment">
                          <div className="time">{flight.departTime}</div>
                          <div className="airport">{flight.departure}</div>
                        </div>
                        <div className="flight-duration">
                          <div className="duration-text">{flight.duration}</div>
                          <div className="stops-info">
                            {flight.stops === 0
                              ? "Bay thẳng"
                              : `${flight.stops} điểm dừng`}
                          </div>
                        </div>
                        <div className="flight-segment">
                          <div className="time">{flight.arriveTime}</div>
                          <div className="airport">{flight.arrival}</div>
                        </div>
                      </div>

                      <div className="price-col">
                        <span className="price-note">Giá mỗi khách</span>
                        <strong className="flight-price">
                          {formatCurrency(fare.finalTotal)}
                        </strong>
                        <button
                          className="book-btn"
                          type="button"
                          onClick={() => handlePickFlight(flight)}
                        >
                          Chọn
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
