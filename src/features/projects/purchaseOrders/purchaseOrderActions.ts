import type { User } from '@/features/users/userSlice';
import type { PurchaseOrderItem } from '../purchaseOrderItems/purchaseOrderItemsSlice';
import type { PurchaseOrder } from './purchaseOrdersSlice';

export const purchaseOrderStages = [
    { stage: 'purchasing_agent', label: 'Снабженец' },
    { stage: 'main_accountant', label: 'Главбух' },
    { stage: 'general_director', label: 'Ген. директор' },
] as const;

export function getPurchaseOrderSignStage(order: PurchaseOrder, user?: User | null) {
    if (!user || order.deleted) return null;
    const role = Number(user.role_id);
    const status = Number(order.status);
    if ((status === 1 || status === 8) && !order.approved_by_purchasing_agent
        && (role === 1 || isPurchasingAgentForOrder(order, user))) return 'purchasing_agent';
    if (status !== 2 || !order.approved_by_purchasing_agent || order.approved_by_general_director) return null;
    if (!order.approved_by_main_accountant) return role === 1 || role === 18 ? 'main_accountant' : null;
    return role === 1 || role === 2 ? 'general_director' : null;
}

function isPurchasingAgentForOrder(order: PurchaseOrder, user: User) {
    return Number(user.role_id) === 7 && Number(user.id) === Number(order.created_user_id);
}

function normalizedItemStatus(label: string) {
    return label.trim().toLowerCase().replace(/ё/g, 'е');
}

function isClosedItemStatus(status: string) {
    return status.startsWith('отмен') || status.startsWith('полностью доставлен')
        || status.startsWith('полностью принят') || status === 'не доставлен';
}

export function canReceivePurchaseOrderItem(order: PurchaseOrder, item: PurchaseOrderItem, itemStatus: string) {
    const status = normalizedItemStatus(itemStatus);
    return !order.deleted && !item.deleted && [9, 3].includes(Number(order.status))
        && purchaseOrderStages.every(({ stage }) => order[`approved_by_${stage}`])
        && Number(item.quantity) > Number(item.delivered_quantity ?? 0)
        && status !== '—' && !status.startsWith('#') && !isClosedItemStatus(status);
}

export function canEditPurchaseOrderItems(order: PurchaseOrder, user?: User | null) {
    return Boolean(user && !order.deleted && [1, 8].includes(Number(order.status))
        && purchaseOrderStages.every(({ stage }) => !order[`approved_by_${stage}`])
        && (Number(user.role_id) === 1 || isPurchasingAgentForOrder(order, user)));
}

export const canDeletePurchaseOrderItem = canEditPurchaseOrderItems;

export function canReworkPurchaseOrder(order: PurchaseOrder, user?: User | null) {
    return Boolean(user && !order.deleted && Number(order.status) === 2
        && !order.approved_by_general_director
        && ([1, 2, 18].includes(Number(user.role_id)) || isPurchasingAgentForOrder(order, user)));
}

export function canDeletePurchaseOrder(order: PurchaseOrder, user?: User | null) {
    return Number(order.status) === 1 && canDeletePurchaseOrderItem(order, user)
        && purchaseOrderStages.every(({ stage }) => !order[`approved_by_${stage}`])
        && !order.items?.some((item) => Number(item.delivered_quantity ?? 0) > 0);
}

export function canMarkPurchaseOrderItemInDelivery(
    order: PurchaseOrder,
    item: PurchaseOrderItem,
    itemStatus: string,
    user?: User | null,
) {
    if (!user || order.deleted || item.deleted || Number(item.delivered_quantity ?? 0) !== 0) {
        return false;
    }

    const canDeliver = Number(user.role_id) === 1 || isPurchasingAgentForOrder(order, user)
        || (Number(user.role_id) === 13 && Number(user.supplier_id) > 0
            && Number(user.supplier_id) === Number(item.supplier_id));

    const status = normalizedItemStatus(itemStatus);
    return canDeliver && canReceivePurchaseOrderItem(order, item, itemStatus)
        && !status.startsWith('частично')
        && !['в пути', 'в доставке', 'на доставке'].includes(status);
}
