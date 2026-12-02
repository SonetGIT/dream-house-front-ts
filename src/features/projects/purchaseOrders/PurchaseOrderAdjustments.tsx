import { useEffect, useState } from 'react';
import { Alert, Button, CircularProgress, TextField } from '@mui/material';
import toast from 'react-hot-toast';
import Modal from '@/components/ui/Modal';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { ApprovalStagesCell, ApprovalStagesHeader } from '@/components/ui/ApprovalStages';
import { apiRequest } from '@/utils/apiRequest';
import { formatDateTime } from '@/utils/formatDateTime';
import { useAsyncActionLock } from '@/utils/useAsyncActionLock';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import type { User } from '@/features/users/userSlice';
import type { PurchaseOrder } from './purchaseOrdersSlice';
import PurchaseAdjustmentForm from './PurchaseAdjustmentForm';
import {
    adjustmentActions, adjustmentSignature, adjustmentStages, adjustmentStatus,
    canManagePurchaseAdjustments, loadAdjustmentReferences, loadPurchaseAdjustments,
    nextAdjustmentSignature, type AdjustmentInput, type PurchaseAdjustment,
} from './purchaseAdjustments';

interface Props {
    order: PurchaseOrder;
    user?: User | null;
    refs: Record<string, ReferenceResult>;
    disabled: boolean;
    onOrderChanged: (warehouseId?: number) => void;
}

type Dialog = { kind: 'create' } | { kind: 'edit' | 'delete' | 'rework'; id: number };

export default function PurchaseOrderAdjustments({ order, user, refs, disabled, onOrderChanged }: Props) {
    const [data, setData] = useState<{
        documents: PurchaseAdjustment[];
        types: Awaited<ReturnType<typeof loadAdjustmentReferences>>;
        statuses: Awaited<ReturnType<typeof loadAdjustmentReferences>>;
    } | null>(null);
    const [error, setError] = useState('');
    const [version, setVersion] = useState(0);
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const [reason, setReason] = useState('');
    const { pending: saving, run, isLocked } = useAsyncActionLock();
    const owner = canManagePurchaseAdjustments(order, user);
    const busy = disabled || saving || !data;

    useEffect(() => {
        let active = true;
        Promise.all([loadPurchaseAdjustments(order.id), loadAdjustmentReferences('types'), loadAdjustmentReferences('statuses')])
            .then(([documents, types, statuses]) => { if (active) setData({ documents, types, statuses }); })
            .catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Не удалось загрузить документы'); });
        return () => { active = false; };
    }, [order.id, version]);

    const refresh = () => {
        setData(null);
        setError('');
        setVersion((current) => current + 1);
    };

    const mutate = async (
        endpoint: string, method: 'POST' | 'PUT' | 'DELETE', body: unknown, success: string, finalDocument?: PurchaseAdjustment,
    ) => {
        if (disabled || !data) return;
        await run(async () => {
            try {
                const result = await apiRequest<unknown>(endpoint, method, body);
                toast.success(result.message || success);
                setDialog(null);
                refresh();
                if (finalDocument) onOrderChanged(Number(finalDocument.warehouse_id) || undefined);
            } catch (failure) {
                toast.error(failure instanceof Error ? failure.message : 'Не удалось выполнить действие');
            }
        });
    };

    const selected = dialog && 'id' in dialog
        ? data?.documents.find((document) => Number(document.id) === dialog.id) : undefined;
    const selectedActions = selected && data ? adjustmentActions(selected, data.statuses, owner, user) : undefined;
    const close = () => { if (!isLocked()) setDialog(null); };

    const save = (input: AdjustmentInput) => {
        if (dialog?.kind === 'create' && owner) {
            void mutate('/purchaseAdjustments/create', 'POST', input, 'Документ создан');
        } else if (dialog?.kind === 'edit' && selected && selectedActions?.edit) {
            void mutate(`/purchaseAdjustments/${selected.id}`, 'PUT', input, 'Документ сохранён');
        }
    };

    return (
        <section className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-blue-600 px-4 py-2">
                <h3 className="text-sm font-medium text-blue-600">Возврат и отмена позиций</h3>
                {owner && (
                    <Button size="small" variant="outlined" disabled={busy || Boolean(error)} onClick={() => setDialog({ kind: 'create' })}>
                        Создать документ
                    </Button>
                )}
            </div>
            {error ? (
                <Alert severity="error" action={<Button color="inherit" onClick={refresh}>Повторить</Button>}>{error}</Alert>
            ) : !data ? (
                <div className="p-3 text-center"><CircularProgress size={22} /></div>
            ) : data.documents.length === 0 ? (
                <p className="px-4 py-3 text-sm text-gray-500">Документов пока нет</p>
            ) : (
                <div className="space-y-3 py-3">
                    {data.documents.map((document) => {
                        const actions = adjustmentActions(document, data.statuses, owner, user);
                        const stage = nextAdjustmentSignature(document, data.statuses);
                        const status = adjustmentStatus(document, data.statuses);
                        return (
                            <article key={document.id} className="rounded-lg border bg-white">
                                <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-blue-50 px-4 py-2">
                                    <p className="text-sm font-medium text-gray-900">
                                        Документ № {document.number || document.id}
                                        {document.created_at && <span className="ml-2 font-normal text-gray-600">{formatDateTime(document.created_at)}</span>}
                                    </p>
                                    <span className="rounded-full border border-blue-200 bg-white px-2 py-0.5 text-xs text-blue-800">
                                        {status?.name ?? document.status_code ?? 'Статус неизвестен'}
                                    </span>
                                </header>
                                <div className="space-y-1 px-4 py-3 text-sm text-gray-800">
                                    <p className="whitespace-pre-wrap"><strong className="font-medium">Причина · </strong>{document.reason}</p>
                                    {document.comment && <p className="whitespace-pre-wrap"><strong className="font-medium">Комментарий · </strong>{document.comment}</p>}
                                    {document.warehouse_id && <p><strong className="font-medium">Склад · </strong>{document.warehouse?.name ?? `№ ${document.warehouse_id}`}</p>}
                                    {document.rework_reason && <p className="whitespace-pre-wrap text-amber-800">Причина доработки · {document.rework_reason}</p>}
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                        <thead className="bg-gray-50 text-gray-700">
                                            <tr>
                                                <th className="px-4 py-2 text-left">Позиция</th>
                                                <th className="px-4 py-2 text-left">Операция</th>
                                                <th className="px-4 py-2 text-right">Количество</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(document.items ?? []).filter((line) => !line.deleted).map((line, index) => {
                                                const item = order.items?.find((entry) => Number(entry.id) === Number(line.purchase_order_item_id));
                                                const type = data.types.find((entry) => Number(entry.id) === Number(line.type_id));
                                                return (
                                                    <tr key={`${line.purchase_order_item_id}:${line.type_id}:${index}`} className="border-b">
                                                        <td className="px-4 py-2">{item ? item.material?.name ?? refs.materials.lookup(item.material_id) : `№ ${line.purchase_order_item_id}`}</td>
                                                        <td className="px-4 py-2">{type?.name ?? `№ ${line.type_id}`}</td>
                                                        <td className="px-4 py-2 text-right tabular-nums">{line.quantity}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                    <table className="w-full min-w-[28rem]">
                                        <thead><tr><ApprovalStagesHeader /></tr></thead>
                                        <tbody><tr>
                                            <ApprovalStagesCell
                                                stages={adjustmentStages.map(({ stage: step, label }) => {
                                                    const signature = adjustmentSignature(document, step);
                                                    return { ...signature, label, approved: signature.approved || undefined };
                                                })}
                                                lookupUser={refs.users.lookup}
                                            />
                                        </tr></tbody>
                                    </table>
                                </div>
                                {(actions.edit || actions.delete || actions.rework || stage) && (
                                    <div className="flex flex-wrap justify-end gap-2 border-t px-4 py-2">
                                        {actions.edit && <Button size="small" disabled={busy} onClick={() => setDialog({ kind: 'edit', id: Number(document.id) })}>Редактировать</Button>}
                                        {actions.delete && <Button size="small" color="error" disabled={busy} onClick={() => setDialog({ kind: 'delete', id: Number(document.id) })}>Удалить</Button>}
                                        {actions.rework && <Button size="small" color="warning" disabled={busy}
                                            onClick={() => { setReason(''); setDialog({ kind: 'rework', id: Number(document.id) }); }}>На доработку</Button>}
                                        {stage && (
                                            <Button size="small" variant="contained" disabled={busy}
                                                onClick={() => void mutate(
                                                    `/purchaseAdjustments/${document.id}/sign`, 'POST', { stage },
                                                    'Документ подписан', stage === 'general_director' ? document : undefined,
                                                )}>
                                                Подписать
                                            </Button>
                                        )}
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}
            {data && (dialog?.kind === 'create' || (dialog?.kind === 'edit' && selected && selectedActions?.edit)) && (
                <Modal isOpen size="lg" title={dialog.kind === 'create' ? 'Создать документ возврата или отмены' : 'Редактировать документ'} onClose={close}>
                    <PurchaseAdjustmentForm order={order} document={selected} documents={data.documents} types={data.types}
                        statuses={data.statuses} refs={refs} saving={busy} onSave={save} onCancel={close} />
                </Modal>
            )}
            {dialog?.kind === 'rework' && selected && selectedActions?.rework && (
                <Modal isOpen size="sm" title="Вернуть документ на доработку" onClose={close}>
                    <form onSubmit={(event) => {
                        event.preventDefault();
                        if (reason.trim()) void mutate(`/purchaseAdjustments/${selected.id}/rework`, 'POST', { reason: reason.trim() }, 'Документ возвращён на доработку');
                    }}>
                        <TextField label="Причина доработки" fullWidth required multiline minRows={3}
                            value={reason} disabled={busy} onChange={(event) => setReason(event.target.value)} />
                        <div className="mt-3 flex justify-end gap-2">
                            <Button disabled={busy} onClick={close}>Отмена</Button>
                            <Button type="submit" color="warning" variant="contained" disabled={busy || !reason.trim()}>На доработку</Button>
                        </div>
                    </form>
                </Modal>
            )}
            {dialog?.kind === 'delete' && selected && selectedActions?.delete && (
                <ConfirmDialog open loading={busy} title="Удалить черновик?" message="Удаление нельзя отменить."
                    onCancel={close} onConfirm={() => void mutate(`/purchaseAdjustments/${selected.id}`, 'DELETE', undefined, 'Черновик удалён')} />
            )}
        </section>
    );
}
