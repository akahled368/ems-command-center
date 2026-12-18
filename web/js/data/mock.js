/* Clearly fictional records for trying the interface. Every record is labelled "mock". */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  E.mock = function (today) {
    var d = function (n) { return new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); };
    var t = function (o) { return Object.assign({ label: 'mock', source: 'demo' }, o); };
    return JSON.stringify({
      schema: E.store.SCHEMA,
      projects: [t({ id: 'mock-p1', title: 'مشروع تجريبي: متجر افتراضي', system: 'EMS BUS', status: 'In progress', nextAction: 'مقارنة موردين افتراضيين' })],
      tasks: [
        t({ id: 'mock-1', title: 'تجريبي: مراجعة الفصل الثالث', system: 'EMS ACA', status: 'In progress', priority: 'P1', due: d(3), nextAction: 'حل خمس مسائل', focus: 'main' }),
        t({ id: 'mock-2', title: 'تجريبي: مقارنة ثلاثة موردين', system: 'EMS BUS', status: 'In progress', priority: 'P2', nextAction: 'طلب عرض سعر', blocker: 'لا توجد عينة بعد', projectId: 'mock-p1', focus: 'support' }),
        t({ id: 'mock-3', title: 'تجريبي: ترتيب ملفات البحث', system: 'EMS INT', status: 'Not started', priority: 'P3', due: d(-2) })
      ],
      decisions: [t({ id: 'mock-d1', title: 'قرار تجريبي: اختبار صغير قبل التوسع', system: 'EMS BUS', status: 'Proposed', date: today })],
      courses: [t({ id: 'mock-c1', title: 'مادة تجريبية أ', credits: 3, status: 'Completed', gradePoints: 3.3 }),
        t({ id: 'mock-c2', title: 'مادة تجريبية ب', credits: 4, status: 'Active', semester: 'تجريبي' })],
      assessments: [t({ id: 'mock-a1', title: 'اختبار تجريبي 1', courseId: 'mock-c2', kind: 'Quiz', date: d(-10), score: 12, maxScore: 20, weight: 10 }),
        t({ id: 'mock-a2', title: 'ميدتيرم تجريبي', courseId: 'mock-c2', kind: 'Midterm', date: d(6), weight: 30, maxScore: 30 })],
      questions: [t({ id: 'mock-q1', title: 'سؤال تجريبي: ما تعريف تكلفة الفرصة؟', answer: 'قيمة أفضل بديل تم التخلي عنه.', courseId: 'mock-c2', attempts: 0, correct: 0 })],
      parties: [t({ id: 'mock-b1', title: 'مورد تجريبي', role: 'Supplier' })],
      deals: [t({ id: 'mock-dl1', title: 'صفقة تجريبية', partyId: 'mock-b1', projectId: 'mock-p1', stage: 'Lead', basis: 'Assumption', qty: 100, unit: 'كجم', unitCost: 10, unitPrice: 14 })],
      transactions: [t({ id: 'mock-t1', title: 'إيراد تجريبي', kind: 'Income', amount: 1000, date: d(-5), basis: 'Forecast', category: 'مبيعات' }),
        t({ id: 'mock-t2', title: 'مصروف تجريبي', kind: 'Expense', amount: 400, date: d(-4), basis: 'Forecast', category: 'نقل' })],
      notes: [t({ id: 'mock-n1', title: 'ملاحظة تجريبية', kind: 'Idea', body: 'نص تجريبي للبحث.', tags: 'تجربة', projectId: 'mock-p1' })]
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
