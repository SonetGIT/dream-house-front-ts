import { Alert, Box, Button, CircularProgress, IconButton, InputAdornment, Paper, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '@/app/store';
import toast from 'react-hot-toast';
import { TablePagination } from '@/components/ui/TablePagination';
import { useReference } from '@/features/reference/useReference';
import { Add, Close, Search } from '@mui/icons-material';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Modal from '@/components/ui/Modal';
import {
    clearPurchaseOrders,
    createPurchaseOrder,
    deletePurchaseOrder,
    fetchPurchaseOrderPayments,
    fetchPurchaseOrders,
    type CreatePurchaseOrderPayload,
    type PurchaseOrder,
} from './purchaseOrdersSlice';
import { deletePurchaseOrderItem, type PurchaseOrderItem } from '../purchaseOrderItems/purchaseOrderItemsSlice';
import { apiRequest } from '@/utils/apiRequest';
import { canDeletePurchaseOrder, canDeletePurchaseOrderItem, canEditPurchaseOrderItems, canMarkPurchaseOrderItemInDelivery, canReworkPurchaseOrder, getPurchaseOrderSignStage } from './purchaseOrderActions';
import PurchaseOrdersTable from './PurchaseOrdersTable';
import type { MaterialRequest } from '../material_request/materialRequestsSlice';
import MatReqItemsSelectTable, { type EditableItem } from './MatReqItemsSelectTable';
import PurchaseOrderItemForm, { type PurchaseOrderItemUpdate } from './PurchaseOrderItemForm';
import { purchaseCurrencyCode } from './purchaseOrderCurrency';
import { fetchPaymentStatuses } from '../payments/paymentSlice';
import { fetchWarehouseItems } from '../warehouseStocks/warehouseStocksSlice';
import { fetchMaterialMovements } from '../warehouses/materialMovements/materialMovementsSlice';

const orderTabs = [
    { label: 'Новые', statuses: [1, 2, 8, 9] },
    { label: 'В доставке', statuses: [3] },
    { label: 'Завершённые', statuses: [5] },
];

export default function PurchaseOrdersPage() {
    const dispatch = useAppDispatch();
    const location = useLocation();
    const navigate = useNavigate();
    const { projectId, prjBlockId } = useParams();
    const projectIdNum = projectId ? Number(projectId) : null;
    const blockId = prjBlockId ? Number(prjBlockId) : null;
    const focusId = useMemo(() => {
        const value = Number(new URLSearchParams(location.search).get('focus'));
        return Number.isInteger(value) && value > 0 ? value : null;
    }, [location.search]);
    const {
        data: purchaseOrders,
        loading: purchaseOrdersLoading,
        error: purchaseOrdersError,
        pagination: purchaseOrdersPagination,
    } = useAppSelector((state) => state.purchaseOrders);

    const user = useAppSelector((state) => state.auth.user);
    const paymentStatusesLoaded = useAppSelector((state) => state.payments.statuses.length > 0);
    useEffect(() => {
        if (!paymentStatusesLoaded && [1, 2, 6, 7, 10, 11, 18].includes(Number(user?.role_id))) {
            void dispatch(fetchPaymentStatuses());
        }
    }, [dispatch, paymentStatusesLoaded, user?.role_id]);
    const [sourceRequests, setSourceRequests] = useState<MaterialRequest[] | null>(null);
    const [sourceError, setSourceError] = useState('');
    const filteredItems = useMemo(() => (sourceRequests ?? [])
        .filter((req) => !req.deleted && Number(req.project_id) === projectIdNum && Number(req.block_id) === blockId
            && [2, 3].includes(Number(req.status)))
        .flatMap((req) => req.items ?? [])
        .filter((item) => !item.deleted && Number(item.remaining_quantity ?? item.quantity ?? 0) > 0),
    [sourceRequests, projectIdNum, blockId]);

    const [tab, setTab] = useState(0);
    const [searchInput, setSearchInput] = useState('');
    const [search, setSearch] = useState('');
    const [refreshVersion, setRefreshVersion] = useState(0);
    const [mutating, setMutating] = useState(false);
    const mutationInProgress = useRef(false);
    const [page, setPage] = useState(1);
    const [size, setSize] = useState(10);
    const [modal, setModal] = useState<'create' | null>(null);
    const [editing, setEditing] = useState<{ orderId: number; item: PurchaseOrderItem } | null>(null);
    const [reworkId, setReworkId] = useState<number | null>(null);
    const [reworkReason, setReworkReason] = useState('');
    const [recentReworkReasons, setRecentReworkReasons] = useState<Record<number, string>>({});

    const [deleteState, setDeleteState] = useState<{
        type: 'matReqOrder' | 'matReqOrderItem';
        id: number;
    } | null>(null);

    const clearFocusFromUrl = useCallback(() => {
        const searchParams = new URLSearchParams(location.search);

        if (!searchParams.has('focus')) return;

        searchParams.delete('focus');
        navigate(
            {
                pathname: location.pathname,
                search: searchParams.toString() ? `?${searchParams.toString()}` : '',
            },
            { replace: true },
        );
    }, [location.pathname, location.search, navigate]);

    // hooks всегда вызываются одинаково
    const purchaseOrderStatuses = useReference('purchaseOrderStatuses');
    const prjBlocks = useReference('projectBlocks');
    const materials = useReference('materials');
    const unitsOfMeasure = useReference('unitsOfMeasure');
    const currencies = useReference('currencies');
    const supplierRating = useReference('supplierRating');
    const purchaseOrderItemStatuses = useReference('purchaseOrderItemStatuses');

    const users = useReference('users');
    const suppliers = useReference('suppliers');
    const refs = {
        users,
        suppliers,
        purchaseOrderStatuses,
        prjBlocks,
        materials,
        unitsOfMeasure,
        currencies,
        supplierRating,
        purchaseOrderItemStatuses,
    };

    const refetchOrders = useCallback(() => {
        if (!projectIdNum || !blockId) return Promise.resolve();
        return dispatch(fetchPurchaseOrders(focusId ? {
            focusId,
            project_id: projectIdNum,
            block_id: blockId,
        } : {
            project_id: projectIdNum,
            block_id: blockId,
            search,
            page,
            size,
            statuses: orderTabs[tab].statuses,
        }));
    }, [projectIdNum, blockId, page, size, focusId, tab, search, dispatch]);

    useEffect(() => {
        dispatch(clearPurchaseOrders());
        return () => { dispatch(clearPurchaseOrders()); };
    }, [dispatch, projectIdNum, blockId]);

    useEffect(() => {
        void refetchOrders();
    }, [refetchOrders, refreshVersion]);

    const runAction = async (
        request: () => Promise<{ message?: string }>,
        successMessage: string,
        errorMessage: string,
        onSuccess?: () => void,
    ) => {
        if (mutationInProgress.current) return;
        mutationInProgress.current = true;
        setMutating(true);
        try {
            const result = await request();
            toast.success(result.message || successMessage);
            onSuccess?.();
            setRefreshVersion((version) => version + 1);
        } catch (error) {
            toast.error(typeof error === 'string' ? error : error instanceof Error ? error.message : errorMessage);
        } finally {
            mutationInProgress.current = false;
            setMutating(false);
        }
    };

    const onSign = async (order: PurchaseOrder) => {
        const stage = getPurchaseOrderSignStage(order, user);
        if (!stage) return;
        await runAction(
            () => apiRequest<unknown>(`/purchaseOrders/${order.id}/sign`, 'POST', { stage }),
            'Закуп подписан',
            'Не удалось подписать закуп',
        );
    };
    useEffect(() => {
        if (modal !== 'create' || !projectIdNum || !blockId) return;
        let active = true;
        const load = async () => {
            const requests = new Map<number, MaterialRequest>();
            let sourcePage = 1;
            do {
                const { data, pagination } = await apiRequest<MaterialRequest[]>('/materialRequests/search', 'POST', {
                    project_id: projectIdNum, block_id: blockId, statuses: [2, 3], page: sourcePage, size: 50,
                });
                if (!active) return;
                if (!Array.isArray(data)) throw new Error('Не удалось загрузить заявки на материалы');
                data.forEach((request) => requests.set(request.id, request));
                if (!pagination?.hasNext && sourcePage >= (pagination?.pages ?? 1)) break;
                sourcePage += 1;
            } while (active);
            if (active) setSourceRequests([...requests.values()]);
        };
        void load().catch((error: unknown) => {
            if (active) setSourceError(error instanceof Error ? error.message : 'Не удалось загрузить заявки на материалы');
        });
        return () => { active = false; };
    }, [modal, projectIdNum, blockId]);

    //HANDLERS
    const handleCreate = () => {
        setSourceRequests(null);
        setSourceError('');
        setModal('create');
    };

    //создание заявки на закупку на основе одобренных заявок на материалы
    const handleCreatePurchaseOrder = async (items: EditableItem[]) => {
        if (!projectIdNum || !blockId || ![1, 7].includes(Number(user?.role_id))) return;
        const payload: CreatePurchaseOrderPayload = {
            project_id: projectIdNum,
            block_id: blockId,
            items: items.map((item) => {
                const currency = currencies.data?.find((entry) => Number(entry.id) === Number(item.currency));
                return {
                    material_request_item_id: item.id,
                    quantity: Number(item.quantity),
                    currency: Number(item.currency),
                    currency_rate: purchaseCurrencyCode(currency) === 'KGS' ? 1 : Number(item.currency_rate),
                    price: Number(item.price),
                    supplier_id: Number(item.supplier_id),
                };
            }),
        };
        if (!payload.items.length || payload.items.some((item) =>
            !Number.isFinite(item.quantity) || item.quantity <= 0
            || !Number.isFinite(item.price) || item.price < 0
            || !Number.isFinite(item.currency_rate) || item.currency_rate <= 0
            || !(item.currency > 0) || !(Number(item.supplier_id) > 0),
        )) {
            toast.error('Проверьте количество, цену, валюту, курс и поставщика выбранных позиций');
            return;
        }
        await runAction(() => dispatch(createPurchaseOrder(payload)).unwrap(), 'Заявка на закупку создана', 'Ошибка при создании заявки на закупку', () => {
            setModal(null);
            clearFocusFromUrl();
            setTab(0);
            setPage(1);
            setSearch('');
            setSearchInput('');
        });
    };

    const saveItem = async (values: PurchaseOrderItemUpdate) => {
        const order = purchaseOrders.find((entry) => entry.id === editing?.orderId);
        if (!editing || !order || !canEditPurchaseOrderItems(order, user)
            || !order.items?.some((item) => item.id === editing.item.id && !item.deleted)) return;
        await runAction(
            () => apiRequest<unknown>(`/purchaseOrderItems/update/${editing.item.id}`, 'PUT', values),
            'Позиция закупа сохранена',
            'Не удалось сохранить позицию закупа',
            () => setEditing(null),
        );
    };

    const sendToRework = async () => {
        const order = purchaseOrders.find((entry) => entry.id === reworkId);
        const reason = reworkReason.trim();
        if (!order || !reason || !canReworkPurchaseOrder(order, user)) return;
        await runAction(
            () => apiRequest<unknown>(`/purchaseOrders/${order.id}/rework`, 'POST', { reason }),
            'Закуп возвращён на доработку',
            'Не удалось вернуть закуп на доработку',
            () => {
                setRecentReworkReasons((previous) => ({ ...previous, [order.id]: reason }));
                setReworkId(null);
            },
        );
    };

    const onForDelivery = async (id: number) => {
        const order = purchaseOrders.find((entry) => entry.items?.some((item) => item.id === id));
        const item = order?.items?.find((entry) => entry.id === id);
        if (!order || !item) return;
        if (!canMarkPurchaseOrderItemInDelivery(
            order,
            item,
            purchaseOrderItemStatuses.lookup(item.status),
            user,
        )) return;

        await runAction(
            () => apiRequest<unknown>(`/purchaseOrderItems/${id}/delivery`, 'POST'),
            'Позиция отмечена как «На доставке»',
            'Не удалось отметить доставку',
        );
    };

    const confirmDelete = async () => {
        if (!deleteState || mutationInProgress.current) return;

        const order = purchaseOrders.find((entry) =>
            deleteState.type === 'matReqOrder'
                ? entry.id === deleteState.id
                : entry.items?.some((item) => item.id === deleteState.id && !item.deleted),
        );
        const deletingOrder = deleteState.type === 'matReqOrder';
        if (!order || !(deletingOrder ? canDeletePurchaseOrder(order, user) : canDeletePurchaseOrderItem(order, user))) {
            setDeleteState(null);
            return;
        }

        await runAction(
            async () => {
                if (!deletingOrder) return dispatch(deletePurchaseOrderItem(deleteState.id)).unwrap();
                if ((await fetchPurchaseOrderPayments(order.id)).length > 0) {
                    throw new Error('У закупа есть связанные платежи');
                }
                return dispatch(deletePurchaseOrder(deleteState.id)).unwrap();
            },
            deletingOrder ? 'Заявка на закупку удалена' : 'Позиция заявки на закупку удалена',
            'Ошибка удаления',
            () => {
                if (deletingOrder && focusId) clearFocusFromUrl();
                if (deletingOrder && page > 1 && purchaseOrders.length === 1) setPage(page - 1);
            },
        );
        setDeleteState(null);
    };

    /***************************************************************************************************************/
    return (
        <Paper sx={{ p: 2, borderRadius: 3 }}>
            {/* HEADER */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2, mb: 2 }}>
                <Tabs variant="scrollable" value={focusId ? false : tab} onChange={(_, value: number) => {
                    clearFocusFromUrl();
                    setPage(1);
                    setTab(value);
                }} aria-label="Статусы закупок">
                    {orderTabs.map(({ label }) => <Tab key={label} label={label} />)}
                </Tabs>
                {[1, 7].includes(Number(user?.role_id)) && (
                    <Button variant="outlined" startIcon={<Add />} onClick={handleCreate} disabled={mutating}>
                        Создать заявку на закуп
                    </Button>
                )}
            </Box>
            <Box
                component="form"
                onSubmit={(event) => {
                    event.preventDefault();
                    clearFocusFromUrl();
                    setPage(1);
                    setSearch(searchInput.trim());
                }}
                sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 2 }}
            >
                <TextField
                    size="small"
                    label="Поиск по закупам"
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    slotProps={{
                        input: {
                            endAdornment: (searchInput || search) && (
                                <InputAdornment position="end">
                                    <IconButton
                                        aria-label="Сбросить поиск по закупам"
                                        size="small"
                                        onClick={() => {
                                            setSearchInput('');
                                            setSearch('');
                                            setPage(1);
                                        }}
                                    >
                                        <Close fontSize="small" />
                                    </IconButton>
                                </InputAdornment>
                            ),
                        },
                    }}
                />
                <Button type="submit" variant="outlined" startIcon={<Search />}>Найти</Button>
                {focusId && (
                    <Button onClick={clearFocusFromUrl}>К списку закупов</Button>
                )}
            </Box>

            {/* CONTENT */}
            {purchaseOrdersLoading ? (
                <Box sx={{ textAlign: 'center', py: 4 }}>
                    <CircularProgress />
                </Box>
            ) : purchaseOrdersError ? (
                <Alert severity="error" action={<Button color="inherit" onClick={() => void refetchOrders()}>Повторить</Button>}>
                    {purchaseOrdersError}
                </Alert>
            ) : purchaseOrders.length === 0 ? (
                <Typography color="text.secondary">Заявки на закуп отсутствуют</Typography>
            ) : null}
            {purchaseOrders.length > 0 && (
                <div hidden={purchaseOrdersLoading || Boolean(purchaseOrdersError)}>
                    <PurchaseOrdersTable
                        data={purchaseOrders}
                        refs={refs}
                        openOrderId={focusId}
                        onDeleteMatReqOrderId={(id) => setDeleteState({ type: 'matReqOrder', id })}
                        onDeleteMatReqOrderItemId={(itemId) =>
                            setDeleteState({ type: 'matReqOrderItem', id: itemId })
                        }
                        onForDelivery={onForDelivery}
                        onEditItem={(order, item) => setEditing({ orderId: order.id, item })}
                        onRework={(order) => { setReworkReason(''); setReworkId(order.id); }}
                        onOrderChanged={(warehouseId) => {
                            setRefreshVersion((version) => version + 1);
                            if (warehouseId) {
                                const params = { warehouse_id: warehouseId, page: 1, size: 10 };
                                void dispatch(fetchWarehouseItems(params));
                                void dispatch(fetchMaterialMovements(params));
                            }
                        }}
                        recentReworkReasons={recentReworkReasons}
                        user={user}
                        deliveryPending={mutating}
                        onSign={onSign}
                        signing={mutating}
                        refreshVersion={refreshVersion}
                    />
                    {purchaseOrdersPagination && (
                        <TablePagination
                            pagination={purchaseOrdersPagination}
                            onPageChange={(newPage) => {
                                clearFocusFromUrl();
                                setPage(newPage);
                            }}
                            onSizeChange={(newSize) => {
                                clearFocusFromUrl();
                                setPage(1);
                                setSize(newSize);
                            }}
                            sizeOptions={[10, 25, 50, 100]}
                            showFirstButton
                            showLastButton
                        />
                    )}
                </div>
            )}
            <Modal
                size={'full'}
                isOpen={modal === 'create'}
                onClose={() => { if (!mutating) setModal(null); }}
                title="Список одобренных материалов"
            >
                {sourceError ? <Alert severity="error">{sourceError}</Alert> : sourceRequests === null ? (
                    <Box sx={{ textAlign: 'center', py: 4 }}><CircularProgress /></Box>
                ) : <MatReqItemsSelectTable
                    items={filteredItems}
                    refs={refs}
                    onCancel={() => { if (!mutating) setModal(null); }}
                    onSubmit={handleCreatePurchaseOrder}
                    submitting={mutating}
                />}
            </Modal>
            {editing && (
                <Modal isOpen size="md" title="Редактировать позицию закупа" onClose={() => { if (!mutating) setEditing(null); }}>
                    <PurchaseOrderItemForm
                        key={editing.item.id}
                        item={editing.item}
                        refs={refs}
                        saving={mutating}
                        onSave={saveItem}
                        onCancel={() => setEditing(null)}
                    />
                </Modal>
            )}
            {reworkId !== null && (
                <Modal
                    isOpen
                    size="sm"
                    title="Вернуть закуп на доработку"
                    closeButtonClassName="text-blue-600 hover:text-blue-800"
                    onClose={() => { if (!mutating) setReworkId(null); }}
                >
                    <Box component="form" onSubmit={(event) => { event.preventDefault(); void sendToRework(); }}>
                        <TextField
                            autoFocus fullWidth multiline required minRows={3}
                            label="Причина доработки"
                            value={reworkReason}
                            disabled={mutating}
                            onChange={(event) => setReworkReason(event.target.value)}
                        />
                        <div className="flex justify-end gap-2 mt-4">
                            <Button size="small" variant="outlined" disabled={mutating} onClick={() => setReworkId(null)}>Отмена</Button>
                            <Button type="submit" size="small" variant="contained" disabled={mutating || !reworkReason.trim()}>
                                На доработку
                            </Button>
                        </div>
                    </Box>
                </Modal>
            )}

            {/* DELETE CONFIRM */}
            <ConfirmDialog
                open={deleteState?.type === 'matReqOrder'}
                loading={mutating}
                message="Это действие нельзя отменить."
                title="Удалить заявку на закуп?"
                onConfirm={confirmDelete}
                onCancel={() => setDeleteState(null)}
            />

            <ConfirmDialog
                open={deleteState?.type === 'matReqOrderItem'}
                loading={mutating}
                message="Это действие нельзя отменить."
                title="Удалить позицию из заявки на закуп?"
                onConfirm={confirmDelete}
                onCancel={() => setDeleteState(null)}
            />
        </Paper>
    );
}
