import { useEffect, useState } from 'react';
import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { useAppSelector } from '@/app/store';
import type { ReferenceResult } from '@/features/reference/referenceSlice';
import MaterialWriteOffTable from './materialWriteOffs/MaterialWriteOffTable';
import MbpWriteOffTable from './mbpWriteOffs/MbpWriteOffTable';
import ProcessingWriteOffTable from './materialProcessingWriteOffs/ProcessingWriteOffTable';
import { fetchWriteOffDetail, type WriteOffType } from './writeOffDetails';

interface Props {
    type: WriteOffType;
    id: number;
    projectId: number;
    refs: Record<string, ReferenceResult>;
    onClose: () => void;
}

const titles: Record<WriteOffType, string> = {
    material_write_off: 'Списание материалов по АВР',
    mbp_write_off: 'Списание МБП',
    processing_write_off: 'Списание в переработку',
};

async function loadWriteOff(type: WriteOffType, id: number) {
    switch (type) {
        case 'material_write_off':
            return { type, item: await fetchWriteOffDetail(type, id) };
        case 'mbp_write_off':
            return { type, item: await fetchWriteOffDetail(type, id) };
        case 'processing_write_off':
            return { type, item: await fetchWriteOffDetail(type, id) };
    }
}

export default function FocusedWriteOffDialog({ type, id, projectId, refs, onClose }: Props) {
    const currentUser = useAppSelector((state) => state.auth.user);
    const [result, setResult] = useState<Awaited<ReturnType<typeof loadWriteOff>> | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        void loadWriteOff(type, id).then((data) => {
            if (!active) return;
            if (Number(data.item.project_id) !== projectId || data.item.deleted) {
                setError('Списание не найдено в этом объекте');
                return;
            }
            setResult(data);
        }).catch(() => {
            if (active) setError('Не удалось загрузить списание');
        });
        return () => { active = false; };
    }, [type, id, projectId]);

    return (
        <Dialog open onClose={onClose} maxWidth="lg" fullWidth aria-labelledby="focused-write-off-title">
            <DialogTitle id="focused-write-off-title">{titles[type]} № {id}</DialogTitle>
            <DialogContent dividers>
                {error && <Alert severity="error">{error}</Alert>}
                {!result && !error && <CircularProgress aria-label="Загрузка списания" size={24} />}
                {result?.type === 'material_write_off' && (
                    <MaterialWriteOffTable data={[result.item]} refs={refs} currentUser={currentUser} initialOpenId={id} />
                )}
                {result?.type === 'mbp_write_off' && (
                    <MbpWriteOffTable data={[result.item]} refs={refs} currentUser={currentUser} initialOpenId={id} />
                )}
                {result?.type === 'processing_write_off' && (
                    <ProcessingWriteOffTable data={[result.item]} refs={refs} currentUser={currentUser} initialOpenId={id} />
                )}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Закрыть</Button>
            </DialogActions>
        </Dialog>
    );
}
