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
  // technician screens added for drive, help, violations, tools and media
  '30 days': '30 يوماً',
  '7 days': '7 أيام',
  'About': 'حول',
  'Add another page': 'إضافة صفحة أخرى',
  'All time': 'كل الوقت',
  'Answered': 'تمت الإجابة',
  'Approve and hand over': 'وافق وسلّم',
  'Ask an expert': 'اسأل خبيراً',
  'Ask an expert about this job': 'اسأل خبيراً عن هذا العمل',
  'Before you leave': 'قبل المغادرة',
  'Cancel request': 'إلغاء الطلب',
  'Check all the parts and tools first.': 'تحقق من كل القطع والأدوات أولاً.',
  'Check every part and tool is in the van before you drive to the site.': 'تأكد أن كل قطعة وأداة في المركبة قبل التوجه إلى الموقع.',
  'Check the list first': 'تحقق من القائمة أولاً',
  'Check what was read. Fix anything that is wrong.': 'راجع ما تمت قراءته وصحّح أي خطأ.',
  'Customer location updated. The office is notified.': 'تم تحديث موقع العميل وأُبلغ المكتب.',
  'Damaged': 'تالف',
  'Decline': 'رفض',
  'Deducted from salary': 'خُصم من الراتب',
  'Different parts': 'قطع مختلفة',
  'Disputed': 'معترض عليها',
  'Driving now': 'يقود الآن',
  'Enter the odometer reading': 'أدخل قراءة العداد',
  'Everything is ready': 'كل شيء جاهز',
  'Fault, part or machine': 'عطل أو قطعة أو جهاز',
  'For example: vacuum pump': 'مثال: مضخة تفريغ',
  'Help and experts': 'المساعدة والخبراء',
  'High use': 'استخدام مرتفع',
  'How a fine is given': 'كيف تُحمَّل الغرامة',
  'I received it': 'استلمته',
  'I was driving': 'كنت أقود',
  'I was not driving': 'لم أكن أقود',
  'Invoice date': 'تاريخ الفاتورة',
  'Invoice number': 'رقم الفاتورة',
  'Issued': 'صُرف',
  'Jobs the office assigns to you appear here.': 'الأعمال التي يسندها لك المكتب تظهر هنا.',
  'Known supplier': 'مورد معروف',
  'Library': 'المكتبة',
  'Making the PDF and reading the invoice...': 'جارٍ إنشاء PDF وقراءة الفاتورة...',
  'Most used': 'الأكثر استخداماً',
  'My questions': 'أسئلتي',
  'My tools and uniform': 'أدواتي وزيّي',
  'New supplier: it will be created from this invoice': 'مورد جديد: سيُنشأ من هذه الفاتورة',
  'No fines': 'لا توجد غرامات',
  'No invoices waiting. Add expenses with a photo of the original invoice.': 'لا توجد فواتير بالانتظار. أضف المصروفات مع صورة الفاتورة الأصلية.',
  'No parts found': 'لم يتم العثور على قطع',
  'No parts replaced yet': 'لم تُستبدل قطع بعد',
  'No questions yet.': 'لا توجد أسئلة بعد.',
  'No second driver on this car': 'لا يوجد سائق ثانٍ لهذه المركبة',
  'No switches yet.': 'لا توجد تبديلات بعد.',
  'Not enough in my van. Request it from the warehouse.': 'لا يكفي في مركبتي. اطلبه من المستودع.',
  'Not found? Ask an expert': 'لم تجد؟ اسأل خبيراً',
  'Nothing found': 'لم يتم العثور على شيء',
  'Open fines': 'غرامات مفتوحة',
  'Open job': 'فتح العمل',
  'Original invoice': 'الفاتورة الأصلية',
  'Out of stock in van': 'نفد من المركبة',
  'PDF ready': 'ملف PDF جاهز',
  'Parts I replaced': 'القطع التي استبدلتها',
  'Parts replaced': 'القطع المستبدلة',
  'Parts you fit on jobs appear here.': 'القطع التي تركّبها في الأعمال تظهر هنا.',
  'Punch in before you start work.': 'سجّل حضورك قبل بدء العمل.',
  'Quantity': 'الكمية',
  'Rejected': 'مرفوض',
  'Repeats on one machine': 'تكرار على جهاز واحد',
  'Report damaged': 'الإبلاغ عن تلف',
  'Request a tool or uniform': 'طلب أداة أو زي',
  'Request missing parts': 'طلب القطع الناقصة',
  'Request sent to the office': 'أُرسل الطلب إلى المكتب',
  'Request to drive': 'طلب القيادة',
  'Requested': 'مطلوب',
  'Required parts': 'القطع المطلوبة',
  'Required tools': 'الأدوات المطلوبة',
  'Search the library': 'ابحث في المكتبة',
  'Send to the expert': 'أرسل إلى الخبير',
  'Send with alarm': 'أرسل مع إنذار',
  'Sent to the expert.': 'أُرسل إلى الخبير.',
  'Sent to the office.': 'أُرسل إلى المكتب.',
  'Sent. The expert is being alarmed.': 'أُرسل. يتم تنبيه الخبير.',
  'Size': 'المقاس',
  'Stop in a safe place before you hand over.': 'توقف في مكان آمن قبل التسليم.',
  'Supplier': 'المورد',
  'Switch driver': 'تبديل السائق',
  'Switches': 'التبديلات',
  'Take photo of the invoice': 'صوّر الفاتورة',
  'Take the odometer photo first': 'التقط صورة العداد أولاً',
  'Take the photo first. The details are read from it.': 'التقط الصورة أولاً. تُقرأ التفاصيل منها.',
  'The office adds the second driver to the car.': 'يضيف المكتب السائق الثاني للمركبة.',
  'The office finds who was driving at the exact time from the driver switch record. If it was not you, say so and the office checks.': 'يحدد المكتب من كان يقود في ذلك الوقت من سجل تبديل السائق. إن لم تكن أنت فأخبرنا ليراجع المكتب.',
  'This is more than the allowed distance. The office is told.': 'هذا أكثر من المسافة المسموحة. سيُبلَّغ المكتب.',
  'Tool': 'أداة',
  'Tools': 'الأدوات',
  'Traffic violations given to you appear here.': 'المخالفات المرورية المسجلة عليك تظهر هنا.',
  'Try another word, or ask an expert.': 'جرّب كلمة أخرى أو اسأل خبيراً.',
  'Uniform': 'الزي',
  'Urgent: I cannot do my job without it': 'عاجل: لا أستطيع العمل بدونه',
  'Urgent: sound the alarm for the expert': 'عاجل: أطلق الإنذار للخبير',
  'Use it when you are stuck on site or it is unsafe.': 'استخدمه عندما تتعطل في الموقع أو يكون الوضع غير آمن.',
  'VAT number': 'الرقم الضريبي',
  'Violations and fines': 'المخالفات والغرامات',
  'Waiting for': 'بانتظار',
  'Waiting for the expert': 'بانتظار الخبير',
  'Waived': 'معفاة',
  'What do you need help with?': 'بماذا تحتاج المساعدة؟',
  'What do you need?': 'ماذا تحتاج؟',
  'When your colleague asks to drive, you will approve it here.': 'عندما يطلب زميلك القيادة ستوافق هنا.',
  'Why do you disagree?': 'لماذا لا توافق؟',
  'Why do you need it?': 'لماذا تحتاجه؟',
  'Write the reason first.': 'اكتب السبب أولاً.',
  'Write what you need help with.': 'اكتب بماذا تحتاج المساعدة.',
  'Write what you need.': 'اكتب ما تحتاجه.',
  'You agreed': 'وافقت',
  'You are driving': 'أنت تقود الآن',
  'You are not driving': 'أنت لا تقود',
  'You drove': 'قدتَ',
  'Your reason': 'سببك',
  'asks to drive': 'يطلب القيادة',
  'left to check': 'متبقٍ للفحص',
  'optional': 'اختياري',
  'to approve': 'للموافقة',
  'Voice note': 'رسالة صوتية',
  'Record a voice note': 'سجّل رسالة صوتية',
  'Stop recording': 'إيقاف التسجيل',
  'Recording... tap Stop when you finish.': 'جارٍ التسجيل... اضغط إيقاف عند الانتهاء.',
  'Take a photo': 'التقط صورة',
  'Record a video': 'سجّل فيديو',
  'Stop and use video': 'أوقف واستخدم الفيديو',
  'Video attached': 'فيديو مرفق',
  'Photo attached': 'صورة مرفقة',
  'Voice note attached': 'رسالة صوتية مرفقة',
  'Remove': 'حذف',
  'Play': 'تشغيل',
  'Add a voice note, a photo or a video (optional)': 'أضف رسالة صوتية أو صورة أو فيديو (اختياري)',
  'The microphone is not allowed. Allow it in the phone settings.': 'الميكروفون غير مسموح. اسمح به من إعدادات الهاتف.',
  'Record up to 30 seconds': 'سجّل حتى 30 ثانية',
  'Add expense': 'إضافة مصروف',
  'Ask for a loan': 'طلب قرض',
  'Ask for a salary advance': 'طلب سلفة راتب',
  'Ask for petty cash': 'طلب عهدة نقدية',
  'Attach the original invoice': 'أرفق الفاتورة الأصلية',
  'Badge ID': 'رقم البطاقة',
  'Cash loan': 'قرض نقدي',
  'Cash you hold, to spend on jobs': 'النقد الذي بحوزتك للصرف على الأعمال',
  'Choose the customer rating': 'اختر تقييم العميل',
  'Completed jobs and visit reports appear here.': 'الأعمال المكتملة وتقارير الزيارات تظهر هنا.',
  'Customer feedback': 'ملاحظات العميل',
  'Customer remarks': 'ملاحظات العميل',
  'Deducted from the salary each month': 'يُخصم من الراتب كل شهر',
  'Download PDF': 'تنزيل PDF',
  'Estimated hours': 'الساعات المقدّرة',
  'Expired': 'منتهية',
  'Expires soon': 'تنتهي قريباً',
  'Expiry date': 'تاريخ الانتهاء',
  'Fault found': 'العطل المكتشف',
  'Fault type': 'نوع العطل',
  'How was the service?': 'كيف كانت الخدمة؟',
  'In my van': 'في مركبتي',
  'Initial visit': 'زيارة أولية',
  'Job sheet': 'أمر العمل',
  'Job sheet PDF': 'أمر العمل PDF',
  'Limit': 'الحد',
  'Machine check': 'فحص الجهاز',
  'Machine needs: repair or replace': 'الجهاز يحتاج: إصلاح أو استبدال',
  'Main warehouse': 'المستودع الرئيسي',
  'Monthly instalments': 'أقساط شهرية',
  'My claims': 'مطالباتي',
  'My documents': 'مستنداتي',
  'My own money, pay me back': 'من مالي الخاص، أعيدوه لي',
  'My petty cash': 'عهدتي النقدية',
  'My requests': 'طلباتي',
  'Needs repair': 'يحتاج إصلاحاً',
  'Needs replacement': 'يحتاج استبدالاً',
  'No job': 'بدون عمل',
  'No reports yet': 'لا توجد تقارير بعد',
  'No requests yet.': 'لا توجد طلبات بعد.',
  'Number': 'الرقم',
  'On the machine': 'على الجهاز',
  'Other parts': 'قطع أخرى',
  'Overdue': 'متأخرة',
  'Paid': 'مدفوعة',
  'Paid with': 'طريقة الدفع',
  'Parts for this model': 'قطع هذا الموديل',
  'Parts needed': 'القطع المطلوبة',
  'Petty cash': 'العهدة النقدية',
  'Print': 'طباعة',
  'Print for signature': 'اطبع للتوقيع',
  'Reason': 'السبب',
  'Recommended action': 'الإجراء الموصى به',
  'Repair': 'إصلاح',
  'Reports': 'التقارير',
  'Review': 'مراجعة',
  'Salary advance': 'سلفة راتب',
  'Salary advance and loan': 'سلفة وقرض',
  'Search parts': 'ابحث عن القطع',
  'Send on WhatsApp': 'أرسل عبر واتساب',
  'Sent to the office': 'أُرسل إلى المكتب',
  'Share PDF': 'مشاركة PDF',
  'Site photo': 'صورة الموقع',
  'Spare part list': 'قائمة قطع الغيار',
  'Submit by': 'التسليم قبل',
  'Submit this week\'s invoices': 'سلّم فواتير هذا الأسبوع',
  'The customer must read and sign the printed report before you leave the site.': 'يجب أن يقرأ العميل التقرير المطبوع ويوقعه قبل مغادرتك الموقع.',
  'The customer signed the printed report': 'وقّع العميل التقرير المطبوع',
  'The office is told before a document expires. Renew it early so you can keep driving the company vehicle.': 'يُبلَّغ المكتب قبل انتهاء المستند. جدّده مبكراً لتواصل قيادة مركبة الشركة.',
  'To Arabic': 'إلى العربية',
  'To English': 'إلى الإنجليزية',
  'To Urdu': 'إلى الأردية',
  'Use this text': 'استخدم هذا النص',
  'Valid': 'ساري',
  'Visit report PDF': 'تقرير الزيارة PDF',
  'Visit reports': 'تقارير الزيارات',
  'Waiting for approval': 'بانتظار الموافقة',
  'Weekly invoices': 'الفواتير الأسبوعية',
  'What does the machine need?': 'ماذا يحتاج الجهاز؟',
  'What is wrong': 'ما المشكلة',
  'WhatsApp the customer': 'راسل العميل عبر واتساب',
  'Worn': 'متآكل',
  'days left': 'يوم متبقٍ',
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
