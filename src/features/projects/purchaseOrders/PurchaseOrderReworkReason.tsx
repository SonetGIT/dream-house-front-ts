import { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import { apiRequest } from '@/utils/apiRequest';

interface HistoryEntry {
    action?: string;
    operation?: string;
    event_type?: string;
    reason?: string | null;
    comment?: string | null;
    new_values?: { reason?: string | null; rework_reason?: string | null } | null;
    created_at?: string;
}

export default function PurchaseOrderReworkReason({ orderId, knownReason }: {
    orderId: number;
    knownReason?: string | null;
}) {
    const [historyReason, setHistoryReason] = useState<string | null>(null);

    useEffect(() => {
        if (knownReason) return;
        let active = true;
        apiRequest<HistoryEntry[]>(`/purchaseOrders/${orderId}/history`, 'GET')
            .then(({ data }) => {
                if (!active || !Array.isArray(data)) return;
                const events = data.filter((entry) => {
                    const action = entry.action ?? entry.operation ?? entry.event_type;
                    return action === 'rework' || action === 'purchase_order_rework';
                });
                events.sort((left, right) => (right.created_at ?? '').localeCompare(left.created_at ?? ''));
                const latest = events[0];
                setHistoryReason(latest?.reason || latest?.new_values?.rework_reason
                    || latest?.new_values?.reason || latest?.comment || null);
            })
            .catch(() => { if (active) setHistoryReason(null); });
        return () => { active = false; };
    }, [orderId, knownReason]);

    const reason = knownReason || historyReason;
    return reason ? (
        <Alert severity="warning" sx={{ mb: 2, overflowWrap: 'anywhere' }}>
            <strong>Причина доработки:</strong>{' '}{reason}
        </Alert>
    ) : null;
}
