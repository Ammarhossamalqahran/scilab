import type { AnimalNote } from './animalNotes';

// Notes for slides that have no entry in the textbook-sourced notes. Every English sentence is copied word for word from the
// introduction of the cited English Wikipedia article (text licensed CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/;
// authors are listed in each article's history). They describe the group the article describes, not the exact specimen on the slide.
// The Arabic is a translation that needs review by a specialist. scripts/verify-wiki-notes.mjs checks the English sentences against the live articles.
const wp = (page: string, label: string) => ({ title: `Wikipedia: ${label} (CC BY-SA 4.0)`, url: `https://en.wikipedia.org/wiki/${page}` });
type Entry = { ids: string[]; note: AnimalNote };
const E: Entry[] = [
  { ids: ['male-copepod-tigriopus-brevicornis-live', 'harpacticoid-copepods', 'copepod-dark-field'], note: {
    recognize: { en: 'Many live underground in marine and freshwater caves, sinkholes, or stream beds. Copepods are sometimes used as biodiversity indicators.', ar: 'كتير منها بيعيش تحت الأرض في كهوف البحر والمياه العذبة، والحفر الغاطسة، وقيعان المجاري المائية. أحيانًا الـ copepods بتتستخدم كمؤشرات للتنوع الحيوي.' },
    source: wp('Copepod', 'Copepod') } },
  { ids: ['ostracods-seed-shrimp', 'dead-ostracod-among-plant-cells'], note: {
    recognize: { en: 'In most cases, their bodies are flattened from side to side and protected by a bivalve-like valve or "shell" made of chitin, and often calcium carbonate. The hinge of the two valves is in the upper (dorsal) region of the body.', ar: 'في أغلب الحالات أجسامها مفلطحة من الجانبين ومحمية بصمام شبه صمامات ذوات المصراعين أو "قوقعة" من الكيتين، وغالبًا كربونات الكالسيوم. مفصلة الصمامين في المنطقة العلوية (الظهرية) من الجسم.' },
    function: { en: 'They are small crustaceans, typically around 1 mm (0.04 in) in size, but varying from 0.2 to 32 mm (0.0079 to 1.3 in), the latter in the case of the marine Gigantocypris.', ar: 'هي قشريات صغيرة، حجمها عادة حوالي 1 ملم (0.04 بوصة)، لكنه بيتراوح من 0.2 لـ 32 ملم (0.0079 لـ 1.3 بوصة)، والأخير في حالة Gigantocypris البحري.' }, functionLabel: { en: 'Size: ', ar: 'الحجم: ' },
    source: wp('Ostracod', 'Ostracod') } },
  { ids: ['cladocerans-bosmina-and-sida-crystallina'], note: {
    recognize: { en: 'Most are 0.2–6.0 mm (0.01–0.24 in) long, with a down-turned head with a single median compound eye, and a carapace covering the apparently unsegmented thorax and abdomen.', ar: 'أغلبها طوله من 0.2 لـ 6.0 ملم (0.01 لـ 0.24 بوصة)، براس متجهة لتحت وعين مركبة واحدة في المنتصف، وكاراباس بيغطي الصدر والبطن اللي شكلهم غير مقسّمين.' },
    function: { en: 'Most cladocerans feed on microscopic chunks of organic matter, though some forms are predatory.', ar: 'أغلب الـ cladocerans بتتغذى على قطع مجهرية من مواد عضوية، رغم إن بعض الأشكال مفترسة.' }, functionLabel: { en: 'Feeding: ', ar: 'التغذية: ' },
    source: wp('Cladocera', 'Cladocera') } },
  { ids: ['artemia-salina-dark-field'], note: {
    recognize: { en: 'Artemia is a genus of aquatic crustaceans also known as brine shrimp. Artemia populations are found worldwide, typically in inland saltwater lakes, but occasionally in oceans.', ar: 'الـ Artemia جنس من القشريات المائية اسمه الشائع جمبري الماء المالح (brine shrimp). تجمعات الـ Artemia موجودة في العالم كله، عادة في البحيرات المالحة الداخلية، لكن أحيانًا في المحيطات.' },
    function: { en: 'The ability of the Artemia to produce dormant eggs, known as cysts, has led to extensive use of Artemia in aquaculture.', ar: 'قدرة الـ Artemia على إنتاج بيض ساكن اسمه cysts أدت لاستخدامها على نطاق واسع في تربية الأحياء المائية.' }, functionLabel: { en: 'Use: ', ar: 'الاستخدام: ' },
    source: wp('Artemia', 'Brine shrimp') } },
  { ids: ['gastrotrich'], note: {
    recognize: { en: 'The gastrotrichs (phylum Gastrotricha), commonly referred to as hairybellies or hairybacks, are a group of microscopic (0.06–3.0 mm), cylindrical, acoelomate animals, and are widely distributed and abundant in freshwater and marine environments.', ar: 'الـ gastrotrichs (شعبة Gastrotricha)، المعروفة بـ hairybellies أو hairybacks، مجموعة من الحيوانات المجهرية (0.06 لـ 3.0 ملم) الأسطوانية عديمة الجوف الحقيقي، وبتنتشر على نطاق واسع وبكثرة في بيئات المياه العذبة والبحرية.' },
    source: wp('Gastrotricha', 'Gastrotrich') } },
  { ids: ['synura-colonies'], note: {
    recognize: { en: 'Synura is a genus of colonial chrysomonad algae covered with silica scales. Synura is characterized by its heterokont flagella, and is the most conspicuous and diverse genus of the order Synurales.', ar: 'الـ Synura جنس من الطحالب الكريسومونادية الاستعمارية المغطاة بقشور سيليكا. بيتميز بأسواطه المختلفة (heterokont)، وهو أبرز وأكثر أجناس رتبة Synurales تنوعًا.' },
    source: wp('Synura', 'Synura') } },
  { ids: ['scenedesmus-colony'], note: {
    recognize: { en: 'Scenedesmus is a genus of green algae, in the class Chlorophyceae. They are colonial and non-motile.', ar: 'الـ Scenedesmus جنس من الطحالب الخضراء من الطائفة Chlorophyceae. هي استعمارية وغير متحركة.' },
    function: { en: 'They are one of the most common components of phytoplankton in freshwater habitats worldwide.', ar: 'هي من أكثر مكونات العوالق النباتية شيوعًا في موائل المياه العذبة حول العالم.' }, functionLabel: { en: 'Where it lives: ', ar: 'بتعيش فين: ' },
    source: wp('Scenedesmus', 'Scenedesmus') } },
  { ids: ['closterium-light-microscope'], note: {
    recognize: { en: 'Closterium is a genus of desmid, a group of charophyte green algae.', ar: 'الـ Closterium جنس من الـ desmids، وهي مجموعة من الطحالب الخضراء الكاروفيتية.' },
    function: { en: 'Species of Closterium are a common component of freshwater microalgae flora worldwide.', ar: 'أنواع الـ Closterium مكوّن شائع من الطحالب الدقيقة في المياه العذبة حول العالم.' }, functionLabel: { en: 'Where it lives: ', ar: 'بتعيش فين: ' },
    source: wp('Closterium', 'Closterium') } },
  { ids: ['oscillatoria-filaments'], note: {
    recognize: { en: 'Oscillatoria is a genus of filamentous cyanobacteria. Each filament of Oscillatoria consists of a row of cells called a trichome.', ar: 'الـ Oscillatoria جنس من البكتيريا الزرقاء الخيطية. كل خيط من الـ Oscillatoria بيتكوّن من صف من الخلايا اسمه trichome.' },
    function: { en: 'Its name refers to the oscillating motion of its filaments as they slide against each other to position the colony to face a light source. Reproduction takes place asexually by fragmentation.', ar: 'اسمها بيشير لحركة خيوطها المتذبذبة وهي بتنزلق على بعضها عشان توجّه المستعمرة ناحية مصدر الضوء. التكاثر بيتم لاجنسيًا بالتجزؤ.' }, functionLabel: { en: 'Behaviour and reproduction: ', ar: 'السلوك والتكاثر: ' },
    source: wp('Oscillatoria', 'Oscillatoria') } },
  { ids: ['dolichospermum-crassum-akinete', 'dolichospermum-crassum-filaments', 'dolichospermum-smithii-akinete'], note: {
    recognize: { en: 'Dolichospermum is a genus of cyanobacteria belonging to the family Nostocaceae. The genus has cosmopolitan distribution.', ar: 'الـ Dolichospermum جنس من البكتيريا الزرقاء من العائلة Nostocaceae. الجنس ده منتشر في العالم كله.' },
    source: wp('Dolichospermum', 'Dolichospermum') } },
  { ids: ['gloeotrichia-akinete', 'gloeotrichia-narrow-end', 'gloeotrichia-colony'], note: {
    recognize: { en: 'Gloeotrichia is a large (~2 mm) colonial genus of Cyanobacteria, belonging to the order Nostocales. The name Gloeotrichia is derived from the appearance of the filamentous body with prominent mucilage matrix.', ar: 'الـ Gloeotrichia جنس استعماري كبير (حوالي 2 ملم) من البكتيريا الزرقاء، من الرتبة Nostocales. الاسم مشتق من شكل الجسم الخيطي ذو المادة المخاطية الواضحة.' },
    function: { en: 'Found in lakes across the globe, gloeotrichia are notable for the important roles that they play in the nitrogen and phosphorus cycles.', ar: 'موجودة في البحيرات حول العالم، وبتتميز بأدوارها المهمة في دورتي النيتروجين والفوسفور.' }, functionLabel: { en: 'Ecology: ', ar: 'الدور البيئي: ' },
    source: wp('Gloeotrichia', 'Gloeotrichia') } },
  { ids: ['pediastrum-boryanum'], note: {
    recognize: { en: 'Pediastrum is a genus of green algae, in the family Hydrodictyaceae. It is a photoautotrophic, nonmotile coenobial green alga that inhabits freshwater environments.', ar: 'الـ Pediastrum جنس من الطحالب الخضراء من العائلة Hydrodictyaceae. هو طحلب أخضر ذاتي التغذية ضوئيًا وغير متحرك ويكوّن coenobium، وبيعيش في بيئات المياه العذبة.' },
    function: { en: 'The name Pediastrum comes from the Greek root words pedion, meaning "plane", and astron, meaning "star", referring to its overall shape.', ar: 'اسم Pediastrum جاي من الجذرين اليونانيين pedion يعني "سطح مستوي" وastron يعني "نجمة"، إشارة لشكله العام.' }, functionLabel: { en: 'The name: ', ar: 'الاسم: ' },
    source: wp('Pediastrum', 'Pediastrum') } },
  { ids: ['diatomaceous-earth-251-10', 'diatomaceous-earth-phase-contrast'], note: {
    recognize: { en: 'Diatomaceous earth consists of the fossilized remains of diatoms, a type of hard-shelled microalgae, that have accumulated over millions of years.', ar: 'الـ Diatomaceous earth بتتكوّن من بقايا متحجرة للدياتومات، نوع من الطحالب الدقيقة ذات القشرة الصلبة، تراكمت على مدى ملايين السنين.' },
    function: { en: 'The typical chemical composition of oven-dried diatomaceous earth is 80–90% silica, with 2–4% alumina (attributed mostly to clay minerals), and 0.5–2% iron oxide.', ar: 'التركيب الكيميائي المعتاد للـ diatomaceous earth المجففة في الفرن هو 80 لـ 90% سيليكا، مع 2 لـ 4% ألومينا (تُنسب أغلبها لمعادن الطين) و0.5 لـ 2% أكسيد الحديد.' }, functionLabel: { en: 'Composition: ', ar: 'التركيب: ' },
    source: wp('Diatomaceous_earth', 'Diatomaceous earth') } },
  { ids: ['pythium-248-24', 'pythium-257-23'], note: {
    recognize: { en: 'Pythium is a genus of parasitic oomycetes. They were formerly classified as fungi.', ar: 'الـ Pythium جنس من الـ oomycetes الطفيلية. كانت زمان بتتصنف كفطريات.' },
    function: { en: 'Most species are plant parasites, but Pythium insidiosum is an important pathogen of animals and human, causing pythiosis.', ar: 'أغلب الأنواع طفيليات نباتية، لكن Pythium insidiosum ممرض مهم للحيوان والإنسان بيسبب pythiosis.' }, functionLabel: { en: 'Hosts: ', ar: 'العوائل: ' },
    source: wp('Pythium', 'Pythium') } },
  { ids: ['eubacteria-259-00f', 'eubacteria-259-01'], note: {
    recognize: { en: 'Micrococcus luteus is a Gram-positive to Gram-variable, nonmotile, tetrad-arranging, pigmented, saprotrophic coccus bacterium in the family Micrococcaceae.', ar: 'الـ Micrococcus luteus بكتيريا كروية موجبة لصبغة جرام لمتغيرة الجرام، غير متحركة، بتترتب في رباعيات، مصطبغة، رمّية، من العائلة Micrococcaceae.' },
    function: { en: 'Micrococcus luteus is coagulase negative, bacitracin susceptible, and forms bright yellow colonies on nutrient agar (hence its scientific species name luteus which means "yellow" in Latin).', ar: 'الـ Micrococcus luteus سالبة لإنزيم coagulase، حساسة للـ bacitracin، وبتكوّن مستعمرات صفراء فاقعة على أجار المغذيات (ومن هنا اسم النوع luteus اللي معناه "أصفر" بالاتينية).' }, functionLabel: { en: 'On a plate: ', ar: 'على الطبق: ' },
    source: wp('Micrococcus_luteus', 'Micrococcus luteus') } },
  { ids: ['bryozoan-statoblast-263-23'], note: {
    recognize: { en: 'The Bryozoa (also known as the Polyzoa, Ectoprocta or commonly as moss animals) are a phylum of simple, aquatic invertebrate animals, nearly all living in sedentary colonies.', ar: 'الـ Bryozoa (المعروفة كمان باسم Polyzoa أو Ectoprocta أو عادة "حيوانات الطحلب") شعبة من اللافقاريات المائية البسيطة، وتقريبًا كلها بتعيش في مستعمرات ثابتة.' },
    source: wp('Bryozoa', 'Bryozoa') } },
  { ids: ['helicosporidium-cells-light-microscopy'], note: {
    recognize: { en: 'Helicosporidium is a genus of colorless, pathogenic algae in the class Trebouxiophyceae of the green algae. It is a parasite found in the gut of insects, and a close relative of Prototheca.', ar: 'الـ Helicosporidium جنس من الطحالب عديمة اللون الممرضة من الطائفة Trebouxiophyceae من الطحالب الخضراء. هو طفيلي بيتواجد في أمعاء الحشرات، وقريب جدًا من الـ Prototheca.' },
    source: wp('Helicosporidium', 'Helicosporidium') } },
  { ids: ['hookworm-ancylostoma-caninum-egg-from-a-dog-fecal-sample', 'hookworm-ancylostoma-caninum-egg-40x'], note: {
    recognize: { en: 'Ancylostoma caninum is a species of nematode known as a hookworm, which principally infects the small intestine of dogs.', ar: 'الـ Ancylostoma caninum نوع من الديدان الخيطية (nematode) معروف باسم hookworm، وبيصيب أساسًا الأمعاء الدقيقة للكلاب.' },
    function: { en: 'Other hosts include carnivores such as wolves, foxes, and cats, with a small number of cases having been reported in humans.', ar: 'العوائل التانية بتشمل آكلات لحوم زي الذئاب والثعالب والقطط، مع عدد قليل من الحالات المسجلة في البشر.' }, functionLabel: { en: 'Hosts: ', ar: 'العوائل: ' },
    source: wp('Ancylostoma_caninum', 'Ancylostoma caninum') } },
  { ids: ['toxascaris-egg-from-a-dog-bright-field', 'toxascaris-leonina-egg'], note: {
    recognize: { en: 'Toxascaris leonina is a common parasitic roundworm found in dogs, cats, foxes, and related host species.', ar: 'الـ Toxascaris leonina دودة أسطوانية طفيلية شائعة بتتواجد في الكلاب والقطط والثعالب والعوائل القريبة منها.' },
    function: { en: 'While T. leonina can occur in either dogs or cats, it is far more frequent in cats.', ar: 'رغم إن T. leonina ممكن تظهر في الكلاب أو القطط، فهي أكتر بكتير في القطط.' }, functionLabel: { en: 'Hosts: ', ar: 'العوائل: ' },
    source: wp('Toxascaris_leonina', 'Toxascaris leonina') } },
  { ids: ['swan-mussel-glochidium-263-21', 'swan-mussel-glochidium-263-22'], note: {
    recognize: { en: 'The glochidium (plural glochidia) is a  microscopic larval stage of some freshwater mussels, aquatic bivalve mollusks in the families Unionidae and Margaritiferidae, the river mussels and European freshwater pearl mussels.', ar: 'الـ glochidium (الجمع glochidia) طور يرقي مجهري لبعض أنواع بلح البحر العذب، وهي رخويات ذوات مصراعين مائية من العائلتين Unionidae وMargaritiferidae.' },
    function: { en: 'These larvae are tiny and are typically between 100 and 200 micrometers, or approximately a third of the size of a grain of salt.', ar: 'هذه اليرقات صغيرة جدًا وعادة بين 100 و200 ميكرومتر، يعني حوالي ثلث حجم حبة الملح.' }, functionLabel: { en: 'Size: ', ar: 'الحجم: ' },
    source: wp('Glochidium', 'Glochidium') } },
  { ids: ['polytene-chromosomes-248-30', 'polytene-chromosomes-26-2-97', 'polytene-chromosomes-260-02'], note: {
    recognize: { en: 'Polytene chromosomes are large chromosomes which have thousands of DNA strands.', ar: 'الكروموسومات العملاقة (polytene) كروموسومات كبيرة فيها آلاف الخيوط من الـ DNA.' },
    function: { en: 'Polytene chromosomes, at interphase, are seen to have patterns of distinct thick and thin bands.', ar: 'الكروموسومات العملاقة في الطور البيني بتظهر بأنماط من حزم سميكة ورفيعة واضحة.' }, functionLabel: { en: 'Pattern: ', ar: 'النمط: ' },
    source: wp('Polytene_chromosome', 'Polytene chromosome') } },
  { ids: ['ostrich-secondary-bronchus-van-gieson-stain'], note: {
    recognize: { en: 'Van Gieson\'s stain is a histological staining technique used to differentiate between collagen and other tissue elements in microscopic sections.', ar: 'صبغة Van Gieson تقنية صبغ نسيجية بتُستخدم للتفريق بين الكولاجين وباقي مكونات النسيج في المقاطع المجهرية.' },
    function: { en: 'When examining histological specimens, it colors collagen fibers bright red while staining muscle and other cytoplasmic elements yellow.', ar: 'عند فحص العينات النسيجية، بتلوّن ألياف الكولاجين بالأحمر الفاقع وبتلوّن العضلات ومكونات السيتوبلازم التانية بالأصفر.' }, functionLabel: { en: 'Colours: ', ar: 'الألوان: ' },
    source: wp('Van_Gieson%27s_stain', 'Van Gieson\'s stain') } },
  { ids: ['dog-intestine-with-lagenidiosis-silver-stain-gms'], note: {
    recognize: { en: 'It is used widely as a screen for fungal organisms.', ar: 'بتُستخدم على نطاق واسع كفحص أولي للكائنات الفطرية.' },
    function: { en: 'The cell walls of these organisms are outlined by the brown to black stain.', ar: 'جدران خلايا هذه الكائنات بتظهر محددة بصبغة بنية لسوداء.' }, functionLabel: { en: 'Colours: ', ar: 'الألوان: ' },
    source: wp('Grocott%27s_methenamine_silver_stain', 'Grocott\'s methenamine silver stain') } },
  { ids: ['schwannoma-s-100-immunostain'], note: {
    recognize: { en: 'A schwannoma (or neurilemmoma) is a usually benign nerve sheath tumor comprising Schwann cells, which normally produce the insulating myelin sheath covering peripheral nerves.', ar: 'الـ schwannoma (أو neurilemmoma) ورم غمد عصبي حميد في الغالب، مكوّن من خلايا شوان اللي بتنتج عادة غمد الميالين العازل اللي بيغطي الأعصاب الطرفية.' },
    function: { en: 'They are universally S-100 positive, which is a marker for cells of neural crest cell origin.', ar: 'كلها موجبة لـ S-100، وهو واسم لخلايا من أصل العرف العصبي (neural crest).' }, functionLabel: { en: 'Stain: ', ar: 'الصبغة: ' },
    source: wp('Schwannoma', 'Schwannoma') } },
  { ids: ['paraganglioma-reticulin-stain'], note: {
    recognize: { en: 'A paraganglioma is a rare neuroendocrine neoplasm that may develop at various body sites (including the head, neck, thorax and abdomen).', ar: 'الـ paraganglioma ورم عصبي صمّاوي نادر ممكن يتكوّن في أماكن مختلفة من الجسم (منها الراس والرقبة والصدر والبطن).' },
    source: wp('Paraganglioma', 'Paraganglioma') } },
  { ids: ['acinar-cells-of-an-exocrine-gland'], note: {
    recognize: { en: 'Acinar cells are the primary digestive enzyme secreting cells of the pancreas.', ar: 'الخلايا الأسينية (acinar) هي الخلايا الرئيسية المفرزة للإنزيمات الهاضمة في البنكرياس.' },
    source: wp('Acinar_cell', 'Acinar cell') } },
  { ids: ['native-bovine-pericardium'], note: {
    recognize: { en: 'The pericardium (pl. pericardia), also called pericardial sac, is a fluid filled sac containing the heart and the roots of the great vessels.', ar: 'التأمور (pericardium)، ويسمى كمان الكيس التأموري، كيس مملوء بسائل بيحتوي القلب وجذور الأوعية الكبيرة.' },
    source: wp('Pericardium', 'Pericardium') } },
  { ids: ['hybridoma-cells-in-tissue-culture-phase-contrast'], note: {
    recognize: { en: 'Hybridoma technology is a method for producing large quantities of monoclonal antibodies by fusing antibody producing B cells with myeloma cells (cancerous B cells).', ar: 'تقنية الهايبريدوما طريقة لإنتاج كميات كبيرة من الأجسام المضادة وحيدة النسيلة بدمج خلايا B المنتجة للأجسام المضادة مع خلايا الميلوما (خلايا B سرطانية).' },
    source: wp('Hybridoma_technology', 'Hybridoma technology') } },
  { ids: ['picoplankton-by-epifluorescence-pacific-ocean'], note: {
    recognize: { en: 'They are prevalent amongst microbial plankton communities of both freshwater and marine ecosystems.', ar: 'هي شائعة بين تجمعات العوالق الميكروبية في النظم البيئية العذبة والبحرية.' },
    source: wp('Picoplankton', 'Picoplankton') } },
  { ids: ['frog-red-blood-cells', 'turtle-red-blood-cells'], note: {
    recognize: { en: 'The cytoplasm of a red blood cell is rich in hemoglobin (Hb), an iron-containing biomolecule that can bind oxygen.', ar: 'سيتوبلازم كرية الدم الحمراء غني بالهيموجلوبين (Hb)، وهو جزيء حيوي فيه حديد وبيقدر يرتبط بالأكسجين.' },
    source: wp('Red_blood_cell', 'Red blood cell') } },
  { ids: ['ascitic-fluid-smear-wright-stain'], note: {
    recognize: { en: 'Ascites (; from Greek  ἀσκός (askos) \'bag, sac\') is the abnormal build-up of fluid in the abdomen.', ar: 'الاستسقاء (ascites) تراكم غير طبيعي للسائل في البطن.' },
    source: wp('Ascites', 'Ascites') } },
  { ids: ['ostrich-trachea-section'], note: {
    recognize: { en: 'The trachea (pl.: tracheae or tracheas), also known as the windpipe, is a cartilaginous tube that connects the larynx to the bronchi of the lungs, allowing the passage of air, and so is present in almost all land vertebrate animals\' lungs.', ar: 'القصبة الهوائية (trachea) أنبوب غضروفي بيوصل الحنجرة بقصبات الرئتين وبيسمح بمرور الهواء، وموجودة في رئات تقريبًا كل الفقاريات البرية.' },
    source: wp('Trachea', 'Trachea') } },
  { ids: ['fibroblast-and-endothelial-co-culture-forming-new-blood-vessels', 'neonatal-human-dermal-fibroblasts-calcein-am'], note: {
    recognize: { en: 'A fibroblast is a type of biological cell typically with a spindle shape that synthesizes the extracellular matrix and collagen, produces the structural framework (stroma) for animal tissues, and plays a critical role in wound healing.', ar: 'الخلية الليفية (fibroblast) نوع من الخلايا شكلها عادة مغزلي، بتصنّع المصفوفة خارج الخلوية والكولاجين وبتنتج الإطار البنائي (stroma) لأنسجة الحيوان وليها دور مهم في التئام الجروح.' },
    source: wp('Fibroblast', 'Fibroblast') } },
  { ids: ['blood-smear-248-36', 'blood-smear-251-03', 'blood-smear-251-04', 'blood-smear-254-05', 'chicken-blood-smear-40x', 'rainbow-trout-blood-smear'], note: {
    recognize: { en: 'Almost all vertebrate organisms have hemoglobin-containing cells in their blood, and with the exception of mammals, all of these red blood cells are nucleated.', ar: 'كل الفقاريات تقريبًا في دمها خلايا فيها هيموجلوبين، وماعدا الثدييات، كل كرات الدم الحمراء دي ليها نواة.' },
    source: wp('Nucleated_red_blood_cell', 'Nucleated red blood cell') } },
  { ids: ['blood-cells-under-the-microscope', 'thin-blood-smear-with-parasites'], note: {
    recognize: { en: 'A blood smear, peripheral blood smear or blood film is a thin layer of blood smeared on a glass microscope slide and then stained in such a way as to allow the various blood cells to be examined microscopically .', ar: 'مسحة الدم (blood smear أو blood film) طبقة رقيقة من الدم بتتفرد على شريحة زجاج وبتتصبغ بحيث تنفع لفحص خلايا الدم المختلفة تحت المجهر.' },
    function: { en: 'Blood smears are examined in the investigation of hematological (blood) disorders and are routinely employed to look for blood parasites, such as those of malaria and filariasis.', ar: 'بتتفحص مسحات الدم في تقصّي اضطرابات الدم، وبتُستخدم بشكل روتيني للبحث عن طفيليات الدم زي طفيليات الملاريا والفيلاريا.' }, functionLabel: { en: 'Use: ', ar: 'الاستخدام: ' },
    source: wp('Blood_smear', 'Blood smear') } },
  { ids: ['mouse-blood-smear-for-the-leukocyte-count'], note: {
    recognize: { en: 'White blood cells (scientific name leukocytes), also called immune cells or immunocytes, are cells of the immune system that are involved in protecting the body against both infectious disease and foreign entities.', ar: 'كرات الدم البيضاء (leukocytes)، وبتتسمى كمان الخلايا المناعية، هي خلايا الجهاز المناعي المشاركة في حماية الجسم من الأمراض المعدية ومن المواد الغريبة.' },
    function: { en: 'They include three main subtypes: granulocytes, lymphocytes and monocytes.', ar: 'بتشمل ثلاث أنواع فرعية رئيسية: granulocytes وlymphocytes وmonocytes.' }, functionLabel: { en: 'Types: ', ar: 'الأنواع: ' },
    source: wp('White_blood_cell', 'White blood cell') } },
  { ids: ['peritoneal-fluid-cells-cytospin'], note: {
    recognize: { en: 'A cytocentrifuge, sometimes referred to as a cytospin, is a specialized centrifuge used to concentrate cells in fluid specimens onto a microscope slide so that they can be stained and examined.', ar: 'الـ cytocentrifuge، وأحيانًا بيتسمى cytospin، جهاز طرد مركزي متخصص بيركّز الخلايا في عينات السوائل على شريحة مجهر عشان تتصبغ وتتفحص.' },
    source: wp('Cytocentrifuge', 'Cytocentrifuge') } },
  { ids: ['sperm-in-a-giemsa-stained-smear', 'stained-sperm-smear'], note: {
    recognize: { en: 'Sperm (pl.: sperm or sperms) is the male reproductive cell, or gamete, in anisogamous forms of sexual reproduction (forms in which there is a larger, female reproductive cell and a smaller, male one).', ar: 'الحيوان المنوي (sperm) هو الخلية التناسلية الذكرية (الجاميت) في أشكال التكاثر الجنسي غير المتماثل (اللي فيه خلية تناسلية أنثوية أكبر وذكرية أصغر).' },
    source: wp('Sperm', 'Sperm') } },
  { ids: ['sperm-viability-test-stained-and-unstained-heads', 'spermatozoa-in-a-ziehl-neelsen-stained-semen-smear-1000x'], note: {
    recognize: { en: 'A semen analysis (plural: semen analyses), also called seminogram or spermiogram, evaluates certain characteristics of a male\'s semen and the sperm contained therein.', ar: 'تحليل السائل المنوي (semen analysis)، وبيتسمى كمان seminogram أو spermiogram، بيقيّم خصائص معينة للسائل المنوي والحيوانات المنوية اللي فيه.' },
    source: wp('Semen_analysis', 'Semen analysis') } },
  { ids: ['human-bone-marrow-cells-romanowsky-giemsa-stain-90x'], note: {
    recognize: { en: 'Bone marrow examination refers to the pathologic analysis of samples of bone marrow obtained by bone marrow biopsy (often called trephine biopsy) and bone marrow aspiration.', ar: 'فحص نخاع العظم هو التحليل المرضي لعينات نخاع العظم المأخوذة بالخزعة (غالبًا بتتسمى trephine biopsy) أو بالشفط.' },
    source: wp('Bone_marrow_examination', 'Bone marrow examination') } },
  { ids: ['ehrlichia-and-babesia-in-a-dog-blood-film-giemsa'], note: {
    recognize: { en: 'Babesia, also called Nuttallia, is a genus of apicomplexan parasites that infect red blood cells and are transmitted by ticks.', ar: 'الـ Babesia، وبيتسمى كمان Nuttallia، جنس من الطفيليات الأبيكومبلكسية بتصيب كرات الدم الحمراء وبتنتقل بالقراد.' },
    source: wp('Babesia', 'Babesia') } },
  { ids: ['freshwater-amphipod-hyalella-azteca-with-an-acanthocephalan-parasite'], note: {
    recognize: { en: 'Acanthocephalans have complex life cycles, involving at least two hosts, which may include invertebrates, fish, amphibians, birds, and mammals.', ar: 'الـ Acanthocephalans دورات حياتها معقدة وفيها على الأقل عائلين، ممكن يكونوا لافقاريات وأسماك وبرمائيات وطيور وثدييات.' },
    source: wp('Acanthocephala', 'Acanthocephala') } },
  { ids: ['dipylidium-caninum-egg-packet-400x'], note: {
    recognize: { en: 'Dipylidium caninum, also called the flea tapeworm, double-pored tapeworm, or cucumber tapeworm (in reference to the shape of its cucumber-seed-like proglottids, though these also resemble grains of rice or sesame seeds) is a cyclophyllid cestode that infects organisms afflicted with fleas and canine chewing lice, including dogs, cats, and sometimes human pet-owners, especially children.', ar: 'الـ Dipylidium caninum، وبيتسمى دودة البراغيث الشريطية أو دودة الخيار الشريطية (لشكل أجزائها الشبيه ببذور الخيار، رغم إنها كمان بتشبه حبوب الرز أو السمسم)، دودة شريطية (cestode) بتصيب الكائنات المصابة بالبراغيث وقمل الكلاب القارض، منها الكلاب والقطط وأحيانًا أصحاب الحيوانات الأليفة، خصوصًا الأطفال.' },
    source: wp('Dipylidium_caninum', 'Dipylidium caninum') } },
  { ids: ['bird-blood-smear-with-plasmodium-relictum'], note: {
    recognize: { en: 'It is a parasite, and the most common cause of malaria in birds.', ar: 'هو طفيلي، وأكتر سبب شائع للملاريا في الطيور.' },
    function: { en: 'The vertebrate hosts for this parasite are birds.', ar: 'العوائل الفقارية لهذا الطفيلي هي الطيور.' }, functionLabel: { en: 'Hosts: ', ar: 'العوائل: ' },
    source: wp('Plasmodium_relictum', 'Plasmodium relictum') } },
  { ids: ['fasciola-miracidium', 'fasciola-hepatica-and-dicrocoelium-eggs'], note: {
    recognize: { en: 'Fasciola hepatica, also known as the common liver fluke or sheep liver fluke, is a parasitic trematode (fluke or flatworm, a type of helminth) of the class Trematoda, phylum Platyhelminthes.', ar: 'الـ Fasciola hepatica، المعروفة بدودة الكبد الشائعة أو دودة كبد الغنم، طفيلي من الـ trematode (دودة مفلطحة، نوع من الـ helminth) من الطائفة Trematoda وشعبة Platyhelminthes.' },
    function: { en: 'It infects the livers of various mammals, including humans, and is transmitted by sheep and cattle to humans all over the world.', ar: 'بتصيب أكباد ثدييات مختلفة منها الإنسان، وبتنتقل من الأغنام والأبقار للبشر في العالم كله.' }, functionLabel: { en: 'Hosts: ', ar: 'العوائل: ' },
    source: wp('Fasciola_hepatica', 'Fasciola hepatica') } },
  { ids: ['coccidia-oocysts'], note: {
    recognize: { en: 'As obligate intracellular parasites, they must live and reproduce within an animal cell.', ar: 'بما إنها طفيليات داخل خلوية إجبارية، لازم تعيش وتتكاثر جوه خلية حيوانية.' },
    function: { en: 'Coccidia can infect all mammals, some birds, some fish, some reptiles, and some amphibians.', ar: 'الـ Coccidia ممكن تصيب كل الثدييات وبعض الطيور وبعض الأسماك وبعض الزواحف وبعض البرمائيات.' }, functionLabel: { en: 'Hosts: ', ar: 'العوائل: ' },
    source: wp('Coccidia', 'Coccidia') } },
  { ids: ['airborne-bacteria-248-28', 'airborne-bacteria-251-31', 'airborne-bacteria-259-04', 'airborne-bacteria-259-05', 'airborne-bacteria-26-2-27'], note: {
    recognize: { en: 'They consist of both living and non-living components, such as fungi, pollen, bacteria and viruses.', ar: 'بتتكون من مكونات حية وغير حية، زي الفطريات وحبوب اللقاح والبكتيريا والفيروسات.' },
    function: { en: 'Common sources of bioaerosols include soil, water, and sewage.', ar: 'المصادر الشائعة للـ bioaerosols بتشمل التربة والمياه والصرف.' }, functionLabel: { en: 'Sources: ', ar: 'المصادر: ' },
    source: wp('Bioaerosol', 'Bioaerosol') } },
  { ids: ['eubacteria-257-04'], note: {
    recognize: { en: 'Bacteria are ubiquitous, mostly free-living organisms often consisting of one biological cell.', ar: 'البكتيريا كائنات منتشرة في كل مكان، أغلبها حرّة المعيشة وغالبًا بتتكون من خلية بيولوجية واحدة.' },
    source: wp('Bacteria', 'Bacteria') } },
  { ids: ['pus-cells-in-urine-microscopy-400x'], note: {
    recognize: { en: 'Pyuria is the condition of urine containing white blood cells or pus.', ar: 'الـ Pyuria حالة بيبقى فيها في البول كرات دم بيضاء أو صديد.' },
    source: wp('Pyuria', 'Pyuria') } },
  { ids: ['aurantiochytrium-limacinum'], note: {
    recognize: { en: 'Thraustochytrids are single-celled saprotrophic eukaryotes (decomposers) that are widely distributed in marine ecosystems, and which secrete enzymes including, but not limited to amylases, proteases, phosphatases.', ar: 'الـ Thraustochytrids كائنات حقيقية النواة أحادية الخلية رمّية (محلِّلة)، منتشرة في النظم البحرية، وبتفرز إنزيمات منها amylases وproteases وphosphatases وغيرها.' },
    source: wp('Thraustochytrid', 'Thraustochytrid') } },
  { ids: ['large-intestine-248-21', 'large-intestine-26-2-09'], note: {
    recognize: { en: 'The large intestine, also known as the large bowel, is the last part of the gastrointestinal tract and of the digestive system in tetrapods.', ar: 'الأمعاء الغليظة (large bowel) هي آخر جزء في الجهاز الهضمي وفي القناة الهضمية عند رباعيات الأطراف.' },
    function: { en: 'Water and salts are absorbed here and the remaining waste material is stored in the rectum as feces before being removed by defecation.', ar: 'بيتم هنا امتصاص الماء والأملاح، وبتتخزن المخلفات الباقية في المستقيم كبراز قبل ما تتطرد بالتبرز.' }, functionLabel: { en: 'Function: ', ar: 'الوظيفة: ' },
    source: wp('Large_intestine', 'Large intestine') } },
  { ids: ['rat-breast-tissue-normal'], note: {
    recognize: { en: 'A mammary gland is an exocrine gland that produces milk in mammals, including humans.', ar: 'الغدة الثديية (mammary gland) غدة خارجية الإفراز بتنتج اللبن عند الثدييات، ومنها الإنسان.' },
    source: wp('Mammary_gland', 'Mammary gland') } },
  { ids: ['globus-pallidus-and-putamen'], note: {
    recognize: { en: 'The globus pallidus (GP), also known as paleostriatum or dorsal pallidum, is a major component of the subcortical basal ganglia in the brain.', ar: 'الـ globus pallidus (GP)، وبيتسمى paleostriatum أو dorsal pallidum، مكوّن رئيسي من العقد القاعدية تحت القشرية في المخ.' },
    source: wp('Globus_pallidus', 'Globus pallidus') } },
  { ids: ['gland-histology-slide'], note: {
    recognize: { en: 'A gland is a cell or an organ in an animal\'s body that produces and secretes different substances that the organism needs, either into the bloodstream or into a body cavity or outer surface.', ar: 'الغدة خلية أو عضو في جسم الحيوان بتنتج وتفرز مواد مختلفة يحتاجها الكائن، إما في مجرى الدم أو في تجويف الجسم أو على سطحه الخارجي.' },
    function: { en: 'Glands are mostly composed of epithelial tissue, and typically have a supporting framework of connective tissue, and a capsule.', ar: 'الغدد أغلبها مكوّنة من نسيج طلائي، وعادة ليها إطار داعم من نسيج ضام وكبسولة.' }, functionLabel: { en: 'Tissue: ', ar: 'النسيج: ' },
    source: wp('Gland', 'Gland') } },
  { ids: ['digestive-system-histology-slide'], note: {
    recognize: { en: 'The human digestive system consists of the gastrointestinal tract plus the accessory organs of digestion (the tongue, salivary glands, pancreas, liver, and gallbladder).', ar: 'الجهاز الهضمي البشري بيتكون من القناة الهضمية بالإضافة للأعضاء الملحقة بالهضم (اللسان والغدد اللعابية والبنكرياس والكبد والمرارة).' },
    source: wp('Human_digestive_system', 'Human digestive system') } },
  { ids: ['mesothelial-lining-of-a-hernia-sac'], note: {
    recognize: { en: 'The mesothelium is a membrane composed of simple squamous epithelial cells of mesodermal origin, which forms the lining of several body cavities: the pleura (pleural cavity around the lungs), peritoneum (abdominopelvic cavity including the mesentery, greater and lesser omentum, falciform ligament and the perimetrium) and pericardium (around the heart).', ar: 'الـ mesothelium غشاء مكوّن من خلايا طلائية حرشفية بسيطة من أصل mesoderm، وبيبطّن عدة تجاويف في الجسم: الجنب (التجويف حوالين الرئتين) والصفاق (تجويف البطن والحوض) والتأمور (حوالين القلب).' },
    source: wp('Mesothelium', 'Mesothelium') } },
  { ids: ['mouse-hypothalamus-immunohistochemistry'], note: {
    recognize: { en: 'The hypothalamus (pl.: hypothalami; from Ancient Greek  ὑπό (hupó) \'under\' and  θάλαμος (thálamos) \'chamber\') is a small part of the vertebrate brain that contains a number of nuclei with a variety of functions.', ar: 'تحت المهاد (hypothalamus) جزء صغير من مخ الفقاريات فيه عدد من النوى بوظائف متنوعة.' },
    function: { en: 'One of the most important functions is to link the nervous system to the endocrine system via the pituitary gland.', ar: 'من أهم وظائفه ربط الجهاز العصبي بالجهاز الصماوي عن طريق الغدة النخامية.' }, functionLabel: { en: 'Function: ', ar: 'الوظيفة: ' },
    source: wp('Hypothalamus', 'Hypothalamus') } },
  { ids: ['b-lymphoblastic-cell-line-in-culture-phase-contrast-100x'], note: {
    recognize: { en: 'A lymphoblast is a modified naive lymphocyte with altered cell morphology.', ar: 'الـ lymphoblast خلية لمفاوية بكر معدّلة بشكل خلية متغيّر.' },
    source: wp('Lymphoblast', 'Lymphoblast') } },
  { ids: ['raji-cell-line-in-culture'], note: {
    recognize: { en: 'The Raji cell line is widely used as a transfection host.', ar: 'خط خلايا Raji بيُستخدم على نطاق واسع كعائل للـ transfection.' },
    function: { en: 'Raji cells were derived from the B-lymphocytes of an 11-year-old Nigerian Burkitt lymphoma male patient in 1963 by R.J.V. Pulvertaft and was further worked on by B.O. Osunkoya (University College Hospital, Ibadan, Nigeria).', ar: 'خلايا Raji اتشتقت من الخلايا اللمفاوية B لمريض نيجيري ذكر عمره 11 سنة بلمفوما بوركيت سنة 1963 على إيد R.J.V. Pulvertaft، وكمّل العمل عليها B.O. Osunkoya.' }, functionLabel: { en: 'Origin: ', ar: 'الأصل: ' },
    source: wp('Raji_cell', 'Raji cell') } },
  { ids: ['cervical-cytology-atypical-squamous-cells-probable-lsil-600x'], note: {
    recognize: { en: 'The Bethesda system, an established system for reporting cervical and vaginal cytology, uses HSIL and LSIL to categorize cytologic abnormalities found on the cervix.', ar: 'نظام Bethesda، وهو نظام معتمد للإبلاغ عن خلايا عنق الرحم والمهبل، بيستخدم HSIL وLSIL لتصنيف تشوهات الخلايا اللي بتتلاقى في عنق الرحم.' },
    source: wp('Squamous_intraepithelial_lesion', 'Squamous intraepithelial lesion') } },
  { ids: ['sclerosing-mesenteritis-h-e'], note: {
    recognize: { en: 'Idiopathic sclerosing mesenteritis (ISM) is a rare disease of the small intestine, characterized by chronic inflammation and eventual fibrosis of the mesentery.', ar: 'التهاب المساريق المتصلّب مجهول السبب (ISM) مرض نادر في الأمعاء الدقيقة، بيتميز بالتهاب مزمن وتليّف في نهاية المطاف في المساريق.' },
    source: wp('Idiopathic_sclerosing_mesenteritis', 'Idiopathic sclerosing mesenteritis') } },
  { ids: ['archaeological-bone-thin-section-crossed-polars'], note: {
    recognize: { en: 'Osteons are roughly cylindrical structures that are typically between 0.25 mm and 0.35 mm in diameter.', ar: 'الـ osteons تراكيب أسطوانية تقريبًا، قطرها عادة بين 0.25 و0.35 ملم.' },
    function: { en: 'They are present in many bones of most mammals and some bird, reptile, and amphibian species.', ar: 'موجودة في عظام كتير من أغلب الثدييات وبعض أنواع الطيور والزواحف والبرمائيات.' }, functionLabel: { en: 'Where: ', ar: 'أماكن وجودها: ' },
    source: wp('Osteon', 'Osteon') } },
  { ids: ['adrenal-gland-silver-stain'], note: {
    recognize: { en: 'The adrenal glands (also known as suprarenal glands) are endocrine glands that produce a variety of hormones including adrenaline and the steroids aldosterone and cortisol.', ar: 'الغدد الكظرية (suprarenal glands) غدد صماء بتنتج مجموعة من الهرمونات منها الأدرينالين والستيرويدات الألدوستيرون والكورتيزول.' },
    function: { en: 'Each gland has an outer cortex which produces steroid hormones and an inner medulla.', ar: 'كل غدة ليها قشرة خارجية بتنتج هرمونات ستيرويدية ولب داخلي.' }, functionLabel: { en: 'Layers: ', ar: 'الطبقات: ' },
    source: wp('Adrenal_gland', 'Adrenal gland') } },
  { ids: ['hepg2-liver-cell-line-phase-contrast'], note: {
    recognize: { en: 'Hep G2 (or HepG2) is a  human liver cancer cell line.', ar: 'الـ Hep G2 (أو HepG2) خط خلايا سرطان كبد بشري.' },
    function: { en: 'These cells are epithelial in morphology, have a modal chromosome number of 55, and are not tumorigenic in nude mice.', ar: 'شكل هذه الخلايا طلائي، وعدد الكروموسومات الشائع فيها 55، وهي غير مسببة للأورام في الفئران العارية.' }, functionLabel: { en: 'Features: ', ar: 'الخصائص: ' },
    source: wp('HepG2', 'Hep G2') } },
  { ids: ['canine-lymphoma-needle-aspirate-cytology'], note: {
    recognize: { en: 'Lymphoma (lymphosarcoma) in animals is a type of cancer defined by a proliferation of malignant lymphocytes within solid organs such as the lymph nodes, bone marrow, liver and spleen.', ar: 'اللمفوما (lymphosarcoma) في الحيوانات نوع من السرطان بيتحدد بتكاثر خلايا لمفاوية خبيثة جوه أعضاء صلبة زي العقد الليمفاوية ونخاع العظم والكبد والطحال.' },
    source: wp('Lymphoma_in_animals', 'Lymphoma in animals') } },
  { ids: ['epidermis-and-dermis-with-an-intradermal-naevus-10x'], note: {
    recognize: { en: 'A melanocytic nevus (also known as nevocytic nevus, nevus-cell nevus, and commonly as a mole) is a usually noncancerous condition of pigment-producing skin cells.', ar: 'الوحمة الميلانينية (melanocytic nevus)، وبتتسمى عادة "الخال" (mole)، حالة غالبًا غير سرطانية بتصيب خلايا الجلد المنتجة للصبغة.' },
    source: wp('Melanocytic_nevus', 'Melanocytic nevus') } },
  { ids: ['hacat-keratinocyte-cell-line-phase-contrast'], note: {
    recognize: { en: 'HaCaT is a spontaneously transformed aneuploid immortal keratinocyte cell line from adult human skin, widely used in scientific research.', ar: 'الـ HaCaT خط خلايا كيراتينية خالدة متحولة تلقائيًا وغير متعددة الصيغة الصبغية، من جلد بشري بالغ، وبيُستخدم على نطاق واسع في البحث العلمي.' },
    source: wp('HaCaT', 'HaCaT') } },
  { ids: ['human-umbilical-vein-endothelial-cells-200x'], note: {
    recognize: { en: 'Human umbilical vein endothelial cells (HUVECs) are cells derived from the endothelium of veins from the umbilical cord.', ar: 'خلايا بطانة الوريد السري البشري (HUVECs) خلايا مشتقة من بطانة أوردة الحبل السري.' },
    source: wp('Human_umbilical_vein_endothelial_cell', 'Human umbilical vein endothelial cell') } },
  { ids: ['bovine-tongue-epoxy-section'], note: {
    recognize: { en: 'The tongue is a muscular organ in the mouth of a typical tetrapod.', ar: 'اللسان عضو عضلي في فم رباعي الأطراف النموذجي.' },
    source: wp('Tongue', 'Tongue') } },
  { ids: ['dog-urinary-bladder'], note: {
    recognize: { en: 'The bladder (from Old English  blædre \'bladder, blister, pimple\') is a hollow organ that stores urine from the kidneys of vertebrates.', ar: 'المثانة عضو مجوّف بيخزن البول القادم من كلى الفقاريات.' },
    source: wp('Bladder', 'Bladder') } },
  { ids: ['pig-liver-section-100x', 'pig-liver-section-40x', 'pig-liver-section-400x'], note: {
    recognize: { en: 'The liver is a major metabolic organ exclusively found in vertebrates which performs many essential biological functions, such as detoxification of the organism and the synthesis of various proteins and other biochemicals necessary for digestion and growth.', ar: 'الكبد عضو أيضي رئيسي بيوجد في الفقاريات بس، وبيؤدي وظائف حيوية أساسية كتير، زي إزالة سموم الكائن وتصنيع بروتينات ومواد كيميائية حيوية تانية لازمة للهضم والنمو.' },
    source: wp('Liver', 'Liver') } },
  { ids: ['dog-skin-section'], note: {
    recognize: { en: 'Skin is the layer of usually soft, flexible outer tissue covering the body of a vertebrate animal, with three main functions: protection, regulation, and sensation.', ar: 'الجلد هو طبقة النسيج الخارجي اللينة المرنة عادة اللي بتغطي جسم الحيوان الفقاري، وليه ثلاث وظائف رئيسية: الحماية والتنظيم والإحساس.' },
    source: wp('Skin', 'Skin') } },
  { ids: ['pteromonas'], note: {
    recognize: { en: 'Pteromonas is a genus of green algae in the family Phacotaceae.', ar: 'الـ Pteromonas جنس من الطحالب الخضراء من العائلة Phacotaceae.' },
    function: { en: 'Pteromonas is a unicellular, motile organism with two flagella; the protoplast of the cell is contained in a transparent, flattened shell called a lorica.', ar: 'الـ Pteromonas كائن وحيد الخلية متحرك بسوطين؛ والبروتوبلاست بتاع الخلية محتوي في غلاف شفاف مفلطح اسمه lorica.' }, functionLabel: { en: 'Structure: ', ar: 'التركيب: ' },
    source: wp('Pteromonas', 'Pteromonas') } },
  { ids: ['actinophrys-sol-heliozoan'], note: {
    recognize: { en: 'Actinophrys is a genus of heliozoa, amoeboid unicellular organisms with many axopodial filaments that radiate out of their cell.', ar: 'الـ Actinophrys جنس من الـ heliozoa، وهي كائنات أميبية وحيدة الخلية ليها خيوط axopodial كتير بتشع من الخلية.' },
    source: wp('Actinophrys', 'Actinophrys') } },
  { ids: ['sponge-coral-and-sea-cucumber-ossicles-265-12'], note: {
    recognize: { en: 'Spicules are structural elements found in most sponges.', ar: 'الـ spicules عناصر بنائية موجودة في أغلب الإسفنج.' },
    function: { en: 'Sponge spicules are made of calcium carbonate or silica.', ar: 'الـ spicules الإسفنجية مصنوعة من كربونات الكالسيوم أو السيليكا.' }, functionLabel: { en: 'Material: ', ar: 'المادة: ' },
    source: wp('Sponge_spicule', 'Sponge spicule') } },
  { ids: ['sludge-worm-265-31'], note: {
    recognize: { en: 'Tubifex  is a widespread genus of tubificid segmented worms (annelids) that inhabits the sediments of lakes, rivers and occasionally sewer lines.', ar: 'الـ Tubifex جنس منتشر من الديدان المقسّمة (annelids) بيعيش في رواسب البحيرات والأنهار وأحيانًا مجاري الصرف.' },
    source: wp('Tubifex', 'Tubifex') } },
  { ids: ['white-worms-265-30'], note: {
    recognize: { en: 'Most species are small, whitish or transparent worms only a few millimetres long that feed on decaying organic matter and the microorganisms colonizing it, making them important contributors to decomposition and nutrient cycling in soils.', ar: 'أغلب الأنواع ديدان صغيرة بيضاء أو شفافة طولها كام ملّيمتر بس، بتتغذى على المواد العضوية المتحللة والميكروبات اللي عايشة عليها، وده بيخليها مساهم مهم في التحلل ودورة المغذيات في التربة.' },
    source: wp('Enchytraeidae', 'Enchytraeidae') } },
  { ids: ['moth-wing-scales-with-pollen'], note: {
    recognize: { en: 'In lepidopterans (butterflies and moths), scales are plates on the surface of the insect wing, made out of chitin instead of keratin, and provide coloration.', ar: 'في الحرشفيات (الفراشات والعث)، الحراشف صفائح على سطح جناح الحشرة، مصنوعة من الكيتين مش الكيراتين، وبتدي اللون.' },
    source: wp('Scale_(zoology)', 'Scale (zoology)') } },
  { ids: ['mouse-embryos-at-the-4-8-and-16-cell-stage'], note: {
    recognize: { en: 'In embryology, cleavage is the division of cells in the early development of the embryo, following fertilization but before amniogenesis.', ar: 'في علم الأجنة، الانقسام الأخدودي (cleavage) هو انقسام الخلايا في بداية نمو الجنين، بعد الإخصاب وقبل تكوّن الأمنيون.' },
    source: wp('Cleavage_(embryo)', 'Cleavage (embryo)') } },
  { ids: ['zebrafish-embryo'], note: {
    recognize: { en: 'The zebrafish is extensively used as a vertebrate model organism in scientific research, particularly developmental biology, but also gene function, oncology, teratology, and drug development, in particular pre-clinical development, due to its scalability from high numbers of offspring and ease of drug delivery through water into the gills.', ar: 'سمكة الزيبرا تُستخدم على نطاق واسع ككائن نموذجي فقاري في البحث العلمي، خصوصًا في بيولوجيا النمو، وكمان في وظائف الجينات والأورام وتشوهات الأجنة وتطوير الأدوية، بسبب إمكانية التوسع من أعداد كبيرة من النسل وسهولة توصيل الدواء عبر الماء للخياشيم.' },
    source: wp('Zebrafish', 'Zebrafish') } },
  { ids: ['bloodworm'], note: {
    recognize: { en: 'Chironomidae , commonly known as non-biting midges or chironomids , are a family of Nematoceran flies with a global distribution.', ar: 'الـ Chironomidae، المعروفة بالبعوض غير اللاسع أو chironomids، عائلة من ذباب الـ Nematocera منتشرة عالميًا.' },
    source: wp('Chironomidae', 'Chironomidae') } },
  { ids: ['larva-whole-mount'], note: {
    recognize: { en: 'Animals with indirect development such as insects, some arachnids, amphibians, or cnidarians typically have a larval phase of their life cycle.', ar: 'الحيوانات ذات النمو غير المباشر زي الحشرات وبعض العنكبيات والبرمائيات أو اللاسعات عادة بيكون ليها طور يرقي في دورة حياتها.' },
    source: wp('Larva', 'Larva') } },
  { ids: ['common-newt-head-section'], note: {
    recognize: { en: 'A newt is a salamander in the subfamily Pleurodelinae.', ar: 'النيوت (newt) سمندل من تحت العائلة Pleurodelinae.' },
    source: wp('Newt', 'Newt') } },
  { ids: ['stream-water-protists-247-33a'], note: {
    recognize: { en: 'A protist ( PROH-tist) or protoctist is any eukaryotic organism that is not an animal, land plant, or fungus.', ar: 'الـ protist (أو protoctist) هو أي كائن حقيقي النواة مش حيوان ولا نبات أرضي ولا فطر.' },
    source: wp('Protist', 'Protist') } },
  { ids: ['colorectal-cancer-cells-annexin-stain'], note: {
    recognize: { en: 'In flow cytometry, annexin V is commonly used to detect apoptotic cells by its ability to bind to phosphatidylserine, a marker of apoptosis when it is on the outer leaflet of the plasma membrane.', ar: 'في الـ flow cytometry بيُستخدم annexin V عادة لكشف الخلايا المتموتة (apoptotic) بقدرته على الارتباط بالـ phosphatidylserine، وهو علامة على الـ apoptosis لما يكون على الوجه الخارجي لغشاء الخلية.' },
    source: wp('Annexin_A5', 'Annexin A5') } },
  { ids: ['bacterial-colonies-under-the-microscope'], note: {
    recognize: { en: 'For instance, the bacterial colony is a cluster of identical cells (clones).', ar: 'مثلًا، المستعمرة البكتيرية عبارة عن تجمع من خلايا متطابقة (clones).' },
    source: wp('Colony_(biology)', 'Colony (biology)') } },
  { ids: ['cat-fetus-section-247-30a', 'cat-fetus-section-247-31a', 'cat-fetus-section-26-2-03', 'rat-fetus-section-263-24a'], note: {
    recognize: { en: 'Following the embryonic stage, the fetal stage of development takes place. However, in general a fetus is characterized by the presence of all the major body organs, though they will not yet be fully developed and functional, and some may not yet be situated in their final anatomical location.', ar: 'بعد مرحلة الجنين المبكر (embryo) بتيجي مرحلة الجنين (fetus). بشكل عام الجنين بيتميز بوجود كل الأعضاء الرئيسية، لكنها لسه مش مكتملة النمو ولا شغالة بالكامل، وبعضها ممكن ميكونش في مكانه التشريحي النهائي.' },
    source: wp('Fetus', 'Fetus') } },
  { ids: ['endocervical-glands-with-inflammation-h-e'], note: {
    recognize: { en: 'Cervicitis is inflammation of the uterine cervix. Cervicitis may be acute or chronic.', ar: 'التهاب عنق الرحم (cervicitis) هو التهاب في عنق الرحم. ممكن يكون حاد أو مزمن.' },
    source: wp('Cervicitis', 'Cervicitis') } },
  { ids: ['pond-water'], note: {
    recognize: { en: 'Pond life is an umbrella term for all life forms found in ponds. To survive in a pond, any organism needs to be able to tolerate extremes of temperature, including being frozen in ice and surviving complete drying out of the pond.', ar: 'حياة البرك (pond life) مصطلح شامل لكل أشكال الحياة الموجودة في البرك. عشان أي كائن يعيش في بركة لازم يتحمل الحرارة الشديدة، ومنها التجمد في الجليد والجفاف الكامل للبركة.' },
    source: wp('Pond_life', 'Pond life') } },
  { ids: ['filamentous-microalgae-polarised-light-and-dark-field'], note: {
    recognize: { en: 'Freshwater algae include Charophyta such as the filamentous Spirogyra and the grasslike stoneworts. Most algae are plankton carried passively by water, although some macroalgae have holdfasts for anchorage.', ar: 'الطحالب العذبة منها الـ Charophyta زي الـ Spirogyra الخيطي والـ stoneworts اللي شكلها شبه الحشيش. معظم الطحالب بلانكتون بتشيله المية بشكل سلبي، لكن بعض الطحالب الكبيرة ليها holdfasts للتثبيت.' },
    source: wp('Algae', 'Algae') } },
  { ids: ['ciliate-protozoan-cinetochilum-margaritaceum-400x'], note: {
    recognize: { en: 'The ciliates are a group of alveolates characterized by the presence of hair-like organelles called cilia, which are identical in structure to eukaryotic flagella, but are in general shorter and present in much larger numbers, with a different undulating pattern than flagella.', ar: 'الـ ciliates مجموعة من الـ alveolates بتتميز بوجود عُضيّات شبه الشعر اسمها cilia، تركيبها زي أسواط الخلايا حقيقية النواة، لكنها غالبًا أقصر وأكتر بكتير، وحركتها متموجة بشكل مختلف عن الأسواط.' },
    source: wp('Ciliate', 'Ciliate') } },
  { ids: ['squid-embryo-section-toluidine-blue'], note: {
    recognize: { en: 'Like all other cephalopods, squid have a distinct head, bilateral symmetry, and a mantle. They are mainly soft-bodied, like octopuses, but have a small internal skeleton in the form of a rod-like gladius or pen, made of chitin.', ar: 'زي باقي الرأسقدميات (cephalopods) الحبار ليه رأس واضح وتماثل جانبي وmantle. جسمه طري في الأغلب زي الأخطبوط، لكن ليه هيكل داخلي صغير على شكل gladius أو pen شبه العصا من الكيتين. الوصف ده للحبار البالغ كمجموعة، مش لجنين الشريحة.' },
    source: wp('Squid', 'Squid') } },
];
const map: Record<string, AnimalNote> = {};
for (const e of E) for (const id of e.ids) map[id] = e.note;
export const wikiNotes = map;
