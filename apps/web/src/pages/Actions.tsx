import { useState } from 'react';
import { isOverdue } from '@auditrail/shared';
import { Card, Empty, PendingTag } from '../components/ui';
import { db, type Nc } from '../db/local';
import { today, useRegion } from '../hooks/useRegion';
import { syncManager } from '../sync/manager';

export function Actions() {
  const { data, actorId, hasRole } = useRegion();
  const [filter, setFilter] = useState<'OPEN' | 'ACTION_SUBMITTED' | 'VERIFIED'>('OPEN');
  if (!data) return null;
  const list = data.ncs.filter((n) => n.status === filter).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const site = (c: string) => data.sites.find((s) => s.code === c)?.name ?? c;

  const submit = async (n: Nc) => {
    const action = prompt('Corrective action taken (min 10 characters)');
    if (!action || action.length < 10) return;
    const evidence = n.severity === 'HIGH' ? prompt('Evidence reference (EVID_…)')?.toUpperCase() ?? null : null;
    await db.ncs.update(n.id, { status: 'ACTION_SUBMITTED', actionTaken: action, submittedBy: actorId, _pending: 1 });
    await syncManager.enqueue('nc', 'submitAction', { id: n.id, actionTaken: action, evidenceRef: evidence || null });
  };
  const verify = async (n: Nc, decision: 'VERIFY' | 'REOPEN') => {
    const note = decision === 'REOPEN' ? prompt('Why is the action not effective?') ?? '' : '';
    if (decision === 'REOPEN' && note.length < 5) return;
    await db.ncs.update(n.id, { status: decision === 'VERIFY' ? 'VERIFIED' : 'OPEN', _pending: 1 });
    await syncManager.enqueue('nc', 'verify', { id: n.id, decision, note });
  };

  return (
    <Card title="Non-conformances & CAPA" actions={<select value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} style={{ width: 'auto' }}><option value="OPEN">Open</option><option value="ACTION_SUBMITTED">Awaiting verification</option><option value="VERIFIED">Verified</option></select>}>
      {list.length === 0 && <Empty>Nothing here.</Empty>}
      <ul className="list">
        {list.map((n) => (
          <li key={n.id}>
            <div>
              <strong>{site(n.siteCode)} · {n.itemCode}</strong> <span className={`tag ${n.severity === 'HIGH' ? 'tag-danger' : 'tag-warn'}`}>{n.severity}</span> {isOverdue(n, today()) && <span className="tag tag-danger">overdue</span>} <PendingTag pending={n._pending} />
              <p className="muted">{n.finding}</p>
              <p className="muted">Owner {n.ownerCode} · due {n.dueDate}{n.reopenCount ? ` · reopened ${n.reopenCount}×` : ''}</p>
              {n.actionTaken && <p className="muted">Action: {n.actionTaken}</p>}
            </div>
            <div className="row">
              {n.status === 'OPEN' && !n._pending && <button className="primary" onClick={() => void submit(n)}>Submit action</button>}
              {n.status === 'ACTION_SUBMITTED' && hasRole('HSE_MANAGER') && n.submittedBy !== actorId && (
                <>
                  <button className="primary" onClick={() => void verify(n, 'VERIFY')}>Verify</button>
                  <button className="danger" onClick={() => void verify(n, 'REOPEN')}>Reopen</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
