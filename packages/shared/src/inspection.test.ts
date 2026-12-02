import { describe, expect, it } from 'vitest';
import { isOverdue, ncTerms, scoreInspection, siteRisk, validateAnswers, type AnswerInput, type ChecklistItem } from './inspection';

const items: ChecklistItem[] = [
  { code: 'PPE1', section: 'PPE', question: 'Hard hats worn?', weight: 3, critical: false },
  { code: 'FIRE1', section: 'Fire', question: 'Extinguishers inspected?', weight: 2, critical: false },
  { code: 'ELEC1', section: 'Electrical', question: 'Lock-out/tag-out applied?', weight: 5, critical: true },
  { code: 'HK1', section: 'Housekeeping', question: 'Walkways clear?', weight: 1, critical: false },
];
const a = (itemCode: string, answer: AnswerInput['answer'], comment = ''): AnswerInput => ({ itemCode, answer, comment, evidenceRef: null });

describe('validateAnswers', () => {
  it('requires every item, comments on NO and forbids N/A on critical items', () => {
    expect(validateAnswers(items, [a('PPE1', 'YES'), a('FIRE1', 'NO'), a('ELEC1', 'NA')])).toEqual([
      'FIRE1: describe the finding', 'ELEC1 is critical and cannot be N/A', 'HK1 is not answered',
    ]);
    expect(validateAnswers(items, [a('PPE1', 'YES'), a('FIRE1', 'YES'), a('ELEC1', 'YES'), a('HK1', 'NA'), a('X9', 'YES')])).toEqual(['X9 is not on this checklist']);
  });
});

describe('scoreInspection', () => {
  it('weights answers and ignores N/A', () => {
    const s = scoreInspection(items, [a('PPE1', 'YES'), a('FIRE1', 'NO', 'Expired tag'), a('ELEC1', 'YES'), a('HK1', 'NA')]);
    expect(s).toEqual({ scoreBps: 8_000, grade: 'AMBER', criticalFailures: [], findings: ['FIRE1'] });
  });
  it('fails on any critical finding regardless of score', () => {
    const s = scoreInspection(items, [a('PPE1', 'YES'), a('FIRE1', 'YES'), a('ELEC1', 'NO', 'No LOTO'), a('HK1', 'YES')]);
    expect(s.grade).toBe('FAIL');
    expect(s.scoreBps).toBe(5_454);
  });
});

describe('CAPA', () => {
  it('sets severity and due dates, detects overdue items and ranks site risk', () => {
    expect(ncTerms(items[2]!, '2026-12-01')).toEqual({ severity: 'HIGH', dueDate: '2026-12-08' });
    expect(ncTerms(items[0]!, '2026-12-01')).toEqual({ severity: 'MEDIUM', dueDate: '2026-12-31' });
    expect(isOverdue({ status: 'OPEN', dueDate: '2026-12-08' }, '2026-12-09')).toBe(true);
    expect(isOverdue({ status: 'VERIFIED', dueDate: '2026-12-08' }, '2026-12-09')).toBe(false);
    expect(siteRisk('AMBER', [{ severity: 'HIGH', overdue: true }, { severity: 'MEDIUM', overdue: false }])).toBe(3 + 6 + 1);
  });
});
