import { specimens, type DepartmentId } from './scientificData';

// One list of the lab's departments, shared by the microscope, the exam room and the slide picker,
// so a department is always written and counted the same way.
export const departments: { id: DepartmentId; label: { en: string; ar: string } }[] = [
  { id: 'hematology', label: { en: 'Blood cells', ar: 'خلايا الدم' } },
  { id: 'histology', label: { en: 'Tissues', ar: 'الأنسجة' } },
  { id: 'microbiology', label: { en: 'Microorganisms', ar: 'كائنات دقيقة' } },
  { id: 'parasitology', label: { en: 'Parasitology', ar: 'طفيليات' } },
  { id: 'botany', label: { en: 'Plant slides', ar: 'شرائح نباتية' } },
  { id: 'aquatic-life', label: { en: 'Freshwater life', ar: 'كائنات المياه العذبة' } },
  { id: 'zoology', label: { en: 'Zoology', ar: 'علم الحيوان' } },
  { id: 'genetics', label: { en: 'Cell division & genetics', ar: 'الانقسام الخلوي والوراثة' } },
];

export const departmentCounts: Record<string, number> = departments.reduce<Record<string, number>>((acc, item) => {
  acc[item.id] = specimens.filter((sample) => sample.department === item.id).length;
  return acc;
}, {});

export const totalSlides = specimens.length;

export function departmentLabel(id: DepartmentId | undefined, lang: 'en' | 'ar'): string {
  return departments.find((item) => item.id === id)?.label[lang] ?? (lang === 'ar' ? 'غير معروف' : 'Unknown');
}
