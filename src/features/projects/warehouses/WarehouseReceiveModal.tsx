import Modal from '@/components/ui/Modal';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import type { Warehouse } from './warehousesSlice';
import type {
    PurchaseOrderItem,
    ReceivePurchaseOrderItemPayload,
} from '../purchaseOrderItems/purchaseOrderItemsSlice';
import PurchaseOrderItemsReceiveTable from './PurchaseOrderItemsReceiveTable';

interface WarehouseReceiveModalProps {
    warehouse: Warehouse | null;
    items: PurchaseOrderItem[];
    refs: Record<string, ReferenceResult>;
    loading: boolean;
    error?: string;
    onClose: () => void;
    onSubmit: (items: ReceivePurchaseOrderItemPayload[]) => void;
}

// Прием товара
/**********************************************************************************************************************/
export default function WarehouseReceiveModal({
    warehouse,
    items,
    refs,
    loading,
    error,
    onClose,
    onSubmit,
}: WarehouseReceiveModalProps) {
    return (
        <Modal
            size="full"
            isOpen={Boolean(warehouse)}
            onClose={onClose}
            title="Материалы для приёмки"
        >
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <PurchaseOrderItemsReceiveTable
                items={items}
                refs={refs}
                loading={loading}
                onCancel={onClose}
                onSubmit={onSubmit}
            />}
        </Modal>
    );
}
