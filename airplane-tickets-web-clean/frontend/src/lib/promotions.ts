export type PromotionCode = 'SKYSPRING25' | 'FAMILYTRIP' | 'BIZFLEX';

export interface PromotionContext {
  tripType: 'oneWay' | 'roundTrip';
  cabin: string;
  departDate: string;
  adult: number;
  child: number;
  infant: number;
  totalBeforeDiscount: number;
}

export interface PromotionRule {
  code: PromotionCode;
  title: string;
  description: string;
  discountLabel: string;
  evaluate: (context: PromotionContext) => { eligible: boolean; reason?: string; discountAmount: number };
}

export interface PromotionEvaluation {
  code: PromotionCode;
  title: string;
  description: string;
  discountLabel: string;
  eligible: boolean;
  reason?: string;
  discountAmount: number;
}

const roundCurrency = (value: number) => Math.max(0, Math.round(value));

const dateCutoffOfDepartYear = (departDate: string, month: number, day: number): number => {
  const depart = new Date(`${departDate}T00:00:00`);
  const year = Number.isNaN(depart.getTime()) ? new Date().getFullYear() : depart.getFullYear();
  return new Date(year, month - 1, day, 23, 59, 59, 999).getTime();
};

export const PROMOTION_RULES: PromotionRule[] = [
  {
    code: 'SKYSPRING25',
    title: 'Flash Sale 48h',
    description: 'Giảm tới 25% cho các chặng nội địa khởi hành trước 30/04.',
    discountLabel: 'Giảm 25% tối đa 700.000đ',
    evaluate: (context) => {
      const departAt = new Date(`${context.departDate}T00:00:00`).getTime();
      const cutoff = dateCutoffOfDepartYear(context.departDate, 4, 30);

      if (Number.isNaN(departAt) || departAt > cutoff) {
        return {
          eligible: false,
          reason: 'Mã SKYSPRING25 chỉ áp dụng cho chuyến bay khởi hành trước hoặc trong ngày 30/04.',
          discountAmount: 0,
        };
      }

      if (context.totalBeforeDiscount < 500000) {
        return {
          eligible: false,
          reason: 'Mã SKYSPRING25 yêu cầu tổng tiền tối thiểu 500.000đ.',
          discountAmount: 0,
        };
      }

      const rawDiscount = context.totalBeforeDiscount * 0.25;
      return {
        eligible: true,
        discountAmount: roundCurrency(Math.min(rawDiscount, 700000)),
      };
    },
  },
  {
    code: 'FAMILYTRIP',
    title: 'Combo Gia Đình',
    description: 'Mua 3 vé người lớn tặng 1 hành lý ký gửi 23kg.',
    discountLabel: 'Giảm 300.000đ khi có từ 3 hành khách',
    evaluate: (context) => {
      const totalPassenger = context.adult + context.child + context.infant;
      if (totalPassenger < 3) {
        return {
          eligible: false,
          reason: 'Mã FAMILYTRIP yêu cầu ít nhất 3 hành khách.',
          discountAmount: 0,
        };
      }

      if (context.totalBeforeDiscount < 1500000) {
        return {
          eligible: false,
          reason: 'Mã FAMILYTRIP yêu cầu tổng tiền tối thiểu 1.500.000đ.',
          discountAmount: 0,
        };
      }

      return {
        eligible: true,
        discountAmount: 300000,
      };
    },
  },
  {
    code: 'BIZFLEX',
    title: 'Doanh Nhân Linh Hoạt',
    description: 'Đổi giờ bay miễn phí 1 lần cho hạng Thương gia.',
    discountLabel: 'Giảm 200.000đ cho hạng Thương gia/Hạng nhất',
    evaluate: (context) => {
      if (context.cabin !== 'business' && context.cabin !== 'firstClass') {
        return {
          eligible: false,
          reason: 'Mã BIZFLEX chỉ áp dụng cho hạng Thương gia hoặc Hạng nhất.',
          discountAmount: 0,
        };
      }

      if (context.totalBeforeDiscount < 1800000) {
        return {
          eligible: false,
          reason: 'Mã BIZFLEX yêu cầu tổng tiền tối thiểu 1.800.000đ.',
          discountAmount: 0,
        };
      }

      return {
        eligible: true,
        discountAmount: 200000,
      };
    },
  },
];

export const normalizePromotionCode = (raw: string): string => raw.trim().toUpperCase();

export const getPromotionRule = (code: string): PromotionRule | undefined => {
  const normalized = normalizePromotionCode(code);
  return PROMOTION_RULES.find((rule) => rule.code === normalized);
};

export const evaluatePromotion = (code: string, context: PromotionContext): PromotionEvaluation | null => {
  const rule = getPromotionRule(code);
  if (!rule) return null;

  const result = rule.evaluate(context);
  return {
    code: rule.code,
    title: rule.title,
    description: rule.description,
    discountLabel: rule.discountLabel,
    eligible: result.eligible,
    reason: result.reason,
    discountAmount: roundCurrency(result.discountAmount),
  };
};
