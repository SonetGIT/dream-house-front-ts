import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { StyledTooltip } from '@/components/ui/StyledTooltip';
import { fetchPurchaseOrderPayments } from './purchaseOrdersSlice';

export default function PurchaseOrderDraftDelete({ orderId, disabled, onDelete }: {
    orderId: number;
    disabled: boolean;
    onDelete: (id: number) => void;
}) {
    const [allowed, setAllowed] = useState(false);

    useEffect(() => {
        let active = true;
        fetchPurchaseOrderPayments(orderId)
            .then((payments) => { if (active) setAllowed(payments.length === 0); })
            .catch(() => { if (active) setAllowed(false); });
        return () => { active = false; };
    }, [orderId]);

    if (!allowed) return null;
    return (
        <StyledTooltip title="Удалить закуп">
            <span>
                <button
                    type="button"
                    aria-label="Удалить закуп"
                    disabled={disabled}
                    onClick={(event) => { event.stopPropagation(); onDelete(orderId); }}
                    className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                >
                    <Trash2 className="w-3.5 h-3.5" />
                </button>
            </span>
        </StyledTooltip>
    );
}
