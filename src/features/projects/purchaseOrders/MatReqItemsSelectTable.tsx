import { useState, useMemo, useEffect } from 'react';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import type { MaterialRequestItem } from '../material_request_items/materialRequestItemsSlice';
import { useCurrencyRates } from '@/utils/useCurrencyRates';
import { parseNumber } from '@/utils/parseNumber';
import ReferencesSelect from '@/components/ui/ReferencesSelect';
import { Save } from 'lucide-react';
import { fetchRecommendSuppliers, type SupplierRecommend } from '@/utils/fetchRecommendSuppliers';
import SupplierRecommendSelect, { type SupplierRecommend as SupplierOption } from '@/components/ui/SupplierRecommendSelect';
import { purchaseCurrencyCode } from './purchaseOrderCurrency';

export type EditableItem = MaterialRequestItem & {
    supplier_id?: number;
    best_price?: number;
};

const normalizeEditableItem = (item: MaterialRequestItem): EditableItem => ({
    ...item,
    quantity: Number(item.remaining_quantity ?? item.quantity ?? 0),
});

const getMaxOrderQuantity = (item: MaterialRequestItem) =>
    Number(item.remaining_quantity ?? item.quantity ?? 0);

interface MatReqItemsSelectTableProps {
    items: MaterialRequestItem[];
    refs: Record<string, ReferenceResult>;
    onSubmit: (items: EditableItem[]) => void;
    submitting?: boolean;
    onCancel: () => void;
}

export default function MatReqItemsSelectTable({
    items,
    refs,
    onSubmit,
    submitting,
    onCancel,
}: MatReqItemsSelectTableProps) {
    const rates = useCurrencyRates();

    // STATE
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [editedItems, setEditedItems] = useState<EditableItem[]>(() =>
        items.map(normalizeEditableItem),
    );
    const [suppliersMap, setSuppliersMap] = useState<Record<string, SupplierRecommend[]>>({});
    const [supplierErrors, setSupplierErrors] = useState<Record<string, string>>({});
    const directorySuppliers = useMemo<SupplierOption[]>(() => (refs.suppliers?.data ?? [])
        .flatMap((supplier) => Number(supplier.id) > 0 && supplier.name
            ? [{ id: Number(supplier.id), name: supplier.name, best_price: null }]
            : []),
    [refs.suppliers?.data]);

    const currencies = refs.currencies?.data ?? [];

    useEffect(() => {
        setEditedItems(items.map(normalizeEditableItem));
    }, [items]);

    // LOAD SUPPLIERS
    const applyBestSupplier = (item: EditableItem, suppliers: SupplierRecommend[]) => {
        const best = suppliers?.[0];

        if (!best) return;

        setEditedItems((prev) =>
            prev.map((row) => {
                if (row.id !== item.id || row.currency !== item.currency || row.supplier_id || row.price !== item.price) return row;

                return {
                    ...row,
                    supplier_id: best.id,
                    price: best.best_price ?? row.price,
                    best_price: best.best_price ?? row.best_price,
                };
            }),
        );
    };

    const loadSuppliers = async (item: EditableItem) => {
        if (!item.material_id || !item.currency) return;

        const key = `${item.id}:${item.currency}`;
        const cachedSuppliers = suppliersMap[key];

        if (cachedSuppliers) {
            applyBestSupplier(item, cachedSuppliers);
            return;
        }

        try {
            setSupplierErrors((previous) => ({ ...previous, [key]: '' }));
            const data = await fetchRecommendSuppliers(item.material_id, item.currency);
            if (!Array.isArray(data)) throw new Error('Список рекомендаций недоступен');

            setSuppliersMap((prev) => ({
                ...prev,
                [key]: data,
            }));

            applyBestSupplier(item, data);
        } catch (error) {
            setSupplierErrors((previous) => ({
                ...previous,
                [key]: error instanceof Error ? error.message : 'Рекомендации поставщиков недоступны',
            }));
        }
    };

    // SELECT
    const isAllSelected = useMemo(() => {
        return editedItems.length > 0 && selectedIds.length === editedItems.length;
    }, [selectedIds, editedItems]);

    const toggleAll = () => {
        if (isAllSelected) {
            setSelectedIds([]);
            return;
        }

        setSelectedIds(editedItems.map((i) => i.id));
        editedItems.forEach((item) => loadSuppliers(item));
    };

    const toggleOne = (id: number) => {
        if (selectedIds.includes(id)) {
            setSelectedIds((previous) => previous.filter((itemId) => itemId !== id));
            return;
        }
        setSelectedIds((previous) => [...previous, id]);
        const item = editedItems.find((entry) => entry.id === id);
        if (item) void loadSuppliers(item);
    };

    const selectedItems = useMemo(() => {
        return editedItems.filter((i) => selectedIds.includes(i.id));
    }, [selectedIds, editedItems]);

    // EDIT
    const updateRow = <Field extends keyof EditableItem>(id: number, field: Field, value: EditableItem[Field]) => {
        setEditedItems((prev) =>
            prev.map((item) => {
                if (item.id !== id) return item;

                if (field === 'quantity') {
                    const maxQuantity = getMaxOrderQuantity(item);
                    const nextQuantity = Math.min(Math.max(Number(value) || 0, 0), maxQuantity);

                    return {
                        ...item,
                        quantity: nextQuantity,
                    };
                }

                return { ...item, [field]: value };
            }),
        );
    };

    const calcSum = (row: MaterialRequestItem) => {
        const total =
            (row.quantity || 0) *
            (row.price || 0) *
            (row.coefficient || 1) *
            (row.currency_rate || 1);
        return Number(isNaN(total) ? '0.00' : total.toFixed(2));
    };

    // RENDER
    return (
        <div className="overflow-hidden bg-white border rounded-lg shadow-sm">
            <div className="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
                <div className="text-sm font-medium text-sky-600">
                    Выбрано: {selectedItems.length}
                </div>
            </div>

            <table className="w-full">
                <thead className="text-gray-700 bg-gray-50">
                    <tr className="border-b">
                        <th className="px-3 py-2 text-xs">
                            <input type="checkbox" checked={isAllSelected} onChange={toggleAll} />
                        </th>
                        <th className="px-3 py-2 text-sm text-left">Материал</th>
                        <th className="px-3 py-2 text-sm text-center w-28">Ед.изм</th>
                        <th className="px-3 py-2 text-sm text-center w-28 ">Кол-во</th>
                        <th className="px-3 py-2 text-sm text-center w-36">Валюта</th>
                        <th className="px-3 py-2 text-sm text-center w-28">Курс НБКР</th>
                        <th className="px-3 py-2 text-sm text-center w-28">Цена</th>
                        <th className="px-3 py-2 text-sm text-right w-28">Сумма</th>
                        <th className="px-3 py-2 text-sm text-center w-80">Поставщик</th>
                        <th className="w-32 px-3 py-2 text-sm text-center ">Лучшая цена</th>
                    </tr>
                </thead>

                <tbody>
                    {editedItems?.map((sub) => {
                        const isSelected = selectedIds.includes(sub.id);
                        const supplierKey = `${sub.id}:${sub.currency}`;
                        const recommendedSuppliers = suppliersMap[supplierKey] ?? [];
                        const recommendedIds = new Set(recommendedSuppliers.map((supplier) => Number(supplier.id)));
                        const suppliers = isSelected
                            ? [...recommendedSuppliers, ...directorySuppliers.filter((supplier) => !recommendedIds.has(supplier.id))]
                            : [];
                        const isSom = purchaseCurrencyCode(currencies.find((entry) => Number(entry.id) === Number(sub.currency))) === 'KGS';

                        return (
                            <tr key={sub.id} className="border-b bg-blue-50/40 hover:bg-gray-50">
                                <td className="px-1 py-1 text-center">
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleOne(sub.id)}
                                    />
                                </td>

                                <td className="px-1 py-1 border w-72 bg-blue-50/40">
                                    {refs.materials.lookup(Number(sub.material_id))}
                                </td>

                                <td className="px-1 py-1 text-center border w-28 bg-blue-50/40">
                                    {refs.unitsOfMeasure.lookup(Number(sub.unit_of_measure))}
                                </td>

                                <td
                                    className={`w-24 px-1 py-1 border ${
                                        isSelected ? 'bg-white' : 'bg-blue-50/40'
                                    }`}
                                >
                                    <input
                                        type="text"
                                        value={sub.quantity}
                                        disabled={!isSelected}
                                        onChange={(e) =>
                                            updateRow(
                                                sub.id,
                                                'quantity',
                                                parseNumber(e.target.value),
                                            )
                                        }
                                        onBlur={() => updateRow(sub.id, 'quantity', sub.quantity)}
                                        className={`w-full px-2 py-1.5 border rounded text-right ${
                                            isSelected ? 'bg-white' : 'bg-blue-50/40'
                                        }`}
                                    />
                                </td>

                                <td
                                    className={` px-1 py-1.5 border ${
                                        isSelected ? 'bg-white' : 'bg-blue-50/40'
                                    }`}
                                >
                                    <ReferencesSelect
                                        options={currencies}
                                        value={sub.currency}
                                        disabled={!isSelected}
                                        onChange={(v) => {
                                            if (v == null) return;
                                            updateRow(sub.id, 'currency', v);

                                            const rate = rates.find(
                                                (r) => Number(r.currency_id) === Number(v),
                                            )?.rate;

                                            updateRow(sub.id, 'currency_rate', rate ?? 1);

                                            loadSuppliers({ ...sub, currency: v }); //
                                        }}
                                    />
                                </td>

                                <td
                                    className={`w-24 px-1 py-1 border ${
                                        isSelected ? 'bg-white' : 'bg-blue-50/40'
                                    }`}
                                >
                                    {!isSom && <input
                                        type="text"
                                        value={sub.currency_rate}
                                        disabled={!isSelected}
                                        onChange={(e) =>
                                            updateRow(
                                                sub.id,
                                                'currency_rate',
                                                parseNumber(e.target.value),
                                            )
                                        }
                                        className={`w-full px-2 py-1.5 border rounded text-right ${
                                            isSelected ? 'bg-white' : 'bg-blue-50/40'
                                        }`}
                                    />}
                                </td>

                                <td
                                    className={`w-24 px-1 py-1 border ${
                                        isSelected ? 'bg-white' : 'bg-blue-50/40'
                                    }`}
                                >
                                    <input
                                        type="text"
                                        value={sub.price}
                                        disabled={!isSelected}
                                        onChange={(e) =>
                                            updateRow(sub.id, 'price', parseNumber(e.target.value))
                                        }
                                        className={`w-full px-2 py-1.5 border rounded text-right ${
                                            isSelected ? 'bg-white' : 'bg-blue-50/40'
                                        }`}
                                    />
                                </td>

                                <td className="px-1 py-1 font-bold text-right text-green-700 border bg-green-50">
                                    {calcSum(sub)}
                                </td>

                                {/* Поставщик */}
                                <td
                                    className={`px-1 py-1.5 border ${
                                        isSelected ? 'bg-white' : 'bg-blue-50/40'
                                    }`}
                                >
                                    <SupplierRecommendSelect
                                        suppliers={suppliers}
                                        value={sub.supplier_id}
                                        disabled={!isSelected}
                                        onChange={(supplier) => {
                                            updateRow(sub.id, 'supplier_id', supplier.id);
                                            if (supplier.best_price != null) {
                                                updateRow(sub.id, 'price', supplier.best_price);
                                                updateRow(
                                                    sub.id,
                                                    'best_price',
                                                    supplier.best_price,
                                                );
                                            }
                                        }}
                                    />
                                    {isSelected && (supplierErrors[supplierKey] || refs.suppliers?.error) && (
                                        <p className="mt-1 text-xs text-amber-700">{supplierErrors[supplierKey] || refs.suppliers.error}</p>
                                    )}
                                </td>

                                <td
                                    className={`w-24 px-1 py-1 border ${
                                        isSelected ? 'bg-white' : 'bg-blue-50/40'
                                    }`}
                                >
                                    <input
                                        type="text"
                                        value={sub.best_price ?? ''}
                                        disabled={!isSelected}
                                        onChange={(e) =>
                                            updateRow(
                                                sub.id,
                                                'best_price',
                                                parseNumber(e.target.value),
                                            )
                                        }
                                        className={`w-full px-2 py-1.5 border rounded text-right ${
                                            isSelected ? 'bg-white' : 'bg-blue-50/40'
                                        }`}
                                    />
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>

            <div className="flex justify-end gap-4 px-2 py-2 border-t bg-gray-50">
                <button
                    type="button"
                    onClick={onCancel}
                    className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100"
                >
                    Отмена
                </button>
                <button
                    onClick={() =>
                        onSubmit(
                            selectedItems.map((item) => ({
                                ...item,
                                quantity: Math.min(
                                    Math.max(Number(item.quantity) || 0, 0),
                                    getMaxOrderQuantity(item),
                                ),
                            })),
                        )
                    }
                    className="flex items-center gap-2 px-4 py-2 text-white border rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50"
                    disabled={submitting || !selectedItems.length}
                >
                    <Save className="w-4 h-4" /> Создать
                </button>
            </div>
        </div>
    );
}
