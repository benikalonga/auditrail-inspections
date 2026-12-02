import { useLiveQuery } from 'dexie-react-hooks';
import { isOverdue, siteRisk } from '@auditrail/shared';
import { db } from '../db/local';
import { useScope } from './useScope';

export const today = () => new Date().toISOString().slice(0, 10);

export function useRegion() {
  const scope = useScope();
  const data = useLiveQuery(async () => {
    const sites = await db.sites.where('regionCode').equals(scope.code).toArray();
    const inspections = await db.inspections.where('regionCode').equals(scope.code).reverse().sortBy('inspectedOn');
    const ncs = await db.ncs.where('regionCode').equals(scope.code).toArray();
    const templates = (await db.templates.toArray()).sort((a, b) => b.version - a.version);
    const latestTemplates = templates.filter((t, i) => templates.findIndex((x) => x.code === t.code) === i);
    const ranked = sites
      .map((s) => {
        const last = inspections.find((i) => i.siteCode === s.code);
        const open = ncs.filter((n) => n.siteCode === s.code && n.status !== 'VERIFIED').map((n) => ({ severity: n.severity, overdue: isOverdue(n, today()) }));
        return { site: s, last, open, risk: siteRisk(last?.grade ?? null, open) };
      })
      .sort((a, b) => b.risk - a.risk);
    return { sites, inspections, ncs, templates: latestTemplates, ranked };
  }, [scope.code]);
  return { ...scope, data };
}

export const GRADE_TONE = { GREEN: 'tag-ok', AMBER: 'tag-warn', RED: 'tag-danger', FAIL: 'tag-danger' } as const;
