import { useEffect, useState } from 'react';
import { searchEstimates } from '../pto/projectBlocks/estimatess/estimatesSlice';

const pageSize = 100;

interface EstimateOption {
    id: number;
    name: string;
}

interface EstimateOptionsResult {
    blockId: number;
    options: EstimateOption[];
    error: string;
}

export function useReportEstimateOptions(blockId: number) {
    const [result, setResult] = useState<EstimateOptionsResult | null>(null);

    useEffect(() => {
        if (!blockId) return;
        let active = true;

        async function loadOptions() {
            const options: EstimateOption[] = [];
            try {
                let page = 1;
                let hasNext: boolean;
                do {
                    const { data, pagination } = await searchEstimates({
                        block_id: blockId,
                        page,
                        size: pageSize,
                    });
                    if (!active) return;
                    for (const estimate of data) {
                        if (Number(estimate.block_id) === blockId && !estimate.deleted) {
                            options.push({ id: Number(estimate.id), name: estimate.name });
                        }
                    }
                    hasNext = pagination?.hasNext ?? Boolean(pagination && page < pagination.pages);
                    page += 1;
                } while (hasNext);
                setResult({ blockId, options, error: '' });
            } catch {
                if (active) {
                    setResult({ blockId, options: [], error: 'Не удалось загрузить сметы блока' });
                }
            }
        }

        void loadOptions();
        return () => {
            active = false;
        };
    }, [blockId]);

    const current = result?.blockId === blockId ? result : null;
    return {
        options: current?.options ?? [],
        loading: Boolean(blockId && !current),
        error: current?.error ?? '',
        empty: Boolean(current && !current.error && current.options.length === 0),
    };
}
