import { useEffect, useMemo } from 'react';
import { useAppDispatch, useAppSelector } from '@/app/store';
import { fetchEnum } from './referenceSlice';
import type { EnumItem } from './referenceService';
import { getToken } from '../auth/getToken';

//НОВОЕ: вспомогательная функция вне хука
export function createLookup(items?: EnumItem[]) {
    const map = new Map<string, string>();

    items?.forEach((item) => {
        map.set(String(item.id), String(item.name ?? `#${item.id}`));
    });

    return (id: string | number | null | undefined) => {
        const key = String(id ?? '').trim();
        if (key === '' || /^(null|undefined)$/i.test(key)) return '—';
        return map.get(key) ?? `#${key}`;
    };
}

// хук — возвращает и данные, и lookup
export function useReference(enumName: string) {
    const dispatch = useAppDispatch();
    // const reduxToken = useAppSelector((s) => s.auth.token);
    // const token = reduxToken ?? getToken();

    const token = getToken();
    const data = useAppSelector((state) => state.reference.data[enumName]);
    const loading = useAppSelector((state) => state.reference.loading[enumName] ?? false);
    const error = useAppSelector((state) => state.reference.error[enumName] ?? null);

    useEffect(() => {
        if (!token) return;

        if (!data && !loading && !error) {
            dispatch(fetchEnum(enumName));
        }
    }, [token, data, loading, error, enumName, dispatch]);
    const lookup = useMemo(() => createLookup(data), [data]);

    return { data, loading, error, lookup };
}
