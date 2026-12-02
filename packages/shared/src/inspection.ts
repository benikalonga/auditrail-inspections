import { z } from 'zod';
import { codeSchema, idSchema, isoDateSchema } from './sync';

/** Weighted HSE checklist scoring, critical items, non-conformance generation and CAPA timing. */
export interface ChecklistItem { code: string; section: string; question: string; weight: number; critical: boolean }
export type Answer = 'YES' | 'NO' | 'NA';
export interface AnswerInput { itemCode: string; answer: Answer; comment: string; evidenceRef: string | null }
export type Grade = 'GREEN' | 'AMBER' | 'RED' | 'FAIL';

export function addDays(d: string, n: number): string {
  return new Date(Date.parse(d + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
}

/** All items answered, a comment on every NO, NA not allowed on critical items. */
export function validateAnswers(items: ChecklistItem[], answers: AnswerInput[]): string[] {
  const errors: string[] = [];
  for (const it of items) {
    const a = answers.find((x) => x.itemCode === it.code);
    if (!a) errors.push(`${it.code} is not answered`);
    else if (a.answer === 'NO' && a.comment.trim().length < 5) errors.push(`${it.code}: describe the finding`);
    else if (a.answer === 'NA' && it.critical) errors.push(`${it.code} is critical and cannot be N/A`);
  }
  for (const a of answers) if (!items.some((i) => i.code === a.itemCode)) errors.push(`${a.itemCode} is not on this checklist`);
  return errors;
}

export interface Score { scoreBps: number; grade: Grade; criticalFailures: string[]; findings: string[] }

/** Score = weight of YES ÷ weight of answered (non-NA) items; any critical NO fails the inspection. */
export function scoreInspection(items: ChecklistItem[], answers: AnswerInput[]): Score {
  let earned = 0;
  let possible = 0;
  const findings: string[] = [];
  const criticalFailures: string[] = [];
  for (const it of items) {
    const a = answers.find((x) => x.itemCode === it.code);
    if (!a || a.answer === 'NA') continue;
    possible += it.weight;
    if (a.answer === 'YES') earned += it.weight;
    else {
      findings.push(it.code);
      if (it.critical) criticalFailures.push(it.code);
    }
  }
  const scoreBps = possible ? Math.floor((earned * 10_000) / possible) : 10_000;
  const grade: Grade = criticalFailures.length ? 'FAIL' : scoreBps >= 9_000 ? 'GREEN' : scoreBps >= 7_500 ? 'AMBER' : 'RED';
  return { scoreBps, grade, criticalFailures, findings };
}

export type Severity = 'HIGH' | 'MEDIUM';
export const CAPA_DAYS: Record<Severity, number> = { HIGH: 7, MEDIUM: 30 };

export function ncTerms(item: ChecklistItem, inspectedOn: string): { severity: Severity; dueDate: string } {
  const severity: Severity = item.critical ? 'HIGH' : 'MEDIUM';
  return { severity, dueDate: addDays(inspectedOn, CAPA_DAYS[severity]) };
}

export type NcStatus = 'OPEN' | 'ACTION_SUBMITTED' | 'VERIFIED';
export function isOverdue(nc: { status: NcStatus; dueDate: string }, today: string): boolean {
  return nc.status !== 'VERIFIED' && nc.dueDate < today;
}

/** Site risk: last grade weight + open NCs (high count double) + overdue NCs (triple). */
export function siteRisk(lastGrade: Grade | null, open: Array<{ severity: Severity; overdue: boolean }>): number {
  const g = { GREEN: 0, AMBER: 3, RED: 6, FAIL: 10 }[lastGrade ?? 'GREEN'];
  return g + open.reduce((a, n) => a + (n.severity === 'HIGH' ? 2 : 1) * (n.overdue ? 3 : 1), 0);
}

export const inspectionSchema = z.object({
  id: idSchema,
  regionCode: codeSchema,
  siteCode: codeSchema,
  templateCode: codeSchema,
  templateVersion: z.number().int().positive(),
  inspectedOn: isoDateSchema,
  answers: z.array(z.object({ itemCode: z.string().min(1).max(16), answer: z.enum(['YES', 'NO', 'NA']), comment: z.string().max(500).default(''), evidenceRef: z.string().regex(/^EVID_[A-Z0-9_-]{3,40}$/).nullable() })).min(1).max(300),
});
