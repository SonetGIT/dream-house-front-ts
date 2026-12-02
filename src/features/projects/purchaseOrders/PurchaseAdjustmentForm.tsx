import { useEffect, useState } from 'react';
import { Alert, Button, MenuItem, TextField } from '@mui/material';
import { apiRequest } from '@/utils/apiRequest';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import type { Warehouse } from '../warehouses/warehousesSlice';
import type { PurchaseOrder } from './purchaseOrdersSlice';
import { availableAdjustmentQuantity, type AdjustmentInput, type AdjustmentReference, type PurchaseAdjustment } from './purchaseAdjustments';

interface Props {
    order: PurchaseOrder;
    document?: PurchaseAdjustment;
    documents: PurchaseAdjustment[];
    types: AdjustmentReference[];
    statuses: AdjustmentReference[];
    refs: Record<string, ReferenceResult>;
    saving: boolean;
    onSave: (values: AdjustmentInput) => void;
    onCancel: () => void;
}

interface FormLine {
    key: number;
    itemId: string;
    typeId: string;
    quantity: string;
}

export default function PurchaseAdjustmentForm({
    order, document, documents, types, statuses, refs, saving, onSave, onCancel,
}: Props) {
    const [reason, setReason] = useState(document?.reason ?? '');
    const [comment, setComment] = useState(document?.comment ?? '');
    const [warehouseId, setWarehouseId] = useState(String(document?.warehouse_id ?? ''));
    const [warehouses, setWarehouses] = useState<Warehouse[] | null>(null);
    const [warehouseError, setWarehouseError] = useState('');
    const [lines, setLines] = useState<FormLine[]>(() => (document?.items ?? []).filter((item) => !item.deleted).map(
        (item, index) => ({
            key: index,
            itemId: String(item.purchase_order_item_id),
            typeId: String(item.type_id),
            quantity: String(item.quantity),
        }),
    ));
    const [nextKey, setNextKey] = useState(lines.length);
    const items = (order.items ?? []).filter((item) => !item.deleted);
    const returnType = types.find((type) => type.code === 'return_received');
    const selectableTypes = types.filter((type) => ['return_received', 'cancel_undelivered'].includes(type.code));
    const requiresWarehouse = lines.some((line) => Number(line.typeId) === Number(returnType?.id));

    useEffect(() => {
        if (!requiresWarehouse) return;
        let active = true;
        const load = async () => {
            const list = new Map<number, Warehouse>();
            for (let page = 1; active; page += 1) {
                const { data, pagination } = await apiRequest<Warehouse[]>('/warehouses/search', 'POST', {
                    project_id: order.project_id, page, size: 50,
                });
                if (!Array.isArray(data)) throw new Error('Сервер не вернул список складов');
                for (const warehouse of data) {
                    if (!warehouse.deleted && Number(warehouse.project_id) === Number(order.project_id)) list.set(warehouse.id, warehouse);
                }
                if (!data.length || (!pagination?.hasNext && page >= (pagination?.pages ?? 1))) break;
            }
            if (active) setWarehouses([...list.values()]);
        };
        void load().catch((error: unknown) => {
            if (active) setWarehouseError(error instanceof Error ? error.message : 'Не удалось загрузить склады');
        });
        return () => { active = false; };
    }, [requiresWarehouse, order.project_id]);

    const quantities = lines.map((line) => {
        const item = items.find((entry) => Number(entry.id) === Number(line.itemId));
        const type = selectableTypes.find((entry) => Number(entry.id) === Number(line.typeId));
        const available = item && type
            ? availableAdjustmentQuantity(item, type, documents, statuses, document?.id == null ? undefined : Number(document.id))
            : null;
        return { line, available, quantity: Number(line.quantity) };
    });
    const duplicate = new Set(lines.map((line) => `${line.itemId}:${line.typeId}`)).size < lines.length;
    const warehouseValid = !requiresWarehouse
        || Boolean(warehouses?.some((warehouse) => Number(warehouse.id) === Number(warehouseId)));
    const valid = Boolean(reason.trim()) && warehouseValid && !duplicate && lines.length > 0
        && quantities.every(({ available, quantity }) => available !== null && Number.isFinite(quantity)
            && quantity >= 0.001 && quantity <= available);

    const updateLine = (key: number, next: Partial<FormLine>) => {
        setLines((current) => current.map((line) => line.key === key ? { ...line, ...next } : line));
    };

    return (
        <form className="space-y-4" onSubmit={(event) => {
            event.preventDefault();
            if (!valid || saving) return;
            onSave({
                purchase_order_id: order.id,
                warehouse_id: requiresWarehouse ? Number(warehouseId) : null,
                reason: reason.trim(),
                comment: comment.trim() || null,
                items: quantities.map(({ line, quantity }) => ({
                    purchase_order_item_id: Number(line.itemId), type_id: Number(line.typeId), quantity,
                })),
            });
        }}>
            <TextField size="small" fullWidth label="Закуп" value={order.number || order.id} disabled />
            <TextField size="small" fullWidth required multiline minRows={2} label="Причина"
                value={reason} disabled={saving} onChange={(event) => setReason(event.target.value)} />
            <TextField size="small" fullWidth multiline minRows={2} label="Комментарий"
                value={comment} disabled={saving} onChange={(event) => setComment(event.target.value)} />
            {quantities.map(({ line, available, quantity }) => (
                <div key={line.key} className="grid items-start gap-2 rounded-lg border p-3 md:grid-cols-[2fr_2fr_1fr_auto]">
                    <TextField select size="small" required label="Позиция закупа" value={line.itemId} disabled={saving}
                        onChange={(event) => updateLine(line.key, { itemId: event.target.value })}>
                        {items.map((item) => (
                            <MenuItem key={item.id} value={String(item.id)}>
                                {item.material?.name ?? refs.materials.lookup(item.material_id)} · № {item.id}
                            </MenuItem>
                        ))}
                    </TextField>
                    <TextField select size="small" required label="Операция" value={line.typeId} disabled={saving}
                        onChange={(event) => updateLine(line.key, { typeId: event.target.value })}>
                        {selectableTypes.map((type) => <MenuItem key={type.id} value={String(type.id)}>{type.name}</MenuItem>)}
                    </TextField>
                    <TextField size="small" type="number" required label="Количество" value={line.quantity} disabled={saving}
                        slotProps={{ htmlInput: { min: 0.001, max: available ?? undefined, step: 0.001 } }}
                        error={available !== null && Boolean(line.quantity) && (quantity < 0.001 || quantity > available)}
                        helperText={available !== null ? `Доступно: ${available}` : undefined}
                        onChange={(event) => updateLine(line.key, { quantity: event.target.value })} />
                    <Button color="error" disabled={saving}
                        onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}>Убрать</Button>
                </div>
            ))}
            <Button size="small" variant="outlined" disabled={saving || !items.length || !selectableTypes.length}
                onClick={() => {
                    setLines((current) => [...current, { key: nextKey, itemId: '', typeId: '', quantity: '' }]);
                    setNextKey((current) => current + 1);
                }}>Добавить позицию</Button>
            {duplicate && <Alert severity="warning">Одна позиция может участвовать в каждой операции только один раз.</Alert>}
            {requiresWarehouse && (
                <TextField select size="small" required fullWidth label="Склад возврата" value={warehouseId}
                    disabled={saving || !warehouses} onChange={(event) => setWarehouseId(event.target.value)}
                    helperText={warehouses ? (warehouses.length ? undefined : 'В проекте нет доступных складов') : 'Загрузка складов…'}>
                    {warehouseId && !warehouses?.some((warehouse) => String(warehouse.id) === warehouseId) && (
                        <MenuItem value={warehouseId} disabled>{document?.warehouse?.name ?? `Склад № ${warehouseId}`}</MenuItem>
                    )}
                    {(warehouses ?? []).map((warehouse) => <MenuItem key={warehouse.id} value={String(warehouse.id)}>{warehouse.name}</MenuItem>)}
                </TextField>
            )}
            {requiresWarehouse && warehouseError && <Alert severity="error">{warehouseError}</Alert>}
            <div className="flex justify-end gap-2">
                <Button disabled={saving} onClick={onCancel}>Отмена</Button>
                <Button type="submit" variant="contained" disabled={!valid || saving}>Сохранить</Button>
            </div>
        </form>
    );
}
