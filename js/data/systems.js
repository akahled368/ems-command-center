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
        [['ربط المذاكرة بخطة الفصل كاملة', 'Full semester planner'], ['دراسات ما بعد التخرج', 'Postgraduate planning']]),
      s('bus', 'EMS BUS', 'Preparing', 'الأعمال', 'Business',
        'الفرص والموردون والعملاء والعمليات التجارية.', 'Opportunities, suppliers, customers and operations.',
        [['أسواق ومناطق وقنوات بيع', 'Markets, regions and channels'], ['سلسلة الإمداد', 'Supply chain']]),
      s('fin', 'EMS FIN', null, 'المالية', 'Financial Intelligence',
        'الميزانيات والتدفق النقدي واقتصاديات الوحدة والسيناريوهات.', 'Budgets, cash flow, unit economics and scenarios.',
        [['اقتصاديات الوحدة وتحليل الحساسية', 'Unit economics and sensitivity'], ['نماذج وسيناريوهات مالية', 'Financial models and scenarios']],
        'ليس نظامًا مسجّلًا في Notion (قرار 2026-11-09)؛ موجود كخيار للمهام فقط.',
        'Not a registered system in Notion (2026-11-09 decision); it exists only as a task option.'),
      s('health', 'EMS HEALTH', null, 'الصحة والطاقة البدنية', 'Health and Capacity',
        'النشاط والنوم والعادات. وحدة خاصة ومعزولة، بلا تشخيص طبي.', 'Activity, sleep and habits. Private, isolated, no medical diagnosis.',
        [['نوم ونشاط وتغذية (اختياري ومعزول)', 'Sleep, activity and nutrition (optional, isolated)']],
        'غير منفذ: لا يحفظ أي بيانات صحية. في Notion تغطي «EMS HUM» هذا المجال.',
        'Not built: stores no health data. In Notion this domain sits under "EMS HUM".'),
      s('human', 'EMS HUMAN', null, 'تنمية القدرات', 'Human Development',
        'المهارات والتفاوض والتفكير المنظومي وإدارة العمليات.', 'Skills, negotiation, systems thinking and operations.',
        [['تقييمات عملية للقدرات', 'Practical capability assessments']],
        'يقابل «EMS HUM» في Notion (قيد التجهيز)؛ هذه الوحدة غير مسجلة هناك باسمها.',
        'Corresponds to "EMS HUM" in Notion (Preparing); this module is not registered there under this name.'),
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
    /* Which module shows a task with this owning-system value. */
    forTaskSystem: function (value) {
      var v = value === 'EMS HUM' ? 'EMS HUMAN' : value;
      return this.list.filter(function (x) { return x.code === v; })[0] || null;
    },
    taskOptions: ['EMS ALL', 'EMS OS', 'EMS ACA', 'EMS BUS', 'EMS FIN', 'EMS HUM', 'EMS INT', 'EMS NBL']
  };
})(typeof window !== 'undefined' ? window : globalThis);
