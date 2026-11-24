import { apiRequest } from '@/utils/apiRequest';
import { fetchWriteOffDetail, isWriteOffType } from '@/features/projects/warehouses/writeOffDetails';
import type { Notification } from './notificationSlice';

const blockRoutes: Readonly<Record<string, string>> = {
    material_request: 'materialRequests',
    materialRequest: 'materialRequests',
    purchase_order: 'purchaseOrders',
    purchaseOrder: 'purchaseOrders',
    work_performed: 'workPerformed',
    workPerformed: 'workPerformed',
};

type RouteParams = NonNullable<Notification['route_params']>;

function positiveId(value: unknown): number | undefined {
    if (typeof value !== 'number' && typeof value !== 'string') return undefined;
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function getBlockRoute(type: string) {
    return Object.hasOwn(blockRoutes, type) ? blockRoutes[type] : undefined;
}

function getProjectId(params?: RouteParams | null) {
    return positiveId(params?.project_id) ?? positiveId(params?.projectId);
}

export function canOpenNotification(notification: Notification): boolean {
    if (!positiveId(notification.entity_id)) return false;
    const type = notification.entity_type ?? '';
    return type === 'task' || Boolean(getBlockRoute(type)) || isWriteOffType(type)
        || (type === 'payment' && Boolean(getProjectId(notification.route_params)));
}

function buildRoute(type: string, id: number, params?: RouteParams | null): string | null {
    const projectId = getProjectId(params);
    if (!projectId) return null;

    const query = new URLSearchParams({ focus: String(id) });
    if (isWriteOffType(type)) {
        query.set('writeOff', type);
        return `/projects/${projectId}/warehouses?${query}`;
    }
    if (type === 'task' || type === 'payment') {
        const section = type === 'task' ? 'tasks' : 'payments';
        return `/projects/${projectId}/${section}?${query}`;
    }
    const section = getBlockRoute(type);
    const blockId = positiveId(params?.prjBlockId) ?? positiveId(params?.prj_block_id)
        ?? positiveId(params?.block_id) ?? positiveId(params?.blockId);
    return section && blockId
        ? `/projects/${projectId}/prjBlocks/${blockId}/${section}?${query}`
        : null;
}

async function fetchEntityRouteParams(type: string, id: number): Promise<RouteParams | undefined> {
    if (isWriteOffType(type)) return fetchWriteOffDetail(type, id);

    const resource = type === 'task' ? 'tasks' : getBlockRoute(type);
    if (!resource) return undefined;

    const { data } = await apiRequest<RouteParams & { item?: RouteParams; data?: RouteParams }>(
        `/${resource}/getById/${id}`,
        'GET',
    );
    return data?.item ?? data?.data ?? data;
}

export async function resolveNotificationRoute(notification: Notification): Promise<string | null> {
    const type = notification.entity_type ?? '';
    const id = positiveId(notification.entity_id);
    if (!id || !canOpenNotification(notification)) return null;

    const directRoute = buildRoute(type, id, notification.route_params);
    if (directRoute) return directRoute;

    const params = await fetchEntityRouteParams(type, id);
    return buildRoute(type, id, { ...notification.route_params, ...params });
}
