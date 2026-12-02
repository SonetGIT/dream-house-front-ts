import { useState } from 'react';
import { parseNumber } from '@/utils/parseNumber';

export default function EstimateBulkNumberInput({ value, onChange }: {
    value: number;
    onChange: (value: number) => void;
}) {
    const [text, setText] = useState<string | null>(null);

    return (
        <input
            type="text"
            inputMode="decimal"
            value={text ?? value}
            onFocus={() => setText(value === 0 ? '' : String(value))}
            onChange={(event) => {
                const next = event.target.value;
                setText(next);
                onChange(parseNumber(next));
            }}
            onBlur={() => setText(null)}
            className="w-full px-2 py-1.5 border rounded text-right"
        />
    );
}
