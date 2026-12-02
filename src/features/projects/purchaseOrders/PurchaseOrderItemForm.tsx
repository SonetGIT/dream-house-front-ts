import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, MenuItem, TextField } from '@mui/material';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import SupplierRecommendSelect, { type SupplierRecommend as SupplierOption } from '@/components/ui/SupplierRecommendSelect';
import { fetchCurrencyRatesByDate } from '@/utils/fetchCurrencyRate';
import { fetchRecommendSuppliers, type SupplierRecommend } from '@/utils/fetchRecommendSuppliers';
import type { PurchaseOrderItem } from '../purchaseOrderItems/purchaseOrderItemsSlice';
import { purchaseCurrencyCode } from './purchaseOrderCurrency';

export interface PurchaseOrderItemUpdate {
    quantity: number;
    price: number;
    supplier_id: number;
    currency: number;
    currency_rate: number;
}

interface Props {
    item: PurchaseOrderItem;
    refs: Record<string, ReferenceResult>;
    saving: boolean;
    onSave: (values: PurchaseOrderItemUpdate) => void;
    onCancel: () => void;
}

export default function PurchaseOrderItemForm({ item, refs, saving, onSave, onCancel }: Props) {
    const [quantity, setQuantity] = useState(String(item.quantity ?? ''));
    const [price, setPrice] = useState(String(item.price ?? ''));
    const [currency, setCurrency] = useState(Number(item.currency));
    const [rate, setRate] = useState(String(item.currency_rate ?? ''));
    const [supplier, setSupplier] = useState<number | ''>(Number(item.supplier_id) || '');
    const [recommendations, setRecommendations] = useState<SupplierRecommend[]>([]);
    const [supplierError, setSupplierError] = useState('');
    const [rateError, setRateError] = useState('');
    const rateRequest = useRef(0);
    const currencyCode = purchaseCurrencyCode(refs.currencies.data?.find((entry) => Number(entry.id) === currency));
    const isSom = currencyCode === 'KGS';

    useEffect(() => {
        let active = true;
        setRecommendations([]);
        setSupplierError('');
        if (item.material_id && currency) {
            fetchRecommendSuppliers(item.material_id, currency)
                .then((data) => {
                    if (!Array.isArray(data)) throw new Error('Список рекомендаций недоступен');
                    if (active) setRecommendations(data);
                })
                .catch((error: unknown) => {
                    if (active) setSupplierError(error instanceof Error ? error.message : 'Не удалось загрузить рекомендации');
                });
        }
        return () => { active = false; };
    }, [item.material_id, currency]);

    useEffect(() => () => { rateRequest.current += 1; }, []);

    const changeCurrency = async (id: number) => {
        const request = ++rateRequest.current;
        setCurrency(id);
        setRateError('');
        setRecommendations([]);
        const code = purchaseCurrencyCode(refs.currencies.data?.find((entry) => Number(entry.id) === id));
        setRate(code === 'KGS' ? '1' : '');
        if (code === 'KGS') return;

        const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bishkek' });
        try {
            const rates = await fetchCurrencyRatesByDate(today);
            if (rateRequest.current !== request) return;
            const next = rates.find((entry) => Number(entry.currency_id) === id)?.rate;
            if (next != null && Number(next) > 0) setRate(String(next));
            else setRateError('Курс на сегодня отсутствует. Укажите его вручную.');
        } catch (error) {
            if (rateRequest.current === request) setRateError(error instanceof Error ? error.message : 'Не удалось загрузить курс');
        }
    };

    const supplierOptions = new Map<number, SupplierOption>();
    for (const entry of recommendations) {
        const id = Number(entry.id);
        supplierOptions.set(id, { ...entry, id });
    }
    for (const entry of refs.suppliers.data ?? []) {
        const id = Number(entry.id);
        if (id > 0 && entry.name && !supplierOptions.has(id)) {
            supplierOptions.set(id, { id, name: entry.name, best_price: null });
        }
    }
    if (supplier && !supplierOptions.has(supplier)) {
        supplierOptions.set(supplier, { id: supplier, name: refs.suppliers.lookup(supplier), best_price: null });
    }

    const values = {
        quantity: Number(quantity),
        price: Number(price),
        supplier_id: Number(supplier),
        currency,
        currency_rate: isSom ? 1 : Number(rate),
    };
    const valid = Object.values(values).every(Number.isFinite)
        && values.quantity > 0 && price.trim() !== '' && values.price >= 0
        && values.supplier_id > 0 && values.currency > 0 && values.currency_rate > 0;

    return (
        <Box component="form" onSubmit={(event) => { event.preventDefault(); if (valid && !saving) onSave(values); }}>
            <div className="grid gap-3 sm:grid-cols-2">
                <TextField size="small" label="Количество" type="number" value={quantity} disabled={saving}
                    slotProps={{ htmlInput: { step: 'any', min: 0 } }}
                    onChange={(event) => setQuantity(event.target.value)} />
                <TextField size="small" label="Единица измерения" value={refs.unitsOfMeasure.lookup(item.unit_of_measure)} disabled />
            </div>
            <div className={`grid gap-3 mt-3 ${isSom ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
                <TextField size="small" label="Цена" type="number" value={price} disabled={saving}
                    slotProps={{ htmlInput: { step: 'any', min: 0 } }}
                    onChange={(event) => setPrice(event.target.value)} />
                <TextField select size="small" label="Валюта" value={currency} disabled={saving}
                    onChange={(event) => { void changeCurrency(Number(event.target.value)); }}>
                    {(refs.currencies.data ?? []).map((entry) => (
                        <MenuItem key={entry.id} value={Number(entry.id)}>{entry.name}</MenuItem>
                    ))}
                </TextField>
                {!isSom && (
                    <TextField size="small" label="Курс" type="number" value={rate} disabled={saving}
                        slotProps={{ htmlInput: { step: 'any', min: 0 } }}
                        onChange={(event) => { rateRequest.current += 1; setRateError(''); setRate(event.target.value); }} />
                )}
            </div>
            {rateError && <Alert severity="warning" sx={{ mt: 1 }}>{rateError}</Alert>}
            <div className="mt-4">
                <p className="mb-1 text-sm text-gray-700">Поставщик</p>
                <SupplierRecommendSelect
                    suppliers={[...supplierOptions.values()]}
                    value={supplier || null}
                    disabled={saving}
                    onChange={(option) => {
                        setSupplier(option.id);
                        if (option.best_price != null) setPrice(String(option.best_price));
                    }}
                />
                {(supplierError || refs.suppliers.error) && (
                    <p className="mt-1 text-xs text-amber-700">{supplierError || refs.suppliers.error}</p>
                )}
            </div>
            <div className="flex justify-end gap-2 mt-4">
                <Button onClick={onCancel} disabled={saving}>Отмена</Button>
                <Button type="submit" variant="contained" disabled={!valid || saving}>Сохранить</Button>
            </div>
        </Box>
    );
}
