import React, { useEffect, useState } from 'react';
import { Button, Collapse } from '@mui/material';
import { ApprovalStagesCell, ApprovalStagesHeader } from '@/components/ui/ApprovalStages';
import { formatDateTime } from '@/utils/formatDateTime';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { PurchaseOrder } from './purchaseOrdersSlice';
import PurchaseOrdersItemsTable from '../purchaseOrderItems/PurchaseOrdersItemsTable';
import type { User } from '@/features/users/userSlice';
import {
    canDeletePurchaseOrder,
    canDeletePurchaseOrderItem,
    canMarkPurchaseOrderItemInDelivery,
    canReworkPurchaseOrder,
    getPurchaseOrderSignStage,
    purchaseOrderStages,
} from './purchaseOrderActions';
import PurchaseOrderPayments from './PurchaseOrderPayments';
import { formatNumber } from '@/utils/formatNumber';
import type { PurchaseOrderItem } from '../purchaseOrderItems/purchaseOrderItemsSlice';
import PurchaseOrderDraftDelete from './PurchaseOrderDraftDelete';
import PurchaseOrderReworkReason from './PurchaseOrderReworkReason';
import PurchaseOrderAdjustments from './PurchaseOrderAdjustments';
import { isPurchaseOrderApproved } from './purchaseOrderPaymentRules';

const statusColors: Record<number, string> = {
    1: 'bg-gray-100 text-gray-600 border-gray-200',
    2: 'bg-blue-100 text-blue-800 border-blue-200',
    3: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    5: 'bg-green-100 text-green-800 border-green-200',
    8: 'bg-red-100 text-red-800 border-red-200',
    9: 'bg-green-100 text-green-800 border-green-200',
};

interface PropsType {
    data: PurchaseOrder[];
    refs: Record<string, ReferenceResult>;
    onDeleteMatReqOrderId: (id: number) => void;
    onDeleteMatReqOrderItemId: (id: number) => void;
    onForDelivery: (id: number) => void;
    onEditItem: (order: PurchaseOrder, item: PurchaseOrderItem) => void;
    onRework: (order: PurchaseOrder) => void;
    onOrderChanged: (warehouseId?: number) => void;
    recentReworkReasons: Record<number, string>;
    user?: User | null;
    deliveryPending: boolean;
    onSign: (order: PurchaseOrder) => void;
    signing: boolean;
    refreshVersion: number;
    openOrderId?: number | null;
}

export default function PurchaseOrdersTable({
    data,
    refs,
    onDeleteMatReqOrderId,
    onDeleteMatReqOrderItemId,
    onForDelivery,
    onEditItem,
    onRework,
    onOrderChanged,
    recentReworkReasons,
    user,
    deliveryPending,
    onSign,
    signing,
    refreshVersion,
    openOrderId,
}: PropsType) {
    const [openRows, setOpenRows] = useState<Record<number, boolean>>({});

    useEffect(() => {
        if (!openOrderId) return;

        const exists = data?.some((po) => po.id === openOrderId);
        if (!exists) return;

        setOpenRows((prev) => ({
            ...prev,
            [openOrderId]: true,
        }));

        const timeoutId = window.setTimeout(() => {
            document
                .getElementById(`purchase-order-row-${openOrderId}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);

        return () => window.clearTimeout(timeoutId);
    }, [openOrderId, data]);

    const toggleRow = (id: number) => {
        setOpenRows((prev) => ({
            ...prev,
            [id]: !prev[id],
        }));
    };

    return (
        <div className="space-y-4">
            <div className="overflow-hidden bg-white border rounded-lg">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 z-10 bg-gray-50">
                            <tr className="border-b">
                                <th className="w-12 px-4 py-3 text-left bg-blue-50"></th>

                                <th className="w-12 px-3 py-3 text-sm font-semibold text-center text-blue-700 bg-blue-50">
                                    №
                                </th>

                                <th className="px-4 py-3 text-xs font-semibold text-center text-blue-700 uppercase border-l bg-blue-50">
                                    Блок
                                </th>

                                <th className="px-4 py-3 text-xs font-semibold text-center text-blue-700 uppercase border-l bg-blue-50">
                                    Дата создания
                                </th>

                                <th className="px-4 py-3 text-xs font-semibold text-center text-blue-700 uppercase border-l bg-blue-50">
                                    Статус
                                </th>

                                <th className="px-4 py-3 text-xs font-semibold text-center text-blue-700 uppercase border-l bg-blue-50">
                                    Позиции
                                </th>
                                <th className="px-4 py-3 text-xs font-semibold text-center text-blue-700 uppercase border-l bg-blue-50">
                                    Итого
                                </th>
                                <ApprovalStagesHeader />
                                <th className="w-24 px-4 py-3 text-center border-l bg-gray-50">
                                    <div className="text-xs text-gray-600 uppercase">Действия</div>
                                </th>
                            </tr>
                        </thead>

                        <tbody>
                            {data?.map((po) => {
                                const stageToSign = getPurchaseOrderSignStage(po, user);
                                const role = Number(user?.role_id);
                                const canRework = canReworkPurchaseOrder(po, user);
                                const items = (po.items ?? []).filter((item) => !item.deleted);
                                const totals = new Map<number, number>();
                                for (const item of items) {
                                    const currency = Number(item.currency);
                                    const amount = Number(item.quantity) * Number(item.price);
                                    totals.set(currency, (totals.get(currency) ?? 0) + amount);
                                }
                                const canViewPayments = [1, 2, 6, 7, 10, 11, 18].includes(role)
                                    && (role !== 7 || Number(user?.id) === Number(po.created_user_id));
                                const isFocused =
                                    openOrderId != null && Number(openOrderId) === Number(po.id);

                                return (
                                    <React.Fragment key={po.id}>
                                        <tr
                                            id={`purchase-order-row-${po.id}`}
                                            className="transition-colors border-b hover:bg-gray-50"
                                            onClick={() => toggleRow(po.id)}
                                            style={
                                                isFocused
                                                    ? {
                                                          backgroundColor: '#eff6ff',
                                                          boxShadow:
                                                              'inset 3px 0 0 #2563eb, inset 0 0 0 1px rgba(37,99,235,0.15)',
                                                      }
                                                    : undefined
                                            }
                                        >
                                            <td className="px-2 py-2">
                                                <button
                                                    type="button"
                                                    aria-label={openRows[po.id] ? 'Свернуть позиции' : 'Раскрыть позиции'}
                                                    aria-expanded={Boolean(openRows[po.id])}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        toggleRow(po.id);
                                                    }}
                                                    className="text-gray-400 transition-colors hover:text-gray-600"
                                                >
                                                    {openRows[po.id] ? (
                                                        <ChevronDown className="w-4 h-4" />
                                                    ) : (
                                                        <ChevronRight className="w-4 h-4" />
                                                    )}
                                                </button>
                                            </td>

                                            <td className="px-2 py-2 text-xs font-medium text-center text-gray-700 bg-blue-40/20">
                                                {po.number == null || po.number === '' ? po.id : po.number}
                                            </td>

                                            <td className="px-2 py-2 text-xs font-medium text-center text-gray-700 bg-blue-40/20">
                                                {po.block?.name ?? (po.block_id
                                                    ? refs.prjBlocks.lookup(po.block_id)
                                                    : '—')}
                                            </td>

                                            <td className="px-2 py-2 text-xs text-center text-gray-900 border-l">
                                                {formatDateTime(po.created_at)}
                                            </td>

                                            <td className="px-2 py-2 text-center text-gray-900 border-l">
                                                <span
                                                    className={`
                                                        inline-flex text-center px-2 py-0.5
                                                        text-xs font-semibold border rounded-full
                                                        ${statusColors[po.status] ?? statusColors[1]}
                                                    `}
                                                >
                                                    {po.status != null
                                                        ? refs.purchaseOrderStatuses.lookup(
                                                              po.status,
                                                          )
                                                        : '—'}
                                                </span>
                                            </td>

                                            <td className="px-3 py-2 text-xs text-center border-l">{items.length}</td>
                                            <td className="space-y-1 px-3 py-2 text-xs text-left border-l whitespace-nowrap font-medium text-green-700 tabular-nums">
                                                {[...totals].map(([currency, amount]) => (
                                                    <div key={currency}>
                                                        {formatNumber(amount, 2)} <span className="font-normal text-gray-600">{refs.currencies.lookup(currency)}</span>
                                                    </div>
                                                ))}
                                            </td>
                                            <ApprovalStagesCell
                                                stages={purchaseOrderStages.map(({ stage, label }) => {
                                                    const approved = Boolean(po[`approved_by_${stage}`]);
                                                    return {
                                                        label,
                                                        approved: approved || undefined,
                                                        approvedTime: po[`approved_by_${stage}_time`],
                                                        userId: approved ? po[`${stage}_user_id`] : null,
                                                    };
                                                })}
                                                lookupUser={refs.users.lookup}
                                            />
                                            <td className="px-3 py-2 border-l bg-gray-50">
                                                <div className="flex items-center justify-center gap-1.5">
                                                    {openRows[po.id] && canDeletePurchaseOrder(po, user) && (
                                                        <PurchaseOrderDraftDelete key={refreshVersion} orderId={po.id} disabled={signing} onDelete={onDeleteMatReqOrderId} />
                                                    )}
                                                </div>
                                            </td>
                                        </tr>

                                        <tr className="border-b bg-gradient-to-r to-blue-50/50">
                                            <td colSpan={9} className="px-3 py-2">
                                                <Collapse in={openRows[po.id]} unmountOnExit>
                                                    <div className="px-3 py-2">
                                                        {Number(po.status) === 8 && (
                                                            <PurchaseOrderReworkReason
                                                                key={`rework-reason-${refreshVersion}`}
                                                                orderId={po.id}
                                                                knownReason={po.rework_reason || recentReworkReasons[po.id]}
                                                            />
                                                        )}
                                                        <p className="px-4 py-2 text-sm font-medium text-left text-blue-600 border-b-2 border-blue-600">
                                                            Материалы
                                                        </p>

                                                        <PurchaseOrdersItemsTable
                                                            items={items}
                                                            refs={refs}
                                                            onDelete={onDeleteMatReqOrderItemId}
                                                            onForDelivery={onForDelivery}
                                                            onEdit={(item) => onEditItem(po, item)}
                                                            canDelete={canDeletePurchaseOrderItem(po, user) && !signing}
                                                            canDeliver={(item) => canMarkPurchaseOrderItemInDelivery(
                                                                po, item,
                                                                refs.purchaseOrderItemStatuses.lookup(item.status),
                                                                user,
                                                            )}
                                                            deliveryPending={deliveryPending}
                                                        />
                                                        {canViewPayments && (
                                                            <PurchaseOrderPayments key={`payments-${refreshVersion}`} order={po} refs={refs} />
                                                        )}
                                                        {(stageToSign || canRework) && (
                                                            <div className="flex flex-wrap justify-center gap-2 p-3">
                                                                {stageToSign && (
                                                                    <Button size="small" variant="contained" disabled={signing} onClick={() => onSign(po)}>
                                                                        Подписать
                                                                    </Button>
                                                                )}
                                                                {canRework && (
                                                                    <Button size="small" color="warning" variant="outlined" disabled={signing} onClick={() => onRework(po)}>
                                                                        На доработку
                                                                    </Button>
                                                                )}
                                                            </div>
                                                        )}
                                                        {isPurchaseOrderApproved(po) && (
                                                            <PurchaseOrderAdjustments
                                                                order={po}
                                                                user={user}
                                                                refs={refs}
                                                                disabled={signing}
                                                                onOrderChanged={onOrderChanged}
                                                            />
                                                        )}
                                                    </div>
                                                </Collapse>
                                            </td>
                                        </tr>
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
