import { apiRequest } from '@/utils/apiRequest';
import { listPurchaseOrders } from '../purchaseOrders/purchaseOrdersSlice';
import { isPurchaseOrderApproved } from '../purchaseOrders/purchaseOrderPaymentRules';
import type { SalesUnitPassportData } from '@/features/sales/slices/salesUnitPassportSlice';

interface SourceRecord {
    id: number;
    number?: number | string | null;
    name?: string | null;
    title?: string | null;
    contract_number?: string | null;
    unit_number?: string | null;
}

export function paymentSourceCode(code?: string | null) {
    return (code ?? '').toLowerCase().replace(/[_-]/g, '');
}

export async function listPaymentSources(code: string, projectId: number, blockId?: number) {
    const scope = { project_id: projectId, block_id: blockId };
    if (code === 'purchaseorder') {
        const orders = await listPurchaseOrders({ ...scope, statuses: [9, 3, 5] });
        return orders.filter(isPurchaseOrderApproved).map((order) => ({
            id: order.id,
            name: `Закуп № ${order.number || order.id}`,
        }));
    }

    const routes: Record<string, string> = {
        salesdeal: '/sales/deals/search',
        salesreservation: '/sales/units/search',
        workperformed: '/workPerformed/search',
        materialrequest: '/materialRequests/search',
    };
    const route = Object.hasOwn(routes, code) ? routes[code] : undefined;
    if (!route) return [];

    const records = new Map<number, string>();
    for (let page = 1; ; page += 1) {
        const { data, pagination } = await apiRequest<SourceRecord[]>(route, 'POST', { ...scope, page, size: 50 });
        if (!Array.isArray(data)) throw new Error('Сервер не вернул список источников');
        for (const item of data) {
            records.set(item.id, String(item.name || item.title || item.contract_number || item.unit_number || item.number || `№ ${item.id}`));
        }
        if (!data.length || (!pagination?.hasNext && page >= (pagination?.pages ?? 1))) break;
    }
    return [...records].map(([id, name]) => ({ id, name }));
}

export async function listUnitReservations(unitId: number) {
    const { data } = await apiRequest<SalesUnitPassportData>(`/sales/units/${unitId}/passport`, 'GET');
    const options = new Map<number, string>();
    for (const client of data.unit?.clients ?? []) {
        for (const reservation of client.reservations ?? []) {
            options.set(reservation.id, `Бронь № ${reservation.id} · ${client.full_name}`);
        }
    }
    return [...options].map(([id, name]) => ({ id, name }));
}
