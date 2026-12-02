import type { EstimateItemCreatePayload, EstimateItemFormData } from './estimateItemsSlice';

export type EstimateBulkKind = 'material' | 'service';
export const ESTIMATE_BULK_ROW_LIMIT = 50;

const commonFields = [
    ['stage_id', 'Этап'],
    ['subsection_id', 'Подэтап'],
    ['unit_of_measure', 'Ед. изм.'],
    ['quantity_planned', 'Количество'],
    ['coefficient', 'Коэффициент'],
    ['currency', 'Валюта'],
    ['currency_rate', 'Курс'],
    ['price', 'Цена'],
] as const;

const kindFields = {
    material: [['material_type', 'Тип материала'], ['material_id', 'Материал']],
    service: [['service_type', 'Тип услуги'], ['service_id', 'Услуга']],
} as const;

export function invalidEstimateBulkFields(row: EstimateItemFormData, kind: EstimateBulkKind) {
    return [...kindFields[kind], ...commonFields]
        .filter(([field]) => {
            const value = row[field];
            return typeof value !== 'number' || !Number.isFinite(value) || value <= 0;
        })
        .map(([, label]) => label);
}

export function estimateBulkPayload(row: EstimateItemFormData): EstimateItemCreatePayload {
    const payload: EstimateItemCreatePayload & { id?: string } = { ...row };
    delete payload.id;
    return payload;
}

export function readEstimateBulkDraft(raw: string | null, estimateId: number, kind: EstimateBulkKind) {
    try {
        const value: unknown = raw ? JSON.parse(raw) : null;
        if (!Array.isArray(value) || !value.length) return null;
        const ids = new Set<string>();
        const rows: EstimateItemFormData[] = [];
        for (const entry of value) {
            if (typeof entry !== 'object' || entry === null) return null;
            const row = entry as Partial<EstimateItemFormData>;
            if (typeof row.id !== 'string' || !row.id || ids.has(row.id)
                || row.material_estimate_id !== estimateId || row.item_type !== (kind === 'material' ? 1 : 2)
                || row.entry_type !== 1 || typeof row.comment !== 'string'
                || [...commonFields, ...kindFields[kind]].some(([field]) =>
                    row[field] !== null && typeof row[field] !== 'number')) return null;
            ids.add(row.id);
            rows.push(row as EstimateItemFormData);
        }
        return rows;
    } catch {
        return null;
    }
}
