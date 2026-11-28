import type { ClinicalNote } from './clinicalNotes';

// Batch 9: freshwater protists (Euglena, golden algae, Vorticella, Stentor, Lacrymaria). Every English sentence comes verbatim from the cited open page (OpenStax Biology 2e or an NCBI PMC article).
// The notes describe the organism or group the source describes, not the exact specimen. Arabic is a translation that needs specialist review.

const euglena: ClinicalNote = {
  recognize: {
    en: 'Euglenoids move through their aquatic habitats using two long flagella that guide them toward light sources sensed by a primitive ocular organ called an eyespot. The familiar genus, Euglena, encompasses some mixotrophic species that display a photosynthetic capability only when light is present. Euglena has a tough pellicle composed of bands of protein attached to the cytoskeleton. The bands spiral around the cell and give Euglena its exceptional flexibility.',
    ar: 'الإيوجلينويدات بتتحرك في بيئتها المائية بسوطين طويلين بيوجهوها ناحية مصادر الضوء اللي بتحسّ بيها بعضو بدائي اسمه البقعة العينية (eyespot). الجنس المعروف Euglena فيه أنواع مختلطة التغذية بتقوم بالبناء الضوئي بس لما يبقى في ضوء. وEuglena ليها غشاء صلب (pellicle) مكوّن من أشرطة بروتين متصلة بالهيكل الخلوي. الأشرطة دي بتلتف حلزونيًا حوالين الخلية وبتدّي Euglena مرونتها الاستثنائية.',
  },
  source: { title: 'OpenStax Biology 2e: 23.3 Groups of Protists', url: 'https://openstax.org/books/biology-2e/pages/23-3-groups-of-protists' },
};
const hydrurus: ClinicalNote = {
  recognize: {
    en: 'Like diatoms, golden algae are largely unicellular, although some species can form large colonies. Golden algae are found in both freshwater and marine environments, where they form a major part of the plankton community.',
    ar: 'زي الدياتومات، الطحالب الذهبية أغلبها وحيدة الخلية، مع إن بعض الأنواع بتكوّن مستعمرات كبيرة. الطحالب الذهبية موجودة في المياه العذبة والمالحة، وبتكوّن جزء رئيسي من مجتمع العوالق.',
  },
  source: { title: 'OpenStax Biology 2e: 23.3 Groups of Protists', url: 'https://openstax.org/books/biology-2e/pages/23-3-groups-of-protists' },
};
const vort: ClinicalNote = {
  recognize: {
    en: 'Vorticella has two motile organelles: the oral cilia of the zooid and the contractile spasmoneme in the stalk. The spasmoneme contracts in a few milliseconds, coiling the stalk and moving the zooid at 15–90 mm/s.',
    ar: 'الـ Vorticella ليها عضيّتين متحركتين: الأهداب الفموية في الزويد (zooid) والسبازمونيم (spasmoneme) المنقبض في الساق. السبازمونيم بينقبض في كام ميلي ثانية، فبيلف الساق وبيحرّك الزويد بسرعة من 15 لـ 90 مم/ث.',
  },
  source: { title: 'Vorticella: A Protozoan for Bio-Inspired Engineering (PMC)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6189993/' },
};
const stentor: ClinicalNote = {
  recognize: {
    en: 'Stentor is a member of the Ciliate phylum in the class Heterotrichae. But Stentor is most famous for its amazing regenerative abilities. If a Stentor cell is cut in half, each half regenerates a half-sized cell with normal anatomy.',
    ar: 'الـ Stentor عضو في شعبة الهدبيات (Ciliate) من صف Heterotrichae. لكن الـ Stentor أشهر حاجة فيه قدرته المدهشة على التجدد. ولو خلية Stentor اتقطعت نصين، كل نص بيجدد خلية نص الحجم بتركيب طبيعي.',
  },
  source: { title: 'Stentor coeruleus (PMC)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5036449/' },
};
const lac: ClinicalNote = {
  recognize: {
    en: 'Within predatory ciliates, Lacrymaria olor uses extreme cellular morphology dynamics to realize its hunting behavior. Although the dynamic morphology of actively hunting Lacrymaria cells is complex, the subcellular architecture—a head, neck, and body—is simple enough to quantitatively analyze.',
    ar: 'من بين الهدبيات المفترسة، الـ Lacrymaria olor بتستخدم تغيرات شكل خلوية شديدة عشان تحقق سلوك الصيد بتاعها. ومع إن شكل خلايا Lacrymaria وهي بتصطاد معقد، التركيب تحت الخلوي (رأس ورقبة وجسم) بسيط كفاية لتحليله كميًا.',
  },
  source: { title: 'Coupled active systems encode an emergent hunting behavior in the unicellular predator Lacrymaria olor (PMC)', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7511173/' },
};

export const aquatic2Notes: Record<string, ClinicalNote> = {
  'euglena': euglena,
  'euglena-250-19': euglena,
  'euglena-947-12': euglena,
  'euglena-with-scale': euglena,
  'hydrurus-foetidus-a-cold-water-chrysophyte-alga': hydrurus,
  'vorticella-ciliates-on-a-substrate': vort,
  'vorticella-40x': vort,
  'vorticella-bell-animalcules-160x': vort,
  'vorticella-bell-animalcules-dark-field': vort,
  'stentor-light-microscope': stentor,
  'lacrymaria-olor-with-extended-proboscis': lac,
};
