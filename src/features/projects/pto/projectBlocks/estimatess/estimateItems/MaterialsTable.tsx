import { useAsyncActionLock } from '@/utils/useAsyncActionLock';
import { Pencil, Trash2, Check, X, History } from 'lucide-react';
import { StyledTooltip } from '@/components/ui/StyledTooltip';
import type { EstimateItem } from './estimateItemsSlice';
import { Fragment, useState, useMemo } from 'react';
import ReferencesSelect from '@/components/ui/ReferencesSelect';
import { useCurrencyRates } from '@/utils/useCurrencyRates';
import { parseNumber } from '@/utils/parseNumber';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import {
    addTypeId,
    estimateTypeId,
} from '@/features/projects/material_request_items/MatReqItemsTable';

interface MaterialsTableProps {
    blockId: number;
    items: EstimateItem[];
    refs: Record<string, ReferenceResult>;
    calcRowTotal: (row: any) => number;
    onDeleteEstimateItemId: (id: number) => void;
    onViewHistory: (id: number) => void;
    onUpdateEstimateItem?: (id: number, data: Partial<EstimateItem>) => Promise<void>;
}

export default function MaterialsTable({
    blockId,
    items,
    refs,
    calcRowTotal,
    onDeleteEstimateItemId,
    onViewHistory,
    onUpdateEstimateItem,
}: MaterialsTableProps) {
    // ---------- STATE ----------
    const { pending: saving, run, isLocked } = useAsyncActionLock();
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editedData, setEditedData] = useState<Partial<EstimateItem>>({});

    const rates = useCurrencyRates();

    // ---------- REFERENCES ----------
    const materialTypes = refs.materialTypes?.data || [];
    const materials = refs.materials?.data || [];
    const units = refs.unitsOfMeasure?.data || [];
    const currencies = refs.currencies?.data || [];
    const blockStages = refs.blockStages?.data || [];
    const stageSubsections = refs.stageSubsections?.data || [];

    // ---------- MEMOIZED LOOKUPS ----------
    const materialsByType = useMemo(() => {
        const map: Record<number, any[]> = {};

        materials.forEach((m: any) => {
            const type = Number(m.type);
            if (!map[type]) map[type] = [];
            map[type].push(m);
        });

        return map;
    }, [materials]);

    const filteredStages = useMemo(() => {
        if (!blockId) return [];

        return blockStages.filter((stage: any) => Number(stage.block_id) === Number(blockId));
    }, [blockId, blockStages]);

    const subsectionsByStage = useMemo(() => {
        const map: Record<number, any[]> = {};

        stageSubsections.forEach((s: any) => {
            const stage = Number(s.stage_id);
            if (!map[stage]) map[stage] = [];
            map[stage].push(s);
        });

        return map;
    }, [stageSubsections]);

    // ---------- HANDLERS ----------
    const handleEdit = (item: EstimateItem) => {
        if (isLocked()) return;
        setEditingId(item.id);
        setEditedData({ ...item });
    };

    const handleSave = () => run(async () => {
        if (onUpdateEstimateItem && editingId !== null) {
            await onUpdateEstimateItem(editingId, editedData);
        }

        setEditingId(null);
        setEditedData({});
    });

    const handleCancel = () => {
        if (isLocked()) return;
        setEditingId(null);
        setEditedData({});
    };

    const handleChange = (key: keyof EstimateItem, value: any) => {
        setEditedData((prev) => {
            const updated = { ...prev, [key]: value };

            // сброс зависимых полей
            if (key === 'stage_id') {
                updated.subsection_id = null;
            }

            if (key === 'material_type') {
                updated.material_id = null;
                updated.unit_of_measure = null;
            }

            if (key === 'material_id') {
                const material = materials.find((m: any) => Number(m.id) === Number(value));

                if (material?.unit_of_measure) {
                    updated.unit_of_measure = Number(material.unit_of_measure);
                }
            }

            return updated;
        });
    };

    /*******************************************************************************************************************/
    return (
        <div className="overflow-hidden bg-white border rounded-lg shadow-sm">
            <table className="w-full">
                <thead className="text-gray-700 bg-gray-50">
                    <tr className="border-b">
                        <th className="px-3 py-2 text-xs text-left">Создан</th>
                        <th className="px-3 py-2 text-xs text-left">Этап</th>
                        <th className="px-3 py-2 text-xs text-left">Подэтап</th>
                        <th className="px-3 py-2 text-xs text-left">Тип</th>
                        <th className="px-3 py-2 text-xs text-left">Материал</th>
                        <th className="px-3 py-2 text-xs text-left">Ед. изм</th>
                        <th className="px-3 py-2 text-xs text-right">Кол-во</th>
                        <th className="px-3 py-2 text-xs text-right">Коэфф.</th>
                        <th className="px-3 py-2 text-xs text-right">Валюта</th>
                        <th className="px-3 py-2 text-xs text-right">Курс НБКР</th>
                        <th className="px-3 py-2 text-xs text-right">Цена</th>
                        <th className="px-3 py-2 text-xs text-right">Сумма</th>
                        <th className="px-3 py-2 text-xs text-right">Примечание</th>
                        <th className="px-3 py-2 text-xs text-center">Действия</th>
                    </tr>
                </thead>

                <tbody>
                    {items
                        .filter((sub) => sub.item_type === 1)
                        .map((sub, index, rows) => {
                            const isEditing = editingId === sub.id;
                            const data = isEditing ? editedData : sub;
                            const previous = rows[index - 1];
                            const startsGroup = !previous || previous.stage_id !== sub.stage_id ||
                                previous.subsection_id !== sub.subsection_id;

                            const filteredMaterials = data.material_type
                                ? materialsByType[Number(data.material_type)] || []
                                : [];

                            const filteredSubStages =
                                data.stage_id &&
                                filteredStages.some(
                                    (stage: any) => Number(stage.id) === Number(data.stage_id),
                                )
                                    ? subsectionsByStage[Number(data.stage_id)] || []
                                    : [];

                            return (
                                <Fragment key={sub.id}>
                                    {startsGroup && (
                                        <tr className="border-b border-blue-100 bg-blue-50">
                                            <th colSpan={14} className="px-3 py-3 text-sm font-semibold text-left text-blue-800">
                                                {sub.stage_id != null ? refs.blockStages.lookup(sub.stage_id) : 'Без этапа'}
                                                {' / '}
                                                {sub.subsection_id != null ? refs.stageSubsections.lookup(sub.subsection_id) : 'Без подэтапа'}
                                            </th>
                                        </tr>
                                    )}
                                <tr
                                    className={`transition-colors border-b ${isEditing ? 'bg-blue-50/30' : 'hover:bg-gray-50'}`}
                                >
                                    <td className="px-3 py-3 text-sm text-gray-600">
                                        <span
                                            className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold border rounded
                                            ${
                                                sub.entry_type === estimateTypeId
                                                    ? 'text-pink-800 bg-pink-100 border-pink-200'
                                                    : sub.entry_type === addTypeId
                                                      ? 'text-orange-800 bg-orange-100 border-orange-200'
                                                      : 'text-gray-800 bg-gray-100 border-gray-200'
                                            }
                                        `}
                                        >
                                            {sub.entry_type != null
                                                ? refs.materialRequestItemTypes.lookup(
                                                      Number(sub.entry_type),
                                                  )
                                                : '—'}
                                        </span>
                                    </td>
                                    {/* Этап */}
                                    <td className="px-3 py-3 text-sm text-gray-600">
                                        {isEditing ? (
                                            <ReferencesSelect
                                                options={filteredStages}
                                                value={data.stage_id}
                                                onChange={(v) => handleChange('stage_id', v)}
                                            />
                                        ) : sub.stage_id != null ? (
                                            refs.blockStages.lookup(sub.stage_id)
                                        ) : (
                                            '—'
                                        )}
                                    </td>

                                    {/* Подэтап */}
                                    <td className="px-3 py-3 text-sm text-gray-600">
                                        {isEditing ? (
                                            <ReferencesSelect
                                                options={filteredSubStages}
                                                value={data.subsection_id}
                                                disabled={!data.stage_id}
                                                onChange={(v) => handleChange('subsection_id', v)}
                                            />
                                        ) : sub.subsection_id != null ? (
                                            refs.stageSubsections.lookup(sub.subsection_id)
                                        ) : (
                                            '—'
                                        )}
                                    </td>

                                    {/* Тип материала */}
                                    <td className="px-3 py-3 text-sm text-gray-600">
                                        {isEditing ? (
                                            <ReferencesSelect
                                                options={materialTypes}
                                                value={data.material_type}
                                                onChange={(v) => handleChange('material_type', v)}
                                            />
                                        ) : sub.material_type != null ? (
                                            refs.materialTypes.lookup(sub.material_type)
                                        ) : (
                                            '—'
                                        )}
                                    </td>

                                    {/* Материал */}
                                    <td className="px-3 py-3 text-sm text-gray-600">
                                        {isEditing ? (
                                            <ReferencesSelect
                                                options={filteredMaterials}
                                                value={data.material_id}
                                                disabled={!data.material_type}
                                                onChange={(v) => handleChange('material_id', v)}
                                            />
                                        ) : sub.material_id != null ? (
                                            refs.materials.lookup(sub.material_id)
                                        ) : (
                                            '—'
                                        )}
                                    </td>

                                    {/* Единица измерения */}
                                    <td className="px-3 py-3 text-sm text-gray-600">
                                        {isEditing ? (
                                            <ReferencesSelect
                                                options={units}
                                                value={data.unit_of_measure}
                                                onChange={(v) => handleChange('unit_of_measure', v)}
                                            />
                                        ) : sub.unit_of_measure != null ? (
                                            refs.unitsOfMeasure.lookup(sub.unit_of_measure)
                                        ) : (
                                            '—'
                                        )}
                                    </td>

                                    {/* Количество */}
                                    <td className="px-3 py-3 text-sm text-right text-gray-900">
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={data.quantity_planned ?? ''}
                                                onChange={(e) =>
                                                    handleChange('quantity_planned', e.target.value)
                                                }
                                                onBlur={(e) =>
                                                    handleChange(
                                                        'quantity_planned',
                                                        parseNumber(e.target.value),
                                                    )
                                                }
                                                className="w-full px-2 py-1.5 text-sm border rounded text-right focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        ) : (
                                            sub.quantity_planned
                                        )}
                                    </td>

                                    {/* Коэффициент */}
                                    <td className="px-3 py-3 text-sm text-right text-gray-900">
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={data.coefficient ?? ''}
                                                onChange={(e) =>
                                                    handleChange('coefficient', e.target.value)
                                                }
                                                onBlur={(e) =>
                                                    handleChange(
                                                        'coefficient',
                                                        parseNumber(e.target.value),
                                                    )
                                                }
                                                className="w-full px-2 py-1.5 text-sm border rounded text-right focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        ) : (
                                            sub.coefficient
                                        )}
                                    </td>

                                    {/* Валюта */}
                                    <td className="px-3 py-3 text-sm text-right text-blue-700">
                                        {isEditing ? (
                                            <ReferencesSelect
                                                options={currencies}
                                                value={data.currency}
                                                onChange={(v) => {
                                                    handleChange('currency', v);

                                                    const rate = rates.find(
                                                        (r) => Number(r.currency_id) === Number(v),
                                                    )?.rate;

                                                    handleChange('currency_rate', rate ?? 1);
                                                }}
                                            />
                                        ) : sub.currency != null ? (
                                            refs.currencies.lookup(sub.currency)
                                        ) : (
                                            '—'
                                        )}
                                    </td>

                                    {/* Курс */}
                                    <td className="px-3 py-3 font-medium text-right">
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={data.currency_rate ?? ''}
                                                onChange={(e) =>
                                                    handleChange('currency_rate', e.target.value)
                                                }
                                                onBlur={(e) =>
                                                    handleChange(
                                                        'currency_rate',
                                                        parseNumber(e.target.value),
                                                    )
                                                }
                                                className="w-full px-2 py-1.5 text-sm border rounded text-right focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        ) : (
                                            sub.currency_rate
                                        )}
                                    </td>

                                    {/* Цена */}
                                    <td className="px-3 py-3 font-medium text-right">
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={data.price ?? ''}
                                                onChange={(e) =>
                                                    handleChange('price', e.target.value)
                                                }
                                                onBlur={(e) =>
                                                    handleChange(
                                                        'price',
                                                        parseNumber(e.target.value),
                                                    )
                                                }
                                                className="w-full px-2 py-1.5 text-sm border rounded text-right focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        ) : (
                                            sub.price
                                        )}
                                    </td>

                                    {/* Сумма */}
                                    <td className="px-3 py-3 font-medium text-right text-green-600">
                                        {/* {rowTotal(isEditing ? (data as EstimateItem) : sub)} */}

                                        {calcRowTotal({ ...sub, ...data })}
                                    </td>

                                    {/* Примечание */}
                                    <td className="px-3 py-3 text-xs text-right text-gray-600">
                                        {isEditing ? (
                                            <input
                                                type="text"
                                                value={data.comment || ''}
                                                onChange={(e) =>
                                                    handleChange('comment', e.target.value)
                                                }
                                                className="w-full px-2 py-1.5 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            />
                                        ) : (
                                            sub.comment || '—'
                                        )}
                                    </td>

                                    {/* Действия */}
                                    <td className="px-3 py-3">
                                        <div className="flex items-center justify-center gap-1">
                                            {isEditing ? (
                                                <>
                                                    <StyledTooltip title="Сохранить изменения">
                                                        <button
                                                            disabled={saving}
                                                            onClick={handleSave}
                                                            className="p-1.5 text-white bg-blue-600 hover:bg-blue-700 rounded transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                        >
                                                            <Check className="w-3.5 h-3.5" />
                                                        </button>
                                                    </StyledTooltip>

                                                    <StyledTooltip title="Отменить">
                                                        <button
                                                            disabled={saving}
                                                            onClick={handleCancel}
                                                            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded transition-colors"
                                                        >
                                                            <X className="w-5 h-5 text-red-500" />
                                                        </button>
                                                    </StyledTooltip>
                                                </>
                                            ) : (
                                                <>
                                                    <StyledTooltip title="Редактировать материал">
                                                        <button
                                                            onClick={() => handleEdit(sub)}
                                                            className="inline-flex items-center justify-center text-blue-600 transition-colors rounded-md h-7 w-7 hover:bg-blue-50"
                                                        >
                                                            <Pencil className="w-3.5 h-3.5" />
                                                        </button>
                                                    </StyledTooltip>

                                                    <StyledTooltip title="История изменений">
                                                        <button
                                                            type="button"
                                                            aria-label="История изменений позиции"
                                                            onClick={() => onViewHistory(sub.id)}
                                                            className="inline-flex items-center justify-center text-blue-600 transition-colors rounded-md h-7 w-7 hover:bg-blue-50"
                                                        >
                                                            <History className="w-3.5 h-3.5" />
                                                        </button>
                                                    </StyledTooltip>

                                                    <StyledTooltip title="Удалить материал">
                                                        <button
                                                            onClick={() =>
                                                                onDeleteEstimateItemId(sub.id)
                                                            }
                                                            className="inline-flex items-center justify-center text-red-600 transition-colors rounded-md h-7 w-7 hover:bg-red-50"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </StyledTooltip>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                                </Fragment>
                            );
                        })}
                    {!items.some((row) => row.item_type === 1) && (
                        <tr><td colSpan={14} className="py-6 text-sm text-center text-gray-500">Материалы отсутствуют</td></tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}
