import type { Payment, PaymentStatusRef } from '../payments/paymentSlice';
import { isActivePayment } from '../payments/paymentRules';
import type { PurchaseOrder } from './purchaseOrdersSlice';

export function isPurchaseOrderApproved(order: PurchaseOrder) {
    return !order.deleted && Boolean(order.approved_by_purchasing_agent
        && order.approved_by_main_accountant && order.approved_by_general_director);
}

export function purchaseOrderPaymentGroups(order: PurchaseOrder, payments: Payment[], statuses: PaymentStatusRef[], excludeId?: number) {
    const groups = new Map<string, { supplierId: number; currency: number; limit: number; allocated: number }>();
    const groupFor = (supplierId: number, currency: number) => {
        const key = `${supplierId}:${currency}`;
        const group = groups.get(key) ?? { supplierId, currency, limit: 0, allocated: 0 };
        groups.set(key, group);
        return group;
    };
    for (const item of order.items ?? []) {
        if (!item.deleted && Number(item.supplier_id) > 0) {
            groupFor(Number(item.supplier_id), Number(item.currency)).limit += Math.round(Number(item.quantity) * Number(item.price) * 100);
        }
    }
    for (const payment of payments) {
        if (Number(payment.id) !== excludeId && isActivePayment(payment, statuses)) {
            groupFor(Number(payment.counterparty_id), Number(payment.currency)).allocated += Math.round(Number(payment.amount) * 100);
        }
    }
    return [...groups.values()];
}
