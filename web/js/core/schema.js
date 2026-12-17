/* Record collections beyond tasks: field definitions, coercion and validation. No DOM. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var M = E.model;

  /* Option values are stored in English; these are the display labels [ar, en]. */
  var OPT = {
    'Planning': ['تخطيط', 'Planning'], 'In progress': ['جارٍ', 'In progress'], 'Paused': ['متوقف', 'Paused'], 'Done': ['منجز', 'Done'],
    'Proposed': ['مقترح', 'Proposed'], 'Approved': ['معتمد', 'Approved'], 'On Hold': ['معلّق', 'On hold'], 'Rejected': ['مرفوض', 'Rejected'],
    'Planned': ['مخطط', 'Planned'], 'Active': ['نشط', 'Active'], 'Completed': ['مكتمل', 'Completed'],
    'Quiz': ['اختبار قصير', 'Quiz'], 'Midterm': ['ميدتيرم', 'Midterm'], 'Final': ['نهائي', 'Final'],
    'Assignment': ['تكليف', 'Assignment'], 'Project': ['مشروع', 'Project'],
    'Lecture': ['محاضرة', 'Lecture'], 'File': ['ملف', 'File'], 'Link': ['رابط', 'Link'], 'Note': ['ملاحظة', 'Note'],
    'Supplier': ['مورد', 'Supplier'], 'Customer': ['عميل', 'Customer'], 'Broker': ['وسيط', 'Broker'], 'Other': ['آخر', 'Other'],
    'Lead': ['فرصة', 'Lead'], 'Negotiation': ['تفاوض', 'Negotiation'], 'Agreed': ['متفق عليها', 'Agreed'],
    'Delivered': ['سُلّمت', 'Delivered'], 'Paid': ['مدفوعة', 'Paid'], 'Lost': ['خسرناها', 'Lost'],
    'Call': ['مكالمة', 'Call'], 'Meeting': ['اجتماع', 'Meeting'], 'Offer': ['عرض', 'Offer'], 'Decision': ['قرار', 'Decision'],
    'Income': ['إيراد', 'Income'], 'Expense': ['مصروف', 'Expense'],
    'Actual': ['فعلي', 'Actual'], 'Forecast': ['متوقع', 'Forecast'], 'Assumption': ['افتراض', 'Assumption'],
    'Idea': ['فكرة', 'Idea'], 'Research': ['بحث', 'Research'], 'Source': ['مصدر', 'Source'], 'Lesson': ['درس', 'Lesson'],
    '1': ['1 - ضعيف', '1 - weak'], '2': ['2', '2'], '3': ['3', '3'], '4': ['4', '4'], '5': ['5 - ممتاز', '5 - strong'],
    'Manual': ['يدوي', 'Manual'], 'Email': ['بريد إلكتروني', 'Email'], 'ChatGPT': ['ChatGPT', 'ChatGPT'],
    'Claude': ['Claude', 'Claude'], 'Grok': ['Grok', 'Grok'], 'Copilot': ['Copilot', 'Copilot'],
    'Incoming': ['وارد', 'Incoming'], 'Outgoing': ['صادر', 'Outgoing'],
    'New': ['جديدة', 'New'], 'Triaged': ['تم فرزها', 'Triaged'], 'Waiting': ['في الانتظار', 'Waiting'],
    'Actioned': ['تم اتخاذ إجراء', 'Actioned'], 'Archived': ['مؤرشفة', 'Archived'], 'Conflict': ['تعارض', 'Conflict'],
    'Personal': ['شخصي', 'Personal'], 'Sensitive': ['حساس', 'Sensitive'], 'Restricted': ['مقيّد', 'Restricted'], 'Public': ['عام', 'Public']
  };
  var SYSTEMS = ['EMS ALL', 'EMS OS', 'EMS ACA', 'EMS BUS', 'EMS FIN', 'EMS HUM', 'EMS INT', 'EMS NBL'];
  function sel(list) { return list; }
  function f(k, t, ar, en, o) { return Object.assign({ k: k, t: t, l: [ar, en] }, o || {}); }
  var BASIS = ['Actual', 'Forecast', 'Assumption'];
  var CONF = ['1', '2', '3', '4', '5'];

  var C = {
    projects: { sys: 'os', name: ['المشاريع', 'Projects'], one: ['مشروع', 'Project'], fields: [
      f('title', 't', 'العنوان', 'Title', { req: 1 }), f('system', 's', 'النظام المسؤول', 'Owning system', { opts: SYSTEMS, req: 1 }),
      f('status', 's', 'الحالة', 'Status', { opts: ['Planning', 'In progress', 'Paused', 'Done'], def: 'Planning' }),
      f('nextAction', 'l', 'الخطوة التالية', 'Next action'), f('risk', 'l', 'أهم المخاطر', 'Main risks'), f('notes', 'l', 'ملاحظات', 'Notes')] },
    decisions: { sys: 'os', name: ['القرارات', 'Decisions'], one: ['قرار', 'Decision'], fields: [
      f('title', 't', 'العنوان', 'Title', { req: 1 }), f('system', 's', 'النظام المسؤول', 'Owning system', { opts: SYSTEMS, req: 1 }),
      f('status', 's', 'الحالة', 'Status', { opts: ['Proposed', 'Approved', 'On Hold', 'Rejected'], def: 'Proposed' }),
      f('date', 'd', 'التاريخ', 'Date'), f('rationale', 'l', 'المبررات', 'Rationale'),
      f('projectId', 'r', 'المشروع المرتبط', 'Linked project', { to: 'projects' })] },
    courses: { sys: 'aca', name: ['المواد', 'Courses'], one: ['مادة', 'Course'], fields: [
      f('title', 't', 'اسم المادة', 'Course name', { req: 1 }), f('code', 't', 'الكود', 'Code'),
      f('credits', 'n', 'الساعات المعتمدة', 'Credit hours', { min: 0, max: 30 }), f('semester', 't', 'الفصل', 'Semester'),
      f('status', 's', 'الحالة', 'Status', { opts: ['Planned', 'Active', 'Completed'], def: 'Active' }),
      f('gradePoints', 'n', 'نقاط الدرجة النهائية', 'Final grade points', { min: 0, max: 10, hint: ['حسب مقياس جامعتك. اتركها فارغة قبل صدور النتيجة.', 'On your university scale. Leave blank until the result is out.'] }),
      f('notes', 'l', 'ملاحظات', 'Notes')] },
    assessments: { sys: 'aca', name: ['الامتحانات والدرجات', 'Exams and grades'], one: ['تقييم', 'Assessment'], fields: [
      f('title', 't', 'العنوان', 'Title', { req: 1 }), f('courseId', 'r', 'المادة', 'Course', { to: 'courses', req: 1 }),
      f('kind', 's', 'النوع', 'Kind', { opts: ['Quiz', 'Midterm', 'Final', 'Assignment', 'Project'], def: 'Quiz' }),
      f('date', 'd', 'التاريخ', 'Date'), f('weight', 'n', 'الوزن %', 'Weight %', { min: 0, max: 100 }),
      f('score', 'n', 'الدرجة', 'Score', { min: 0, hint: ['اتركها فارغة إن لم يُؤدَّ بعد.', 'Leave blank if not taken yet.'] }),
      f('maxScore', 'n', 'الدرجة الكاملة', 'Max score', { min: 0.01 }), f('notes', 'l', 'ملاحظات', 'Notes')],
      check: function (r) { return r.score !== null && r.maxScore !== null && r.score > r.maxScore ? ['range:score'] : (r.score !== null && r.maxScore === null ? ['required:maxScore'] : []); } },
    studysessions: { sys: 'aca', name: ['جلسات المذاكرة', 'Study sessions'], one: ['جلسة مذاكرة', 'Study session'], fields: [
      f('title', 't', 'الموضوع', 'Topic', { req: 1 }), f('courseId', 'r', 'المادة', 'Course', { to: 'courses', req: 1 }),
      f('date', 'd', 'التاريخ', 'Date', { req: 1 }), f('minutes', 'n', 'الدقائق', 'Minutes', { req: 1, min: 1, max: 1440 }),
      f('confidence', 's', 'مدى الإتقان بعدها', 'Confidence after', { opts: CONF, def: '3' })] },
    questions: { sys: 'aca', name: ['بنك الأسئلة', 'Question bank'], one: ['سؤال', 'Question'], fields: [
      f('title', 't', 'السؤال', 'Question', { req: 1 }), f('answer', 'l', 'الإجابة', 'Answer', { req: 1 }),
      f('courseId', 'r', 'المادة', 'Course', { to: 'courses', req: 1 }), f('topic', 't', 'الموضوع', 'Topic'),
      f('attempts', 'n', 'المحاولات', 'Attempts', { hidden: 1, min: 0 }), f('correct', 'n', 'الصحيحة', 'Correct', { hidden: 1, min: 0 })] },
    materials: { sys: 'aca', name: ['المحاضرات والملفات', 'Lectures and files'], one: ['مادة علمية', 'Material'], fields: [
      f('title', 't', 'العنوان', 'Title', { req: 1 }), f('courseId', 'r', 'المادة', 'Course', { to: 'courses', req: 1 }),
      f('kind', 's', 'النوع', 'Kind', { opts: ['Lecture', 'File', 'Link', 'Note'], def: 'Lecture' }), f('date', 'd', 'التاريخ', 'Date'),
      f('location', 't', 'مكان الملف أو الرابط', 'Where the file or link is', { hint: ['التطبيق يسجل المرجع فقط ولا يخزن الملفات.', 'The app records the reference only; it does not store files.'] }),
      f('notes', 'l', 'ملاحظات', 'Notes')] },
    parties: { sys: 'bus', name: ['الموردون والعملاء', 'Suppliers and customers'], one: ['جهة', 'Party'], fields: [
      f('title', 't', 'الاسم', 'Name', { req: 1 }), f('role', 's', 'الدور', 'Role', { opts: ['Supplier', 'Customer', 'Broker', 'Other'], def: 'Supplier' }),
      f('area', 't', 'المنطقة', 'Area'), f('contact', 't', 'وسيلة التواصل', 'Contact'), f('notes', 'l', 'ملاحظات', 'Notes')] },
    deals: { sys: 'bus', name: ['الصفقات', 'Deals'], one: ['صفقة', 'Deal'], fields: [
      f('title', 't', 'العنوان', 'Title', { req: 1 }), f('partyId', 'r', 'الجهة', 'Party', { to: 'parties' }),
      f('projectId', 'r', 'المشروع', 'Project', { to: 'projects' }),
      f('stage', 's', 'المرحلة', 'Stage', { opts: ['Lead', 'Negotiation', 'Agreed', 'Delivered', 'Paid', 'Lost'], def: 'Lead' }),
      f('basis', 's', 'نوع الأرقام', 'Figures are', { opts: BASIS, req: 1, hint: ['الفعلي = حدث. المتوقع = تقدير. الافتراض = فرضية للاختبار.', 'Actual = happened. Forecast = estimate. Assumption = a test hypothesis.'] }),
      f('qty', 'n', 'الكمية', 'Quantity', { min: 0 }), f('unit', 't', 'الوحدة', 'Unit'),
      f('unitCost', 'n', 'تكلفة الوحدة (جنيه)', 'Unit cost (EGP)', { min: 0 }), f('unitPrice', 'n', 'سعر بيع الوحدة (جنيه)', 'Unit price (EGP)', { min: 0 }),
      f('date', 'd', 'التاريخ', 'Date'), f('notes', 'l', 'ملاحظات', 'Notes')] },
    activities: { sys: 'bus', name: ['سجل التفاوض والعمليات', 'Negotiation log'], one: ['تسجيل', 'Log entry'], fields: [
      f('title', 't', 'الملخص', 'Summary', { req: 1 }), f('kind', 's', 'النوع', 'Kind', { opts: ['Call', 'Meeting', 'Offer', 'Decision', 'Other'], def: 'Call' }),
      f('date', 'd', 'التاريخ', 'Date', { req: 1 }), f('partyId', 'r', 'الجهة', 'Party', { to: 'parties' }), f('dealId', 'r', 'الصفقة', 'Deal', { to: 'deals' }),
      f('notes', 'l', 'تفاصيل', 'Details')] },
    inventory: { sys: 'bus', name: ['المخزون', 'Inventory'], one: ['صنف', 'Stock item'], fields: [
      f('title', 't', 'الصنف', 'Item', { req: 1 }), f('qty', 'n', 'الكمية', 'Quantity', { req: 1, min: 0 }), f('unit', 't', 'الوحدة', 'Unit'),
      f('location', 't', 'المكان', 'Location'), f('unitCost', 'n', 'تكلفة الوحدة (جنيه)', 'Unit cost (EGP)', { min: 0 }),
      f('projectId', 'r', 'المشروع', 'Project', { to: 'projects' }), f('date', 'd', 'تاريخ الجرد', 'Count date'), f('notes', 'l', 'ملاحظات', 'Notes')] },
    transactions: { sys: 'fin', name: ['الحركات المالية', 'Transactions'], one: ['حركة مالية', 'Transaction'], fields: [
      f('title', 't', 'البيان', 'Description', { req: 1 }), f('kind', 's', 'النوع', 'Kind', { opts: ['Income', 'Expense'], req: 1 }),
      f('amount', 'n', 'المبلغ (جنيه)', 'Amount (EGP)', { req: 1, min: 0.01 }), f('date', 'd', 'التاريخ', 'Date', { req: 1 }),
      f('basis', 's', 'نوع الرقم', 'Figure is', { opts: BASIS, req: 1, hint: ['اختر «فعلي» فقط لما حدث فعلًا.', 'Choose Actual only for what really happened.'] }),
      f('category', 't', 'التصنيف', 'Category'), f('projectId', 'r', 'المشروع', 'Project', { to: 'projects' })] },
    budgets: { sys: 'fin', name: ['الميزانيات', 'Budgets'], one: ['ميزانية', 'Budget'], fields: [
      f('title', 't', 'التصنيف', 'Category', { req: 1 }), f('month', 't', 'الشهر (YYYY-MM)', 'Month (YYYY-MM)', { req: 1 }),
      f('amount', 'n', 'الحد (جنيه)', 'Limit (EGP)', { req: 1, min: 0.01 }), f('projectId', 'r', 'المشروع', 'Project', { to: 'projects' })],
      check: function (r) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(r.month) ? [] : ['bad-month']; } },
    habits: { sys: 'hum', private: 1, name: ['العادات', 'Habits'], one: ['عادة', 'Habit'], fields: [
      f('title', 't', 'العادة', 'Habit', { req: 1 }), f('status', 's', 'الحالة', 'Status', { opts: ['Active', 'Paused'], def: 'Active' })] },
    habitlogs: { sys: 'hum', private: 1, hidden: 1, noTitle: 1, name: ['سجل العادات', 'Habit log'], one: ['تسجيل', 'Log'], fields: [
      f('habitId', 'r', 'العادة', 'Habit', { to: 'habits', req: 1 }), f('date', 'd', 'التاريخ', 'Date', { req: 1 })] },
    goals: { sys: 'hum', private: 1, name: ['الأهداف', 'Goals'], one: ['هدف', 'Goal'], fields: [
      f('title', 't', 'الهدف', 'Goal', { req: 1 }), f('status', 's', 'الحالة', 'Status', { opts: ['Active', 'Done', 'Paused'], def: 'Active' }),
      f('due', 'd', 'الموعد', 'Due'), f('progress', 'n', 'التقدم % (حسب تقديرك)', 'Progress % (your estimate)', { min: 0, max: 100 }), f('notes', 'l', 'ملاحظات', 'Notes')] },
    skills: { sys: 'hum', private: 1, name: ['المهارات', 'Skills'], one: ['مهارة', 'Skill'], fields: [
      f('title', 't', 'المهارة', 'Skill', { req: 1 }), f('level', 's', 'المستوى (تقدير ذاتي)', 'Level (self-rated)', { opts: CONF, def: '1' }),
      f('evidence', 'l', 'دليل عملي', 'Evidence of use', { hint: ['عمل أنجزته يثبت المستوى. بدونه يبقى التقييم تقديرًا ذاتيًا.', 'Work you did that supports the level. Without it, the rating stays self-reported.'] }),
      f('notes', 'l', 'ملاحظات', 'Notes')] },
    notes: { sys: 'knowledge', name: ['المعرفة والبحث', 'Knowledge and research'], one: ['عنصر معرفي', 'Knowledge item'], fields: [
      f('title', 't', 'العنوان', 'Title', { req: 1 }), f('kind', 's', 'النوع', 'Kind', { opts: ['Note', 'Idea', 'Research', 'Source', 'Lesson'], def: 'Note' }),
      f('body', 'l', 'المحتوى', 'Content'), f('source', 't', 'المصدر', 'Source'), f('sourceDate', 'd', 'تاريخ المصدر', 'Source date'),
      f('tags', 't', 'وسوم (بفاصلة)', 'Tags (comma separated)'), f('projectId', 'r', 'مرتبط بمشروع', 'Linked project', { to: 'projects' }),
      f('courseId', 'r', 'مرتبط بمادة', 'Linked course', { to: 'courses' })] },
    mailbox: { sys: 'os', private: 1, name: ['صندوق الرسائل والتسليمات', 'Mailbox and handoffs'], one: ['رسالة', 'Message'], fields: [
      f('title', 't', 'عنوان الرسالة', 'Message title', { req: 1 }),
      f('channel', 's', 'القناة', 'Channel', { opts: ['Manual', 'Email', 'ChatGPT', 'Claude', 'Grok', 'Copilot', 'Other'], def: 'Manual' }),
      f('externalId', 't', 'معرّف المصدر', 'External message ID'), f('threadId', 't', 'معرّف المحادثة', 'Thread ID'),
      f('direction', 's', 'الاتجاه', 'Direction', { opts: ['Incoming', 'Outgoing'], def: 'Incoming' }),
      f('sender', 't', 'المرسل', 'Sender'), f('recipient', 't', 'المستلم', 'Recipient'),
      f('status', 's', 'الحالة', 'Status', { opts: ['New', 'Triaged', 'Waiting', 'Actioned', 'Archived', 'Conflict'], def: 'New' }),
      f('privacy', 's', 'تصنيف الخصوصية', 'Privacy class', { opts: ['Personal', 'Sensitive', 'Restricted', 'Public'], def: 'Personal' }),
      f('receivedAt', 'd', 'تاريخ الاستلام', 'Received date'), f('summary', 'l', 'الملخص', 'Summary'), f('body', 'l', 'المحتوى', 'Message body'),
      f('projectId', 'r', 'المشروع المرتبط', 'Linked project', { to: 'projects' })] }
  };
  Object.keys(C).forEach(function (k) {
    C[k].key = k;
    C[k].fields.forEach(function (fl) { fl.coll = k; });
  });

  function normDigits(s) {
    return String(s).replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; })
      .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6F0; })
      .replace(/٫|،|,/g, '.').replace(/٬/g, '').trim();
  }
  function str(v) { return typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v).trim(); }

  /* Lenient: used for loading and importing. Never throws, never drops content silently. */
  function coerce(spec, input, now) {
    var r = {
      id: str(input.id) || M.newId(spec.key), type: spec.key,
      label: M.LABELS.indexOf(input.label) >= 0 ? input.label : 'owner-reported', source: str(input.source),
      createdAt: str(input.createdAt) || now, updatedAt: str(input.updatedAt) || now
    };
    spec.fields.forEach(function (fl) {
      var v = input[fl.k];
      if (fl.t === 'n') {
        var raw = v === null || v === undefined ? '' : normDigits(v);
        var num = raw === '' ? null : Number(raw);
        r[fl.k] = num !== null && isFinite(num) ? num : (raw === '' ? null : NaN);
      } else if (fl.t === 'd') { r[fl.k] = M.isDate(str(v)) ? str(v) : ''; }
      else if (fl.t === 's') { r[fl.k] = fl.opts.indexOf(str(v)) >= 0 ? str(v) : (fl.req ? '' : fl.def || ''); }
      else r[fl.k] = str(v);
    });
    return r;
  }

  /* Strict: used when the owner saves. Returns error strings like "required:title". */
  function validate(spec, r, exists) {
    var errs = [];
    spec.fields.forEach(function (fl) {
      var v = r[fl.k];
      if (fl.t === 'n') {
        if (v !== null && !isFinite(v)) { errs.push('bad-number:' + fl.k); return; }
        if (v !== null && fl.min !== undefined && v < fl.min) errs.push('range:' + fl.k);
        if (v !== null && fl.max !== undefined && v > fl.max) errs.push('range:' + fl.k);
      }
      if (fl.req && (v === '' || v === null)) errs.push('required:' + fl.k);
      if (fl.t === 'r' && v && exists && !exists(fl.to, v)) errs.push('bad-ref:' + fl.k);
    });
    if (!errs.length && spec.check) errs = errs.concat(spec.check(r));
    return errs;
  }

  function titleOf(spec, r, lookup) {
    if (spec.key === 'habitlogs') { var h = lookup && lookup('habits', r.habitId); return (h ? h.title : '?') + ' · ' + r.date; }
    return r.title;
  }

  E.schema = { OPT: OPT, SYSTEMS: SYSTEMS, collections: C, order: Object.keys(C), coerce: coerce, validate: validate,
    titleOf: titleOf, normDigits: normDigits,
    optLabel: function (lang, v) { var p = OPT[v]; return p ? p[lang === 'en' ? 1 : 0] : v; } };
})(typeof window !== 'undefined' ? window : globalThis);
