// Labelled photos: numbered pins on a few slides, placed by looking at the photo. Each label's definition is copied word for word
// from the introduction of the cited English Wikipedia article (text licensed CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/).
// They describe the structure in general, not this exact specimen. The Arabic names are translations that need review by a specialist.
// scripts/verify-slide-labels.mjs checks the English sentences against the live articles.
export type SlideLabelTerm = { en: string; ar: string; definition: string; page: string; label: string };
export type SlideLabelSet = { terms: SlideLabelTerm[]; pins: { t: number; x: number; y: number }[] };
export const slideLabels: Record<string, SlideLabelSet> = {
  'blood-smear': {
    terms: [
      { en: 'Red blood cell', ar: 'كرة دم حمراء', page: 'Red_blood_cell', label: 'Red blood cell', definition: 'Erythrocytes take up oxygen in the lungs, or in fish the gills, and release it into tissues while squeezing through the body\'s capillaries.' },
      { en: 'White blood cell', ar: 'كرة دم بيضاء', page: 'White_blood_cell', label: 'White blood cell', definition: 'All white blood cells have nuclei, which distinguishes them from the other blood cells, the anucleated red blood cells (RBCs) and platelets.' },
    ],
    pins: [ { t: 0, x: 20.4, y: 37.8 }, { t: 0, x: 54.0, y: 57.0 }, { t: 1, x: 33, y: 30 }, { t: 1, x: 41, y: 38 }, { t: 1, x: 86, y: 79 } ],
  },
  'onion-epidermis': {
    terms: [
      { en: 'Nucleus', ar: 'النواة', page: 'Cell_nucleus', label: 'Cell nucleus', definition: 'The cell nucleus (from Latin nucleus or nuculeus \'kernel, seed\'; pl.: nuclei) is a membrane-bound organelle found in eukaryotic cells.' },
      { en: 'Cell wall', ar: 'الجدار الخلوي', page: 'Cell_wall', label: 'Cell wall', definition: 'A cell wall is a structural layer that surrounds some cell types, found immediately outside the cell membrane.' },
    ],
    pins: [ { t: 0, x: 45.9, y: 18.1 }, { t: 0, x: 26.4, y: 19.4 }, { t: 1, x: 34.8, y: 56.6 } ],
  },
  'skeletal-muscle': {
    terms: [
      { en: 'Nucleus', ar: 'النواة', page: 'Cell_nucleus', label: 'Cell nucleus', definition: 'The cell nucleus (from Latin nucleus or nuculeus \'kernel, seed\'; pl.: nuclei) is a membrane-bound organelle found in eukaryotic cells.' },
      { en: 'Cross-striations', ar: 'التخطيط العرضي', page: 'Skeletal_muscle', label: 'Skeletal muscle', definition: 'The tissue of a skeletal muscle is striated – having a striped appearance due to the arrangement of the sarcomeres.' },
      { en: 'Muscle fibre (a skeletal muscle cell)', ar: 'ليفة عضلية (خلية عضلة هيكلية)', page: 'Skeletal_muscle', label: 'Skeletal muscle', definition: 'The skeletal muscle cells (myocytes) are much longer than in the other types of muscle tissue, and are also known as muscle fibers.' },
    ],
    pins: [ { t: 0, x: 20.3, y: 18.9 }, { t: 0, x: 34, y: 35 }, { t: 1, x: 8, y: 65 }, { t: 2, x: 60, y: 30 } ],
  },
  'leaf-stomata': {
    terms: [
      { en: 'Stoma with its guard cells', ar: 'ثغر تحيط به خليتان حارستان', page: 'Stoma', label: 'Stoma', definition: 'The pore is bordered by a pair of specialized parenchyma cells known as guard cells that regulate the size of the stomatal opening.' },
      { en: 'Epidermal cell', ar: 'خلية بشرة', page: 'Epidermis_(botany)', label: 'Epidermis (botany)', definition: 'The epidermis (from the Greek ἐπιδερμίς, meaning "over-skin") is a single layer of cells that covers the leaves, flowers, roots and stems of plants.' },
    ],
    pins: [ { t: 0, x: 23, y: 71 }, { t: 0, x: 60, y: 54 }, { t: 1, x: 40, y: 30 } ],
  },
  'smooth-muscle': {
    terms: [
      { en: 'Nucleus', ar: 'النواة', page: 'Cell_nucleus', label: 'Cell nucleus', definition: 'The cell nucleus (from Latin nucleus or nuculeus \'kernel, seed\'; pl.: nuclei) is a membrane-bound organelle found in eukaryotic cells.' },
    ],
    pins: [ { t: 0, x: 80, y: 49 }, { t: 0, x: 21, y: 85 } ],
  },
  'lung-alveoli': {
    terms: [
      { en: 'Bronchiole', ar: 'قُصيبة هوائية', page: 'Bronchiole', label: 'Bronchiole', definition: 'The bronchioles ( BRONG-kee-ohls) are the smaller branches of the bronchial airways in the lower respiratory tract.' },
      { en: 'Alveolus (air space)', ar: 'سنخ رئوي (حيّز هوائي)', page: 'Pulmonary_alveolus', label: 'Pulmonary alveolus', definition: 'A pulmonary alveolus (pl. alveoli; from Latin alveolus \'little cavity\'), also called an air sac or air space, is one of millions of hollow, distensible cup-shaped cavities in the lungs where pulmonary gas exchange takes place.' },
    ],
    pins: [ { t: 0, x: 47, y: 52 }, { t: 1, x: 73, y: 25 }, { t: 1, x: 14, y: 40 } ],
  },
  'maize-stem': {
    terms: [
      { en: 'Vascular bundle', ar: 'حزمة وعائية', page: 'Vascular_bundle', label: 'Vascular bundle', definition: 'A vascular bundle is a part of the transport system in vascular plants.' },
      { en: 'Ground tissue', ar: 'النسيج الأساسي', page: 'Ground_tissue', label: 'Ground tissue', definition: 'The ground tissue of plants includes all tissues that are neither dermal nor vascular.' },
      { en: 'Epidermis (outer layer)', ar: 'البشرة (الطبقة الخارجية)', page: 'Epidermis_(botany)', label: 'Epidermis (botany)', definition: 'The epidermis (from the Greek ἐπιδερμίς, meaning "over-skin") is a single layer of cells that covers the leaves, flowers, roots and stems of plants.' },
    ],
    pins: [ { t: 0, x: 27, y: 23 }, { t: 0, x: 52, y: 18 }, { t: 1, x: 41, y: 12 }, { t: 2, x: 55, y: 82 } ],
  },
  'spirogyra-248-00': {
    terms: [
      { en: 'Spirogyra filament', ar: 'خيط سبيروجيرا', page: 'Spirogyra', label: 'Spirogyra', definition: 'Spirogyra (common names include water silk, mermaid\'s tresses, and blanket weed) is a genus of filamentous charophyte green algae of the family Spirogyraceae, named for the helical or spiral arrangement of the chloroplasts that is characteristic of the genus.' },
      { en: 'Chloroplasts (spiral in this genus)', ar: 'البلاستيدات الخضراء (حلزونية في هذا الجنس)', page: 'Spirogyra', label: 'Spirogyra', definition: 'Spirogyra (common names include water silk, mermaid\'s tresses, and blanket weed) is a genus of filamentous charophyte green algae of the family Spirogyraceae, named for the helical or spiral arrangement of the chloroplasts that is characteristic of the genus.' },
    ],
    pins: [ { t: 0, x: 85, y: 45 }, { t: 1, x: 62, y: 31 } ],
  },
  'paramecium-caudatum-248-06': {
    terms: [
      { en: 'Paramecium (a single cell)', ar: 'باراميسيوم (خلية واحدة)', page: 'Paramecium', label: 'Paramecium', definition: 'Paramecium ( PARR-ə-MEE-s(ee-)əm, -⁠see-əm, plural "paramecia" only when used as a vernacular name) is a genus of eukaryotic, unicellular ciliates, widespread in freshwater, brackish, and ocean environments.' },
    ],
    pins: [ { t: 0, x: 37, y: 56 } ],
  },
  'testis-section': {
    terms: [
      { en: 'Seminiferous tubule (cross-section)', ar: 'أنبوب منوي (مقطع عرضي)', page: 'Seminiferous_tubule', label: 'Seminiferous tubule', definition: 'Seminiferous tubules (Latin for "seed-bearing small tubes") are located within the testicles, and are the specific location of meiosis, and the subsequent creation of male gametes, namely spermatozoa.' },
    ],
    pins: [ { t: 0, x: 30, y: 30 }, { t: 0, x: 25, y: 71 } ],
  },
  'hyaline-cartilage': {
    terms: [
      { en: 'Lacuna (space holding a chondrocyte)', ar: 'تجويف (حيّز فيه خلية غضروفية)', page: 'Lacuna_(histology)', label: 'Lacuna (histology)', definition: 'In histology, a lacuna is a small space, containing an osteocyte in bone, or chondrocyte in cartilage.' },
      { en: 'Cartilage matrix', ar: 'المادة الأساسية للغضروف', page: 'Chondrocyte', label: 'Chondrocyte', definition: 'They produce and maintain the cartilaginous matrix, which consists mainly of collagen and proteoglycans.' },
    ],
    pins: [ { t: 0, x: 82, y: 25 }, { t: 1, x: 24, y: 78 } ],
  },
  'mitosis-root-tip-248-17': {
    terms: [
      { en: 'Cell in mitosis (condensed chromosomes)', ar: 'خلية في الانقسام الفتيلي (كروموسومات متكثفة)', page: 'Mitosis', label: 'Mitosis', definition: 'Mitosis () is a part of the cell cycle in eukaryotic cells in which replicated chromosomes are separated into two new nuclei.' },
      { en: 'Nucleus of a cell not dividing (interphase)', ar: 'نواة خلية غير منقسمة (الطور البيني)', page: 'Interphase', label: 'Interphase', definition: 'Interphase is the active portion of the cell cycle that includes the G1, S, and G2 phases, where the cell grows, replicates its DNA, and prepares for mitosis, respectively.' },
    ],
    pins: [ { t: 0, x: 85, y: 12 }, { t: 0, x: 63, y: 34 }, { t: 0, x: 39, y: 40 }, { t: 1, x: 11.5, y: 21.1 } ],
  },
};
