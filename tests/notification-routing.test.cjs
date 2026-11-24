const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');

function load(file, imports) {
    const source = readFileSync(join(__dirname, '../src/features', file), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    runInNewContext(outputText, { exports, require: (id) => imports[id], URLSearchParams });
    return exports;
}

function fixture(data) {
    const calls = [];
    const imports = {
        '@/utils/apiRequest': {
            apiRequest: async (path, method) => {
                calls.push([path, method]);
                return { data };
            },
        },
    };
    imports['@/features/projects/warehouses/writeOffDetails'] = load(
        'projects/warehouses/writeOffDetails.ts', imports,
    );
    return { ...load('notification/notificationRouting.ts', imports), calls };
}

test('complete route parameters reuse existing focus routes without a lookup', async () => {
    const { resolveNotificationRoute, calls } = fixture();
    assert.equal(await resolveNotificationRoute({
        entity_type: 'material_request', entity_id: 42,
        route_params: { project_id: '7', prj_block_id: '32' },
    }), '/projects/7/prjBlocks/32/materialRequests?focus=42');
    assert.equal(await resolveNotificationRoute({
        entity_type: 'payment', entity_id: 42, route_params: { project_id: 7 },
    }), '/projects/7/payments?focus=42');
    assert.deepEqual(calls, []);
});

test('supported spellings look up project and block before focusing the record', async () => {
    for (const [type, resource] of Object.entries({
        material_request: 'materialRequests', materialRequest: 'materialRequests',
        purchase_order: 'purchaseOrders', purchaseOrder: 'purchaseOrders',
        work_performed: 'workPerformed', workPerformed: 'workPerformed',
    })) {
        const { resolveNotificationRoute, canOpenNotification, calls } = fixture({
            item: { project_id: 7, block_id: 32 },
        });
        const notification = { entity_type: type, entity_id: 42 };
        assert.equal(canOpenNotification(notification), true);
        assert.equal(await resolveNotificationRoute(notification),
            `/projects/7/prjBlocks/32/${resource}?focus=42`);
        assert.deepEqual(calls, [[`/${resource}/getById/42`, 'GET']]);
    }
});

test('task and write-off notifications work without route parameters', async () => {
    const { resolveNotificationRoute, calls } = fixture({ id: 42, project_id: 7 });
    assert.equal(await resolveNotificationRoute({ entity_type: 'task', entity_id: 42 }),
        '/projects/7/tasks?focus=42');
    for (const type of ['material_write_off', 'mbp_write_off', 'processing_write_off']) {
        assert.equal(await resolveNotificationRoute({ entity_type: type, entity_id: 42 }),
            `/projects/7/warehouses?focus=42&writeOff=${type}`);
    }
    assert.deepEqual(calls, [
        ['/tasks/getById/42', 'GET'],
        ['/materialWriteOffs/getById/42', 'GET'],
        ['/mbpWriteOffs/getById/42', 'GET'],
        ['/materialProcessingWriteOffs/getById/42', 'GET'],
    ]);
});

test('unknown entities and invalid identifiers never trigger a lookup', async () => {
    const { resolveNotificationRoute, calls } = fixture();
    assert.equal(await resolveNotificationRoute({ entity_type: 'constructor', entity_id: 42 }), null);
    assert.equal(await resolveNotificationRoute({ entity_type: 'task', entity_id: -1 }), null);
    assert.deepEqual(calls, []);
});
