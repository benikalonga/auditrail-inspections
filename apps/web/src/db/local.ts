import type { Table } from 'dexie';
import type { AnswerInput, ChecklistItem, Grade, NcStatus, Severity } from '@auditrail/shared';
import { BASE_STORES, BaseDb, type Pending } from './base';

export interface Region { id: string; code: string; name: string }
export interface Site { id: string; code: string; regionCode: string; name: string; ownerCode: string; locationRef: string }
export interface Template { id: string; code: string; version: number; title: string; items: ChecklistItem[]; active: boolean }
export interface Inspection extends Pending { id: string; regionCode: string; siteCode: string; templateCode: string; templateVersion: number; inspectedOn: string; answers: AnswerInput[]; inspector: string; scoreBps: number; grade: Grade; criticalFailures: string[] }
export interface Nc extends Pending { id: string; regionCode: string; inspectionId: string; siteCode: string; itemCode: string; finding: string; severity: Severity; ownerCode: string; dueDate: string; status: NcStatus; actionTaken: string | null; actionEvidence: string | null; submittedBy: string | null; verifiedBy: string | null; reopenCount: number }
export interface Draft { id: string; siteCode: string; templateId: string; answers: Record<string, AnswerInput> }

class AuditDb extends BaseDb {
  declare regions: Table<Region, string>;
  declare sites: Table<Site, string>;
  declare templates: Table<Template, string>;
  declare inspections: Table<Inspection, string>;
  declare ncs: Table<Nc, string>;
  declare drafts: Table<Draft, string>;

  constructor() {
    super('auditrail');
    this.version(1).stores({
      ...BASE_STORES,
      regions: 'id', sites: 'id, regionCode', templates: 'id, code', inspections: 'id, regionCode, siteCode, inspectedOn', ncs: 'id, regionCode, siteCode, status', drafts: 'id',
    });
  }
}

export const db = new AuditDb();

export const ENTITY_TABLES: Record<string, string> = { region: 'regions', site: 'sites', template: 'templates', inspection: 'inspections', nc: 'ncs' };
