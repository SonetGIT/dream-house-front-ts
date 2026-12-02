import type { EnumItem } from '@/features/reference/referenceService';

export function purchaseCurrencyCode(currency?: EnumItem) {
    const code = String(currency?.code ?? '').trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code)) return code;
    const name = String(currency?.name ?? '').trim().toLowerCase();
    if (name === 'сом' || name === 'kgs' || name === 'кыргызский сом') return 'KGS';
    const nameCode = name.match(/\b[A-Z]{3}\b/i)?.[0];
    return nameCode?.toUpperCase();
}
