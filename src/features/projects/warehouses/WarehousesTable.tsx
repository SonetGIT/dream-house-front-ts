import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { useAppDispatch, useAppSelector } from '@/app/store';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import { useReference } from '@/features/reference/useReference';
import { listPurchaseOrders, type PurchaseOrder } from '../purchaseOrders/purchaseOrdersSlice';
import { canReceivePurchaseOrderItem } from '../purchaseOrders/purchaseOrderActions';

import { getWarehouses, type Warehouse } from './warehousesSlice';
import WarehouseRow, { type WarehouseTabType } from './WarehouseRow';
import WarehouseReceiveModal from './WarehouseReceiveModal';
import MaterialWriteOffAvrModal from './materialWriteOffs/MaterialWriteOffAvrModal';

import {
    receivePurchaseOrderItems,
    type ReceivePurchaseOrderItemPayload,
} from '../purchaseOrderItems/purchaseOrderItemsSlice';
import { fetchWarehouseItems } from '../warehouseStocks/warehouseStocksSlice';
import { fetchMaterialMovements } from './materialMovements/materialMovementsSlice';
import {
    createMaterialWriteOff,
    fetchMaterialWriteOffs,
} from './materialWriteOffs/materialWriteOffSlice';
import { fetchWorkPerformed } from '../pto/workPerformed/workPerformedSlice';
import MbpWriteOffModal from './mbpWriteOffs/MbpWriteOffModal';
import { createMbpWriteOff, fetchMbpWriteOffs } from './mbpWriteOffs/mbpWriteOffSlice';
import {
    createProcessingWriteOff,
    fetchProcessingWriteOffs,
} from './materialProcessingWriteOffs/processingWriteOffSlice';
import ProcessingWriteOffModal from './materialProcessingWriteOffs/ProcessingWriteOffModal';
import WarehouseTransferModal from './warehouseTransfers/WarehouseTransfersModal';
import {
    createWarehouseTransfer,
    fetchWarehouseTransfers,
} from './warehouseTransfers/warehouseTransfersSlice';

interface WarehousesTablePropsType {
    projectId: number;
    data: Warehouse[];
    refs: Record<string, ReferenceResult>;
    onEdit: (warehouse: Warehouse) => void;
}

/**********************************************************************************************************************/
export default function WarehousesTable({
    projectId,
    data,
    refs,
    onEdit,
}: WarehousesTablePropsType) {
    const dispatch = useAppDispatch();

    const { lookup: lookupItemStatus, data: receiptStatuses, error: receiptStatusesError } = useReference('purchaseOrderItemStatuses');

    const { allWarehouses, loading } = useAppSelector((state) => state.warehouses);
    useEffect(() => {
        if (allWarehouses.length === 0 && !loading) {
            dispatch(getWarehouses());
        }
    }, [dispatch, allWarehouses.length, loading]);

    const { list: warehouseStockItems } = useAppSelector((state) => state.warehouseStocks);
    const { data: workPerformedData } = useAppSelector((state) => state.workPerformed);
    const { submitting: writeOffSubmitting } = useAppSelector((state) => state.materialWriteOff);
    const { submitting: mbpWriteOffSubmitting } = useAppSelector((state) => state.mbpWriteOff);
    const { submitting: processingWriteOffSubmitting } = useAppSelector(
        (state) => state.processingWriteOff,
    );
    const { submitting: warehouseTransfersSubmitting } = useAppSelector(
        (state) => state.warehouseTransfers,
    );

    const [openRows, setOpenRows] = useState<Record<number, boolean>>({});
    const [tabs, setTabs] = useState<Record<number, WarehouseTabType>>({});
    const [receiveWarehouse, setReceiveWarehouse] = useState<Warehouse | null>(null);
    const [receivingOrders, setReceivingOrders] = useState<PurchaseOrder[] | null>(null);
    const [receiveError, setReceiveError] = useState('');
    const [receiving, setReceiving] = useState(false);
    const receiveLock = useRef(false);
    const [writeOffAvrWarehouse, setWriteOffAvrWarehouse] = useState<Warehouse | null>(null);
    const [writeOffMbpWarehouse, setWriteOffMbpWarehouse] = useState<Warehouse | null>(null);
    const [writeOffProcWarehouse, setWriteOffProcWarehouse] = useState<Warehouse | null>(null);
    const [warehouseTransfers, setWarehouseTransfers] = useState<Warehouse | null>(null);

    useEffect(() => {
        if (!receiveWarehouse) return;
        let active = true;
        listPurchaseOrders({ project_id: projectId, statuses: [9, 3] })
            .then((orders) => { if (active) setReceivingOrders(orders); })
            .catch((reason: unknown) => { if (active) setReceiveError(reason instanceof Error ? reason.message : 'Не удалось загрузить закупы'); });
        return () => { active = false; };
    }, [projectId, receiveWarehouse]);

    const receivablePurchaseOrderItems = useMemo(() => (receivingOrders ?? [])
        .filter((order) => Number(order.project_id) === Number(projectId))
        .flatMap((order) => (order.items ?? []).filter((item) =>
            canReceivePurchaseOrderItem(order, item, lookupItemStatus(item.status)))),
    [receivingOrders, projectId, lookupItemStatus]);

    //select наименование материалов
    const warehouseStockOptions = useMemo(() => {
        return (warehouseStockItems ?? []).map((item: any) => ({
            material_id: item.material_id,
            unit_of_measure: item.unit_of_measure ?? null,
            quantity: Number(item.quantity || 0),
        }));
    }, [warehouseStockItems]);

    // select - наименование актов выполненных работ
    const workPerformedOptions = useMemo(() => {
        return (workPerformedData ?? []).map((item) => ({
            id: item.id,
            number: item.number,
            performed_person_name: item.performed_person_name,
            created_at: item.created_at,
            items:
                item.items?.map((workItem: any) => ({
                    id: workItem.id,
                    service_id: workItem.service_id ?? null,
                    service_type: workItem.service_type ?? null,
                    stage_id: workItem.stage_id ?? null,
                    subsection_id: workItem.subsection_id ?? null,
                    quantity: Number(workItem.quantity || 0),
                })) ?? [],
        }));
    }, [workPerformedData]);

    const toggleRow = (warehouseId: number) => {
        const isOpening = !openRows[warehouseId];

        setOpenRows((prev) => ({
            ...prev,
            [warehouseId]: isOpening,
        }));

        if (isOpening) {
            fetchWarehouseStocks(warehouseId, 1, 10);
        }
    };

    //fetch - Материалы на складе
    const fetchWarehouseStocks = (warehouseId: number, page = 1, size = 10) => {
        dispatch(
            fetchWarehouseItems({
                warehouse_id: warehouseId,
                page,
                size,
            }),
        );
    };
    //fetch - Движение материалов
    const fetchWarehouseMovements = (warehouseId: number, page = 1, size = 10) => {
        dispatch(
            fetchMaterialMovements({
                warehouse_id: warehouseId,
                page,
                size,
            }),
        );
    };

    //fetch - Списание по АВР
    const fetchWarehouseWriteOffAvr = (warehouseId: number, page = 1, size = 10) => {
        dispatch(
            fetchMaterialWriteOffs({
                warehouse_id: warehouseId,
                page,
                size,
            }),
        );
    };

    //fetch - Списание МБП
    const fetchWarehouseWriteOffMbp = (warehouseId: number, page = 1, size = 10) => {
        dispatch(
            fetchMbpWriteOffs({
                warehouse_id: warehouseId,
                page,
                size,
            }),
        );
    };

    //fetch - Переработка
    const fetchWarehouseWriteOffprocess = (warehouseId: number, page = 1, size = 10) => {
        dispatch(
            fetchProcessingWriteOffs({
                warehouse_id: warehouseId,
                page,
                size,
            }),
        );
    };

    //fetch - Накладные
    const fetchWarehouseWarehouseTransfers = (warehouseId: number, page = 1, size = 10) => {
        dispatch(
            fetchWarehouseTransfers({
                warehouse_id: warehouseId,
                page,
                size,
            }),
        );
    };

    const setWarehouseTab = (warehouseId: number, tab: WarehouseTabType) => {
        setTabs((prev) => ({ ...prev, [warehouseId]: tab }));

        // Загружаем данные ТОЛЬКО для выбранного таба (ленивая загрузка)
        switch (tab) {
            case 'materials':
                fetchWarehouseStocks(warehouseId, 1, 10);
                break;
            case 'movements':
                fetchWarehouseMovements(warehouseId, 1, 10);
                break;
            case 'writeOffAvr':
                fetchWarehouseWriteOffAvr(warehouseId, 1, 10);
                break;
            case 'writeOffMbp':
                fetchWarehouseWriteOffMbp(warehouseId, 1, 10);
                break;
            case 'writeOffprocess':
                fetchWarehouseWriteOffprocess(warehouseId, 1, 10);
                break;
            case 'warehouseTransfers':
                fetchWarehouseWarehouseTransfers(warehouseId, 1, 10);
                break;
        }
    };
    //Прием
    const handleOpenReceive = (warehouse: Warehouse) => {
        setReceivingOrders(null);
        setReceiveError('');
        setReceiveWarehouse(warehouse);
    };
    const handleCloseReceive = () => {
        setReceiveWarehouse(null);
    };
    const handleReceiveItems = async (items: ReceivePurchaseOrderItemPayload[]) => {
        if (!receiveWarehouse || receiveLock.current) return;

        if (!items.length) {
            toast.error('Выберите товары для приёмки');
            return;
        }

        const warehouseId = receiveWarehouse.id;
        receiveLock.current = true;
        setReceiving(true);
        try {
            const result = await dispatch(
                receivePurchaseOrderItems({
                    warehouse_id: warehouseId,
                    items,
                }),
            ).unwrap();

            toast.success(result.message || 'Товары успешно приняты на склад');
            handleCloseReceive();

            setTabs((prev) => ({
                ...prev,
                [warehouseId]: 'materials',
                // [warehouseId]: 'movements',
            }));

            // Обновление материалов на складе
            void dispatch(
                fetchWarehouseItems({
                    warehouse_id: warehouseId,
                    page: 1,
                    size: 10,
                }),
            );

            // Обновление - движение материалов
            void dispatch(
                fetchMaterialMovements({
                    warehouse_id: warehouseId,
                    page: 1,
                    size: 10,
                }),
            );
        } catch (e) {
            toast.error(typeof e === 'string' ? e : e instanceof Error ? e.message : 'Ошибка при приёмке товара');
        } finally {
            receiveLock.current = false;
            setReceiving(false);
        }
    };

    //Списание по АВР
    const handleOpenWriteOffAvr = async (warehouse: Warehouse) => {
        setWriteOffAvrWarehouse(warehouse);
        fetchWarehouseStocks(warehouse.id, 1, 100);

        if (!projectId) {
            toast.error('Не удалось определить projectId');
            return;
        }

        try {
            await dispatch(
                fetchWorkPerformed({
                    project_id: projectId,
                    page: 1,
                    size: 100,
                }),
            ).unwrap();
        } catch (e) {
            console.error(e);
            toast.error('Не удалось загрузить АВР');
        }
    };
    const handleCloseWriteOffAvr = () => {
        setWriteOffAvrWarehouse(null);
    };
    const handleCreateWriteOffAvr = async (payload: any) => {
        if (!writeOffAvrWarehouse) return;

        try {
            await dispatch(createMaterialWriteOff(payload)).unwrap();

            toast.success('Списание по АВР создано');
            handleCloseWriteOffAvr();

            setTabs((prev) => ({
                ...prev,
                [writeOffAvrWarehouse.id]: 'writeOffAvr',
            }));

            await dispatch(
                fetchMaterialWriteOffs({
                    warehouse_id: writeOffAvrWarehouse.id,
                    page: 1,
                    size: 10,
                }),
            ).unwrap();
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message || 'Ошибка при создании списания по АВР');
        }
    };

    //Списание МБП
    const handleOpenWriteOffMbp = async (warehouse: Warehouse) => {
        setWriteOffMbpWarehouse(warehouse);
        fetchWarehouseStocks(warehouse.id, 1, 100);

        if (!projectId) {
            toast.error('Не удалось определить projectId');
            return;
        }
    };
    const handleCloseWriteOffMbp = () => {
        setWriteOffMbpWarehouse(null);
    };
    const handleCreateWriteOffMbp = async (payload: any) => {
        if (!writeOffMbpWarehouse) return;

        try {
            await dispatch(createMbpWriteOff(payload)).unwrap();

            toast.success('Списание МБП создано');
            handleCloseWriteOffMbp();

            setTabs((prev) => ({
                ...prev,
                [writeOffMbpWarehouse.id]: 'writeOffMbp',
            }));

            await dispatch(
                fetchMbpWriteOffs({
                    warehouse_id: writeOffMbpWarehouse.id,
                    page: 1,
                    size: 10,
                }),
            ).unwrap();
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message || 'Ошибка создания списания по МБП');
        }
    };

    // Переработка
    const handleOpenWriteOffProcessing = async (warehouse: Warehouse) => {
        setWriteOffProcWarehouse(warehouse);
        fetchWarehouseStocks(warehouse.id, 1, 100);

        if (!projectId) {
            toast.error('Не удалось определить projectId');
            return;
        }
    };
    const handleCloseWriteOffProcessing = () => {
        setWriteOffProcWarehouse(null);
    };
    const handleCreateWriteOffProcessing = async (payload: any) => {
        if (!writeOffProcWarehouse) return;

        try {
            await dispatch(createProcessingWriteOff(payload)).unwrap();

            toast.success('Списание по переработке создано');
            handleCloseWriteOffProcessing();

            setTabs((prev) => ({
                ...prev,
                [writeOffProcWarehouse.id]: 'writeOffprocess',
            }));

            await dispatch(
                fetchProcessingWriteOffs({
                    warehouse_id: writeOffProcWarehouse.id,
                    page: 1,
                    size: 10,
                }),
            ).unwrap();
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message || 'Ошибка создания списания по переработке');
        }
    };

    // Перемещение
    const handleOpenWarehouseTransfers = async (warehouse: Warehouse) => {
        setWarehouseTransfers(warehouse);
        fetchWarehouseStocks(warehouse.id, 1, 100);

        if (!projectId) {
            toast.error('Не удалось определить projectId');
            return;
        }
    };
    const handleCloseWarehouseTransfers = () => {
        setWarehouseTransfers(null);
    };
    const handleCreateWarehouseTransfers = async (payload: any) => {
        if (!warehouseTransfers) return;

        try {
            await dispatch(createWarehouseTransfer(payload)).unwrap();

            toast.success('Накладная по перемещении создано');
            handleCloseWarehouseTransfers();

            setTabs((prev) => ({
                ...prev,
                [warehouseTransfers.id]: 'warehouseTransfers',
            }));

            await dispatch(
                fetchWarehouseTransfers({
                    warehouse_id: warehouseTransfers.id,
                    page: 1,
                    size: 10,
                }),
            ).unwrap();
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message || 'Ошибка при создании накладной на перемещение');
        }
    };

    /**************************************************************************************************************************************/
    return (
        <div className="space-y-4">
            <div className="overflow-hidden bg-white border rounded-lg">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="sticky top-0 z-10 bg-gray-50">
                            <tr className="border-b">
                                <th className="w-12 px-4 py-3 text-left bg-blue-50"></th>
                                <th className="px-4 py-3 text-left bg-blue-50">
                                    <div className="text-xs font-semibold text-blue-700 uppercase">
                                        Название склада
                                    </div>
                                </th>
                                <th className="px-4 py-3 text-center border-l bg-blue-50">
                                    <div className="text-xs font-semibold text-blue-700 uppercase">
                                        Код
                                    </div>
                                </th>
                                <th className="px-4 py-3 text-center border-l bg-blue-50">
                                    <div className="text-xs font-semibold text-blue-700 uppercase">
                                        Адрес
                                    </div>
                                </th>
                                <th className="px-4 py-3 text-center border-l bg-blue-50">
                                    <div className="text-xs font-semibold text-blue-700 uppercase">
                                        Кладовщик
                                    </div>
                                </th>
                                <th className="px-4 py-3 text-center border-l bg-blue-50">
                                    <div className="text-xs font-semibold text-left text-blue-700 uppercase">
                                        Телефон
                                    </div>
                                </th>
                                <th className="px-4 py-3 text-center border-l bg-blue-50">
                                    <div className="text-xs font-semibold uppercase text-violet-700">
                                        Кол-во позиций
                                    </div>
                                </th>
                                <th className="w-24 px-4 py-3 text-center border-l bg-gray-50">
                                    <div className="text-xs text-gray-600 uppercase">Действия</div>
                                </th>
                            </tr>
                        </thead>
                        {/* ДАННЫЕ СКЛАДА */}
                        <tbody>
                            {data?.map((warehouse) => (
                                <WarehouseRow
                                    key={warehouse.id}
                                    warehouse={warehouse}
                                    refs={refs}
                                    isOpen={Boolean(openRows[warehouse.id])}
                                    activeTab={tabs[warehouse.id] ?? 'materials'}
                                    onToggle={() => toggleRow(warehouse.id)}
                                    onTabChange={(tab) => setWarehouseTab(warehouse.id, tab)}
                                    onEdit={onEdit}
                                    onOpenReceive={handleOpenReceive}
                                    onOpenWriteOffAvr={handleOpenWriteOffAvr}
                                    onOpenWriteOffMbp={handleOpenWriteOffMbp}
                                    onOpenWriteOffProcessing={handleOpenWriteOffProcessing}
                                    onOpenTransfer={handleOpenWarehouseTransfers}
                                />
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            <WarehouseReceiveModal
                warehouse={receiveWarehouse}
                items={receivablePurchaseOrderItems}
                refs={refs}
                loading={receiving || receivingOrders === null || !receiptStatuses}
                error={receiveError || receiptStatusesError || undefined}
                onClose={() => { if (!receiving) handleCloseReceive(); }}
                onSubmit={handleReceiveItems}
            />

            <MaterialWriteOffAvrModal
                open={Boolean(writeOffAvrWarehouse)}
                warehouseId={writeOffAvrWarehouse?.id ?? 0}
                warehouseName={writeOffAvrWarehouse?.name}
                refs={refs}
                workPerformedOptions={workPerformedOptions}
                warehouseStocks={warehouseStockOptions}
                submitting={writeOffSubmitting}
                onClose={handleCloseWriteOffAvr}
                onSubmit={handleCreateWriteOffAvr}
            />
            <MbpWriteOffModal
                open={Boolean(writeOffMbpWarehouse)}
                warehouseId={writeOffMbpWarehouse?.id ?? 0}
                warehouseName={writeOffMbpWarehouse?.name}
                refs={refs}
                warehouseStocks={warehouseStockOptions}
                submitting={mbpWriteOffSubmitting}
                onClose={handleCloseWriteOffMbp}
                onSubmit={handleCreateWriteOffMbp}
            />
            <ProcessingWriteOffModal
                open={Boolean(writeOffProcWarehouse)}
                warehouseId={writeOffProcWarehouse?.id ?? 0}
                warehouseName={writeOffProcWarehouse?.name}
                warehouseStocks={warehouseStockOptions}
                refs={refs}
                submitting={processingWriteOffSubmitting}
                onClose={handleCloseWriteOffProcessing}
                onSubmit={handleCreateWriteOffProcessing}
            />
            <WarehouseTransferModal
                open={Boolean(warehouseTransfers)}
                fromWarehouseId={warehouseTransfers?.id ?? 0}
                fromWarehouseName={warehouseTransfers?.name}
                warehouseStocks={warehouseStockOptions}
                availableWarehouses={allWarehouses}
                refs={refs}
                submitting={warehouseTransfersSubmitting}
                onClose={handleCloseWarehouseTransfers}
                onSubmit={handleCreateWarehouseTransfers}
            />
        </div>
    );
}
