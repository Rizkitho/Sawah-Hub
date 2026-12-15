// English / Egyptian Arabic (عربي مصري) interface strings. The chosen language is kept in the "lang" cookie.
// Keys missing from the Arabic table fall back to English, so untranslated pages still render.
export type Lang = 'en' | 'ar';
export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'ar';
export const dirOf = (l: Lang) => (l === 'ar' ? 'rtl' : 'ltr');

const en = {
  // shell
  'shell.sign_out': 'Sign out', 'shell.language': 'عربي', 'shell.language_label': 'Switch to Egyptian Arabic',
  'shell.demo': 'Demo mode: Supabase keys are not set. Sample data only; nothing is saved.',
  'clock.in': 'Clock in', 'clock.out': 'Clock out', 'clock.in_since': 'Clocked in {time}', 'clock.late_badge': 'Late ({n} min)',
  'clock.no_shift': 'No shift now', 'clock.starts': 'Shift starts {time}', 'clock.running_late': 'Running late: {n} min',
  // nav
  'nav./dashboard': 'Dashboard', 'nav./services': 'Services', 'nav./visa-templates': 'Visa templates (Kuwaiti)', 'nav./visa-cases': 'Client visa cases',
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
  'case.translate': 'اشرح / ترجم بالمصري',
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
  'shell.sign_out': 'خروج', 'shell.language': 'EN', 'shell.language_label': 'Switch to English',
  'shell.demo': 'وضع تجريبي: مفاتيح Supabase مش متظبطة. بيانات للعرض بس ومفيش حاجة بتتحفظ.',
  'clock.in': 'سجّل حضور', 'clock.out': 'سجّل انصراف', 'clock.in_since': 'حاضر من {time}', 'clock.late_badge': 'متأخر ({n} دقيقة)',
  'clock.no_shift': 'مفيش شيفت دلوقتي', 'clock.starts': 'الشيفت بيبدأ {time}', 'clock.running_late': 'متأخر: {n} دقيقة',
  'nav./dashboard': 'الرئيسية', 'nav./services': 'الخدمات', 'nav./visa-templates': 'متطلبات الفيزا (كويتيين)', 'nav./visa-cases': 'ملفات فيزا العملاء',
  'nav./visa-log': 'سجل عمليات الفيزا', 'nav./chat': 'الشات', 'nav./direct-messages': 'الرسايل الخاصة', 'nav./roster': 'جدول الشيفتات', 'nav./attendance': 'الحضور والانضباط',
  'nav./breaks-swaps': 'البريكات والتبديل', 'nav./daily-sheet': 'شيت اليوم', 'nav./daily-submissions': 'التقارير اليومية', 'nav./inquiries': 'الاستفسارات', 'nav./performance': 'الأداء',
  'nav./admin/users': 'المستخدمين والصلاحيات', 'nav./admin/branding': 'الهوية', 'nav./admin/reports': 'مركز التقارير', 'nav./ai-assistant': 'المساعد الذكي',
  'role.admin': 'أدمن · مسؤول الـSLA والمبيعات', 'role.visa_manager': 'مشرف الفيزا', 'role.team_leader': 'تيم ليدر', 'role.agent': 'موظف',
  'role.management': 'الإدارة', 'role.operations': 'العمليات', 'role.hr': 'الموارد البشرية',
  'dept.sales': 'المبيعات', 'dept.visa': 'الفيزا', 'dept.operations': 'العمليات', 'dept.hr': 'الموارد البشرية', 'dept.management': 'الإدارة', 'dept.all': 'كل الأقسام',
  'case.collecting': 'بيتجمع (المبيعات)', 'case.submitted': 'مستني فريق الفيزا', 'case.processing': 'الفيزا شغالة عليه',
  'case.pending_review': 'مستني مراجعة المشرف', 'case.returned': 'راجع للتعديل', 'case.approved': 'متوافق عليه',
  'case.booked': 'الميعاد اتحجز: بلّغ العميل', 'case.client_notified': 'العميل اتبلّغ',
  'case.all_cases': 'كل الملفات', 'case.queue': 'طابور فريق الفيزا', 'case.review': 'مراجعة المشرف', 'case.my_appointments': 'مواعيد لازم أبلّغ بيها', 'case.alerts': 'محتاج متابعة',
  'case.search': 'دوّر باسم العميل أو التليفون أو البلد أو رقم الملف', 'search': 'بحث',
  'case.appointment': 'الميعاد المحجوز', 'case.appointment_kw': '{when} (بتوقيت الكويت)', 'case.ref': 'رقم الحجز', 'case.notes': 'ملاحظات',
  'case.client_notified_btn': 'تم إبلاغ العميل', 'case.client_notified_done': 'العميل اتبلّغ عن طريق {name}، {when}',
  'case.notify_prompt': 'كلّم العميل أو ابعتله الميعاد ده، وبعدين أكّد هنا.', 'case.booked_by': 'اتحجز عن طريق {name}، {when}',
  'case.finish_title': 'خلّص الحجز على موقع الفيزا', 'case.finish_hint': 'راجع كل الورق المطلوب، احجز الميعاد على موقع الفيزا، وبعدين اكتبه هنا. الملف هيرجع على طول لـ{name}.',
  'case.appt_date': 'تاريخ الميعاد', 'case.appt_time': 'ساعة الميعاد (الكويت)', 'case.appt_ref': 'رقم الحجز (اختياري)', 'case.appt_notes': 'ملاحظات للمبيعات (اختياري)',
  'case.finish_btn': 'خلّص الحجز ورجّع الملف للمبيعات', 'case.locked': 'مقفول لحد ما كل الحاجات المطلوبة تتراجع (فاضل {n}).',
  'case.translate': 'اشرح / ترجم بالمصري', 'case.portal_checklist': 'قايمة مراجعة موقع الفيزا', 'case.sales_checklist': 'قايمة تجميع المبيعات', 'case.start_processing': 'استلم الطلب',
  'alert.unbooked_overdue': 'متأخر: مفيش ميعاد اتحجز بقاله {hours} ساعة', 'alert.unbooked_waiting': 'مستني {hours} ساعة من غير ميعاد',
  'alert.travel_soon': 'العميل مسافر بعد {days} يوم', 'alert.unnotified_waiting': 'العميل ماتبلّغش بقاله {hours} ساعة',
  'alert.appointment_soon_unnotified': 'الميعاد بعد {hours} ساعة والعميل لسه ماتبلّغش', 'badge.today': 'الميعاد النهارده', 'badge.tomorrow': 'الميعاد بكرة',
  'alert.none': 'مفيش حاجة محتاجة متابعة دلوقتي.',
  'roster.online': 'في الشيفت', 'roster.late': 'متأخر', 'roster.break': 'في بريك', 'roster.upcoming': 'جاي', 'roster.offline': 'خارج الشيفت (خلص)', 'roster.clocked_out': 'سجّل انصراف',
  'roster.late_min': 'متأخر: {n} دقيقة', 'roster.title': 'جدول الشيفتات', 'roster.manage': 'إدارة الشيفتات',
  'att.title': 'الحضور والانضباط', 'att.on_time': 'في الميعاد', 'att.late': 'متأخر ({n} دقيقة)', 'att.not_clocked_in': 'ماسجّلش حضور', 'att.upcoming': 'لسه مابدأش',
  'att.date': 'التاريخ', 'att.show': 'اعرض', 'att.name': 'الاسم', 'att.shift': 'الشيفت', 'att.scheduled': 'المفروض', 'att.in': 'الحضور', 'att.out': 'الانصراف', 'att.status': 'الانضباط', 'att.now': 'دلوقتي',
  'att.summary': '{on} في الميعاد · {late} متأخر · {none} ماسجّلش · {online} في الشيفت دلوقتي',
  'dash.welcome': 'أهلاً يا {name}', 'dash.signed_in_as': 'داخل كـ{role} في قسم {dept}.', 'dash.my_shift': 'شيفتي', 'dash.no_shift': 'مفيش شيفت في الـ24 ساعة الجاية.',
  'dash.visa_alerts': 'ملفات فيزا محتاجة متابعة', 'dash.open': 'افتح',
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
export const locale = (l: Lang) => (l === 'ar' ? 'ar-EG' : 'en-GB');
