'use strict';
/* Browser test at iPhone and desktop sizes. Needs the Playwright dev dependency and a static server for web/.
 *   (cd web && python3 -m http.server 8765) &   node tests/e2e/run.js [outDir]
 * Writes screenshots to outDir (default: ./e2e-out). Exit code 1 if any check fails. */
const { chromium, devices } = require('playwright');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const BASE = process.env.EMS_URL || 'http://localhost:8765/';
const VIEWPORT = process.env.EMS_E2E_VIEWPORT || 'iphone';
if (VIEWPORT !== 'iphone' && VIEWPORT !== 'desktop') throw new Error('EMS_E2E_VIEWPORT must be iphone or desktop');
const PROFILE = VIEWPORT === 'iphone' ? devices['iPhone 13'] : { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 };
const OUT = process.argv[2] || 'e2e-out';
fs.mkdirSync(OUT, { recursive: true });
const results = [], errs = [];
const check = (name, cond, extra) => { results.push([name, !!cond, cond ? '' : String(extra || '')]); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...PROFILE, locale: 'ar-EG', acceptDownloads: true });
  console.log('Viewport suite: ' + VIEWPORT);
  let p = await ctx.newPage();
  const wire = (pg) => {
    pg.on('console', (m) => m.type() === 'error' && errs.push('console: ' + m.text()));
    pg.on('pageerror', (e) => errs.push('pageerror: ' + e));
    pg.on('requestfailed', (r) => errs.push('requestfailed: ' + r.url()));
    pg.on('response', (r) => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
    pg.on('dialog', (d) => d.accept());
  };
  wire(p);
  const go = async (hash) => { await p.goto(BASE + '#/' + hash); await p.reload(); await p.waitForSelector('h1'); };
  const nav = async (hash) => {
    await p.evaluate((h) => { location.hash = h; }, '#/' + hash);
    try { await p.waitForSelector('main h1', { timeout: 5000 }); } catch (e) { console.log('NAV FAILED', hash, errs.join(' | '), (await p.locator('main').innerHTML()).slice(0, 700)); throw e; }
    await p.waitForTimeout(60);
  };
  const fill = async (o) => { for (const [k, v] of Object.entries(o)) { const el = p.locator('#f-' + k); const tag = await el.evaluate((e) => e.tagName); if (tag === 'SELECT') await el.selectOption(v); else await el.fill(v); } };
  const submit = async () => { await p.click('form button[type=submit]'); await p.waitForTimeout(80); };
  const text = async () => p.locator('main').innerText();
  const shot = (n) => p.screenshot({ path: path.join(OUT, n + '.png') });
  const overflow = async (n) => check('no horizontal overflow: ' + n, !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));

  await p.goto(BASE);
  try {
    await p.waitForSelector('main h1', { timeout: 10000 });
  } catch (error) {
    const startup = await p.evaluate(() => ({
      title: document.title,
      readyState: document.readyState,
      appHtml: (document.getElementById('app') || {}).innerHTML || '',
      scripts: Array.from(document.scripts).map((script) => script.src).filter(Boolean)
    }));
    console.error('EMS startup diagnostics:', JSON.stringify({ errors: errs, startup }));
    throw error;
  }
  check('empty state shown first', (await text()).includes('ابدأ ببياناتك'));
  await shot('01-empty');

  // ---- tasks
  await nav('new'); await fill({ title: 'مراجعة الاقتصاد الجزئي', system: 'EMS ACA', status: 'In progress', priority: 'P1' }); await submit();
  check('in-progress task without next action is refused', (await p.locator('[role=alert]').innerText()).includes('خطوة تالية'));
  await fill({ nextAction: 'حل اختبار الفصل الثالث', due: '2026-12-20' }); await submit();
  check('task saved and opened', (await text()).includes('مراجعة الاقتصاد الجزئي'));
  await p.click('button:has-text("أولوية رئيسية")');
  await nav(''); check('home shows the chosen main priority', (await p.locator('.focus').innerText()).includes('مراجعة الاقتصاد الجزئي'));
  await shot('02-home-with-task');
  await p.click('a.row:has-text("مراجعة الاقتصاد الجزئي")'); await p.waitForSelector('h1');
  await p.click('a:has-text("تعديل")'); await p.waitForSelector('#f-title'); await fill({ priority: 'P2' }); await submit();
  check('edit is traced in history', (await text()).includes('update') && (await text()).includes('الأولوية'));

  // ---- projects
  await nav('add/projects'); await fill({ title: 'مشروع الفواكه المجففة', system: 'EMS BUS', status: 'In progress', nextAction: 'مقارنة موردين' }); await submit();
  check('project created', (await text()).includes('مشروع الفواكه المجففة'));
  const projUrl = p.url();
  await p.click('a:has-text("مهمة جديدة")'); await p.waitForSelector('#f-title');
  check('new task from project is pre-linked', (await p.locator('#f-projectId option:checked').innerText()).includes('مشروع الفواكه'));
  await fill({ title: 'طلب عرض سعر', status: 'In progress', nextAction: 'اتصال بالمورد' }); await submit();
  await p.goto(projUrl); await p.waitForSelector('h1');
  check('project page lists its linked task', (await text()).includes('طلب عرض سعر'));

  // ---- decisions and governance
  await nav('add/decisions');
  const projectId = await p.locator('#f-projectId option').filter({ hasText: 'مشروع الفواكه المجففة' }).getAttribute('value');
  await fill({ title: 'قرار اعتماد مورد اصطناعي', system: 'EMS OS', projectId });
  await submit();
  const decisionUrl = p.url();
  check('decision created and linked to its project', (await text()).includes('مشروع الفواكه المجففة'));
  await p.click('button:has-text("تعليق")');
  await p.click('button:has-text("اعتماد")');
  check('decision follows Proposed → On Hold → Approved', await p.locator('section:has-text("إجراءات القرار")').count() === 0);
  check('decision status transitions are audited', (await text()).includes('update') && (await text()).includes('الحالة'));
  await p.click('a:has-text("تعديل")'); await p.waitForSelector('#f-rationale');
  await fill({ rationale: 'مقارنة اصطناعية موثقة' }); await submit();
  check('decision edit persists after governance transition', (await text()).includes('مقارنة اصطناعية موثقة'));

  // ---- ACA
  await nav('add/courses'); await fill({ title: 'اقتصاد جزئي', credits: '٣', gradePoints: '٣٫٥', status: 'Completed' }); await submit();
  check('Arabic digits accepted', (await text()).includes('3.5'));
  const courseUrl = p.url();
  await nav('add/courses'); await fill({ title: 'إحصاء', credits: '4', gradePoints: '2.5', status: 'Completed' }); await submit();
  await nav('system/aca');
  check('GPA computed from entered courses (2.929)', (await text()).includes('2.929'), await text());
  await p.fill('#c-cur', '3'); await p.fill('#c-cred', '60'); await p.fill('#c-add', '15'); await p.fill('#c-target', '3.2'); await p.fill('#c-scale', '4');
  await p.click('button:has-text("احسب")');
  check('scenario calculator result', (await p.locator('.panel .notice').innerText()).includes('4'));
  await p.fill('#c-target', '3.9'); await p.click('button:has-text("احسب")');
  check('unreachable target explained', (await p.locator('.panel .notice').innerText()).includes('غير ممكن'));
  await shot('03-aca');
  await p.goto(courseUrl); await p.waitForSelector('h1');
  await p.click('a[href*="add/assessments"]'); await p.waitForSelector('#f-title');
  check('course pre-selected in assessment form', (await p.locator('#f-courseId option:checked').innerText()).includes('اقتصاد جزئي'));
  await fill({ title: 'ميدتيرم', kind: 'Midterm', date: '2026-12-22', score: '40', maxScore: '30' }); await submit();
  check('score above max refused', (await p.locator('[role=alert]').innerText()).includes('الدرجة'));
  await fill({ score: '', maxScore: '30' }); await submit();
  check('upcoming assessment saved', (await text()).includes('ميدتيرم'));
  await p.goto(courseUrl); await p.waitForSelector('h1');
  await p.click('a[href*="add/questions"]'); await p.waitForSelector('#f-title');
  await fill({ title: 'ما هي تكلفة الفرصة؟', answer: 'قيمة أفضل بديل مُتنازَل عنه.' }); await submit();
  await nav('quiz/all'); await p.click('button:has-text("أظهر الإجابة")'); await p.click('button:has-text("عرفتها")');
  check('quiz finishes with a score', (await text()).includes('عرفت 1 من 1'));
  await shot('04-quiz-done');
  await nav('system/aca');
  check('upcoming exam listed on ACA', (await text()).includes('ميدتيرم'));
  await p.goto(courseUrl); await p.waitForSelector('h1'); await p.click('button:has-text("حذف")');
  check('course in use cannot be deleted', (await text()).includes('لا يمكن الحذف'));

  // ---- BUS
  await nav('add/parties'); await fill({ title: 'مورد الزبيب', role: 'Supplier' }); await submit();
  await nav('add/deals'); await fill({ title: 'شحنة زبيب', stage: 'Negotiation', basis: 'Forecast', qty: '100', unit: 'كجم', unitCost: '40', unitPrice: '55' }); await submit();
  check('deal margin shown with its basis', (await text()).includes('1,500') && (await text()).includes('متوقع'));
  await nav('system/bus');
  check('BUS totals keep the forecast label', (await text()).includes('متوقع') && (await text()).includes('1,500'));
  await shot('05-bus');

  // ---- FIN
  await nav('add/transactions'); await fill({ title: 'مبيعات', kind: 'Income', amount: '1000', date: '2026-12-10', basis: 'Actual' }); await submit();
  await nav('add/transactions'); await fill({ title: 'نقل', kind: 'Expense', amount: '300', date: '2026-12-11', basis: 'Actual', category: 'نقل' }); await submit();
  await nav('add/transactions'); await fill({ title: 'تقدير مبيعات', kind: 'Income', amount: '9000', date: '2026-12-12', basis: 'Forecast' }); await submit();
  await nav('add/transactions'); await p.click('form button[type=submit]');
  check('transaction needs an explicit basis', (await p.locator('[role=alert]').innerText()).includes('نوع الرقم'));
  await nav('system/fin');
  const fin = await text();
  check('FIN shows actual net 700 and forecast separately', fin.includes('700') && fin.includes('9,000') && fin.includes('فعلي') && fin.includes('متوقع') && !fin.includes('9,700'), fin);
  await shot('06-fin');

  // ---- HUM privacy
  await nav('add/habits'); await fill({ title: 'قراءة عشرين دقيقة' }); await submit();
  await nav('system/human'); await p.click('button:has-text("سجّل اليوم")');
  check('habit marked today', (await text()).includes('تمت اليوم'));
  await nav('add/goals'); await fill({ title: 'هدف شخصي خاص' }); await submit();
  await nav('add/notes'); await fill({ title: 'ملاحظة عن المفاوضات', kind: 'Research', body: 'التفاوض المتكرر يبني الثقة', source: 'مقال', sourceDate: '2026-12-01', tags: 'تفاوض' }); await submit();
  await nav('search'); await p.fill('input.search', 'الثقة'); await p.waitForSelector('ul.list');
  check('search finds note body text', (await text()).includes('ملاحظة عن المفاوضات'));
  await p.fill('input.search', 'قراءة'); await p.waitForTimeout(80);
  check('private habit not in global search', (await text()).includes('لا نتائج'));
  await p.fill('input.search', 'هدف شخصي'); await p.waitForTimeout(80);
  check('private goal not in global search', (await text()).includes('لا نتائج'));
  await nav('');
  check('private data not on home', !(await text()).includes('قراءة عشرين'));
  await nav('system/os'); check('OS page opens', (await text()).includes('تضارب الأولويات'));
  await nav('system/knowledge'); check('Knowledge page lists note', (await text()).includes('ملاحظة عن المفاوضات'));
  await nav('system/int'); check('INT page lists research', (await text()).includes('ملاحظة عن المفاوضات'));

  // ---- local mailbox CRUD, threads, duplicates and guarded workflow
  await nav('add/mailbox');
  await fill({ title: 'رسالة تسليم اصطناعية أ', channel: 'Claude', externalId: 'synthetic-mail-id-01', threadId: 'synthetic-thread-01', summary: 'ملخص أول', body: 'محتوى اصطناعي أول' });
  await submit();
  check('local mailbox message created and viewable', (await text()).includes('رسالة تسليم اصطناعية أ'));
  await nav('add/mailbox');
  await fill({ title: 'رسالة تسليم اصطناعية ب', channel: 'Claude', externalId: 'synthetic-mail-id-01', threadId: 'synthetic-thread-01', summary: 'ملخص ثان', body: 'محتوى اصطناعي ثان' });
  await submit();
  await nav('system/os');
  check('duplicate external IDs are surfaced without merging', (await text()).includes('تعارضات معرّفات الرسائل: 1') && (await text()).includes('رسالة تسليم اصطناعية أ') && (await text()).includes('رسالة تسليم اصطناعية ب'));
  await nav('list/mailbox');
  check('local mailbox groups both messages in one thread', await p.locator('.mailbox-thread').count() === 1 && await p.locator('.mailbox-thread a.row').count() === 2);
  await p.click('a.row:has-text("رسالة تسليم اصطناعية أ")');
  await p.click('a:has-text("تعديل")');
  check('mailbox status cannot be edited around the workflow guard', await p.locator('#f-status').count() === 0);
  await fill({ summary: 'ملخص أول بعد التعديل' }); await submit();
  check('mailbox message edit persists', (await text()).includes('ملخص أول بعد التعديل'));
  await p.click('button:has-text("فرز")');
  await p.click('button:has-text("تم اتخاذ إجراء")');
  check('mailbox status follows explicit valid transitions', (await text()).includes('تم اتخاذ إجراء') || (await text()).includes('Actioned'));
  await nav('list/mailbox');
  await p.click('a.row:has-text("رسالة تسليم اصطناعية ب")');
  await p.click('button:has-text("حذف")');
  await nav('list/mailbox');
  check('mailbox delete removes only the selected duplicate', (await text()).includes('رسالة تسليم اصطناعية أ') && !(await text()).includes('رسالة تسليم اصطناعية ب'));

  // ---- persistence: reload and a brand new tab
  await p.reload(); await p.waitForSelector('h1');
  await nav('tasks'); check('data survives reload', (await text()).includes('مراجعة الاقتصاد الجزئي'));
  const p2 = await ctx.newPage(); wire(p2); await p2.goto(BASE + '#/tasks'); await p2.waitForSelector('h1');
  check('data visible in a new tab (reopened app)', (await p2.locator('main').innerText()).includes('طلب عرض سعر')); await p2.close();

  // ---- delete
  await nav('tasks'); await p.click('a.row:has-text("طلب عرض سعر")'); await p.waitForSelector('h1'); await p.click('button:has-text("حذف")');
  await p.waitForSelector('h1'); await nav('tasks');
  check('task deleted', !(await text()).includes('طلب عرض سعر'));

  // ---- backup, reset, restore
  await nav('more');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button:has-text("تنزيل نسخة احتياطية كاملة")')]);
  const backupFile = path.join(os.tmpdir(), 'ems-e2e-backup.json'); await dl.saveAs(backupFile);
  const backup = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  check('backup contains all collections', backup.tasks.length >= 1 && backup.courses.length === 2 && backup.transactions.length === 3 && backup.habits.length === 1 && backup.mailbox.length === 1 && backup.schema.startsWith('ems-command-center/'));
  await shot('07-more');
  await p.click('button:has-text("مسح بيانات هذا الجهاز")'); await p.waitForTimeout(100);
  await nav(''); check('data erased after reset', (await text()).includes('ابدأ ببياناتك'));
  await nav('more'); await p.locator('label[data-mode=restore] input').setInputFiles(backupFile); await p.waitForSelector('text=معاينة الاستعادة');
  check('restore preview shows counts', (await text()).includes('سيُزال'));
  await shot('08-restore-preview');
  await p.click('button:has-text("استبدال كل البيانات")'); await p.waitForTimeout(150);
  await nav('system/fin'); check('restored data back (FIN)', (await text()).includes('700'));
  await nav('tasks'); check('restored data back (tasks)', (await text()).includes('مراجعة الاقتصاد الجزئي'));
  await nav('more'); await p.click('button:has-text("التراجع عن آخر استيراد")'); await p.waitForTimeout(150);
  await nav(''); check('undo of restore returns the empty state', (await text()).includes('ابدأ ببياناتك'));
  await nav('more'); await p.locator('label[data-mode=import] input').setInputFiles(backupFile); await p.waitForSelector('text=معاينة الاستيراد');
  check('import preview offered', (await text()).includes('جديد:'));
  await p.click('button:has-text("أضف الجديد واحتفظ بالموجود")'); await p.waitForTimeout(150);
  await nav('tasks'); check('import merged data', (await text()).includes('مراجعة الاقتصاد الجزئي'));
  await nav('more');
  const integ = await text(); check('link check passes after import', integ.includes('سليم'));

  // ---- storage failure: a change that cannot be written is refused, shown as not saved, and works again after recovery
  await p.evaluate(() => { window.__setItem = Storage.prototype.setItem; window.__removeItem = Storage.prototype.removeItem; Storage.prototype.setItem = function () { throw new DOMException('full', 'QuotaExceededError'); }; Storage.prototype.removeItem = function () { throw new DOMException('blocked', 'SecurityError'); }; });
  await nav('new'); await fill({ title: 'مهمة اختبار فشل الحفظ', system: 'EMS OS', status: 'Not started', priority: 'P2' }); await submit();
  check('failed save is shown as an error', (await p.locator('[role=alert]').first().innerText()).includes('تخزين المتصفح'));
  await nav('tasks'); check('failed save does not appear in the list', !(await text()).includes('مهمة اختبار فشل الحفظ'));
  await nav('more'); await p.click('button:has-text("مسح بيانات هذا الجهاز")'); await p.waitForTimeout(100);
  check('failed reset is flagged as not saved and keeps data', (await p.locator('[role=alert]').first().innerText()).includes('لم يُحفظ التغيير'));
  await shot('09-storage-failure');
  await overflow('storage failure notice');
  await nav('tasks'); check('data still present after failed reset', (await text()).includes('مراجعة الاقتصاد الجزئي'));
  await p.evaluate(() => { Storage.prototype.setItem = window.__setItem; Storage.prototype.removeItem = window.__removeItem; });
  await nav('new'); await fill({ title: 'مهمة اختبار فشل الحفظ', system: 'EMS OS', status: 'Not started', priority: 'P2' }); await submit();
  await nav('tasks'); check('save works again after storage recovers', (await text()).includes('مهمة اختبار فشل الحفظ'));

  // ---- synthetic Import Review UI
  await nav('archive');
  check('Import Review is clearly marked synthetic', (await text()).includes('SYNTHETIC') && (await text()).includes('جانب العميل'));
  await shot('10-archive-review');
  await nav('archive/queue');
  const queueText = await text();
  check('restricted titles and bodies are absent from general queue', !queueText.includes('Synthetic HUM-private memory') && !queueText.includes('Synthetic private preview'));
  await p.selectOption('#sourceType', 'chatgpt_memory');
  await p.selectOption('#domain', 'HUM');
  await p.selectOption('#reviewStatus', 'needs_privacy_review');
  await p.selectOption('#privacyClass', 'hum-private');
  check('queue filters narrow to HUM-private memory', (await text()).includes('1') && (await text()).includes('خاص بـ HUM'));
  await p.click('a[href*="demo-hum-private-001"]');
  check('sensitive preview requires explicit confirmation', !(await text()).includes('Synthetic private preview') && await p.locator('#archive-review-reveal').isDisabled());
  await p.check('#archive-review-confirm');
  await p.click('#archive-review-reveal');
  check('confirmed preview is available and synthetic-only', (await text()).includes('Synthetic private preview'));
  await p.click('button:has-text("قبول للمراجعة فقط")');
  check('review action creates an audit event', (await text()).includes('review-decision:accept-for-review') && (await text()).includes('needs_privacy_review'));
  await nav('archive/mailbox');
  check('Mailbox surfaces duplicate original IDs without merging', (await text()).includes('معرّف أصلي مكرر') && (await text()).includes('synthetic-message-id-duplicate'));
  await p.selectOption('#mailbox-demo-mailbox-001', 'in_progress');
  await nav('archive/audit');
  check('audit records mailbox status and review events without bodies', (await text()).includes('mailbox-status') && !(await text()).includes('Synthetic inbound mailbox body'));
  check('Import Review offers no export action', (await p.locator('a,button').allTextContents()).every((value) => !/export|تصدير/i.test(value)));
  await overflow('archive audit at iPhone width');
  await p.setViewportSize({ width: 1440, height: 1000 });
  await nav('archive/queue');
  await p.selectOption('#domain', ''); await p.selectOption('#reviewStatus', ''); await p.selectOption('#privacyClass', ''); await p.selectOption('#issueCode', '');
  await p.selectOption('#sourceType', 'chatgpt_memory');
  check('desktop source filter returns both synthetic memories', (await text()).includes('النتائج: 2'));
  await nav('archive/record/demo-memory-001');
  check('desktop privacy default hides unknown-memory preview', !(await text()).includes('Synthetic memory summary') && await p.locator('#archive-review-reveal').isDisabled());
  await p.check('#archive-review-confirm'); await p.click('#archive-review-reveal');
  check('desktop explicit privacy review reveals only the synthetic preview', (await text()).includes('Synthetic memory summary; not a transcript.'));
  await p.click('button:has-text("رفض")');
  check('desktop review decision is audited', (await text()).includes('review-decision:reject'));
  await nav('archive/mailbox');
  check('desktop mailbox retains duplicate identifiers', (await text()).includes('معرّف أصلي مكرر') && (await text()).includes('synthetic-message-id-duplicate'));
  await p.selectOption('#mailbox-demo-mailbox-002', 'archived');
  await nav('archive/audit');
  check('desktop mailbox action appends an audit event', (await text()).includes('mailbox-status') && (await text()).includes('sent → archived'));
  await overflow('archive queue at desktop width');
  await p.setViewportSize({ width: 390, height: 844 });

  // ---- every route renders at phone width, English/LTR
  const routes = ['', 'systems', 'tasks', 'search', 'archive', 'archive/queue', 'archive/mailbox', 'archive/audit', 'more', 'system/all', 'system/os', 'system/aca', 'system/bus', 'system/fin', 'system/human', 'system/int', 'system/nbl', 'system/knowledge', 'system/games',
    'list/courses', 'list/transactions', 'list/deals', 'list/notes', 'list/projects', 'list/decisions', 'add/decisions', 'add/skills', 'add/inventory', 'add/budgets', 'add/materials', 'add/studysessions', 'add/activities', 'quiz/all'];
  // ---- systems directory: 7 registered systems, support modules and planned work kept apart; each card opens a page
  await nav('systems');
  check('systems page lists 7 registered systems', (await p.locator('.systems-grid').nth(0).locator('a.system-card').count()) === 7);
  check('systems page lists 3 other modules separately', (await p.locator('.systems-grid').nth(1).locator('a.system-card').count()) === 3);
  check('unregistered modules are not labelled Active or Preparing', !(await p.locator('.systems-grid').nth(1).innerText()).match(/نشط|قيد التجهيز/));
  check('planned work has a status page, not a workspace link', (await p.locator('.systems-grid').nth(1).innerText()).includes('صفحة الحالة'));
  await nav('');
  check('home has a next-step card or the start panel', (await p.locator('.hm-next, .start').count()) >= 1);
  check('home metric tiles are links', (await p.locator('a.hm-tile').count()) === 4);
  for (const r of routes) { await nav(r); check('route renders: ' + (r || 'home'), (await p.locator('main h1').count()) >= 1 && !(await text()).includes('الصفحة غير موجودة'), r); await overflow(r || 'home'); }
  await nav('system/bad'); check('unknown system shows not-found', (await text()).includes('الصفحة غير موجودة'));
  await p.click('header >> text=English'); await p.waitForSelector('h1');
  check('English switches to LTR', (await p.evaluate(() => document.documentElement.dir)) === 'ltr');
  await nav('system/aca'); check('English module page', (await text()).includes('Study priorities')); await shot('09-aca-en');
  await nav('system/fin'); check('English FIN labels', (await text()).includes('Actual'));
  await p.click('header >> text=العربية');
  const small = await p.evaluate(() => [...document.querySelectorAll('a,button,input,select,textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 43.5 && !e.classList.contains('visually-hidden') && getComputedStyle(e).position !== 'absolute'; }).map((e) => e.tagName + ':' + (e.textContent || '').slice(0, 15)));
  check('touch targets at least 44px', !small.length, small.join(','));
  await nav('system/bus'); const sm2 = await p.evaluate(() => [...document.querySelectorAll('a,button,input,select,textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 43.5 && !e.classList.contains('visually-hidden') && getComputedStyle(e).position !== 'absolute'; }).length);
  check('touch targets on BUS page', sm2 === 0, sm2);
  check('service worker controls the reloaded app shell', await p.evaluate(() => !!navigator.serviceWorker.controller));
  await ctx.setOffline(true); await p.reload(); await p.waitForSelector('h1'); check('works offline after first load', true);
  await ctx.setOffline(false); await p.reload(); await p.waitForSelector('h1'); check('app shell reloads after reconnect', (await p.locator('main h1').count()) > 0);
  check('no console, page or network errors', errs.length === 0, errs.join(' | '));
  await b.close();
  const failed = results.filter((r) => !r[1]);
  results.forEach((r) => console.log((r[1] ? 'PASS ' : 'FAIL ') + r[0] + (r[2] ? '  -> ' + r[2].slice(0, 300) : '')));
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
