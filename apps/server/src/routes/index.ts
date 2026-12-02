import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool';
import { ah } from '../http/context';

export const domainRouter = Router();

/** Site league table: last grade, average score, open and overdue NCs. */
domainRouter.get(
  '/reports/sites',
  ah(async (req, res) => {
    const { region } = z.object({ region: z.string() }).parse(req.query);
    const rows = await pool.query(
      `SELECT s.code, s.name,
              (SELECT grade FROM inspections i WHERE i.site_code = s.code ORDER BY inspected_on DESC LIMIT 1) AS last_grade,
              (SELECT ROUND(AVG(score_bps) / 100, 1) FROM inspections i WHERE i.site_code = s.code) AS avg_score,
              (SELECT COUNT(*) FROM non_conformances n WHERE n.site_code = s.code AND n.status <> 'VERIFIED') AS open_ncs,
              (SELECT COUNT(*) FROM non_conformances n WHERE n.site_code = s.code AND n.status <> 'VERIFIED' AND n.due_date < CURDATE()) AS overdue_ncs
       FROM sites s WHERE s.region_code = ? ORDER BY overdue_ncs DESC, open_ncs DESC`,
      [region],
    );
    res.json({ region, rows });
  }),
);

/** Most frequent findings per checklist item (where to focus training). */
domainRouter.get(
  '/reports/top-findings',
  ah(async (req, res) => {
    const { region } = z.object({ region: z.string() }).parse(req.query);
    const rows = await pool.query(
      `SELECT item_code, severity, COUNT(*) AS findings, SUM(reopen_count) AS reopened
       FROM non_conformances WHERE region_code = ? GROUP BY item_code, severity ORDER BY findings DESC LIMIT 20`,
      [region],
    );
    res.json({ region, rows });
  }),
);
