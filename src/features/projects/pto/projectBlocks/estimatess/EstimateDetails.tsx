import { useId, useState } from 'react';
import { History, PlusCircle } from 'lucide-react';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { AuditLogTable } from '@/features/auditLog/AuditLogTable';
import { StyledTooltip } from '@/components/ui/StyledTooltip';
import { useReference } from '@/features/reference/useReference';

import ServicesTable from './estimateItems/ServicesTable';
import EstimateHistory from './estimateItems/EstimateHistory';
import { estimateItemFormMetadata } from './estimateItems/estimateItemFormMetadata';
import MaterialEstimateItemsCreate from './estimateItems/MaterialEstimateItemsCreate';
import ServicesEstimateItemsCreate from './estimateItems/ServicesEstimateItemsCreate';
import type { Estimate } from './estimatesSlice';
import {
    fetchEstimateItems,
    updateEstimateItem,
    type EstimateItem,
} from './estimateItems/estimateItemsSlice';
import { useAppDispatch, useAppSelector } from '@/app/store';
import toast from 'react-hot-toast';
import MaterialsTable from './estimateItems/MaterialsTable';
import { calcRowTotal } from '@/utils/calcRowTotal';
import { TablePagination } from '@/components/ui/TablePagination';
import { useEstimateItemsPagination } from './estimateItems/useEstimateItemsPagination';

interface EstimateDetailsProps {
    blockId: number;
    item: Estimate;
    items: EstimateItem[];
    onDeleteEstimateItemId: (id: number) => void;
}

type TabType = 'materials' | 'services' | 'history';

/****************************************************************************************************************/
export default function EstimateDetails({
    blockId,
    item,
    items,
    onDeleteEstimateItemId,
}: EstimateDetailsProps) {
    const dispatch = useAppDispatch();
    const userId = useAppSelector((state) => state.auth.user?.id);
    const [tab, setTab] = useState<TabType>('materials');
    const [currentRowId, setCurrentRowId] = useState<number>(item.id);
    const [formType, setFormType] = useState<'material' | 'service' | null>(null);
    const [historyItemId, setHistoryItemId] = useState<number | null>(null);
    const historyTitleId = useId();
    const closeHistory = () => setHistoryItemId(null);
    const materialsPage = useEstimateItemsPagination(items, 1);
    const servicesPage = useEstimateItemsPagination(items, 2);

    /** справочники */
    const refs = {
        materials: useReference('materials'),
        materialTypes: useReference('materialTypes'),
        services: useReference('services'),
        serviceTypes: useReference('serviceTypes'),
        unitsOfMeasure: useReference('unitsOfMeasure'),
        currencies: useReference('currencies'),
        blockStages: useReference('blockStages'),
        stageSubsections: useReference('stageSubsections'),
        materialRequestItemTypes: useReference('materialRequestItemTypes'),
    };

    const handleAddMaterial = (rowId: number) => {
        setCurrentRowId(rowId);
        setFormType('material');
    };

    const handleAddService = (rowId: number) => {
        setCurrentRowId(rowId);
        setFormType('service');
    };

    const handleUpdateEstimateItem = async (id: number, data: Partial<EstimateItem>) => {
        try {
            await dispatch(updateEstimateItem({ id, data })).unwrap();
            dispatch(fetchEstimateItems());
            toast.success('Материал обновлен');
        } catch {
            toast.error('Ошибка обновления');
        }
    };

    /*********************************************************************************************************************/
    return (
        <>
            <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50 to-blue-50/50 px-4 py-6">
                <div className="ml-8">
                    {/* Tabs */}
                    <div className="mb-4 flex gap-2 border-b">
                        <button
                            onClick={() => setTab('materials')}
                            className={`px-4 py-2 text-sm font-medium transition-colors ${
                                tab === 'materials'
                                    ? 'text-blue-600 border-b-2 border-blue-600'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            Материалы
                        </button>

                        <button
                            onClick={() => setTab('services')}
                            className={`px-4 py-2 text-sm font-medium transition-colors ${
                                tab === 'services'
                                    ? 'text-blue-600 border-b-2 border-blue-600'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            Услуги
                        </button>

                        {/* <button
                            onClick={() => setTab('history')}
                            className={`px-4 py-2 text-sm font-medium transition-colors ${
                                tab === 'history'
                                    ? 'text-blue-600 border-b-2 border-blue-600'
                                    : 'text-gray-600 hover:text-gray-900'
                            }`}
                        >
                            История изменений
                        </button> */}
                    </div>

                    {/* MATERIALS */}
                    {tab === 'materials' && (
                        <div>
                            <div className="mb-1 flex justify-end">
                                <StyledTooltip title="Добавить материал">
                                    <button
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-600 transition-all duration-200 hover:bg-blue-600 hover:text-white hover:shadow-md active:scale-95"
                                        onClick={() => handleAddMaterial(item.id)}
                                    >
                                        <PlusCircle className="h-6 w-6" />
                                    </button>
                                </StyledTooltip>
                            </div>

                            <MaterialsTable
                                blockId={blockId}
                                items={materialsPage.items}
                                refs={refs}
                                calcRowTotal={calcRowTotal}
                                onDeleteEstimateItemId={onDeleteEstimateItemId}
                                onViewHistory={setHistoryItemId}
                                onUpdateEstimateItem={handleUpdateEstimateItem}
                            />
                            <TablePagination
                                pagination={materialsPage.pagination}
                                onPageChange={materialsPage.onPageChange}
                                onSizeChange={materialsPage.onSizeChange}
                                sizeOptions={[10, 25, 50, 100]}
                                labelRowsPerPage="Материалов на странице:"
                                showFirstButton
                                showLastButton
                            />
                        </div>
                    )}

                    {/* SERVICES */}
                    {tab === 'services' && (
                        <div>
                            <div className="mb-1 flex justify-end">
                                <StyledTooltip title="Добавить услугу">
                                    <button
                                        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-blue-50 text-blue-600 transition-all duration-200 hover:bg-blue-600 hover:text-white hover:shadow-md active:scale-95"
                                        onClick={() => handleAddService(item.id)}
                                    >
                                        <PlusCircle className="h-6 w-6" />
                                    </button>
                                </StyledTooltip>
                            </div>

                            <ServicesTable
                                blockId={blockId}
                                items={servicesPage.items}
                                refs={refs}
                                calcRowTotal={calcRowTotal}
                                onDeleteEstimateItemId={onDeleteEstimateItemId}
                                onViewHistory={setHistoryItemId}
                                onUpdateEstimateItem={handleUpdateEstimateItem}
                            />
                            {servicesPage.pagination.total === 0 && (
                                <div className="py-6 text-sm text-center text-gray-500">Услуги отсутствуют</div>
                            )}
                            <TablePagination
                                pagination={servicesPage.pagination}
                                onPageChange={servicesPage.onPageChange}
                                onSizeChange={servicesPage.onSizeChange}
                                sizeOptions={[10, 25, 50, 100]}
                                labelRowsPerPage="Услуг на странице:"
                                showFirstButton
                                showLastButton
                            />
                        </div>
                    )}

                    {/* HISTORY */}
                    {tab === 'history' && <EstimateHistory />}
                </div>
            </div>
            {formType === 'material' && (
                <MaterialEstimateItemsCreate
                    key={`${userId}:${blockId}:${currentRowId}`}
                    blockId={blockId}
                    isOpen
                    estimateId={currentRowId}
                    refs={refs}
                    onClose={() => setFormType(null)}
                />
            )}
            {formType === 'service' && (
                <ServicesEstimateItemsCreate
                    key={`${userId}:${blockId}:${currentRowId}`}
                    blockId={blockId}
                    isOpen
                    estimateId={currentRowId}
                    refs={refs}
                    onClose={() => setFormType(null)}
                />
            )}
            {historyItemId !== null && (
                <Dialog open onClose={closeHistory} maxWidth="lg" fullWidth aria-labelledby={historyTitleId}>
                    <DialogTitle id={historyTitleId} className="border-b border-gray-200 bg-gray-50">
                        <span className="flex items-center gap-2 text-lg font-semibold text-blue-900">
                            <History className="h-5 w-5" />
                            История изменений позиции сметы
                        </span>
                    </DialogTitle>
                    <DialogContent dividers>
                        <AuditLogTable
                            entity_type="material_estimate_item"
                            entity_id={historyItemId}
                            formMetadata={estimateItemFormMetadata}
                        />
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={closeHistory}>Закрыть</Button>
                    </DialogActions>
                </Dialog>
            )}
        </>
    );
}
