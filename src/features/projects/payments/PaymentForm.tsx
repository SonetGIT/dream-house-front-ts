import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/app/store';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import type { Payment, PaymentCreatePayload, PaymentUpdatePayload } from './paymentSlice';
import { fetchSalesClients } from '@/features/sales/slices/salesClientsSlice';
import { useCurrencyRates } from '@/utils/useCurrencyRates';
import { fetchPaymentEntityTypes, type PaymentEntityType } from './paymentSlice';
import { canManagePayments, isPaidStatus, isPaymentPosted } from './paymentRules';
import { listPaymentSources, listUnitReservations, paymentSourceCode } from './paymentSources';
import { fetchPurchaseOrderPayments, getPurchaseOrder, type PurchaseOrder } from '../purchaseOrders/purchaseOrdersSlice';
import { isPurchaseOrderApproved, purchaseOrderPaymentGroups } from '../purchaseOrders/purchaseOrderPaymentRules';
import { formatNumber } from '@/utils/formatNumber';

const MANUAL_COUNTERPARTY_VALUE = '__manual__';

interface PaymentFormProps {
    mode: 'create' | 'edit';
    payment?: Payment | null;
    purchaseOrder?: PurchaseOrder;
    confirmPayment?: boolean;
    projectId?: number | null;
    blockId?: number | null;
    refs: {
        currencies: ReferenceResult;
        projectBlocks: ReferenceResult;
        suppliers: ReferenceResult;
        contractors: ReferenceResult;
    };
    loading?: boolean;
    onSubmit: (data: PaymentCreatePayload | PaymentUpdatePayload) => void | Promise<void>;
    onCancel: () => void;
}

interface FormState {
    blockId: string;
    paymentType: string;
    articleId: string;
    status: string;
    title: string;
    description: string;
    amount: string;
    currency: string;
    currencyRate: string;
    plannedDate: string;
    paidDate: string;
    paymentMethod: string;
    documentNumber: string;
    externalNumber: string;
    comment: string;
    counterpartyTypeId: string;
    counterpartyId: string;
    counterpartyName: string;
    counterpartyInn: string;
}

type RefItem = {
    id: string | number;
    name?: string | null;
    inn?: string | null;
    full_name?: string | null;
    pin?: string | null;
    project_id?: string | number | null;
    [key: string]: string | number | boolean | null | undefined;
};

const toDateInput = (value?: string | null) => (value ? value.slice(0, 10) : '');

const normalizeOptionalText = (value: string) => {
    const normalized = value.trim();
    return normalized ? normalized : null;
};

const getItemInn = (item: RefItem) => String(item.inn ?? item.pin ?? '').trim();

const normalizeCounterpartyTypeValue = (value?: string | number | null) =>
    String(value ?? '')
        .trim()
        .toLowerCase();

const normalizeComparableText = (value?: string | number | null) =>
    String(value ?? '')
        .trim()
        .toLowerCase();

const getInitialState = (
    payment: Payment | null | undefined,
    defaults: {
        blockId?: number | null;
        paymentTypeId?: number;
        articleId?: number;
        statusId?: number;
        currencyId?: number;
        paymentMethodId?: number;
    },
): FormState => ({
    blockId: String(payment?.block_id ?? defaults.blockId ?? ''),
    paymentType: String(payment?.payment_type ?? defaults.paymentTypeId ?? ''),
    articleId: String(payment?.article_id ?? defaults.articleId ?? ''),
    status: String(payment?.status ?? defaults.statusId ?? ''),
    title: payment?.title ?? '',
    description: payment?.description ?? '',
    amount: payment?.amount != null ? String(payment.amount) : '',
    currency: String(payment?.currency ?? defaults.currencyId ?? ''),
    currencyRate: String(payment?.currency_rate ?? 1),
    plannedDate: toDateInput(payment?.planned_date),
    paidDate: toDateInput(payment?.paid_date),
    paymentMethod: String(payment?.payment_method ?? defaults.paymentMethodId ?? ''),
    documentNumber: payment?.document_number ?? '',
    externalNumber: payment?.external_number ?? '',
    comment: payment?.comment ?? '',
    counterpartyTypeId: '',
    counterpartyId: String(payment?.counterparty_id ?? ''),
    counterpartyName: payment?.counterparty_name ?? '',
    counterpartyInn: payment?.counterparty_inn ?? '',
});

export default function PaymentForm({
    mode,
    payment,
    purchaseOrder,
    confirmPayment = false,
    projectId,
    blockId,
    refs,
    loading: submitting = false,
    onSubmit,
    onCancel,
}: PaymentFormProps) {
    const dispatch = useAppDispatch();
    const { types, statuses, articles, methods, counterpartyTypes } = useAppSelector(
        (state) => state.payments,
    );
    const salesClients = useAppSelector((state) => state.salesClients.items);
    const roleId = useAppSelector((state) => state.auth.user?.role_id);
    const rates = useCurrencyRates();

    const [form, setForm] = useState<FormState>(() =>
        getInitialState(payment, {
            blockId,
            paymentTypeId: types[0]?.id,
            articleId: articles[0]?.id,
            statusId: statuses[0]?.id,
            currencyId: Number(refs.currencies.data?.[0]?.id),
            paymentMethodId: methods[0]?.id,
        }),
    );
    const [error, setError] = useState<string | null>(null);
    const resolvedProjectId = payment?.project_id ?? projectId ?? null;
    const [entityTypes, setEntityTypes] = useState<PaymentEntityType[]>([]);
    const [entityTypeValue, setEntityTypeValue] = useState<string | undefined>();
    const [entityId, setEntityId] = useState(String(purchaseOrder?.id ?? payment?.entity_id ?? ''));
    const [sourceOptions, setSourceOptions] = useState<{ id: number; name: string }[]>([]);
    const [reservationUnitId, setReservationUnitId] = useState('');
    const [reservationOptions, setReservationOptions] = useState<{ id: number; name: string }[]>([]);
    const [loadedOrder, setLoadedOrder] = useState<PurchaseOrder | null>(null);
    const [sourceError, setSourceError] = useState('');
    const [sourceListError, setSourceListError] = useState('');
    const [orderError, setOrderError] = useState('');
    const [checking, setChecking] = useState(false);
    const loading = submitting || checking;
    const submitLock = useRef(false);
    const mounted = useRef(false);
    const paidStatus = statuses.find((status) => !status.deleted && isPaidStatus(status));
    const chosenStatusId = confirmPayment ? String(paidStatus?.id ?? '') : form.status;
    const savedSource = purchaseOrder ? 'purchaseOrder' : payment?.entity_type_code ?? payment?.entity_type_ref?.code ?? payment?.entity_type;
    const savedType = entityTypes.find((type) => paymentSourceCode(type.code)
        === paymentSourceCode(typeof savedSource === 'string' ? savedSource : ''))
        ?? entityTypes.find((type) => String(type.id) === String(payment?.entity_type));
    const entityType = entityTypeValue ?? String(savedType?.id ?? '');
    const selectedEntityType = entityTypes.find((type) => String(type.id) === entityType);
    const sourceCode = paymentSourceCode(selectedEntityType?.code
        ?? (entityTypeValue === undefined && typeof savedSource === 'string' ? savedSource : ''));
    const isPurchase = sourceCode === 'purchaseorder';
    const lockedPurchase = mode === 'edit' && isPurchase;
    const selectedOrder = purchaseOrder ?? (Number(loadedOrder?.id) === Number(entityId) ? loadedOrder : null);
    const isPosted = Boolean(payment && isPaymentPosted(payment, statuses));
    const purchaseSuppliers = useMemo(() => new Set((selectedOrder?.items ?? [])
        .filter((item) => !item.deleted).map((item) => Number(item.supplier_id))), [selectedOrder]);
    const purchaseCurrencyIds = new Set((selectedOrder?.items ?? [])
        .filter((item) => !item.deleted && Number(item.supplier_id) === Number(form.counterpartyId))
        .map((item) => Number(item.currency)));
    const allowedCurrencies = (refs.currencies.data ?? []).filter((entry) =>
        !isPurchase || lockedPurchase || !form.counterpartyId || purchaseCurrencyIds.has(Number(entry.id)));
    const isReservation = sourceCode === 'salesreservation';
    const recordOptions = isReservation ? reservationOptions : sourceOptions;
    const { data: supplierReferences, lookup: lookupSupplier } = refs.suppliers;

    useEffect(() => {
        setReservationOptions([]);
        if (!isReservation || !Number(reservationUnitId)) return;
        let active = true;
        listUnitReservations(Number(reservationUnitId))
            .then((options) => { if (active) setReservationOptions(options); })
            .catch((reason: unknown) => { if (active) setSourceListError(reason instanceof Error ? reason.message : 'Не удалось загрузить брони'); });
        return () => { active = false; };
    }, [isReservation, reservationUnitId]);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        let active = true;
        fetchPaymentEntityTypes()
            .then((data) => { if (active) setEntityTypes(data); })
            .catch((reason: unknown) => { if (active) setSourceError(reason instanceof Error ? reason.message : 'Не удалось загрузить источники'); });
        return () => { active = false; };
    }, []);

    useEffect(() => {
        setSourceOptions([]);
        setSourceListError('');
        if (!sourceCode || !resolvedProjectId || purchaseOrder || lockedPurchase) return;
        let active = true;
        listPaymentSources(sourceCode, resolvedProjectId, Number(blockId) || undefined)
            .then((data) => { if (active) setSourceOptions(data); })
            .catch((reason: unknown) => { if (active) setSourceListError(reason instanceof Error ? reason.message : 'Не удалось загрузить список источников'); });
        return () => { active = false; };
    }, [sourceCode, resolvedProjectId, blockId, purchaseOrder, lockedPurchase]);

    useEffect(() => {
        setOrderError('');
        if (!isPurchase || !Number(entityId) || purchaseOrder) return;
        let active = true;
        getPurchaseOrder(Number(entityId))
            .then((order) => { if (active) setLoadedOrder(order); })
            .catch((reason: unknown) => { if (active) setOrderError(reason instanceof Error ? reason.message : 'Не удалось загрузить закуп'); });
        return () => { active = false; };
    }, [isPurchase, entityId, purchaseOrder]);

    const visibleArticles = useMemo(() => {
        if (!form.paymentType) return articles;
        return articles.filter((article) => article.payment_type === Number(form.paymentType));
    }, [articles, form.paymentType]);

    const filteredProjectBlocks = useMemo(() => {
        const projectBlocks = refs.projectBlocks.data as RefItem[] | undefined;

        if (!projectBlocks) return [];
        if (!resolvedProjectId) return projectBlocks;

        return projectBlocks.filter((item) => Number(item.project_id) === resolvedProjectId);
    }, [refs.projectBlocks.data, resolvedProjectId]);

    const selectedCounterpartyType = useMemo(
        () => counterpartyTypes.find((item) => String(item.id) === form.counterpartyTypeId) ?? null,
        [counterpartyTypes, form.counterpartyTypeId],
    );

    const inferredCounterpartyType = useMemo(() => {
        if (!payment) return null;

        const savedCounterpartyType = normalizeCounterpartyTypeValue(payment.counterparty_type);
        if (savedCounterpartyType) {
            const directMatch = counterpartyTypes.find((item) =>
                [
                    normalizeCounterpartyTypeValue(item.id),
                    normalizeCounterpartyTypeValue(item.code),
                    normalizeCounterpartyTypeValue(item.name),
                ].includes(savedCounterpartyType),
            );

            if (directMatch) return directMatch;
        }

        const counterpartyId = Number(payment.counterparty_id ?? 0);
        const counterpartyInn = normalizeComparableText(payment.counterparty_inn);
        const counterpartyName = normalizeComparableText(payment.counterparty_name);
        const matchesRefItem = (item: RefItem) => {
            const itemId = Number(item.id ?? 0);
            const itemInn = normalizeComparableText(getItemInn(item));
            const itemName = normalizeComparableText(item.name ?? item.full_name);

            if (counterpartyId && itemId === counterpartyId) return true;
            if (counterpartyInn && itemInn && counterpartyInn === itemInn) return true;
            if (counterpartyName && itemName && counterpartyName === itemName) return true;

            return false;
        };

        const suppliers = (refs.suppliers.data as RefItem[] | undefined) ?? [];
        if (suppliers.some(matchesRefItem)) {
            return counterpartyTypes.find(
                (item) => normalizeCounterpartyTypeValue(item.code) === 'supplier',
            );
        }

        const contractors = (refs.contractors.data as RefItem[] | undefined) ?? [];
        if (contractors.some(matchesRefItem)) {
            return counterpartyTypes.find(
                (item) => normalizeCounterpartyTypeValue(item.code) === 'contractor',
            );
        }

        if (
            salesClients.some((client) => {
                const clientId = Number(client.id ?? 0);
                const clientInn = normalizeComparableText(client.pin);
                const clientName = normalizeComparableText(client.full_name);

                if (counterpartyId && clientId === counterpartyId) return true;
                if (counterpartyInn && clientInn && counterpartyInn === clientInn) return true;
                if (counterpartyName && clientName && counterpartyName === clientName) return true;

                return false;
            })
        ) {
            return counterpartyTypes.find((item) => normalizeCounterpartyTypeValue(item.code) === 'client');
        }

        return null;
    }, [
        payment,
        counterpartyTypes,
        refs.suppliers.data,
        refs.contractors.data,
        salesClients,
    ]);

    const isManualCounterparty = form.counterpartyTypeId === MANUAL_COUNTERPARTY_VALUE;
    const counterpartyCode = selectedCounterpartyType?.code?.toLowerCase() ?? '';
    const isSupplierCounterparty = counterpartyCode === 'supplier';
    const isContractorCounterparty = counterpartyCode === 'contractor';
    const isClientCounterparty = counterpartyCode === 'client';

    useEffect(() => {
        if (!isClientCounterparty) return;

        void dispatch(
            fetchSalesClients({
                project_id: resolvedProjectId ?? undefined,
                page: 1,
                size: 200,
            }),
        );
    }, [dispatch, isClientCounterparty, resolvedProjectId]);

    const counterpartySource = useMemo<RefItem[] | undefined>(() => {
        if (isSupplierCounterparty) {
            if (!isPurchase) return supplierReferences;
            return [...purchaseSuppliers].filter((id) => id > 0).map((id) =>
                supplierReferences?.find((entry) => Number(entry.id) === id)
                ?? { id, name: lookupSupplier(id) });
        }
        if (isContractorCounterparty) return refs.contractors.data as RefItem[] | undefined;
        if (isClientCounterparty) {
            return salesClients.map((client) => ({
                id: client.id,
                name: client.full_name,
                full_name: client.full_name,
                inn: client.pin,
                pin: client.pin,
                project_id: client.project_id,
            }));
        }
        return undefined;
    }, [
        isSupplierCounterparty,
        isPurchase,
        purchaseSuppliers,
        isContractorCounterparty,
        isClientCounterparty,
        supplierReferences,
        lookupSupplier,
        refs.contractors.data,
        salesClients,
    ]);

    const filteredCounterpartyOptions = useMemo(() => {
        if (!counterpartySource) return [];

        const searchInn = form.counterpartyInn.trim();

        return [...counterpartySource]
            .filter((item) => {
                if (!searchInn) return true;
                return getItemInn(item).includes(searchInn);
            })
            .sort((a, b) => {
                const aInn = getItemInn(a);
                const bInn = getItemInn(b);

                if (searchInn) {
                    const aStarts = aInn.startsWith(searchInn);
                    const bStarts = bInn.startsWith(searchInn);

                    if (aStarts !== bStarts) return aStarts ? -1 : 1;
                }

                const innCompare = aInn.localeCompare(bInn, 'ru');
                if (innCompare !== 0) return innCompare;

                return String(a.name ?? '').localeCompare(String(b.name ?? ''), 'ru');
            });
    }, [counterpartySource, form.counterpartyInn]);

    useEffect(() => {
        setForm((prev) => {
            const next: FormState = { ...prev };

            if (!next.paymentType && types[0]?.id) {
                next.paymentType = String(types[0].id);
            }

            if (!next.status && statuses[0]?.id) {
                next.status = String(statuses[0].id);
            }

            if (!next.currency && refs.currencies.data?.[0]?.id) {
                next.currency = String(refs.currencies.data[0].id);
            }

            if (!next.blockId && blockId) {
                next.blockId = String(blockId);
            }

            if (
                next.blockId &&
                filteredProjectBlocks.length > 0 &&
                !filteredProjectBlocks.some((item) => String(item.id) === next.blockId)
            ) {
                next.blockId = '';
            }

            if (!next.paymentMethod && methods[0]?.id) {
                next.paymentMethod = String(methods[0].id);
            }

            if (
                next.articleId &&
                visibleArticles.length > 0 &&
                !visibleArticles.some((article) => article.id === Number(next.articleId))
            ) {
                next.articleId = '';
            }

            if (!next.articleId && visibleArticles[0]?.id) {
                next.articleId = String(visibleArticles[0].id);
            }

            if (isPurchase) {
                const supplierType = counterpartyTypes.find((type) => type.code?.toLowerCase() === 'supplier');
                next.counterpartyTypeId = supplierType ? String(supplierType.id) : '';
                if (selectedOrder && !lockedPurchase) next.blockId = String(selectedOrder.block_id);
            } else if (!next.counterpartyTypeId) {
                if (inferredCounterpartyType) {
                    next.counterpartyTypeId = String(inferredCounterpartyType.id);
                } else {
                    next.counterpartyTypeId = MANUAL_COUNTERPARTY_VALUE;
                }
            }

            return next;
        });
    }, [
        inferredCounterpartyType,
        types,
        statuses,
        methods,
        refs.currencies.data,
        blockId,
        filteredProjectBlocks,
        visibleArticles,
        counterpartyTypes,
        isPurchase,
        lockedPurchase,
        selectedOrder,
    ]);

    const lockedBlock = Boolean(blockId) || isPurchase;

    const updateField =
        <K extends keyof FormState>(field: K) =>
        (value: FormState[K]) => {
            setForm((prev) => ({ ...prev, [field]: value }));
        };

    const handleCounterpartyTypeChange = (value: string) => {
        setForm((prev) => ({
            ...prev,
            counterpartyTypeId: value,
            counterpartyId: '',
            counterpartyName: '',
        }));
    };

    const handleCounterpartyIdChange = (value: string) => {
        const selected = filteredCounterpartyOptions.find((item) => String(item.id) === value);

        setForm((prev) => ({
            ...prev,
            counterpartyId: value,
            counterpartyName: selected?.name ? String(selected.name) : '',
            counterpartyInn: selected ? getItemInn(selected) : prev.counterpartyInn,
            ...(isPurchase ? { currency: '', currencyRate: '1' } : {}),
        }));
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (loading || submitLock.current || isPosted) return;

        if (!resolvedProjectId) {
            setError('Не удалось определить проект для платежа');
            return;
        }

        if (!form.blockId) {
            setError('Выберите блок проекта');
            return;
        }

        if (!form.paymentType) {
            setError('Выберите тип платежа');
            return;
        }

        if (!form.articleId) {
            setError('Выберите статью платежа');
            return;
        }

        if (!form.title.trim()) {
            setError('Укажите название платежа');
            return;
        }

        if (!Number.isFinite(Number(form.amount)) || Number(form.amount) <= 0) {
            setError('Сумма платежа должна быть больше нуля');
            return;
        }

        if (!form.currency) {
            setError('Выберите валюту');
            return;
        }

        if (!form.counterpartyTypeId) {
            setError('Выберите тип контрагента');
            return;
        }

        if (!isManualCounterparty && !form.counterpartyId) {
            setError('Выберите контрагента');
            return;
        }

        if (isManualCounterparty && !form.counterpartyName.trim()) {
            setError('Укажите наименование контрагента');
            return;
        }

        if (!form.counterpartyTypeId && !form.counterpartyInn) {
            setError('ИНН обязателен');
            return;
        }

        if (!/^\d+$/.test(form.counterpartyInn) && !form.counterpartyTypeId) {
            setError('ИНН должен содержать только цифры');
            return;
        }

        if (form.counterpartyInn.length !== 14 && !form.counterpartyTypeId) {
            setError('ИНН должен содержать 14 цифр');
            return;
        }

        if (entityType && !Number.isInteger(Number(entityType))) {
            setError('Выберите тип источника из справочника');
            return;
        }
        if (payment?.entity_type != null && entityTypeValue === undefined && !savedType) {
            setError('Не удалось проверить источник существующего платежа');
            return;
        }
        if (entityType && !Number(entityId) && sourceCode !== 'manual') {
            setError('Выберите запись источника');
            return;
        }
        const chosenStatus = statuses.find((status) => Number(status.id) === Number(chosenStatusId));
        if (confirmPayment && !paidStatus) {
            setError('В справочнике отсутствует статус оплаченного платежа');
            return;
        }
        if (mode === 'edit' && isPaidStatus(chosenStatus) && !form.paidDate) {
            setError('Укажите дату оплаты');
            return;
        }
        if (isPurchase && (!selectedEntityType || !canManagePayments(roleId) || !selectedOrder
            || Number(selectedOrder.project_id) !== Number(resolvedProjectId) || !isPurchaseOrderApproved(selectedOrder))) {
            setError('Оплата закупа доступна после согласования гендиректором');
            return;
        }

        setError(null);

        const payload: PaymentCreatePayload = {
            project_id: resolvedProjectId,
            block_id: Number(form.blockId),
            payment_type: Number(form.paymentType),
            article_id: Number(form.articleId),
            status: mode === 'edit' && chosenStatusId ? Number(chosenStatusId) : undefined,
            title: form.title.trim(),
            description: normalizeOptionalText(form.description),
            amount: Number(form.amount),
            currency: Number(form.currency),
            currency_rate: form.currencyRate ? Number(form.currencyRate) : 1,
            planned_date: form.plannedDate || null,
            paid_date: form.paidDate || null,
            payment_method: form.paymentMethod ? Number(form.paymentMethod) : null,
            document_number: normalizeOptionalText(form.documentNumber),
            external_number: normalizeOptionalText(form.externalNumber),
            comment: normalizeOptionalText(form.comment),
            counterparty_type: isManualCounterparty
                ? null
                : (selectedCounterpartyType?.code ?? null),
            counterparty_id: isManualCounterparty ? null : Number(form.counterpartyId),
            counterparty_name: isManualCounterparty
                ? normalizeOptionalText(form.counterpartyName)
                : form.counterpartyName,
            counterparty_inn: normalizeOptionalText(form.counterpartyInn),
            entity_type: entityType ? Number(entityType) : payment?.entity_type != null && entityTypeValue === undefined
                ? payment.entity_type : null,
            entity_id: entityId ? Number(entityId) : null,
            account_type: payment?.account_type ?? null,
            is_manual: isManualCounterparty,
        };

        submitLock.current = true;
        setChecking(true);
        try {
            if (isPurchase && selectedOrder) {
                const [latestOrder, payments] = await Promise.all([
                    getPurchaseOrder(selectedOrder.id),
                    fetchPurchaseOrderPayments(selectedOrder.id),
                ]);
                if (!isPurchaseOrderApproved(latestOrder)) throw new Error('Закуп ещё не согласован');
                const existing = payment && payments.find((entry) => Number(entry.id) === Number(payment.id));
                if (payment && (!existing || isPaymentPosted(existing, statuses))) throw new Error('Платёж уже проведён или недоступен');
                const group = purchaseOrderPaymentGroups(latestOrder, payments, statuses, payment?.id)
                    .find((entry) => entry.supplierId === payload.counterparty_id && entry.currency === payload.currency);
                const available = Math.max(0, (group?.limit ?? 0) - (group?.allocated ?? 0));
                if (!group || Math.round(payload.amount * 100) > available) {
                    throw new Error(`Доступно для этого поставщика и валюты: ${formatNumber(available / 100, 2)}`);
                }
            }
            if (mounted.current) await onSubmit(payload);
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Не удалось сохранить платёж');
        } finally {
            setChecking(false);
            submitLock.current = false;
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-gray-700">
                    Источник
                    <select
                        className="block w-full mt-1.5 px-3 py-2 bg-white border border-gray-300 rounded-lg disabled:bg-gray-100"
                        value={entityType}
                        disabled={loading || Boolean(purchaseOrder) || lockedPurchase || Boolean(sourceError)}
                        onChange={(event) => {
                            setEntityTypeValue(event.target.value);
                            setEntityId('');
                            setReservationUnitId('');
                            setForm((previous) => ({
                                ...previous, counterpartyTypeId: '', counterpartyId: '', counterpartyName: '', counterpartyInn: '',
                            }));
                        }}
                    >
                        <option value="">{sourceError ? 'Источник недоступен' : 'Без источника'}</option>
                        {entityTypes.filter((type) => paymentSourceCode(type.code) !== 'salesunit' || mode === 'edit')
                            .map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                    </select>
                </label>
                {isReservation && (
                    <label className="text-sm font-medium text-gray-700">
                        Лот
                        <select
                            className="block w-full mt-1.5 px-3 py-2 bg-white border border-gray-300 rounded-lg"
                            value={reservationUnitId}
                            disabled={loading}
                            onChange={(event) => {
                                setReservationUnitId(event.target.value);
                                setEntityId('');
                                setSourceListError('');
                            }}
                        >
                            <option value="">Выберите лот</option>
                            {sourceOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                    </label>
                )}
                {entityType && sourceCode !== 'manual' && (
                    <label className="text-sm font-medium text-gray-700">
                        {isPurchase ? 'Закуп' : isReservation ? 'Бронь' : 'Запись источника'}
                        <select
                            className="block w-full mt-1.5 px-3 py-2 bg-white border border-gray-300 rounded-lg disabled:bg-gray-100"
                            value={entityId}
                            disabled={loading || Boolean(purchaseOrder) || lockedPurchase}
                            onChange={(event) => {
                                setEntityId(event.target.value);
                                if (isPurchase) setForm((previous) => ({
                                    ...previous, counterpartyId: '', counterpartyName: '', counterpartyInn: '', currency: '',
                                }));
                            }}
                        >
                            <option value="">Выберите запись</option>
                            {entityId && !recordOptions.some((item) => String(item.id) === entityId) && (
                                <option value={entityId}>{selectedOrder?.number || `№ ${entityId}`}</option>
                            )}
                            {recordOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                    </label>
                )}
            </div>
            {(sourceError || sourceListError || orderError) && (
                <p role="alert" className="text-sm text-red-700">{sourceError || sourceListError || orderError}</p>
            )}
            <div>
                <h3 className="pb-2 mb-3 text-sm font-semibold text-gray-900 border-b border-gray-200">
                    Основные параметры
                </h3>

                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.1fr_1fr_1.35fr]">
                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Блок проекта <span className="text-red-500">*</span>
                            </label>
                            <select
                                value={form.blockId}
                                onChange={(event) => updateField('blockId')(event.target.value)}
                                disabled={lockedBlock || loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 disabled:bg-gray-100"
                            >
                                <option value="">Выберите блок</option>
                                {filteredProjectBlocks.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Тип платежа <span className="text-red-500">*</span>
                            </label>
                            <select
                                value={form.paymentType}
                                onChange={(event) => updateField('paymentType')(event.target.value)}
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            >
                                <option value="">Выберите тип</option>
                                {types.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Статья платежа <span className="text-red-500">*</span>
                            </label>
                            <select
                                value={form.articleId}
                                onChange={(event) => updateField('articleId')(event.target.value)}
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            >
                                <option value="">Выберите статью платежа</option>
                                {visibleArticles.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="block mb-1.5 text-sm font-medium text-gray-700">
                            Название платежа <span className="text-red-500">*</span>
                        </label>
                        <input
                            type="text"
                            value={form.title}
                            onChange={(event) => updateField('title')(event.target.value)}
                            disabled={loading}
                            // placeholder="Например: Аванс поставщику по договору"
                            className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                    </div>

                    <div>
                        <label className="block mb-1.5 text-sm font-medium text-gray-700">
                            Описание
                        </label>
                        <textarea
                            value={form.description}
                            onChange={(event) => updateField('description')(event.target.value)}
                            disabled={loading}
                            rows={2}
                            className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg resize-none focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                    </div>
                </div>
            </div>

            <div>
                <h3 className="pb-2 mb-3 text-sm font-semibold text-gray-900 border-b border-gray-200">
                    Контрагент и документы
                </h3>

                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[0.95fr_0.8fr_1.45fr]">
                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Тип контрагента <span className="text-red-500">*</span>
                            </label>
                            <select
                                value={form.counterpartyTypeId}
                                onChange={(event) =>
                                    handleCounterpartyTypeChange(event.target.value)
                                }
                                disabled={loading || isPurchase}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            >
                                <option value="">Выберите тип контрагента</option>
                                {counterpartyTypes.map((item) => (
                                    <option key={item.id} value={String(item.id)}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                ИНН
                            </label>
                            <input
                                type="text"
                                maxLength={14}
                                inputMode="numeric"
                                value={form.counterpartyInn}
                                onChange={(event) =>
                                    updateField('counterpartyInn')(event.target.value)
                                }
                                disabled={loading || lockedPurchase}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>

                        {isManualCounterparty ? (
                            <div>
                                <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                    Наименование контрагента
                                </label>
                                <input
                                    type="text"
                                    value={form.counterpartyName}
                                    onChange={(event) =>
                                        updateField('counterpartyName')(event.target.value)
                                    }
                                    disabled={loading}
                                    className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                                />
                            </div>
                        ) : (
                            <div>
                                <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                    Контрагент
                                </label>
                                <select
                                    value={form.counterpartyId}
                                    onChange={(event) =>
                                        handleCounterpartyIdChange(event.target.value)
                                    }
                                    disabled={loading || lockedPurchase}
                                    className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                                >
                                    <option value="">Выберите значение</option>
                                    {filteredCounterpartyOptions.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.name}
                                            {item.inn ? ` (${item.inn})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1.15fr_0.9fr_0.9fr]">
                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Способ оплаты
                            </label>
                            <select
                                value={form.paymentMethod}
                                onChange={(event) =>
                                    updateField('paymentMethod')(event.target.value)
                                }
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            >
                                <option value="">Не выбран</option>
                                {methods.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                № документа
                            </label>
                            <input
                                type="text"
                                value={form.documentNumber}
                                onChange={(event) =>
                                    updateField('documentNumber')(event.target.value)
                                }
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Внешний №
                            </label>
                            <input
                                type="text"
                                value={form.externalNumber}
                                onChange={(event) =>
                                    updateField('externalNumber')(event.target.value)
                                }
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>
                    </div>
                </div>
            </div>

            <div>
                <h3 className="pb-2 mb-3 text-sm font-semibold text-gray-900 border-b border-gray-200">
                    Сумма и даты
                </h3>

                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[0.95fr_1fr_0.85fr]">
                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Сумма <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={form.amount}
                                onChange={(event) => updateField('amount')(event.target.value)}
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Валюта <span className="text-red-500">*</span>
                            </label>
                            <select
                                value={form.currency}
                                onChange={(event) => {
                                    const currencyId = event.target.value;
                                    const selectedRate = rates.find(
                                        (rate) => Number(rate.currency_id) === Number(currencyId),
                                    );

                                    setForm((prev) => ({
                                        ...prev,
                                        currency: currencyId,
                                        currencyRate: String(selectedRate?.rate ?? 1),
                                    }));
                                }}
                                disabled={loading || lockedPurchase}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            >
                                <option value="">Выберите валюту</option>
                                {allowedCurrencies.map((item) => (
                                    <option key={item.id} value={item.id}>
                                        {item.name}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Курс валюты
                            </label>
                            <input
                                type="number"
                                min="0"
                                step="0.0001"
                                value={form.currencyRate}
                                onChange={(event) =>
                                    updateField('currencyRate')(event.target.value)
                                }
                                disabled={loading}
                                className="w-full px-3 py-2 font-semibold bg-white border border-gray-300 rounded-lg text-rose-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Плановая дата
                            </label>
                            <input
                                type="date"
                                value={form.plannedDate}
                                onChange={(event) => updateField('plannedDate')(event.target.value)}
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>

                        <div>
                            <label className="block mb-1.5 text-sm font-medium text-gray-700">
                                Дата оплаты
                            </label>
                            <input
                                type="date"
                                value={form.paidDate}
                                onChange={(event) => updateField('paidDate')(event.target.value)}
                                disabled={loading}
                                className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                            />
                        </div>
                    </div>

                    {mode === 'edit' && (
                        <label className="block text-sm font-medium text-gray-700">
                            Статус платежа
                            <select
                                disabled={loading || isPosted || confirmPayment}
                                value={chosenStatusId}
                                onChange={(event) => updateField('status')(event.target.value)}
                                className="block w-full mt-1.5 px-3 py-2 bg-white border border-gray-300 rounded-lg"
                            >
                                <option value="">Выберите статус</option>
                                {statuses.filter((status) => !status.deleted).map((status) =>
                                    <option key={status.id} value={status.id}>{status.name}</option>)}
                            </select>
                        </label>
                    )}
                    <div>
                        <label className="block mb-1.5 text-sm font-medium text-gray-700">
                            Комментарий
                        </label>
                        <textarea
                            value={form.comment}
                            onChange={(event) => updateField('comment')(event.target.value)}
                            disabled={loading}
                            rows={2}
                            className="w-full px-3 py-2 text-sm text-gray-900 bg-white border border-gray-300 rounded-lg resize-none focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                    </div>
                </div>
            </div>

            {error && (
                <div className="px-4 py-3 text-sm text-red-700 border border-red-200 rounded-lg bg-red-50">
                    {error}
                </div>
            )}

            <div className="flex items-center gap-3 pt-4 border-t border-gray-200">
                <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white transition-colors rounded-lg bg-sky-600 hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {loading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                        <Save className="w-4 h-4" />
                    )}
                    {confirmPayment ? 'Подтвердить оплату' : mode === 'create' ? 'Сохранить платеж' : 'Обновить платеж'}
                </button>

                <button
                    type="button"
                    onClick={onCancel}
                    disabled={loading}
                    className="px-4 py-2.5 text-sm font-medium text-gray-700 transition-colors bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    Отмена
                </button>
            </div>
        </form>
    );
}
