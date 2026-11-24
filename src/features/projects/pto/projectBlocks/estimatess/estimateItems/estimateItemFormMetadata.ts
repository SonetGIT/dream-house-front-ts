import type { FormMetadata } from '@/features/auditLog/AuditLogTable';

export const estimateItemFormMetadata: FormMetadata = {
    formName: 'estimateItem',
    label: 'Позиция сметы',
    sections: [
        {
            id: 'estimateItem',
            contents: [
                { type: 'number', name: 'stage_id', label: 'Этап' },
                { type: 'number', name: 'subsection_id', label: 'Подраздел' },
                { type: 'number', name: 'entry_type', label: 'Тип позиции' },
                { type: 'number', name: 'material_type', label: 'Тип материала' },
                { type: 'number', name: 'material_id', label: 'Материал' },
                { type: 'number', name: 'service_type', label: 'Тип услуги' },
                { type: 'number', name: 'service_id', label: 'Услуга' },
                { type: 'number', name: 'unit_of_measure', label: 'Ед. изм.' },
                { type: 'number', name: 'quantity_planned', label: 'Количество' },
                { type: 'number', name: 'coefficient', label: 'Коэффициент' },
                { type: 'number', name: 'currency', label: 'Валюта' },
                { type: 'number', name: 'currency_rate', label: 'Курс' },
                { type: 'number', name: 'price', label: 'Цена' },
            ],
        },
    ],
};
