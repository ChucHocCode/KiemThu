import { useEffect, useMemo, useState } from 'react';
import '../styles/Status.css';
import { api } from '../lib/api';

interface StatusPageProps {
  onNavigate: (page: string) => void;
}

const HOLD_WINDOW_MS = 60 * 60 * 1000;

const formatDateVi = (dateStr: string): string => {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '---';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};

const formatRemain = (ms: number): string => {
  const safe = Math.max(0, ms);
  const totalSec = Math.floor(safe / 1000);
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};

export const StatusPage = ({ onNavigate }: StatusPageProps) => {
  const [ticketCodeInput, setTicketCodeInput] = useState(localStorage.getItem('currentTicketCode') || '');
  const [ticketCodeQuery, setTicketCodeQuery] = useState(localStorage.getItem('currentTicketCode') || '');
  const [view, setView] = useState<'list' | 'detail'>('list');
  const [selected, setSelected] = useState<any>(null);
  const [tickets, setTickets] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'HELD' | 'ACTIVE' | 'REFUNDED' | 'EXCHANGED'>('ALL');
  const [nowTick, setNowTick] = useState(Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const fetchTickets = async () => {
      setLoading(true);
      try {
        const response = await api.tickets.list();
        setTickets(response.data || []);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    fetchTickets();
  }, []);

  const filtered = useMemo(() => {
    const uniqueByContent = new Map<string, any>();
    for (const item of tickets) {
      const key = [item.passenger, item.departureCity, item.arrivalCity, item.flightDate, item.flightTime, item.status].join('|');
      if (!uniqueByContent.has(key)) uniqueByContent.set(key, item);
    }
    return Array.from(uniqueByContent.values()).filter((item) => {
      const byCode = item.code?.toLowerCase().includes(ticketCodeQuery.toLowerCase().trim());
      const byStatus = statusFilter === 'ALL' ? true : item.status === statusFilter;
      return byCode && byStatus;
    });
  }, [tickets, ticketCodeQuery, statusFilter]);

  const mapTag = (status: string) => {
    if (status === 'ACTIVE') return 'ok';
    if (status === 'HELD') return 'warn';
    if (status === 'REFUNDED') return 'refund';
    if (status === 'EXCHANGED') return 'exchange';
    return 'muted';
  };

  const mapStatusLabel = (status: string) => {
    if (status === 'ACTIVE') return 'Đã xuất vé';
    if (status === 'HELD') return 'Đang giữ chỗ';
    if (status === 'REFUNDED') return 'Đã hoàn vé';
    if (status === 'EXCHANGED') return 'Đã đổi vé';
    return status;
  };

  const getHoldInfo = (ticket: any) => {
    if (ticket?.status !== 'HELD' || !ticket?.createdAt) return null;
    const createdAt = new Date(ticket.createdAt).getTime();
    const expiresAt = createdAt + HOLD_WINDOW_MS;
    const remainMs = expiresAt - nowTick;
    return { expiresAt, remainMs, expired: remainMs <= 0 };
  };

  const goToPayment = (ticket: any) => {
    localStorage.setItem('currentTicketCode', ticket.code);
    sessionStorage.setItem('paymentIntent', ticket.code);
    onNavigate('payment');
  };

  const openDetail = (item: any) => {
    localStorage.setItem('currentTicketCode', item.code);
    setSelected(item);
    setView('detail');
  };

  const applySearch = () => {
    setTicketCodeQuery(ticketCodeInput.trim().toUpperCase());
  };

  if (view === 'detail' && selected) {
    const holdInfo = getHoldInfo(selected);

    return (
      <div className="status-page">
        <div className="status-container">
          <section className="detail-layout">
            <div className="detail-main">
              <h1 className="page-title-primary">Chi tiết vé</h1>

              <div className="detail-card">
                <div className="detail-row"><span>Mã vé</span><strong>{selected.code}</strong></div>
                <div className="detail-row"><span>Hành khách</span><strong>{selected.passenger || '---'}</strong></div>
                <div className="detail-row">
                  <span>Hành trình</span>
                  <strong>{selected.departureCity} → {selected.arrivalCity}</strong>
                </div>
                <div className="detail-row">
                  <span>Ngày bay</span>
                  <strong>{formatDateVi(selected.flightDate)} · {selected.flightTime}</strong>
                </div>
                <div className="detail-row">
                  <span>Giá vé</span>
                  <strong className="detail-price">{Number(selected.price || 0).toLocaleString('vi-VN')} đ</strong>
                </div>
                <div className="detail-row">
                  <span>Trạng thái</span>
                  <span className={`tx-status ${mapTag(selected.status)}`}>{mapStatusLabel(selected.status)}</span>
                </div>

                {selected.status === 'HELD' && holdInfo && (
                  <div className={`hold-notice ${holdInfo.expired ? 'expired' : holdInfo.remainMs < 10 * 60 * 1000 ? 'urgent' : ''}`}>
                    {holdInfo.expired ? (
                      <>
                        <strong>Đã hết thời gian giữ chỗ</strong>
                        <p>Vé này đã quá 1 giờ giữ chỗ và có thể đã bị hủy. Vui lòng đặt lại.</p>
                      </>
                    ) : (
                      <>
                        <strong>Thời gian giữ chỗ còn lại: {formatRemain(holdInfo.remainMs)}</strong>
                        <p>Vé sẽ tự động hủy nếu chưa thanh toán trong thời gian trên.</p>
                      </>
                    )}
                  </div>
                )}

                <div className="action-buttons">
                  <button className="btn-refund" onClick={() => setView('list')}>
                    ← Quay lại danh sách
                  </button>

                  {selected.status === 'HELD' && !holdInfo?.expired && (
                    <button
                      className="btn-pay-now"
                      onClick={() => goToPayment(selected)}
                    >
                      Thanh toán ngay
                    </button>
                  )}

                  {selected.status === 'ACTIVE' && (
                    <button
                      className="btn-exchange"
                      onClick={() => {
                        localStorage.setItem('currentTicketCode', selected.code);
                        onNavigate('refund-exchange');
                      }}
                    >
                      Hoàn / đổi vé
                    </button>
                  )}
                </div>
              </div>
            </div>

            <aside className="timeline-card">
              <h3>Dòng thời gian trạng thái</h3>
              <ul className="timeline-list">
                <li className={`tl-item ${['HELD', 'ACTIVE', 'REFUNDED', 'EXCHANGED'].includes(selected.status) ? 'done' : ''}`}>
                  <span className="tl-dot" />
                  <span>Đặt chỗ &amp; giữ chỗ</span>
                </li>
                <li className={`tl-item ${selected.status === 'HELD' ? 'current' : ''}`}>
                  <span className="tl-dot" />
                  <span>Chờ thanh toán</span>
                </li>
                <li className={`tl-item ${['ACTIVE', 'REFUNDED', 'EXCHANGED'].includes(selected.status) ? 'done' : ''}`}>
                  <span className="tl-dot" />
                  <span>Đã xuất vé</span>
                </li>
                {selected.status === 'REFUNDED' && (
                  <li className="tl-item done">
                    <span className="tl-dot" />
                    <span>Đã hoàn vé</span>
                  </li>
                )}
                {selected.status === 'EXCHANGED' && (
                  <li className="tl-item done">
                    <span className="tl-dot" />
                    <span>Đã đổi vé</span>
                  </li>
                )}
              </ul>

              {selected.status === 'HELD' && !holdInfo?.expired && (
                <div className="timeline-pay-hint">
                  <p>Vé đang chờ thanh toán. Nhấn <strong>"Thanh toán ngay"</strong> để hoàn tất và nhận vé điện tử.</p>
                </div>
              )}
            </aside>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="status-page">
      <div className="status-container">
        <h1 className="page-title-primary">Danh sách vé theo dõi trạng thái</h1>

        <div className="search-form">
          <div className="search-group">
            <input
              type="text"
              placeholder="VD: VN8823X"
              value={ticketCodeInput}
              onChange={(e) => setTicketCodeInput(e.target.value.toUpperCase())}
              className="search-input"
              onKeyDown={(e) => e.key === 'Enter' && applySearch()}
            />
            <button type="button" className="search-btn" onClick={applySearch}>Tìm vé</button>
          </div>
        </div>

        <section className="ticket-info">
          <div className="status-tabs">
            <button className={statusFilter === 'ALL' ? 'active' : ''} onClick={() => setStatusFilter('ALL')}>Tất cả vé</button>
            <button className={statusFilter === 'HELD' ? 'active' : ''} onClick={() => setStatusFilter('HELD')}>Đang giữ chỗ</button>
            <button className={statusFilter === 'ACTIVE' ? 'active' : ''} onClick={() => setStatusFilter('ACTIVE')}>Đã xuất vé</button>
            <button className={statusFilter === 'REFUNDED' ? 'active' : ''} onClick={() => setStatusFilter('REFUNDED')}>Đã hoàn vé</button>
            <button className={statusFilter === 'EXCHANGED' ? 'active' : ''} onClick={() => setStatusFilter('EXCHANGED')}>Đã đổi vé</button>
          </div>

          <table className="transaction-table">
            <thead>
              <tr>
                <th>Mã vé / Hành khách</th>
                <th>Trạng thái</th>
                <th>Hành trình · Ngày bay</th>
                <th>Giá vé</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: '#79869b' }}>Đang tải dữ liệu vé...</td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: '#79869b' }}>Không tìm thấy vé nào</td></tr>
              )}
              {filtered.map((item) => {
                const holdInfo = getHoldInfo(item);
                return (
                  <tr key={item.code}>
                    <td>
                      <strong>{item.code}</strong>
                      <div className="subtext">{item.passenger}</div>
                    </td>
                    <td>
                      <span className={`tx-status ${mapTag(item.status)}`}>{mapStatusLabel(item.status)}</span>
                      {item.status === 'HELD' && holdInfo && !holdInfo.expired && (
                        <div className="subtext" style={{ marginTop: 4, color: '#b45309' }}>
                          Còn {formatRemain(holdInfo.remainMs)}
                        </div>
                      )}
                      {item.status === 'HELD' && holdInfo?.expired && (
                        <div className="subtext" style={{ marginTop: 4, color: '#dc2626' }}>Hết hạn giữ chỗ</div>
                      )}
                    </td>
                    <td>
                      {item.departureCity} → {item.arrivalCity}
                      <div className="subtext">{formatDateVi(item.flightDate)} · {item.flightTime}</div>
                    </td>
                    <td>
                      <strong>{Number(item.price || 0).toLocaleString('vi-VN')} đ</strong>
                    </td>
                    <td>
                      <button
                        className="btn-view"
                        onClick={() => openDetail(item)}
                      >
                        Xem chi tiết
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
};
