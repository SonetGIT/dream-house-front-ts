import type { Payment, PaymentStatusRef } from './paymentSlice';

export function canManagePayments(roleId: unknown) {
    return [1, 6, 18].includes(Number(roleId));
}

export function isPaidStatus(status?: PaymentStatusRef | null) {
    return status?.code?.toLowerCase() === 'paid'
        || status?.name?.trim().toLowerCase() === 'оплачен';
}

export function isPaymentPosted(payment: Payment, statuses: PaymentStatusRef[]) {
    return Boolean(payment.posted_at)
        || isPaidStatus(statuses.find((status) => Number(status.id) === Number(payment.status)) ?? payment.status_ref);
}

export function isActivePayment(payment: Payment, statuses: PaymentStatusRef[]) {
    const status = statuses.find((entry) => Number(entry.id) === Number(payment.status)) ?? payment.status_ref;
    return !payment.deleted && !['cancelled', 'canceled'].includes(status?.code?.toLowerCase() ?? '')
        && !['отменён', 'отменен'].includes(status?.name?.trim().toLowerCase() ?? '');
}
