import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { apiRequest } from '@/utils/apiRequest';
import type { Pagination } from '@/features/users/userSlice';

/* TYPES */
export interface PurchaseOrderItem {
    id: number;
    purchase_order_id: number;
    material_request_item_id: number;
    material_type: number;
    material_id: number;
    quantity: number;
    unit_of_measure: number;
    currency: number;
    currency_rate: number;
    price: number;
    summ: number;
    status: number;
    delivered_quantity: number;
    supplier_id: number;
    created_at: string;
    updated_at: string;
    deleted: boolean;
    material?: {
        id: number;
        name: string;
    };
}

/* RECEIVE (очень важно для тебя) */
export interface ReceivePurchaseOrderItemPayload {
    purchase_order_item_id: number;
    received_quantity: number;
    comment?: string;
}

export interface ReceivePurchaseOrderItemsPayload {
    warehouse_id: number;
    items: ReceivePurchaseOrderItemPayload[];
}
/* STATE */
interface PurchaseOrderItemsState {
    data: PurchaseOrderItem[];
    pagination: Pagination | null;
    loading: boolean;
    error: string | null;
}

const initialState: PurchaseOrderItemsState = {
    data: [],
    pagination: null,
    loading: false,
    error: null,
};

/*THUNKS*/

/* FETCH */
export const fetchPurchaseOrderItems = createAsyncThunk<
    { data: PurchaseOrderItem[]; pagination: Pagination | null },
    { purchase_order_id: number; page?: number; size?: number },
    { rejectValue: string }
>('purchaseOrderItems/search', async (params, { rejectWithValue }) => {
    try {
        const res = await apiRequest<PurchaseOrderItem[]>(
            '/purchaseOrderItems/search',
            'POST',
            params,
        );

        return {
            data: res.data ?? [],
            pagination: res.pagination ?? null,
        };
    } catch (err: unknown) {
        return rejectWithValue(err instanceof Error ? err.message : 'Ошибка загрузки элементов');
    }
});

/* CREATE */
export const createPurchaseOrderItem = createAsyncThunk<
    PurchaseOrderItem,
    Partial<PurchaseOrderItem>,
    { rejectValue: string }
>('purchaseOrderItems/create', async (data, { rejectWithValue }) => {
    try {
        const res = await apiRequest<PurchaseOrderItem>('/purchaseOrderItems/create', 'POST', data);

        return res.data;
    } catch (err: unknown) {
        return rejectWithValue(err instanceof Error ? err.message : 'Ошибка создания');
    }
});

/* DELETE */
export const deletePurchaseOrderItem = createAsyncThunk<{ id: number; message?: string }, number, { rejectValue: string }>(
    'purchaseOrderItems/delete',
    async (id, { rejectWithValue }) => {
        try {
            const { message } = await apiRequest<unknown>(`/purchaseOrderItems/delete/${id}`, 'DELETE');
            return { id, message };
        } catch (err: unknown) {
            return rejectWithValue(err instanceof Error ? err.message : 'Ошибка удаления');
        }
    },
);

/* RECEIVE */
export const receivePurchaseOrderItems = createAsyncThunk<
    { items: PurchaseOrderItem[]; message?: string },
    ReceivePurchaseOrderItemsPayload,
    { rejectValue: string }
>('purchaseOrderItems/receive', async (payload, { rejectWithValue }) => {
    try {
        const res = await apiRequest<PurchaseOrderItem[] | PurchaseOrderItem>(
            '/purchaseOrderItems/receive',
            'POST',
            payload,
        );

        const { data, message } = res;
        const items = Array.isArray(data) ? data : data?.id != null ? [data] : [];
        return { items, message };
    } catch (err: unknown) {
        return rejectWithValue(err instanceof Error ? err.message : 'Ошибка приёмки');
    }
});

/*SLICE*/

const purchaseOrderItemsSlice = createSlice({
    name: 'purchaseOrderItems',
    initialState,
    reducers: {
        clearPurchaseOrderItems: (state) => {
            state.data = [];
            state.pagination = null;
            state.error = null;
        },
    },

    extraReducers: (builder) => {
        builder

            /* FETCH */
            .addCase(fetchPurchaseOrderItems.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchPurchaseOrderItems.fulfilled, (state, action) => {
                state.loading = false;
                state.data = action.payload.data;
                state.pagination = action.payload.pagination;
            })
            .addCase(fetchPurchaseOrderItems.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload ?? 'Ошибка загрузки';
            })

            /* CREATE */
            .addCase(createPurchaseOrderItem.fulfilled, (state, action) => {
                state.data.unshift(action.payload);

                if (state.pagination) {
                    state.pagination.total += 1;
                }
            })

            /* DELETE */
            .addCase(deletePurchaseOrderItem.fulfilled, (state, action) => {
                state.data = state.data.filter((i) => i.id !== action.payload.id);

                if (state.pagination) {
                    state.pagination.total -= 1;
                }
            })

            /* RECEIVE */
            .addCase(receivePurchaseOrderItems.pending, (state) => {
                state.loading = true;
                state.error = null;
            })
            .addCase(receivePurchaseOrderItems.fulfilled, (state, action) => {
                state.loading = false;

                const updatedItems = action.payload.items;

                updatedItems.forEach((updated) => {
                    const index = state.data.findIndex((i) => i.id === updated.id);

                    if (index !== -1) {
                        state.data[index] = updated;
                    } else {
                        state.data.unshift(updated);
                    }
                });
            })

            .addCase(receivePurchaseOrderItems.rejected, (state, action) => {
                state.loading = false;
                state.error = action.payload ?? 'Ошибка приёмки';
            });
    },
});

export const { clearPurchaseOrderItems } = purchaseOrderItemsSlice.actions;

export default purchaseOrderItemsSlice.reducer;
