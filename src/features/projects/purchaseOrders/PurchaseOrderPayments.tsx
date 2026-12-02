import { useEffect, useState } from 'react';
import { Button } from '@mui/material';
import toast from 'react-hot-toast';
import { useAppDispatch, useAppSelector } from '@/app/store';
import Modal from '@/components/ui/Modal';
import { apiRequest } from '@/utils/apiRequest';
import { useReference } from '@/features/reference/useReference';
import { formatNumber } from '@/utils/formatNumber';
import PaymentForm from '../payments/PaymentForm';
import {
    fetchPaymentArticles, fetchPaymentMethods, fetchPaymentTypes, paymentCounterpartyTypes,
    type Payment, type PaymentCreatePayload, type PaymentUpdatePayload,
} from '../payments/paymentSlice';
import { canManagePayments, isPaymentPosted } from '../payments/paymentRules';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import { fetchPurchaseOrderPayments, type PurchaseOrder } from './purchaseOrdersSlice';
import { isPurchaseOrderApproved, purchaseOrderPaymentGroups } from './purchaseOrderPaymentRules';
import { purchaseCurrencyCode } from './purchaseOrderCurrency';

function paymentCurrencyColor(currencyId: number, currencies: ReferenceResult) {
    const currency = currencies.data?.find((entry) => Number(entry.id) === Number(currencyId));
    const code = purchaseCurrencyCode(currency);
    if (code === 'KGS') return 'font-semibold text-emerald-700';
    if (code === 'USD' || (!code && /^доллар(?:\s|$)/i.test(currency?.name?.trim() ?? ''))) {
        return 'font-semibold text-lime-800';
    }
    return '';
}

interface Props {
    order: PurchaseOrder;
    refs: Record<string, ReferenceResult>;
}

export default function PurchaseOrderPayments({ order, refs }: Props) {
    const dispatch = useAppDispatch();
    const roleId = useAppSelector((state) => state.auth.user?.role_id);
    const { types, statuses, articles, methods, counterpartyTypes } = useAppSelector((state) => state.payments);
    const contractors = useReference('contractors');
    const [payments, setPayments] = useState<Payment[] | null>(null);
    const [error, setError] = useState('');
    const [form, setForm] = useState<Payment | 'create' | null>(null);
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);
    const [version, setVersion] = useState(0);
    const canManage = canManagePayments(roleId) && isPurchaseOrderApproved(order);
    const groups = purchaseOrderPaymentGroups(order, payments ?? [], statuses);
    const hasBalance = groups.some((group) => group.limit > group.allocated);
    const mismatches = groups.filter(({ limit, allocated }) =>
        allocated > limit || (Number(order.status) === 2 && allocated !== limit));
    const openPayment = (payment: Payment | 'create', confirm = false) => {
        setConfirming(confirm);
        setForm(payment);
    };

    useEffect(() => {
        let active = true;
        fetchPurchaseOrderPayments(order.id)
            .then((data) => {
                if (active) setPayments(data);
            })
            .catch((reason: unknown) => {
                if (active) setError(reason instanceof Error ? reason.message : 'Не удалось загрузить платежи');
            });
        return () => { active = false; };
    }, [order.id, version]);

    useEffect(() => {
        if (!form) return;
        if (!types.length) void dispatch(fetchPaymentTypes());
        if (!articles.length) void dispatch(fetchPaymentArticles());
        if (!methods.length) void dispatch(fetchPaymentMethods());
        if (!counterpartyTypes.length) void dispatch(paymentCounterpartyTypes());
    }, [dispatch, form, types.length, articles.length, methods.length, counterpartyTypes.length]);

    const savePayment = async (payload: PaymentCreatePayload | PaymentUpdatePayload) => {
        if (!form || !canManage || saving || (form !== 'create' && isPaymentPosted(form, statuses))) return;
        setSaving(true);
        try {
            const endpoint = form === 'create' ? '/payments/create' : `/payments/update/${form.id}`;
            const { message } = await apiRequest<unknown>(endpoint, form === 'create' ? 'POST' : 'PUT', payload);
            toast.success(message || (form === 'create' ? 'Платёж создан' : 'Платёж сохранён'));
            setForm(null);
            setError('');
            setPayments(null);
            setVersion((current) => current + 1);
        } catch (reason) {
            toast.error(reason instanceof Error ? reason.message : 'Не удалось сохранить платёж');
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="mt-4">
            <h3 className="px-4 py-2 text-sm font-medium text-emerald-700 border-b-2 border-emerald-600">Платежи по закупу</h3>
            {canManage && payments && hasBalance && (
                <div className="flex justify-end py-2">
                    <Button size="small" variant="outlined" onClick={() => openPayment('create')}>Создать платёж</Button>
                </div>
            )}
            {error ? <p role="alert">{error}</p> : !payments ? (
                <p>Загрузка…</p>
            ) : payments.length === 0 ? (
                <p>Платежей пока нет</p>
            ) : (
                <table className="w-full text-xs bg-white">
                    <thead className="text-emerald-800 bg-emerald-50">
                        <tr>
                            <th className="px-3 py-2 text-left">Поставщик</th>
                            <th className="px-3 py-2 text-left">Наименование</th>
                            <th className="px-3 py-2 text-right">Сумма</th>
                            <th className="px-3 py-2 text-center">Статус</th>
                            {canManage && <th className="px-3 py-2 text-center">Действия</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {payments.map((payment) => {
                            const status = payment.status_ref ?? statuses.find((entry) => Number(entry.id) === Number(payment.status));
                            const statusName = status?.name ?? `#${payment.status}`;
                            const isDraft = status?.code?.toLowerCase() === 'draft' || statusName.trim().toLowerCase() === 'черновик';
                            return (
                                <tr key={payment.id} className="border-b hover:bg-gray-50">
                                    <td className="px-3 py-2">{payment.counterparty_name || (payment.counterparty_id
                                        ? refs.suppliers.lookup(payment.counterparty_id) : '—')}</td>
                                    <td className="px-3 py-2">{payment.title}</td>
                                    <td className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${paymentCurrencyColor(payment.currency, refs.currencies)}`}>
                                        {formatNumber(payment.amount, 2)} {refs.currencies.lookup(payment.currency)}
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                        {isDraft ? (
                                            <span className="inline-flex rounded-full border border-gray-200 bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600">
                                                {statusName}
                                            </span>
                                        ) : statusName}
                                    </td>
                                    {canManage && (
                                        <td className="px-3 py-2 text-center">
                                            {!payment.deleted && !isPaymentPosted(payment, statuses) && (
                                                <div className="flex flex-wrap justify-center gap-1">
                                                    <Button size="small" onClick={() => openPayment(payment)}>Редактировать</Button>
                                                    <Button size="small" onClick={() => openPayment(payment, true)}>Подтвердить оплату</Button>
                                                </div>
                                            )}
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
            {payments && mismatches.length > 0 && (
                <ul className="space-y-1 px-3 py-2 text-xs text-red-700">
                    {mismatches.map(({ supplierId, currency, limit, allocated }) => (
                        <li key={`${supplierId}:${currency}`}>
                            Расхождение · {supplierId ? refs.suppliers.lookup(supplierId) : '—'} · {refs.currencies.lookup(currency)}
                            {' · '}По закупу {formatNumber(limit / 100, 2)} · В платежах {formatNumber(allocated / 100, 2)}
                        </li>
                    ))}
                </ul>
            )}
            {form && (
                <Modal isOpen title={form === 'create' ? 'Создать платёж по закупу' : confirming ? 'Подтвердить оплату' : 'Редактировать платёж по закупу'}
                    onClose={() => { if (!saving) setForm(null); }}>
                    <PaymentForm
                        mode={form === 'create' ? 'create' : 'edit'}
                        payment={form === 'create' ? null : form}
                        purchaseOrder={order}
                        confirmPayment={confirming}
                        projectId={order.project_id}
                        blockId={order.block_id}
                        refs={{ currencies: refs.currencies, projectBlocks: refs.prjBlocks, suppliers: refs.suppliers, contractors }}
                        loading={saving}
                        onSubmit={savePayment}
                        onCancel={() => setForm(null)}
                    />
                </Modal>
            )}
        </section>
    );
}
