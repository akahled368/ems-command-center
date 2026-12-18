/* System directory. `status` is copied from the Notion registry "EMS SYSTEMS - Directory"
 * as read on `AS_OF`; null means the module is not registered there. It is not live. */
(function (root) {
  'use strict';
  var E = root.EMS = root.EMS || {};
  var AS_OF = '2026-12-18';

  function s(id, code, status, ar, en, purposeAr, purposeEn, planned, noteAr, noteEn) {
    return { id: id, code: code, status: status, name: { ar: ar, en: en },
      purpose: { ar: purposeAr, en: purposeEn }, planned: planned, note: noteAr ? { ar: noteAr, en: noteEn } : null };
  }

  var SYSTEMS = {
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
        [['ربط المذاكرة بخطة الفصل كاملة', 'Full semester planner'], ['دراسات ما بعد التخرج', 'Postgraduate planning']]),
      s('bus', 'EMS BUS', 'Preparing', 'الأعمال', 'Business',
        'الفرص والموردون والعملاء والعمليات التجارية.', 'Opportunities, suppliers, customers and operations.',
        [['أسواق ومناطق وقنوات بيع', 'Markets, regions and channels'], ['سلسلة الإمداد', 'Supply chain']]),
      s('fin', 'EMS FIN', null, 'المالية', 'Financial Intelligence',
        'الميزانيات والتدفق النقدي واقتصاديات الوحدة والسيناريوهات.', 'Budgets, cash flow, unit economics and scenarios.',
        [['اقتصاديات الوحدة وتحليل الحساسية', 'Unit economics and sensitivity'], ['نماذج وسيناريوهات مالية', 'Financial models and scenarios']],
        'ليس نظامًا مسجّلًا في Notion (قرار 2026-11-09)؛ موجود كخيار للمهام فقط.',
        'Not a registered system in Notion (2026-11-09 decision); it exists only as a task option.'),
      s('human', 'EMS HUM', 'Preparing', 'الأداء والقدرات البشرية', 'Human Performance',
        'العادات والمهارات والتفاوض والتفكير المنظومي وإدارة الطاقة.', 'Habits, skills, negotiation, systems thinking and personal capacity.',
        [['تنمية المهارات والقدرات', 'Skills and capability development'], ['الصحة والنشاط (غير منفذ بعد)', 'Health and activity (not implemented yet)']],
        'هذا هو نظام EMS HUM المعتمد في دليل Notion. سجلات العادات والأهداف والمهارات متاحة محليًا؛ تتبع الصحة التفصيلي غير منفذ.',
        'This is the canonical EMS HUM system in Notion. Habits, goals and skills are available locally; detailed health tracking is not implemented.'),
      s('int', 'EMS INT', 'Preparing', 'البحث والاستخبارات', 'Intelligence and Research',
        'أسئلة البحث والمصادر وتقييم الأدلة.', 'Research questions, sources and evidence.',
        [['سجل المصادر والتواريخ', 'Sources with dates']]),
      s('nbl', 'EMS NBL', 'Preparing', 'الأصول والمدى الطويل', 'Assets and Long Term',
        'الأصول والملكية والأراضي ودراسات الجدوى.', 'Assets, ownership, land and feasibility.',
        [['جاهزية الأصل ومتطلبات رأس المال', 'Asset readiness and capital needs']]),
      s('knowledge', 'EMS KNOWLEDGE', null, 'المعرفة', 'Knowledge',
        'المفاهيم والدروس والقرارات مرتبطة بالعمل.', 'Concepts, lessons and decisions linked to work.',
        [['روابط بين المفاهيم والدروس', 'Concept and lesson graph']],
        'قاعدة المعرفة الحالية في Notion.', 'The current knowledge base lives in Notion.'),
      s('games', 'EMS GAMES', null, 'سلسلة المحاكاة', 'Game Series',
        'مختبر نظرية الألعاب ومحاكاة العمليات والقرارات والساحة الأكاديمية.', 'Game theory, operations, economic decisions and academic arena.',
        [['مختبر نظرية الألعاب (المرحلة 4)', 'Game Theory Lab (Phase 4)']],
        'لا توجد محاكاة قابلة للعب بعد.', 'No playable simulation yet.')
    ],
    /* Registered = a row in the Notion registry (7 systems). Anything else is a support module or planned work, never listed as a system. */
    /* Which module shows a task with this owning-system value. */
    forTaskSystem: function (value) {
      var v = value === 'EMS HUMAN' ? 'EMS HUM' : value;
      return this.list.filter(function (x) { return x.code === v; })[0] || null;
    },
    taskOptions: ['EMS ALL', 'EMS OS', 'EMS ACA', 'EMS BUS', 'EMS FIN', 'EMS HUM', 'EMS INT', 'EMS NBL']
  };
  SYSTEMS.list.forEach(function (x) {
    x.registered = x.status !== null;
    x.stage = x.registered ? x.status : (x.id === 'games' ? 'Planned' : 'Module');
    x.opens = x.id === 'games' ? 'status' : 'workspace';
  });
  E.systems = SYSTEMS;
})(typeof window !== 'undefined' ? window : globalThis);
