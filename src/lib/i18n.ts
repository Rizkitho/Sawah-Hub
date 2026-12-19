// English / Arabic (Modern Standard Arabic) interface strings. The chosen language is kept in the "lang" cookie.
// Keys missing from the Arabic table fall back to English, so untranslated pages still render.
export type Lang = 'en' | 'ar';
export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'ar';
export const dirOf = (l: Lang) => (l === 'ar' ? 'rtl' : 'ltr');

const en = {
  // shell
  'shell.sign_out': 'Sign out', 'shell.language': 'عربي', 'shell.language_label': 'Switch to Arabic',
  'shell.demo': 'Demo mode: Supabase keys are not set. Sample data only; nothing is saved.',
  'clock.in': 'Clock in', 'clock.out': 'Clock out', 'clock.in_since': 'Clocked in {time}', 'clock.late_badge': 'Late ({n} min)',
  'clock.no_shift': 'No shift now', 'clock.starts': 'Shift starts {time}', 'clock.running_late': 'Running late: {n} min',
  // nav
  'nav./dashboard': 'Dashboard', 'nav./visa-templates': 'Visa templates', 'nav./visa-daily': 'Visa Daily sheet', 'nav./visa-cases': 'Client visa cases',
  'nav./visa-log': 'Visa operations log', 'nav./chat': 'Chat', 'nav./direct-messages': 'Direct messages', 'nav./roster': 'Roster', 'nav./attendance': 'Attendance',
  'nav./breaks-swaps': 'Breaks & swaps', 'nav./daily-sheet': 'Daily sheet', 'nav./daily-submissions': 'Daily submissions', 'nav./inquiries': 'Inquiries', 'nav./performance': 'Performance',
  'nav./admin/users': 'Users & roles', 'nav./admin/branding': 'Branding', 'nav./admin/reports': 'Reports center', 'nav./ai-assistant': 'AI assistant',
  // roles and departments
  'role.admin': 'Admin · SLA & Sales Mentor', 'role.visa_manager': 'Visa Supervisor', 'role.team_leader': 'Team leader', 'role.agent': 'Agent',
  'role.management': 'Management', 'role.operations': 'Operations', 'role.hr': 'HR',
  'dept.sales': 'Sales', 'dept.visa': 'Visa', 'dept.operations': 'Operations', 'dept.hr': 'HR', 'dept.management': 'Management', 'dept.all': 'All departments',
  // case statuses
  'case.collecting': 'Collecting (Sales)', 'case.submitted': 'Waiting for Visa team', 'case.processing': 'Visa processing',
  'case.pending_review': 'Awaiting manager review', 'case.returned': 'Returned for fixes', 'case.approved': 'Approved',
  'case.booked': 'Appointment booked: notify client', 'case.client_notified': 'Client notified',
  // case page
  'case.all_cases': 'All cases', 'case.queue': 'Visa team queue', 'case.review': 'Manager review', 'case.my_appointments': 'My appointments to notify', 'case.alerts': 'Needs attention',
  'case.search': 'Search client, phone, country or case number', 'search': 'Search',
  'case.appointment': 'Booked appointment', 'case.appointment_kw': '{when} (Kuwait time)', 'case.ref': 'Reference', 'case.notes': 'Notes',
  'case.client_notified_btn': 'Client Notified', 'case.client_notified_done': 'Client notified by {name}, {when}',
  'case.notify_prompt': 'Call or message the client with this appointment, then confirm.', 'case.booked_by': 'Booked by {name}, {when}',
  'case.finish_title': 'Finish booking on the visa website', 'case.finish_hint': 'Verify every required item, book the appointment on the external visa website, then enter it here. The case goes straight back to {name}.',
  'case.appt_date': 'Appointment date', 'case.appt_time': 'Appointment time (Kuwait)', 'case.appt_ref': 'Booking reference (optional)', 'case.appt_notes': 'Notes for Sales (optional)',
  'case.finish_btn': 'Mark booking finished and return to Sales', 'case.locked': 'Locked until every required item is verified ({n} left).',
  'case.portal_checklist': 'Visa Portal Checklist', 'case.sales_checklist': 'Sales Collection Checklist', 'case.start_processing': 'Pick up request',
  'case.translate': 'Explain in Arabic',
  // alerts
  'alert.unbooked_overdue': 'Overdue: no appointment booked after {hours} h', 'alert.unbooked_waiting': 'Waiting {hours} h without an appointment',
  'alert.travel_soon': 'Client travels in {days} day(s)', 'alert.unnotified_waiting': 'Client not notified for {hours} h',
  'alert.appointment_soon_unnotified': 'Appointment in {hours} h and client not notified yet', 'badge.today': 'Appointment today', 'badge.tomorrow': 'Appointment tomorrow',
  'alert.none': 'Nothing needs attention right now.',
  // roster and attendance
  'roster.online': 'In shift', 'roster.late': 'Running late', 'roster.break': 'On break', 'roster.upcoming': 'Upcoming', 'roster.offline': 'Offline (shift ended)', 'roster.clocked_out': 'Clocked out',
  'roster.late_min': 'Running late: {n} min', 'roster.title': 'Roster', 'roster.manage': 'Manage shifts',
  'att.title': 'Attendance & punctuality', 'att.on_time': 'On time', 'att.late': 'Late ({n} min)', 'att.not_clocked_in': 'Not clocked in', 'att.upcoming': 'Not started',
  'att.date': 'Date', 'att.show': 'Show', 'att.name': 'Name', 'att.shift': 'Shift', 'att.scheduled': 'Scheduled', 'att.in': 'Clock in', 'att.out': 'Clock out', 'att.status': 'Punctuality', 'att.now': 'Now',
  'att.summary': '{on} on time · {late} late · {none} not clocked in · {online} in shift now',
  // dashboard
  'dash.welcome': 'Welcome, {name}', 'dash.signed_in_as': 'Signed in as {role} in {dept}.', 'dash.my_shift': 'My shift', 'dash.no_shift': 'No shift scheduled in the next 24 hours.',
  'dash.visa_alerts': 'Visa cases needing attention', 'dash.open': 'Open',
};
type Key = keyof typeof en;

const ar: Partial<Record<Key, string>> = {
  'shell.sign_out': 'تسجيل الخروج', 'shell.language': 'EN', 'shell.language_label': 'Switch to English',
  'shell.demo': 'وضع تجريبي: مفاتيح Supabase غير مُعدّة. البيانات للعرض فقط ولا يُحفظ أي شيء.',
  'clock.in': 'تسجيل الحضور', 'clock.out': 'تسجيل الانصراف', 'clock.in_since': 'حاضر منذ {time}', 'clock.late_badge': 'متأخر ({n} دقيقة)',
  'clock.no_shift': 'لا توجد وردية الآن', 'clock.starts': 'تبدأ الوردية {time}', 'clock.running_late': 'متأخر: {n} دقيقة',
  'nav./dashboard': 'لوحة التحكم', 'nav./visa-templates': 'متطلبات التأشيرات', 'nav./visa-daily': 'جدول التأشيرات اليومي', 'nav./visa-cases': 'ملفات تأشيرات العملاء',
  'nav./visa-log': 'سجل عمليات التأشيرات', 'nav./chat': 'المحادثات', 'nav./direct-messages': 'الرسائل الخاصة', 'nav./roster': 'جدول الورديات', 'nav./attendance': 'الحضور والانضباط',
  'nav./breaks-swaps': 'الاستراحات والتبديلات', 'nav./daily-sheet': 'الكشف اليومي', 'nav./daily-submissions': 'التقارير اليومية', 'nav./inquiries': 'الاستفسارات', 'nav./performance': 'الأداء',
  'nav./admin/users': 'المستخدمون والصلاحيات', 'nav./admin/branding': 'الهوية البصرية', 'nav./admin/reports': 'مركز التقارير', 'nav./ai-assistant': 'المساعد الذكي',
  'role.admin': 'المدير · مشرف SLA والمبيعات', 'role.visa_manager': 'مشرف التأشيرات', 'role.team_leader': 'قائد الفريق', 'role.agent': 'موظف',
  'role.management': 'الإدارة', 'role.operations': 'العمليات', 'role.hr': 'الموارد البشرية',
  'dept.sales': 'المبيعات', 'dept.visa': 'التأشيرات', 'dept.operations': 'العمليات', 'dept.hr': 'الموارد البشرية', 'dept.management': 'الإدارة', 'dept.all': 'كل الأقسام',
  'case.collecting': 'قيد التجميع (المبيعات)', 'case.submitted': 'بانتظار فريق التأشيرات', 'case.processing': 'قيد معالجة التأشيرة',
  'case.pending_review': 'بانتظار مراجعة المشرف', 'case.returned': 'أُعيد للتعديل', 'case.approved': 'معتمد',
  'case.booked': 'تم حجز الموعد: أبلغ العميل', 'case.client_notified': 'تم إبلاغ العميل',
  'case.all_cases': 'كل الملفات', 'case.queue': 'قائمة انتظار فريق التأشيرات', 'case.review': 'مراجعة المشرف', 'case.my_appointments': 'مواعيد عليّ إبلاغ العملاء بها', 'case.alerts': 'تحتاج متابعة',
  'case.search': 'ابحث باسم العميل أو الهاتف أو الدولة أو رقم الملف', 'search': 'بحث',
  'case.appointment': 'الموعد المحجوز', 'case.appointment_kw': '{when} (بتوقيت الكويت)', 'case.ref': 'رقم الحجز', 'case.notes': 'ملاحظات',
  'case.client_notified_btn': 'تم إبلاغ العميل', 'case.client_notified_done': 'أبلغ {name} العميل، {when}',
  'case.notify_prompt': 'اتصل بالعميل أو راسله بهذا الموعد، ثم أكّد هنا.', 'case.booked_by': 'حجزه {name}، {when}',
  'case.finish_title': 'إتمام الحجز على موقع التأشيرات', 'case.finish_hint': 'تحقق من كل المستندات المطلوبة، واحجز الموعد على موقع التأشيرات، ثم أدخله هنا. سيعود الملف مباشرة إلى {name}.',
  'case.appt_date': 'تاريخ الموعد', 'case.appt_time': 'وقت الموعد (الكويت)', 'case.appt_ref': 'رقم الحجز (اختياري)', 'case.appt_notes': 'ملاحظات للمبيعات (اختياري)',
  'case.finish_btn': 'إتمام الحجز وإعادة الملف إلى المبيعات', 'case.locked': 'مقفل حتى يتم التحقق من كل العناصر المطلوبة (متبقٍ {n}).',
  'case.translate': 'اشرح / ترجم إلى العربية', 'case.portal_checklist': 'قائمة مراجعة موقع التأشيرات', 'case.sales_checklist': 'قائمة تجميع المبيعات', 'case.start_processing': 'استلام الطلب',
  'alert.unbooked_overdue': 'متأخر: لم يُحجز موعد منذ {hours} ساعة', 'alert.unbooked_waiting': 'بانتظار موعد منذ {hours} ساعة',
  'alert.travel_soon': 'يسافر العميل خلال {days} يوم', 'alert.unnotified_waiting': 'لم يُبلَّغ العميل منذ {hours} ساعة',
  'alert.appointment_soon_unnotified': 'الموعد بعد {hours} ساعة ولم يُبلَّغ العميل بعد', 'badge.today': 'الموعد اليوم', 'badge.tomorrow': 'الموعد غدًا',
  'alert.none': 'لا يوجد ما يحتاج متابعة الآن.',
  'roster.online': 'في الوردية', 'roster.late': 'متأخر', 'roster.break': 'في استراحة', 'roster.upcoming': 'قادم', 'roster.offline': 'خارج الوردية (انتهت)', 'roster.clocked_out': 'سجّل الانصراف',
  'roster.late_min': 'متأخر: {n} دقيقة', 'roster.title': 'جدول الورديات', 'roster.manage': 'إدارة الورديات',
  'att.title': 'الحضور والانضباط', 'att.on_time': 'في الموعد', 'att.late': 'متأخر ({n} دقيقة)', 'att.not_clocked_in': 'لم يسجّل الحضور', 'att.upcoming': 'لم تبدأ بعد',
  'att.date': 'التاريخ', 'att.show': 'عرض', 'att.name': 'الاسم', 'att.shift': 'الوردية', 'att.scheduled': 'المقرر', 'att.in': 'الحضور', 'att.out': 'الانصراف', 'att.status': 'الانضباط', 'att.now': 'الآن',
  'att.summary': '{on} في الموعد · {late} متأخر · {none} لم يسجّل · {online} في الوردية الآن',
  'dash.welcome': 'مرحبًا، {name}', 'dash.signed_in_as': 'مسجّل الدخول بصفة {role} في قسم {dept}.', 'dash.my_shift': 'ورديتي', 'dash.no_shift': 'لا توجد وردية خلال الـ24 ساعة القادمة.',
  'dash.visa_alerts': 'ملفات تأشيرات تحتاج متابعة', 'dash.open': 'فتح',
};

export type TKey = Key;
export function t(lang: Lang, key: Key, vars?: Record<string, string | number>): string {
  let s = (lang === 'ar' ? ar[key] : undefined) ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
// For keys built at runtime (statuses, roles, nav hrefs)
export const tk = (lang: Lang, key: string, vars?: Record<string, string | number>) => (key in en ? t(lang, key as Key, vars) : key);
export const missingArabic = () => (Object.keys(en) as Key[]).filter((k) => !(k in ar));
export const locale = (l: Lang) => (l === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
