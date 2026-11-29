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
];
const map: Record<string, AnimalNote> = {};
for (const e of E) for (const id of e.ids) map[id] = e.note;
export const wikiNotes = map;
