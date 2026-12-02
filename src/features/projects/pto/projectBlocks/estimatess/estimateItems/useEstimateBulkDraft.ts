import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useAppSelector } from '@/app/store';
import { readEstimateBulkDraft, type EstimateBulkKind } from './estimateBulkDraft';
import type { EstimateItemFormData } from './estimateItemsSlice';

export function useEstimateBulkDraft(
    kind: EstimateBulkKind, blockId: number, estimateId: number, createRow: () => EstimateItemFormData,
) {
    const userId = useAppSelector((state) => state.auth.user?.id);
    const key = userId ? `dreamhouse.estimate-bulk.v1:${userId}:${blockId}:${estimateId}:${kind}` : null;
    const [rows, setRows] = useState(() => {
        try {
            if (key) {
                const restored = readEstimateBulkDraft(localStorage.getItem(key), estimateId, kind);
                if (restored) return restored;
            }
        } catch {
            // The form remains usable when browser storage is unavailable.
        }
        return [createRow()];
    });
    const initialRows = useRef(rows);
    const storageErrorShown = useRef(false);

    useEffect(() => {
        if (!key || rows === initialRows.current) return;
        try {
            localStorage.setItem(key, JSON.stringify(rows));
        } catch {
            if (!storageErrorShown.current) {
                storageErrorShown.current = true;
                toast.error('Не удалось сохранить черновик в браузере. Оставьте форму открытой до сохранения сметы.');
            }
        }
    }, [key, rows]);

    const clearDraft = () => {
        try {
            if (key) localStorage.removeItem(key);
        } catch {
            toast.error('Не удалось очистить черновик в браузере');
        }
    };

    return { rows, setRows, clearDraft };
}
