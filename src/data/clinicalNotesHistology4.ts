import type { ClinicalNote } from './clinicalNotes';

// Batch 7: tongue, large intestine, oesophagus, umbilical cord, sperm. Every English sentence comes from the cited open page (two start words adjusted to make a full sentence)
// (NCBI Bookshelf). The notes describe the organ in general, not the exact specimen. Slides labelled with a non-human animal get no note.
const nb = (id: string, title: string) => ({ title: `NCBI Bookshelf: ${title}`, url: `https://www.ncbi.nlm.nih.gov/books/${id}/` });

const tongue: ClinicalNote = {
  recognize: {
    en: 'The tongue is a muscular organ formed by a complex arrangement of intrinsic and extrinsic muscles. The human tongue mainly has three types of gustatory papillae: vallate, fungiform, and filiform. Filiform papillae are the most abundant lingual papillae. They are slim, cone-shaped projections distributed evenly on the tongue\'s surface and responsible for its rough texture.',
    ar: 'اللسان عضو عضلي مكوّن من ترتيب معقد لعضلات داخلية وخارجية. في لسان الإنسان 3 أنواع رئيسية من الحليمات الذوقية: الكأسية (vallate) والفطرية (fungiform) والخيطية (filiform). الحليمات الخيطية هي أكتر الحليمات اللسانية وجودًا. هي بروزات رفيعة مخروطية الشكل موزعة بالتساوي على سطح اللسان وهي المسؤولة عن خشونته.',
  },
  source: nb('NBK507782', 'Anatomy, Head and Neck, Tongue (StatPearls)'),
};
const largeIntestine: ClinicalNote = {
  recognize: {
    en: 'The large intestine is the portion of the digestive tract where water is absorbed from indigestible material. Unlike the small intestine, the large bowel is shorter but has a much larger lumen. The teniae coli are 3 longitudinal bands of smooth muscle on the outer wall of the colon.',
    ar: 'الأمعاء الغليظة هي الجزء من الجهاز الهضمي اللي بيتم فيه امتصاص الماء من المواد غير القابلة للهضم. عكس الأمعاء الدقيقة، الأمعاء الغليظة أقصر لكن تجويفها أكبر بكتير. الأشرطة القولونية (teniae coli) هي 3 أشرطة طولية من العضلات الملساء على الجدار الخارجي للقولون.',
  },
  source: nb('NBK470577', 'Anatomy, Abdomen and Pelvis: Large Intestine (StatPearls)'),
};
const oesophagus: ClinicalNote = {
  recognize: {
    en: 'The lumen is lined with mucosa and supported by connective tissue, with an outer layer of smooth muscle. The proximal 3rd of the esophagus consists primarily of skeletal muscle, whereas the distal 2/3 is composed of smooth muscle. The external layer runs longitudinally, and the internal layer comprises circular fibers.',
    ar: 'التجويف مبطّن بمخاطية ومدعوم بنسيج ضام، وفيه طبقة خارجية من العضلات الملساء. الثلث العلوي من المريء أغلبه عضلات هيكلية، أما الثلثين السفليين فمن عضلات ملساء. الطبقة الخارجية طولية، والطبقة الداخلية ألياف دائرية.',
  },
  source: nb('NBK482513', 'Anatomy, Thorax, Esophagus (StatPearls)'),
};
const umbilicalCord: ClinicalNote = {
  recognize: {
    en: 'The umbilical cord is composed of 2 umbilical arteries and 1 umbilical vein surrounded by a gelatin-like extracellular matrix known as Wharton jelly. The umbilical vein is recognizable by its thinner wall and larger lumen in comparison to the arteries.',
    ar: 'الحبل السري مكوّن من شريانين سُريين ووريد سُري واحد محاطين بمصفوفة خارج خلوية شبه جيلاتينية اسمها هلام وارتون (Wharton jelly). الوريد السري ممكن تتعرف عليه من جداره الأرق وتجويفه الأكبر بالمقارنة بالشرايين.',
  },
  clinical: {
    en: 'Wharton jelly prevents the umbilical cord from being compressed and provides flexibility to allow fetal movement within the amniotic cavity.',
    ar: 'هلام وارتون بيمنع انضغاط الحبل السري وبيدّي مرونة تسمح بحركة الجنين جوه تجويف السلى.',
  },
  source: nb('NBK557490', 'Embryology, Umbilical Cord (StatPearls)'),
};
const sperm: ClinicalNote = {
  recognize: {
    en: 'Each sperm consists of a haploid nucleus, a propulsion system to move the nucleus, and a sac of enzymes that enable the nucleus to enter the egg. Together, the acrosome and nucleus constitute the head of the sperm. The ATP needed to whip the flagellum and propel the sperm comes from rings of mitochondria located in the neck region of the sperm.',
    ar: 'كل حيوان منوي بيتكوّن من نواة أحادية المجموعة الكروموسومية (haploid)، ونظام دفع بيحرك النواة، وكيس إنزيمات بيخلي النواة تدخل البويضة. الأكروسوم (acrosome) والنواة مع بعض بيكوّنوا رأس الحيوان المنوي. الـ ATP اللازم لضرب السوط ودفع الحيوان المنوي جاي من حلقات ميتوكوندريا في منطقة العنق.',
  },
  source: nb('NBK10005', 'Structure of the Gametes (Developmental Biology)'),
};

export const histology4Notes: Record<string, ClinicalNote> = {
  'tongue-section': tongue, 'human-tongue-254-12': tongue, 'tongue-26-2-02': tongue, 'tongue-h-e': tongue,
  'large-intestine-254-15': largeIntestine, 'large-intestine': largeIntestine, 'large-intestine-colon-h-e': largeIntestine,
  oesophagus, 'human-oesophagus-transverse-section': oesophagus,
  'umbilical-cord-254-20': umbilicalCord,
  'human-sperm-254-19': sperm, 'human-sperm-265-33': sperm, 'human-sperm': sperm,
};
