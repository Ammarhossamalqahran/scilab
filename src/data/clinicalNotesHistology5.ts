import type { ClinicalNote } from './clinicalNotes';

// Batch 8: human organs and tissues (nose, tonsil, joint, vein, uterus, ureter, appendix, cartilage, pancreas, gallbladder, olfactory, tongue papilla, brain, lacrimal gland).
// Every English sentence comes from the cited NCBI Bookshelf page (StatPearls). The notes describe the organ in general, not the exact specimen. Arabic is a translation that needs specialist review.
const nb = (id: string, title: string) => ({ title: `NCBI Bookshelf: ${title}`, url: `https://www.ncbi.nlm.nih.gov/books/${id}/` });

const nasal: ClinicalNote = {
  recognize: {
    en: 'Covered in respiratory epithelium and mucous cells, this is the most substantial part of the nasal cavity. Particles that get past the nasal vestibule then become trapped in the mucosa of the nasal cavity.',
    ar: 'مغطاة بظهارة تنفسية وخلايا مخاطية، وده الجزء الأكبر في التجويف الأنفي. الجزيئات اللي بتعدي الدهليز الأنفي بتتعلق بعد كده في مخاطية التجويف الأنفي.',
  },
  source: nb('NBK544232', 'Anatomy, Head and Neck, Nasal Cavity (StatPearls)'),
};
const tonsil: ClinicalNote = {
  recognize: {
    en: 'The palatine (or faucial) tonsils, commonly referred to as tonsils, are bundles of lymphatic tissue located in the lateral oropharynx. Tonsils also have specialized surface antigen capture cells called M cells that allow for the uptake of antigens produced by pathogens.',
    ar: 'اللوزتان الحنكيتان (أو اللوزتان البلعوميتان)، المعروفتان ببساطة باللوزتين، هما حزم من النسيج اللمفاوي في الجزء الجانبي من البلعوم الفموي. وللوزتين كمان خلايا متخصصة على السطح لالتقاط المستضدات اسمها خلايا M، بتسمح بامتصاص المستضدات اللي بتنتجها مسببات الأمراض.',
  },
  source: nb('NBK538296', 'Anatomy, Head and Neck, Palatine Tonsil (StatPearls)'),
};
const joint: ClinicalNote = {
  recognize: {
    en: 'Hyaline cartilage forms the articular cartilage covering each bone\'s articulating surface. The articular cartilage is continuous with the synovial membrane.',
    ar: 'الغضروف الزجاجي (hyaline) بيكوّن الغضروف المفصلي اللي بيغطي السطح المفصلي لكل عظمة. الغضروف المفصلي متصل بالغشاء الزلالي.',
  },
  source: nb('NBK507893', 'Anatomy, Joints (StatPearls)'),
};
const venule: ClinicalNote = {
  recognize: {
    en: 'Venules are the smallest veins and receive blood from capillaries. The venule is very thin-walled and easily prone to rupture with excessive volume. One can also find one-way valves inside veins that allow for blood flow, toward the heart, in a forward direction.',
    ar: 'الأوردة الصغيرة (venules) هي أصغر الأوردة وبتستقبل الدم من الشعيرات. جدار الوريد الصغير رفيع جدًا وسهل يتمزق لو الحجم زاد. وكمان بيتلاقى جوه الأوردة صمامات في اتجاه واحد بتسمح بجريان الدم ناحية القلب في الاتجاه الأمامي.',
  },
  source: nb('NBK470401', 'Anatomy, Blood Vessels (StatPearls)'),
};
const uterus: ClinicalNote = {
  recognize: {
    en: 'Increasing estradiol levels strongly influence these endometrial changes, which occur before ovulation. During this phase, the glands become more elongated and curved and are lined with columnar epithelium. The glands become coiled and closely packed during this time and undergo active mitosis and nuclear pseudostratification.',
    ar: 'ارتفاع مستوى الإستراديول بيأثر بقوة على تغيرات بطانة الرحم دي، وبتحصل قبل الإباضة. في المرحلة دي الغدد بتبقى أطول وأكتر انحناء ومبطنة بظهارة عمودية. والغدد بتبقى ملتفة ومتزاحمة في الوقت ده وفيها انقسام نشط وتعدد طبقات كاذب للنوى.',
  },
  source: nb('NBK542229', 'Proliferative and Follicular Phases of the Menstrual Cycle (StatPearls)'),
};
const ureter: ClinicalNote = {
  recognize: {
    en: 'Stratified transitional epithelium lines the inner ureteral mucosal lining. Smooth muscle fibers in different orientations surround the mucosa, forming the muscularis layer. This muscular coat has inner longitudinal, middle circular, and outer longitudinal layers. Surrounding the muscularis is an outer adventitial layer composed of fibroelastic tissue.',
    ar: 'ظهارة انتقالية متعددة الطبقات بتبطّن الغشاء المخاطي الداخلي للحالب. ألياف عضلية ملساء بأتجاهات مختلفة بتحيط بالمخاطية وبتكوّن الطبقة العضلية. الغلاف العضلي ده له طبقة طولية داخلية وطبقة دائرية في النص وطبقة طولية خارجية. وحوالين العضلية في طبقة خارجية عرضية (adventitia) مكوّنة من نسيج ليفي مرن.',
  },
  source: nb('NBK532980', 'Anatomy, Abdomen and Pelvis Ureter (StatPearls)'),
};
const appendix: ClinicalNote = {
  recognize: {
    en: 'The histological distinction between the colon and the appendix depends upon the presence of B and T lymphoid cells in the appendicular mucosa and submucosa. The presence of gut-associated lymphoid tissue in the lamina propria has led to the belief that it serves a function in immunity, although the specific nature of this has never been identified.',
    ar: 'الفرق النسيجي بين القولون والزائدة الدودية بيعتمد على وجود خلايا لمفاوية B وT في مخاطية وتحت مخاطية الزائدة. وجود نسيج لمفاوي مرتبط بالأمعاء في الصفيحة المخصوصة خلّى الناس تعتقد إن له وظيفة في المناعة، رغم إن طبيعتها بالظبط عمرها ما اتحددت.',
  },
  source: nb('NBK459205', 'Anatomy, Abdomen and Pelvis: Appendix (StatPearls)'),
};
const elastic: ClinicalNote = {
  recognize: {
    en: 'This cartilage appears dull yellow and is most commonly found in the larynx, the ear, the epiglottis, and the eustachian tube. A perichondrium-like layer also surrounds it.',
    ar: 'الغضروف ده لونه أصفر باهت وأكتر ما بيتلاقى في الحنجرة والأذن ولسان المزمار وقناة أوستاكيوس. وكمان بيحيط بيه غلاف شبه الغشاء المحيط بالغضروف (perichondrium).',
  },
  source: nb('NBK532964', 'Anatomy, Cartilage (StatPearls)'),
};
const islet: ClinicalNote = {
  recognize: {
    en: 'Each islet contains up to a few thousand endocrine cells, and the islets constitute up to 2% of the total pancreatic mass. Each islet comprises a central core of beta cells, surrounded by a mantle of alpha, delta, epsilon, and pancreatic polypeptide cells. The alpha cells release glucagon, a peptide hormone that raises the concentration of glucose and fatty acids in the bloodstream and is the primary catabolic hormone in the body. The beta cells release insulin, a peptide hormone that decreases glucose concentration in the blood by stimulating glucose uptake by the liver, skeletal muscle, and adipose tissue via specialized receptors.',
    ar: 'كل جزيرة بتحتوي على لحد كام ألف خلية صماوية، والجزر بتمثل لحد 2% من كتلة البنكرياس. كل جزيرة فيها قلب مركزي من خلايا بيتا، محاط بغلاف من خلايا ألفا ودلتا وإبسيلون وخلايا البولي ببتيد البنكرياسي. خلايا ألفا بتفرز الجلوكاجون، هرمون ببتيدي بيرفع تركيز الجلوكوز والأحماض الدهنية في الدم وهو الهرمون الهدمي الأساسي في الجسم. وخلايا بيتا بتفرز الإنسولين، هرمون ببتيدي بيقلل الجلوكوز في الدم بتحفيز امتصاصه في الكبد والعضلات الهيكلية والنسيج الدهني عن طريق مستقبلات متخصصة.',
  },
  source: nb('NBK542302', 'Physiology, Islets of Langerhans (StatPearls)'),
};
const gb: ClinicalNote = {
  recognize: {
    en: 'The innermost layer comprises columnar epithelium arranged in a microvillous formation, like the intestine\'s lining. The other layers are the lamina propria, smooth muscularis, and serosa. The gallbladder stores bile (30 ml to 50 ml), which is released during the digestive and absorptive processes in the intestine.',
    ar: 'الطبقة الداخلية فيها ظهارة عمودية مرتبة في شكل زغيبات دقيقة، زي بطانة الأمعاء. الطبقات التانية هي الصفيحة المخصوصة والعضلية الملساء والمصلية. المرارة بتخزن الصفراء (من 30 لـ 50 مل) وبتتفرز أثناء عمليات الهضم والامتصاص في الأمعاء.',
  },
  source: nb('NBK459288', 'Anatomy, Abdomen and Pelvis: Gallbladder (StatPearls)'),
};
const olf: ClinicalNote = {
  recognize: {
    en: 'The olfactory epithelium is specialized epithelial tissue covering the septum, the upper portion of the superior turbinate and the lateral surface of the posterosuperior portions of both nasal cavities. This specialized epithelium contains the cell bodies of bipolar olfactory neurons from which the olfactory nerve fibers originate and extend apically.',
    ar: 'الظهارة الشمّية نسيج طلائي متخصص بيغطي الحاجز الأنفي والجزء العلوي من القرنية الأنفية العليا والسطح الجانبي للأجزاء الخلفية العلوية من التجويفين الأنفيين. الظهارة المتخصصة دي فيها أجسام الخلايا العصبية الشمية ثنائية القطب اللي منها بتبدأ ألياف العصب الشمي وبتمتد ناحية القمة.',
  },
  source: nb('NBK556051', 'Neuroanatomy, Cranial Nerve 1 (Olfactory) (StatPearls)'),
};
const cv: ClinicalNote = {
  recognize: {
    en: 'Taste buds are located within the fungiform, foliate, and circumvallate papillae of the tongue but are absent from the filiform papillae, which serve only a tactile function. The circumvallate papillae are arranged in an inverted V-shape in the posterior 1/3 of the tongue and are larger and more complex than the fungiform papillae.',
    ar: 'براعم التذوق موجودة في الحليمات الفطرية والورقية والكأسية في اللسان، لكنها غايبة من الحليمات الخيطية اللي وظيفتها لمسية بس. الحليمات الكأسية مرتبة على شكل حرف V مقلوب في الثلث الخلفي من اللسان وهي أكبر وأعقد من الحليمات الفطرية.',
  },
  source: nb('NBK539696', 'Anatomy, Head and Neck, Tongue Taste Buds (StatPearls)'),
};
const cp: ClinicalNote = {
  recognize: {
    en: 'The choroid plexus has a lining of specialized epithelial tissue known as ependyma. Ependymal cells are glial cells with a ciliated simple columnar form that line the ventricles and central canal of the spinal cord. One of the primary functions is to produce cerebrospinal fluid (CSF) via the ependymal cells that line the ventricles of the brain.',
    ar: 'الضفيرة المشيمية مبطنة بنسيج طلائي متخصص اسمه البطانة العصبية (ependyma). الخلايا البطانية العصبية خلايا دبقية بشكل عمودي بسيط وفيها أهداب، وبتبطّن بطينات المخ والقناة المركزية للنخاع الشوكي. من وظائفها الأساسية إنتاج السائل الدماغي الشوكي (CSF) عن طريق الخلايا البطانية العصبية اللي بتبطّن بطينات المخ.',
  },
  source: nb('NBK538156', 'Neuroanatomy, Choroid Plexus (StatPearls)'),
};
const lac: ClinicalNote = {
  recognize: {
    en: 'The lacrimal gland is a bilobed, tear-shaped gland with the primary function of secreting the aqueous portion of the tear film, thereby maintaining the ocular surface. Serous acini are the predominant tissue found in the lacrimal gland, secreting the aqueous component, which forms most of the tear film fluid volume.',
    ar: 'الغدة الدمعية غدة ثنائية الفص على شكل دمعة، وظيفتها الأساسية إفراز الجزء المائي من الغشاء الدمعي وبالتالي الحفاظ على سطح العين. الأسناخ المصلية هي النسيج السائد في الغدة الدمعية، وبتفرز المكوّن المائي اللي بيكوّن معظم حجم سائل الغشاء الدمعي.',
  },
  source: nb('NBK532914', 'Anatomy, Head and Neck: Eye Lacrimal Gland (StatPearls)'),
};

export const histology5Notes: Record<string, ClinicalNote> = {
  'nasal-mucosa-26-2-17': nasal,
  'human-nasal-mucosa-254-09': nasal,
  'human-tonsil-26-2-05': tonsil,
  'articular-head-joint-254-03': joint,
  'venule-with-valve-238-10a': venule,
  'venule-with-valve-238-11a': venule,
  'venule-with-valve-238-12a': venule,
  'uterus-proliferative-phase': uterus,
  'human-ureter': ureter,
  'human-appendix-low-power-h-e': appendix,
  'elastic-cartilage-400x': elastic,
  'elastic-cartilage-fibres-400x': elastic,
  'human-pancreas-islet-of-langerhans-phase-contrast-200x': islet,
  'human-pancreas-with-islets-of-langerhans-h-e-40x': islet,
  'gallbladder-haemalum-eosin': gb,
  'olfactory-epithelium-1-5-micron-section': olf,
  'circumvallate-papilla': cv,
  'choroid-plexus-human': cp,
  'lacrimal-gland-under-the-microscope': lac,
};
