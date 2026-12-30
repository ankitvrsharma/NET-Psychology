/* UGC NET Psychology content data — rewritten Learn + in-depth layer,
   part 3. Merges ranks 251-400 (by mapped PYQ priority: all-time
   count plus twice the last-5-papers count) into LEARN_DEPTH, taking
   hand-written coverage from 250 to 400 of 553 micro-topics. Split
   from learn-depth.js and learn-depth-2.js so each file stays well
   under 1 MB as writing continues toward all 553. Same shape: lesson
   id -> {hook, learn:[[heading,para,...],...],
   depth:[[heading,para,...],...]}. Written for this site from the
   syllabus and the content already derived in the repository. No
   source titles are shown to learners. Load order: after
   learn-depth-2.js. Classic script, under 1 MB. */
var LEARN_DEPTH=LEARN_DEPTH||{};
Object.assign(LEARN_DEPTH,{
"classification-psychopathology":{
hook:"Two clinicians meet the same suffering person. Classification is the shared map that lets them name it the same way — and the map is redrawn whenever the territory is better understood.",
learn:[
["Why classify at all","A classification system groups disorders by shared features so that diagnosis, treatment choice, prognosis and research all speak one language. Without agreed categories, a treatment trial in one hospital could not be compared with another, and a diagnosis would mean whatever each clinician privately meant. The two great systems are the DSM, published by the American Psychiatric Association, and the ICD, the World Health Organization's classification covering all diseases, mental disorders included.","Classification is not explanation. Putting a problem in a category describes its pattern; it does not by itself say what caused it."],
["What DSM-5 changed","DSM-5 appeared in 2013 and broke visibly with its predecessor. The Roman numeral went — DSM-5, not DSM-V — and the multiaxial system was dropped, so diagnosis is no longer spread across five axes. New categories included premenstrual dysphoric disorder, disruptive mood dysregulation disorder and mild neurocognitive disorder. Chapters were reorganised: obsessive-compulsive disorder and post-traumatic stress disorder left the anxiety chapter for chapters of their own, and paraphilic disorders were separated from sexual dysfunctions."],
["Chapter membership is the testable detail","NET loves asking which chapter a disorder lives in. Anchor a few: autism spectrum disorder is neurodevelopmental; Alzheimer's disease falls under neurocognitive disorders; bulimia nervosa is a feeding and eating disorder; encopresis is an elimination disorder. If you can place the odd one out, you have usually answered the question."]],
depth:[
["Categories against dimensions","Both systems are largely categorical — disorder present or absent — yet many conditions shade into normality by degree. DSM-5 kept categories for clinical use while adding dimensional severity ratings in places, a compromise rather than a solution."],
["Why the ICD matters in India","Indian hospitals and official records work with the ICD, while much research and many textbooks follow the DSM. Knowing that both exist, and that their categories mostly but not perfectly align, prevents treating one system's labels as nature itself."]]},
"ethological-approach":{
hook:"A newly hatched gosling follows the first moving thing it sees — even a pair of boots. Ethology starts from such behaviour: built in, released by the right cue, and shaped by evolution.",
learn:[
["Fixed patterns and releasers","The ethological approach treats motivation as evolved, species-specific behaviour. A fixed action pattern is an innate, stereotyped sequence that, once triggered, runs to completion — the greylag goose rolling an egg back to the nest continues the movement even if the egg is removed. The trigger is a sign stimulus or releaser, a simple feature such as the red belly of a stickleback rival, detected by an innate releasing mechanism. Species-specific behaviour is therefore fixed-patterned, instinctive, unlearned and innate — all four adjectives, as NET options like to test."],
["Lorenz, Tinbergen and imprinting","Konrad Lorenz and Niko Tinbergen founded the field. Lorenz showed imprinting: young birds follow and bond to the first suitable moving object during a critical period shortly after hatching, a learning process that is fast, restricted in timing and hard to reverse. Tinbergen's stickleback work demonstrated releasers experimentally — crude models with a red underside provoked attack, realistic models without red did not."],
["Proximate against ultimate","Tinbergen's four questions separate proximate causes — the mechanism and development of a behaviour in this individual — from ultimate causes — its evolutionary function and history. A question asking what a behaviour is for is ultimate; one asking what triggers it now is proximate. Keeping that fork straight answers many ethology items."]],
depth:[
["Supernormal stimuli","If a releaser works by a simple feature, an exaggerated version can work even better: birds prefer oversized artificial eggs to their own. Such supernormal stimuli show the mechanism responds to cues, not to understanding."],
["Ethology in human motivation","Applied cautiously, the approach frames attachment, facial expression and some fears as prepared by evolution. Its weakness is the reverse: calling a human behaviour instinctive can explain nothing unless the releaser and pattern are actually demonstrated."]]},
"factor-interpretation":{
hook:"A factor analysis hands you columns of numbers. Interpretation is where a researcher turns those numbers into a name — and the name is a judgement, not a discovery.",
learn:[
["Reading loadings","A factor loading is the correlation between a variable and a factor. Interpretation proceeds by looking at which variables load highly on each factor and asking what they share. If vocabulary, comprehension and verbal reasoning all load on one factor, naming it verbal ability summarises that pattern. Loadings near zero mean the variable barely belongs to the factor; negative loadings mean it moves against the factor's direction.","A variable's communality is the share of its variance accounted for by all the extracted factors together — what the solution explains of that variable."],
["How many factors to keep","Retention rules guide interpretation before naming begins. The eigenvalue is the variance accounted for by a factor, and the Kaiser criterion retains factors with eigenvalues greater than one — a factor should explain at least as much as a single variable. The scree plot graphs eigenvalues in descending order; factors before the elbow, where the curve flattens, are retained. Neither rule is infallible, which is why researchers compare them."],
["Names are labels","The same loadings can honestly be named differently by different researchers, and a grand name can smuggle in theory the data never tested. That is why loadings must be reported: readers can judge whether the name fits. In NET items, the trap is treating a factor name as a proven entity rather than a summary of correlations."]],
depth:[
["Rotation before interpretation","Factors are usually rotated to simple structure — each variable loading high on one factor and low on others — before naming. Orthogonal rotation keeps factors uncorrelated; oblique rotation allows them to correlate, often more realistic for psychological traits."],
["Reification","Naming a factor intelligence or neuroticism invites treating it as a thing inside people causing the scores. The statistics only show that scores covary; the causal story needs separate evidence."]]},
"instincts":{
hook:"Why does a person flee danger, recoil from filth, or stare at something new? Early motivation theory answered with a list: each behaviour had its own instinct.",
learn:[
["McDougall and James","An instinct, in the classic definition, is complex, unlearned, rigidly patterned behaviour shown throughout a species. William McDougall built a system of instincts, each paired with its emotion: flight with fear, repulsion with disgust, curiosity with wonder, pugnacity with anger. William James likewise gave humans a long list of instincts. The account feels explanatory but often only renames the behaviour — people fight because of a fighting instinct — which is why lists multiplied and the approach fell from favour."],
["Freud's different instinct","Freud used the same word for something else: a drive, a pressure from the body with a source, an impetus or force, an aim and an object through which the aim is achieved. Hunger has a bodily source, builds pressure, aims at satisfaction and takes food as its object. When a question mentions source, impetus, aim and object, it is Freud's drive, not McDougall's instinct list."],
["The match set NET rotates","Owners are the testable detail. Instinct belongs to McDougall and James; drive theory to Hull; homeostasis to Cannon; achievement motivation to McClelland; self-actualisation to Maslow. Tinbergen belongs to ethology, not to instinct lists in this human sense. Learn the pairings as a set, because options shuffle them."]],
depth:[
["Why instinct lists failed","Any behaviour could be given an instinct after the fact, so the theory predicted little and could not be falsified. Modern approaches keep evolved predispositions but demand mechanisms and evidence."],
["Instinct against drive","Instinct theory locates the push in inherited pattern; drive theory locates it in a bodily need state that behaviour reduces. That contrast organises the history of motivation chapters."]]},
"non-parametric-tests":{
hook:"Your data are rankings, your sample is small, and the scores are badly skewed. Non-parametric tests are built for exactly that corner.",
learn:[
["When parametric tests fail","Parametric tests assume a known distribution, usually normality, and work with means and variances on interval or ratio scales. Non-parametric, or distribution-free, tests drop the normality assumption and work instead on ranks, signs or frequencies. That makes them suitable for ordinal data, small samples and skewed distributions where a mean would mislead. They typically test medians, rank distributions or counts rather than means."],
["The test family","Match the design to the test. Mann-Whitney U compares two independent groups on ranks; Wilcoxon signed-rank handles paired differences; Kruskal-Wallis extends the rank logic to several independent groups; the sign test counts only the direction of differences; chi-square works on frequencies in categories. NET items usually describe a design and ask which test fits, so design first, name second."],
["Power and assumptions","The cost is power: when parametric assumptions actually hold, the parametric test detects effects more readily, because ranks discard some information in the raw scores. And non-parametric does not mean assumption-free — independence of observations is still required, and some tests assume similar distribution shapes across groups."]],
depth:[
["Ranks tame outliers","Converting scores to ranks limits the damage one extreme value can do: the largest score becomes simply the top rank, however far it sits from the rest. That robustness is often the real reason for choosing these tests."],
["Choosing honestly","Picking a non-parametric test after a parametric one disappoints, purely to hunt significance, corrupts the error rate. The choice should follow the data's scale and distribution, decided on principle."]]},
"perception-of-form":{
hook:"Edges and patches of light arrive at the eye; objects are what you experience. Perception of form is the machinery that turns contours into things you can name.",
learn:[
["From edges to objects","Form perception begins with feature detection — neurons responding to edges, lines and orientations — then grouping of contours into surfaces, figure-ground segregation, and finally recognition. Border ownership matters: the visual system decides which side of a contour is the object and which is background, and that decision shapes everything after it. Segregation precedes recognition; you cannot identify a form until you have separated it from its ground."],
["Two streams","From visual cortex, information splits. The ventral stream runs into inferior temporal cortex and handles form, colour and identity — the what pathway. The dorsal stream runs toward parietal cortex and handles location, motion and visually guided action — the where or how pathway. NET mixes the pairs deliberately: colour and shape belong ventrally, location and motion dorsally. Damage can dissociate them, leaving a patient able to reach for an object they cannot recognise."],
["Form through touch","Haptic perception achieves form through active touch: exploring fingers integrate shape, texture and size over time. It is slower than vision but genuinely perceptual, and it shows form is not exclusively a visual achievement."]],
depth:[
["Recognition by components and templates","Theories of recognition differ on what is matched: stored templates of whole shapes, or arrangements of simple volumetric parts. Viewpoint effects — recognition slowing at unusual angles — test how abstract the stored form really is."],
["Agnosia as evidence","Visual form agnosia, where copying shapes fails while basic vision survives, shows form perception is a distinct stage that can break separately from sensation and from naming."]]},
"role-of-concepts":{
hook:"You meet a dog you have never seen and instantly know it barks, bites and should not be fed chocolate. Concepts are what make that free knowledge possible.",
learn:[
["Concepts as elements of thought","Thinking is commonly analysed into three elements: concepts, propositions and images. A concept is a mental category grouping things by shared features — dog, justice, triangle. Propositions relate concepts into claims that can be true or false, and images represent things spatially. Intelligence is not an element in this list; it is a capacity, not a building block, and NET uses it as the odd option."],
["Economy and inference","Concepts give economy of cognition: once formed, a concept lets you identify new instances without relearning each one from scratch, and compresses endless variety into manageable categories. Membership also licenses inference — classifying something as a bird lets you predict feathers and eggs before checking. That predictive reach is why concepts matter for reasoning, and why a wrong concept misleads efficiently too."],
["Concepts in networks","Concepts connect into schemas, organised knowledge structures that guide interpretation and memory. In reasoning, concepts supply the terms that propositions combine; a syllogism fails or succeeds on how its concepts nest inside one another."]],
depth:[
["Prototype against defining features","Classical theory defined concepts by necessary features, but family-resemblance and prototype views note that members vary in typicality — a robin is a better bird than a penguin. Graded membership is a favourite NET distinction."],
["Concepts and language","Words stabilise concepts and let them be shared and taught, but pre-verbal infants and animals categorise too, so concepts are not simply words in the head."]]},
"social-perception":{
hook:"Within seconds of meeting someone you have a whole impression — warm or cold, competent or not — built from fragments. Social perception studies how those fragments get assembled, and distorted.",
learn:[
["Impression formation","Solomon Asch showed impressions are not simple sums of traits. Central traits, such as warm versus cold, reorganise the meaning of everything else on the list, while peripheral traits barely move the impression. Primacy matters too: information arriving first anchors interpretation of what follows, so the same traits in different order yield different people. Implicit personality theories — our private assumptions about which traits go together — fill the gaps."],
["Halo and homogeneity","The halo effect lets one favourable trait colour the whole rating: the attractive or likeable person is judged smarter and kinder as well. Outgroup homogeneity is the group-level cousin — outgroup members seem more similar to each other than ingroup members are: they are all alike, we are individuals. Both are shortcuts that save effort and cost accuracy."],
["Referencing and self-concepts","Social referencing is infants checking a caregiver's expression to interpret an uncertain event — perception of others guiding perception of the world. This area also matches self-schema (organised self-knowledge), self-esteem (self-evaluation) and self-efficacy (belief in capability) against one another; keep the three definitions separate."]],
depth:[
["Thin slices","Judgements from seconds of behaviour can be surprisingly accurate for some traits and badly biased for others. Speed is not itself the error; the cue being used decides."],
["Impressions and memory","Once formed, an impression filters later recall: consistent details are remembered, inconsistent ones explained away. First impressions persist partly because memory protects them."]]},
"zimbardo-prison-experiment":{
hook:"Ordinary students, randomly assigned to be guards or prisoners in a basement mock prison, became abusive or broken within days. The study was stopped on day six of a planned two weeks.",
learn:[
["The study","In 1971 Philip Zimbardo randomly assigned screened, psychologically healthy students as guards or prisoners in a simulated prison at Stanford. Prisoners were arrested, numbered and uniformed; guards wore uniforms and mirrored sunglasses. Guards grew increasingly abusive and humiliating, prisoners distressed and submissive, and the experiment was terminated early, on day six. Because assignment was random, prior personality cannot explain the split — the roles and situation did the work."],
["Mechanisms","Two processes fuelled escalation. Deindividuation — anonymity inside a uniform and group — loosened normal restraints on guards. Dehumanisation — prisoners as numbers rather than names — made cruelty easier to deliver. Power itself was asymmetric and unaccountable, a situational recipe rather than a collection of sadistic individuals."],
["Criticism and legacy","Later criticism is serious: demand characteristics may have told guards how to perform, Zimbardo's dual role as superintendent blurred researcher and participant, and archival accounts dispute how spontaneous the abuse was. The study remains famous as a demonstration claimed for situational power, but NET may test the critique as readily as the conclusion."]],
depth:[
["Roles against dispositions","The experiment is taught beside Milgram's obedience work as situationist evidence. Modern readings give more weight to identification with a group and its norms than to roles acting automatically."],
["Ethics legacy","The distress caused, and the failure to stop sooner, helped tighten ethical oversight of psychological research, especially the duty to protect participants from harm."]]},
"disability":{
hook:"A wheelchair user who cannot enter a building: is the disability in the body, or in the steps? Modern frameworks answer — both, interacting.",
learn:[
["Three levels distinguished","The classic triad separates impairment, a loss or abnormality of body structure or function; disability, the resulting restriction in performing activities; and handicap, the social disadvantage that follows. NET tests the boundaries: handicap is social disadvantage, not the impairment itself, and impairment is at body level while activity limitation is at person level."],
["ICF and barriers","The International Classification of Functioning reframes the picture: body functions, activities and participation interact with environmental and personal factors. On this view much disadvantage is located in environments — inaccessible buildings, inflexible work, stigmatising attitudes — not in bodies alone. Remove the barrier and the same impairment disables far less."],
["RPwD Act 2016","India's Rights of Persons with Disabilities Act, 2016 lists 21 categories of disability, expanded well beyond the earlier seven, and grounds entitlements in rights rather than charity. The number 21 and the year 2016 are the factual anchors NET checks."]],
depth:[
["Medical against social model","The medical model locates the problem in the individual to be treated; the social model locates it in barriers to be removed. Current practice blends them, treating the person and redesigning the environment."],
["Participation as the outcome","Rehabilitation increasingly measures success by participation — education, work, community life — rather than by impairment scores alone."]]},
"effect-size":{
hook:"A result can be statistically significant and practically trivial. Effect size exists to stop those two judgements being confused.",
learn:[
["Magnitude independent of n","Significance answers whether an effect is plausibly chance; effect size answers how big it is, in standardised units that do not grow merely because the sample grew. With a huge sample, a negligible difference becomes significant; effect size exposes that. Cohen's d standardises a mean difference by dividing by the pooled standard deviation, so d expresses separation in SD units."],
["Which measure where","For two groups, the keyed family is Cohen's d, the point-biserial correlation and eta squared, the proportion of variance accounted for. Correlation r is itself an effect size for relationships. Partial eta squared, which removes other factors' variance from the denominator, was the excluded option in the mapped item — note the distinction, because eta squared and partial eta squared are easily swapped in options."],
["Reading responsibly","Benchmarks such as small, medium and large are conventions, not laws; a small effect on mortality matters more than a large effect on a trivial outcome. Report effect size with its confidence interval and judge importance in context."]],
depth:[
["Power and planning","Effect size drives power analysis: smaller expected effects need larger samples to detect. Estimating it from prior work is therefore a design step, not an afterthought."],
["Meta-analysis","Effect sizes are the currency of meta-analysis, letting results from different studies and scales be combined into one estimate."]]},
"facial-feedback-theory":{
hook:"Hold a pen between your teeth and cartoons seem funnier; hold it with your lips and they do not. The face, it seems, talks back to the feeling.",
learn:[
["Expression as input","The facial feedback hypothesis holds that facial expression feeds back to influence emotional experience: arranging the face into a smile can lighten mood, a frown darken it. In the classic pen study, participants holding a pen with their teeth — forcing a smile-like configuration without knowing it — rated cartoons funnier than those holding it with their lips, which prevented smiling. Feedback modulates emotion; it does not create a full emotion from nothing."],
["Sequence NET keys","The hypothesis supports James-Lange theory, where bodily change contributes to feeling rather than merely following it. The keyed sequence runs stimulus, arousal, expression, interpretation, emotion — expression arrives before the felt emotion is settled, which is exactly the feedback claim. If an option puts emotion first and expression as pure output, that is the rival view."],
["Ekman and the genuine smile","Paul Ekman's work on facial expression distinguishes the Duchenne smile, involving muscles around the eyes, from a merely social smile of the mouth alone. Feedback effects are subtle and later replications have been mixed, so the honest claim is modulation, not manufacture."]],
depth:[
["Body feedback beyond the face","Posture, breathing and voice have all been tested for feedback effects. The general lesson is that emotion is partly read off the body, as James proposed."],
["Botox and empathy","Studies of facial paralysis and cosmetic muscle blocking report small changes in emotion recognition and experience, consistent with feedback playing a supporting role."]]},
"family-therapy":{
hook:"A child is brought for treatment as the problem. Family therapy asks what job the child's symptom does for the whole household — and treats the pattern, not one member.",
learn:[
["System as client","Family therapy treats the system as the client: communication patterns, boundaries, alliances and the identified patient who carries the family's symptom. Change the pattern and the symptom loses its job. Concepts to anchor: Bateson's double bind, contradictory messages at different levels; Lidz's marital skew and schism; Bowen's family as an emotional system; Wynne's pseudo-mutuality, a surface harmony hiding distance."],
["Satir's communication stances","Virginia Satir described communication stances under stress. The placater agrees and apologises, putting others first; the blamer accuses; the super-reasonable hides in logic and data; the irrelevant distracts. Congruent communication — words, feelings and context aligned, flexible and direct — is the healthy alternative NET keys. Placating is others-first, congruent is balanced; do not swap them."],
["Working with the system","Techniques include joining the family, reframing the symptom positively, restructuring boundaries between subsystems, and prescribing tasks between sessions. The therapist watches interaction live rather than relying on one member's report."]],
depth:[
["Circular causality","Systems thinking replaces linear blame — who caused it — with circular patterns in which each person's behaviour maintains the other's. Interventions target the loop."],
["Evidence and scope","Family approaches have strong support for adolescent problems such as conduct difficulties and eating disorders, where the maintaining pattern plainly sits at home."]]},
"instrumental-learning-phenomena":{
hook:"A rat presses a lever for food; a person studies for marks. Instrumental learning is behaviour controlled by its consequences — and its odd phenomena reveal motivation inside the machinery.",
learn:[
["The effector question","Instrumental responses are executed through skeletal muscle and are voluntary — lever pressing, maze running, studying. That distinguishes them from classical conditioning's glandular and smooth-muscle responses such as salivation. NET asks this directly: instrumental learning phenomena concern skeletal, voluntary behaviour shaped by consequences."],
["Fear and frustration as drives","Neal Miller showed fear can become an acquired drive: an animal learns a new response to escape a place where it was shocked, motivated by fear itself and reinforced by fear reduction. Amsel's frustration effect shows that unexpected non-reward energises responding — animals run faster after frustration than after reward — suggesting frustration is a motivating state, not merely disappointment."],
["Contrast effects","Reward contrast shows value is relative: Crespi found rats shifted from large to small reward ran slower than rats that had always received small reward. History of reinforcement changes present performance, a fact simple drive accounts struggle to hold. Match anchors nearby: Lewin's life space and Heider's balance theory rotate as distractors."]],
depth:[
["Partial reinforcement extinction effect","Behaviour reinforced only sometimes persists longer in extinction than behaviour reinforced every time — unpredictability builds resistance, with obvious parallels in gambling."],
["Learned helplessness","Exposure to uncontrollable outcomes can suppress later instrumental responding altogether, showing expectancy, not just contingency, governs performance."]]},
"means-end-analysis":{
hook:"You cannot reach the goal in one move, so you find the biggest gap between where you are and where you want to be — and close that first.",
learn:[
["Difference reduction","Means-ends analysis compares the current state with the goal state, identifies the largest difference, and selects an operator that reduces it. If no operator applies directly, it sets a subgoal: achieve the condition that would let the operator work. Breaking the problem into smaller sub-problems, each closer to the goal, is its defining move. Planning a journey by first getting to the station, then the airport, is everyday means-ends analysis."],
["GPS and problem spaces","Newell and Simon built the idea into the General Problem Solver, working in a problem space of states connected by operators. Means-ends analysis is a heuristic — a rule of thumb that usually helps without guaranteeing success — and it explains both human problem solving and its characteristic errors when the obvious difference-reducing move leads away from the solution."],
["Direction separates neighbours","Working backward starts at the goal and reasons toward the start; hill climbing always moves to whatever looks closer, even into a dead end. Means-ends analysis is forward from the difference, with subgoals — that combination is the discriminator in options."]],
depth:[
["Tower of Hanoi","The classic test problem: moving discs requires temporarily increasing the difference by moving a disc away from its goal peg, which pure difference reduction resists. Subgoaling solves it."],
["Expertise","Experts chunk problems into meaningful subgoals faster, so their means-ends search is shorter — much of expertise is better subgoal selection."]]},
"mindfulness":{
hook:"Attention wanders; you notice, without scolding yourself, and return. That small cycle — notice, accept, return — is the whole practice.",
learn:[
["Attitudes of practice","Mindfulness is present-moment attention with acceptance and non-judgement. Jon Kabat-Zinn brought it into stress management through mindfulness-based stress reduction, MBSR. Its attitudes include patience, trust, acceptance, beginner's mind, non-striving and letting go. Judging and attachment are not attributes — they are what practice loosens — and NET builds options from exactly that contrast."],
["Mechanism: decentering","Practice improves focus and emotional regulation largely through decentering: seeing thoughts as mental events passing through awareness, not as facts or commands. A worried thought noticed as a thought grips less than one believed outright. Attention training and reduced reactivity work together."],
["MBSR and evidence","MBSR is a structured group programme of meditation, body scan and gentle yoga, originally for chronic pain and stress. Evidence supports modest benefits for anxiety, depression relapse prevention in its cognitive-therapy variant, and stress — helpful, not miraculous."]],
depth:[
["Mindfulness against relaxation","Relaxation aims to change state; mindfulness aims to change relationship to state, whatever it is. Calm may follow, but chasing it directly is striving, which the practice suspends."],
["Cautions","For some people, sustained inward attention can surface distress; trauma-sensitive teaching and proper instruction matter, especially in clinical use."]]},
"point-biserial-correlation":{
hook:"One variable is a score, the other is simply which group you are in. Point-biserial correlation is built for that pairing.",
learn:[
["The defining pairing","Point-biserial correlation measures association between a continuous variable and a true dichotomy — treatment against control, male against female in older datasets, pass group against fail group where membership is genuinely categorical. The word point signals that one variable takes only two values. If both variables are dichotomies, you are in phi coefficient territory instead."],
["Pearson in disguise","Algebraically, point-biserial r is Pearson's correlation computed with the dichotomy coded 0 and 1. Its significance test is equivalent to the independent-groups t-test, and it doubles as an effect size for a group difference, convertible to Cohen's d. That equivalence is a favourite NET check: same data, same verdict."],
["True against artificial dichotomy","If the dichotomy is artificial — a continuous variable chopped at the median, say high and low scorers — the appropriate coefficient is the biserial correlation, which estimates the underlying continuous relationship. Tetrachoric handles two artificially dichotomised variables. True dichotomy, point-biserial; artificial, biserial: that fork answers most items."]],
depth:[
["Unequal groups","The maximum attainable point-biserial value shrinks when group sizes are very unequal, so comparing its size across studies needs care."],
["Coding direction","Swapping 0 and 1 flips the sign but not the magnitude; interpretation must state which group was coded higher."]]},
"thematic-apperception-test":{
hook:"Show someone an ambiguous picture and ask for a story. What they invent — the hero's wants, the obstacles, the ending — is the test.",
learn:[
["Need and press","The Thematic Apperception Test, developed by Henry Murray and Christiana Morgan in 1935, rests on Murray's need-press theory: personality is organised by needs, such as achievement, affiliation and power, interacting with environmental presses that help or hinder them. Stories told to the pictures are read for the hero's needs and the presses the hero faces."],
["How the test works","The respondent sees ambiguous pictures and tells a story for each: what led up to the scene, what is happening now, what the characters feel and think, and how it ends. It is projective storytelling, not picture completion — the Kent-Rosanoff test, a word-association task, is a distractor. David McClelland adapted TAT stories to measure need for achievement, scoring achievement imagery in the tales."],
["Standing and criticism","Scoring is interpretive and reliability has been questioned, so the TAT is used cautiously, often qualitatively. Its historical importance — needs assessment, achievement motivation research — exceeds its modern psychometric standing, and NET tests both facts."]],
depth:[
["Projective hypothesis","Projective tests assume ambiguous stimuli let inner motives shape responses. The assumption is plausible; demonstrating consistent scoring is the hard part."],
["Picture selection","Different cards pull different themes — authority, loss, ambition — so which cards are administered shapes what can be inferred."]]},
"anova":{
hook:"Three teaching methods, three mean scores. ANOVA asks whether those means differ by more than the noise inside each group would produce on its own.",
learn:[
["Partitioning variance","Analysis of variance tests mean differences across groups by comparing between-group variance with within-group, or error, variance: F equals MS-between divided by MS-within. Despite the name it tests means; variance is the tool. Total variability is partitioned into the part explained by group membership and the part left over. A large F means group means spread out far relative to the scatter within groups."],
["Why not many t-tests","Running pairwise t-tests instead inflates Type I error — each test risks a false positive, and the risks accumulate. ANOVA holds the overall error rate in one omnibus test. Assumptions are independence of observations, roughly normal distributions and equal variances across groups, though the test tolerates moderate violations with balanced samples."],
["After a significant F","A significant F says some means differ, not which ones. Post-hoc comparisons then locate the differences while controlling error. Reporting should include effect size, such as eta squared, alongside F."]],
depth:[
["Factorial extensions","Two-way ANOVA tests two factors and, crucially, their interaction — whether one factor's effect depends on the other's level, often the real finding."],
["ANCOVA","Adding a covariate adjusts group means for a measured nuisance variable, sharpening the comparison when randomisation alone leaves imbalance."]]},
"behaviour-modification":{
hook:"Do not ask only why the behaviour happens. Ask what follows it, what precedes it — and change those, and the behaviour changes.",
learn:[
["Functional analysis first","Behaviour modification deliberately applies conditioning principles to change behaviour. It begins with functional analysis: identifying antecedents that set the occasion and consequences that maintain the behaviour. It targets observable behaviour and its contingencies, not insight into hidden causes — that contrast with psychodynamic approaches is the standard NET discriminator."],
["Core techniques","Contingency management rearranges consequences; shaping reinforces successive approximations to build complex skills stepwise; token economies award tokens exchangeable for backup reinforcers; modelling and differential reinforcement — reinforcing the desired alternative while withholding reinforcement from the problem behaviour — complete the core kit. Stimulus control changes the cues that trigger behaviour."],
["ABA, evaluation, ethics","Applied behaviour analysis breaks skills into smallest steps, reinforces each and measures change continuously, adjusting when data say so. Because techniques control behaviour, ethics matter: goals should serve the client, aversive methods need strong justification, and consent and dignity constrain practice."]],
depth:[
["Extinction bursts","When reinforcement stops, behaviour often spikes before it falls. Warning carers about the burst prevents them giving in at exactly the wrong moment and strengthening the behaviour."],
["Generalisation","Change in the clinic must transfer to home and school; programming varied settings and natural reinforcers helps behaviour survive outside treatment."]]}
,
"curiosity":{
hook:"A monkey works a latch for hours with no food at stake, just to look out of the box. Curiosity is a motive in its own right, not a servant of hunger.",
learn:[
["Two curiosities, one motive","Perceptual curiosity is aroused by novel, complex or surprising stimuli and drives looking and exploring. Epistemic curiosity is the drive to know — the itch of an information gap, relieved by finding out. Both push toward reducing uncertainty, but perceptual curiosity feeds on stimulation while epistemic curiosity feeds on knowledge. Underneath sits White's effectance motivation: the urge to master and have an effect on the environment, visible in play and exploration long before any reward."],
["Harlow and effectance","Harry Harlow gave decisive experimental evidence that exploration and curiosity are motivational concepts: monkeys solved mechanical puzzles persistently without food reward, and introducing food actually disrupted the performance. If exploration were merely a route to primary rewards, that result makes no sense. NET anchors Harlow to this proof."],
["Arousal course and outcomes","Curiosity first raises arousal — the gap is uncomfortable — then knowledge reduces uncertainty and arousal falls. That course is opposite in direction to hunger or thirst, where a deficit state drives behaviour toward restoration from the start. Curiosity begins in stimulation and ends in understanding."]],
depth:[
["Information gap theory","Loewenstein proposed curiosity ignites when attention fixes on a specific missing piece of knowledge; the gap feels like deprivation, which is why cliffhangers work."],
["Curiosity and learning","Moderate novelty and complexity attract exploration; total familiarity bores and total chaos overwhelms. Teaching that opens a gap before filling it uses curiosity as an engine."]]},
"decision-making-models":{
hook:"Choose the best, choose good enough, or keep pouring money into a failing project because you already have. Decision models sort these three logics.",
learn:[
["Rational model and its limits","Normative models describe how decisions should be made: list options, weigh outcomes by probability and value, and maximise expected utility. They are benchmarks, not descriptions — real decision makers lack complete information, unlimited time and consistent preferences, and their choices show systematic departures such as loss aversion."],
["Bounded rationality and satisficing","Herbert Simon's descriptive account starts from bounded rationality: cognitive limits and search costs make optimising impossible, so people satisfice — search until an option meets an aspiration level, then stop. Satisficing is rational under search costs, not laziness. Heuristic strategies include lexicographic choice, deciding on the single most important attribute, and elimination-by-aspects, discarding options that fail successive criteria."],
["Escalation and stage models","Escalation of commitment is continuing to invest in a failing course because of what has already been spent. The mapped sequence runs loss, self-justification, external strengthening, then continued investment — know the order. Stage or process models instead trace decisions through phases such as recognising the problem, generating alternatives, choosing and reviewing."]],
depth:[
["Prospect theory","Kahneman and Tversky showed choices are framed relative to a reference point, losses loom larger than gains, and probabilities are weighted non-linearly — the descriptive challenge to expected utility."],
["Group decisions","Groups can pool information or suppress it through conformity; structured techniques such as nominal groups protect independent judgement before discussion."]]},
"digital-learning":{
hook:"A child programmes a turtle to draw, and learns geometry by teaching the machine. Digital learning is at its best when the learner builds, not just receives.",
learn:[
["Learning systems: Logo, Squeak, Boxer","Constructionist learning systems were designed for learners to build and explore: Logo, with its turtle graphics; Squeak; and Boxer. In the mapped set, Python is not a designed learning environment — it is a general programming language, which is why it is the odd option. The constructionist idea, from Papert, is that making a public artefact teaches more deeply than consuming content."],
["Digital divide and Gen-D","The digital divide is not only access to devices; it includes skills and quality of usage. The Gen-D factor reverses the usual power hierarchy: younger generations, fluent in digital tools, teach elders — who teaches whom flips. Generational divides therefore cut both ways, advantage and dependence."],
["Internet addiction cycle","Problematic internet use follows a cycle of craving, use, relief and relapse when regulation fails, paralleling other behavioural addictions. Digital learning design must reckon with dependence as well as access: the same device that teaches also captures attention."]],
depth:[
["Multimedia principles","Well-designed digital material respects working-memory limits: signalling, segmenting and pairing words with relevant graphics help; decorative extras hurt."],
["Self-regulated online learning","Without a classroom's structure, learners must plan, monitor and persist themselves; completion rates expose how hard that is."]]},
"discrimination":{
hook:"Prejudice is what is felt about a group; discrimination is what is done to its members. Keeping attitude and behaviour apart is the first step.",
learn:[
["Attitude, behaviour, system","Discrimination is behaviour that disadvantages people because of group membership — in hiring, housing, service or law. It is distinct from prejudice, the negative attitude, and from stereotypes, the beliefs. The three travel together often, but each can occur without the others: a person may discriminate under institutional rules while privately unprejudiced, which is why systems matter as well as hearts."],
["Old-fashioned and modern forms","Old-fashioned racism openly endorsed superiority beliefs, segregation and formal discrimination. Modern or symbolic forms deny that discrimination still exists, resent policies meant to remedy it, and express bias indirectly — aversive racists, who see themselves as egalitarian, discriminate when a non-racial excuse is available. Tokenism places a lone distinctive member in a group, making that person hyper-visible and vulnerable to stereotyping pressure."],
["Double standards and measurement","Double standards judge the same behaviour differently by group — as when adult female behaviour was depicted as less healthy than identical male behaviour in classic clinical judgements. Audit studies measure discrimination directly: matched applications differing only in a name or signal reveal acts, not attitudes."]],
depth:[
["Institutional discrimination","Rules neutral on their face can systematically disadvantage a group through accumulated history; intent is not required for discriminatory outcomes."],
["Costs to targets","Chronic discrimination acts as a stressor, with documented effects on health, achievement and trust — the target pays even when each act is small."]]},
"extinction-spontaneous-recovery":{
hook:"Ring the bell without food and the salivation fades — then, after a rest, it returns on its own. Extinction did not erase the learning; it buried it.",
learn:[
["Extinction procedure and course","In classical conditioning, extinction presents the conditioned stimulus without the unconditioned stimulus until the conditioned response diminishes. It is gradual, and behaviour reinforced intermittently — partial reinforcement — extinguishes more slowly than behaviour reinforced every time. Exposure therapy for phobias is applied extinction: safe, repeated contact with the feared stimulus until fear declines."],
["Recovery phenomena","After a rest interval, spontaneous recovery brings the extinguished response back, weaker than before. Renewal returns it when context changes; reinstatement returns it after a reminder presentation of the unconditioned stimulus alone. Each phenomenon is evidence against erasure: if the original association were deleted, none of these returns could happen."],
["Mechanism","Extinction is new inhibitory learning — the stimulus now also predicts no outcome — layered over the intact original association. Which memory wins depends on time, context and reminders. That is why fears treated successfully can reappear in a new place, and why therapy varies contexts."]],
depth:[
["Inhibition and the brain","Extinction involves prefrontal inhibition of fear circuits rather than destruction of the fear memory, matching the behavioural evidence."],
["Relapse prevention","Spacing exposure, varying contexts and occasional reminder sessions all strengthen the inhibitory learning against recovery."]]},
"figure-ground":{
hook:"Look at Rubin's vase: faces or vase, never both at once. Perception must first decide what is object and what is background — and the decision can flip.",
learn:[
["Segregation as first organisation","Figure-ground perception segregates a scene into a figure — object-like, in front, owning the contour — and ground, shapeless background extending behind. The contour belongs to the figure; the ground has no shape of its own at that border. This segregation precedes recognition: you cannot identify an object until it stands out from its surround. It is perceptual organisation, not one of the Gestalt grouping laws such as proximity or similarity."],
["Reversal and determinants","Rubin's vase shows assignment is active: the same lines support two organisations, and perception alternates rather than settling into both. Features favouring figure status include smaller area, completeness or convexity, symmetry, brightness and being in the lower part of the field. Exposure time does not determine figure status — a NET distractor to reject."],
["Development and disorders","Infants segregate figure from ground early, and the ability underpins object perception throughout life. Failures appear in some neurological conditions where objects melt into backgrounds, showing segregation is a real processing stage, not a metaphor."]],
depth:[
["Border ownership neurons","Cells in visual cortex respond to an edge differently depending on which side is figure — the brain explicitly computes ownership, as the theory requires."],
["Camouflage","Camouflage works by defeating segregation: breaking contours and matching background texture so the figure never separates."]]},
"generalisation-discrimination":{
hook:"Little Albert learned to fear a white rat — and then feared rabbits, fur coats and a Santa mask. Conditioning spreads; discrimination training teaches it where to stop.",
learn:[
["Generalisation gradients","Generalisation is responding to stimuli similar to the conditioned stimulus, graded by similarity: the closer the resemblance, the stronger the conditioned response, tracing a generalisation gradient. Watson and Rayner's Little Albert showed emotional generalisation, fear spreading from a rat to furry objects. Generalisation is adaptive — dangers rarely repeat identically — but unchecked it becomes phobic spread."],
["Discrimination training","Discrimination is learning to respond to one stimulus and not its neighbours, trained by pairing CS+ with the unconditioned stimulus and CS- without it. The organism learns both what predicts the outcome and what predicts its absence. Generalisation spreads, discrimination narrows; the pair of processes balances breadth against precision."],
["Peak shift and theory","After discrimination training, responding often peaks not at CS+ itself but at a stimulus shifted away from CS- — peak shift. It shows discrimination reshapes the gradient rather than merely sharpening it, a result theories of conditioning must explain."]],
depth:[
["Semantic generalisation","Humans generalise along meaning as well as physical similarity: words related in sense can elicit conditioned responses, showing cognition inside conditioning."],
["Clinical balance","Anxiety treatment narrows over-generalised fear through discrimination learning — this lift is safe, that memory is past — restoring precision."]]},
"integral-yoga":{
hook:"Most paths develop one faculty — body, mind or spirit. Aurobindo's Integral Yoga refuses the choice: transform the whole being, or the work is unfinished.",
learn:[
["What integral means","Sri Aurobindo's Integral Yoga aims at transformation of the whole person — physical, vital, mental, psychic and spiritual — not one faculty at the expense of others. Integral means synthesis rather than a single technique: elements of karma, bhakti and jnana yoga are combined and exceeded. Where classical paths often seek liberation out of life, Integral Yoga seeks self-perfection and transformation of life itself."],
["Parts of being and the psychic being","The person comprises the physical being, the vital being of desire and energy, and the mental being, with the psychic being — the evolving soul-centre — behind them. The psychic being integrates the person; awakening it to the front is central to the practice, so that body, life and mind are reorganised around it rather than pulling apart."],
["Goal: supramental transformation","The goal is supramental consciousness descending to transform nature, not merely individual release. Development is therefore evolutionary and collective in scope, a distinctive claim that separates Aurobindo from purely liberation-oriented systems in NET comparisons."]],
depth:[
["Descent as well as ascent","The practice pairs aspiration upward with a descent of higher consciousness into the lower parts of being — transformation, not escape, is the signature."],
["Psychological reading","Read psychologically, the system is a developmental model of integration: no part of personality is amputated, each is educated and unified."]]},
"learning-in-perception":{
hook:"Wear inverting goggles and the world flips — until, after days of moving about, it rights itself. Perception learns, and active movement is its teacher.",
learn:[
["Perceptual learning","Past experience calibrates perception. Perceptual learning sharpens discrimination with practice: radiologists see tumours novices miss, wine tasters separate flavours others merge. The improvement is often specific to the trained stimulus and task, suggesting early sensory processing itself is retuned, not just judgement."],
["Inverted vision adaptation","Stratton, and later Kohler with inverting goggles, showed adaptation to a flipped visual world requires active movement. Passive exposure does not adapt inverted vision; reaching, walking and turning recalibrate the mapping between vision and action until behaviour normalises and the world looks upright again. Remove the goggles and a brief after-effect proves real recalibration occurred."],
["Learned assumptions and illusions","Ames illusions exploit learned assumptions that rooms are rectangular and people constant in size — assumptions usually true, so perception bets on them. The carpentered-world hypothesis links rectangular environments to Muller-Lyer susceptibility: people raised among straight edges and corners read the fins as depth cues. Culture and carpentry tune seeing."]],
depth:[
["Critical periods","Early visual experience has outsized effects; deprivation in sensitive periods leaves lasting deficits that later learning only partly repairs."],
["Expertise and the eye","Chess masters and birdwatchers literally sample scenes differently, fixating informative features novices ignore — learning guides looking itself."]]},
"mixed-methods":{
hook:"Numbers tell you how much; stories tell you why. Mixed methods research refuses to choose, and designs studies where each strand covers the other's blind spots.",
learn:[
["Why mix","Mixed methods deliberately combines quantitative and qualitative strands in one study. Quantitative work measures extent and tests relationships; qualitative work uncovers meaning, process and context. Mixing is justified when neither alone answers the question — for instance, a survey shows dropout rates while interviews reveal the reasons behind them."],
["Three core designs","Designs are named by order and timing. Convergent designs run both strands in parallel and compare results. Explanatory sequential designs run quantitative first, then qualitative to explain the numbers. Exploratory sequential designs run qualitative first, then quantitative to test or generalise what was found. Order defines the design type — NET items describe a sequence and ask its name."],
["Integration, the defining act","Integration — where strands actually meet, in sampling, analysis or interpretation — is what makes a study mixed rather than two separate studies stapled together. Meta-inferences draw on both strands together. Each strand keeps its own rigour standards; mixing does not excuse weakness in either."]],
depth:[
["Triangulation","Converging evidence from independent methods strengthens confidence; divergence is also informative, pointing to where understanding is incomplete."],
["Pragmatism","The usual philosophical home is pragmatism: choose methods by the question, not by allegiance to a paradigm."]]},
"narrative-research":{
hook:"Ask a retired teacher for her life story and you get plot, turning points and meaning — data that vanish if you chop the account into codes.",
learn:[
["Story as data and form","Narrative research studies lives through the stories people tell, preserving sequence, plot and meaning over time. Events stay in the teller's order rather than fragmented into categories; chronology is the data. The method suits questions of identity and life transitions — how a person understands who they have become."],
["Data and analysis","Data are life stories, biographical interviews, diaries and documents. Analysis may be thematic, asking what is told; structural, asking how the story is built; or dialogic, asking for whom it is told and in what context. Thematic equals what, structural equals how, dialogic equals for whom — a compact NET mapping. Samples are small and depth is the point."],
["Quality and ethics","Quality rests on coherence, plausibility and transparency about the researcher's role in co-constructing the story. Ethics are acute: a life story identifies its teller, so anonymity and ownership of the account need explicit negotiation."]],
depth:[
["Retelling and restorying","Researchers may restory accounts into a chronological narrative with the participant, checking that the retelling honours the original meaning."],
["Against fragmentation","Where thematic analysis cuts across cases, narrative analysis keeps each case whole — the contrast defines the method's contribution."]]},
"parametric-tests":{
hook:"Assume the scores are roughly normal and the groups equally variable, and statistics rewards you with sharper tests. Parametric tests trade assumptions for power.",
learn:[
["What parametric means","Parametric tests estimate population parameters such as the mean and standard deviation, and assume the data follow a known distribution, usually normal. The family includes t-tests, ANOVA, Pearson correlation and regression. Parametric refers to distribution assumptions, not merely to having parameters — every test has those. Data should be interval or ratio scale for means to be meaningful."],
["Assumption set","Group comparisons add homogeneity of variance: populations being compared should spread equally. Independence of observations underlies everything. Moderate violations are tolerated, especially with large balanced samples where the central limit theorem helps, but severe skew, tiny samples or ordinal data point toward non-parametric alternatives."],
["Power advantage and choice","When assumptions hold, parametric tests are more powerful than non-parametric equivalents because they use the full information in the scores rather than ranks. The choice is therefore principled: check scale and distribution, then take the power if the data earn it."]],
depth:[
["Robustness","The t-test and ANOVA are fairly robust to non-normality but sensitive to unequal variances with unequal group sizes — the combination to avoid."],
["Transformations","Skewed data can sometimes be transformed, for example by logarithms, to meet assumptions while keeping parametric power."]]},
"perception":{
hook:"Light strikes the retina as a flat, ambiguous pattern. Perception is the organisation that turns it into objects at distances, stable in size and colour.",
learn:[
["The Gestalt claim","Sensation registers raw energy; perception organises it into meaningful objects. Gestalt psychologists showed the whole differs from the sum of parts: grouping principles such as proximity, similarity, continuity and closure bind elements into wholes, and figure-ground segregation is the first act — deciding what is object and what is background. Organisation is built into the visual system, not learned piece by piece."],
["Seeing depth with two eyes — and one","Binocular cues use both eyes: retinal disparity, the slight difference between the two retinal images, and convergence of the eyes, both strongest at close range. Monocular cues work with one eye — linear perspective, texture gradient, interposition, relative size and motion parallax. Two flat images become one three-dimensional world through these cues combined."],
["Constancy and illusion","Perceptual constancies keep size, shape, colour and brightness stable as viewing conditions change, recovering the distal object from a shifting proximal image. Illusions are the same machinery caught out — systematic misreadings that reveal the rules perception normally uses."]],
depth:[
["Bottom-up and top-down","Data-driven processing meets knowledge-driven expectation; context and set can flip what is perceived, as ambiguous figures show."],
["Perception for action","Vision guides reaching and grasping through partly separate pathways from vision for recognition, so perception serves doing as well as knowing."]]},
"perception-process":{
hook:"Sensation is registration; perception is interpretation. The same retinal image can be a vase or two faces, depending on what the mind does with it.",
learn:[
["Sensation against perception","Perception organises sensation into meaningful objects using what we sense, what we know and what we infer — sense, know, infer. Bottom-up processing builds from sensory features; top-down processing brings expectation, context and past experience. Percepts are constructions, usually accurate, sometimes illusory, and the construction is invisible while it works."],
["Dark and light adaptation","Adaptation shows sensation itself adjusting. Dark adaptation raises sensitivity in dim light over twenty to thirty minutes as rhodopsin regenerates; cones adapt first, then rods take over — the dip marking handover is the rod-cone break. Light adaptation is fast by contrast, seconds rather than minutes. Dark slow, light fast: NET reverses them in options."],
["Percept as construction","Because perception infers, it can be fooled by misleading cues and enriched by knowledge — a radiologist and a novice receive similar sensation and different percepts. Studying the process means separating registration, organisation and interpretation."]],
depth:[
["Thresholds","Absolute and difference thresholds quantify sensation's limits, the floor on which perceptual organisation builds."],
["Attention gates perception","Unattended stimuli may be registered yet not perceived, as inattentional blindness shows — selection is part of the process."]]},
"poverty-discrimination":{
hook:"Poverty after a flood, poverty inherited across generations, and poverty measured against neighbours' lives are different conditions — with different psychologies.",
learn:[
["Three forms of poverty","Situational poverty follows a crisis — job loss, illness, disaster — and may be temporary. Generational poverty passes tools, patterns and expectations across generations, so children inherit not only low income but the strategies and constraints that accompany it. Relative poverty means lacking society's standard of living, judged by comparison rather than absolute necessities. Crisis, inheritance or comparison: identify which form a stem describes."],
["Psychological theories","Distancing theory treats poverty as a problem of separated classes, with the non-poor keeping social and psychological distance from the poor. Culture-of-poverty accounts locate transmission in values and habits; structural accounts locate it in labour markets, housing and discrimination. NET contrasts these explanations, so attach each claim to its theory."],
["Discrimination compounding poverty","Discrimination compounds poverty by blocking the exits — hiring, credit, housing, schooling — while scarcity itself taxes cognitive bandwidth, leaving less mental room for planning. Poverty is therefore psychological in its effects even when economic in origin."]],
depth:[
["Scarcity mindset","Experiments show financial worry consumes working memory measurably; poverty impairs decisions partly by occupying the mind, not by character."],
["Relative deprivation","Feeling poor relative to a reference group predicts discontent and ill health beyond absolute income — comparison is itself a mechanism."]]},
"principles-of-development":{
hook:"Babies gain head control before walking, and arm control before finger skill. Development is not random growth; it follows directions and rules.",
learn:[
["Directional principles","Cephalocaudal development proceeds head to tail: head control, then sitting, then standing and walking. Proximodistal development proceeds centre outward: trunk and shoulders before arms, arms before hands, hands before fingers. Head-down, centre-out — NET swaps the two labels in options, so bind each term to its direction."],
["Hierarchical integration and systems","Hierarchical integration means simple skills combine into complex ones: grasping, looking and reaching integrate into coordinated manipulation. Independence of systems means different systems mature on different timetables — the nervous system, body size and reproductive system follow separate curves. Direction principles describe where development moves; integration describes how skills combine — keep them apart."],
["Maturation, experience and themes","Maturation sets readiness; practice alone does not create it, which is why drilling a baby to walk early fails. Development is also orderly in sequence though variable in timing, proceeds from general to specific responses, and continues across the lifespan rather than ending at adolescence."]],
depth:[
["Sensitive periods","Some systems expect particular input at particular times; missed windows can be compensated only partly and with effort."],
["Individual differences","Principles describe the average path; temperament, health and environment bend individual trajectories around it."]]},
"problem-representation":{
hook:"The mutilated checkerboard looks impossible drawn one way and obvious drawn another. How a problem is represented decides how hard it is.",
learn:[
["Problem space anatomy","Problem representation defines the problem space: the initial state, the goal state, and the operators that move between states, in Newell and Simon's terms. Solving is searching that space. A representation that hides the relevant structure makes search wander; one that exposes it makes the solution almost visible."],
["Representation transforms difficulty","Re-representing can dissolve difficulty: drawing the checkerboard to show colour counts proves two opposite corners removed makes domino tiling impossible, because each domino covers one black and one white square. Diagrams, tables and equations are representation tools, each making different relations salient. Mental models — internal simulations of how things work — guide reasoning, rightly or wrongly."],
["Mental models and expertise","Experts represent problems by deep principles, novices by surface features: physics experts sort problems by conservation laws, novices by ramps and pulleys. Expertise is representational before it is computational — experts see a different problem, then solve it faster."]],
depth:[
["Functional fixedness","Representation can imprison: seeing a box only as a container blocks using it as a platform, the classic Duncker demonstration."],
["Insight as re-representation","Sudden insight often marks an unnoticed shift in representation, after which the solution appears whole."]]},
"repeated-measures":{
hook:"Test the same people under every condition and their individual differences cancel out. Each person becomes their own control — and power rises.",
learn:[
["Power from own control","Repeated measures, or within-subjects, designs test the same participants under every condition. Because each person serves as their own control, individual differences leave the error term, raising statistical power with fewer participants than a between-groups design needs. The analysis must respect the correlation between a person's scores; sphericity assumptions enter for three or more conditions."],
["Order, practice, carryover","The costs are sequence effects: practice improves later performance, fatigue worsens it, and carryover lets one condition contaminate the next. Counterbalancing spreads orders across participants so order effects average out, and washout periods let carryover fade. Some manipulations cannot be undone — learning cannot be unlearned — ruling the design out."],
["Against neighbours","Repeated measures is not a longitudinal study: longitudinal work tracks change over extended time, while repeated measures compares conditions, often within one session. Nor is it a matched-groups design, which pairs different people. Same people, every condition — that is the signature."]],
depth:[
["Mixed designs","Combining a between-groups factor with a repeated factor is common, for example treatment groups measured before, during and after therapy."],
["Attrition","Losing a participant loses all their conditions, so dropout hurts repeated measures designs more than between-groups ones."]]},
"shape-constancy":{
hook:"Tilt a round plate and its retinal image becomes an ellipse — yet you still see a round plate. Shape constancy discounts the slant.",
learn:[
["The problem constancy solves","Shape constancy keeps an object's perceived shape stable across viewing angles although its retinal projection changes. The visual system uses slant information — how the surface is angled relative to the viewer — and discounts it, recovering the distal object's true shape from the proximal image. Plate stays round, projection turns oval: constancy is that recovery."],
["Family of constancies","Shape belongs to a family: size constancy across distance, colour constancy across illumination, brightness constancy across lighting intensity and location constancy across eye movements. Together they deliver a stable world from unstable retinal input, which is perception's central achievement."],
["Limits and development","Constancies weaken in impoverished viewing — through a peephole with one eye and no context, judgements slide toward the retinal image. They develop early in infancy and refine with experience, suggesting both built-in machinery and calibration."]],
depth:[
["Slant and texture","Texture compression on a tilted surface signals slant; the system reads that gradient to correct shape, linking constancy to depth cues."],
["Illusions as constancy misapplied","Some size illusions arise when constancy mechanisms apply distance corrections where no distance difference exists."]]},
"subliminal-perception":{
hook:"A word flashed too briefly to see can still speed your response to a related word. Registered, not recognised — that is subliminal perception.",
learn:[
["Thresholds and evidence","Subliminal perception is registering a stimulus below the threshold of conscious awareness, shown indirectly through priming or forced-choice performance better than chance. Below threshold means below awareness, not below sensory registration — the stimulus reaches the system and influences processing without entering consciousness. Effects are real but small, brief and at response level, such as biasing a choice between similar options."],
["Tachistoscope and masking","The tachistoscope flashes stimuli for brief controlled durations, often followed by a mask that interrupts further processing. Modern versions use precisely timed computer displays. Method matters: claims need evidence the stimulus truly was not consciously seen, usually from participants' inability to report it."],
["Claims, limits, ethics","Strong persuasion claims — Vicary's alleged popcorn sales boost from flashed messages — did not replicate and were later admitted to be fabricated. No reliable mind-control persuasion exists. Advertising regulators still ban subliminal techniques, an ethics precaution beyond the evidence of power."]],
depth:[
["Mere exposure","Repeated subliminal exposure can increase liking for neutral stimuli, one of the more robust effects in the area."],
["Unconscious processing","Priming, blindsight and implicit learning together show cognition extends beyond awareness, without licensing extravagant claims."]]}
,
"sufism":{
hook:"Behind the outer observances of Islam lies an inner path: purification of the self until truth is experienced directly, not merely believed.",
learn:[
["Outer framework, inner path","Sufism is the inner, esoteric dimension of Islam, not a separate religion. Its stages are often given as Shariah, the outer ethical and legal framework; Tariqah, the inner path and practice followed under a guide; and Haqiqah, direct experience of truth. Shariah outside, Tariqah path, Haqiqah experience — the sequence is the NET anchor, and reversing it is the standard trap."],
["Purification of the nafs","The work is purification of the nafs, the lower self or ego with its appetites and self-importance. Central methods are dhikr, remembrance through repeated invocation; love and devotion toward the Divine; and guidance from a teacher who knows the terrain. The psychology is one of disciplined attention and reordered desire."],
["Fana, baqa and the psychological reading","The journey culminates in fana, annihilation of the ego-self, followed by baqa, subsistence — living on in a transformed state rather than vanishing. Read psychologically, Sufism offers a developmental model of self-transcendence: the self is first disciplined, then dissolved as centre, then reintegrated."]],
depth:[
["Heart as organ of knowledge","Sufi psychology locates knowing in the heart, qalb, polished like a mirror until it reflects truth — knowledge by presence rather than by argument alone."],
["Comparative placement","Placed beside bhakti and other devotional paths, Sufism shares love as method while keeping its own stage structure and vocabulary."]]},
"personality":{
hook:"Five broad dimensions, recovered again and again from trait words and questionnaires, describe much of how people differ. OCEAN is the map; know its neighbours too.",
learn:[
["Trait theory and the Big Five","Trait theories describe personality as a profile of stable dimensions. The Big Five are Openness, Conscientiousness, Extraversion, Agreeableness and Neuroticism — OCEAN. Each is a continuum, and each person has a position on all five. The mapped items typically ask what is not a factor, so know the list exactly and reject intruders such as intelligence or psychoticism."],
["Other lenses","Eysenck proposed three dimensions — Psychoticism, Extraversion, Neuroticism, PEN — tied explicitly to biology, with extraversion linked to cortical arousal. Cattell's 16PF came from factor-analysing thousands of trait words down to sixteen primary factors. The Big Five emerged from that lexical tradition, refined by questionnaire research; the three systems differ in breadth, not in kind."],
["Measuring personality","Assessment follows theory: standardised questionnaires measure traits directly and have stronger reliability and validity; projective tests such as the Rorschach and TAT try to reveal unconscious material indirectly and are psychometrically weaker. Matching instrument to approach is a recurring NET demand."]],
depth:[
["Facets beneath factors","Each Big Five domain divides into facets — conscientiousness into orderliness, dutifulness, self-discipline and more — allowing finer prediction than domains alone."],
["Stability and change","Traits are fairly stable in adulthood yet shift slowly with age and life roles; stability is rank-order, not frozen behaviour."]]},
"instrumental-learning-theory":{
hook:"Is a reinforcer a thing, or a relationship? Premack showed a behaviour you love can reinforce one you avoid — reinforcement is relative.",
learn:[
["Premack's principle","The Premack principle states that any high-probability behaviour can reinforce a low-probability one: children who rarely do homework but often play will do homework to earn play. Reinforcement is relative — frequency decides value — so the same activity can be reinforcer or the behaviour being reinforced, depending on baseline rates. Grandma's rule, first work then dessert, is Premack in domestic form."],
["Response deprivation theory","Response deprivation extends the point: restricting access to an activity below its baseline level makes that activity reinforcing, even if it was not preferred before. What matters is deprivation relative to the free baseline, not the activity's inherent pleasantness. This challenges accounts that treat reinforcers as fixed stimulus properties."],
["Learned helplessness and cognition","Seligman's learned helplessness shows uncontrollable aversive events teach passivity that transfers to later controllable situations: dogs that could not escape shock later failed to escape when escape was easy. The organism learns an expectation — responses do not matter — which pushes instrumental theory from stamping-in responses toward cognition and expectancy."]],
depth:[
["Expectancy against stamping-in","Thorndike's law of effect stamped in successful responses; expectancy accounts say organisms learn what outcomes follow what actions, and perform accordingly."],
["Helplessness and depression","Attributional reformulations link helplessness to explaining bad events as internal, stable and global — a bridge from learning theory to clinical psychology."]]},
"therapeutic-goals-techniques":{
hook:"Every therapy school pairs a goal with signature techniques. NET examines the matching: which question belongs to which founder?",
learn:[
["Postmodern and solution-focused","Solution-focused therapy, a postmodern approach, builds solutions rather than excavating problems. Its signatures are the miracle question — suppose tonight a miracle solved the problem, what would you notice first; exception questions about times the problem is absent; and scaling questions rating progress from zero to ten. The goal is a preferred future described concretely enough to act on."],
["Reality therapy and Adlerian stages","Glasser's reality therapy works around five basic needs — survival, love and belonging, power, freedom and fun — using WDEP: wants, doing, evaluation and planning. Adlerian therapy moves through relationship, information or assessment, insight, and reorientation into new skills, in that order. Sequence questions target exactly these stages."],
["EMDR and technique matching","EMDR, eye movement desensitisation and reprocessing, follows phased processing including assessment, desensitisation, installation of a positive cognition and a body scan. Cognitive restructuring is not an EMDR phase — that belongs to cognitive therapy, and NET keys the exclusion. Match technique to school and goal, and most items fall."]],
depth:[
["Common factors","Across schools, alliance, expectation and a credible rationale predict outcome strongly; technique matching matters, but relationship carries much of the effect."],
["Goals reveal theory","What a therapy aims at — insight, behaviour change, preferred futures, need satisfaction — exposes its theory of what a person is."]]},
"thirst":{
hook:"You can be thirsty because your cells are losing water, or because your blood volume has fallen. Two thirsts, two detectors, one behaviour.",
learn:[
["Osmotic thirst: concentration","Osmotic thirst follows cellular dehydration: eating salty food raises extracellular solute concentration, water leaves cells, and osmoreceptors in the hypothalamus detect the change. The result is drinking plus vasopressin release. Concentration is the signal — the fluid is too strong, even if total volume is normal."],
["Hypovolemic thirst: volume","Hypovolemic thirst follows loss of blood volume through bleeding, vomiting or diarrhoea. Baroreceptors detect falling pressure and the renin-angiotensin system activates: angiotensin drives drinking and also salt appetite, restoring volume with both water and sodium. Volume is the signal here, whatever the concentration."],
["Hormones, metering and stopping","Vasopressin, or ADH, conserves water at the kidneys while drinking replaces it. Drinking stops before absorption completes, through mouth and throat metering that anticipates incoming water — otherwise we would overshoot. Anticipatory shut-off is the detail NET checks."]],
depth:[
["Salt appetite","Volume loss triggers specific appetite for salt, showing motivation can target a particular substance, not just general intake."],
["Thirst in ageing","Older adults show blunted thirst despite need, raising dehydration risk — the signal, not only the fluid, changes with age."]]},
"type-a-behaviour":{
hook:"Hurry, compete, bristle. The Type A pattern promised to explain heart disease — until researchers found which ingredient actually carried the risk.",
learn:[
["The pattern described","Friedman and Rosenman described the Type A behaviour pattern as competitive striving for achievement, a chronic sense of time urgency, and hostility with impatience. Type B is the relaxed counterpart. Type A is a behaviour pattern, not a fixed trait type and not mere workaholism — a person can work hard without the hurry and hostility."],
["CHD link and its narrowing","Early studies linked Type A to coronary heart disease, assessed best by structured interview, which catches speech style and impatience that questionnaires miss. Later work narrowed the risk: the toxic component is hostility and cynical anger, not hard work or ambition itself. NET tests that narrowing — hostility carries the coronary risk."],
["Status today","The broad Type A construct has largely given way to hostility, anger expression and related measures. The lesson generalises: a global pattern may predict because one component does the causal work."]],
depth:[
["Hostility mechanisms","Chronic hostility keeps cardiovascular reactivity high and erodes social support, two pathways from attitude to artery."],
["Intervention","Anger-management and hostility-reduction programmes aim at the toxic component rather than asking driven people to stop striving."]]},
"sensation-seeking":{
hook:"Some people need speed, novelty and intensity the way others need quiet. Zuckerman measured that appetite and made it a trait.",
learn:[
["Trait and scale","Sensation seeking is a trait defined by seeking varied, novel, complex and intense sensations and experiences, and willingness to take physical, social, legal and financial risks for them. The Sensation Seeking Scale has four subscales: thrill and adventure seeking, experience seeking, disinhibition, and boredom susceptibility. Name all four — NET lists them with an intruder."],
["Optimal arousal against drive reduction","High sensation seekers need more stimulation to reach optimal arousal; the goal is more arousal, not less, which separates the trait from drive-reduction accounts of motivation. Boredom is aversive to them precisely because arousal falls below optimum."],
["Biology and neighbours","Lower levels of monoamine oxidase, MAO, are reported in high sensation seekers, suggesting a biological contribution. The trait is distinct from curiosity, which seeks knowledge, and from extraversion, which is primarily social — sensation seeking can be solitary, as in extreme sports."]],
depth:[
["Age curve","Sensation seeking peaks in late adolescence and declines thereafter, tracking much risk behaviour across the lifespan."],
["Risk appraisal","High seekers do not merely misjudge risk; they value the sensation enough to accept risks others decline."]]},
"concept-psychopathology":{
hook:"Unusual, distressing, disabling, dangerous — psychopathology is judged on several criteria at once, and no single one decides.",
learn:[
["Four Ds","The four Ds are deviance from norms, distress to the person, dysfunction in daily life, and danger to self or others. Deviance alone is not disorder: left-handedness and genius are deviant without pathology. Distress alone is not either, since grief distresses without disordering. Diagnosis weighs the pattern, duration and impairment together."],
["Distal against proximal","Risk factors act at distances. Distal factors operate early in life and predispose to disorder years later — childhood adversity raising adult depression risk is the mapped pattern. Proximal factors act close to onset, such as a recent loss triggering an episode. Distal predisposes, proximal precipitates; swapping them is the standard error."],
["Paraphilia match","The neighbouring match item pairs objects precisely: fetishism centres on inanimate objects, necrophilia on corpses, frotteurism on rubbing against non-consenting persons, and transvestic fetishism on cross-dressing. Precise object matching is the whole question."]],
depth:[
["Diathesis-stress","Distal vulnerability plus proximal stress is the diathesis-stress model: neither alone is usually sufficient."],
["Culture and deviance","What counts as deviant varies by culture, so the deviance criterion must be applied within the person's own context."]]},
"conflict-resolution-macro":{
hook:"Between nations as between neighbours, stopping the fighting is only the first task. Peace psychology asks how relations get repaired and kept.",
learn:[
["Principles in sequence","Macro-level conflict resolution works between groups and nations through negotiation, mediation, reconciliation and culture-of-peace building. The core principles sequence as understanding the psychological roots of violence, conflict resolution and reconciliation, building a culture of peace, and promotion of human rights — the mapped key runs in that order. Roots first, then resolution, culture and rights."],
["Macro tools","Tools include third-party mediation, truth and reconciliation processes, contact between groups under equal-status cooperative conditions, and superordinate goals — shared aims neither group can reach alone, which unite former rivals. Sherif's Robbers Cave work is the experimental ancestor of superordinate goals."],
["Settlement against resolution","Settlement stops fighting; resolution transforms the relationship and the issues beneath it. A ceasefire without reconciliation leaves grievances loaded for the next round, which is why peace psychology distinguishes negative peace, absence of violence, from positive peace, presence of justice and cooperation."]],
depth:[
["Enemy images","Mirror-image perceptions — each side seeing itself as peaceful and the other as aggressive — sustain conflict and are a target for intervention."],
["Forgiveness at scale","Intergroup forgiveness and apology research examines how public acknowledgment loosens cycles of revenge."]]},
"dialectical-behaviour-therapy":{
hook:"Accept yourself exactly as you are — and change. Dialectical behaviour therapy holds both demands at once, because its clients need both.",
learn:[
["Dialectic core","Marsha Linehan developed dialectical behaviour therapy for borderline personality disorder, where emotion dysregulation and self-harm dominate. The dialectic balances acceptance strategies, validating the client's experience, with change strategies drawn from behaviour therapy. Pure change feels invalidating and drives dropout; pure acceptance leaves dangerous behaviour untouched."],
["Four skills","Skills are taught in four modules: core mindfulness, distress tolerance, emotion regulation and interpersonal effectiveness. The mapped item keys intrapersonal effectiveness as not included — a one-prefix trap. Interpersonal is the module: asking for what you need and saying no while keeping relationships."],
["Structure","DBT combines individual therapy, skills-training groups, phone coaching for real-life application and a consultation team for the therapist. The structure itself is part of the treatment for a population earlier therapies often failed."]],
depth:[
["Validation levels","Validation ranges from listening attentively to radical genuineness, treating the client as capable — acceptance made operational."],
["Evidence","DBT has the strongest evidence base for reducing self-harm in borderline personality disorder and is adapted for other emotion-regulation problems."]]},
"guthrie-learning-theory":{
hook:"A cat in a puzzle box repeats whatever it did just before escaping. Guthrie said contiguity alone — no reward required — explains learning.",
learn:[
["One-trial contiguity","Edwin Guthrie's theory rests on contiguity alone: a stimulus pattern and response occurring together become associated in one trial, reinforcement not required. The mapped item keys Guthrie as not a reinforcement theorist, against Thorndike, Hull and Skinner — the cleanest discriminator in learning theory. What is noticed becomes a signal for what is done."],
["Habits and breaking them","The recency principle says we repeat what we last did in a situation, so habits are stimulus-response pairings, not strengthened tendencies. Breaking habits uses threshold, fatigue and incompatible-response methods: introduce the stimulus weakly, exhaust the response, or pair the stimulus with a response that cannot coexist with the habit."],
["Forgetting as interference","Forgetting is interference, not decay: new associations overwrite old ones in the same stimulus situation. That is why practising a new response in the old context replaces a habit rather than merely resting it away."]],
depth:[
["Movement against act","Guthrie distinguished specific movements, learned in one trial, from acts, which are skills built of many movements — answering why improvement looks gradual."],
["Modern echoes","One-trial learning and contiguity reappear in modern accounts of episodic memory and cue-driven habit."]]},
"indic-influences-modern":{
hook:"Consciousness, self-knowledge, suffering and its transformation — Indic traditions were analysing these long before psychology departments existed.",
learn:[
["Conceptual contributions","Indic traditions contributed concepts of consciousness, self-knowledge, suffering and transformation to modern psychology. Indian psychology centres inner states — the structure of mind, levels of awareness, the witness self — where mainstream psychology long centred behaviour and cognition. Concepts such as mindfulness and the quieting of mental fluctuation travelled from these traditions into contemporary practice."],
["Method contributions","Yoga and meditation entered as methods for higher awareness, not only as topics of study: disciplined first-person practices for observing and transforming consciousness. That methodological gift — training attention to study the mind from inside — is what distinguishes Indic influence from mere borrowing of ideas."],
["Topic boundary","This is not the same as the history of academic psychology in India, which concerns departments, associations and indigenisation. Indic influence is about what Indian thought gave to psychology worldwide; keeping the two topics apart prevents NET confusion."]],
depth:[
["Transpersonal psychology","The transpersonal movement explicitly drew on Indic maps of consciousness to extend psychology beyond ego-level development."],
["Careful borrowing","Concepts detached from their ethical and philosophical context can distort; serious Indic psychology keeps practice and framework together."]]},
"progressive-muscular-relaxation":{
hook:"Tense a muscle hard, then let go — and notice how release feels. Jacobson built a whole therapy on teaching that contrast.",
learn:[
["The cycle","Progressive muscular relaxation, Edmund Jacobson's method, systematically tenses then releases muscle groups. The mapped sequence keys the five-step cycle: Focus, Tense, Hold, Release, Relax. Attention focuses on the group, tension is created deliberately, held briefly, released, and the resulting relaxation noticed before moving on."],
["Why tension first","Tensing first teaches discrimination: many people cannot feel residual tension until they have felt its opposite. Release is the therapeutic phase, lowering residual muscle tension below the starting level. Jacobson's claim was that anxiety and muscular tension are bound together, so relaxing the body quiets the mind."],
["Uses and neighbours","The method is used for anxiety, insomnia and tension headache, and forms part of systematic desensitisation. It differs from mindfulness, which observes without manipulating, and from biofeedback, which uses instruments to display the signal."]],
depth:[
["Abbreviated forms","Modern versions shorten Jacobson's many sessions into a brief routine covering major muscle groups, keeping the tense-release contrast."],
["Relaxation response","Benson's relaxation response generalises the physiology: slow breathing and a passive attitude produce the opposite of fight-or-flight."]]},
"post-independence-psychology-india":{
hook:"After 1947, Indian psychology grew fast — departments, associations, applied work. What did not grow as fast was Indian theory.",
learn:[
["Institutions in order","After independence, psychology expanded with nation-building: new university departments, the University Grants Commission from 1956 supporting higher education, national institutes for mental health, and professional bodies such as the Indian Association of Clinical Psychologists and the National Academy of Psychology alongside the older Indian Psychological Association. Defence and industrial psychology grew with state needs."],
["What expanded","Clinical, applied and testing work expanded most: guidance, personnel selection, mental health services and psychological testing for education and employment. The expansion was institutional and professional — more psychologists, more settings, more students."],
["What did not change","The models remained largely Western, imported with textbooks and tests. Expansion is not indigenisation: growing the discipline on borrowed concepts is exactly what later indigenisation efforts reacted against. NET tests that distinction directly."]],
depth:[
["Testing imports","Adapted Western tests raised validity questions for Indian populations, an early practical spur toward indigenous work."],
["Professionalisation","Licensing, training standards and clinical roles developed unevenly, a continuing theme in Indian psychology's growth."]]},
"quantitative-research":{
hook:"Measure variables, test hypotheses, generalise from sample to population. Quantitative research is psychology's positivist engine.",
learn:[
["The positivist package","Quantitative research measures variables numerically and tests hypotheses statistically, aiming at generalisable explanation. Its positivist roots assume empiricism, knowledge from observation; determinism, lawful causation; and parsimony, preferring simpler explanations. The mapped item keys open-mindedness as the exception — the model prizes law-like order over interpretive openness, which belongs to qualitative stances."],
["Deductive workflow","The workflow is deductive: theory yields hypotheses, variables are operationalised, data are collected under controlled or surveyed conditions, and statistics judge whether results fit prediction. Replication and generalisation from sample to population are the quality marks."],
["Limits and neighbours","Numbers can strip context and meaning, and measurement can miss what matters. Qualitative research answers different questions; mixed methods combine both. Quantitative is a paradigm choice, not a synonym for rigorous."]],
depth:[
["Operationalisation risk","A variable is only as good as its measure; elegant statistics on a poor operational definition produce precise nonsense."],
["Preregistration","Modern quantitative practice increasingly preregisters hypotheses and analyses to separate prediction from post-hoc storytelling."]]},
"single-subject-designs":{
hook:"One person, measured repeatedly: baseline, intervention, withdrawal, intervention again. If behaviour tracks the phases, control is demonstrated within the person.",
learn:[
["Phase logic","Single-subject designs study participants intensively with repeated measurement across baseline and intervention phases. In an ABAB reversal design, behaviour is measured at baseline, during intervention, after withdrawal and on reintroduction; if it changes with each phase, the intervention is credited. Multiple-baseline designs stagger intervention across behaviours or settings when withdrawal is unethical or impossible."],
["The NOT item","The mapped NOT item keys there must be only one participant as false: several participants can each serve as their own control, with intraparticipant replication demonstrating the independent-variable to dependent-variable relation person by person. Single-subject means the unit of analysis is the individual, not that the study contains one human."],
["Against case study","This is not a case study: phases are systematic, measurement is repeated and objective, and experimental control is the aim. Case studies describe; single-subject designs test. The approach suits clinical and educational interventions where group averages would hide individual response."]],
depth:[
["Visual analysis","Effects are judged by level, trend and variability changes across phases, increasingly supplemented by effect-size statistics."],
["Ethics of reversal","Withdrawing a working treatment to prove control raises ethical issues, hence multiple-baseline alternatives."]]},
"sociobiology":{
hook:"Why help a sibling at cost to yourself? Sociobiology answers at the level of genes: shared copies of genes are being helped, whether or not anyone intends it.",
learn:[
["Inclusive fitness","Sociobiology, associated with E. O. Wilson and Hamilton's inclusive fitness, explains social behaviour by evolutionary selection. Kin selection favours helping relatives in proportion to relatedness, because relatives carry copies of the helper's genes. Apparent altruism is gene-level selfishness — genes keep accounts people never see."],
["Reciprocity","Reciprocal altruism extends helping beyond kin: aid given now is returned later, favoured when partners meet repeatedly and cheats can be detected and punished. Tit-for-tat strategies in game theory model how reciprocity stabilises."],
["Levels caution","Sociobiology gives ultimate function, not proximate motive: a parent helping a child feels love, whatever the evolutionary accounting. Confusing levels — claiming people consciously calculate gene copies — is the standard misreading NET exploits. Human culture also transmits behaviour non-genetically, limiting purely biological accounts."]],
depth:[
["Parental investment","Trivers' theory predicts the sex investing more in offspring becomes the choosier one — a sociobiological staple."],
["Evolutionary psychology","The successor field focuses on evolved psychological mechanisms rather than behaviour directly, softening earlier determinism."]]},
"stigma-mechanisms":{
hook:"A mark, a stereotype, then exclusion. Stigma turns an attribute into a social verdict — through specific, nameable mechanisms.",
learn:[
["Components","Stigma is a discrediting attribute, Goffman's mark, producing stereotyping, prejudice and discrimination against the marked group. Link and Phelan's components run labelling, stereotyping, separation into us and them, status loss and discrimination, all requiring power to enact. Courtesy stigma spreads to associates — family members of stigmatised people are marked by association."],
["Mechanisms keyed","Mechanisms include negative treatment and direct discrimination, expectancy confirmation — treating people so they fulfil the stereotype — and automatic stereotype activation, where the mark triggers assumptions without deliberation. Negative reinforcement is keyed as not a mechanism; it is a learning principle, not a stigma process, and NET uses it as the intruder."],
["Consequences","Stigma deters help-seeking, damages self-esteem through internalised stigma, and restricts work, housing and care. Interventions combine contact, education and protest, with contact under equal-status conditions the most reliable."]],
depth:[
["Concealable stigma","Hidden stigmas force decisions about disclosure, adding vigilance and stress even when no discrimination occurs."],
["Structural stigma","Policies and institutional practices can stigmatise without any individual intending it, embedding disadvantage in rules."]]},
"problem-solving-types":{
hook:"Some problems state the goal and rules exactly; others barely state the problem. Sorting problems by type tells you which strategy can work.",
learn:[
["Sorting problems: definedness and Greeno's types","Well-defined problems specify goal, rules and operators; ill-defined ones leave some of these open, as most real-life problems do. Greeno distinguished problems of inducing structure, finding the pattern relating elements, as in analogy; transformation problems, changing an initial state into a goal state under rules, as in the Tower of Hanoi; and arrangement problems, assembling elements to satisfy criteria, as in anagrams."],
["Sorting strategies: algorithm, heuristic, insight","Algorithms guarantee a solution if followed, at cost of time. Heuristics are efficient shortcuts that can fail — means-ends analysis, working backward, hill climbing. Insight arrives suddenly when the problem is restructured, often after impasse. Matching strategy to problem type is the skill: algorithms suit well-defined small spaces, heuristics suit large ones."],
["When solving gets stuck","Mental set and functional fixedness are the two classic obstacles: past success rigidifies method, and fixed object-uses block fresh solutions. Incubation and re-representation loosen both."]],
depth:[
["Expertise and type","Experts convert ill-defined problems into well-defined subproblems by imposing structure from domain knowledge."],
["Creativity","Arrangement and ill-defined problems dominate creative work, where criteria themselves must be invented."]]},
"indigenization-1980s":{
hook:"Adding Indian samples to Western theory is not indigenisation. The 1980s demand was deeper: concepts grown from the culture itself.",
learn:[
["Why imports were not enough","Indigenization in 1980s Indian psychology meant building concepts and methods fitting India's cultural and historical conditions, instead of importing Western theory wholesale and merely adding Indian samples. Durganand Sinha stressed that imported concepts may be culture-bound — individualism, achievement and selfhood do not travel unchanged across societies organised around family, duty and interdependence."],
["Two Sinha distinctions","J. B. P. Sinha distinguished endogenous indigenisation, growth of concepts from within the culture, from exogenous adaptation, modifying imported concepts to fit local conditions. Endogenous grows within; exogenous adapts imports. The distinction is the mapped discriminator, and the stronger programme was the endogenous one."],
["What the mapped items test","Culture enables identity and meaning; it is not only a constraint on behaviour. Indigenization changes concepts, not only samples — if an option reduces it to translating tests or collecting Indian data for Western theory, it understates the movement."]],
depth:[
["Indian psychology movement","Later work built explicitly on classical Indian thought — yoga, Vedanta, Buddhist analysis — as psychological theory in its own right."],
["Universalism debate","The tension persists: how much of psychology is universal human science, and how much is local knowledge wearing universal dress?"]]}
,
"adoption-studies":{
hook:"A child raised by strangers resembles her biological parents in some ways, her adoptive parents in others. Adoption studies turn that fact into a design for separating genes from rearing.",
learn:[
["The design logic","Adoption separates genetic relatedness from shared environment. Resemblance to biological parents, who contributed genes but not rearing, implicates heredity; resemblance to adoptive parents, who contributed rearing but not genes, implicates environment. Cross-fostering is the strongest form: children of affected biological parents raised by unaffected adoptive parents are compared with children of unaffected biological parents raised by affected adoptive parents, crossing the two influences cleanly."],
["Evidence and limits","Adoption evidence supports genetic influence on intelligence and on schizophrenia risk, among other traits. Limits matter: selective placement matches children to adoptive homes resembling their biological background, blurring the separation; adoptive homes have restricted range, usually screened and relatively advantaged, which can shrink apparent environmental effects."],
["Familial transmission terms","Segregation analysis examines patterns of a trait across family pedigrees to infer mode of inheritance; linkage analysis tracks whether a trait travels with known genetic markers. A repeated mapped item's official key said linkage where the concept described was segregation — learn the concepts correctly and note the key's flaw rather than memorising the error."]],
depth:[
["Prenatal environment","Adoption does not separate genes from prenatal environment, which biological mothers also provide — a confound designs must acknowledge."],
["Gene-environment correlation","Adopted children still evoke and select environments partly by temperament, so genes and experience keep interacting after placement."]]},
"analogy-problem-solving":{
hook:"A general must attack a fortress; a doctor must destroy a tumour without harming tissue. See that they are the same problem, and the solution crosses over.",
learn:[
["Source to target","Analogy applies a solution structure from a familiar source problem to a new target problem. Applying techniques that worked in similar past situations is analogy by definition — a mapped stem says almost exactly that. Surface similarity, shared objects and settings, misleads; structural similarity, shared relations among elements, is what transfers."],
["Radiation and fortress","Gick and Holyoak's classic study gave solvers the fortress story — small forces converging from many roads — before Duncker's radiation problem, where weak rays from many directions must converge on a tumour. Most solvers missed the analogy until hinted, showing that noticing the mapping is often the hardest step; once noticed, transfer is rapid."],
["Strategy, not barrier","Analogy is a strategy, least likely a barrier to problem solving — unlike mental set and functional fixedness, which block. It can mislead when surface similarity invites a structurally wrong mapping, but its role in the taxonomy is as a tool."]],
depth:[
["Mapping and evaluation","Structure-mapping theory separates aligning relations between source and target from evaluating whether the transferred solution truly fits."],
["Teaching for transfer","Comparing two examples side by side helps learners extract the shared structure, improving later analogical transfer."]]},
"anatomical-methods":{
hook:"Before asking what a brain region does, anatomy asks what is there: cells, layers, tracts. Stains make that structure visible.",
learn:[
["Stains that reveal structure","Anatomical methods study brain structure directly: post-mortem examination, histology and staining, and tract tracing of connections. The Golgi stain reveals whole neurons, dendrites and axon complete, in a sparse subset of cells — the image that convinced Cajal neurons are separate. The Nissl stain shows cell bodies, marking layers and nuclei. Myelin stains trace pathways by colouring insulated axons. Myelin for pathways, Nissl for cell bodies: NET swaps them."],
["Lesion-deficit anatomy","Correlating lesion location with lost function built classical neuroanatomy, from Broca's area onward. Anatomy describes; it does not by itself prove function, which needs converging physiological and behavioural evidence."],
["Neighbouring fields matched","Field distinctions are tested alongside: physiological psychology manipulates the brain in animals, neuropsychology studies human brain damage and cognition, psychophysiology records bodily signals such as heart rate and skin conductance, and cognitive neuroscience links brain activity to mental processes with imaging."]],
depth:[
["Tract tracing","Modern tracers and diffusion imaging map white-matter connections in living brains, extending classical anatomy."],
["Structure constrains function","Connectivity limits what a region can compute; anatomy is the wiring diagram every functional claim must respect."]]},
"bhagavad-gita":{
hook:"Arjuna stands between two armies, paralysed by the consequences of acting. Krishna's teaching is a psychology for exactly that paralysis.",
learn:[
["The setting: a mind in crisis","The Gita opens with a mind in crisis — grief, confusion and refusal to act. Krishna's response is not withdrawal but a discipline for acting well under emotional load. That framing makes the text a psychological document as much as a spiritual one: how to keep the mind steady when outcomes matter enormously."],
["Karma yoga: act, but release the fruit","Karma yoga is selfless action: perform your duty, svadharma, as an offering, without attachment to the fruits of action — nishkama karma. Detachment is from outcomes and ego-claims, never from the action itself; inaction is explicitly rejected. Act fully and skilfully, and loosen the grip on results you cannot control anyway."],
["Equanimity and the steady mind","Equanimity, samatva, is evenness of mind amid pleasure and pain, gain and loss, praise and blame — not numbness or indifference, but steadiness that still feels. The sthitaprajna, the person of steady wisdom, is the Gita's portrait of the regulated, self-mastered mind, senses under governance rather than suppression."]],
depth:[
["Three yogas","Karma, jnana and bhakti — action, knowledge and devotion — are paths suited to different temperaments, integrated rather than ranked absolutely."],
["Gunas and mind","The three gunas, sattva, rajas and tamas, describe qualities of mind and nature whose balance shapes clarity, agitation and inertia."]]},
"classical-conditioning-phenomena":{
hook:"Pairing stimulus with outcome is not enough. Novelty disrupts conditioning, redundancy blocks it, and pre-exposure retards it — learning tracks predictiveness and attention.",
learn:[
["External inhibition","External inhibition occurs when a novel stimulus presented with the conditioned stimulus disrupts the conditioned response — a sudden noise during the bell reduces salivation. Remove the novel stimulus and the response returns, showing the association was intact, merely overshadowed in performance. Novelty disrupts; that is the phenomenon NET names."],
["Disinhibition and internal inhibition","Disinhibition is the mirror: a novel stimulus during extinction temporarily restores the extinguished response. Internal inhibition covers processes within the conditioning arrangement itself, such as extinction and differential inhibition, as opposed to external distraction."],
["Blocking and latent inhibition","Kamin's blocking shows redundant cues learn nothing: if one stimulus already predicts the outcome, adding a second stimulus teaches nothing about it. Latent inhibition shows pre-exposure retards learning: a stimulus experienced repeatedly without consequence is later slow to become a conditioned stimulus. Together they prove learning is governed by predictiveness and attention, not mere pairing — the insight Rescorla's work formalised."]],
depth:[
["Rescorla-Wagner","The model makes learning proportional to surprise: outcomes already predicted teach little, which explains blocking elegantly."],
["Attention theories","Mackintosh and Pearce-Hall differ on whether predictive cues gain or lose attention, a debate these phenomena feed."]]},
"cognitive-personality-approach":{
hook:"Each person is a scientist running private theories about the world. Kelly built a personality theory on that single metaphor.",
learn:[
["People as scientists","George Kelly's personal construct theory holds that people anticipate events through bipolar constructs — friendly-hostile, safe-dangerous — testing them against experience like hypotheses. The fundamental postulate says a person's processes are psychologically channelised by the ways they anticipate events. Personality is the construct system a person anticipates with, organised hierarchically from core to peripheral constructs."],
["Permeability","Permeability is a construct's openness to new elements: a permeable construct admits new information and new instances into the system, an impermeable one refuses them. Anxiety, in Kelly's terms, is recognising that events lie outside your construct system's range — the world stops being predictable."],
["Constructive alternativism","Constructive alternativism holds every interpretation is subject to revision: there are always alternative constructions of the same events, so no one is trapped by their current constructs. The approach is idiographic, studying the individual's unique system, paired with Allport against trait factorists in NET classifications."]],
depth:[
["Repertory grid","Kelly's rep grid technique elicits a person's constructs by comparing triads of significant people, making the system measurable."],
["Fixed role therapy","Clients enact a revised character sketch of themselves, testing new constructs behaviourally before adopting them."]]},
"colour-constancy":{
hook:"White paper at noon and at dusk reflects very different wavelengths to your eye — and looks white both times. The visual system discounts the light itself.",
learn:[
["Discounting the illuminant","Colour constancy keeps surface colour stable under changing illumination although the wavelengths reaching the eye change. The visual system estimates the illuminant and discounts it, using ratios of light across the scene: Land's retinex theory proposed comparisons between neighbouring areas recover surface reflectance. Coal stays black and white paper stays white from noon to dusk because reflectance, not raw wavelength, is what is perceived."],
["Scope of constancy","Constancy covers size, shape, colour and brightness, and constancies occur in all sensory modalities — a voice keeps its identity across volume, a texture across pressure. Illusions are constancy mechanisms misapplied, as simultaneous contrast shows: identical grey patches look different on different backgrounds because the system corrects for context that is not illumination."],
["Learned, but not explained by learning","Experience calibrates constancy, yet it operates early and automatically; knowing the trick does not switch it off. It is inference built into perception, not a deliberate judgement."]],
depth:[
["Colour in shadow","A surface half in shadow is seen as one colour, though retinal signals differ sharply — discounting at work within a single object."],
["Limits","Under narrow-band lighting, such as sodium lamps, constancy fails and colours collapse — the illuminant estimate needs a varied scene."]]},
"computer-based-testing":{
hook:"Answer correctly and the next item gets harder; miss and it eases. Adaptive testing measures ability with fewer items by aiming each question at your level.",
learn:[
["Why item response theory","Computer-based testing delivers, scores and often adapts tests by computer. Computer-assisted and adaptive testing rest on item response theory, which models the probability of a correct answer from person ability and item difficulty on a common scale. That model is what lets different examinees take different items yet receive comparable scores."],
["What adaptation buys","Computerised adaptive testing selects items near the examinee's estimated ability, updating after each response: next item depends on previous answers. The result is shorter tests with equal precision, immediate scoring and standardised administration, plus large item banks that resist memorisation. CogScreen, a computerised battery, is used in selecting airline pilots — the applied anchor NET cites."],
["Equivalence and applications","Moving a paper test to screen requires evidence of equivalence: mode effects on speed, anxiety and item functioning must be checked, not assumed. Access and familiarity with computers are fairness issues in their own right."]],
depth:[
["Item banks","Adaptive testing needs calibrated banks of items with known parameters; building them is the hidden labour."],
["Test security","Exposure control prevents overusing the most informative items, balancing precision against leakage."]]},
"cross-cultural-studies":{
hook:"Is a psychological process universal, or local custom in disguise? Cross-cultural research exists to separate the two — carefully.",
learn:[
["Two directions of travel","The etic approach applies universal categories across cultures, comparing all groups on the same dimensions. The emic approach builds categories from within each culture, using insiders' own concepts. Mature research moves from culture-specific understanding toward culture-free comparison: emic first, then etic, so universals are earned rather than imposed."],
["Equivalence is the method","Equivalence decides whether differences are real: translation equivalence, so items mean the same; measurement equivalence, so scales behave the same; and sampling equivalence, so groups are comparably drawn. Equivalence first, comparison second — without it, a cultural difference may be only a methods artefact."],
["Why psychometric tests are suspect","Psychometric tests should not be used uncritically cross-culturally: items assume schooling, test familiarity, language and cultural content that vary across groups. A test valid in one culture is a hypothesis, not a fact, in another."]],
depth:[
["Indigenous psychologies","Emic work has grown into indigenous psychologies that theorise from local concepts rather than merely validating imports."],
["WEIRD samples","Much psychology rests on Western, educated, industrialised, rich, democratic samples; cross-cultural work tests how far findings travel."]]},
"decay-theory-forgetting":{
hook:"Memories fade with time — or do they fade because of what happens in between? Decay theory blames the clock; evidence blames interference.",
learn:[
["The forgetting curve","Decay theory holds that memory traces fade with time and disuse unless refreshed — forgetting as passive erosion. Ebbinghaus's forgetting curve, steep early loss then levelling, fits its shape, and relearning savings show traces persist below recall. Shape alone, however, does not prove mechanism."],
["Decay against interference","Evidence favours interference: what fills the interval matters more than time itself. Peterson and Peterson showed rapid forgetting of trigrams when rehearsal was blocked by counting, implicating displacement and interference rather than pure decay. Decay assumes autonomous processes — the trace fading by itself — and that phrase is the conceptually correct description."],
["The flawed key to learn around","A mapped item's official key called decay a two-factor theory; that label belongs to retroactive interference accounts, and the item is quarantined as flawed. Learn the concept correctly — decay is autonomous fading — and recognise the key's error if the item appears."]],
depth:[
["Short-term store debates","Decay versus interference remains live for working memory, with time-based loss hard to separate from intervening events."],
["Consolidation","Sleep and rehearsal stabilise traces; forgetting curves flatten when consolidation is allowed to work."]]},
"emotional-development":{
hook:"Babies smile and rage long before they can feel embarrassed. Emotional development layers self-conscious feelings onto basic ones as self-awareness arrives.",
learn:[
["Temperament, the starting style","Temperament — biologically based emotional and behavioural tendencies evident early in childhood — is the foundation: reactivity, soothability and activity level differ from the start and colour every later emotional milestone. Temperament is early, biological and constitutional, not learned style."],
["Sequence of expressions","Basic emotions appear first in infancy: happiness and joy early, anger and fear following in the first year as goals and strangers register. Self-conscious emotions such as embarrassment and envy require self-recognition, emerging in the second year; self-evaluative emotions such as pride, shame and guilt need internalised standards and come later still. Basic first, self-conscious later, self-evaluative last."],
["Self-awareness gate","The gate is self-awareness: a child who cannot yet recognise herself in a mirror cannot feel embarrassed at being seen. Development of emotion is therefore tied to development of self, and socialisation teaches display rules for when feelings may be shown."]],
depth:[
["Emotion regulation","Caregivers first regulate infant emotion externally; children gradually internalise strategies, a core developmental task."],
["Cultural display rules","Cultures differ in which emotions are encouraged and how openly, shaping expression more than experience."]]},
"epistemology":{
hook:"Before choosing a method, ask how knowledge is justified at all. Epistemology is the philosophy underneath methodology.",
learn:[
["Knower and known","Epistemology is the theory of knowing: how knowledge is produced and justified, and what relationship holds between knower and known. Objectivist epistemology separates knower from known — reality exists independently and methods should mirror it. Subjectivist and constructivist views treat knowledge as co-created between researcher and researched. Epistemology asks how we know, not which technique to use; that is methodology, which sits downstream."],
["Duhem-Quine thesis","The Duhem-Quine thesis holds that hypotheses are never tested alone but with auxiliary assumptions about instruments, conditions and background theory. A failed prediction therefore does not say which element failed. Tests need auxiliary assumptions — the point NET keys — and falsification is less clean than simple accounts suggest."],
["Scientific realism","Scientific realism argues mature theories are approximately true, supported by corroboration and the miracle argument: science's predictive success would be miraculous if its theories were false. Selective optimism replies that only the working parts of theories deserve belief."]],
depth:[
["Paradigms","Kuhn's paradigms show epistemology in action: communities share assumptions that define what counts as evidence."],
["Standpoint views","Feminist epistemologies argue social position affects what can be known, challenging the view from nowhere."]]},
"existential-phenomenology":{
hook:"Describe experience exactly as it is lived, before theory explains it away. Existential phenomenology makes the first person psychology's starting point.",
learn:[
["Brentano's starting point","Franz Brentano held that mental phenomena are intentional — every mental act is about something: perceiving is perceiving of, fearing is fearing of. Intentionality distinguishes the mental from the physical and grounds phenomenology's focus on consciousness as directed toward a world."],
["Husserl to existentialism","Husserl built phenomenology as disciplined description of consciousness, bracketing assumptions to reach the structures of experience and the Lebenswelt, the lived world. Existential thinkers — Kierkegaard and Nietzsche before the label, then Heidegger, Sartre and Merleau-Ponty — added freedom, choice, anxiety and becoming: existence is situated and self-making. Kierkegaard, Nietzsche and Husserl carry the mapped item together."],
["Place among paradigms","Phenomenology is not casual introspection; it is rigorous description with method. Among paradigms it stands against behaviourist objectivism, insisting lived experience, meaning and freedom are data psychology must not discard."]],
depth:[
["Phenomenological method in research","Interpretative phenomenological analysis applies the stance to interviews, examining how participants make sense of experience."],
["Existential therapy","Freedom, isolation, meaninglessness and death become therapeutic themes in existential approaches."]]},
"educational-achievement-factors":{
hook:"Achievement is not ability alone. Readiness, self-belief, attainable challenge and the ecology of home and school decide what ability becomes.",
learn:[
["Self-image and success experience","Self-image is vital to learning: children who see themselves as learners persist, attempt and recover from failure. Goal setting channels effort, and success experience builds the belief — but success follows challenge more than repetition; easy wins teach little, while mastered difficulty teaches capability. Attainable challenge is the productive zone."],
["School readiness and Head Start","School readiness — language, early number sense, self-regulation and health — determines how much a child profits from starting school. Head Start, the American early-childhood programme for disadvantaged children, boosts readiness and later success chances, showing readiness is malleable, not fixed endowment."],
["Home and school ecology","Home environment supplies books, conversation, expectations and stability; school supplies teaching quality and peer norms. Achievement factors are ecological: readiness plus self-belief plus challenge, inside supportive settings."]],
depth:[
["Expectancy effects","Teacher expectations can raise or depress achievement, partly by changing the challenge and feedback children receive."],
["Attribution retraining","Teaching children to attribute failure to effort and strategy rather than fixed ability improves persistence."]]},
"flow":{
hook:"A climber, a chess player, a surgeon: challenge exactly meets skill, self-consciousness vanishes and time bends. Csikszentmihalyi called it flow.",
learn:[
["The balance channel","Flow, optimal experience, arises when challenges and skills balance. Challenge far above skill produces anxiety; skill far above challenge produces boredom; flow runs in the channel between, and growth requires raising both. The state occurs during the activity itself, not in anticipation or memory."],
["Elements in sequence","Elements include clear goals, immediate feedback, balance of challenge and skill, merging of action and awareness, deep concentration, sense of control, loss of self-consciousness, transformation of time and an autotelic quality — the activity rewarding in itself. The mapped sequence runs goals, feedback, balance, merger, exclusion of distractions."],
["What flow is not","Internal talk does not describe flow; self-monitoring commentary is precisely what disappears. Flow is absorption, not relaxation — effort is high, awareness of effort low. That contrast is the standard NET discriminator."]],
depth:[
["Autotelic personality","Some people enter flow readily across settings, setting goals and seeking feedback even in dull environments."],
["Flow and addiction","The same absorption can capture people in gambling or gaming, where designed feedback loops exploit the state."]]},
"freud-founding-path":{
hook:"While Wundt timed reactions in a laboratory, Freud listened to patients talk. Psychology had two founding paths, and his was clinical.",
learn:[
["A founder beside Wundt","Sigmund Freud, born 6 May 1856 and died 23 September 1939, founded psychoanalysis as a clinical path parallel to Wundt's laboratory experimentalism. His data were free association, dreams, slips and symptoms, interpreted rather than measured. Dates are NET factual anchors; the clinical-versus-laboratory contrast is the conceptual one."],
["The system in brief","The system centres unconscious processes; the structural model of id, ego and superego; defence mechanisms managing conflict; and psychosexual stages of development. Phase sequences in his intellectual biography run through influences and breaks — Fechner's psychophysics in the background, Breuer's cathartic method, then Adler's and later Sullivan's departures from the movement."],
["Dates and phases NET asks","Expect questions on birth and death years, the founding contrast with Wundt, and ordering of associates. Freud's path made meaning and the unconscious psychology's business, whatever later verdicts on his evidence."]],
depth:[
["From neurology to talking cure","Freud began in neurology and hypnosis; free association replaced hypnosis as the route to repressed material."],
["Legacy and critique","Psychoanalysis shaped culture and therapy while its scientific status remains contested — influence and evidence are separate questions."]]},
"gestalt-approach-perception":{
hook:"A melody transposed to another key is still the same melody, though every note changed. Gestalt psychology begins with such wholes.",
learn:[
["Wholes before parts","The Gestalt approach explains perception by organisation principles inherent in the stimulus pattern: the whole is other than the sum of its parts. Founded by Wertheimer, Koffka and Kohler, it treats grouping, figure-ground segregation and constancy as primary acts of a structured perceptual field. Organisation first; the whole governs the parts, whose meaning depends on their place in it."],
["Gestalt qualities and isomorphism","Wertheimer's phi phenomenon in 1912 — apparent motion from two stationary lights — founded the approach by showing experience contains organisation no element list predicts. Gestalt qualities survive transposition, like melody across keys. Isomorphism proposed that perceptual organisation mirrors corresponding brain processes in structure."],
["Strength and limit","Gestalt describes organisation better than it explains mechanism: principles such as proximity and closure name regularities whose neural implementation later research supplied. Its lasting victory was making organisation, not sensation, perception's central problem."]],
depth:[
["Pragnanz","The law of good form holds perception organises toward the simplest, most stable structure conditions allow."],
["Modern descendants","Grouping principles live on in vision science, now tied to cortical circuitry Gestalt founders could only postulate."]]},
"gestalt-perspective-thinking":{
hook:"Stuck on a problem, then suddenly the whole situation reorganises and the solution stands out. Gestalt thinking is restructuring, not chaining.",
learn:[
["Task structure governs thought","The Gestalt perspective treats thinking as restructuring a problem situation until its organisation clicks — insight over association. Gestalt focuses on task nature and its influence: how the problem is structured determines whether thinking is productive or blind. Type-a thinking, in Wertheimer's terms, involves grouping and reorganization toward structural understanding, against rote application of learned procedures."],
["Wertheimer's productive thinking","Wertheimer's productive thinking contrasts understanding structure — why the parallelogram area formula works — with memorising steps that collapse when the problem changes slightly. Duncker's problems and Kohler's chimpanzees supplied evidence against trial-and-error chaining."],
["Insight as evidence","Sudden solution after impasse, with immediate transfer, is the signature of restructuring. Restructuring, not blind routine application, is the discriminator when options offer associationist alternatives."]],
depth:[
["Functional fixedness","Duncker's candle problem shows structure imprisoning thought until the box is regrouped as platform rather than container."],
["Teaching for structure","Instruction that exposes underlying relations produces transfer that drill on procedures does not."]]},
"hormonal-regulation":{
hook:"Nerves signal in milliseconds; hormones signal in minutes and hours, tuning whole systems. Behaviour is regulated by both clocks.",
learn:[
["Endocrine logic","Hormonal regulation works through endocrine feedback: glands release hormones into blood, target tissues respond, and feedback loops — usually negative — restore balance. The HPA axis runs hypothalamus to pituitary to adrenal cortex, releasing cortisol under stress. Hormones organise developing systems early in life and activate them later; organise early, activate later, feedback always."],
["Stress and sex hormones","The danger response releases epinephrine and norepinephrine from the adrenal glands, preparing fight or flight, while cortisol sustains energy mobilisation. Sex hormones such as testosterone and oestrogens modulate motivation and mood; oxytocin is linked to bonding. Hormones modulate probabilities, not dictate behaviour — context and learning decide expression."],
["Pheromones: hormones between bodies","Pheromones are emitted chemical signals affecting others of the same species — hormones between bodies. Their role is established in many animals and debated in humans, a caution NET reflects."]],
depth:[
["Circadian hormones","Melatonin and cortisol follow daily rhythms, tying hormonal regulation to sleep, alertness and mood."],
["Hormones and receptors","A hormone acts only where receptors exist; regulation can change by altering receptor sensitivity as well as hormone level."]]},
"insight-problem-solving":{
hook:"Kohler's chimpanzee, after failing with sticks, suddenly stacks boxes and climbs to the bananas. Insight is restructuring made visible.",
learn:[
["Gestalt evidence","Insight is sudden restructuring of a problem, producing the solution whole. Kohler's chimpanzees stacking boxes or joining sticks contrasted sharply with gradual trial-and-error learning: impasse, restructuring, sudden solution, and immediate transfer to similar problems. The Gestalt claim that insight learning is real is true; the reason sometimes offered, that it is merely internal trial-and-error, is keyed false."],
["Yerkes's sequence","Yerkes described phases in animal problem solving: survey of the situation, concentrated attention, trial, goal attention and a critical point where behaviour reorganises. Sequence questions use that order — survey, concentration, trial, goal attention, critical point."],
["Impasse and incubation","Incubation often precedes the click: setting a problem aside lets fixation decay so restructuring can occur. Insight feels sudden because the reorganisation, not its preparation, enters awareness."]],
depth:[
["Aha and memory","Solutions reached by insight are remembered better than those reached analytically, a useful study implication."],
["False insight","The feeling of sudden rightness can accompany wrong solutions; insight's confidence is not its accuracy."]]}
,
"item-writing":{
hook:"Statistics cannot rescue badly written items. Item writing is where a test is really made — blueprint first, items second, numbers later.",
learn:[
["From blueprint to draft","Item writing turns a construct definition and test blueprint into draft items: a clear stem, one defensible key, plausible distractors, and no clues from length, grammar or wording overlap. The blueprint specifies content areas and their weights before any item exists, so the pool covers the construct rather than the writer's favourite corners. Write roughly double the items needed; analysis will discard many."],
["Sequence NET asks","Construction order is item writing, try-out and item analysis, internal consistency and reliability estimation, then norming. The mapped sequence runs item writing, item analysis, internal consistency, test-retest. Reversing writing and analysis is the standard trap: you cannot analyse items that do not exist."],
["Balancing against acquiescence","For attitude and personality items, balanced keying — mixing positively and negatively worded items — offsets acquiescence, the tendency to agree regardless of content. Each item should ask one thing, at the reading level of the respondents, without double negatives."]],
depth:[
["Distractor craft","Good distractors attract the uninformed and repel the informed; a distractor nobody chooses does no work and should be replaced."],
["Cultural review","Items are screened for content that advantages one group — idioms, contexts, assumed experiences — before try-out."]]},
"leadership-effectiveness":{
hook:"The same leader triumphs in one setting and fails in another. Fiedler's answer: effectiveness is a match between style and situation, not a property of the person.",
learn:[
["Fiedler's contingency","Fiedler's contingency model holds leadership style relatively fixed — task-oriented or relationship-oriented, measured by the Least Preferred Coworker scale. Situation favourableness is set by three factors: leader-member relations, task structure and position power. Inborn traits are not a Fiedler factor; that option imports trait theory into a contingency model."],
["Change situation, not style","Task-oriented leaders excel in very favourable and very unfavourable situations; relationship-oriented leaders excel in moderately favourable ones. Since style is stable, effectiveness comes from fitting the situation to the leader — restructuring the task, strengthening position power, improving relations — rather than retraining personality. Match the leader to the situation's favour."],
["Transactional against transformational","Transactional leadership exchanges rewards for performance; transformational leadership transforms followers through vision, inspiration, intellectual stimulation and individualised consideration. The pair is matched against Fiedler in NET items, so keep the families separate."]],
depth:[
["Path-goal theory","House's model has leaders clarifying paths to goals and removing obstacles, adjusting style to follower and task — a flexible-style rival to Fiedler."],
["Leader-member exchange","LMX theory notes leaders form different quality relationships with different followers, with consequences for both."]]},
"learning-theories-school":{
hook:"Children learn by doing, inquiring and connecting feeling to knowing. Learning theory in school turns those verbs into timetable.",
learn:[
["Active inquiry in class","Applications of learning theories in school make learning active and inquiry-based: hands-on investigation, problems worth solving, feedback that informs. Thorndike's law of effect — behaviour followed by satisfying consequences is strengthened — underlies reinforcement in classrooms, while intrinsic motivation grows when tasks are relevant and autonomy is real. Hands-on inquiry combines law of effect with intrinsic motivation."],
["Confluent education","Confluent education integrates cognitive learning with emotional experience in one process: knowing and feeling are taught together rather than in separate periods. The term is the NET anchor — confluent means flowing together."],
["Theory to timetable","The law of exercise — repetition strengthening connections — is the planted neighbour: drill has a place, but the applied emphasis is meaningful doing over mechanical repetition. Behaviourist, cognitive and humanistic applications differ in what the teacher arranges: consequences, structures for discovery, or conditions for growth."]],
depth:[
["Discovery and guidance","Pure discovery can overload novices; guided inquiry with worked examples usually teaches more, a refinement of active learning."],
["Transfer","School learning aims at transfer beyond the classroom; varied practice contexts help knowledge travel."]]},
"long-term-memory":{
hook:"You can remember a childhood street for seventy years and forget why you entered a room. Long-term memory is a vast shelf with a fragile index.",
learn:[
["Capacity, duration, divisions","Long-term memory is the vast, enduring store: capacity effectively unlimited, duration potentially lifelong. It divides into declarative memory — episodic memory for events and semantic memory for facts, both consciously accessible — and non-declarative memory, including procedural skills and priming. Organisation through schemas, networks and hierarchies provides the retrieval machinery."],
["Hippocampus and H.M.","The hippocampus is required to form new declarative long-term memories. Patient H.M., after hippocampal removal, could not form new episodic memories yet learned new skills normally — proving the declarative and non-declarative systems separate. Old memories survived, so the hippocampus forms rather than stores them permanently."],
["How information gets in","Elaborative, deep processing builds durable traces: connecting new material to meaning, examples and prior knowledge beats maintenance rehearsal. Retrieval practice strengthens the index, which is why testing teaches."]],
depth:[
["Consolidation","Memories stabilise over time, especially during sleep, becoming less hippocampus-dependent — systems consolidation."],
["Forgetting as access failure","Much long-term forgetting is retrieval failure: the trace persists, the route to it is lost, and cues can restore it."]]},
"mean-median-mode":{
hook:"One billionaire joins a room of teachers and the mean income soars while nobody got richer. Three centres, three logics — skew separates them.",
learn:[
["Three centres, three logics","The mean is the sum of scores divided by their number, using every score. The median is the middle value of ordered scores, using position; with an even count, average the two middle values. The mode is the most frequent value. In a normal distribution all three coincide at the centre."],
["Skew order and choice","Under skew they separate in fixed order. Positive skew, a long tail of high scores, gives mode less than median less than mean, because extreme scores pull the mean toward the tail while leaving the median nearly untouched. Negative skew reverses the order. With extreme scores or skewed income-like data, report the median."],
["The mapped computation","Computation items test care: order the scores before taking the median, average the middle pair for even counts, and remember the mode can be absent or multiple. Mean uses every score; median uses position — that sentence answers most conceptual options."]],
depth:[
["Trimmed mean","Discarding extreme scores before averaging gives a compromise centre, robust yet using most data."],
["Centre needs spread","A centre without a spread measure misleads; report standard deviation or interquartile range alongside."]]},
"milgram-obedience":{
hook:"A man in a lab coat says the experiment requires you to continue. Sixty-five percent of ordinary people shocked a screaming stranger to the maximum voltage.",
learn:[
["The baseline finding","In Milgram's 1963 obedience experiment, participants cast as teachers administered escalating shocks to a learner for wrong answers, urged on by an experimenter. Sixty-five percent reached the maximum 450 volts in the baseline condition, despite the learner's protests and then silence. Milgram, not Asch or Sherif, studied obedience: Asch studied conformity, Sherif norm formation."],
["Variations that moved obedience","Obedience fell when the victim was closer and visible, when the authority was remote or less legitimate, and sharply when peers defied the experimenter first. It rose in prestigious settings. The variations show obedience is situational, not a fixed trait of cruel people."],
["Agentic state and ethics","Milgram proposed an agentic state: participants shift responsibility upward to the authority, seeing themselves as instruments. The study's deception and distress transformed research ethics, requiring debriefing and protection from harm."]],
depth:[
["Engaged followership","Later readings argue participants identified with the scientific cause rather than blindly obeying — obedience as followership, not automatism."],
["Modern replications","Partial replications with safeguards find comparable obedience at lower voltages, suggesting the phenomenon endures."]]},
"motivation-theories-school":{
hook:"One classroom ranks fixed ability; another treats ability as growing. Motivation theory predicts which children persist after failure — and which give up.",
learn:[
["Mastery against performance","Mastery-oriented learners pursue understanding and improvement, believing ability is improvable through effort and strategy. Performance-oriented learners pursue looking able and avoiding looking unable, treating ability as fixed. Worthlessness after failure marks performance orientation: if ability is fixed and you failed, you are the problem. Mastery classrooms produce persistence; ranking classrooms produce helplessness in all but the top."],
["What motivates learning","Motivating factors include the nature of the task itself, knowledge of results — feedback showing progress — and reinforcement. Attribution retraining teaches students to explain outcomes by effort and strategy, and self-efficacy, belief in capability for the task, predicts choice and persistence. Ability grows; effort explains outcomes — the mastery message."],
["Designing motivated classrooms","Design follows theory: tasks with attainable challenge, feedback about strategy rather than person, private rather than public comparison, and goals framed as learning. Feedback design is motivation design."]],
depth:[
["Dweck's mindsets","Growth and fixed mindsets generalise the mastery-performance distinction into beliefs about intelligence itself."],
["Goal structures","Classroom goal structures — how success is defined and rewarded — shape individual goals more than exhortation does."]]},
"multiple-correlation":{
hook:"Predict exam success from study hours, prior knowledge and sleep together. Multiple correlation gives one number for the whole team's prediction.",
learn:[
["Best combination, single number","Multiple correlation, R, is the correlation between a criterion variable and the best linear combination of two or more predictors, weights chosen to maximise prediction. One criterion, many predictors, one R. It is the foundation of multiple regression, where the combination becomes a prediction equation."],
["Square and root, both directions","R runs from 0 to 1, never negative, because the combination is oriented to predict positively. R squared is the proportion of criterion variance the predictors account for jointly. So 49 percent explained means R equals .70, and R of .65 means 42.25 percent explained — NET computes in both directions, so practise squaring and rooting."],
["Joint against individual","Predictors share variance, so joint R squared is less than the sum of individual contributions; adding predictors always raises R in the sample, which is why adjusted R squared corrects for shrinkage when generalising."]],
depth:[
["Multicollinearity","Highly correlated predictors make individual weights unstable even while overall prediction stays sound."],
["Stepwise caution","Letting algorithms select predictors capitalises on chance; theory-led entry generalises better."]]},
"neuron-functions":{
hook:"A neuron sums thousands of whispers and shouts, and if the total crosses threshold, fires one standard pulse. Receive, integrate, fire, transmit.",
learn:[
["Integration at the hillock","Neuron functions are reception, integration, conduction and transmission. Excitatory postsynaptic potentials, EPSPs, push toward firing; inhibitory postsynaptic potentials, IPSPs, push away; both sum spatially and temporally at the axon hillock. If threshold is crossed, an action potential — all-or-none — carries the signal to the terminals, where transmitter release passes it to the next cell."],
["Rate coding and fuel","Intensity is coded by firing frequency, not impulse size: a stronger stimulus produces faster firing, not a bigger spike. Refractory periods cap the rate. Adult neurons rely heavily on glucose for fuel, one reason the brain is so vulnerable to its interruption."],
["Teplov and transmarginal inhibition","Teplov's work on nervous system properties and transmarginal inhibition — protective inhibition under excessively strong stimulation — belongs to the individual-differences tradition in Russian psychophysiology, tested as a named association."]],
depth:[
["Myelin and speed","Myelin sheaths let impulses jump between nodes, multiplying conduction speed — structure serving function."],
["Synaptic plasticity","Synapses strengthen and weaken with use, the cellular basis on which learning is built."]]},
"perceptual-styles":{
hook:"Find the hidden figure inside the complex pattern: some people dissect it out at once, others see only the whole scene. Witkin made that difference a dimension.",
learn:[
["Witkin's dimension","Perceptual styles are habitual ways of perceiving, classically Witkin's field dependence-independence dimension. Field-independent perceivers analyse and disembed figure from ground using internal cues; field-dependent perceivers take the whole scene and are swayed by its frame, as in judging verticality inside a tilted room. The embedded-figures test measures disembedding directly."],
["Style as cognitive bridge","The dimension bridges perception and cognition: field independence correlates with analytical restructuring in problem solving, field dependence with social attentiveness. It is an analytical skill, not intelligence or eyesight, and neither pole is simply better — each suits different tasks."],
["What shapes the perceptual process","Styles, learning and motives shape perception. Personality types as fixed categories do not belong in that list; style is a manner of processing, not a type of person."]],
depth:[
["Development and culture","Field independence increases with age and with schooling that rewards analysis; cultures differ in average style."],
["Learning styles caution","Style matching in teaching has weak evidence; perceptual style is real, its classroom prescriptions less so."]]},
"phi-coefficient":{
hook:"Two yes-or-no variables, one two-by-two table. Phi is the correlation for that smallest possible dataset.",
learn:[
["The 2x2 association","The phi coefficient measures association between two true dichotomies in a 2 by 2 contingency table — treatment or control against recovered or not, for example. Two true dichotomies: phi. One dichotomy with a continuous variable is point-biserial instead, and the match between coefficient and variable types is the NET test."],
["Derived from chi-square","Phi equals the square root of chi-square divided by n, and equals Pearson's r computed on 0/1 codes. It serves as the effect size for chi-square tests of two nominal variables. Phi and the contingency coefficient are the chi-square-derived family in match items."],
["Margins matter","Unequal margins cap phi below 1: if group sizes differ greatly, even perfect association cannot reach the maximum, so comparing phi across tables needs care."]],
depth:[
["Cramer's V","For larger tables, Cramer's V generalises phi, adjusting for table dimensions."],
["Odds ratios","Medical research often prefers odds ratios for 2 by 2 tables, answering a slightly different question."]]},
"post-traumatic-growth":{
hook:"Some survivors of trauma report not just recovery but enlargement: closer relationships, new possibilities, a deeper appreciation of life. Growth can coexist with pain.",
learn:[
["Five domains","Post-traumatic growth, described by Tedeschi and Calhoun, is positive change arising from struggling with trauma across five domains: relating to others, new possibilities, personal strength, spiritual change and appreciation of life. Creativity is not one of the five — the planted intruder. Relationships strengthen and self-views improve in the characteristic reports."],
["Characteristics keyed","Growth arises from the struggle with shattered assumptions, not from the trauma itself, and it coexists with distress rather than replacing it. It is not recovery to baseline and not mere resilience, which is bouncing back; growth is building beyond the previous level in some domains while still suffering in others."],
["Growth against resilience","Resilient people may show little growth precisely because their assumptions were not shattered. Deliberate rumination — reflecting to rebuild meaning — predicts growth better than intrusive rumination alone."]],
depth:[
["Measurement caution","Self-reported growth can reflect coping illusions; longitudinal and informant measures test its reality."],
["Clinical stance","Therapists can support meaning-making without prescribing growth, which imposed becomes another burden."]]},
"power-analysis":{
hook:"A study too small to detect its effect wastes everyone's time. Power analysis plans sample size before the data, not excuses after.",
learn:[
["Definition and the four levers","Statistical power is the probability of rejecting a false null hypothesis: power equals 1 minus beta, where beta is the Type II error rate. Power rises with larger sample size, larger effect size, higher alpha and less variability in measurement. Those four levers are the whole mechanics; any option outside them is suspect."],
["The two-tailed trap","Two-tailed tests do not raise power; splitting alpha across both tails lowers power for an effect in either direction compared with a justified one-tailed test. NET plants two-tailed as a power-raiser — reject it."],
["A priori against post-hoc","Plan n a priori from desired power, alpha and expected effect size. Post-hoc power computed from the observed effect adds nothing beyond the p-value already obtained. Underpowered studies also exaggerate the effects they do find, distorting literatures."]],
depth:[
["Effect size estimation","Power analysis is only as honest as its expected effect; optimistic guesses produce underpowered studies with good paperwork."],
["Replication crisis link","Chronically low power is a central explanation for non-replicating findings across psychology."]]},
"psychoanalytic-motivation":{
hook:"Beneath polite behaviour, Freud saw instincts pressing for discharge and a mind negotiating truces. Motivation, in this account, is tension management.",
learn:[
["Tension and discharge","The psychoanalytic approach drives behaviour by instincts seeking discharge under the pleasure principle, checked by the reality principle. The keyed trio of concepts is homeostasis, hedonism and instincts: tension builds, discharge pleases, balance returns — tension-reduction in psychodynamic dress, largely unconscious. The word drives is excluded in the mapped item as Hull's term, a vocabulary boundary NET enforces."],
["Anatomy of an instinct","Freud's instinct has a source in bodily excitation, an impetus or pressure, an aim of satisfaction and an object through which the aim is achieved. Objects can be substituted, which is how instincts get redirected into work, art and relationships — sublimation."],
["Eros against Thanatos","Later Freud opposed Eros, the life instinct binding and creating, to Thanatos, the death instinct toward dissolution and aggression. Motivation becomes a battleground of two great drives rather than one."]],
depth:[
["Defence as motivation","Defence mechanisms are motivated distortions: the ego protects itself from anxiety by editing awareness."],
["Modern psychodynamics","Contemporary versions emphasise relationships and attachment over discharge, revising Freud's hydraulics."]]},
"purpose-of-research":{
hook:"Describe, explain, predict, control: research purposes form a ladder, and theory is what lets psychology climb it.",
learn:[
["Four purposes, one ladder","Research in psychology serves linked purposes — description of behaviour and mental processes, explanation of why they occur, prediction of future behaviour, and control or influence over outcomes. Each rung presupposes the ones below: control without explanation is guesswork, prediction without description is empty."],
["Basic, applied, exploratory","Basic research builds theory for its own sake; applied research solves practical problems. Exploratory studies map new territory, descriptive studies portray it accurately, explanatory studies test why phenomena happen. Purposes keyed in items include explaining phenomena, filling gaps in knowledge and resolving contradictions between findings."],
["What theory does for research","Theory organises disjointed observations into a coherent account — its synthesizing function — and generates new hypotheses, its heuristic function. Research without theory collects facts; theory without research collects opinions."]],
depth:[
["Programmes of research","Purposes unfold across programmes, not single studies: description in one decade enables explanation in the next."],
["Action research","Practitioner research cycles between action and reflection, serving control and understanding together."]]},
"questionnaires":{
hook:"A questionnaire is only as good as its items. Ask one thing, clearly, and pilot it — or collect confident answers to questions nobody understood.",
learn:[
["Open against closed","Questionnaires are written sets of items respondents complete themselves. Closed items — fixed alternatives, checklists, scales — quantify easily and suit large samples. Open-end items capture free wording and reasons, typically a few dozen words, at the cost of coding effort. A questionnaire is an instrument, not a design: a survey is the design that may use one."],
["What the question asks","Items differ by what they ask: factual questions about behaviour or background, opinion questions about attitudes, knowledge questions testing information, and motivation questions asking why — why did you go is a motivation question. Matching item type to research purpose is the tested skill."],
["Writing items that work","Good items ask one thing, avoid leading or double-barrelled phrasing, use the respondents' language and offer balanced response options. Pilot every item; one idea per item. Ambiguity discovered in piloting is cheap, in the main study fatal."]],
depth:[
["Response biases","Acquiescence, social desirability and extreme responding distort answers; balanced wording and anonymity reduce them."],
["Mode effects","Paper, online and interviewer-administered questionnaires elicit different candour, especially on sensitive topics."]]},
"rules-of-concept-formation":{
hook:"What makes something a chair, a bachelor, an office? Classical concept theory answers: a set of essential features, combined by rules.",
learn:[
["What a concept is","A concept is a mental grouping of similar objects, events or people. The classical view holds concepts are defined by necessary and sufficient features: each feature must be present, and together they guarantee membership. Asked for the office concept, the classical answer lists all essential features — workspace, function, furnishings — rather than giving examples."],
["Classical rule types","Features combine by rules of rising complexity: affirmative rules use one feature; conjunctive rules require features together; disjunctive rules allow either; conditional rules make membership depend on relations between features. Concept-formation experiments, from Bruner onward, had learners discover such rules from examples and feedback."],
["Limits: prototypes","Real concepts are fuzzy: games and birds lack defining features all members share, and typicality varies. Prototype and exemplar theories replaced strict rules for natural concepts, while classical rules survive for technical and legal definitions."]],
depth:[
["Hypothesis testing in learning","Bruner's participants tested hypotheses about rules, showing concept formation as active inference, not passive association."],
["Concepts and language","Words stabilise concepts and transmit them, letting one generation's categories scaffold the next."]]},
"situational-media-aggression":{
hook:"Heat, alcohol, a weapon in view, violent screens: aggression is loaded by situations, and cultures set how often the trigger is pulled.",
learn:[
["Situational triggers","Situational influences on aggression include heat, crowding, alcohol disinhibition, frustration and weapons cues — the weapons effect, where merely seeing a gun raises aggressive thoughts and behaviour. Aversive conditions prime hostile affect, which cues and norms then direct or restrain."],
["Media and contagion","Violent media can prime aggressive scripts, desensitise viewers and teach that aggression pays. Repeated media presentation raising the occurrence of an act is the contagion effect conceptually; a mapped item's official key said frequency effect, which is flawed — learn contagion and note the key."],
["Culture sets the level","Borowitz's point, keyed in items, is that aggression rates vary tremendously across societies. Norms and socialisation set the level, not fixed instinct alone: cultures of honour license retaliation, others ritualise restraint."]],
depth:[
["General aggression model","Person and situation inputs feed hostile cognition, affect and arousal, then appraisal decides the act — an integrative framework."],
["Alcohol myopia","Alcohol narrows attention to immediate provocations, weakening restraint cues — a situational amplifier."]]},
"social-loafing":{
hook:"Pull a rope alone and you strain; pull with a team and, measurably, you slacken. Pooled effort hides individual shirking.",
learn:[
["Definition and Ringelmann","Social loafing is reduced individual effort on additive group tasks where contributions pool and are not identifiable, so group output falls short of potential. Ringelmann's rope-pulling showed each added puller contributed less; Latane's experiments, with shouting and clapping, established process loss experimentally. Additive tasks, where outputs sum, show loafing most."],
["Why it happens","Identifiability and evaluation reduce loafing: when individual contributions can be seen and judged, effort returns. Dispensability — my effort will not matter — and free-riding on others' work also drive it. Cohesive groups with meaningful tasks loaf less."],
["Against facilitation","Process loss mirrors social facilitation: presence of others energises simple, well-learned individual performance but dilutes pooled, unidentifiable effort. Which effect appears depends on task structure and identifiability — the NET contrast."]],
depth:[
["Sucker effect","People who expect others to loaf reduce their own effort to avoid being exploited, spreading the loss."],
["Design remedies","Small groups, individual accountability and unique contributions restore effort in teams and classrooms."]]},
"stages-of-problem-solving":{
hook:"Prepare, step away, and the answer arrives in the bath. Wallas mapped problem solving's stages a century ago; the sequence still gets tested.",
learn:[
["Wallas's four stages","Wallas's classic account runs preparation, gathering information and trying approaches; incubation, setting the problem aside while unconscious work continues; illumination, the sudden insight; and verification, testing the solution. Incubation never opens the sequence and verification closes it — order traps NET sets."],
["Sternberg's cycle","Sternberg's problem-solving cycle expands the work: problem identification, definition, strategy formulation, organisation of information, allocation of resources, monitoring and evaluation. It is a cycle rather than a line, since evaluation can send the solver back to redefine the problem."],
["Using stages diagnostically","Stages diagnose stuckness: no preparation means missing knowledge, no incubation means fixation, no verification means accepting the first plausible answer. Each stage suggests its own remedy."]],
depth:[
["Incubation evidence","Meta-analyses find modest incubation benefits, larger when preparation was thorough and the break is undemanding."],
["Expert cycles","Experts monitor and redefine problems more than novices, who rush to strategy and stay there."]]}
,
"stigma-marginalisation":{
hook:"Pity keeps the stigmatised person below you; advocacy stands beside them. The empowerment model chooses the second stance.",
learn:[
["Stigma into marginalisation","Stigma and marginalisation mark groups for exclusion through devalued identity, restricted resources and discrimination. Marginalisation is the process and position — being pushed to society's edge in work, housing, care and voice — and it is conceptually related to discrimination, its behavioural engine. Stigma supplies the justification, marginalisation the result."],
["Social empowerment model","The social empowerment model answers with collective and personal self-advocacy rather than charity or pathology labels: people speaking for themselves, organising, and claiming rights. Advocacy over pity. Being gay or lesbian is not pathological — psychology's own history, removing homosexuality from disorder lists, is the standing example of stigma corrected."],
["Psychology's role","Psychology contributes minority-stress research, documenting how stigma gets under the skin, and interventions that build collective efficacy. The target shifts from fixing marked individuals to changing marking systems."]],
depth:[
["Internalised stigma","Marginalised people may absorb society's verdict, damaging self-esteem; empowerment work directly counters that internalisation."],
["Intersectionality","Marginalisations compound — caste, gender, disability and poverty together exclude more than each alone."]]},
"educational-testing-settings":{
hook:"Place the child, diagnose the difficulty, evaluate the teaching: tests in schools do real jobs, and high stakes demand fairness.",
learn:[
["Jobs tests do in schools","In educational settings tests guide admission, placement, diagnosis of learning difficulties and evaluation of teaching, using achievement, aptitude, intelligence and diagnostic batteries. Placement and diagnosis, not labelling, is the legitimate purpose. Achievement tests are curriculum-valid, measuring what was taught; mastery tests are criterion-referenced, judging against a standard rather than other students."],
["Criticism of entrance testing","Hoffman's criticism of college entrance testing held that such tests favour the shrewd test-taker and harm recognition of genuine merit — cleverness at items substituting for the qualities education values. The criticism frames fairness review: accommodations, multiple measures rather than a single score, and validity evidence for each use."],
["Examiner variance","Examiner variance falls as interscorer reliability rises: when scorers agree, who marked the script matters less. Standardised administration and scoring rubrics exist to shrink that variance in high-stakes decisions."]],
depth:[
["Diagnostic teaching","Diagnostic tests locate specific skill gaps so teaching can target them — assessment for learning, not only of it."],
["Consequential validity","A test's social consequences, who gets placed where, are part of its validity, not an afterthought."]]},
"cognitive-revolution":{
hook:"Behaviourism banished the mind from psychology. In the 1950s and sixties, attention, memory and language forced their way back — with the computer as metaphor.",
learn:[
["Against the ban on mind","The cognitive revolution restored internal mental processes — attention, memory, language, problem solving — to scientific psychology after behaviourism had banished them as unobservable. Chomsky's attack on Skinner's account of language, Miller's work on memory capacity and Broadbent's attention models were landmark breaches. Mind returned as a scientific subject."],
["Information processing","Information-processing models are the signature: mind as a system receiving input, encoding, storing, transforming and retrieving information, often using the computer as metaphor. Flowcharts of boxes and arrows made mental structures respectable objects of experiment, measurable through reaction time and error patterns."],
["Rooted in structuralism?","The revolution recovered questions structuralism had asked about mental content, with experimental rigour structuralism lacked. Learning research continued; behaviourism was displaced gradually, not refuted in a day. Thinking about the world, not overt behaviour only, became psychology's centre again."]],
depth:[
["Cognitive neuroscience","Imaging later fused the revolution with brain science, mapping processes onto systems."],
["Embodied challenge","Newer views push back on pure computation, insisting cognition is embodied and situated — the revolution's own successor debate."]]},
"variables":{
hook:"Vary one thing, measure another, and make sure nothing else varies with it. Variables and their roles are the grammar of experiments.",
learn:[
["Roles, not essences","A variable is any characteristic that can take different values across people, settings or time. The independent variable is manipulated or presumed cause; the dependent variable is the measured outcome. Roles are assigned by the design, not essences of the things themselves — anxiety can be an independent variable in one study and dependent in another. IV varied, DV measured."],
["What can be a DV","Age cannot be a dependent variable in an experiment, since it cannot be an outcome of manipulation; it can be an independent or grouping variable. Learning studies use dependent variables such as response probability, latency and trials to extinction — each an operational definition of learning."],
["Extraneous to confounding","An extraneous variable becomes a confound when it varies systematically with the independent variable, offering a rival explanation. Random assignment, control conditions and standardisation exist to keep extraneous variables from confounding."]],
depth:[
["Operational definitions","A variable enters research through its operational definition — the exact procedure that produces its values."],
["Mediator and moderator","Mediators explain how an effect travels; moderators specify when it is stronger — refinements beyond IV and DV."]]},
"variance-standard-deviation":{
hook:"How spread out are the scores? Variance answers in squared units nobody can picture; standard deviation roots it back into score units.",
learn:[
["Why square, why root","Variance is the mean squared deviation from the mean: subtract the mean from each score, square the deviations so positives and negatives do not cancel, and average. Standard deviation is its square root, returning spread to the original units. SD speaks in score units; variance in squared units — which is why SD is reported and variance computed with."],
["N against n-1","Population variance divides by N. The sample estimate divides by n minus 1, correcting the underestimate that comes from using the sample mean, which sits closer to sample scores than the population mean does. Sample variance divides by n-1, not n — the computational trap NET sets."],
["Homogeneity of variance","Similar standard deviations across groups support homogeneity of variance, the assumption group-comparison tests require. Wildly different spreads warn that a pooled error term will mislead."]],
depth:[
["Degrees of freedom","The n-1 divisor reflects degrees of freedom lost estimating the mean — one parameter spent, one divisor reduced."],
["SD and the normal curve","In normal distributions, fixed proportions fall within one, two and three standard deviations — spread becomes interpretable."]]},
"associationism-thought":{
hook:"Idea calls idea: the smell of rain summons childhood, which summons a face. Associationism made that chaining the engine of all thought.",
learn:[
["Compounding thought","Associationism explains thought as chains of associated ideas, one calling up another by contiguity, similarity and frequency, from British empiricists through Ebbinghaus to early behaviourism. Complex ideas are compounds of simple ones, built by association the way molecules build from atoms."],
["Association laws","James Mill's mental mechanics held that elements keep their identity in compound ideas, as forces combine in physics. John Stuart Mill's mental chemistry held ideas lose identity in fusion, as chemical compounds show properties their elements lack — mind analogous to chemical laws, the assertion-reason item's key. Mechanics keeps identity; chemistry fuses it."],
["Against Gestalt","Gestalt restructures; associationism compounds. Where associationists added elements, Gestalt insisted organisation transforms them. Spreading activation in modern network models is associationism's computational descendant."]],
depth:[
["Ebbinghaus","Nonsense syllables stripped meaning away to study association formation and forgetting in pure form."],
["Conditioning as association","Classical conditioning is associationism behaviouralised: stimulus-stimulus links formed by contiguity and predictiveness."]]},
"biofeedback":{
hook:"Watch your own muscle tension as a tone that falls when you relax. Biofeedback makes the invisible visible so it can be learned.",
learn:[
["Feedback loop","Biofeedback displays physiological signals — muscle tension, heart rate, brain waves, skin temperature — in real time, so involuntary processes come under voluntary control through feedback and practice. It is operant learning applied to the body: knowledge of results lets the learner discover which internal adjustments move the signal. See the signal, learn the lever."],
["Keyed statements","The mapped item keys accurate feedback, behaviour modifiable through it, and involuntary processes brought toward voluntary control. It excludes component of polygraphy: biofeedback is training, not lie detection, though both record physiology."],
["Applications","Uses include tension headache and migraine, anxiety, chronic pain and rehabilitation of muscle control after injury. Effects are modest and skill-like, improving with practice and transferring as the display is faded."]],
depth:[
["Neurofeedback","Brain-wave feedback aims at attention and epilepsy applications, with evidence still being sorted from placebo."],
["Interoception","Biofeedback trains interoceptive awareness — sensing internal states — which anxiety often distorts."]]},
"biological-determinants-personality":{
hook:"Identical twins resemble each other in personality more than fraternal twins do. Genes load the temperament; life aims it.",
learn:[
["Twin evidence","Biological determinants — heredity, temperament, physique, endocrine and nervous-system factors — bias personality from birth. Monozygotic twins correlate more than dizygotic twins for extraversion and neuroticism, keyed as evidence of genetic basis, since identical twins share all genes and fraternal twins half. Heritability estimates for major traits run around half the variance."],
["Temperament first","Temperament is the early heritable core: reactivity, activity and emotionality visible in infancy, later elaborated by experience into adult personality. Sheldon's somatotype theory linked physique to temperament — historically noted, weakly supported. Influence is not determinism; genes bias probabilities within environments."],
["Field's three questions","Personality psychology itself addresses human universals, what all people share; individual differences, how they vary; and uniqueness, what makes each person singular. Biological determinants speak mainly to the second."]],
depth:[
["Gene-environment interplay","Genes influence which environments people seek and evoke, so nature and nurture arrive correlated, not separate."],
["Molecular findings","Single-gene effects on personality are tiny; polygenic scores capture small fractions of variance so far."]]},
"bipolar-disorders":{
hook:"Mood swings to both poles: depression's depths and mania's expansive, energised heights. The pattern, not a single episode, defines the disorder.",
learn:[
["Mania defined","Bipolar disorders alternate manic or hypomanic episodes with depression. Mania is elevated, expansive or irritable mood with increased energy and activity, reduced need for sleep, pressured speech, grandiosity and risky involvement, causing marked impairment. Elevated mood plus increased energy is the definitional core NET keys."],
["I against II","Bipolar I requires at least one full manic episode. Bipolar II requires hypomania — a milder elevation without marked impairment or psychosis — plus major depression. Hypomania lacks marked impairment; that severity line separates the two types."],
["The mapped match","The neighbouring match keys panic to heightened awareness of emotion-specific stimulus, schizophrenia to delusion and hallucination, and ADHD to frontal-striatal implication. Match signatures precisely across disorders."]],
depth:[
["Course and treatment","Mood stabilisers such as lithium prevent episodes; psychological work targets sleep regularity and early-warning signs."],
["Creativity link","Mild elevation is associated with creative output in some studies, complicating patients' feelings about treatment."]]},
"cancer-psychology":{
hook:"Psychology does not kill cancer cells. It helps the person with cancer live, cope, adhere and decide — and that is a large contribution.",
learn:[
["What care achieves","Psychological care in cancer improves quality of life and emotional wellbeing alongside medical treatment — the mapped key. It excludes positive biological changes and killing carcinogenic cells: overstated claims are the trap. Honest scope is evidence discipline."],
["Psychology across pathway","Psychology's targets span the pathway: screening behaviour and early detection, adjustment to diagnosis, adherence to demanding treatment, coping with pain and fatigue, family support, survivorship fears and end-of-life care. Psycho-oncology is the organised specialty."],
["Evidence discipline","Interventions such as cognitive-behavioural and meaning-centred therapies show reliable benefits for distress and quality of life. Survival benefits remain unproven, and claiming them misleads patients."]],
depth:[
["Screening psychology","Fear, embarrassment and fatalism suppress screening; tailored communication raises uptake more than information alone."],
["Caregivers","Partners and family carry distress comparable to patients'; support must include them."]]},
"career-guidance-testing":{
hook:"Interests, aptitudes and occupational information, timed across a lifespan: career guidance matches person to work without issuing verdicts.",
learn:[
["Super's stages","Donald Super's life-span theory sequences career development as Growth, Exploration, Establishment, Maintenance and Decline — the mapped order. Career is a developing self-concept enacted over life, not a single choice made at eighteen. Guidance therefore differs by stage: exploration needs breadth, establishment needs consolidation."],
["Matching machinery","Guidance combines interest inventories such as Strong and Kuder, aptitude and personality assessment, values clarification and occupational information. Holland's RIASEC model types persons and environments as realistic, investigative, artistic, social, enterprising and conventional; congruence between type and environment predicts satisfaction and persistence."],
["Process, not verdict","Guidance is exploration, not verdict: tests inform a counsellee's own decision-making rather than assigning a job. Interests plus aptitudes plus information, interpreted with the person, is the formula."]],
depth:[
["Career adaptability","Modern extensions emphasise adaptability — concern, control, curiosity, confidence — for changing labour markets."],
["Cultural fit","Family expectations and economic constraint shape choices in collectivist settings; guidance must work with, not against, them."]]},
"causes-psychopathology":{
hook:"No single cause explains mental disorder. Vulnerability meets stress, across biological, psychological and social levels at once.",
learn:[
["Three model families","Causes of psychopathology span model families: biological models of the nervous system going awry — genetics, neurotransmitters, brain structure; psychological models of intrapsychic conflict and of learning dysfunctional behaviour; and social models of stress, family and culture. The mapped item keys nervous system, intrapsychic conflicts and learned dysfunction, excluding social conflicts and indulgence in religion as its stated options."],
["Diathesis-stress","Diathesis-stress combines them: a predisposition, genetic or experiential, plus a stressor produces disorder. Neither alone is usually sufficient, which explains why the same stressor breaks one person and not another, and why the same vulnerability stays silent for years."],
["Causal humility","Biopsychosocial, not single-cause, is the standing position. Causes also maintain as well as originate: avoidance maintains anxiety whatever started it, and treatment often targets maintenance."]],
depth:[
["Gene-environment correlation","Vulnerable people may select or evoke stressful environments, tangling cause and effect."],
["Protective factors","Support, coping skill and meaning buffer diathesis; causes include absences of protection."]]},
"child-abuse":{
hook:"Harm by act or by omission: abuse and neglect both derail development, and both demand recognition before rescue.",
learn:[
["Four forms","Child abuse spans physical abuse, sexual abuse, emotional abuse and neglect. Neglect is abuse by omission — failure to provide food, care, supervision or emotional responsiveness — and is the commonest form. Emotional abuse, chronic belittling and rejection, leaves no marks and deep effects."],
["Consent and law","Minors cannot legally consent to sexual activity; statutory rape concerns sexual activity with a minor below the age of consent, and the mapped item keys forcible intercourse with a resisting minor among its options. Law and psychology agree: the child's apparent compliance is not consent."],
["Developmental impact","Abuse disrupts attachment and stress regulation, with consequences across the lifespan for mental health, relationships and physical health. Early, stable, supportive relationships buffer but do not erase risk."]],
depth:[
["Disclosure","Children disclose gradually and may retract under pressure; believing, calm responses protect both child and evidence."],
["Intergenerational patterns","Abused children are at raised risk of later difficulties, but most do not abuse their own children — cycles are probabilities, not destinies."]]},
"cognitive-dissonance-theory":{
hook:"Pay someone a trivial sum to lie about a boring task and they convince themselves it was interesting. Inconsistency hurts; attitude change relieves it.",
learn:[
["Forced compliance","Festinger's cognitive dissonance theory holds that inconsistency between cognitions, or attitude and behaviour, creates aversive arousal motivating change. In forced-compliance experiments, participants paid a small amount to tell others a dull task was enjoyable later rated it more enjoyable than those paid generously. Small payment, more attitude change: little external justification leaves dissonance to be resolved by changing the attitude."],
["Reduction routes","Dissonance reduces several ways: changing a cognition, adding justifying cognitions, reducing the importance of the inconsistency, or changing behaviour. The mapped item excludes the claim that reduction works only by adding justifying cognitions. Increased cortical activity accompanies the arousal state."],
["Magnitude","Dissonance magnitude grows with the importance of the cognitions and the ratio of dissonant to consonant elements. Little justification, stronger dissonance — the insufficient-justification effect."]],
depth:[
["Effort justification","Suffering to join a group raises its value in members' eyes; hazing exploits dissonance."],
["Choice and spread","After choosing between similar options, people spread the alternatives apart, upgrading the chosen and downgrading the rejected."]]},
"cultural-context-attitudes":{
hook:"Settle between two cultures and there are four ways to do it. Berry's acculturation strategies organise how attitudes form at cultural borders.",
learn:[
["Berry's four","Acculturation names how people settle between heritage and host cultures. Integration keeps both cultures; assimilation drops heritage for the host; separation keeps heritage and rejects the host; marginalisation loses both. Two cultures, four settlements, defined by two yes-or-no questions: maintain heritage, engage host."],
["Attitudes in culture","Cultural context shapes attitude content and expression: norms weigh more in collectivist settings, personal attitudes more in individualist ones, when predicting behaviour. The mapped NOT item keys sticking to beliefs and displaying prejudice as incorrect characterisations of acculturation — prejudice is not acculturation's definition."],
["Outcomes","Integration generally predicts the best psychological adaptation; marginalisation the worst. Host society attitudes constrain which strategies are actually available."]],
depth:[
["Bicultural identity","Integrated individuals switch cultural frames by context, a skill rather than a conflict."],
["Attitude functions","Attitudes serve knowledge, value-expression and social-adjustment functions differently across cultures."]]},
"culture-and-perception":{
hook:"Grow up among rectangular buildings and a classic illusion grips you; grow up among round huts and it loosens. Culture trains perception.",
learn:[
["The carpentered world","The Muller-Lyer illusion is stronger in people living among rectangular, carpentered buildings and weaker in round-hut environments — Segall, Campbell and Herskovits' finding, the mapped key. The carpentered-world hypothesis explains it: fins are read as depth cues learned from corners and edges, misapplied to flat lines. Carpentered worlds teach carpentered illusions."],
["Wider evidence","Cue-weighting is learned from environment: cultures differ in susceptibility to various illusions and in field dependence. Picture perception itself is learned; people without pictorial experience may not read depth in photographs as intended."],
["What the claim is not","Eyes are the same; inference habits differ. Culture tunes the assumptions perception bets on, it does not rebuild the retina. The claim is calibration, not relativism about basic sensation."]],
depth:[
["Ecological optics","Gibson's ecological approach predicted such tuning: perception adapts to the information its environment offers."],
["Face perception","Other-race effect in face recognition shows cultural experience tuning even social perception."]]},
"dilthey-founding-path":{
hook:"Natural science explains; human science must also understand. Dilthey founded a psychology of meaning against the laboratory's monopoly.",
learn:[
["Two kinds of science","Wilhelm Dilthey argued the human sciences, Geisteswissenschaften, need Verstehen — understanding lived experience and meaning from inside — not only the causal explanation, Erklaren, of natural science. Psychology studies beings who interpret their world; method must honour that. Understand meaning, do not just explain."],
["What he opposed","He opposed reductionism, psychophysical parallelism and positivist experimental psychology, while championing descriptive psychology that portrays the structure of mental life whole. The mapped item keys exactly those three oppositions; description was affirmed, not rejected."],
["Founding path","Dilthey is a founding path beside Wundt, Freud and the phenomenologists: the hermeneutic, interpretive line that later feeds qualitative psychology and narrative approaches."]],
depth:[
["Hermeneutics","Interpretation moves in a circle between part and whole of a text or life — Dilthey's method for human sciences."],
["Lived experience","Erlebnis, lived experience as directly given, is his basic datum, anticipating phenomenology."]]},
"discrimination-learning":{
hook:"Respond to this signal, not that similar one. Discrimination learning is precision training for behaviour.",
learn:[
["S+ and S-","Discrimination learning is learning to respond differently to similar stimuli: respond to S+, the reinforced stimulus, and withhold response to S-. Discrimination narrows responding where generalisation spreads it; the two processes balance. Simultaneous discrimination presents both stimuli together, successive presents one at a time."],
["The parent example","The mapped item keys teaching parents to tell show-off behaviour from ordinary behaviour as discrimination learning — parents learn to respond to one class of behaviour and not its neighbour. Deactivation, generalisation and discretion are the rejected neighbours; the example is about telling similar things apart."],
["Errorless learning","Terrace's errorless discrimination fades S- in gradually so learners master the distinction with almost no mistakes, showing errors are not necessary for learning."]],
depth:[
["Peak shift","After discrimination training, peak responding shifts away from S-, evidence of relational learning."],
["Concept learning","Discrimination between categories shades into concept formation when stimuli vary widely within classes."]]},
"eating-disorders":{
hook:"Control of food, loss of control: eating disorders organise life around weight and shape, at serious medical risk.",
learn:[
["Three disorders","Anorexia nervosa is restriction leading to significantly low weight, with intense fear of gaining weight and distorted body image. Bulimia nervosa cycles binge eating with compensatory behaviour such as vomiting or laxative misuse, usually at near-normal weight. Binge-eating disorder involves recurrent binges without regular compensation. Weight separates anorexia from bulimia — the NET discriminator."],
["The mapped match","The mapped match keys anorexia to significantly underweight and bulimia to overeating disorder, alongside unrelated pairings: refractory period to post-orgasm rest and voodoo curse to parasympathetic overreaction death. Match each signature precisely."],
["Causes and danger","Causes are biopsychosocial: genetic vulnerability, perfectionism, dieting culture and family stress. Anorexia carries one of the highest mortality rates of any psychiatric disorder, making medical monitoring part of psychological care."]],
depth:[
["Body image","Overvaluation of shape and weight in self-evaluation is the core psychopathology across the disorders."],
["Treatment","Family-based treatment leads for adolescent anorexia; cognitive-behavioural therapy for bulimia and binge eating."]]},
"ethics-reporting-research":{
hook:"Science runs on trust in the record. Fabrication, falsification and plagiarism break that trust at its root.",
learn:[
["The three offences","Ethics in reporting research requires honest, complete reporting: no fabrication, inventing data; no falsification, manipulating materials or results; no plagiarism, passing off others' work. Intentionally misrepresenting research results violates integrity — the mapped key, against beneficence, fidelity and confidentiality, which govern other duties."],
["Authorship and credit","Credit follows contribution: authorship for substantial intellectual work, acknowledgment for lesser help, no honorary or ghost authors. Fair authorship protects juniors whose work seniors might absorb."],
["Distortion without lying","Selective reporting distorts too: publishing only significant results, switching hypotheses after seeing data, and omitting inconvenient conditions mislead without inventing a single number. Preregistration and open data are structural remedies."]],
depth:[
["Retractions","Retraction corrects the record when findings cannot be trusted; honest error retracted promptly is integrity in action."],
["Peer review ethics","Reviewers owe confidentiality and must not use manuscripts' ideas — the record's gatekeepers are bound too."]]}
,
"functionalism-school":{
hook:"Structuralism inventoried the mind's elements. Functionalism asked the Darwinian question: what is the mind for?",
learn:[
["Function against structure","Functionalism asked what mental processes do — how mind and behaviour help the organism adapt — against structuralism's inventory of elements. William James, influenced by Darwin, is its source: consciousness as a stream serving survival, habits as the fly-wheel of society. James equals function, Titchener equals structure — the founding contrast NET tests."],
["Two homes, two trios","Chicago functionalism under Angell and Carr studied mental operations as adaptive acts. Columbia functionalism — Cattell, Thorndike and Woodworth — turned toward individual differences, learning and motivation, feeding applied psychology. The Columbia trio is the list NET asks for; mixing the homes is the trap."],
["Legacy","Functionalism dissolved as a school by winning: adaptation, individual differences and applied work became psychology's mainstream, and behaviourism inherited its anti-elemental, organism-in-environment stance."]],
depth:[
["James's pragmatism","Truth as what works in experience underwrote functionalism's tolerance for useful concepts over pure elements."],
["Dewey's reflex arc","Dewey argued stimulus and response form a coordinated circuit, not separate elements — functionalism in miniature."]]},
"health-applications-social":{
hook:"A health programme can be well run and ineffective, or effective and short-lived. Evaluation separates those questions in order.",
learn:[
["Evaluation sequence","Applied social psychology serves health through prevention, adherence and programme evaluation. Evaluation runs identifying goals and desired outcomes, process evaluation, outcome evaluation, impact evaluation — goals, process, outcome, impact. Process asks did it run as designed; outcome asks did it work; impact asks whether change lasted and spread."],
["Behaviour-change machinery","Health belief and planned-behaviour models supply the levers: perceived susceptibility and benefits, attitudes, norms and perceived control predict intentions and adherence. Social support buffers stress and heals, a social-psychological resource with physiological reach."],
["Why order matters","Skipping process evaluation makes outcome failure uninterpretable: was the idea wrong, or never delivered? Order is logic, not bureaucracy, which is why sequence items test it."]],
depth:[
["Adherence","Half of long-term medication is not taken as prescribed; reminders, simplification and support are psychological interventions."],
["Community level","Norms campaigns change what whole communities expect, multiplying individual-level effects."]]},
"hedonic-wellbeing":{
hook:"Pleasure now, adaptation soon: hedonic wellbeing is happiness as feeling good, and feelings recalibrate fast.",
learn:[
["Feeling good","Hedonic wellbeing is pleasure, positive affect and life satisfaction — happiness as feeling good — against eudaimonic wellbeing of purpose, growth and functioning. The two traditions, Aristippus against Aristotle, still organise wellbeing research. Savouring, conscious awareness and enjoyment of positive experience, is hedonic skill."],
["Adaptation","Hedonic adaptation returns happiness toward baseline after gains and losses: the new car delights, then becomes transport. Circumstance happiness is temporary, which is why income buys less wellbeing than expected beyond sufficiency. Undoing, in Fredrickson's account, is positive emotions speeding recovery from negative arousal."],
["Key against concept","A mapped match pairs savouring with conscious enjoyment, adaptation with temporary circumstance happiness, Type A with hurry syndrome and undoing with recovery; the official key scores a rotated code, so learn concept and key separately."]],
depth:[
["Set point revision","Adaptation is partial and uneven; some events, such as unemployment, leave lasting dents in wellbeing."],
["Variety against adaptation","Varied pleasures adapt slower than repeated identical ones — novelty defends hedonic value."]]},
"higher-order-conditioning":{
hook:"A bell predicts food; then a light predicts the bell. Soon the light alone makes the dog salivate — borrowed power, never meeting the food.",
learn:[
["Borrowed power","Higher-order conditioning pairs an established CS1 with a new neutral stimulus, which becomes CS2 and elicits the conditioned response without ever meeting the unconditioned stimulus. Second-order responses are weaker and extinguish faster than first-order ones. Chains of such links let distant cues — a street, a song — trigger learned emotion."],
["The matched four","The compound-stimulus family NET rotates: counter-conditioning pairs the stimulus with an incompatible response; blocking is a prior conditioned stimulus preventing learning about a redundant new one; overshadowing is the more salient component of a compound winning the association; conditioned suppression is fear suppressing ongoing appetitive behaviour."],
["Sensory preconditioning","In sensory preconditioning, two neutral stimuli are paired before either is conditioned; conditioning one later transfers response to the other — association formed without any outcome at all."]],
depth:[
["Language as CS2","Words acquire emotional power through higher-order links, one route by which insults and praise move physiology."],
["Extinction chains","Extinguishing CS1 weakens CS2, showing the borrowed association depends on its lender."]]},
"history-social-psychology":{
hook:"Two books in 1908, experiments by 1924, then Lewin made the field dynamic. Social psychology's chronology is compact and testable.",
learn:[
["Founding texts","McDougall's and Ross's 1908 books are conventional founding texts — theory of instincts and social control respectively. Triplett's 1898 cycling study, children winding reels faster together, is the first experiment, social facilitation before the field had a name."],
["Experimental turn","Floyd Allport's 1924 experimental social psychology rejected group-mind ideas and made the individual in social situations the unit, studied experimentally. Lewin then made it dynamic with field theory and group dynamics; Sherif's norm studies showed groups creating shared standards. The mapped chronology keys McDougall, F. Allport, Lewin, Sherif in that order."],
["Brothers trap","Floyd experiments; his brother Gordon studies prejudice and personality. Swapping the Allports is the classic distractor."]],
depth:[
["Crisis and reform","The 1970s crisis over laboratory artificiality and ethics reshaped methods toward field work and cognition."],
["European turn","Tajfel and Moscovici built European social psychology around identity and representations, balancing American individualism."]]},
"incentives-motivation":{
hook:"Drives push from inside; incentives pull from outside. Motivation needs both the push and the pull — and a direction.",
learn:[
["Pull against push","Incentives are external goals or rewards that pull behaviour — food seen, praise expected, money offered — against drive's internal push from need states. The same hungry person works harder for a preferred incentive: pull strength varies with the goal's value and history."],
["Both statements wrong","The mapped item keys both statements incorrect: motivation does give direction, not only energy — it selects which behaviour, not merely how vigorously — and motivational states do not arise only from external incentive factors, since needs and curiosity motivate from within."],
["Expectancy times value","Atkinson and Vroom formalised the pull: motivation follows expectancy of success multiplied by incentive value. Either factor at zero kills motivation, however large the other."]],
depth:[
["Incentive salience","Wanting can detach from liking; cues trigger pursuit of rewards no longer enjoyed, relevant to addiction."],
["Crowding out","External rewards can undermine intrinsic motivation for interesting tasks — pull can weaken push."]]},
"latent-learning":{
hook:"Rats explored a maze for days with no food, then ran it perfectly the moment food appeared. They had learned in silence.",
learn:[
["Tolman's rats","Latent learning is Tolman's challenge to reinforcement theory: learning without reinforcement that stays dormant until incentive gives reason to perform. Rats exploring a maze unrewarded later ran it as fast as rewarded rats once food appeared — a cognitive map had formed during exploration. Learned in silence, performed on incentive."],
["The mapped statements","The official key selects dormant and reinforcement-unimportant; conceptually, not-yet-performed belongs too, since the learning existed before performance revealed it. Learn the concept whole and note the key's narrower selection."],
["Learning-performance distinction","The lasting lesson is that learning differs from performance: absence of behaviour does not prove absence of learning. Reinforcement governs performance more than acquisition — a distinction every teacher and trainer needs."]],
depth:[
["Cognitive maps","Tolman's maps anticipated cognitive psychology's internal representations against strict stimulus-response chains."],
["Incidental learning","People absorb layouts, faces and facts without trying; tests of recognition reveal learning recall misses."]]},
"latin-square-design":{
hook:"Each condition once in every row and column: the Latin square balances two nuisances with elegant economy.",
learn:[
["Arrangement logic","A Latin square arranges conditions so each appears once in every row and column of a grid, balancing order of presentation and another nuisance factor such as time of day or experimenter. In repeated-measures work it counterbalances sequence systematically rather than randomly."],
["Economy","It controls two nuisance variables economically, needing far fewer participants than full factorial crossing. Balances order plus another nuisance with a small design — that economy is its selling point."],
["Assumptions and limits","It assumes no interaction between nuisance factors and treatments; if order effects differ by condition, carryover contaminates estimates. Balanced Latin squares additionally equalise which condition precedes which, handling immediate carryover."]],
depth:[
["Graeco-Latin squares","Superimposing two Latin squares controls a third nuisance factor, extending the economy."],
["Against randomisation","Counterbalancing distributes known nuisances; randomisation handles unknown ones — designs often need both."]]},
"lifestyle-health":{
hook:"Health is built or eroded daily: diet, activity, sleep and substances, repeated for decades. Lifestyle is pattern, not episode.",
learn:[
["Formula precision","Body Mass Index equals weight in kilograms divided by height in metres squared. Height squared, not weight — the mapped formula against squared-weight plants. BMI classifies underweight, normal, overweight and obesity ranges for population screening."],
["Pattern over episodes","Lifestyle is patterned daily behaviour shaping long-term health: cumulative effect of small repeated choices outweighs occasional efforts. Lifestyle change prevents chronic disease — diabetes, cardiovascular disease — more powerfully than most single treatments."],
["BMI limits","BMI misclassifies muscular athletes and misses fat distribution; waist circumference adds information. A screening index is not a diagnosis."]],
depth:[
["Behaviour change techniques","Self-monitoring, goal setting and habit stacking change lifestyle more reliably than information alone."],
["Environments","Food and built environments shape lifestyle defaults; policy is psychology at scale."]]},
"mann-whitney-u":{
hook:"Two independent groups, scores ranked together: Mann-Whitney U asks whether one group's ranks systematically outrank the other's.",
learn:[
["How U works","The Mann-Whitney U test compares two independent groups on ranked scores — the non-parametric counterpart of the independent t-test. All scores are ranked jointly; U counts how often a score from one group exceeds a score from the other. Two independent groups, ranks: Mann-Whitney. Paired data disqualify it; Wilcoxon signed-rank handles pairs."],
["Power claim keyed","The mapped item keys it as closest to the independent-samples t-test from a power standpoint, against signed-rank, chi-square and Kolmogorov-Smirnov options. Rank tests lose little power when distributions are near-normal and gain when they are not."],
["Interpretation care","Strictly, U tests whether distributions differ in stochastic ordering; reading it as a median difference needs similar distribution shapes."]],
depth:[
["Effect size","Rank-biserial correlation converts U into an interpretable effect size."],
["Exact tests","Small samples use exact distributions of U rather than normal approximations."]]},
"methodology-reductionism":{
hook:"Method is a technique; methodology is the logic choosing techniques. Reductionism is one such logic — explaining the higher by the lower.",
learn:[
["Methodology against method","Methodology is the overall logic and rationale for investigating a question, linking paradigm to design choices — broader than any single method. A questionnaire is a method; the reasoning that makes survey evidence answer your question is methodology. Methodology is not method."],
["Reductionism keyed","Reductionism explains a phenomenon of one field completely in terms of a more basic field — mind by neurons, society by individuals, chemistry by physics. The mapped item keys that definition; methodology must either license or refuse the move."],
["Choosing a level","Levels of explanation are a choice with consequences: lower levels gain precision, higher levels keep meaning. Interactionist and pragmatist methodologies combine levels deliberately."]],
depth:[
["Eliminative against explanatory","Explaining by lower levels differs from eliminating the higher phenomenon as unreal — a distinction debates often blur."],
["Emergence","Some properties appear only at system level; methodology must decide whether emergence is real or temporary ignorance."]]},
"minimal-group-experiment":{
hook:"Prefer Klee or Kandinsky? On that meaningless label, people favour their own group when dividing points. A label alone tilts allocation.",
learn:[
["Minimal conditions","Tajfel's minimal group experiments showed arbitrary categorisation — painting preference, coin toss — produces ingroup favouritism in point allocation, with no history, conflict, interaction or personal gain needed. Participants maximise the difference favouring their group, sometimes over absolute gain. Categorisation alone biases allocation."],
["Ethnocentrism keyed","The mapped item keys ethnocentrism as intolerance for weakness, punitive attitude and submissive respect for ingroup authorities — the authoritarian cluster. Ethnocentrism judges other groups by ingroup standards and exalts the ingroup."],
["Identity mechanism","Minimal groups founded social identity theory: people derive self-esteem from group membership and seek positive distinctiveness for their group, even when the group is trivial."]],
depth:[
["Realistic conflict","Sherif showed competition also creates hostility; Tajfel showed categorisation suffices without it."],
["Reducing bias","Common ingroup identity — recategorising us and them as we — reduces favouritism in experiments and interventions."]]},
"motivated-forgetting":{
hook:"Some forgetting is not failure but defence: painful material pushed from awareness because remembering hurts.",
learn:[
["The mapped example","Motivated forgetting pushes threatening or painful material from awareness — Freud's repression in modern dress. The mapped item keys intense negative emotion followed by failure to recollect the event as motivated forgetting, against interference, general retrieval failure and decay, which are content-blind. Motivated forgetting is selective and content-driven."],
["Modern paradigms","Directed forgetting and think/no-think paradigms show suppression works experimentally: instructed not to think of items, people later recall them worse, with prefrontal control dampening hippocampal retrieval. Suppression is a real mechanism, whatever repression's clinical status."],
["Cautions","Trauma memory is often intrusively vivid rather than forgotten; claims of wholesale repression and recovered memory remain contested and legally sensitive."]],
depth:[
["Suppression rebound","Suppressing thoughts can rebound when control lapses — ironic process theory's prediction."],
["Adaptive forgetting","Forgetting the irrelevant and the painful can serve mental health; memory's job is guidance, not archive."]]},
"muscular-system":{
hook:"Skeletal muscle moves bones, smooth muscle moves organs, cardiac muscle never rests. The muscular system is behaviour's effector arm.",
learn:[
["Three muscle kinds","Skeletal muscle attaches to bones and moves them voluntarily. Smooth muscle works organs and vessels involuntarily — gut, bladder, arteries. Cardiac muscle is striated like skeletal yet involuntary and self-rhythmic, beating without command. Three kinds, three control regimes."],
["Control and feedback","Motor units — a neuron and its fibres — grade force by recruitment: more units, stronger contraction. Proprioceptors report length and tension, closing feedback loops that posture and skill depend on. Instrumental responses run through skeletal muscle, the effector of voluntary behaviour."],
["Measuring the body","The mapped match keys electromyography, EMG, to muscular tension; electrooculography to eye movements; plethysmography to blood volume changes; and stereotactic technique to precise brain device placement. EMG measures muscular tension — the anchor."]],
depth:[
["Fatigue","Muscle fatigue is partly central: the brain reduces drive before fibres fully fail, protecting the system."],
["Biofeedback link","EMG biofeedback teaches relaxation by displaying tension the person cannot yet feel."]]},
"needs-school-guidance":{
hook:"Guidance is not only for children in trouble. Every child, at every transition, has educational, vocational and personal-social needs.",
learn:[
["Three need domains","School guidance serves educational needs — study skills, subject choice; vocational needs — career awareness and planning; and personal-social needs — adjustment, relationships, self-understanding. It is developmental and preventive for all students across transitions, not remedial for a few. Every child guided, not only troubled ones."],
["Paedocentrism keyed","Paedocentrism — child at centre, showing the path of knowledge and guiding the child to get knowledge — is the mapped key. The term places the child's development, not the syllabus or institution, at guidance's centre."],
["Guidance against counselling","Guidance is the broad programme for all; counselling is its individual, intensive component for personal problems. Guidance preventive, counselling individual — the scope distinction."]],
depth:[
["Transitions","School entry, subject streaming and leaving school are guidance pressure points where support changes trajectories."],
["Teacher as guide","Class teachers deliver most guidance informally; specialists coordinate and take complex cases."]]},
"neo-personality-inventory":{
hook:"Five domains, six facets each, 240 items: the NEO inventory is the Big Five measured properly.",
learn:[
["Structure","The NEO Personality Inventory, by Costa and McCrae, measures the five-factor model — neuroticism, extraversion, openness, agreeableness, conscientiousness — with six facets per domain. NEO names the original three domains; the instrument measures five. NEO-PI appeared in 1985, the revised NEO-PI-R in 1992."],
["No validity scale","The mapped assertion-reason item keys that NEO-PI-R has no response-style scale because its developers argued adjusting for social desirability reduces validity — desirability variance overlaps real trait variance, especially agreeableness. No validity scale, by design, unlike the MMPI."],
["Forms and use","Self-report and observer forms exist; scores describe normal-range traits, not clinical syndromes. Facet profiles guide counselling and research more finely than domains alone."]],
depth:[
["Cross-cultural structure","The five domains replicate across many cultures, supporting the model's descriptive universality."],
["Stability","NEO scores show high adult stability, with slow mean-level change across decades."]]},
"null-alternative-hypotheses":{
hook:"Statistics puts the null hypothesis on trial. Rejecting it supports your prediction; failing to reject proves nothing.",
learn:[
["The trial structure","The null hypothesis states no effect or relationship; the alternative states the predicted effect exists. Significance tests evaluate the null: how surprising would these data be if H0 were true? Rejecting H0 supports a significant difference — the mapped meditation item's key — and the alternative collects that support. Tests put H0 on trial; H1 collects support."],
["Failing to reject","Failing to reject means evidence is insufficient, not that H0 is proved — absence of evidence is not evidence of absence, especially in underpowered studies. H0 is never proved by a non-significant result."],
["Tails and errors","One-tailed alternatives direct the prediction; two-tailed allow either direction. Type I error rejects a true null; Type II misses a false one; alpha and power trade them off."]],
depth:[
["Effect size companion","Rejecting H0 says an effect likely exists, not that it matters; effect size and intervals complete the report."],
["Bayesian alternative","Bayes factors can support the null positively, something significance testing cannot do."]]},
"obedience-authority":{
hook:"Orders flow down; responsibility shifts up. Obedience is compliance with direct commands, and situation explains it better than character.",
learn:[
["Milgram's situation","Obedience is compliance with direct orders from authority, Milgram's paradigm, explained by legitimacy of authority, the agentic state and gradual escalation — small steps making each next step harder to refuse. Victim proximity and peer rebellion reduce obedience; distance and prestige raise it."],
["What does not explain","The mapped item keys genetic endowment to obedience as not explaining obeying unjust commands, against ingrained habit, normative influence and informational influence. Obedience is socialised and situational, not an inherited trait for following orders."],
["Obedience against conformity","Obedience is vertical, to authority's explicit order; conformity is horizontal, to peers' implicit norms. NET swaps the two; direction of pressure decides."]],
depth:[
["Destructive obedience","Institutions guard against it with dissent channels, accountability and refusal rights."],
["Engaged followership","People obey causes they identify with more than bare authority — identification refines the agentic account."]]},
"ontology":{
hook:"Before how we know, ask what exists. Ontology is the existence assumption underneath every paradigm.",
learn:[
["The existence question","Ontology is the branch of philosophy of science dealing with existence: assumptions about what reality is and what kind of things a study takes to exist. A psychology of traits assumes traits exist; a psychology of discourses assumes meanings are constructed in language. Ontology asks what exists; epistemology asks how we know."],
["Realism to relativism","Realism holds reality exists independently of the observer, waiting to be measured. Relativism holds realities are multiple and constructed by knowers and cultures. Critical realism splits the difference: real mechanisms, fallibly known."],
["Place in the chain","Ontology grounds epistemology, which grounds methodology, which selects methods. Incoherence down the chain — relativist ontology with objectivist method — is what examiners hunt."]],
depth:[
["Mind-body ontology","Dualism, materialism and emergentism are ontological positions psychology still negotiates."],
["Construct existence","Whether intelligence or depression names a real entity or a useful summary is an ontological question with practical stakes."]]},
"operational-definitions":{
hook:"Intelligence as adapting to life is a meaning; a Raven score is a procedure. Research needs the second without forgetting the first.",
learn:[
["Two definitions, two jobs","A conceptual definition gives meaning; an operational definition specifies the operations by which a variable is manipulated, observed or scored in a particular study. The mapped item keys intelligence ratings by an observing psychologist and a score on Raven's Progressive Matrices as operational, excluding the conceptual definition of intelligence as thinking critically and adapting. Conceptual equals meaning; operational equals procedure."],
["Why ratings count","A rating counts as operational because the procedure — observer, scale, conditions — is specified and repeatable, however judgement-based. Same construct, many operations: each study operationalises afresh."],
["Validity stakes","Weak operations threaten construct validity: the study then measures its procedure, not its concept. Multiple operations converging on one construct strengthen the claim."]],
depth:[
["Bridgman's operationalism","Strict operationalism equated concepts with operations; modern practice treats operations as indicators, not identities."],
["Replication","Operational detail is what makes replication possible; vague procedures cannot be repeated."]]},
"personality-disorders":{
hook:"Not an episode but a pattern: personality disorders are enduring, inflexible ways of relating that impair life across situations.",
learn:[
["Three clusters","Personality disorders group in three clusters: A odd-eccentric — paranoid, schizoid, schizotypal; B dramatic-erratic — antisocial, borderline, histrionic, narcissistic; C anxious-fearful — avoidant, dependent, obsessive-compulsive. Patterns begin by adolescence or early adulthood, are inflexible across contexts, and cause distress or impairment. Pattern, not episode."],
["Antisocial trajectories","Moffitt's trajectories separate adolescence-limited antisocial behaviour, arising from the maturity gap between biological maturity and adult privileges, from life-course-persistent behaviour, which starts early in childhood and continues. The mapped item keys adolescence-limited as correct and life-course-persistent occurring during adulthood, as if beginning there, as incorrect: it starts early."],
["Pattern criteria","Diagnosis requires pervasiveness and stability, distinguishing disorder from traits, states and cultural norms."]],
depth:[
["Dimensional models","DSM-5's alternative model rates personality functioning and pathological traits dimensionally, softening categories."],
["Treatability","Structured therapies help several personality disorders; untreatable is outdated pessimism."]]},
"phenomenology-method":{
hook:"Bracket what you assume, describe what is lived. Phenomenology as method studies experience in the experiencer's own terms.",
learn:[
["Bracketing and essence","Phenomenology studies lived experience — how a phenomenon is experienced by those who live it. Husserl's bracketing, or epoche, sets preconceptions aside; eidetic variation imaginatively varies features to isolate the essence, what makes the experience this kind. Lived experience, bracketed, essence described."],
["The mapped match","The mapped match keys phenomenology with eidetic variation, narrative with constructionist stance, grounded theory with theoretical coding, and netnography with social media research. Each method has its signature operation; NET rotates them."],
["Against neighbours","Describe experience; do not build theory first — that separates phenomenology from grounded theory, and essence-seeking separates it from narrative's story-keeping."]],
depth:[
["IPA","Interpretative phenomenological analysis adds the researcher's interpretation of participants' sense-making, a double hermeneutic."],
["Sample logic","Small homogeneous samples serve depth of experience, not statistical generalisation."]]},
"play-therapy":{
hook:"Children cannot always say it, but they can play it. Play therapy treats play as the child's language.",
learn:[
["Why play","Play therapy lets children express and work through experience in play, their natural medium, since verbal insight is developmentally limited. Toys, sand, drawing and enactment externalise fears and conflicts at a safe symbolic distance."],
["Axline's principles","Virginia Axline adapted Rogers' person-centred approach for children — the mapped key, against Berne, Hurlock and Egan. In non-directive play therapy the child leads, the therapist reflects feelings, accepts the child wholly, sets only necessary limits and trusts the child's pace. Her account of Dibs remains the classic case."],
["Directive variants","Directive approaches structure play toward goals — trauma re-enactment, social skills, cognitive coping — choosing technique by problem and evidence."]],
depth:[
["Filial therapy","Parents are trained as therapeutic agents, extending play principles into daily life."],
["Assessment through play","Play observation informs developmental and emotional assessment beyond therapy itself."]]},
"positive-psychotherapy":{
hook:"Build strengths, not only fix deficits. Positive psychotherapy treats flourishing as a clinical target alongside symptoms.",
learn:[
["Positive treatment","Positive psychotherapy, Seligman's strengths-based treatment, builds positive emotion, engagement and meaning — later PERMA's relationships and accomplishment too — alongside symptom relief. Exercises use signature strengths in new ways and count blessings, targeting depression's emptiness as much as its pain."],
["Enright's phases","Enright's forgiveness model runs uncovering, decision, work and deepening. The work phase, the mapped key, gains cognitive understanding of the offender in a new light, changing views of offender, self and relationship. Forgiveness here is a process, not excusing or reconciling by command."],
["Forgiveness clarified","Forgiving releases resentment's grip on the forgiver; it does not require trusting or reuniting with the offender."]],
depth:[
["Evidence","Positive interventions show small-to-moderate wellbeing gains, strongest when practised as habits."],
["Balance","Strengths work complements, and does not replace, treatment of disorder and risk."]]},
"post-hoc-comparisons":{
hook:"A significant F says some means differ somewhere. Post-hoc comparisons say where — and without the F, they have nothing to locate.",
learn:[
["Gatekeeping by F","Post-hoc comparisons locate which group means differ after a significant overall F, while controlling familywise error across the set of comparisons. When effects are non-significant, post-hoc tests are not necessary — the mapped item keys neither factor needing them — because there is no somewhere for them to locate. F says somewhere; post-hoc says where."],
["The procedures","Tukey's test handles all pairwise comparisons; Scheffe handles any contrast, most conservatively; Bonferroni splits alpha by number of tests, simple and strict. Choice trades power against protection."],
["Planned against post-hoc","Planned comparisons, specified before data, need no omnibus F and carry more power; post-hoc comparisons are data-suggested and pay for that freedom with correction."]],
depth:[
["Fishing","Uncorrected pairwise testing after any result inflates false positives — the error post-hoc methods exist to prevent."],
["Reporting","Report adjusted p-values and intervals so readers see the correction's cost."]]},
"poverty-psychology":{
hook:"Absolute poverty lacks necessities; relative poverty lacks standing. The distinction decides measurement, psychology and policy.",
learn:[
["Two poverties","Absolute poverty lacks basic necessities, defined in the mapped item by basic minimum calorie requirement — subsistence itself at risk. Relative poverty falls below the society's standard of living, lacking what participation in that society requires. Subsistence against comparison: a person can be relatively poor in a rich country while absolutely secure."],
["Measurement","Poverty lines operationalise the concepts; the poverty gap measures depth below the line, not only headcount. Choice of line is partly normative, which is why poverty statistics are argued over."],
["Psychology of scarcity","Scarcity taxes cognition: preoccupation with shortage consumes working memory and narrows planning horizons, perpetuating poverty through decisions made under load."]],
depth:[
["Relative deprivation","Comparison-driven discontent predicts unrest and ill health beyond absolute income."],
["Cash and cognition","Income support experiments test whether relieving scarcity restores bandwidth and outcomes."]]},
"problem-emotion-focused-coping":{
hook:"Fix the problem or tend the feeling — the right coping depends on what can be controlled.",
learn:[
["Two functions","Lazarus and Folkman distinguished problem-focused coping, changing the stressor through planning and action, from emotion-focused coping, managing the feeling through reappraisal, acceptance or support-seeking. Controllable stressors suit problem-focused efforts; uncontrollable ones suit emotion-focused. Match to control is the principle."],
["Positive reappraisal keyed","Reframing a disappointing outcome as God's desire that brought gain is positive reappraisal, the mapped key — emotion-focused coping that changes meaning, not facts. It differs from denial: the event is acknowledged, its significance transformed."],
["Fit and proaction","Proactive coping runs predict, prevent, plan, participate — Program excluded in the mapped item — acting before stressors arrive. Coping flexibility, switching strategies as control changes, predicts adjustment better than any single style."]],
depth:[
["Meaning-focused coping","Folkman added meaning-focused coping for chronic stress, sustaining positive emotion amid loss."],
["Coping and culture","Collectivist settings favour socially oriented coping that preserves harmony alongside problem solving."]]},
"prosocial-behaviour":{
hook:"Helping, sharing, comforting, cooperating: prosocial behaviour intends another's benefit, and altruism expects nothing back.",
learn:[
["Prosocial and altruistic","Prosocial behaviour is voluntary behaviour intended to benefit others. Altruism is its selfless subset, motivated by the other's welfare without expectation of reward. Benefit intended: prosocial. Nothing expected: altruistic. Empathy motivates helping; personal distress can too, aimed at relieving one's own discomfort."],
["Attribution biases keyed","The mapped item files attribution biases here, keying fundamental attribution error, actor-observer effect and self-serving bias as main biases, excluding situational influence, which is not a bias but a real causal factor. Know the bias trio and the intruder."],
["Helping decisions","Bystander intervention runs noticing, interpreting as emergency, taking responsibility, knowing how to help and acting — failure at any step stops help, and diffusion of responsibility blocks the third."]],
depth:[
["Empathy-altruism debate","Batson's experiments argue empathic concern produces genuinely altruistic motivation, against egoistic accounts."],
["Costly signalling","Public generosity can signal status and trustworthiness, complicating pure altruism in groups."]]},
"randomized-block-design":{
hook:"Group similar participants into blocks, then randomise treatments within each block. The nuisance variable is balanced by design.",
learn:[
["Why block","A randomized block design groups participants into homogeneous blocks on a variable correlated with the outcome — prior ability, age band — then randomly assigns treatments within each block. The mapped item keys it when equal representation of a highly correlated variable is needed at all levels of the independent variable. Block on the nuisance, randomise within blocks."],
["Power gain","Blocking removes block variance from the error term, sharpening treatment comparisons and raising power. Blocks are formed before assignment, from pre-measured variables."],
["Against neighbours","It is the design analogue of ANCOVA, which adjusts statistically what blocking balances structurally. Matching pairs is blocking with block size two; Latin squares extend blocking to two nuisances."]],
depth:[
["Block size","Blocks must contain at least as many participants as treatments; incomplete blocks complicate analysis."],
["Stratification","Clinical trials stratify randomisation by site and severity — randomized blocks in medical dress."]]},
"rotter-locus":{
hook:"Do outcomes follow your actions, or luck and powerful others? Rotter turned that expectancy into a personality dimension.",
learn:[
["Social learning theory and expectancy","Julian Rotter's social learning theory predicts behaviour potential from expectancy and reinforcement value: we act when we expect the act to pay and value the payoff. Locus of control is the generalised expectancy about who or what controls reinforcement. Internals attribute outcomes to their own actions; externals to chance, fate or powerful others."],
["Measuring it: the I-E scale","The internal-external scale forces choices between internal and external statements across domains. Internals generally achieve more, persist longer and take more health action; externals adjust better where control is genuinely absent. Neither pole is universally healthier — fit to reality matters."],
["Refinements and neighbours","Levenson split externality into powerful others and chance, making locus multidimensional. Keep neighbours apart: self-efficacy is task-specific capability belief, attribution style explains particular events, locus is generalised expectancy."]],
depth:[
["Domain specificity","Health, work and academic loci predict better within their domains than the general scale."],
["Culture and control","Collectivist settings may locate control in groups rather than individuals, complicating internal-external scoring."]]}

});
