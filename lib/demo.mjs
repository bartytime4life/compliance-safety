// The sample company. Every record goes through the same checks as a real one.
import { addDays, instant } from './rules.mjs';

export const demoSite = { site:'smoky-hill', name:'Smoky Hill Cycles', zone:'America/Chicago' };
export const demoStart = instant('2026-12-22T09:10', demoSite.zone);
export const demoTeam = [['alex','lead'], ['jordan','lead'], ['casey','member'], ['riley','member'], ['sam','viewer']];

export function fillDemo(book) {
  const role = Object.fromEntries(demoTeam);
  const at = (when, login, input) => {
    const record = input.id && book.get(input.id);
    const list = input.checklist && book.get(input.checklist);
    return book.apply({ ...input, ...(record && { version:record.version }), ...(list && { checklist_version:list.version }) },
      { login, role:role[login] }, instant(when.length > 10 ? when : when + 'T16:00', demoSite.zone));
  };
  const lead = (day, input) => at(day, 'alex', input);

  const people = {};
  for (const [name, job, department] of [
    ['Dana Whitlock','Frame welder','Fabrication'], ['Luis Ortega','Frame welder','Fabrication'], ['Priya Nair','Press operator','Fabrication'], ['Tom Becker','Fabrication supervisor','Fabrication'],
    ['Grace Okafor','Paint technician','Paint'], ['Marcus Hale','Paint technician','Paint'], ['Yuki Tan','Paint supervisor','Paint'],
    ['Ella Brooks','Assembler','Assembly'], ['Noah Reyes','Assembler','Assembly'], ['Ivy Chen','Assembler','Assembly'], ['Owen Clark','Assembler','Assembly'], ['Ruth Adler','Wheel builder','Assembly'],
    ['Sofia Marin','Assembly supervisor','Assembly'], ['Ben Foster','Forklift operator','Warehouse'], ['Hana Suzuki','Forklift operator','Warehouse'], ['Carl Jensen','Packer','Warehouse'], ['Mia Lopez','Packer','Warehouse'],
    ['Amir Haddad','Warehouse supervisor','Warehouse'], ['Nora Quinn','Buyer','Office'], ['Peter Lang','Bookkeeper','Office']
  ]) people[name] = lead('2026-01-05', { do:'person.save', name, job, department });

  const course = (name, months, departments, note = '') => lead('2026-01-05', { do:'course.save', name, months, departments, note });
  const hazcom = course('Hazard communication', 0, 'all', 'Labels, data sheets and the chemicals in this building. Repeat when a new hazard arrives.');
  const lift = course('Forklift operator', 36, ['Warehouse'], 'Evaluation at least every three years.');
  const loto = course('Lockout and tagout', 12, ['Fabrication','Paint'], 'Repeating it every year is a company rule.');
  const mask = course('Respirator use and fit test', 12, ['Paint'], 'Fit test at least once a year for tight-fitting masks.');
  const fire = course('Emergency exits and extinguishers', 12, 'all');
  const names = Object.keys(people), trained = (course, date, trainer, who) =>
    at(date, 'alex', { do:'certificate.add', course, date, trainer, people:who.map(n => people[n]) });
  trained(hazcom, '2026-01-20', 'Alex, in house', names.filter(n => n !== 'Mia Lopez'));
  trained(fire, '2026-01-15', 'County fire department', names.filter(n => !['Mia Lopez','Peter Lang'].includes(n)));
  trained(fire, '2026-11-10', 'County fire department', names.slice(0, 13));
  trained(lift, '2026-03-04', 'Plains Lift Training', ['Ben Foster','Hana Suzuki','Amir Haddad','Carl Jensen']);
  trained(loto, '2026-01-06', 'Alex, in house', ['Dana Whitlock','Luis Ortega','Tom Becker','Priya Nair','Yuki Tan','Grace Okafor','Marcus Hale']);
  trained(loto, '2026-12-08', 'Alex, in house', ['Dana Whitlock','Luis Ortega','Tom Becker','Yuki Tan']);
  trained(mask, '2026-02-11', 'Prairie Occupational Health', ['Grace Okafor','Yuki Tan']);
  trained(mask, '2026-01-02', 'Prairie Occupational Health', ['Marcus Hale']);

  const checklist = (name, place, every_days, next, owner, items) => lead('2026-01-06', { do:'checklist.save', name, place, every_days, next, owner, items });
  const forklift = checklist('Forklift weekly check', 'Warehouse', 7, '2026-12-04', 'casey', ['Horn and lights work','Forks and mast have no cracks','Brakes and parking brake hold','Battery and cables are clean and tight','Load plate can be read']);
  const press = checklist('Press guards', 'Fabrication', 30, '2026-11-20', 'riley', ['Point-of-operation guard is fitted','Two-hand control works','Emergency stop works','Lockout points are labeled']);
  const exits = checklist('Exits and extinguishers', 'Whole building', 30, '2026-12-01', 'casey', ['Exit routes are clear','Exit signs are lit','Extinguishers are in place and charged','First aid kits are stocked']);
  const booth = checklist('Paint booth', 'Paint', 14, '2026-12-10', 'riley', ['Filters are clean','Airflow gauge is in the green band','Solvent waste cans are closed','Masks are stored clean']);
  const inspect = (when, login, list, bad = {}) => at(when, login, { do:'inspection.add', checklist:list, date:when.slice(0, 10),
    results:book.get(list).items.map((_, n) => bad[n] ? { answer:'fail', note:bad[n] } : { answer:'pass' }) });
  const act = (source, title) => book.all().action.find(a => a.source === source && a.title.includes(title));

  // February: a cut that needed stitches, closed.
  const cut = at('2026-02-17', 'riley', { do:'incident.report', type:'injury', date:'2026-02-17', time:'10:20', place:'Fabrication', person:people['Priya Nair'],
    title:'Cut hand on an unfinished tube end', detail:'Moving cut tubes to the jig without gloves. The tube ends had not been deburred.', response:'Pressure and a clean dressing, then urgent care.' });
  lead('2026-02-18', { do:'incident.review', id:cut, type:'injury', person:people['Priya Nair'], work_related:true, new_case:true, outcome:'medical', days_away:0, days_restricted:0,
    log_text:'Laceration, left palm, from steel tube end', cause:'Tubes went to the jig before deburring, and no gloves were at the station.' });
  const gloves = lead('2026-02-18', { do:'action.add', source:cut, title:'Deburr tubes at the saw and keep cut-resistant gloves at the jig', owner:'riley', due:'2026-03-02', priority:'high' });
  at('2026-02-26', 'riley', { do:'action.finish', id:gloves, note:'Deburring wheel moved beside the saw. Glove rack fitted at the jig.' });
  lead('2026-02-27', { do:'action.check', id:gloves, good:true });
  lead('2026-02-27', { do:'incident.close', id:cut });

  // Smaller events through the year.
  const small = (when, login, type, place, title, who, outcome) => {
    const id = at(when, login, { do:'incident.report', type, date:when, place, title, person:who && people[who] });
    lead(addDays(when, 1), { do:'incident.review', id, type, person:who && people[who], work_related:true, new_case:true, outcome, days_away:0, days_restricted:0, cause:'Discussed with the shift. No further action.' });
    lead(addDays(when, 1), { do:'incident.close', id });
  };
  small('2026-03-12', 'casey', 'near_miss', 'Warehouse', 'Pallet slipped off the second rack level');
  small('2026-04-09', 'casey', 'injury', 'Assembly', 'Pinched finger in a truing stand', 'Ruth Adler', 'first_aid');
  small('2026-04-22', 'riley', 'near_miss', 'Fabrication', 'Welding curtain left open beside the walkway');
  small('2026-05-19', 'riley', 'environmental', 'Paint', 'Two liters of thinner spilled inside the booth');
  small('2026-06-11', 'casey', 'near_miss', 'Assembly', 'Air line across the aisle');
  // June: a respiratory case the employee asked to keep private.
  const cough = lead('2026-06-24', { do:'incident.report', type:'illness', date:'2026-06-22', place:'Paint', person:people['Marcus Hale'], title:'Breathing trouble after a long spray run',
    detail:'Symptoms began on the second day of the run. The mask cartridge was past its change date.' });
  lead('2026-06-25', { do:'incident.review', id:cough, type:'illness', person:people['Marcus Hale'], work_related:true, new_case:true, outcome:'restricted', category:'respiratory', days_away:0, days_restricted:9, private:true,
    log_text:'Respiratory irritation from paint vapor', cause:'Cartridges were changed when someone noticed, not on a date.' });
  const cartridge = lead('2026-06-25', { do:'action.add', source:cough, title:'Date every mask cartridge and post a change schedule', owner:'jordan', due:'2026-07-03', priority:'high' });
  at('2026-07-01', 'jordan', { do:'action.finish', id:cartridge, note:'Cartridges dated. Schedule is on the booth door.' });
  lead('2026-07-02', { do:'action.check', id:cartridge, good:true });
  lead('2026-07-08', { do:'incident.close', id:cough });

  small('2026-07-15', 'casey', 'injury', 'Warehouse', 'Felt faint in the heat, recovered with water and shade', 'Carl Jensen', 'first_aid');
  small('2026-08-05', 'riley', 'property', 'Warehouse', 'Forklift clipped the dock door frame');

  // September: a strain with days away, still open because of one action.
  const back = at('2026-09-14', 'casey', { do:'incident.report', type:'injury', date:'2026-09-14', time:'14:05', place:'Warehouse', person:people['Mia Lopez'],
    title:'Strained back lifting a boxed bike', detail:'Lifting from the floor to the top of a stack, alone. The box weighed 24 kg.', response:'Stopped work and saw a doctor the same day.' });
  lead('2026-10-02', { do:'incident.review', id:back, type:'injury', person:people['Mia Lopez'], work_related:true, new_case:true, outcome:'away', days_away:6, days_restricted:10,
    log_text:'Lower back strain from lifting boxed bicycle', cause:'Boxes are packed at floor level and stacked by hand above shoulder height.' });
  lead('2026-10-02', { do:'action.add', source:back, title:'Fit a lift table at packing station 2', detail:'Get two quotes. The table has to reach 90 cm.', owner:'jordan', due:'2026-12-11', priority:'high' });

  small('2026-10-21', 'casey', 'near_miss', 'Warehouse', 'Stretch wrap left on the dock ramp');

  inspect('2026-11-20', 'riley', press);
  inspect('2026-12-01', 'casey', exits, { 0:'Pallets stacked in front of the east exit.' });
  inspect('2026-12-04', 'casey', forklift);
  inspect('2026-12-10', 'riley', booth, { 0:'Exhaust filters are loaded. Replacements are not in stock.' });
  inspect('2026-12-11', 'casey', forklift, { 4:'Load plate on truck 2 is worn and cannot be read.' });
  const clear = book.all().action.find(a => a.title.includes('Exit routes'));
  at('2026-12-02', 'casey', { do:'action.finish', id:clear.id, note:'Pallets moved. Yellow lines painted in front of the door.' });
  lead('2026-12-03', { do:'action.check', id:clear.id, good:true });
  const plate = book.all().action.find(a => a.title.includes('Load plate'));
  at('2026-12-18', 'casey', { do:'action.finish', id:plate.id, note:'New plate from the dealer fitted on truck 2.' });

  // December: a near miss nobody has reviewed, and an admission that OSHA must hear about today.
  at('2026-12-14', 'casey', { do:'incident.report', type:'near_miss', date:'2026-12-14', time:'07:50', place:'Warehouse', title:'Forklift and packer met at the blind corner',
    detail:'The horn was not used and the mirror is broken. Nobody was touched.', response:'Cones put at the corner.' });
  const hand = at('2026-12-21T19:05', 'riley', { do:'incident.report', type:'injury', date:'2026-12-21', time:'18:15', place:'Fabrication', person:people['Luis Ortega'], urgent:true,
    title:'Hand caught in the tube bender', detail:'Clearing a jam with the power on. Admitted to hospital for surgery on two fingers.', response:'Emergency stop, first aid and ambulance. The bender is locked out.' });
  at('2026-12-21T20:10', 'alex', { do:'incident.severe', id:hand, kind:'hospital', happened:'2026-12-21T19:20', learned:'2026-12-21T19:40' });
  lead('2026-12-21T20:20', { do:'action.add', source:hand, title:'Keep the tube bender locked out until the guard and jam procedure are reviewed', owner:'jordan', due:'2026-12-23', priority:'high' });

  const chemical = (name, maker, place, signal, hazards, amount, sheet = '', sheet_date = '') => lead('2026-01-08', { do:'chemical.save', name, maker, place, signal, hazards, amount, sheet, sheet_date });
  chemical('Clearcoat 2K, part A','Bluestem Coatings','Paint store, shelf 1','danger','Flammable liquid and vapor. May cause drowsiness.','40 L','Binder 1, tab 1','2025-05-02');
  chemical('Clearcoat hardener, part B','Bluestem Coatings','Paint store, shelf 1','danger','Contains isocyanates. May cause asthma symptoms if breathed in.','12 L','Binder 1, tab 2','2025-05-02');
  chemical('Paint thinner','Bluestem Coatings','Flammables cabinet','danger','Highly flammable liquid and vapor. Harmful if breathed in.','25 L','Binder 1, tab 3','2024-11-18');
  chemical('Chain lubricant, wet','Kaw Valley Lubes','Assembly, bench 4','none','No signal word on the label.','6 bottles','Binder 1, tab 4','2023-08-30');
  chemical('Citrus degreaser','Kaw Valley Lubes','Assembly, parts washer','warning','Flammable liquid. Causes skin irritation.','20 L');
  chemical('Argon and CO2 shielding gas','High Plains Gas','Fabrication, cage','warning','Gas under pressure. May displace oxygen.','4 cylinders','Binder 1, tab 6','2025-01-14');

  const deadline = (title, group, due, months, warn_days, owner, note = '') => lead('2026-01-09', { do:'deadline.save', title, group, due, months, warn_days, owner, note });
  deadline('Post the OSHA 300A summary','OSHA records','2027-02-01',12,60,'alex','Post last year’s signed summary where notices go, and leave it up until April 30.');
  deadline('Send the OSHA 300A data online','OSHA records','2027-03-02',12,60,'alex','Only for some sizes and industries. Check osha.gov/injuryreporting.');
  const ext = deadline('Yearly fire extinguisher service','Fire safety','2026-01-15',12,30,'casey');
  lead('2026-01-14', { do:'deadline.complete', id:ext, on:'2026-01-14', evidence:'Tags on all 9 units, invoice in the fire binder' });
  deadline('Yearly check of lockout procedures','Machines','2026-12-18',12,30,'jordan','Someone who does not normally use the procedure checks it.');
  deadline('Renew the air permit for the paint booth','Permits','2027-05-31',60,120,'alex');
  deadline('Review the emergency plan','Fire safety','2026-12-29',12,30,'jordan');
  lead('2026-12-20', { do:'year.save', year:2026, employees:20, hours:39200 });
}
