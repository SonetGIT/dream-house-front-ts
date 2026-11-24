import { apiRequest } from '@/utils/apiRequest';
import type { MaterialWriteOff } from './materialWriteOffs/materialWriteOffSlice';
import type { MbpWriteOff } from './mbpWriteOffs/mbpWriteOffSlice';
import type { ProcessingWriteOff } from './materialProcessingWriteOffs/processingWriteOffSlice';

const endpoints = {
    material_write_off: '/materialWriteOffs',
    mbp_write_off: '/mbpWriteOffs',
    processing_write_off: '/materialProcessingWriteOffs',
};

type WriteOffByType = {
    material_write_off: MaterialWriteOff;
    mbp_write_off: MbpWriteOff;
    processing_write_off: ProcessingWriteOff;
};

export type WriteOffType = keyof WriteOffByType;

export function isWriteOffType(type: string): type is WriteOffType {
    return Object.hasOwn(endpoints, type);
}

export async function fetchWriteOffDetail<T extends WriteOffType>(
    type: T,
    id: number,
): Promise<WriteOffByType[T]> {
    type WriteOff = WriteOffByType[T];
    const { data } = await apiRequest<WriteOff | { item?: WriteOff; data?: WriteOff }>(
        `${endpoints[type]}/getById/${id}`,
        'GET',
    );
    const item = data && ('id' in data ? data : data.item ?? data.data);
    if (!item || Number(item.id) !== id) throw new Error('Списание не найдено');
    return item;
}
