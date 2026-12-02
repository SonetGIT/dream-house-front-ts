import { useAsyncActionLock } from '@/utils/useAsyncActionLock';
import { useLayoutEffect, useRef, useState } from 'react';
import { X, Plus, Trash2, Save } from 'lucide-react';
import ReferencesSelect from '@/components/ui/ReferencesSelect';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import { StyledTooltip } from '@/components/ui/StyledTooltip';
import { useAppDispatch } from '@/app/store';
import toast from 'react-hot-toast';
import {
    createEstimateItems,
    fetchEstimateItems,
    type EstimateItemFormData,
} from './estimateItemsSlice';
import { parseNumber } from '@/utils/parseNumber';
import { useCurrencyRates } from '@/utils/useCurrencyRates';
import { calcRowTotal } from '@/utils/calcRowTotal';
import { formatNumber } from '@/utils/formatNumber';
import { ESTIMATE_BULK_ROW_LIMIT, estimateBulkPayload, invalidEstimateBulkFields } from './estimateBulkDraft';
import { useEstimateBulkDraft } from './useEstimateBulkDraft';
import EstimateBulkNumberInput from './EstimateBulkNumberInput';

interface MaterialFormProps {
    blockId: number;
    isOpen: boolean;
    estimateId: number;
    refs: Record<string, ReferenceResult>;
    onClose: () => void;
}

/************************************************************************************************************/
export default function ServicesEstimateItemsCreate({
    blockId,
    isOpen,
    estimateId,
    refs,
    onClose,
    // onSumChange,
}: MaterialFormProps) {
    const { pending: saving, run, isLocked } = useAsyncActionLock();
    //HOOKS
    const dispatch = useAppDispatch();
    const rates = useCurrencyRates();

    //REFERENCES
    const serviceTypes = refs.serviceTypes?.data ?? [];
    const services = refs.services?.data ?? [];
    const units = refs.unitsOfMeasure?.data ?? [];
    const currencies = refs.currencies?.data ?? [];
    const blockStages = refs.blockStages?.data ?? [];
    const stageSubsections = refs.stageSubsections?.data ?? [];

    //HELPERS
    const createEmptyRow = (): EstimateItemFormData => ({
        id: Math.random().toString(36).substr(2, 9),
        material_estimate_id: estimateId,
        stage_id: null,
        subsection_id: null,
        item_type: 2, // 2 - услуга
        entry_type: 1, //из сметы
        service_type: null,
        service_id: null,
        unit_of_measure: null,
        quantity_planned: 0,
        coefficient: 1,
        currency: 1,
        currency_rate: 1,
        price: 0,
        comment: '',
    });

    //STATE
    const { rows, setRows, clearDraft } = useEstimateBulkDraft('service', blockId, estimateId, createEmptyRow);
    const [showValidation, setShowValidation] = useState(false);
    const rowErrors = rows.map((row) => invalidEstimateBulkFields(row, 'service'));
    const invalidCount = rowErrors.filter((fields) => fields.length > 0).length;
    const atRowLimit = rows.length >= ESTIMATE_BULK_ROW_LIMIT;
    const tableScrollRef = useRef<HTMLDivElement>(null);
    const focusNewRow = useRef(false);
    const total = rows.reduce((s, r) => s + calcRowTotal(r), 0);

    useLayoutEffect(() => {
        if (!isOpen || !focusNewRow.current) return;
        const tableScroll = tableScrollRef.current;
        if (!tableScroll) return;

        focusNewRow.current = false;
        tableScroll.scrollTop = tableScroll.scrollHeight;
        tableScroll.scrollLeft = 0;
        tableScroll.querySelector<HTMLSelectElement>('tbody tr:last-child select')?.focus({ preventScroll: true });
    }, [isOpen, rows.length]);

    //HANDLERS
    const updateRow = (
        id: string,
        field: keyof EstimateItemFormData,
        value: string | number | null,
    ) => {
        setRows((prev) =>
            prev.map((row) => {
                if (row.id !== id) return row;

                const updated = { ...row, [field]: value };

                if (field === 'stage_id') {
                    updated.subsection_id = null;
                }

                if (field === 'service_type') {
                    updated.service_id = null;
                    updated.unit_of_measure = null;
                }

                if (field === 'service_id') {
                    updated.unit_of_measure = null;
                }

                if (field === 'item_type') {
                    if (value === 1) {
                        updated.service_type = null;
                        updated.service_id = null;
                    }

                    if (value === 2) {
                        updated.material_type = null;
                        updated.material_id = null;
                        updated.unit_of_measure = null;
                    }
                }

                return updated;
            }),
        );
    };

    const addRow = () => {
        if (atRowLimit) return;
        focusNewRow.current = true;
        const row = createEmptyRow();
        setRows((prev) => prev.length < ESTIMATE_BULK_ROW_LIMIT ? [...prev, row] : prev);
    };

    const removeRow = (id: string) => {
        if (rows.length === 1) return;

        setRows((prev) => prev.filter((r) => r.id !== id));
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        void run(() => save(e));
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();

        const firstInvalid = rowErrors.findIndex((fields) => fields.length > 0);
        if (firstInvalid !== -1) {
            setShowValidation(true);
            const firstRow = tableScrollRef.current?.querySelectorAll('tbody tr')[firstInvalid];
            firstRow?.scrollIntoView({ block: 'center', inline: 'nearest' });
            toast.error('Проверьте выделенные строки. Все обязательные значения должны быть больше нуля.');
            return;
        }

        const payload = rows.map(estimateBulkPayload);

        try {
            await dispatch(createEstimateItems(payload)).unwrap();

            dispatch(fetchEstimateItems());

            toast.success('Услуги успешно добавлены!');

            clearDraft();
            onClose();
        } catch (error) {
            toast.error(typeof error === 'string' ? error : error instanceof Error ? error.message : 'Ошибка создания');
        }
    };

    if (!isOpen) return null;

    /******************************************************************************************************************************/
    return (
        <tr className="fixed inset-0 z-50 flex items-center justify-center p-2 bg-black bg-opacity-50">
            <td className="flex w-full min-w-0 max-h-[95dvh] flex-col overflow-hidden rounded-lg bg-white shadow-xl">
                {/* Header */}
                <div className="flex shrink-0 items-center justify-between border-b bg-white px-4 py-3">
                    <div>
                        <h2 className="text-xl font-semibold text-gray-900">
                            Массовое добавление услуг
                        </h2>
                        <p className="mt-1 text-sm text-gray-600">
                            Добавьте несколько услуг за раз
                        </p>
                    </div>

                    <button disabled={saving} onClick={() => { if (!isLocked()) onClose(); }} className="p-1 rounded-lg hover:bg-gray-100">
                        <X className="w-5 h-5 text-red-500" />
                    </button>
                </div>

                <form onSubmit={submit} className="flex min-h-0 min-w-0 flex-1 flex-col">
                    <div
                        ref={tableScrollRef}
                        tabIndex={0}
                        role="region"
                        aria-label="Список услуг"
                        className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain"
                    >
                        <fieldset disabled={saving} className="m-0 min-w-0 border-0 p-0">
                        <table className="w-full border-collapse">
                            <thead className="sticky top-0 z-10 bg-gray-50">
                                <tr>
                                    <th className="px-3 py-3 text-xs border">#</th>
                                    <th className="border px-3 py-3 text-xs min-w-[180px]">Этап</th>
                                    <th className="border px-3 py-3 text-xs min-w-[200px]">
                                        Подэтап
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[180px]">
                                        Тип услуги
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[200px]">
                                        Услуга
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[160px]">
                                        Ед. изм
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[100px]">
                                        Кол-во
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[90px]">
                                        Коэфф.
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[130px]">
                                        Валюта
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[120px]">
                                        Курс НБКР
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[100px]">Цена</th>
                                    <th className="border px-3 py-3 text-xs min-w-[100px] text-green-700">
                                        Сумма
                                    </th>
                                    <th className="border px-3 py-3 text-xs min-w-[150px]">
                                        Примечание
                                    </th>
                                    <th className="px-3 py-3 text-xs border">Действия</th>
                                </tr>
                            </thead>

                            <tbody>
                                {rows.map((row, index) => {
                                    const filteredServices = row.service_type
                                        ? services.filter(
                                              (s) =>
                                                  Number(s.service_type) ===
                                                  Number(row.service_type),
                                          )
                                        : [];

                                    const filteredStages = blockId
                                        ? blockStages.filter((s) => Number(s.block_id) === blockId)
                                        : [];

                                    const filteredSubStages =
                                        row.stage_id != null &&
                                        filteredStages.some(
                                            (s) => Number(s.id) === Number(row.stage_id),
                                        )
                                            ? stageSubsections.filter(
                                                  (s) =>
                                                      Number(s.stage_id) === Number(row.stage_id),
                                              )
                                            : [];

                                    return (
                                        <tr key={row.id} className={showValidation && rowErrors[index].length ? 'bg-red-50' : 'hover:bg-gray-50'}>
                                            <td className="px-3 py-2 text-center border">
                                                {index + 1}
                                                {showValidation && rowErrors[index].length > 0 && (
                                                    <span className="block text-xs text-red-700" title={rowErrors[index].join(', ')}>Проверьте</span>
                                                )}
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <ReferencesSelect
                                                    options={filteredStages}
                                                    value={row.stage_id}
                                                    onChange={(v) => {
                                                        updateRow(row.id, 'stage_id', v);

                                                        // сброс подэтапа
                                                        updateRow(row.id, 'subsection_id', null);
                                                    }}
                                                    // onChange={(v) =>
                                                    //     updateRow(row.id, 'stage_id', v)

                                                    // }
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <ReferencesSelect
                                                    options={filteredSubStages}
                                                    value={row.subsection_id}
                                                    disabled={!row.stage_id}
                                                    onChange={(v) =>
                                                        updateRow(row.id, 'subsection_id', v)
                                                    }
                                                />
                                            </td>
                                            <td className="px-3 py-2 border">
                                                <ReferencesSelect
                                                    options={serviceTypes}
                                                    value={row.service_type}
                                                    onChange={(v) => {
                                                        updateRow(row.id, 'service_type', v);
                                                        updateRow(row.id, 'service_id', null);
                                                    }}
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <ReferencesSelect
                                                    options={filteredServices}
                                                    value={row.service_id}
                                                    disabled={!row.service_type}
                                                    onChange={(v) => {
                                                        updateRow(row.id, 'service_id', v);

                                                        const service = services.find(
                                                            (s) => Number(s.id) === Number(v),
                                                        );

                                                        updateRow(
                                                            row.id,
                                                            'unit_of_measure',
                                                            service?.unit_of_measure
                                                                ? Number(service.unit_of_measure)
                                                                : null,
                                                        );
                                                    }}
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <ReferencesSelect
                                                    options={units}
                                                    value={row.unit_of_measure}
                                                    onChange={(v) =>
                                                        updateRow(row.id, 'unit_of_measure', v)
                                                    }
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <EstimateBulkNumberInput
                                                    value={row.quantity_planned}
                                                    onChange={(value) => updateRow(row.id, 'quantity_planned', value)}
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <input
                                                    type="text"
                                                    value={row.coefficient ?? ''}
                                                    onChange={(e) =>
                                                        updateRow(
                                                            row.id,
                                                            'coefficient',
                                                            e.target.value,
                                                        )
                                                    }
                                                    onBlur={(e) =>
                                                        updateRow(
                                                            row.id,
                                                            'coefficient',
                                                            parseNumber(e.target.value),
                                                        )
                                                    }
                                                    className="w-full px-2 py-1.5 border rounded text-right"
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <ReferencesSelect
                                                    options={currencies}
                                                    value={row.currency}
                                                    onChange={(v) => {
                                                        updateRow(row.id, 'currency', v);

                                                        if (!v) return;

                                                        const rate = rates.find(
                                                            (r) =>
                                                                Number(r.currency_id) === Number(v),
                                                        )?.rate;

                                                        updateRow(
                                                            row.id,
                                                            'currency_rate',
                                                            rate ?? 1,
                                                        );
                                                    }}
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <input
                                                    type="text"
                                                    value={row.currency_rate}
                                                    onChange={(e) =>
                                                        updateRow(
                                                            row.id,
                                                            'currency_rate',
                                                            parseNumber(e.target.value),
                                                        )
                                                    }
                                                    className="w-full px-2 py-1.5 border rounded text-right"
                                                />
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <EstimateBulkNumberInput
                                                    value={row.price}
                                                    onChange={(value) => updateRow(row.id, 'price', value)}
                                                />
                                            </td>

                                            <td className="px-3 py-2 font-bold text-right text-green-700 border bg-green-50">
                                                {formatNumber(calcRowTotal(row))}
                                            </td>

                                            <td className="px-3 py-2 border">
                                                <input
                                                    type="text"
                                                    value={row.comment}
                                                    onChange={(e) =>
                                                        updateRow(row.id, 'comment', e.target.value)
                                                    }
                                                    className="w-full px-2 py-1.5 border rounded"
                                                />
                                            </td>

                                            <td className="px-3 py-2 text-center border">
                                                <StyledTooltip title="Удалить строку">
                                                    <span>
                                                        <button
                                                            type="button"
                                                            aria-label={`Удалить позицию ${index + 1}`}
                                                            onClick={() => removeRow(row.id)}
                                                            disabled={rows.length === 1}
                                                            className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                                                        >
                                                            <Trash2 className="w-4 h-4" />
                                                        </button>
                                                    </span>
                                                </StyledTooltip>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>

                        </table>
                        </fieldset>
                    </div>

                    <div className="shrink-0 border-t bg-white px-4 py-2 sm:py-3">
                        <button
                            type="button"
                            disabled={saving || atRowLimit}
                            onClick={addRow}
                            className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-blue-200 py-2 text-blue-600 hover:bg-blue-50 disabled:opacity-50"
                        >
                            <Plus className="h-5 w-5" />
                            Добавить услугу
                        </button>
                        {atRowLimit && (
                            <p role="status" className="mt-1 text-center text-xs text-gray-600">
                                Достигнут лимит в {ESTIMATE_BULK_ROW_LIMIT} позиций.
                            </p>
                        )}
                        <div className="mt-2 flex items-center justify-end gap-4 border bg-green-50 px-3 py-2 font-bold">
                            ИТОГО <span className="text-green-700">{formatNumber(total)}</span>
                        </div>
                    </div>

                    {showValidation && invalidCount > 0 && (
                        <p role="alert" className="shrink-0 border-t border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
                            Исправьте выделенные строки ({invalidCount}). Пустым может быть только примечание.
                        </p>
                    )}
                    <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-gray-50 px-4 py-2 sm:gap-4 sm:px-6 sm:py-4">
                        <button
                            type="button"
                            disabled={saving} onClick={() => { if (!isLocked()) onClose(); }}
                            className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-100 sm:px-6 sm:py-2.5 sm:text-base"
                        >
                            Отмена
                        </button>

                        <button
                            type="submit"
                            disabled={saving}
                            className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:px-6 sm:py-2.5 sm:text-base"
                        >
                            <Save className="w-4 h-4" />
                            {saving ? 'Сохранение…' : 'Сохранить все услуги'}
                        </button>
                    </div>
                </form>
            </td>
        </tr>
    );
}
