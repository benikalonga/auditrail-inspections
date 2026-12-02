import { emit } from '../sync/engine';
import { pool, withTx } from './pool';

/** Placeholder region, sites (owners are staff codes) and a general site-safety checklist. */
const REGION = { code: 'REGION_001', name: 'REGION_NAME' };
const SITES = [['SITE_WAREHOUSE_01', 'Warehouse 01', 'SUPERVISOR_001'], ['SITE_PLANT_02', 'Plant 02', 'SUPERVISOR_002'], ['SITE_DEPOT_03', 'Depot 03', 'SUPERVISOR_003']] as const;
const ITEMS = [
  ['PPE01', 'PPE', 'Required PPE worn by everyone in the area', 3, false],
  ['PPE02', 'PPE', 'PPE in good condition and stored correctly', 1, false],
  ['FIR01', 'Fire', 'Extinguishers present, accessible and inspected', 3, false],
  ['FIR02', 'Fire', 'Emergency exits unobstructed and signed', 5, true],
  ['ELE01', 'Electrical', 'Lock-out / tag-out applied during maintenance', 5, true],
  ['ELE02', 'Electrical', 'No damaged cables or overloaded sockets', 2, false],
  ['WAH01', 'Work at height', 'Fall protection used above 2 m', 5, true],
  ['HKP01', 'Housekeeping', 'Walkways clear and spills cleaned', 2, false],
  ['CHE01', 'Chemicals', 'Chemicals labelled with safety data sheets available', 3, false],
  ['FAD01', 'First aid', 'First-aid kit stocked and trained first aider on shift', 2, false],
] as const;

async function main(): Promise<void> {
  await withTx(async (conn) => {
    await conn.query('INSERT IGNORE INTO regions (code, name) VALUES (?, ?)', [REGION.code, REGION.name]);
    await emit(conn, [{ entity: 'region', id: REGION.code, scope: REGION.code, data: { id: REGION.code, ...REGION } }]);
    for (const [code, name, owner] of SITES) {
      await conn.query('INSERT IGNORE INTO sites (code, region_code, name, owner_code) VALUES (?, ?, ?, ?)', [code, REGION.code, name, owner]);
      await emit(conn, [{ entity: 'site', id: code, scope: REGION.code, data: { id: code, code, regionCode: REGION.code, name, ownerCode: owner, locationRef: 'SITE_ADDRESS' } }]);
    }
    const items = ITEMS.map(([code, section, question, weight, critical]) => ({ code, section, question, weight, critical }));
    await conn.query('INSERT IGNORE INTO checklist_templates (code, version, title, items, published_by) VALUES (?, 1, ?, ?, ?)', ['GENERAL_SAFETY', 'General site safety', JSON.stringify(items), 'SYSTEM']);
    await emit(conn, [{ entity: 'template', id: 'GENERAL_SAFETY:1', data: { id: 'GENERAL_SAFETY:1', code: 'GENERAL_SAFETY', version: 1, title: 'General site safety', items, active: true } }]);
  });
  console.log('Seed complete.');
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
