import { Pencil, Trash2, Truck } from 'lucide-react';
import { StyledTooltip } from '@/components/ui/StyledTooltip';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import type { PurchaseOrderItem } from './purchaseOrderItemsSlice';
import { purchaseOrderItemStatuses } from '@/utils/getStatusColor';
import React from 'react';
import { TablePagination } from '@/components/ui/TablePagination';
import { formatNumber } from '@/utils/formatNumber';
import { purchaseCurrencyCode } from '../purchaseOrders/purchaseOrderCurrency';

interface PropsType {
    items: PurchaseOrderItem[];
    refs: Record<string, ReferenceResult>;
    onDelete: (id: number) => void;
    onForDelivery: (id: number) => void;
    canDelete: boolean;
    onEdit: (item: PurchaseOrderItem) => void;
    canDeliver: (item: PurchaseOrderItem) => boolean;
    deliveryPending: boolean;
}

export default function PurchaseOrdersItemsTable({
    items,
    refs,
    onDelete,
    onForDelivery,
    canDelete,
    onEdit,
    canDeliver,
    deliveryPending,
}: PropsType) {
    const [requestedPage, setPage] = React.useState(1);
    const [size, setSize] = React.useState(10);
    const total = items.length;
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(requestedPage, pages);
    const visibleItems = items.slice((page - 1) * size, page * size);

    React.useEffect(() => {
        if (requestedPage !== page) setPage(page);
    }, [requestedPage, page]);

    const getStatusConfig = (statusId: number) => {
        return (
            purchaseOrderItemStatuses[statusId] || {
                label: 'Неизвестно',
                className: 'bg-gray-100 text-gray-800 border-gray-200',
            }
        );
    };

    if (!items?.length) {
        return (
            <div className="px-4 py-6 text-sm text-center text-gray-500">
                Позиции закупки отсутствуют
            </div>
        );
    }

    return (
        <div className="overflow-hidden border rounded-lg">
            <table className="w-full">
                <thead className="bg-gray-50">
                    <tr className="text-xs border-b">
                        <th className="px-3 py-2 text-xs text-left ">Материал</th>
                        <th className="px-3 py-2 text-xs text-center w-28">Ед. изм</th>
                        <th className="px-3 py-2 text-xs text-center w-28">Кол-во</th>
                        <th className="px-3 py-2 text-xs text-left">Поставщик</th>
                        <th className="px-3 py-2 text-xs text-center w-28">Валюта</th>
                        <th className="px-3 py-2 text-xs text-center w-28">Курс</th>
                        <th className="px-3 py-2 text-xs text-center w-28">Цена</th>
                        <th className="w-32 px-3 py-2 text-xs text-right">Сумма</th>
                        <th className="px-3 py-2 text-xs text-center w-52">Статус</th>
                        <th className="w-32 px-3 py-2 text-xs text-center">Доставлено</th>
                        <th className="w-24 px-3 py-2 text-xs text-center border-l">Действия</th>
                    </tr>
                </thead>

                <tbody>
                    {visibleItems.map((item) => {
                        const purchaseOrderItemStatuse = getStatusConfig(item.status);
                        const currency = refs.currencies.data?.find((entry) => Number(entry.id) === Number(item.currency));
                        return (
                            <React.Fragment key={item.id}>
                                <tr className="border-b hover:bg-gray-50">
                                    <td className="px-3 py-2">
                                        {item.material?.name ?? refs.materials.lookup(Number(item.material_id))}
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                        {refs.unitsOfMeasure.lookup(Number(item.unit_of_measure))}
                                    </td>
                                    <td className="px-3 py-2 text-center">{item.quantity}</td>
                                    <td className="px-3 py-2">{item.supplier_id ? refs.suppliers.lookup(item.supplier_id) : '—'}</td>
                                    <td className="px-3 py-2 text-center">
                                        {refs.currencies.lookup(Number(item.currency))}
                                    </td>
                                    <td className="px-3 py-2 text-center">{purchaseCurrencyCode(currency) === 'KGS' ? '' : item.currency_rate}</td>
                                    <td className="px-3 py-2 text-center">{item.price}</td>
                                    <td className="px-3 py-2 font-medium text-right text-green-700">
                                        {item.summ == null ? '—' : formatNumber(item.summ, 2)}
                                    </td>
                                    <td className="px-2 py-2 text-center text-gray-900 ">
                                        <span
                                            className={`
                                            inline-flex text-center px-2 py-0.5
                                            text-xs font-semibold border rounded-full
                                            ${purchaseOrderItemStatuse.className}
                                        `}
                                        >
                                            {item.status != null
                                                ? refs.purchaseOrderItemStatuses.lookup(
                                                      Number(item.status),
                                                  )
                                                : '—'}
                                        </span>
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                        {item.delivered_quantity ?? 0}
                                    </td>
                                    <td className="px-3 py-2 border-l">
                                        <div className="flex items-center justify-center gap-1">
                                            {canDeliver(item) && (
                                                <StyledTooltip title="На доставке">
                                                    <span>
                                                        <button
                                                            type="button"
                                                            aria-label="На доставке"
                                                            disabled={deliveryPending}
                                                            onClick={() => onForDelivery(item.id)}
                                                            className="p-1.5 rounded text-green-600 hover:bg-green-400 hover:text-white disabled:opacity-50"
                                                        >
                                                            <Truck className="w-4 h-4" />
                                                        </button>
                                                    </span>
                                                </StyledTooltip>
                                            )}
                                            {canDelete && !item.deleted && (
                                                <StyledTooltip title="Редактировать">
                                                    <button
                                                        type="button"
                                                        aria-label="Редактировать позицию"
                                                        onClick={() => onEdit(item)}
                                                        className="p-1.5 text-blue-600 rounded hover:bg-blue-50 transition-colors"
                                                    >
                                                        <Pencil className="w-4 h-4" />
                                                    </button>
                                                </StyledTooltip>
                                            )}
                                            {canDelete && !item.deleted && (
                                                <StyledTooltip title="Удалить">
                                                    <button
                                                        type="button"
                                                        aria-label="Удалить позицию"
                                                        onClick={() => onDelete(item.id)}
                                                        className="p-1.5 text-gray-400 rounded hover:text-red-600 hover:bg-red-50 transition-colors"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </StyledTooltip>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            </React.Fragment>
                        );
                    })}
                </tbody>
            </table>
            <TablePagination
                className="border-t"
                pagination={{ page, size, total, pages, hasPrev: page > 1, hasNext: page < pages }}
                onPageChange={setPage}
                onSizeChange={(nextSize) => {
                    setSize(nextSize);
                    setPage(1);
                }}
                sizeOptions={[10, 25, 50, 100]}
                labelRowsPerPage="Позиций на странице"
                showFirstButton
                showLastButton
            />
        </div>
    );
}
