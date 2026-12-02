import { Card, Empty, PendingTag, Stat } from '../components/ui';
import { GRADE_TONE, useRegion } from '../hooks/useRegion';

export function Home() {
  const { code, data } = useRegion();
  if (!data) return null;
  const open = data.ranked.reduce((a, r) => a + r.open.length, 0);
  const overdue = data.ranked.reduce((a, r) => a + r.open.filter((o) => o.overdue).length, 0);
  return (
    <>
      <Card title={`Region ${code}`}>
        <div className="grid">
          <Stat label="Sites" value={data.sites.length} />
          <Stat label="Inspections" value={data.inspections.length} />
          <Stat label="Open actions" value={open} tone={open ? 'warn' : 'ok'} />
          <Stat label="Overdue actions" value={overdue} tone={overdue ? 'danger' : 'ok'} />
        </div>
      </Card>
      <Card title="Sites by risk">
        {data.ranked.length === 0 && <Empty>No sites synced.</Empty>}
        <ul className="list">
          {data.ranked.map(({ site, last, open: o, risk }) => (
            <li key={site.code}>
              <div>
                <strong>{site.name}</strong> {last && <span className={`tag ${GRADE_TONE[last.grade]}`}>{last.grade} {(last.scoreBps / 100).toFixed(0)}%</span>} {last && <PendingTag pending={last._pending} />}
                <p className="muted">{last ? `Last inspected ${last.inspectedOn} by ${last.inspector}` : 'Never inspected'} · {o.length} open action(s)</p>
              </div>
              <span className={`tag ${risk >= 10 ? 'tag-danger' : risk >= 4 ? 'tag-warn' : 'tag-ok'}`}>risk {risk}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
