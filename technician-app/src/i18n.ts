import { UR } from './i18n-ur';

export type Lang = 'en' | 'ar' | 'ur';

const AR: Record<string, string> = {
  'Home': 'الرئيسية',
  'Menu': 'القائمة',
  'Close': 'إغلاق',
  'Profile': 'حسابي',
  'Good morning': 'صباح الخير',
  'Good afternoon': 'مساء الخير',
  'Good evening': 'مساء الخير',
  'Current job': 'العمل الحالي',
  'Next job': 'العمل التالي',
  'NEW': 'جديد',
  'Later today': 'لاحقاً اليوم',
  'See all': 'عرض الكل',
  'jobs done': 'أعمال منتهية',
  'since': 'منذ',
  'Punch in to start your day': 'سجّل حضورك لتبدأ يومك',
  'Continue': 'متابعة',
  'All jobs done': 'انتهت كل الأعمال',
  'No jobs yet': 'لا توجد أعمال بعد',
  'No jobs here': 'لا توجد أعمال هنا',
  'open': 'مفتوحة',
  'All': 'الكل',
  'Confirmed': 'تم التأكيد',
  'No alerts yet': 'لا توجد تنبيهات بعد',
  'New jobs assigned to you by the office appear here.': 'تظهر هنا الأعمال الجديدة التي يسندها لك المكتب.',
  'in my van': 'في مركبتي',
  'No requests yet': 'لا توجد طلبات بعد',
  'Ask the warehouse for parts and track them here.': 'اطلب قطعاً من المستودع وتابعها هنا.',
  'Requests': 'الطلبات',
  'History': 'السجل',
  'You are off duty': 'أنت خارج الدوام',
  'No parts used yet.': 'لم تُستخدم قطع بعد.',
  'Signed': 'موقّع',
  'Add a note for the office': 'أضف ملاحظة للمكتب',
  'in van': 'في المركبة',
  'Not stocked': 'غير مخزّن',
  'Waiting for the office': 'بانتظار المكتب',
  'Collect and receive': 'استلم وأكّد',
  'Received': 'تم الاستلام',
  'Ready': 'جاهز',
  'Technician': 'فني',
  Jobs: 'الأعمال', Parts: 'القطع', Alerts: 'التنبيهات', Attendance: 'الحضور', More: 'المزيد',
  'Sign in': 'تسجيل الدخول', Username: 'اسم المستخدم', Password: 'كلمة المرور', 'Sign out': 'تسجيل الخروج',
  'Wrong username or password': 'اسم المستخدم أو كلمة المرور غير صحيحة',
  Today: 'اليوم', 'No jobs yet. Jobs the office assigns to you appear here.': 'لا توجد أعمال بعد. تظهر هنا الأعمال التي يسندها لك المكتب.',
  Normal: 'عادي', High: 'عالي', Urgent: 'عاجل', Assigned: 'مسند', 'On the way': 'في الطريق', 'On site': 'في الموقع', Done: 'منتهي', Open: 'فتح',
  'Start travel': 'بدء التوجه', 'Check in at site': 'تسجيل الوصول في الموقع', Navigate: 'الملاحة', 'Update location': 'تحديث الموقع',
  'Check in first to unlock the steps below.': 'سجّل الوصول أولاً لفتح الخطوات أدناه.',
  Checklist: 'قائمة الفحص', 'Machine parts': 'قطع الماكينة', OK: 'سليم', Replace: 'استبدال', 'Parts used': 'القطع المستخدمة', 'Add part': 'إضافة قطعة',
  Photos: 'الصور', 'Before photo': 'صورة قبل العمل', 'After photo': 'صورة بعد العمل', 'Take photo': 'التقاط صورة', Retake: 'إعادة',
  'Customer signature': 'توقيع العميل', 'Name of person signing': 'اسم الموقّع', 'Sign here': 'وقّع هنا', Clear: 'مسح', Notes: 'ملاحظات',
  'Complete job': 'إنهاء العمل', 'Still needed': 'ما زال مطلوباً', 'Job completed': 'تم إنهاء العمل', Back: 'رجوع',
  'Punch in': 'تسجيل الحضور', 'Punch out': 'تسجيل الانصراف', 'Start duty': 'بدء الدوام', 'End duty': 'إنهاء الدوام',
  'Take a photo of the vehicle odometer, then check the reading.': 'صوّر عداد المركبة ثم راجع القراءة.', 'Take odometer photo': 'تصوير العداد',
  'Odometer reading': 'قراءة العداد', 'Last reading': 'آخر قراءة', 'On duty': 'على رأس العمل', 'Off duty': 'خارج الدوام', 'Not punched in': 'لم يسجّل الحضور',
  'Request from warehouse': 'طلب من المستودع', 'My van': 'مركبتي', 'Send request': 'إرسال الطلب', 'Receive into my van': 'استلام في مركبتي',
  'Expense claim': 'مطالبة مصروف', 'New supplier': 'مورد جديد', Language: 'اللغة', 'Mark all as read': 'تعليم الكل كمقروء',
  'New job assigned': 'تم إسناد عمل جديد', 'Your job was changed': 'تم تعديل عملك', 'Job taken off your list': 'تم سحب العمل من قائمتك', 'Parts issued to your van': 'تم صرف قطع لمركبتك',
  'I got it': 'تم الاستلام', 'Open the job': 'فتح العمل', URGENT: 'عاجل', 'HIGH PRIORITY': 'أولوية عالية',
  Save: 'حفظ', Cancel: 'إلغاء', Send: 'إرسال', Amount: 'المبلغ', Category: 'الفئة', Note: 'ملاحظة',
};

AR['Menu'] = 'القائمة';
AR['Close'] = 'إغلاق';
AR['Spare parts'] = 'قطع الغيار';
AR['Spare part list'] = 'قائمة قطع الغيار';
AR['Search parts'] = 'ابحث عن قطعة';
AR['Main warehouse'] = 'المستودع الرئيسي';
AR['Price'] = 'السعر';
AR['In my van'] = 'في مركبتي';
AR['Request these'] = 'اطلب هذه';
AR['Initial visit report'] = 'تقرير الزيارة الأولية';
AR['Initial visit'] = 'زيارة أولية';
AR['Machine check'] = 'فحص الماكينة';
AR['Good'] = 'جيد';
AR['Worn'] = 'متآكل';
AR['Faulty'] = 'معطل';
AR['Fault found'] = 'العطل المكتشف';
AR['Fault type'] = 'نوع العطل';
AR['What is wrong'] = 'ما هو العطل';
AR['Recommended action'] = 'الإجراء الموصى به';
AR['Parts needed'] = 'القطع المطلوبة';
AR['Estimated hours'] = 'الساعات المقدرة';
AR['Customer feedback'] = 'رأي العميل';
AR['How was the service?'] = 'كيف كانت الخدمة؟';
AR['Happy'] = 'سعيد جداً';
AR['Satisfied'] = 'راضٍ';
AR['Unsatisfied'] = 'غير راضٍ';
AR['Customer remarks'] = 'ملاحظات العميل';
AR['Choose the customer rating'] = 'اختر تقييم العميل';
AR['Job sheet PDF'] = 'ملف PDF لأمر العمل';
AR['Visit report PDF'] = 'ملف PDF لتقرير الزيارة';
AR['Print'] = 'طباعة';
AR['Share PDF'] = 'مشاركة PDF';
AR['Send on WhatsApp'] = 'إرسال عبر واتساب';
AR['WhatsApp the customer'] = 'مراسلة العميل عبر واتساب';
AR['Add expense'] = 'إضافة مصروف';
AR['Badge ID'] = 'رقم البطاقة';
AR['Mobile'] = 'الجوال';
AR['Customer'] = 'العميل';
AR['To English'] = 'إلى الإنجليزية';
AR['To Arabic'] = 'إلى العربية';
AR['To Urdu'] = 'إلى الأردية';
AR['Use this text'] = 'استخدم هذا النص';
AR['Translating...'] = 'جارٍ الترجمة...';
AR['Reports'] = 'التقارير';
AR['Visit reports'] = 'تقارير الزيارات';
AR['Review'] = 'مراجعة';
AR['No reports yet'] = 'لا توجد تقارير بعد';
AR['Completed jobs and visit reports appear here.'] = 'تظهر هنا الأعمال المنتهية وتقارير الزيارات.';
AR['Job sheet'] = 'أمر العمل';
AR['No job'] = 'بدون أمر عمل';
AR['Attach the original invoice'] = 'أرفق الفاتورة الأصلية';
AR['Add another'] = 'إضافة أخرى';
AR['Fuel'] = 'وقود';
AR['Food'] = 'طعام';
AR['Other'] = 'أخرى';
AR['Vehicle repair'] = 'إصلاح المركبة';
AR['Tools and materials'] = 'أدوات ومواد';
AR['Parking and tolls'] = 'مواقف ورسوم طرق';
AR['Waiting for approval'] = 'بانتظار الاعتماد';
AR['My claims'] = 'مطالباتي';
AR['Electrical'] = 'كهربائي';
AR['Mechanical'] = 'ميكانيكي';
AR['Refrigerant'] = 'غاز التبريد';
AR['Cooling'] = 'تبريد';
AR['Water'] = 'مياه';
AR['Customer name'] = 'اسم العميل';
AR['Date'] = 'التاريخ';
AR['Signed by'] = 'وقّع بواسطة';
AR['Rating'] = 'التقييم';

AR['Download PDF'] = 'تنزيل PDF';
AR['Review the report'] = 'مراجعة التقرير';
AR['The customer must read and sign the report before you leave the site.'] = 'يجب أن يقرأ العميل التقرير ويوقّع عليه قبل مغادرتك الموقع.';

AR['The customer must read and sign the printed report before you leave the site.'] = 'يجب أن يقرأ العميل التقرير المطبوع ويوقّع عليه قبل مغادرتك الموقع.';
AR['The customer signed the printed report'] = 'وقّع العميل على التقرير المطبوع';
AR['Print for signature'] = 'طباعة للتوقيع';

AR['Petty cash'] = 'العهدة النقدية';
AR['My petty cash'] = 'عهدتي النقدية';
AR['Cash you hold, to spend on jobs'] = 'نقد بحوزتك للصرف على الأعمال';
AR['Limit'] = 'الحد';
AR['Overdue'] = 'متأخر';
AR['Loan balance'] = 'رصيد القرض';
AR['Instalment'] = 'القسط';
AR['Petty cash request'] = 'طلب عهدة نقدية';
AR['Advance cash'] = 'سلفة نقدية';
AR['Loan'] = 'قرض';
AR['Monthly instalments'] = 'الأقساط الشهرية';
AR['Reason'] = 'السبب';
AR['Ask for cash, an advance or a loan'] = 'اطلب نقداً أو سلفة أو قرضاً';
AR['My requests'] = 'طلباتي';
AR['Weekly invoices'] = 'الفواتير الأسبوعية';
AR['Submit by'] = 'التسليم قبل';
AR["Submit this week's invoices"] = 'تسليم فواتير هذا الأسبوع';
AR['Waiting for the office'] = 'بانتظار المكتب';
AR['Paid with'] = 'مدفوع بواسطة';
AR['My own money, pay me back'] = 'من مالي الخاص، رُدّوه لي';
AR['Paid'] = 'مدفوع';
AR['Rejected'] = 'مرفوض';
AR['Waiting for approval'] = 'بانتظار الاعتماد';
AR['No invoices waiting. Add expenses with a photo of the original invoice.'] = 'لا توجد فواتير بالانتظار. أضف مصروفاً مع صورة الفاتورة الأصلية.';
AR['Sent to the office'] = 'أُرسلت إلى المكتب';

AR['Ask for petty cash'] = 'اطلب عهدة نقدية';
AR['Ask for a salary advance'] = 'اطلب سلفة على الراتب';
AR['Ask for a loan'] = 'اطلب قرضاً';
AR['Salary advance'] = 'سلفة على الراتب';
AR['Cash loan'] = 'قرض نقدي';
AR['Salary advance and loan'] = 'السلفة والقرض';
AR['Deducted from the salary each month'] = 'يُخصم من الراتب شهرياً';
AR['No requests yet.'] = 'لا توجد طلبات بعد.';

AR['My documents'] = 'مستنداتي';
AR['Iqama (residence ID)'] = 'الإقامة';
AR['Driving licence'] = 'رخصة القيادة';
AR['Number'] = 'الرقم';
AR['Expiry date'] = 'تاريخ الانتهاء';
AR['Valid'] = 'سارية';
AR['Expires soon'] = 'تنتهي قريباً';
AR['Expired'] = 'منتهية';
AR['days left'] = 'يوماً متبقية';
AR['The office is told before a document expires. Renew it early so you can keep driving the company vehicle.'] = 'يُبلَّغ المكتب قبل انتهاء المستند. جدّده مبكراً لتستمر في قيادة مركبة الشركة.';

AR['Needs repair'] = 'يحتاج إصلاحاً';
AR['Needs replacement'] = 'يحتاج استبدالاً';
AR['What does the machine need?'] = 'ماذا تحتاج الماكينة؟';
AR['Repair'] = 'إصلاح';
AR['Parts for this model'] = 'قطع هذا الموديل';
AR['On the machine'] = 'على الماكينة';
AR['Other parts'] = 'قطع أخرى';
AR['Site photo'] = 'صورة الموقع';
AR['Machine needs: repair or replace'] = 'الماكينة تحتاج: إصلاح أو استبدال';
AR['Machine needs'] = 'الماكينة تحتاج';
AR['Remove'] = 'حذف';

export function translate(lang: Lang, s: string): string {
  return lang === 'ar' ? AR[s] ?? s : lang === 'ur' ? UR[s] ?? s : s;
}

export const isRtl = (l: Lang) => l === 'ar' || l === 'ur';
export const LANGS: { value: Lang; label: string }[] = [{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }, { value: 'ur', label: 'اردو' }];
