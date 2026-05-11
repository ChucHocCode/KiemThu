import { useState } from 'react';
import { useLanguage } from '../context/LanguageContext';
import '../styles/Home.css';
import { AIRPORTS, POPULAR_ROUTES, getRouteMinPrice } from '../lib/flightData';
import { PROMOTION_RULES } from '../lib/promotions';

interface HomePageProps {
  onSearchFlight: (searchParams: any) => void;
  onNavigate: (page: string) => void;
}

export const HomePage = ({ onSearchFlight, onNavigate }: HomePageProps) => {
  const { t } = useLanguage();
  const maxAllowedYear = new Date().getFullYear() + 1;
  const maxAllowedDate = `${maxAllowedYear}-12-31`;
  const [tripType, setTripType] = useState('oneWay');
  const [from, setFrom] = useState('HAN');
  const [to, setTo] = useState('SGN');
  const [departDate, setDepartDate] = useState('');
  const [returnDate, setReturnDate] = useState('');
  const [adultCount, setAdultCount] = useState(1);
  const [childCount, setChildCount] = useState(0);
  const [infantCount, setInfantCount] = useState(0);
  const [cabin, setCabin] = useState('economy');
  const [searchError, setSearchError] = useState('');
  const [promoNotice, setPromoNotice] = useState('');

  const passengers = adultCount + childCount + infantCount;

  const popularRoutes = POPULAR_ROUTES.map((route) => ({
    ...route,
    price: `${getRouteMinPrice(route.from, route.to).toLocaleString('vi-VN')}đ`,
  }));

  const promotions = PROMOTION_RULES;

  const upcomingFlights = [
    { code: 'VN223', route: 'Hà Nội → Sài Gòn', fromCode: 'HAN', toCode: 'SGN', time: '06:15 - 08:20', price: '1.650.000đ' },
    { code: 'VJ501', route: 'Sài Gòn → Đà Nẵng', fromCode: 'SGN', toCode: 'DAD', time: '09:10 - 10:35', price: '920.000đ' },
    { code: 'QH148', route: 'Hà Nội → Phú Quốc', fromCode: 'HAN', toCode: 'PQC', time: '11:40 - 13:50', price: '1.980.000đ' },
  ];

  const airportCodes = AIRPORTS;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchError('');

    if (adultCount < 1) {
      setSearchError('Phải có ít nhất 1 người lớn (từ 12 tuổi)');
      return;
    }

    if (infantCount > adultCount) {
      setSearchError('Số em bé (dưới 2 tuổi) không được vượt quá số người lớn');
      return;
    }

    if (passengers > 9) {
      setSearchError('Tổng số hành khách tối đa là 9 người mỗi lần đặt');
      return;
    }

    if (!departDate) {
      setSearchError('Vui lòng chọn ngày khởi hành');
      return;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const departDateObj = new Date(departDate);
    departDateObj.setHours(0, 0, 0, 0);

    if (departDateObj.getTime() < today.getTime()) {
      setSearchError('Ngày khởi hành không được là quá khứ');
      return;
    }

    if (departDateObj.getFullYear() > maxAllowedYear) {
      setSearchError(`Năm khởi hành chỉ được tối đa đến ${maxAllowedYear}`);
      return;
    }

    if (tripType === 'roundTrip') {
      if (!returnDate) {
        setSearchError('Vui lòng chọn ngày trở về');
        return;
      }

      const returnDateObj = new Date(returnDate);
      returnDateObj.setHours(0, 0, 0, 0);

      // Check if return date is at least 1 day after departure date
      const minReturnDate = new Date(departDateObj);
      minReturnDate.setDate(minReturnDate.getDate() + 1);
      minReturnDate.setHours(0, 0, 0, 0);

      if (returnDateObj.getTime() < minReturnDate.getTime()) {
        setSearchError('Ngày trở về phải cách ít nhất 1 ngày sau ngày khởi hành');
        return;
      }

      if (returnDateObj.getFullYear() > maxAllowedYear) {
        setSearchError(`Năm trở về chỉ được tối đa đến ${maxAllowedYear}`);
        return;
      }
    }

    onSearchFlight({
      tripType,
      from,
      to,
      departDate,
      returnDate: tripType === 'roundTrip' ? returnDate : null,
      autoSearch: true,
      passengers,
      passengerDetails: {
        adult: adultCount,
        child: childCount,
        infant: infantCount,
        total: passengers,
      },
      cabin,
    });
    onNavigate('search');
  };

  const handleQuickRoute = (fromAirport: string, toAirport: string) => {
    setFrom(fromAirport);
    setTo(toAirport);

    // Open search page with prefilled values so user can choose passenger counts first
    const today = new Date().toISOString().split('T')[0];
    const deptDate = departDate || today;

    setSearchError('');

    onSearchFlight({
      tripType,
      from: fromAirport,
      to: toAirport,
      departDate: deptDate,
      returnDate: tripType === 'roundTrip' ? returnDate : null,
      autoSearch: false,
      passengers,
      passengerDetails: {
        adult: adultCount,
        child: childCount,
        infant: infantCount,
        total: passengers,
      },
      cabin,
    });
    onNavigate('search');
  };

  const handleApplyPromotion = (promoCode: string) => {
    localStorage.setItem('activePromotionCode', promoCode);
    setPromoNotice(`Da ap dung ma ${promoCode}. Ma se duoc kiem tra dieu kien o buoc dat ve.`);
  };

  const handleViewAllFlights = () => {
    const today = new Date().toISOString().split('T')[0];
    onSearchFlight({
      tripType: 'oneWay',
      from: 'HAN',
      to: 'SGN',
      departDate: today,
      returnDate: null,
      autoSearch: true,
      autoSearchAll: true,
      passengers,
      passengerDetails: {
        adult: adultCount,
        child: childCount,
        infant: infantCount,
        total: passengers,
      },
      cabin,
    });
    onNavigate('search');
  };

  return (
    <div className="home-page">
      <section className="hero-intro">
        <div className="hero-copy">
          <p className="hero-kicker">SKYBLUE AIRLINES</p>
          <h1>Bay khắp Việt Nam với lịch trình linh hoạt và giá tốt mỗi ngày</h1>
          <p>{t('home.subtitle')}</p>
          <div className="hero-actions">
            <button className="hero-btn primary" onClick={handleViewAllFlights}>Xem tất cả chuyến bay</button>
            <button className="hero-btn ghost" onClick={() => onNavigate('status')}>Theo dõi trạng thái vé</button>
          </div>
        </div>
        <div className="hero-highlight">
          <h3>Khởi hành trong hôm nay</h3>
          <ul className="hero-upcoming-flights-grid">
            {upcomingFlights.map((flight) => (
              <li
                key={flight.code}
                className="hero-flight-card"
                onClick={() => handleQuickRoute(flight.fromCode, flight.toCode)}
                style={{ cursor: 'pointer' }}
              >
                <strong>{flight.code}</strong>
                <span>{flight.route}</span>
                <small>{flight.time} · từ {flight.price}</small>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="search-container">
        <form onSubmit={handleSearch} className="search-form">
          <div className="trip-type">
            <label>
              <input
                type="radio"
                value="oneWay"
                checked={tripType === 'oneWay'}
                onChange={(e) => setTripType(e.target.value)}
              />
              {t('home.oneWay')}
            </label>
            <label>
              <input
                type="radio"
                value="roundTrip"
                checked={tripType === 'roundTrip'}
                onChange={(e) => setTripType(e.target.value)}
              />
              {t('home.roundTrip')}
            </label>
          </div>

          <div className="search-inputs">
            <div className="input-group">
              <label>{t('home.from')}</label>
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                {airportCodes.map((airport) => (
                  <option key={airport.code} value={airport.code}>
                    {airport.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>{t('home.to')}</label>
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                {airportCodes.map((airport) => (
                  <option key={airport.code} value={airport.code}>
                    {airport.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>{t('home.departure')}</label>
              <input
                type="date"
                value={departDate}
                onChange={(e) => setDepartDate(e.target.value)}
                min={new Date().toISOString().split('T')[0]}
                max={maxAllowedDate}
                required
              />
            </div>

            {tripType === 'roundTrip' && (
              <div className="input-group">
                <label>{t('home.return')}</label>
                <input
                  type="date"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                  min={
                    departDate
                      ? new Date(new Date(departDate).getTime() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
                      : new Date(new Date().getTime() + 24 * 60 * 60 * 1000).toISOString().split('T')[0]
                  }
                  max={maxAllowedDate}
                />
              </div>
            )}

            <div className="input-group">
              <label>Người lớn (từ 12 tuổi)</label>
              <select value={adultCount} onChange={(e) => setAdultCount(Number(e.target.value))}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                  <option key={n} value={n}>{n} người lớn</option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>Trẻ em (2 - 11 tuổi)</label>
              <select value={childCount} onChange={(e) => setChildCount(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>{n} trẻ em</option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>Em bé (dưới 2 tuổi)</label>
              <select value={infantCount} onChange={(e) => setInfantCount(Number(e.target.value))}>
                {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{n} em bé</option>
                ))}
              </select>
            </div>

            <div className="input-group">
              <label>{t('home.cabin')}</label>
              <select value={cabin} onChange={(e) => setCabin(e.target.value)}>
                <option value="economy">Phổ thông</option>
                <option value="business">Thương gia</option>
                <option value="firstClass">Hạng nhất</option>
              </select>
            </div>
          </div>

          {searchError && (
            <div style={{
              background: '#fee2e2',
              border: '1px solid #fca5a5',
              color: '#b91c1c',
              borderRadius: '7px',
              padding: '10px',
              marginBottom: '10px',
              fontSize: '13px'
            }}>
              {searchError}
            </div>
          )}

          <button type="submit" className="search-button">
            {t('home.search')}
          </button>
        </form>
      </section>

      <section className="popular-routes-section">
        <h2>Điểm đến nổi bật</h2>
        <div className="routes-grid">
          {popularRoutes.map((route) => (
            <article
              key={`${route.from}-${route.to}`}
              className="route-card"
              onClick={() => handleQuickRoute(route.from, route.to)}
            >
              <span className="route-tag">{route.tag}</span>
              <h3>{route.city}</h3>
              <div className="route-airports">
                {route.from} → {route.to}
              </div>
              <div className="route-price">Từ {route.price}</div>
            </article>
          ))}
        </div>
      </section>

      <section className="promo-section">
        <h2>Ưu đãi dành cho bạn</h2>
        {promoNotice && <div className="promo-notice">{promoNotice}</div>}
        <div className="promo-grid">
          {promotions.map((promo) => (
            <div key={promo.code} className="promo-card">
              <h3>{promo.title}</h3>
              <p>{promo.description}</p>
              <div className="promo-code">Mã: {promo.code}</div>
              <div className="promo-meta">{promo.discountLabel}</div>
              <button type="button" className="promo-apply-btn" onClick={() => handleApplyPromotion(promo.code)}>
                Ap dung uu dai
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
