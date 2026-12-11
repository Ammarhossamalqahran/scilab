export type RouteKey = 'home' | 'microscope' | 'exams' | 'schemas' | 'study' | 'daily' | 'compare' | 'challenge' | 'plan' | 'path';
type Meta = { title: string; description: string };
export const routeMeta: Record<RouteKey, { en: Meta; ar: Meta }> = {
  home: {
    en: { title: 'Mijharak | Virtual microscope and practical exams', description: 'Explore hundreds of real microscope slides, practise lab exams and study labelled diagrams, in Arabic and English.' },
    ar: { title: 'مجهرك | المجهر الافتراضي والامتحانات العملية', description: 'تصفح مئات الشرائح المجهرية الحقيقية، وتدرّب على الامتحانات العملية، وادرس الرسومات المسمّاة بالعربية والإنجليزية.' },
  },
  microscope: {
    en: { title: 'Virtual microscope | Mijharak', description: 'Examine hundreds of real prepared slides with adjustable magnification, focus and light, in Arabic and English.' },
    ar: { title: 'المجهر الافتراضي | مجهرك', description: 'افحص مئات الشرائح المجهرية الحقيقية مع التحكم في التكبير والبؤرة والإضاءة، بالعربية والإنجليزية.' },
  },
  exams: {
    en: { title: 'Practical exam practice | Mijharak', description: 'Practise identifying slides and structures with practical-exam style questions, in Arabic and English.' },
    ar: { title: 'تدريب الامتحان العملي | مجهرك', description: 'تدرّب على التعرف على الشرائح والتراكيب بأسئلة بنمط الامتحان العملي، بالعربية والإنجليزية.' },
  },
  schemas: {
    en: { title: 'Labelled diagrams (schemas) | Mijharak', description: 'Study labelled biology diagrams and slide drawings for practical exams, in Arabic and English.' },
    ar: { title: 'الرسومات المسمّاة (الاسكيما) | مجهرك', description: 'ادرس الرسومات المسمّاة وشرائح الرسم لامتحان العملي، بالعربية والإنجليزية.' },
  },
  study: {
    en: { title: 'Specimen flashcards | Mijharak', description: 'Study microscope specimens with flashcards. Cards you miss come back, in Arabic and English.' },
    ar: { title: 'فلاش كاردز العينات | مجهرك', description: 'ذاكر عينات المجهر بالفلاش كاردز. الكروت اللي بتغلط فيها بترجعلك، بالعربية والإنجليزية.' },
  },
  path: {
    en: { title: 'Study path in 7 days | Mijharak', description: 'Pick your subject and unit and get its slides split over seven days before the practical, with a done mark for each day.' },
    ar: { title: 'مسار المادة في ٧ أيام | مجهرك', description: 'اختار مادتك والوحدة، وخد شرائحها مقسمة على ٧ أيام قبل العملي، مع علامة لكل يوم خلصته.' },
  },
  plan: {
    en: { title: 'Study plan from your notes | Mijharak', description: 'Paste your notes and get a day-by-day list of matching slides. Nothing is saved.' },
    ar: { title: 'خطة مذاكرة من ملاحظاتك | مجهرك', description: 'الصق ملاحظاتك واطلع بقائمة شرائح مقسمة على أيام. مفيش حاجة بتتحفظ.' },
  },
  daily: {
    en: { title: 'Specimen of the day | Mijharak', description: 'A new microscope specimen every day, with a share card for your story.' },
    ar: { title: 'عينة اليوم | مجهرك', description: 'عينة مجهرية جديدة كل يوم، مع كارت جاهز للمشاركة في الستوري.' },
  },
  compare: {
    en: { title: 'Compare slides | Mijharak', description: 'Put two microscope specimens side by side and compare their photos and facts.' },
    ar: { title: 'مقارنة العينات | مجهرك', description: 'حط عينتين مجهريتين جنب بعض وقارن صورهم ومعلوماتهم.' },
  },
  challenge: {
    en: { title: '60-second challenge | Mijharak', description: 'Name as many microscope specimens as you can in one minute. Beat the Doctor\'s score.' },
    ar: { title: 'تحدي الـ 60 ثانية | مجهرك', description: 'اعرف أكبر عدد من العينات المجهرية في دقيقة. اغلب درجة الدكتور.' },
  },
};
