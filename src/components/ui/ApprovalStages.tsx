import { formatDateTime } from '@/utils/formatDateTime';

interface ApprovalStage {
    label: string;
    approved?: boolean | null;
    userId?: number | null;
    approvedTime?: string | null;
}

export function ApprovalStagesHeader() {
    return (
        <th className="px-4 py-3 text-center border-l bg-blue-50 w-[900px]">
            <div className="text-xs font-semibold text-blue-700 uppercase">
                Этап согласования
            </div>
        </th>
    );
}

export function ApprovalStagesCell({ stages, lookupUser }: {
    stages: ApprovalStage[];
    lookupUser: (id: number) => string;
}) {
    return (
        <td className="px-2 py-2 text-sm text-center text-gray-900 border-l">
            <div
                className="grid gap-3 text-xs"
                style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}
            >
                {stages.map(({ label, approved, userId, approvedTime }) => {
                    const name = userId ? lookupUser(userId) : '—';
                    const date = formatDateTime(approvedTime);
                    const status = approved === true ? `✔ ${date || 'Подписано'}`
                        : approved === false ? `✖ ${date}` : '⏳ Ожидает';
                    const color = approved === true ? 'text-green-600'
                        : approved === false ? 'text-red-500' : 'text-gray-400';
                    return (
                        <div key={label} className="space-y-0.5 text-left" title={`${name} · ${status}`}>
                            <div className="flex items-center gap-1 pl-1 font-medium text-gray-700">
                                <span className="min-w-0 text-xs">{label}</span>
                            </div>
                            <div className="text-[0.75rem] text-gray-500 italic truncate pl-1">
                                {name}
                            </div>
                            <div className={`text-[0.75rem] pl-1 whitespace-nowrap ${color}`}>
                                {status}
                            </div>
                        </div>
                    );
                })}
            </div>
        </td>
    );
}
