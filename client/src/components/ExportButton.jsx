// "Export CSV" button. Admins only: the server refuses everyone else, so staff never see it.
import { useState } from 'react';
import { download } from '@/api/client';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui';
import { errorText, useToast } from '@/components/Toast';
import { useAuth } from '@/context/AuthContext';

export default function ExportButton({ path, query, label = 'Export CSV' }) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (user?.role !== 'admin') return null;

  const run = async () => {
    setBusy(true);
    try {
      const name = await download(path, query);
      toast.success(`Downloaded ${name}`);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="secondary" size="lg" icon={Download} onClick={run} disabled={busy} data-testid="export-csv">
      {busy ? 'Preparing…' : label}
    </Button>
  );
}
