import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { scoreInspection, validateAnswers, type Answer, type AnswerInput } from '@auditrail/shared';
import { Card, Empty, Field } from '../components/ui';
import { db, type Draft } from '../db/local';
import { GRADE_TONE, today, useRegion } from '../hooks/useRegion';
import { syncManager } from '../sync/manager';

export function Inspect() {
  const { code, data, actorId } = useRegion();
  const nav = useNavigate();
  const draft = useLiveQuery(() => db.drafts.get('current'), []);
  const [siteCode, setSiteCode] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  if (!data) return null;
  const template = data.templates.find((t) => t.id === draft?.templateId) ?? data.templates[0];
  if (!template) return <Card><Empty>No checklist synced yet.</Empty></Card>;

  if (!draft) {
    return (
      <Card title="Start inspection">
        <Field label="Site"><select value={siteCode} onChange={(e) => setSiteCode(e.target.value)}><option value="">Select…</option>{data.sites.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></Field>
        <p className="muted">Checklist: {template.title} v{template.version} · {template.items.length} items</p>
        <button className="primary" disabled={!siteCode} onClick={() => void db.drafts.put({ id: 'current', siteCode, templateId: template.id, answers: {} })}>Start</button>
      </Card>
    );
  }

  const answers = Object.values(draft.answers);
  const set = (itemCode: string, patch: Partial<AnswerInput>) => {
    const prev = draft.answers[itemCode] ?? { itemCode, answer: 'YES' as Answer, comment: '', evidenceRef: null };
    const next: Draft = { ...draft, answers: { ...draft.answers, [itemCode]: { ...prev, ...patch } } };
    void db.drafts.put(next);
  };
  const score = scoreInspection(template.items, answers);
  const sections = [...new Set(template.items.map((i) => i.section))];

  const submit = async () => {
    const errs = validateAnswers(template.items, answers);
    setErrors(errs);
    if (errs.length) return;
    const id = crypto.randomUUID();
    const payload = { id, regionCode: code, siteCode: draft.siteCode, templateCode: template.code, templateVersion: template.version, inspectedOn: today(), answers };
    await db.transaction('rw', [db.inspections, db.drafts, db.outbox], async () => {
      await db.inspections.add({ ...payload, inspector: actorId, scoreBps: score.scoreBps, grade: score.grade, criticalFailures: score.criticalFailures, _pending: 1 });
      await db.drafts.delete('current');
      await syncManager.enqueue('inspection', 'submit', payload, { table: 'inspections', id });
    });
    // Non-conformances are created by the server and arrive with the next pull.
    nav('/');
  };

  return (
    <>
      <Card title={`${data.sites.find((s) => s.code === draft.siteCode)?.name} · ${template.title}`} actions={<span className={`tag ${GRADE_TONE[score.grade]}`}>{score.grade} {(score.scoreBps / 100).toFixed(0)}%</span>}>
        <p className="muted">{answers.length}/{template.items.length} answered · draft saved on this device</p>
      </Card>
      {sections.map((sec) => (
        <Card key={sec} title={sec}>
          {template.items.filter((i) => i.section === sec).map((i) => {
            const a = draft.answers[i.code];
            return (
              <div key={i.code} style={{ borderBottom: '1px solid var(--border)', padding: '0.6rem 0' }}>
                <p style={{ margin: '0 0 0.4rem' }}>{i.question} {i.critical && <span className="tag tag-danger">critical</span>} <span className="muted">w{i.weight}</span></p>
                <div className="row">
                  {(['YES', 'NO', 'NA'] as Answer[]).filter((x) => x !== 'NA' || !i.critical).map((x) => (
                    <button key={x} className={a?.answer === x ? 'primary' : ''} style={{ flex: 1 }} onClick={() => set(i.code, { answer: x })}>{x === 'NA' ? 'N/A' : x}</button>
                  ))}
                </div>
                {a?.answer === 'NO' && (
                  <div className="form" style={{ marginTop: '0.4rem' }}>
                    <input placeholder="Finding (what, where)" value={a.comment} onChange={(e) => set(i.code, { comment: e.target.value })} />
                    <input placeholder="Evidence ref (EVID_…)" value={a.evidenceRef ?? ''} onChange={(e) => set(i.code, { evidenceRef: e.target.value.toUpperCase() || null })} />
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      ))}
      <Card>
        {errors.map((e) => <p key={e} className="error">{e}</p>)}
        <div className="row">
          <button className="primary" style={{ flex: 1 }} onClick={() => void submit()}>Complete inspection</button>
          <button className="danger" onClick={() => confirm('Discard this draft?') && void db.drafts.delete('current')}>Discard</button>
        </div>
        <p className="muted">Photos stay in your evidence system; reference them with EVID_ codes.</p>
      </Card>
    </>
  );
}
