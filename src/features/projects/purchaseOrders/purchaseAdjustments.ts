import type { User } from '@/features/users/userSlice';
import { apiRequest } from '@/utils/apiRequest';
import type { PurchaseOrderItem } from '../purchaseOrderItems/purchaseOrderItemsSlice';
import type { PurchaseOrder } from './purchaseOrdersSlice';

export const adjustmentStages = [
    { stage: 'purchasing_agent', label: 'Снабженец' },
    { stage: 'warehouse_manager', label: 'Склад' },
    { stage: 'main_accountant', label: 'Главбух' },
    { stage: 'general_director', label: 'Ген. директор' },
] as const;

export type AdjustmentStage = typeof adjustmentStages[number]['stage'];
type SignPermission = boolean | AdjustmentStage | AdjustmentStage[] | Partial<Record<AdjustmentStage, boolean>>;

export interface AdjustmentReference {
    id: number;
    code: string;
    name: string;
    sort_order?: number;
    deleted?: boolean;
}

export interface AdjustmentLine {
    purchase_order_item_id: number;
    type_id: number;
    quantity: number;
    deleted?: boolean;
}

export interface AdjustmentInput {
    purchase_order_id: number;
    warehouse_id: number | null;
    reason: string;
    comment: string | null;
    items: AdjustmentLine[];
}

export type PurchaseAdjustment = AdjustmentInput & {
    id: number;
    number?: number | string | null;
    status_id: number;
    status_code?: string | null;
    status?: AdjustmentReference | null;
    created_at?: string | null;
    submitted_at?: string | null;
    deleted?: boolean;
    warehouse?: { id: number; name: string } | null;
    rework_reason?: string | null;
    can_sign?: SignPermission;
    next_stage?: AdjustmentStage | null;
    can_edit?: boolean;
    can_delete?: boolean;
    can_rework?: boolean;
    signatures?: Partial<Record<AdjustmentStage, { user_id?: number | null; signed_at?: string | null }>>;
} & Partial<Record<`approved_by_${AdjustmentStage}`, boolean | null>>
    & Partial<Record<`approved_by_${AdjustmentStage}_time`, string | null>>
    & Partial<Record<`${AdjustmentStage}_user_id`, number | null>>;

export async function loadPurchaseAdjustments(orderId: number) {
    const { data } = await apiRequest<PurchaseAdjustment[] | {
        documents?: PurchaseAdjustment[];
        adjustments?: PurchaseAdjustment[];
        items?: PurchaseAdjustment[];
    }>(
        `/purchaseAdjustments/order/${orderId}`, 'GET',
    );
    const documents = Array.isArray(data) ? data : data?.documents ?? data?.adjustments ?? data?.items;
    if (!Array.isArray(documents)) throw new Error('Сервер не вернул список документов');
    return documents.filter((document) => !document.deleted);
}

export async function loadAdjustmentReferences(kind: 'types' | 'statuses') {
    const { data } = await apiRequest<AdjustmentReference[]>(`/purchaseAdjustments/${kind}`, 'GET');
    if (!Array.isArray(data)) throw new Error('Сервер не вернул справочник документов');
    return data.filter((entry) => !entry.deleted).sort((left, right) => (left.sort_order ?? 0) - (right.sort_order ?? 0));
}

export function adjustmentStatus(document: PurchaseAdjustment, statuses: AdjustmentReference[]) {
    return statuses.find((entry) => Number(entry.id) === Number(document.status_id)) ?? document.status;
}

export function adjustmentStatusCode(document: PurchaseAdjustment, statuses: AdjustmentReference[]) {
    const status = adjustmentStatus(document, statuses);
    const name = status?.name?.trim().toLowerCase();
    if (name === 'черновик') return 'draft';
    if (name === 'на доработке') return 'rework';
    if (name === 'на согласовании' || name === 'на подписании') return 'in_review';
    if (name === 'согласован' || name === 'проведён' || name === 'проведен') return 'approved';
    return (status?.code ?? document.status_code ?? '').trim().toLowerCase();
}

function isReworkStatus(code: string) {
    return ['rework', 'needs_rework', 'on_rework', 'returned', 'returned_for_rework'].includes(code);
}

export function isFinalAdjustment(document: PurchaseAdjustment, statuses: AdjustmentReference[]) {
    return adjustmentSignature(document, 'general_director').approved
        || ['completed', 'approved', 'signed', 'applied', 'posted', 'processed'].includes(adjustmentStatusCode(document, statuses));
}

export function adjustmentSignature(document: PurchaseAdjustment, stage: AdjustmentStage) {
    const signature = document.signatures?.[stage];
    const approvedTime = document[`approved_by_${stage}_time`] ?? signature?.signed_at;
    return {
        approved: Boolean(document[`approved_by_${stage}`] || approvedTime),
        approvedTime,
        userId: document[`${stage}_user_id`] ?? signature?.user_id,
    };
}

export function nextAdjustmentSignature(document: PurchaseAdjustment, statuses: AdjustmentReference[] = []): AdjustmentStage | null {
    if (isFinalAdjustment(document, statuses)) return null;
    const next = adjustmentStages.find(({ stage }) => !adjustmentSignature(document, stage).approved)?.stage;
    if (!next) return null;
    const permission = document.can_sign;
    if (!permission) return null;
    if (typeof permission === 'string') return permission === next ? next : null;
    if (Array.isArray(permission)) return permission.includes(next) ? next : null;
    if (typeof permission === 'object') return permission[next] ? next : null;
    return !document.next_stage || document.next_stage === next ? next : null;
}

export function canManagePurchaseAdjustments(order: PurchaseOrder, user?: User | null) {
    return Boolean(user && (Number(user.role_id) === 1
        || (Number(user.role_id) === 7 && Number(user.id) === Number(order.created_user_id))));
}

export function adjustmentActions(document: PurchaseAdjustment, statuses: AdjustmentReference[], owner: boolean, user?: User | null) {
    const code = adjustmentStatusCode(document, statuses);
    const draft = code === 'draft';
    const rework = isReworkStatus(code);
    const signed = adjustmentStages.some(({ stage }) => adjustmentSignature(document, stage).approved);
    const final = isFinalAdjustment(document, statuses);
    const reviewing = ['pending', 'in_review', 'on_approval', 'pending_approval', 'review', 'signing', 'on_signing'].includes(code)
        || (signed && !draft && !rework);
    const canRework = owner || [2, 18].includes(Number(user?.role_id))
        || nextAdjustmentSignature(document, statuses) === 'warehouse_manager';
    return {
        edit: owner && !signed && (draft || rework || document.can_edit === true) && document.can_edit !== false,
        delete: owner && draft && !signed && !document.submitted_at && !document.rework_reason && document.can_delete !== false,
        rework: !final && (document.can_rework ?? (reviewing && canRework)),
    };
}

export function availableAdjustmentQuantity(
    item: PurchaseOrderItem,
    type: AdjustmentReference,
    documents: PurchaseAdjustment[],
    statuses: AdjustmentReference[],
    editingId?: number,
) {
    const delivered = Number(item.delivered_quantity ?? 0);
    const total = type.code === 'return_received' ? delivered : Number(item.quantity) - delivered;
    const reserved = documents.reduce((sum, document) => {
        const status = adjustmentStatusCode(document, statuses);
        if (Number(document.id) === editingId || document.deleted
            || ['draft', 'cancelled', 'canceled', 'rejected'].includes(status)
            || isReworkStatus(status) || isFinalAdjustment(document, statuses)) return sum;
        return sum + (document.items ?? []).reduce((amount, line) =>
            !line.deleted && Number(line.purchase_order_item_id) === Number(item.id) && Number(line.type_id) === Number(type.id)
                ? amount + Number(line.quantity) : amount, 0);
    }, 0);
    return Math.max(0, Math.round((total - reserved) * 1000) / 1000);
}
