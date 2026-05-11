const REFUND_RATE_BY_CLASS = {
    Economy: 0.2,
    Premium: 0.15,
    Business: 0.1,
};
export function calculateRefund(basePrice, seatClass, canRefund) {
    if (!canRefund) {
        return {
            eligible: false,
            reason: "Ve hien tai khong du dieu kien hoan",
            fee: 0,
            refundableAmount: 0,
        };
    }
    const rate = REFUND_RATE_BY_CLASS[seatClass] ?? 0.25;
    const fee = Number((basePrice * rate).toFixed(2));
    const refundableAmount = Number(Math.max(basePrice - fee, 0).toFixed(2));
    return {
        eligible: true,
        fee,
        refundableAmount,
    };
}
export function evaluateSeatAvailability(flightNo) {
    const suffix = Number.parseInt(flightNo.replace(/\D/g, ""), 10);
    if (Number.isNaN(suffix))
        return true;
    // Simulate seat inventory: every 5th flight number is full.
    return suffix % 5 !== 0;
}
export function calculateExchange(oldPrice, newPrice) {
    const difference = Number((newPrice - oldPrice).toFixed(2));
    if (difference > 0) {
        return {
            seatAvailable: true,
            difference,
            direction: "TOPUP",
        };
    }
    if (difference < 0) {
        return {
            seatAvailable: true,
            difference,
            direction: "REFUND",
        };
    }
    return {
        seatAvailable: true,
        difference,
        direction: "EVEN",
    };
}
