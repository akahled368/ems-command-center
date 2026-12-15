/* System directory. `status` is copied from the Notion registry "EMS SYSTEMS - Directory"
 * as read on `AS_OF`; null means the module is not registered there. It is not live. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var AS_OF = '2026-12-14';

  function s(id, code, status, ar, en, purposeAr, purposeEn, planned, noteAr, noteEn) {
    return { id: id, code: code, status: status, name: { ar: ar, en: en },
      purpose: { ar: purposeAr, en: purposeEn }, planned: planned, note: noteAr ? { ar: noteAr, en: noteEn } : null };
  }

  E.systems = {
    AS_OF: AS_OF,
    list: [
      s('all', 'EMS ALL', 'Active', 'النظام الموحّد', 'Unified System',
        'التنسيق بين الأنظمة والأهداف الاستراتيجية وتعارض الأولويات.', 'Cross-system direction, coordination and priority conflicts.',
        [['مؤشرات مشتركة', 'Shared metrics'], ['الأهداف الاستراتيجية', 'Strategic goals']]),
      s('os', 'EMS OS', 'Active', 'التحكم والتشغيل', 'Command and Control',
        'استقبال الأوامر والتوجيه والأولويات والمتابعة والتحقق.', 'Intake, routing, priorities, execution tracking and verification.',
        [['دورة الأمر الكاملة', 'Full command lifecycle'], ['المراجعة اليومية والأسبوعية', 'Daily and weekly reviews']]),
      s('aca', 'EMS ACA', 'Active', 'الأكاديمي', 'Academic',
        'المقررات والاختبارات والمعدل التراكمي وخطة التعافي.', 'Courses, exams, GPA and academic recovery.',
        [['حاسبة سيناريوهات المعدل', 'GPA scenarios'], ['جلسات المذاكرة', 'Study sessions']]),
      s('bus', 'EMS BUS', 'Preparing', 'الأعمال', 'Business',
        'الفرص والموردون والعملاء والعمليات التجارية.', 'Opportunities, suppliers, customers and operations.',
        [['خرائط الموردين والمشترين', 'Supplier and buyer maps'], ['مساحة لكل مشروع', 'Per-project workspace']]),
      s('fin', 'EMS FIN', null, 'المالية', 'Financial Intelligence',
        'الميزانيات والتدفق النقدي واقتصاديات الوحدة والسيناريوهات.', 'Budgets, cash flow, unit economics and scenarios.',
        [['فصل الفعلي عن المتوقع والافتراض', 'Actual vs forecast vs assumption'], ['نماذج مالية', 'Financial models']],
        'ليس نظامًا مسجّلًا في Notion (قرار 2026-11-09)؛ موجود كخيار للمهام فقط.',
        'Not a registered system in Notion (2026-11-09 decision); it exists only as a task option.'),
      s('health', 'EMS HEALTH', null, 'الصحة والطاقة البدنية', 'Health and Capacity',
        'النشاط والنوم والعادات. وحدة خاصة ومعزولة، بلا تشخيص طبي.', 'Activity, sleep and habits. Private, isolated, no medical diagnosis.',
        [['سجلات اختيارية على الجهاز', 'Optional on-device logs']],
        'في Notion يغطي "EMS HUM" هذا المجال (قيد التجهيز). هذه الوحدة لا تحفظ أي بيانات صحية حاليًا.',
        'In Notion this domain is "EMS HUM" (Preparing). This module stores no health data yet.'),
      s('human', 'EMS HUMAN', null, 'تنمية القدرات', 'Human Development',
        'المهارات والتفاوض والتفكير المنظومي وإدارة العمليات.', 'Skills, negotiation, systems thinking and operations.',
        [['تقييم القدرات بالأدلة', 'Evidence-based capability assessment']],
        'فصل جديد عن الصحة حسب أمر العمل؛ غير مسجّل في Notion بعد.',
        'Split from Health by the work order; not yet registered in Notion.'),
      s('int', 'EMS INT', 'Preparing', 'البحث والاستخبارات', 'Intelligence and Research',
        'أسئلة البحث والمصادر وتقييم الأدلة.', 'Research questions, sources and evidence.',
        [['سجل المصادر والتواريخ', 'Sources with dates']]),
      s('nbl', 'EMS NBL', 'Preparing', 'الأصول والمدى الطويل', 'Assets and Long Term',
        'الأصول والملكية والأراضي ودراسات الجدوى.', 'Assets, ownership, land and feasibility.',
        [['جاهزية الأصل ومتطلبات رأس المال', 'Asset readiness and capital needs']]),
      s('knowledge', 'EMS KNOWLEDGE', null, 'المعرفة', 'Knowledge',
        'المفاهيم والدروس والقرارات مرتبطة بالعمل.', 'Concepts, lessons and decisions linked to work.',
        [['قاعدة معرفة قابلة للبحث', 'Searchable knowledge base']],
        'قاعدة المعرفة الحالية في Notion.', 'The current knowledge base lives in Notion.'),
      s('games', 'EMS GAMES', null, 'سلسلة المحاكاة', 'Game Series',
        'مختبر نظرية الألعاب ومحاكاة العمليات والقرارات والساحة الأكاديمية.', 'Game theory, operations, economic decisions and academic arena.',
        [['مختبر نظرية الألعاب (المرحلة 4)', 'Game Theory Lab (Phase 4)']],
        'لا توجد محاكاة قابلة للعب بعد.', 'No playable simulation yet.')
    ],
    /* Which module shows a task with this owning-system value. */
    forTaskSystem: function (value) {
      var v = value === 'EMS HUM' ? 'EMS HEALTH' : value;
      return this.list.filter(function (x) { return x.code === v; })[0] || null;
    },
    taskOptions: ['EMS ALL', 'EMS OS', 'EMS ACA', 'EMS BUS', 'EMS FIN', 'EMS HUM', 'EMS INT', 'EMS NBL']
  };

  /* Clearly fictional records for trying the interface. */
  E.mock = function (today) {
    var d = function (n) { return new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); };
    var m = { label: 'mock', source: 'demo' };
    var t = function (o) { return Object.assign({}, m, o); };
    return JSON.stringify({
      schema: E.store.SCHEMA,
      projects: [t({ id: 'mock-p1', title: 'مشروع تجريبي: متجر افتراضي', system: 'EMS BUS', status: 'In progress' })],
      tasks: [
        t({ id: 'mock-1', title: 'تجريبي: مراجعة الفصل الثالث', system: 'EMS ACA', status: 'In progress', priority: 'P1', due: d(3), nextAction: 'حل خمس مسائل', focus: 'main' }),
        t({ id: 'mock-2', title: 'تجريبي: مقارنة ثلاثة موردين', system: 'EMS BUS', status: 'In progress', priority: 'P2', nextAction: 'طلب عرض سعر', blocker: 'لا توجد عينة بعد', projectId: 'mock-p1', focus: 'support' }),
        t({ id: 'mock-3', title: 'تجريبي: ترتيب ملفات البحث', system: 'EMS INT', status: 'Not started', priority: 'P3', due: d(-2) })
      ],
      decisions: [t({ id: 'mock-d1', title: 'قرار تجريبي: اختبار صغير قبل التوسع', system: 'EMS BUS', status: 'Proposed', date: today })]
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
