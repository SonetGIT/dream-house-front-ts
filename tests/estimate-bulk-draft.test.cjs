const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname,
    '../src/features/projects/pto/projectBlocks/estimatess/estimateItems/estimateBulkDraft.ts',
), 'utf8');
const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const exported = {};
vm.runInNewContext(outputText, { exports: exported });
const { estimateBulkPayload, invalidEstimateBulkFields, readEstimateBulkDraft } = exported;

const material = {
    id: 'row-1',
    material_estimate_id: 35,
    item_type: 1,
    entry_type: 1,
    stage_id: 7,
    subsection_id: 8,
    material_type: 9,
    material_id: 10,
    unit_of_measure: 2,
    currency: 1,
    quantity_planned: 0.5,
    coefficient: 1,
    currency_rate: 1,
    price: 25,
    comment: '',
};

test('bulk estimate rows require positive finite values and permit an empty note', () => {
    assert.equal(invalidEstimateBulkFields(material, 'material').length, 0);
    for (const field of ['quantity_planned', 'coefficient', 'currency_rate', 'price']) {
        for (const value of [0, -1, Infinity, NaN]) {
            assert.equal(invalidEstimateBulkFields({ ...material, [field]: value }, 'material').length, 1);
        }
    }
    const service = { ...material, item_type: 2, service_type: 11, service_id: 12 };
    assert.equal(invalidEstimateBulkFields(service, 'service').length, 0);
    assert.match(invalidEstimateBulkFields({ ...service, subsection_id: null, service_id: 0 }, 'service').join(', '), /Услуга, Подэтап/);
    assert.equal(Object.hasOwn(estimateBulkPayload(material), 'id'), false);
    assert.equal(estimateBulkPayload(material).comment, '');
});

test('a 60-row draft restores unfinished lines only for its own estimate and kind', () => {
    const rows = Array.from({ length: 60 }, (_, index) => ({
        ...material, id: `row-${index + 1}`, price: index === 59 ? 0 : material.price,
    }));
    const saved = JSON.stringify(rows);
    const restored = readEstimateBulkDraft(saved, 35, 'material');
    assert.equal(restored.length, 60);
    assert.equal(restored[59].price, 0);
    assert.equal(invalidEstimateBulkFields(restored[59], 'material').length, 1);
    assert.equal(readEstimateBulkDraft(saved, 36, 'material'), null);
    assert.equal(readEstimateBulkDraft(saved, 35, 'service'), null);
    assert.equal(readEstimateBulkDraft('{broken', 35, 'material'), null);
});
