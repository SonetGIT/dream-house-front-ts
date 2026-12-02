const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(
    path.join(__dirname, '../src/features/projects/purchaseOrders/purchaseOrderActions.ts'),
    'utf8',
);
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const exportsObject = {};
vm.runInNewContext(outputText, { exports: exportsObject });
const {
    getPurchaseOrderSignStage,
    canMarkPurchaseOrderItemInDelivery,
    canDeletePurchaseOrder,
    canDeletePurchaseOrderItem,
    canEditPurchaseOrderItems,
    canReworkPurchaseOrder,
    canReceivePurchaseOrderItem,
} = exportsObject;

const buyer = { id: 7, role_id: 7 };
const accountant = { id: 18, role_id: 18 };
const director = { id: 2, role_id: 2 };
const admin = { id: 1, role_id: 1 };
const draft = { status: 1, created_user_id: buyer.id, deleted: false };
const inReview = { ...draft, status: 2, approved_by_purchasing_agent: true };
const awaitingDirector = { ...inReview, approved_by_main_accountant: true };

test('only authorized users can return an unsigned review to rework', () => {
    for (const user of [buyer, accountant, director, admin]) {
        assert.equal(canReworkPurchaseOrder(inReview, user), true);
    }
    assert.equal(canReworkPurchaseOrder(inReview, { ...buyer, id: 70 }), false);
    assert.equal(canReworkPurchaseOrder(inReview, { role_id: 6 }), false);
    assert.equal(canReworkPurchaseOrder(draft, admin), false);
    assert.equal(canReworkPurchaseOrder({ ...awaitingDirector, approved_by_general_director: true }, admin), false);
    assert.equal(canEditPurchaseOrderItems({ ...draft, approved_by_purchasing_agent: true }, admin), false);
    assert.equal(canEditPurchaseOrderItems({ ...draft, status: 8 }, buyer), true);
});

test('purchase search keeps all nested items and notification focus requests the exact ID', async () => {
    const { configureStore } = require('@reduxjs/toolkit');
    const sliceSource = fs.readFileSync(
        path.join(__dirname, '../src/features/projects/purchaseOrders/purchaseOrdersSlice.ts'),
        'utf8',
    );
    const { outputText: sliceCode } = ts.transpileModule(sliceSource, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const calls = [];
    const order = {
        id: 42, project_id: 20, block_id: 31,
        items: Array.from({ length: 12 }, (_, index) => ({ id: index + 1 })),
    };
    const pagination = { page: 1, size: 10, total: 1, pages: 1 };
    const slice = {};
    vm.runInNewContext(sliceCode, {
        exports: slice,
        require: (moduleName) => moduleName === '@/utils/apiRequest'
            ? {
                apiRequest: async (...args) => {
                    calls.push(args);
                    return args[1] === 'GET' ? { data: { item: order } } : { data: [order], pagination };
                },
            }
            : require(moduleName),
    });
    const store = configureStore({ reducer: slice.default });
    const scope = { project_id: 20, block_id: 31 };
    const search = { ...scope, page: 1, size: 10, search: 'доска', statuses: [1, 2, 8, 9] };
    await store.dispatch(slice.fetchPurchaseOrders(search)).unwrap();
    assert.deepEqual(calls[0], ['/purchaseOrders/search', 'POST', search]);
    assert.equal(store.getState().data[0].items.length, 12);
    assert.equal(store.getState().pagination.total, 1);

    await store.dispatch(slice.fetchPurchaseOrders({ ...scope, focusId: 42 })).unwrap();
    assert.deepEqual(calls[1], ['/purchaseOrders/getById/42', 'GET']);
    assert.equal(store.getState().data[0].id, 42);
    assert.equal(store.getState().pagination, null);
    await assert.rejects(
        store.dispatch(slice.fetchPurchaseOrders({ ...scope, block_id: 32, focusId: 42 })).unwrap(),
        (error) => error === 'Закуп не найден в выбранном блоке',
    );
});

test('order deletion is limited to an unsigned draft without receipts, while items can be deleted on rework', () => {
    const rework = { ...draft, status: 8 };
    assert.equal(canDeletePurchaseOrder(draft, buyer), true);
    assert.equal(canDeletePurchaseOrder(draft, { ...buyer, id: 70 }), false);
    assert.equal(canDeletePurchaseOrder({ ...draft, approved_by_purchasing_agent: true }, admin), false);
    assert.equal(canDeletePurchaseOrder({ ...draft, items: [{ delivered_quantity: 1 }] }, admin), false);
    assert.equal(canDeletePurchaseOrder(rework, admin), false);
    assert.equal(canDeletePurchaseOrderItem(rework, buyer), true);
    assert.equal(canDeletePurchaseOrderItem(inReview, admin), false);
});

test('the owner can sign a draft and later stages become available in order', () => {
    assert.equal(getPurchaseOrderSignStage(draft, buyer), 'purchasing_agent');
    assert.equal(getPurchaseOrderSignStage({ ...draft, status: 8 }, buyer), 'purchasing_agent');
    assert.equal(getPurchaseOrderSignStage(draft, { ...buyer, id: 70 }), null);
    assert.equal(getPurchaseOrderSignStage(draft, accountant), null);
    assert.equal(getPurchaseOrderSignStage(inReview, { id: 6, role_id: 6 }), null);
    assert.equal(getPurchaseOrderSignStage(inReview, director), null);
    assert.equal(getPurchaseOrderSignStage(inReview, accountant), 'main_accountant');
    assert.equal(getPurchaseOrderSignStage(inReview, admin), 'main_accountant');
    assert.equal(getPurchaseOrderSignStage(awaitingDirector, director), 'general_director');
    assert.equal(getPurchaseOrderSignStage(awaitingDirector, admin), 'general_director');
});

test('delivery requires all signatures, an eligible item and matching supplier rights', () => {
    const order = { ...awaitingDirector, status: 9, approved_by_general_director: true };
    const item = { supplier_id: 8, deleted: false, delivered_quantity: 0, quantity: 10 };
    const supplier = { role_id: 13, supplier_id: 8 };
    const waiting = 'Ожидает доставки';
    assert.equal(canMarkPurchaseOrderItemInDelivery(order, item, waiting, buyer), true);
    assert.equal(canMarkPurchaseOrderItemInDelivery(order, item, waiting, supplier), true);
    assert.equal(canMarkPurchaseOrderItemInDelivery(order, item, waiting, { ...supplier, supplier_id: 9 }), false);
    assert.equal(canMarkPurchaseOrderItemInDelivery({ ...order, approved_by_main_accountant: false }, item, waiting, admin), false);
    assert.equal(canMarkPurchaseOrderItemInDelivery(order, item, 'В пути', admin), false);
    assert.equal(canMarkPurchaseOrderItemInDelivery(order, { ...item, delivered_quantity: 1 }, waiting, admin), false);
});

test('warehouse receipt permits approved items before dispatch and after partial receipt', () => {
    const order = { ...awaitingDirector, status: 9, approved_by_general_director: true };
    const item = { quantity: 10, delivered_quantity: 0 };
    assert.equal(canReceivePurchaseOrderItem(order, item, 'Ожидает доставки'), true);
    assert.equal(canReceivePurchaseOrderItem({ ...order, status: 3 }, item, 'В пути'), true);
    assert.equal(canReceivePurchaseOrderItem(order, { ...item, delivered_quantity: 4 }, 'Частично доставлен'), true);
    assert.equal(canReceivePurchaseOrderItem(order, { ...item, delivered_quantity: 10 }, 'В пути'), false);
    assert.equal(canReceivePurchaseOrderItem(order, item, 'Отменён (нет у поставщика)'), false);
    assert.equal(canReceivePurchaseOrderItem({ ...order, status: 5 }, item, 'В пути'), false);
    assert.equal(canReceivePurchaseOrderItem(inReview, item, 'В пути'), false);
});

test('payments are reconciled by supplier and currency, excluding cancelled rows and the payment being edited', () => {
    const load = (relativePath, dependencies = {}) => {
        const { outputText: code } = ts.transpileModule(
            fs.readFileSync(path.join(__dirname, relativePath), 'utf8'),
            { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
        );
        const exported = {};
        vm.runInNewContext(code, { exports: exported, require: (name) => dependencies[name] });
        return exported;
    };
    const paymentRules = load('../src/features/projects/payments/paymentRules.ts');
    const { purchaseOrderPaymentGroups } = load('../src/features/projects/purchaseOrders/purchaseOrderPaymentRules.ts', {
        '../payments/paymentRules': paymentRules,
    });
    const statuses = [{ id: 21, code: 'draft' }, { id: 22, code: 'cancelled' }, { id: 23, code: 'paid' }];
    const order = { items: [
        { supplier_id: 8, currency: 1, quantity: 2, price: 50 },
        { supplier_id: 8, currency: 2, quantity: 1, price: 100 },
        { supplier_id: 9, currency: 1, quantity: 1, price: 75 },
    ] };
    const payments = [
        { id: 1, counterparty_id: 8, currency: 1, status: 23, amount: 30 },
        { id: 2, counterparty_id: 8, currency: 1, status: 22, amount: 90 },
        { id: 3, counterparty_id: 8, currency: 2, status: 21, amount: 100 },
    ];
    const groups = purchaseOrderPaymentGroups(order, payments, statuses, 3);
    assert.equal(groups.find((group) => group.supplierId === 8 && group.currency === 1).allocated, 3000);
    assert.equal(groups.find((group) => group.supplierId === 8 && group.currency === 2).allocated, 0);
    assert.equal(groups.find((group) => group.supplierId === 9 && group.currency === 1).limit, 7500);
    assert.equal(paymentRules.isPaymentPosted(payments[0], statuses), true);
});

test('legacy payment source codes are resolved to numeric IDs for saving', async () => {
    const { configureStore } = require('@reduxjs/toolkit');
    const { outputText: code } = ts.transpileModule(
        fs.readFileSync(path.join(__dirname, '../src/features/projects/payments/paymentSlice.ts'), 'utf8'),
        { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
    );
    const slice = {};
    const calls = [];
    vm.runInNewContext(code, {
        exports: slice,
        require: (name) => name === '@/utils/apiRequest' ? {
            apiRequest: async (...args) => {
                calls.push(args);
                return args[1] === 'GET'
                    ? { data: [{ id: 91, code: 'salesDeal' }] }
                    : { data: { id: 8 } };
            },
        } : require(name),
    });
    const store = configureStore({ reducer: slice.default });
    await store.dispatch(slice.createPayment({ entity_type: 'salesDeal', entity_id: 34 })).unwrap();
    assert.equal(calls[0][0], '/paymentEntityTypes/gets');
    assert.equal(calls[1][0], '/payments/create');
    assert.equal(calls[1][2].entity_type, 91);
    assert.equal(calls[1][2].entity_id, 34);
    await store.dispatch(slice.updatePayment({ id: 8, data: { entity_type: 91, status: 44, paid_date: '2026-12-01' } })).unwrap();
    assert.equal(calls[2][0], '/payments/update/8');
    assert.equal(calls[2][2].status, 44);
    assert.equal(calls[2][2].paid_date, '2026-12-01');
});

test('adjustment approval follows the four stages and respects API permissions', () => {
    const { outputText: code } = ts.transpileModule(
        fs.readFileSync(path.join(__dirname, '../src/features/projects/purchaseOrders/purchaseAdjustments.ts'), 'utf8'),
        { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
    );
    const rules = {};
    vm.runInNewContext(code, { exports: rules, require: () => ({}) });
    const statuses = [
        { id: 42, code: 'draft' },
        { id: 53, code: 'in_review' },
        { id: 64, code: 'rework' },
        { id: 75, code: 'approved' },
    ];
    const draftDocument = { id: 5, status_id: 42, can_sign: true };
    const reviewed = { ...draftDocument, status_id: 53, approved_by_purchasing_agent: true };
    const checkedByWarehouse = { ...reviewed, approved_by_warehouse_manager: true };
    const checkedByAccountant = { ...checkedByWarehouse, approved_by_main_accountant: true };
    assert.equal(rules.nextAdjustmentSignature(draftDocument, statuses), 'purchasing_agent');
    assert.equal(rules.nextAdjustmentSignature({ ...reviewed, can_sign: false }, statuses), null);
    assert.equal(rules.nextAdjustmentSignature({ ...reviewed, can_sign: { warehouse_manager: true } }, statuses), 'warehouse_manager');
    assert.equal(rules.nextAdjustmentSignature({ ...reviewed, can_sign: 'general_director' }, statuses), null);
    assert.equal(rules.nextAdjustmentSignature(checkedByWarehouse, statuses), 'main_accountant');
    assert.equal(rules.nextAdjustmentSignature(checkedByAccountant, statuses), 'general_director');
    assert.equal(rules.nextAdjustmentSignature({ ...checkedByAccountant, status_id: 75 }, statuses), null);
    assert.equal(rules.adjustmentActions(draftDocument, statuses, true, buyer).delete, true);
    assert.equal(rules.adjustmentActions(draftDocument, statuses, false, accountant).edit, false);
    assert.equal(rules.adjustmentActions({ ...draftDocument, status_id: 64 }, statuses, true, buyer).delete, false);
    assert.equal(rules.adjustmentActions({ ...draftDocument, status_id: 64 }, statuses, true, buyer).edit, true);
    assert.equal(rules.adjustmentActions(reviewed, statuses, true, buyer).rework, true);
    assert.equal(rules.adjustmentActions({ ...reviewed, status_id: 75, can_rework: true }, statuses, true, buyer).rework, false);

    const item = { id: 17, quantity: 10, delivered_quantity: 6 };
    const returned = { id: 81, code: 'return_received' };
    const cancelled = { id: 92, code: 'cancel_undelivered' };
    const reserved = { ...reviewed, items: [
        { purchase_order_item_id: 17, type_id: 81, quantity: 2 },
        { purchase_order_item_id: 17, type_id: 92, quantity: 1 },
    ] };
    assert.equal(rules.availableAdjustmentQuantity(item, returned, [reserved], statuses), 4);
    assert.equal(rules.availableAdjustmentQuantity(item, cancelled, [reserved], statuses), 3);
    assert.equal(rules.availableAdjustmentQuantity(item, returned, [reserved], statuses, reserved.id), 6);
});
