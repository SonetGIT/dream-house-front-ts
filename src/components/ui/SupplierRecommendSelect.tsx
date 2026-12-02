import { MenuItem, Select } from '@mui/material';
import Rating from '@/components/ui/Rating';

export interface SupplierRecommend {
    id: number;
    name: string;
    best_price: number | null;
    avg_rating?: number | null;
}

interface SupplierSelectProps {
    suppliers: SupplierRecommend[];
    value?: number | null;
    disabled?: boolean;
    onChange: (supplier: SupplierRecommend) => void;
}

export default function SupplierRecommendSelect({ suppliers, value, disabled, onChange }: SupplierSelectProps) {
    const selected = suppliers.find((supplier) => Number(supplier.id) === Number(value));

    return (
        <Select
            fullWidth
            size="small"
            displayEmpty
            disabled={disabled}
            value={selected?.id ?? ''}
            inputProps={{ 'aria-label': 'Поставщик' }}
            sx={{ fontSize: '0.875rem', bgcolor: 'white' }}
            renderValue={() => selected?.name ?? 'Выбрать'}
            MenuProps={{ slotProps: { paper: { sx: { maxHeight: 300 } } } }}
            onChange={(event) => {
                const supplier = suppliers.find((option) => Number(option.id) === Number(event.target.value));
                if (supplier) onChange(supplier);
            }}
        >
            {!suppliers.length && <MenuItem disabled value="">Нет данных</MenuItem>}
            {suppliers.map((supplier) => (
                <MenuItem key={supplier.id} value={supplier.id}>
                    <span className="flex items-center gap-2">
                        {supplier.name}
                        {supplier.avg_rating != null && <Rating value={supplier.avg_rating} size="sm" />}
                    </span>
                </MenuItem>
            ))}
        </Select>
    );
}
