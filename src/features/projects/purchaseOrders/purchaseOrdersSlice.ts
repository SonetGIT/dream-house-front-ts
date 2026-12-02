import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { apiRequest } from '@/utils/apiRequest';
import type { Pagination } from '@/features/users/userSlice';
import type { PurchaseOrderItem } from '../purchaseOrderItems/purchaseOrderItemsSlice';
import type { Payment } from '../payments/paymentSlice';

export async function fetchPurchaseOrderPayments(orderId: number) {
    const { data } = await apiRequest<Payment[]>(`/purchaseOrders/${orderId}/payments`, 'GET');
    if (!Array.isArray(data)) throw new Error('Не удалось загрузить платежи закупа');
    return data;
}

/* TYPES */
export interface PurchaseOrder {
    id: number;
    number?: string | number | null;
    project_id: number;
    block_id: number;
    status: number;
    created_user_id: number;
    created_at: string;
    updated_at: string;
    deleted: boolean;
    rework_reason?: string | null;
    approved_by_purchasing_agent?: boolean | null;
    approved_by_purchasing_agent_time?: string | null;
    purchasing_agent_user_id?: number | null;
    approved_by_main_accountant?: boolean | null;
    approved_by_main_accountant_time?: string | null;
    main_accountant_user_id?: number | null;
    approved_by_general_director?: boolean | null;
    approved_by_general_director_time?: string | null;
    general_director_user_id?: number | null;

    project?: { id: number; name: string };
    block?: { id: number; name: string };

    items: PurchaseOrderItem[];
}

/* DTO TYPES */

export interface PurchaseOrderItemPayload {
    material_request_item_id: number;
    quantity: number;
    currency: number;
    currency_rate: number;
    price: number;
    supplier_id?: number;
}

export interface CreatePurchaseOrderPayload {
    project_id: number;
    block_id: number;
    items: PurchaseOrderItemPayload[];
}

/* STATE */

interface PurchaseOrdersState {
    data: PurchaseOrder[];
    pagination: Pagination | null;
    loading: boolean;
    error: string | null;
    searchRequestId?: string;
}

const initialState: PurchaseOrdersState = {
    data: [],
    pagination: null,
    loading: false,
    error: null,
};

export interface PurchaseOrdersSearchParams {
    page?: number;
    size?: number;
    id?: number;
    project_id?: number;
    block_id?: number;
    status?: number;
    statuses?: number[];
    search?: string;
}

export async function searchPurchaseOrders(params: PurchaseOrdersSearchParams) {
    return apiRequest<PurchaseOrder[]>('/purchaseOrders/search', 'POST', params);
}

export async function listPurchaseOrders(params: PurchaseOrdersSearchParams) {
    const orders: PurchaseOrder[] = [];
    for (let page = 1; ; page += 1) {
        const { data, pagination } = await searchPurchaseOrders({ ...params, page, size: 50 });
        if (!Array.isArray(data)) throw new Error('Сервер не вернул список закупов');
        orders.push(...data);
        if (!data.length || (!pagination?.hasNext && page >= (pagination?.pages ?? 1))) return orders;
    }
}

export async function getPurchaseOrder(id: number) {
    const { data } = await apiRequest<PurchaseOrder | { item: PurchaseOrder } | { data: PurchaseOrder }>(
        `/purchaseOrders/getById/${id}`, 'GET',
    );
    const order = data && ('item' in data ? data.item : 'data' in data ? data.data : data);
    if (!order || order.deleted || Number(order.id) !== id) throw new Error('Закуп не найден');
    return order;
}

type FocusedPurchaseOrderParams = {
    focusId: number;
    project_id: number;
    block_id: number;
};

/* = THUNKS = */

/* FETCH */
export const fetchPurchaseOrders = createAsyncThunk<
    { data: PurchaseOrder[]; pagination: Pagination | null },
    PurchaseOrdersSearchParams | FocusedPurchaseOrderParams,
    { rejectValue: string }
>('purchaseOrders/search', async (params, { rejectWithValue }) => {
    try {
        if ('focusId' in params) {
            const order = await getPurchaseOrder(params.focusId);
            if (Number(order.project_id) !== params.project_id || Number(order.block_id) !== params.block_id) {
                return rejectWithValue('Закуп не найден в выбранном блоке');
            }
            return { data: [order], pagination: null };
        }
        const res = await searchPurchaseOrders(params);

        return {
            data: res.data ?? [],
            pagination: res.pagination ?? null,
        };
    } catch (err: unknown) {
        return rejectWithValue(err instanceof Error ? err.message : 'Ошибка загрузки закупок');
    }
});

/* CREATE */
export const createPurchaseOrder = createAsyncThunk<
    { message?: string },
    CreatePurchaseOrderPayload,
    { rejectValue: string }
>('purchaseOrders/create', async (data, { rejectWithValue }) => {
    try {
        const res = await apiRequest<PurchaseOrder>('/purchaseOrders/create', 'POST', data);
        return { message: res.message };
    } catch (err: unknown) {
        return rejectWithValue(err instanceof Error ? err.message : 'Ошибка создания');
    }
});

/* DELETE */
export const deletePurchaseOrder = createAsyncThunk<{ message?: string }, number, { rejectValue: string }>(
    'purchaseOrders/delete',
    async (id, { rejectWithValue }) => {
        try {
            const { message } = await apiRequest<unknown>(`/purchaseOrders/delete/${id}`, 'DELETE');
            return { message };
        } catch (err: unknown) {
            return rejectWithValue(err instanceof Error ? err.message : 'Ошибка удаления');
        }
    },
);

/* = SLICE = */

const purchaseOrdersSlice = createSlice({
    name: 'purchaseOrders',
    initialState,
    reducers: {
        clearPurchaseOrders: (state) => {
            state.data = [];
            state.pagination = null;
            state.loading = false;
            state.error = null;
            state.searchRequestId = undefined;
        },
    },
    extraReducers: (builder) => {
        builder

            /* FETCH */
            .addCase(fetchPurchaseOrders.pending, (state, action) => {
                state.searchRequestId = action.meta.requestId;
                state.loading = true;
                state.error = null;
            })
            .addCase(fetchPurchaseOrders.fulfilled, (state, action) => {
                if (state.searchRequestId !== action.meta.requestId) return;
                state.loading = false;
                state.data = action.payload.data;
                state.pagination = action.payload.pagination;
            })
            .addCase(fetchPurchaseOrders.rejected, (state, action) => {
                if (state.searchRequestId !== action.meta.requestId) return;
                state.loading = false;
                state.error = action.payload ?? 'Ошибка загрузки';
            });
    },
});

export const { clearPurchaseOrders } = purchaseOrdersSlice.actions;

export default purchaseOrdersSlice.reducer;
