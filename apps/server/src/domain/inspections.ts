import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { codeSchema, idSchema, inspectionSchema, ncTerms, scoreInspection, validateAnswers, type ChecklistItem } from '@auditrail/shared';
import { parseJson, type Conn } from '../db/pool';
import { DomainError, NotFoundError, invariant } from '../errors';
import type { RequestContext } from '../http/context';
import type { Change, CommandRegistry } from '../sync/engine';

const INSPECTOR = 'INSPECTOR';
const MANAGER = 'HSE_MANAGER';

function requireRole(ctx: RequestContext, ...roles: string[]): void {
  if (!roles.some((r) => ctx.roles.includes(r))) throw new DomainError(`Requires role ${roles.join(' or ')}`, 'FORBIDDEN');
}
function requireScope(ctx: RequestContext, region: string): void {
  if (!ctx.scopes.includes(region)) throw new DomainError(`Device is not scoped to region ${region}`, 'FORBIDDEN');
}
async function ncChange(conn: Conn, id: string): Promise<Change> {
  const [n] = await conn.query('SELECT * FROM non_conformances WHERE id = ?', [id]);
  return {
    entity: 'nc', id, scope: n.region_code,
    data: { id, regionCode: n.region_code, inspectionId: n.inspection_id, siteCode: n.site_code, itemCode: n.item_code, finding: n.finding, severity: n.severity, ownerCode: n.owner_code, dueDate: n.due_date, status: n.status, actionTaken: n.action_taken, actionEvidence: n.action_evidence, submittedBy: n.submitted_by, verifiedBy: n.verified_by, reopenCount: Number(n.reopen_count) },
  };
}
async function lockNc(conn: Conn, id: string, ctx: RequestContext) {
  const [n] = await conn.query('SELECT * FROM non_conformances WHERE id = ? FOR UPDATE', [id]);
  if (!n) throw new NotFoundError('Non-conformance');
  requireScope(ctx, n.region_code);
  return n;
}

const templateSchema = z.object({
  code: codeSchema,
  title: z.string().min(3).max(120),
  items: z.array(z.object({ code: z.string().regex(/^[A-Z0-9]{2,16}$/), section: z.string().min(2).max(60), question: z.string().min(5).max(200), weight: z.number().int().min(1).max(10), critical: z.boolean() })).min(1).max(300),
});
const actionSchema = z.object({ id: idSchema, actionTaken: z.string().min(10).max(500), evidenceRef: z.string().regex(/^EVID_[A-Z0-9_-]{3,40}$/).nullable() });
const verifySchema = z.object({ id: idSchema, decision: z.enum(['VERIFY', 'REOPEN']), note: z.string().max(200).default('') });

export const inspectionCommands: CommandRegistry = {
  /** Publishing creates a new version; inspections keep the version they were performed against. */
  async 'template.publish'(conn, raw, ctx) {
    requireRole(ctx, MANAGER);
    const d = templateSchema.parse(raw);
    const codes = d.items.map((i) => i.code);
    invariant(new Set(codes).size === codes.length, 'Item codes must be unique');
    const [last] = await conn.query('SELECT MAX(version) AS v FROM checklist_templates WHERE code = ? FOR UPDATE', [d.code]);
    const version = Number(last?.v ?? 0) + 1;
    await conn.query('UPDATE checklist_templates SET active = 0 WHERE code = ?', [d.code]);
    await conn.query('INSERT INTO checklist_templates (code, version, title, items, published_by) VALUES (?, ?, ?, ?, ?)', [d.code, version, d.title, JSON.stringify(d.items), ctx.actorId]);
    return [{ entity: 'template', id: `${d.code}:${version}`, data: { id: `${d.code}:${version}`, code: d.code, version, title: d.title, items: d.items, active: true } }];
  },

  /** A complete inspection captured offline; scoring and NC creation happen again on the server. */
  async 'inspection.submit'(conn, raw, ctx) {
    requireRole(ctx, INSPECTOR, MANAGER);
    const d = inspectionSchema.parse(raw);
    requireScope(ctx, d.regionCode);
    const [site] = await conn.query('SELECT * FROM sites WHERE code = ? AND region_code = ?', [d.siteCode, d.regionCode]);
    invariant(site, `Site ${d.siteCode} is not in region ${d.regionCode}`);
    invariant(d.inspectedOn <= new Date().toISOString().slice(0, 10), 'Inspection date cannot be in the future');
    const [tpl] = await conn.query('SELECT * FROM checklist_templates WHERE code = ? AND version = ?', [d.templateCode, d.templateVersion]);
    invariant(tpl, 'Unknown checklist version');
    const items = parseJson<ChecklistItem[]>(tpl.items);
    const errors = validateAnswers(items, d.answers);
    if (errors.length) throw new DomainError(errors.join('; '));
    const s = scoreInspection(items, d.answers);
    await conn.query('INSERT INTO inspections (id, region_code, site_code, template_code, template_version, inspected_on, inspector, answers, score_bps, grade) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
      d.id, d.regionCode, d.siteCode, d.templateCode, d.templateVersion, d.inspectedOn, ctx.actorId, JSON.stringify(d.answers), s.scoreBps, s.grade,
    ]);
    const changes: Change[] = [{ entity: 'inspection', id: d.id, scope: d.regionCode, data: { ...d, inspector: ctx.actorId, scoreBps: s.scoreBps, grade: s.grade, criticalFailures: s.criticalFailures } }];
    for (const code of s.findings) {
      const item = items.find((i) => i.code === code)!;
      const answer = d.answers.find((x) => x.itemCode === code)!;
      const t = ncTerms(item, d.inspectedOn);
      const id = randomUUID();
      await conn.query('INSERT INTO non_conformances (id, region_code, inspection_id, site_code, item_code, finding, severity, owner_code, due_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
        id, d.regionCode, d.id, d.siteCode, code, `${item.question} - ${answer.comment}`.slice(0, 500), t.severity, site.owner_code, t.dueDate,
      ]);
      changes.push(await ncChange(conn, id));
    }
    return changes;
  },

  async 'nc.submitAction'(conn, raw, ctx) {
    requireRole(ctx, INSPECTOR, MANAGER);
    const d = actionSchema.parse(raw);
    const n = await lockNc(conn, d.id, ctx);
    invariant(n.status === 'OPEN', `Non-conformance is ${n.status}`);
    invariant(n.severity !== 'HIGH' || d.evidenceRef, 'High-severity actions need an evidence reference');
    await conn.query("UPDATE non_conformances SET status = 'ACTION_SUBMITTED', action_taken = ?, action_evidence = ?, submitted_by = ? WHERE id = ?", [d.actionTaken, d.evidenceRef, ctx.actorId, d.id]);
    return [await ncChange(conn, d.id)];
  },

  /** Verification by an HSE manager other than the person who submitted the action. */
  async 'nc.verify'(conn, raw, ctx) {
    requireRole(ctx, MANAGER);
    const d = verifySchema.parse(raw);
    const n = await lockNc(conn, d.id, ctx);
    invariant(n.status === 'ACTION_SUBMITTED', 'Nothing to verify');
    invariant(n.submitted_by !== ctx.actorId, 'Four-eyes rule: you submitted this action');
    if (d.decision === 'VERIFY') await conn.query("UPDATE non_conformances SET status = 'VERIFIED', verified_by = ? WHERE id = ?", [ctx.actorId, d.id]);
    else {
      invariant(d.note.trim().length >= 5, 'Explain why the action is not effective');
      await conn.query("UPDATE non_conformances SET status = 'OPEN', reopen_count = reopen_count + 1, action_taken = CONCAT('REOPENED: ', ?, ' | ', action_taken) WHERE id = ?", [d.note, d.id]);
    }
    return [await ncChange(conn, d.id)];
  },
};
