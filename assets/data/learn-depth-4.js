/* UGC NET Psychology content data — rewritten Learn + in-depth layer,
   part 4. Merges ranks 401-553 (by mapped PYQ priority: all-time
   count plus twice the last-5-papers count) into LEARN_DEPTH, taking
   hand-written coverage from 400 to all 553 micro-topics. Split from
   the earlier learn-depth files so each stays well under 1 MB. Same
   shape: lesson id -> {hook, learn:[[heading,para,...],...],
   depth:[[heading,para,...],...]}. Written for this site from the
   syllabus and the content already derived in the repository. No
   source titles are shown to learners. Load order: after
   learn-depth-3.js. Classic script, under 1 MB. */
var LEARN_DEPTH=LEARN_DEPTH||{};
Object.assign(LEARN_DEPTH,{
"sampling":{
hook:"Study everyone is impossible; study a well-drawn few and speak about all. Sampling is the logic that makes that honest.",
learn:[
["Population, frame, sample","Sampling selects a subset of a population so findings generalise back to it. Population is the full group of interest, the sampling frame the list actually drawn from, and the sample those studied — in that order. A frame that excludes part of the population, such as phone lists missing the phoneless, biases everything downstream."],
["Representativeness from the draw","Representativeness comes from the draw: probability sampling gives every member a known chance of selection, licensing statistical generalisation. Convenience samples describe themselves and little more."],
["Sampling error and standard error","The standard deviation of the sampling distribution is precisely the standard error, the typical size of sampling error. The mapped official key says sampling error; learn both terms and which the key expects."]],
depth:[
["Sample size","Precision grows with the square root of n; doubling accuracy needs four times the sample."],
["Non-response","Refusals that correlate with the variable bias results however random the original draw."]]},
"schizophrenia-spectrum":{
hook:"Delusions, hallucinations, disorganised speech, flattened feeling: reality testing breaks down, and symptoms split into what is added and what is lost.",
learn:[
["Positive adds, negative subtracts","Positive symptoms add experiences — delusions, hallucinations, disorganised speech and behaviour. Negative symptoms subtract — blunted affect, poverty of speech, loss of motivation and pleasure. The spectrum includes schizophreniform and brief psychotic disorders by duration, and schizoaffective disorder mixing mood episodes."],
["Prognosis, concept and key","Conceptually, prognosis improves with late and acute onset, prominent positive symptoms, clear precipitating stress and good prior functioning. The mapped official key instead selects positive symptoms, acute onset and no precipitating factors, excluding late onset — learn the key for scoring, the concept for understanding, and note the conflict."],
["Course","Onset is typically late adolescence to early adulthood, earlier in males. Antipsychotics control positive symptoms best; negative symptoms and cognition need rehabilitation and psychosocial care."]],
depth:[
["Dopamine and beyond","Dopamine blockade relieves psychosis, but glutamate and neurodevelopmental accounts widen the biology."],
["Stigma and recovery","Recovery-oriented care and supported employment improve outcomes beyond symptom counts."]]},
"school-guidance-techniques":{
hook:"Inform, assess, counsel, place, follow up: guidance techniques form a service sequence, least intrusive first.",
learn:[
["The service sequence","School guidance techniques run orientation to the school, information services about courses and careers, individual inventory of abilities and interests, counselling, placement into suitable courses or work, and follow-up to check outcomes. Techniques run group to individual as need intensifies."],
["Preference order keyed","For school students the mapped preference order keys identifying and improving work goals first, then psychoeducation, then counselling, and psychotherapy last — least intrusive, most developmental first. Psychotherapy is the last resort in schools, not the default."],
["Records and referral","Cumulative records hold inventory data across years; referral routes serious problems beyond school competence to clinical services."]],
depth:[
["Group guidance","Classroom guidance reaches all students with study skills, career awareness and social learning."],
["Evaluation","Follow-up data judge whether placements and programmes worked, closing the service loop."]]},
"self-knowledge-indian-psychology":{
hook:"Self-knowledge here is not self-image. It is knowing what the self is, inside a theory of consciousness and liberation.",
learn:[
["Liberation, not self-image","Self-knowledge in Indian psychology sits beyond autobiographical self-awareness: knowing the atman, the true self, as distinct from body, senses and mind, dispels ignorance and liberates. The fruit is freedom, not a better self-concept."],
["Manas, buddhi, antahkarana","The mapped item keys the elements of the psychological self as manas, the sensory-coordinating mind; buddhi, the discriminating intellect; and antahkarana, the inner instrument comprising them. Dhyana is excluded — a practice of meditation, not a component of the self."],
["Atman beyond instruments","The atman witnesses the instruments without being them; self-knowledge is discriminating witness from machinery."]],
depth:[
["Witness consciousness","Sakshi, the witnessing awareness, anticipates modern interest in meta-awareness and decentering."],
["Practice and knowledge","Study, reflection and meditation together convert information about the self into realisation."]]},
"social-constructionism-paradigm":{
hook:"Childhood, madness, intelligence: categories with histories. Social constructionism asks who made them, in what language, for what purposes.",
learn:[
["Meanings made in language","Social constructionism holds meanings and psychological categories are produced through language, interaction and history, not discovered as natural kinds. Gergen's work shows even emotions and the self are discursively shaped. Categories are constructed, not natural kinds."],
["Diversity, not invariance","Knowledge is context-bound and culturally diverse — the mapped item keys diversity as what the approach allows. Universal laws of mind are exactly what constructionism doubts."],
["What it does not claim","Material reality is not denied: bodies and brains exist, but their psychological meanings are made. The claim is about categories and knowledge, not about chairs vanishing when unobserved."]],
depth:[
["Discourse analysis","Studying how talk constructs versions of events is constructionism's characteristic method."],
["Critical edge","Constructed categories can oppress; showing their made-ness opens them to remaking."]]},
"social-exchange-theory":{
hook:"Rewards minus costs, checked against alternatives: relationships, in exchange theory, are economies people keep auditing.",
learn:[
["Rewards, costs, comparisons","Social exchange theory, from Thibaut and Kelley, holds relationships are maintained by rewards against costs. Comparison level, CL, is what a person expects and deserves, judging satisfaction. Comparison level for alternatives, CLalt, is the best available elsewhere, judging whether to stay. Happy people can leave for better; unhappy people can stay for lack of alternatives."],
["Stages in sequence","Relationship stages run sampling, exploring rewards in brief encounters; bargaining, negotiating terms; commitment, stabilising exchange; and institutionalisation, where norms and roles formalise the bond — the mapped sequence."],
["Equity refinement","Later work added equity: perceived fairness of ratios matters beyond absolute profit."]],
depth:[
["Investment model","Satisfaction, alternatives and investments together predict commitment better than satisfaction alone."],
["Exchange in groups","Power in exchange networks flows from dependence: who needs whom more."]]},
"social-power":{
hook:"Reward, coerce, position, identify, know: French and Raven sorted social power into five bases, and NET matches each to its description.",
learn:[
["Five bases","Reward power rests on positive reinforcement the holder can give. Coercive power rests on threats and punishment. Legitimate power is authority by virtue of position or characteristics. Referent power is influence through identification — others want to be like the holder. Expert power rests on knowledge. Legitimate is position; referent is person."],
["The mapped match","The mapped match keys reward to positive reinforcement, coercive to threats and punishment, referent to power to influence others, and legitimate to authority by position. Match base to mechanism."],
["Later additions","Informational power, persuasion by content, was added later as a sixth base, separating the message from the messenger's expertise."]],
depth:[
["Power and compliance","Reward and coercion buy compliance; referent and expert power produce internalised change."],
["Power corrupts attention","Holders of power attend less to subordinates' perspectives, a documented social-cognitive cost."]]},
"somatic-symptom-disorders":{
hook:"Body speaks what mind cannot: symptoms are real, distress is real, and medical explanation runs out before suffering does.",
learn:[
["The family","Somatic symptom and related disorders include somatic symptom disorder, distressing bodily symptoms with excessive thoughts and anxiety about them; illness anxiety, preoccupation with having a serious disease; conversion disorder, neurological symptoms such as paralysis or seizures without neurological cause; and factitious disorder, symptoms falsified to assume the sick role. Symptoms are real and not voluntarily produced, except in factitious disorder."],
["Illness anxiety and conversion","Illness anxiety centres disease preoccupation with minimal symptoms — hypochondriacal delusions, believing one has horrible diseases, are its extreme. Conversion symptoms follow psychological stress and defy anatomical patterns."],
["The mapped match","The neighbouring match keys Gestalt psychology to whole greater than parts, humanistic therapy to growth, and existential neurosis to alienation and meaninglessness — match signatures across topics."]],
depth:[
["Care principles","Regular scheduled medical contact, limited investigations and treating anxiety reduce doctor-shopping and iatrogenic harm."],
["Mind-body framing","Patients reject psychological explanations heard as dismissal; validation precedes reframing."]]},
"sources-of-conflict":{
hook:"A blocked goal, rising anger: frustration's signature is immediate, and conflict begins where goal-directed behaviour is stopped.",
learn:[
["Blocked goals","Conflict arises when goal-directed behaviour is blocked — by obstacles, delays, scarce resources or competing goals, personal, social or environmental. Mere difficulty is not conflict; blockage of a motivated pursuit is."],
["First response keyed","Frustration's first typical response is anger — the mapped item's key against trying again, giving up or being creative. Frustration-aggression theory made that link systematic; regression, returning to childish behaviour, is another classic response Barker demonstrated."],
["Approach-avoidance","Lewin's conflicts — approach-approach, avoidance-avoidance, approach-avoidance — arise when goals themselves compete, not only when paths are blocked."]],
depth:[
["Displaced aggression","Anger at a powerful blocker discharges onto safer targets — scapegoating's mechanism."],
["Constructive conflict","Managed disagreement improves decisions; suppression, not conflict, is often the problem."]]},
"stages-of-development":{
hook:"Prenatal life to old age, same sequence, variable timing: stages organise development without imprisoning individuals in timetables.",
learn:[
["The sequence","Development proceeds through prenatal life, infancy, childhood, adolescence, adulthood and old age, each with characteristic tasks and approximate boundaries. Stage boundaries are approximate; sequence is more reliable than age."],
["Boomerang and sandwich","Young adults returning to live in middle-aged parents' home are boomerang children — the mapped key against sandwich, benevolent and compliant plants. The sandwich generation cares both ways, for children and ageing parents at once."],
["Tasks per stage","Havighurst's developmental tasks — walking, reading, identity, intimacy, generativity, integrity — give each stage its psychological work."]],
depth:[
["Emerging adulthood","Arnett proposed a distinct stage between adolescence and adulthood in industrialised societies."],
["Lifespan view","Development continues lifelong, with gains and losses at every age, not growth then decline alone."]]},
"stapel-scale":{
hook:"One adjective, signed numbers, no zero: the Stapel scale forces a lean and simplifies the semantic differential.",
learn:[
["One adjective, -5 to +5","The Stapel scale presents a single adjective or phrase with numbered steps from -5 to +5, no zero, and respondents pick how well it describes the object. It is a simplified semantic differential: one pole only, numbers carrying direction and intensity. The mapped item keys it as the attitude measure placing one adjective in the centre of an even number of numerical values."],
["No neutral point","Omitting zero forces a lean, preventing fence-sitting but also manufacturing opinion where none exists — a design choice with costs."],
["Against neighbours","Likert scales rate agreement with statements; Thurstone scales use judged statements; semantic differential uses bipolar adjective pairs. Stapel's single adjective separates it."]],
depth:[
["Marketing use","Stapel scales suit brand and product attribute ratings where speed matters."],
["Scale direction","Alternating positive and negative placement checks response sets."]]},
"subliminal-perception-factors":{
hook:"When does the unseen register? Intensity, duration, masking, attention, need and repetition decide — and familiarity does the quiet work.",
learn:[
["Factors that decide","Subliminal perception concerns stimuli below conscious threshold that still register. Intensity and duration set signal strength; masking interrupts processing; attention and need state tune sensitivity — thirsty people register drink words more; repetition builds effect. Need, repetition and masking decide registration."],
["Mere exposure mechanism","The mapped item keys repeated television product choice to subliminal perception; the working mechanism is familiarity from mere exposure, misread as preference. Repeated exposure builds familiarity, and familiarity feels like liking."],
["Priming, not commands","Effects are priming-level biases, not hidden commands; strong persuasion claims remain unsupported."]],
depth:[
["Threshold measurement","Objective thresholds use forced-choice accuracy; subjective thresholds use reported awareness — they differ."],
["Consumer ethics","Regulators ban subliminal advertising despite weak effects, guarding autonomy in principle."]]},
"teacher-effectiveness":{
hook:"Right content, right form, right moment: effective teaching is selection and organisation for pedagogical purpose, judged by learning.",
learn:[
["Selection for purpose","Teacher effectiveness is selecting and organising information for pedagogical purpose, managing classrooms and engaging learners, judged by learner outcomes. The mapped item keys intelligent teachers selecting relevant information as true. Expertise shows in choosing what to present, in what order, with what examples."],
["Assertion true, reason false","Its reason about selective combination is keyed false — assertion true, reason false. Sternberg's selective combination, assembling information into coherent wholes, is a real process but not the correct explanation in the item's logic."],
["Outcomes judge","Warmth and clarity matter through outcomes: achievement, motivation and retention are the final criteria."]],
depth:[
["Pedagogical content knowledge","Shulman's concept: knowing how to teach this topic to these learners, beyond knowing the topic."],
["Feedback quality","Specific, timely, task-focused feedback is among the strongest levers effective teachers pull."]]},
"critical-perspective-paradigm":{
hook:"Knowledge, values and power: the critical perspective asks whose interests a supposedly neutral psychology serves.",
learn:[
["Historical realism","The critical perspective treats knowledge as value-mediated and reality as shaped by social, political and economic forces — historical realism. It does not subscribe to reality as stable and governed by timeless natural laws; social reality is made and can be remade."],
["Smash myths, empower","Research should smash myths, unveil illusion, expose false beliefs hiding power, and empower people to change society. Aim: emancipation, not neutrality. Neutrality itself is a value position favouring the status quo."],
["In psychology","Critical psychology examines how testing, diagnosis and individualism can pathologise social problems and serve institutional control."]],
depth:[
["Participatory research","Research with, not on, communities enacts the paradigm's values methodologically."],
["Reflexivity","Researchers examine their own position and power as part of the evidence."]]},
"thorndike-learning-theory":{
hook:"Cats in puzzle boxes, escaping faster trial by trial: Thorndike made consequences the stamp that fixes learning.",
learn:[
["Trial, error, consequence","Thorndike's connectionism explains learning as stimulus-response bonds stamped in or out by consequences. Puzzle-box cats escaped by trial and error, successful movements gradually dominating — no insight required. Bonds strengthen or weaken; that is the whole mechanism."],
["Three laws","The law of effect: satisfying consequences stamp bonds in. The law of exercise: repetition strengthens. The law of readiness: preparation modulates satisfaction. Later Thorndike revised exercise downward and effect upward."],
["The mapped match","The mapped match keys Thorndike to neural bond, Pavlov to cortical mosaic, Wertheimer to isomorphism and Seligman to equipotentiality premise."]],
depth:[
["Spread of effect","Rewards strengthen neighbouring responses too, not only the rewarded one."],
["Associative shifting","Control shifts gradually from one stimulus to another paired with it — conditioning's ancestor."]]},
"time-series-design":{
hook:"Many measurements over time, then an intervention: time-series designs ask whether the trend jumped, bent, or merely continued.",
learn:[
["Trend against intervention","Time-series designs take repeated measurements over time, often before and after an intervention in interrupted time series. Level change, slope change and delayed effects are separable with enough points. One pre-post pair is not a time series."],
["Autocorrelation","Successive points correlate with each other — autocorrelation is the analysis problem, violating independence assumptions and inflating significance if ignored. The mapped assertion-reason item keys both statements true, autocorrelation and quasi-experiments controlling secondary variance less efficiently, with the reason not explaining the assertion."],
["History threat","Events coinciding with intervention remain a threat; comparison series strengthen the design."]],
depth:[
["Control series","A comparable untreated series measured in parallel converts the design toward quasi-experimental strength."],
["Policy evaluation","Seat-belt laws and smoking bans are classic interrupted time-series evaluations."]]},
"types-of-decision-making":{
hook:"Routine or novel, alone or group, certain or uncertain: decisions sort by structure, and each type wants a different process.",
learn:[
["Programmed against non-programmed","Programmed decisions are routine and rule-guided — reordering stock, approving standard leave. Non-programmed decisions are novel and judgement-heavy — entering a market, choosing a career. Conditions vary too: certainty, risk with known probabilities, and uncertainty without them."],
["Five steps keyed","The mapped item keys the Decision Stage Model at five steps, the count NET expects among three, four and six. Stage models generally run recognising, defining, generating options, choosing and reviewing."],
["Alone or group","Groups pool information and legitimacy but risk groupthink and diffusion; individuals decide faster with clearer accountability."]],
depth:[
["Intuitive decisions","Expert intuition pattern-matches from experience; it complements analysis under time pressure."],
["Decision quality","Good process and good outcome differ; luck must not grade the decision rule."]]},
"types-of-neurons":{
hook:"Afferent arrives, efferent exits, interneurons connect: direction relative to the central nervous system names the neuron.",
learn:[
["By function","Sensory or afferent neurons carry signals toward the central nervous system. Motor or efferent neurons carry commands out to muscles and glands. Interneurons connect neurons within the centre and form the vast majority in the brain. Direction is defined by the CNS."],
["Glia are not neurons","The mapped item keys glia as not a neuron, against sensory, inter and motor options. Glia support, insulate, nourish and clean up; they modulate signalling without themselves being neurons."],
["By structure","Unipolar, bipolar and multipolar forms describe processes: bipolar in the retina, multipolar typical of motor and interneurons."]],
depth:[
["Glial revival","Astrocytes regulate synapses and blood flow; glia are partners, not packing material."],
["Mirror neurons","Motor neurons firing for observed action link perception and action systems, debated in scope."]]},
"vidya":{
hook:"Vidya is knowledge that liberates: knowing the self, ending avidya, ignorance of one's real nature.",
learn:[
["Knowing the self","Vidya is knowledge of the true self that dispels avidya and liberates. Self-knowledge, not school learning, is its content; liberation is its fruit. Information about the world, however vast, leaves the knower unknown."],
["Adhyatmika vidya keyed","The mapped item keys Adhyatmika vidya as the disciplined, systematic knowledge of self and environment attained through precise observation and critical reasoning. Spiritual knowledge here is methodical, not vague — observation turned inward with rigour."],
["Para and apara","Tradition distinguishes higher knowledge of the imperishable self from lower knowledge of texts and sciences, both valued, differently ranked."]],
depth:[
["Ignorance as misidentification","Avidya is taking body and mind for self; vidya corrects the identification, not merely adds facts."],
["Teacher and inquiry","Guidance plus self-inquiry together convert hearing about the self into knowing it."]]},
"wilcoxon-signed-rank":{
hook:"Paired scores, ranked differences, signs attached: Wilcoxon is the paired test that uses magnitude, not only direction.",
learn:[
["Paired ranks of differences","The Wilcoxon signed-rank test ranks the magnitudes of difference scores between paired observations and compares positive and negative rank sums. Related groups, not independent — before-after, matched pairs. The mapped item keys it for verifying whether two related groups come from the same population, against Mann-Whitney, Kruskal-Wallis and Friedman."],
["Beats the sign test","Magnitude is used, so it beats the sign test, which counts only direction and wastes information. It is the non-parametric counterpart of the paired t-test."],
["Independent counterpart","Independent groups belong to Mann-Whitney U; three or more related conditions belong to Friedman. Design first, test second."]],
depth:[
["Zero differences","Pairs with no difference are dropped or handled by special procedures, affecting n."],
["Effect size","Matched rank-biserial correlation expresses the paired effect interpretably."]]}
,
"india-1970s-social-issues":{
hook:"Communal violence and poverty would not fit in a laboratory. In the 1970s Indian psychology turned toward its society's problems.",
learn:[
["Relevance over neutrality","In the 1970s Indian psychologists turned to social problems — communal violence, conflict, poverty — that laboratory methods alone could not explain. Social relevance displaced culturally neutral lab work: imported paradigms were judged by whether they illuminated Indian realities."],
["Murphy as precursor","Gardner Murphy's UNESCO work on communal violence in India is the cited precursor, modelling psychologists studying live social conflict rather than only contrived variables."],
["Decade boundaries","Indigenization as an organised programme is 1980s, not 1970s. The seventies supplied the motive — relevance — the eighties the conceptual programme."]],
depth:[
["Field methods","Social problems pushed psychologists toward surveys, field studies and action research in communities."],
["Policy audience","Relevance meant writing for planners and publics, not only journals."]]},
"india-1990s-paradigms":{
hook:"By the 1990s the question deepened: not which method, but which paradigm — what reality and knowledge themselves mean.",
learn:[
["Assumptions, not techniques","1990s paradigmatic concerns debated ontology, epistemology and methodology, and whether positivism fits Indian psychological questions. Concerns are about assumptions, not techniques: what exists, how it can be known, and what inquiry should look like."],
["Positivism challenged","Positivism was challenged by post-positivist, critical and constructionist views, each licensing different methods and different ideas of evidence. Question the paradigm, not just the method."],
["Indian stakes","Imported positivism sat awkwardly with Indian traditions of self-knowledge; paradigm debate was identity debate by other means."]],
depth:[
["Qualitative turn","Paradigm pluralism legitimised interviews, narratives and ethnography in Indian research."],
["Reflexivity","Researchers' cultural position became part of methodological reporting."]]},
"india-2000s-academia":{
hook:"In 2002, at Pondicherry, Indian psychology named itself a programme: content, methods and applications of its own.",
learn:[
["The manifesto","In the 2000s Indian psychology was articulated as an academic programme in its own right. The 2002 Pondicherry conference on Yoga and Indian Approaches to Psychology issued a manifesto on content, methods and applications — classical Indian thought as source of theory, not only heritage."],
["Not the 1980s wave","This is not the 1980s indigenization wave: indigenization adapted psychology to culture; the Pondicherry programme builds psychology from Indian traditions themselves."],
["Academic institutionalisation","Courses, journals and research centres followed, giving the programme a home inside universities."]],
depth:[
["Yoga as method","Yogic practices entered as methods of self-study and intervention, tested and taught."],
["Dialogue with mainstream","The programme seeks conversation with global psychology, not isolation from it."]]},
"act-therapy":{
hook:"Accept, defuse, act on values: ACT stops fighting thoughts and starts building a life around them.",
learn:[
["The hexaflex","Acceptance and Commitment Therapy, Steven Hayes's approach, builds psychological flexibility through six processes: acceptance of experience, cognitive defusion from thoughts, present-moment contact, self-as-context, values clarification and committed action — the hexaflex. Goal is flexibility, not symptom removal."],
["Thoughts observed, not obeyed","Defusion treats thoughts as mental events to notice, not commands or truths to dispute. ACT accepts thoughts; classical CBT disputes their accuracy. That contrast is the discriminator."],
["Values as direction","Values are chosen directions, never finished goals; committed action moves toward them with discomfort aboard."]],
depth:[
["Experiential avoidance","Struggling to escape unwanted feelings is the core pathology ACT targets."],
["Evidence","ACT shows transdiagnostic benefits across anxiety, depression and chronic pain."]]},
"actor-observer-bias":{
hook:"I reacted to circumstances; you revealed yourself. Same behaviour, opposite explanations, depending on where you stand.",
learn:[
["Perspective axis","Actor-observer bias: actors attribute their own behaviour to situations, observers attribute the same behaviour to the actor's disposition. It is a perspective axis, not valence — self-serving bias, by contrast, sorts by success and failure."],
["Why it happens","Information and perceptual focus differ: actors see the situation pressing on them and know their own variability across contexts; observers see the person salient against the background. What is figural gets credited."],
["Consequences","The bias fuels misunderstanding in conflict: each side reads its own acts as forced and the other's as character."]],
depth:[
["Camera studies","Showing actors video of themselves shifts attributions toward disposition — focus drives the effect."],
["Culture moderates","Collectivist observers weight situations more, softening the bias."]]},
"ecological-perception":{
hook:"A chair affords sitting, a cliff affords falling: Gibson said perception picks up what the world offers for action, directly.",
learn:[
["Affordances","The ecological perspective, James Gibson's, holds perception is direct pickup of invariants in the optic array. Affordances specify what objects offer for action — climbable, graspable, sit-on-able — relative to the perceiver's body. No inference needed: information in the array specifies layout."],
["Optic flow","Optic flow, the streaming pattern of light during movement, specifies heading, speed and layout; texture gradients specify surface slant and distance. Movement generates information rather than complicating it."],
["Against computation","Gibson criticises computational perception: no retinal image is enriched by inference, because the array already contains structure."]],
depth:[
["Design legacy","Affordance became a design principle: controls should show how they are used."],
["Active perception","Perceivers explore to reveal invariants; perception is an activity, not reception."]]},
"art-therapy":{
hook:"Make it visible, then talk: art therapy lets image carry what words fail or defend against.",
learn:[
["Expression beyond words","Art therapy uses drawing, painting and sculpture as expression and communication where words fail or defend — trauma, childhood, overwhelming affect. Image-making externalises feeling into an object that can be looked at, changed and discussed at safe distance."],
["Process and product","Therapist works with process and product collaboratively: how the image was made matters as much as what it shows. Interpretation is collaborative, with no symbol dictionary — the maker's meanings lead."],
["Settings","Schools, hospitals, prisons and trauma services use art therapy where verbal therapy alone stalls."]],
depth:[
["Containment","The artwork holds feeling between sessions, a literal container for difficult material."],
["Evidence","Benefits are documented for anxiety, trauma and quality of life, with growing trial literature."]]},
"asch-conformity":{
hook:"Clear lines, wrong crowd: Asch's participants publicly called the shorter line longer because everyone else did.",
learn:[
["The experiment","Asch's 1951 conformity experiment had participants judge line lengths against a unanimous wrong majority of confederates. Stimuli were unambiguous, isolating normative influence — yielding to be accepted, not to be right. About 37 percent of critical responses conformed; 75 percent of participants conformed at least once."],
["Unanimity and size","Majority size plateaus around three; larger majorities add little. One dissenter sharply reduces conformity, breaking unanimity's power even when the dissenter is also wrong."],
["Public yielding","Private judgements afterwards mostly reverted: compliance, not conversion, was the main effect."]],
depth:[
["Culture and era","Conformity rates vary by culture and period, higher in collectivist settings."],
["Informational contrast","Ambiguous tasks produce informational conformity, private acceptance — Sherif's territory."]]},
"testing-counselling-settings":{
hook:"With the client, for the client's decisions: counselling assessment is collaborative exploration, not verdict.",
learn:[
["Purpose in counselling","In counselling settings tests clarify interests, aptitudes, personality and adjustment so counsellor and client can plan education, career and personal goals together. The client is participant, not subject of a verdict."],
["Collaborative feedback","Results are fed back collaboratively, in plain language, checking the client's own reading against scores. Confidentiality and informed consent govern what is tested and who sees it."],
["Exploration over selection","Unlike organisational selection, counselling testing serves the tested person's choices; validity means usefulness for those decisions."]],
depth:[
["Career exploration","Interest inventories open options clients had not considered, widening rather than narrowing choice."],
["Adjustment screening","Brief measures flag distress needing referral beyond counselling scope."]]},
"avidya":{
hook:"Mistaking the not-self for self: avidya is not missing information but a root misidentification that binds a person to suffering.",
learn:[
["Existential ignorance","Avidya is ignorance of the true self — taking body and mind, the not-self, as self. It is existential ignorance, not illiteracy: a learned person can be deeply avidya-bound. From this misidentification flow desire, aversion and suffering."],
["Root of bondage","Because the self is mislocated in perishable instruments, their changes feel like self-loss and their cravings feel like needs. The whole economy of suffering follows from one error."],
["Vidya removes it","Vidya, self-knowledge, removes avidya not by adding facts but by correcting identification — recognising the witness beyond body-mind."]],
depth:[
["Five sheaths","Vedantic analysis peels layers — body, energy, mind, intellect, bliss — none of which is finally self."],
["Modern parallel","Decentering from thoughts in mindfulness echoes the discrimination avidya demands."]]},
"balance-theories":{
hook:"Two negatives or all positives: Heider's triad rests. Anything else presses for change.",
learn:[
["The triad","Balance theory, Fritz Heider's, holds people seek consistency in triads of person, other and object, linked by liking and unit relations. Balanced triads — all positive, or two negatives — are stable; imbalanced ones create pressure to change an attitude or a relation."],
["Newcomb's extension","Newcomb extended balance to interpersonal attraction: shared attitudes toward important objects draw people together, disagreement strains the bond. Relations among three, not attitude-behaviour consistency, is balance theory's unit."],
["Change routes","Imbalance resolves by changing the weakest link — usually the attitude easiest to surrender."]],
depth:[
["Cognitive consistency family","Balance, dissonance and congruity theories share the consistency motive in different geometries."],
["Signed graphs","Balance formalises into signed networks, used in social network analysis."]]},
"behaviouristic-development":{
hook:"No stages, only learning history: behaviouristic development explains growth by conditioning and observation, continuously.",
learn:[
["Continuous, environment-driven","Behaviouristic theories explain development by conditioning, reinforcement and observation — Watson, Skinner and Bandura. Development is continuous and environment-driven, without fixed stages; the child is shaped by consequences and models. Denial of stages is the tested contrast with Piaget and Freud."],
["Bandura's bridge","Bandura adds observational learning and self-efficacy, bridging toward cognition: children learn by watching, and beliefs about capability govern performance."],
["What it explains well","Habits, fears, social skills and language routines yield to learning analysis; stage-like reorganisations are its hard cases."]],
depth:[
["Applied legacy","Behavioural parent training and classroom management descend directly from this tradition."],
["Temperament reply","Biological predispositions bias which environments children evoke, complicating pure environmentalism."]]},
"lack-disciplinary-identity":{
hook:"Between philosophy, Western science and Indian reality, Indian psychology long lacked a settled identity of its own.",
learn:[
["Three pulls","Indian psychology sat between philosophical inheritance, Western science and Indian social reality — without a settled identity. It began in philosophy departments, turned experimental and statistical under Western influence, and worried about imitation while social problems demanded relevance."],
["Marks of the condition","Philosophy origins, statistical turn and imitation concern mark the condition: imported concepts, borrowed methods, uncertain audience."],
["Condition against crisis","This long condition differs from the 1990s paradigmatic crisis naming it; the lack preceded its articulation."]],
depth:[
["Identity through programme","Indigenization and Indian psychology movements are identity-building responses."],
["Professional identity","Clinical licensing and training standards remain part of settling who a psychologist is."]]},
"biological-aggression":{
hook:"Wiring loads, situation fires: biology predisposes aggression, appraisal and context decide the act.",
learn:[
["Systems involved","Biological approaches examine genetic influence, hormones such as testosterone, neural circuits — amygdala reactivity for threat, prefrontal control for inhibition — and evolutionary accounts of status and defence. Low serotonin and prefrontal dysfunction associate with impulsive aggression."],
["Predisposition, not destiny","Predisposition is not destiny: most people with risk markers never act violently. The general aggression model routes biology through cognition, affect and appraisal before behaviour."],
["Evolutionary reading","Aggression defended resources and status ancestrally; modern environments trigger old systems in new settings."]],
depth:[
["Twin evidence","Heritability of aggressive traits is moderate, higher for impulsive than planned aggression."],
["Intervention","Strengthening prefrontal control through sleep, treatment and skills reduces impulsive acts."]]},
"breathing-exercises":{
hook:"Long exhale, vagus on, arousal down: breathing is the autonomic lever you can reach voluntarily.",
learn:[
["Mechanism","Breathing exercises — slow diaphragmatic breathing and paced exhalation — shift autonomic balance toward parasympathetic dominance. Extended exhale stimulates vagal tone, lowering heart rate and arousal. Parasympathetic shift is the mechanism, not distraction alone."],
["Pattern","Diaphragmatic, slow, paced: belly rises, breath slows toward five or six per minute, exhale longer than inhale. A few minutes measurably changes heart-rate variability."],
["Inside protocols","Breathing work sits inside progressive relaxation, mindfulness and CBT protocols as a portable regulation skill."]],
depth:[
["Resonance frequency","Breathing near six per minute maximises baroreflex resonance and calm."],
["Caution","For panic-prone people, attention to breath can initially alarm; pacing and guidance help."]]},
"buddhism-paradigm":{
hook:"Craving ends, suffering ends: Buddhism as paradigm structures psychology around suffering, its cause, and a path of transformation.",
learn:[
["Four Noble Truths","Suffering exists; craving causes it; cessation is possible; the Eightfold Path leads there. The truths structure the paradigm as diagnosis, cause, prognosis and treatment — a clinical logic."],
["Path and marks","The Eightfold Path — view, intention, speech, action, livelihood, effort, mindfulness, concentration — is the transformation method. Impermanence and non-self describe reality; mindfulness is the training attention."],
["Non-self is not nihilism","Non-self denies a fixed independent ego, not persons or responsibility; compassion follows from interdependence."]],
depth:[
["Mindfulness export","Clinical mindfulness adapts Buddhist attention training, debated gains and losses in translation."],
["Abhidharma psychology","Buddhist analysis of mind-moments offers a detailed process psychology of consciousness."]]},
"child-abuse-consequences":{
hook:"Early harm, lasting templates, changeable: abuse sensitises stress systems and expectations, and protective relationships rewrite both.",
learn:[
["Consequences","Psychological consequences include trauma symptoms, attachment insecurity, low self-esteem and later relationship difficulty. Early abuse sensitises stress systems and expectations of others — the world learned as dangerous, self as unworthy."],
["Risks, not destinies","Resilience modifies outcomes: one stable supportive relationship, later safe partnerships and therapy buffer substantially. Consequences are probabilities across a population, not sentences for a child."],
["Developmental timing","Earlier and chronic abuse, especially by caregivers, carries heavier developmental cost."]],
depth:[
["Intergenerational transmission","Parenting support breaks cycles more effectively than blame."],
["Trauma-informed care","Services organised around safety and choice improve engagement for survivors."]]},
"behaviour-modification-applications":{
hook:"Classrooms to clinics: contingencies applied on purpose, sorted by mechanism — classical or operant.",
learn:[
["Operant applications","Token economies in classrooms and wards, performance feedback in organisations, contingency contracts in health adherence: operant applications arrange consequences to build behaviour. Self-monitoring extends modification to self-control."],
["Classical applications","Phobia desensitisation and counter-conditioning are classical: pair the feared stimulus with safety until fear extinguishes. Sorting applications by mechanism — classical versus operant — is the tested skill."],
["Biofeedback","Biofeedback shapes involuntary responses by making them visible and reinforceable, bridging both traditions."]],
depth:[
["Ethics of control","Goals must serve the client; aversive methods demand strong justification."],
["Generalisation programming","Varied settings and natural reinforcers carry clinic gains into daily life."]]},
"co-operative-enquiry":{
hook:"Research with, not on: co-operative enquiry makes participants co-researchers in cycles of action and reflection.",
learn:[
["Co-researchers","In co-operative enquiry, associated with Heron and Reason, participants act as co-researchers: everyone involved designs, acts, observes and reflects. Participation, collaboration and reflection are its marks."],
["Cycles","Knowledge grows through cycles of action and reflection — try, notice, reconsider, try again — honouring experiential, presentational, propositional and practical knowing."],
["Against extraction","Subjects mined for data become partners owning questions and findings; power is shared by design."]],
depth:[
["Validity","Quality rests on critical subjectivity and congruence between knowing types."],
["Applications","Health, education and community groups use it for change they own."]]},
"cognitive-development-theories":{
hook:"Mind building its own structures: cognitive theories cast the child as active constructor, not passive recipient.",
learn:[
["Piaget constructs, Vygotsky guides","Piaget's child constructs schemas through assimilation and accommodation across stages. Vygotsky's child develops through social guidance, language and the zone of proximal development. Same active child, different engine: individual action against cultural mediation."],
["Bruner's representations","Bruner proposed enactive, iconic and symbolic representation — knowing through action, image and language — spiralling through education."],
["Information processing","Capacity, speed and strategy growth explain development without stages, in the processing tradition."]],
depth:[
["Theory of mind","Understanding beliefs and false beliefs is a cognitive-developmental milestone with social reach."],
["Scaffolding","Guidance calibrated to the child's edge of competence operationalises Vygotsky in classrooms."]]}
,
"colonial-encounter":{
hook:"Western psychology arrived with the British-modelled university, categories and methods packed in its luggage.",
learn:[
["Arrival with the university","Psychology entered India through British-modelled universities, bringing Western experimental methods and categories with it. Formal education inside a colonial system defined what counted as knowledge; departments grew out of philosophy, then separated under experimental influence."],
["Categories carried","British-modelled universities carried categories — intelligence, personality, abnormality as Western science framed them — applied to Indian students before anyone asked whether they fit."],
["Identity traces","Later identity debates trace back to this encounter: a discipline born imported must decide what to keep, adapt or replace."]],
depth:[
["Colonial testing","Tests served selection for colonial administration, shaping early applied psychology's purposes."],
["Postcolonial reply","Indigenization is the delayed answer to the colonial encounter's terms."]]},
"communication-social":{
hook:"Words say, bodies leak: channels differ in controllability, and the face is the most managed of all.",
learn:[
["Channels","Communication covers verbal and nonverbal channels: facial expression, eye contact, proxemics — use of space; paralanguage — voice tone, pace and pauses; gesture and posture. Each channel carries meaning words may contradict."],
["Leakage","Nonverbal leakage betrays concealed emotion through less controlled channels — hands, feet, voice pitch — while the face, most managed, performs the intended display. Deception detection reads incongruence, unreliably."],
["Channel against use","Channel is the medium; persuasion, deception and coordination are uses. NET separates the two classifications."]],
depth:[
["Display rules","Cultures govern which expressions may show where, masking felt emotion."],
["Digital channels","Text strips paralanguage; emoji and punctuation rebuild tone imperfectly."]]},
"getzels-jackson-creativity":{
hook:"Creative is not high-IQ: Getzels and Jackson split the dimensions by comparing two kinds of able adolescents.",
learn:[
["The split","Getzels and Jackson in 1962 compared high-creativity against high-IQ adolescents. Creative students matched IQ peers in school achievement despite lower IQ scores, showing creativity and intelligence are distinguishable dimensions, not one trait."],
["Teachers preferred IQ","Teachers preferred high-IQ students, rating them more desirable pupils — schools reward convergent performance over divergent production."],
["Design note","This is a group comparison, not a factor model or test battery; its logic is contrasting selected groups on outcomes."]],
depth:[
["Threshold hypothesis","Intelligence and creativity correlate modestly up to an IQ threshold, then diverge."],
["Divergent thinking","Guilford's fluency, flexibility and originality operationalised the creative side."]]},
"crisis-in-psychology":{
hook:"Rigour bought at the price of meaning: the crisis named what experimental psychology had traded away.",
learn:[
["Loss of meaning","The crisis: rigid experimental-analytical psychology lost meaning, context and human relevance. Variables were controlled by stripping the situations that made behaviour intelligible."],
["Representation and categories","Crisis of representation asks whose experience research depicts; the etic-emic problem contrasts imposed categories with local ones. Imported constructs misrepresent the people they claim to describe."],
["Opened space","The crisis opened space for post-positivist, critical and qualitative paradigms with different ideas of rigour."]],
depth:[
["Relevance movement","Social relevance demands in the 1970s fed the crisis from outside the laboratory."],
["Replication crisis","A later, distinct crisis over reproducibility echoes the older worry about method worship."]]},
"crowding":{
hook:"Density counted, crowding felt: festivals prove high density can delight when control and purpose align.",
learn:[
["Subjective against objective","Crowding is the subjective feeling of too many people, distinct from density, the objective count per area. Arithmetic against experience: the same density crowds a lift and exhilarates a stadium."],
["Control and goals","Crowding stress depends on perceived control and goal interference, not density alone. Being unable to move, choose or complete tasks converts density into stress."],
["Design responses","Partitions, choice of spaces and predictable flow reduce felt crowding without reducing numbers."]],
depth:[
["Animal studies","Calhoun's rat utopias dramatised density pathology, with limited human transfer."],
["Privacy regulation","Altman's theory: crowding is failed privacy regulation, too much access desired."]]},
"cultural-bias":{
hook:"Own norms mistaken for universal ones: bias lives in the instrument and the judge, not the person judged.",
learn:[
["Where bias sits","Cultural bias is judging other cultures by one's own norms, and tests or categories that favour one group. It appears in assessment, diagnosis and research samples. The person judged is not the bias; instrument and judge carry it."],
["Assessment and diagnosis","Tests assuming majority schooling, language and content understate minority ability; diagnostic categories pathologise culturally normal behaviour."],
["Samples","WEIRD samples generalise local norms into human nature — bias at the level of the literature."]],
depth:[
["Ethnocentrism","Sumner's term for ingroup standards treated as universal, bias's attitudinal root."],
["Fairness work","Differential item functioning analysis hunts bias item by item in tests."]]},
"cyber-pornography-consumption":{
hook:"Use, compulsion, impairment: consumption is graded, and disorder begins only where control and functioning fail.",
learn:[
["The gradient","Cyber pornography consumption ranges from occasional use to compulsive patterns affecting relationships and expectations. Escalation and tolerance — needing more or more intense material — mark the shift from use to compulsion."],
["Not disorder by itself","Consumption is not disorder until control and functioning fail: repeated unsuccessful efforts to cut down, continued use despite harm, and time consumed at life's expense."],
["Mechanisms","Addiction mechanisms — cue reactivity, craving, reward sensitisation — operate in compulsive use, whatever the moral evaluation of content."]],
depth:[
["Moral incongruence","Distress often tracks conflict with values more than amount used."],
["Treatment","Cognitive-behavioural and acceptance approaches target compulsion cycles."]]},
"cyber-pornography-implications":{
hook:"Scripts learned, expectations set: implications run through desensitisation and the sexual scripts heavy use teaches.",
learn:[
["Scripts and desensitisation","Implications include desensitisation to material, distorted sexual scripts — expectations of bodies, acts and partners learned from performance media — and relationship conflict where partners' views diverge."],
["Minors' exposure","Minors' exposure is a policy concern: early scripts form before experience can correct them, driving age-verification and education debates."],
["Causation caution","Correlation with attitudes is not proof of causation in either direction; selection and third variables confound simple claims."]],
depth:[
["Script theory","Simon and Gagnon's sexual scripts frame how media templates guide conduct."],
["Media literacy","Teaching production realities counters script distortion better than prohibition alone."]]},
"degeneration-techniques":{
hook:"Damage, stain the debris, read the wiring diagram: degeneration techniques map connections by destroying them selectively.",
learn:[
["Wallerian degeneration","Degeneration techniques trace pathways by damaging a region and staining the degenerating axons and terminals, revealing where fibres from that region project. Wallerian degeneration — the distal axon breaking down after injury — makes projections visible."],
["Retrograde tracers","Retrograde tracers such as horseradish peroxidase travel backward from terminals to cell bodies, mapping inputs to a region. Anterograde tracers map outputs."],
["Connections, not functions","These methods map connections, not functions; what a pathway does needs physiological and behavioural evidence."]],
depth:[
["Human connectomics","Diffusion imaging extends tract tracing to living human brains non-invasively."],
["Lesion logic","Degeneration anatomy underwrote classical localisation of function."]]},
"depressive-disorders":{
hook:"Mood down, pleasure gone, energy drained: depression is a syndrome with duration and count, not a bad week.",
learn:[
["Major episode criteria","Major depression requires two weeks and five symptoms, including depressed mood or anhedonia — loss of pleasure — plus sleep, appetite, energy, concentration, guilt or suicidal changes. Persistent depressive disorder is chronic lower-grade depression; premenstrual dysphoric disorder ties severe symptoms to the cycle."],
["Beck's triad","Beck's cognitive triad — negative views of self, world and future — maintains mood through biased interpretation. Worthlessness and pervasive anhedonia point beyond grief, which comes in waves tied to reminders."],
["Course","Episodes recur; early treatment and relapse prevention change long-term course."]],
depth:[
["Biology and stress","Monoamine, HPA-axis and inflammatory accounts complement cognitive models."],
["Behavioural activation","Scheduling rewarding activity reverses withdrawal's spiral, a first-line psychological treatment."]]},
"diabetes-psychology":{
hook:"Manage daily, prevent complications: diabetes is a behaviour regimen for life, and psychology keeps it livable.",
learn:[
["Two types","Type 1 is autoimmune insulin loss, usually early onset. Type 2 is lifestyle-linked insulin resistance, the epidemic form. Both demand daily monitoring, diet and medication routines — sustained behaviour change without holidays."],
["Self-management work","Adherence, distress and self-management are the psychological issues. Diabetes distress — burnout from relentless regimen — is distinct from depression and responds to regimen simplification and support."],
["Prevention","Lifestyle intervention prevents or delays type 2 diabetes in high-risk groups, psychology as primary prevention."]],
depth:[
["Fear of hypoglycaemia","Anxiety about lows drives defensive overeating and poor control."],
["Technology burden","Continuous monitors help control while adding data fatigue to manage."]]},
"digital-etiquette":{
hook:"Same respect, new medium: digital etiquette restores the restraint anonymity lowers.",
learn:[
["Norms online","Digital etiquette is norms of respectful, safe conduct online — privacy, consent, tone and permanence of posts. Consent before posting others' images; permanence before posting your own. Screenshots outlive deletion."],
["Anonymity and restraint","Anonymity lowers restraint through disinhibition; etiquette restores it by norms — assume a human reader, a future employer and a permanent record."],
["Tone without voice","Text strips paralanguage; brevity reads as coldness, so explicit warmth and clarity are etiquette, not decoration."]],
depth:[
["Context collapse","Audiences merge online; posts written for friends reach employers and strangers."],
["Digital citizenship","Schools teach etiquette as safety and respect combined."]]},
"disability-discrimination":{
hook:"Barriers disable more than bodies: remove the barrier and disability shrinks while impairment stays the same.",
learn:[
["Social model","The social model holds disability is produced by barriers — inaccessible buildings, inflexible work, stigma and exclusion — not only bodies. Removing barriers reduces disability without changing impairment, the model's decisive test."],
["Compounded exclusion","Stigma, exclusion and inaccessible environments compound impairment across education, employment and care. Discrimination is the mechanism, marginalisation the result."],
["Indian frame","The RPwD Act's rights frame governs Indian context: accessibility and reasonable accommodation as entitlements, not favours."]],
depth:[
["Universal design","Designing for the widest range from the start beats retrofitting access."],
["Attitudinal barriers","Low expectations disable through denied opportunity as surely as stairs."]]},
"dissociative-disorders":{
hook:"Memory and identity come apart: dissociation fragments what psychosis distorts — the distinction matters.",
learn:[
["The family","Dissociative identity disorder disrupts identity with memory gaps for everyday events. Dissociative amnesia loses autobiographical memory, sometimes with fugue travel. Depersonalisation detaches from self; derealisation from surroundings. Typically linked to trauma, especially early and chronic."],
["Dissociation against psychosis","Dissociation fragments memory and identity; psychosis distorts reality testing with delusions and hallucinations. Depersonalisation is self, derealisation surroundings — NET swaps them."],
["Mechanism","Dissociation begins as protection: unbearable experience is compartmentalised, at later cost to continuity."]],
depth:[
["Controversy","DID's validity and iatrogenic shaping remain debated; trauma linkage is the consensus core."],
["Treatment","Phase-oriented therapy: stabilisation, trauma processing, integration."]]},
"domestic-violence-consequences":{
hook:"Fear organises daily life: consequences spread from victim to witnessing children, and safety precedes therapy.",
learn:[
["Consequences","Psychological consequences include depression, anxiety, PTSD and learned helplessness — the belief that nothing changes the violence, learned from unpredictable control. Intergenerational transmission carries patterns into children's relationships."],
["Witnessing children","Children witnessing violence show effects similar to direct victims: trauma symptoms, aggression, school problems. Exposure itself is harm."],
["Safety first","Safety precedes therapy: no psychological work succeeds while danger continues; risk assessment and protection planning come before processing."]],
depth:[
["Trauma bonding","Intermittent kindness within control binds victims confusingly to abusers."],
["Economic dependence","Financial control traps as effectively as locks; independence resources are treatment."]]},
"domestic-violence":{
hook:"Power and control, not lost temper: domestic violence is a system of coercion, and the cycle keeps it turning.",
learn:[
["Coercive control","Domestic violence is coercive control — physical, sexual, emotional and economic abuse within intimate and family relationships. Control, not anger alone, organises it: abusers are often calm with outsiders and selective in targets."],
["Cycle of violence","Tension building, acute battering, then contrition or honeymoon: the cycle's remorse phase renews hope and attachment, resetting the pattern. Consequences sit in the companion topic."],
["Forms","Isolation, monitoring, threats and financial restriction are violence's non-physical instruments, often preceding assault."]],
depth:[
["Duluth model","The power-and-control wheel maps tactics surrounding physical and sexual violence."],
["Leaving risk","Separation is the most dangerous period; planning must assume escalation."]]},
"emotion-regulation":{
hook:"Reappraise early or suppress late — different bills: Gross's process model prices regulation strategies by timing.",
learn:[
["Five families","Emotion regulation is how people influence which emotions they have, when, and how they experience and express them. Gross's process model runs situation selection, situation modification, attentional deployment, cognitive change and response modulation — five families in order."],
["Reappraisal against suppression","Reappraisal, cognitive change, alters feeling itself with low cost. Suppression, response modulation, hides expression while arousal and memory costs rise. Early strategies are cheaper than late ones."],
["Up-regulation too","Regulation includes up-regulating positives — savouring, sharing good news — not only dampening negatives."]],
depth:[
["Flexibility","Adaptive regulation matches strategy to context; rigid use of any strategy harms."],
["Development","Caregivers co-regulate infants; self-regulation grows through childhood."]]},
"environmental-applications":{
hook:"Norms move what attitudes only bless: descriptive norms shift green behaviour that information campaigns cannot.",
learn:[
["Norm-based interventions","Environmental applications address pro-environmental behaviour through norm-based interventions: descriptive norms — most guests reuse towels — shift behaviour attitudes alone cannot. Convenience and norms outweigh attitudes in predicting action."],
["Commons dilemmas","Commons dilemmas structure overuse: individual gain, collective cost, from fisheries to carbon. Solutions redesign incentives, visibility and group identity."],
["Place attachment","Attachment to place motivates protection; abstract planet appeals motivate less than loved localities."]],
depth:[
["Feedback displays","Real-time energy feedback cuts consumption by making the invisible visible."],
["Default options","Green defaults enrol the indifferent majority without forbidding choice."]]},
"eustress-distress":{
hook:"Challenge energises, threat overwhelms: Selye's two stresses share physiology and differ in appraisal.",
learn:[
["Two stresses","Eustress is positive, motivating stress enhancing performance — the athlete's readiness, the speaker's edge. Distress is harmful stress overwhelming coping. Eustress is still stress physiologically; arousal systems do not distinguish celebration from danger."],
["Optimum curve","The same arousal curve underlies both: optimum stress maximises efficiency, too little bores, too much breaks performance — Yerkes-Dodson in stress dress."],
["Appraisal decides","Appraisal and resources decide which: demands read as challenge with adequate resources produce eustress; threat with inadequate resources, distress."]],
depth:[
["Challenge against hindrance","Workplace research separates challenge stressors that engage from hindrance stressors that only obstruct."],
["Recovery","Even eustress needs recovery; chronic activation without rest becomes allostatic load."]]},
"experimental-analytical-paradigm":{
hook:"Experiment, objectivity, analysis: the paradigm that built scientific psychology — and stripped its context.",
learn:[
["Commitments","The experimental-analytical paradigm takes systematic experimentation, objectivity and analysis as the route to psychological knowledge. Realist ontology, objectivist epistemology, experimental and manipulative methodology: the package is coherent and productive."],
["Criticism","Criticised for stripping context and meaning: variables isolated in laboratories may not behave as they do in lives, and imposed categories misrepresent experience."],
["Legacy","Its tools remain psychology's core; the crisis added paradigms around it rather than replacing experiment."]],
depth:[
["Internal validity","Control buys causal confidence at ecological cost — the paradigm's standing trade."],
["Replication","Its own standards exposed reproducibility failures, self-correction in action."]]}
,
"exploratory-behaviour":{
hook:"Novelty itself rewards: monkeys work puzzles for no food, children investigate everything — exploration is motivated, not idle.",
learn:[
["Driven by curiosity","Exploratory behaviour is investigation of novel stimuli and environments, driven by curiosity and arousal rather than tissue need. Harlow's monkeys solved puzzles unrewarded, drive-reduction's counterexample: no deficit was reduced, yet behaviour persisted."],
["Berlyne's collative variables","Berlyne's collative variables — novelty, complexity, incongruity, surprisingness — raise arousal that exploration reduces. Moderate levels attract; extremes repel. Arousal potential explains why the same object bores after familiarity."],
["Two kinds","Specific exploration targets a particular stimulus; diversive exploration seeks stimulation generally when bored."]],
depth:[
["Play as exploration","Play rehearses skills and maps environments at low cost, exploration in developmental form."],
["Information seeking","Modern accounts price exploration as information gain, balancing explore against exploit."]]},
"conditioning-acquisition":{
hook:"Fast rise, flat top: acquisition grows by shrinking increments toward an asymptote set by the pairing's strength.",
learn:[
["The curve","Acquisition is growth of the conditioned response over CS-US pairings: fast early gains, then an asymptote — negatively accelerated growth. Each pairing adds less as the outcome becomes predicted."],
["What sets rate","Rate depends on CS salience, US intensity, inter-stimulus interval and prior exposure. Short-delay forward conditioning, CS just before US, acquires fastest; simultaneous and backward pairings are weak."],
["Partial pairing","Partial pairing acquires slower but resists extinction longer — unpredictability keeps the association alive."]],
depth:[
["Rescorla-Wagner","Learning per trial is proportional to surprise: asymptote when prediction matches outcome."],
["Latent inhibition","Pre-exposed stimuli acquire slowly; familiarity without consequence teaches irrelevance."]]},
"feature-integration-model":{
hook:"Features free, binding costs attention: colour and shape register everywhere at once, but gluing them into objects takes focus.",
learn:[
["Two stages","Feature integration theory, Treisman and Gelade 1980: features are registered pre-attentively in parallel across the field; focused attention binds them into objects at locations. Registration is free; binding is the attentional work."],
["Evidence","Pop-out search for a unique feature is fast and parallel; conjunction search, red-and-vertical among red-horizontal and green-vertical, is serial and slow. Illusory conjunctions — reporting a red X when shown red O and green X under brief display — prove binding is a separate, fallible stage."],
["Guided search","Later versions let feature maps guide attention to likely locations, softening strict seriality."]],
depth:[
["Binding problem","How distributed feature activity becomes one object remains neuroscience's binding problem."],
["Neglect","Patients with parietal damage show binding failures on the neglected side."]]},
"neurophysiology-learning":{
hook:"Fire together, wire together: long-term potentiation is learning's cellular footprint in the hippocampus.",
learn:[
["LTP mechanism","Learning changes synapses. Long-term potentiation in the hippocampus is the leading cellular mechanism: Hebbian co-activation of pre- and postsynaptic neurons strengthens synapses via NMDA receptors admitting calcium and AMPA receptors multiplying. LTP is a mechanism, not a memory system."],
["Systems around it","Hippocampus consolidates; cortex stores long-term. Amygdala tags emotional memories. Sleep supports consolidation, spacing practice exploits reconsolidation windows."],
["Evidence","Blocking NMDA receptors impairs spatial learning; enhancing them can improve it — mechanism with behavioural teeth."]],
depth:[
["LTD","Long-term depression weakens synapses, equally necessary for flexible learning."],
["Engram cells","Tagged neuron ensembles reactivated by cues carry specific memories."]]},
"torrance-creativity":{
hook:"Fluency, flexibility, originality, elaboration: Torrance scored divergent thinking and found children both nets missed.",
learn:[
["TTCT","Torrance measured creativity by divergent-thinking tests, the TTCT in verbal and figural forms: fluency, number of ideas; flexibility, variety of categories; originality, statistical rarity; elaboration, detail added. How many uses for a brick is the type item."],
["Creatively handicapped","Creatively handicapped students — high creativity, modest IQ — were missed by both nets of selection, Torrance's educational warning."],
["Not Guilford","The SOI cube is Guilford, not Torrance; Torrance built tests and teaching programmes, Guilford a structure model."]],
depth:[
["Predictive validity","Childhood TTCT scores predict adult creative achievement modestly but really."],
["Training creativity","Divergent-thinking practice improves test performance; transfer is the open question."]]},
"focus-groups":{
hook:"Discussion as data: in focus groups, interaction between participants is itself the evidence.",
learn:[
["How they run","Focus groups collect data from guided group discussion. A moderator steers topics while typically six to ten participants interact — agreeing, dissenting, revealing group norms and shared meanings that individual interviews cannot show."],
["Strengths","Interaction is the point: participants challenge and elaborate each other, surfacing language and consensus as they form. Efficient for exploring views before surveys quantify them."],
["Limits","Weak for sensitive topics and individual depth; dominant voices and conformity distort, and groups, not persons, are the unit."]],
depth:[
["Analysis","Transcripts are coded for themes and interaction patterns, not counted as votes."],
["Homogeneity","Groups homogeneous enough for safety, diverse enough for debate, work best."]]},
"fundamental-attribution-error":{
hook:"Character blamed, situation missed: we explain others by who they are and forget what pressed on them.",
learn:[
["The error","Fundamental attribution error, Ross's term, is overestimating dispositional causes and underestimating situational causes for others' behaviour. Target is others' behaviour; actor-observer bias adds the self contrast."],
["Persistence","Correspondence bias persists even when situational constraints are known — essay writers assigned a position are still judged to hold it. Knowing does not fully correct."],
["Why","The person is perceptually salient, the situation invisible; cultural individualism amplifies the habit."]],
depth:[
["Cognitive load","Correction takes effort; busy judges commit the error more."],
["Consequences","Blaming victims and excusing systems both follow from dispositional default."]]},
"gender-inequality-bias":{
hook:"Rules can discriminate without naming gender: gaps persist after qualifications are held constant.",
learn:[
["Sustained inequality","Gender inequality — unequal access, pay and representation — is sustained by stereotypes and institutional practices. Pay and representation gaps persist after qualifications held constant, through neutral-looking rules, not only open hostility."],
["Glass structures","Glass ceiling blocks ascent; glass cliff appoints women to precarious leadership; glass escalator speeds men in female professions. The metaphors carry evidence."],
["Cultural bias link","Cultural bias supplies the stereotypes institutions then encode as procedure."]],
depth:[
["Audit studies","Identical applications with male or female names receive different callbacks — discrimination measured directly."],
["Care penalty","Motherhood penalties and fatherhood premiums widen gaps at family formation."]]},
"gita-paradigm":{
hook:"Act, release the fruit, know the self: the Gita as paradigm joins disciplined action to equanimity and self-knowledge.",
learn:[
["Karma Yoga","The Gita as paradigm centres disciplined action, equanimity, duty and self-knowledge. Karma Yoga is action performed as duty and offering; nishkama karma is action without attachment to fruits. Act fully, release outcomes."],
["Equanimity","Equanimity toward outcomes — success and failure, praise and blame — is the steady mind the paradigm cultivates, not indifference but unshaken engagement."],
["Self-knowledge","Action purifies; knowledge liberates. The paradigm integrates doing and knowing the self."]],
depth:[
["Three paths","Karma, bhakti and jnana suit different temperaments within one paradigm."],
["Modern use","Equanimity and non-attachment inform stress and leadership programmes."]]},
"working-backward":{
hook:"Goal first, steps reversed: when the destination is clear and paths from it are few, solve backward.",
learn:[
["The strategy","Working backward starts from the goal state and reverse-engineers steps to the start — proofs, mazes, planning. Best when the goal is clear and paths from it are fewer than paths from the start."],
["Heuristic, not obstacle","It is a heuristic strategy, not an obstacle or stage. Means-ends analysis works forward from differences; working backward reasons from the goal. Direction separates them."],
["Backward chaining","In operant training, backward chaining teaches the last step first, each mastered step reinforcing the previous."]],
depth:[
["Planning","Project planning from deadline backward exposes dependencies forward planning hides."],
["Proofs","Geometry and logic proofs often discover routes backward, present them forward."]]},
"guided-imagery":{
hook:"Rehearse calm in pictures: guided imagery directs mental rehearsal until body and confidence follow.",
learn:[
["Directed rehearsal","Guided imagery is therapist-directed, structured mental rehearsal of calming scenes or successful coping, engaging sensory detail to lower arousal and build coping confidence. Rehearse calm in pictures, then in life."],
["Uses","Pain, anxiety and performance uses lead: surgical recovery, phobia preparation, athletic rehearsal. Imagery of coping, not only of calm places, builds self-efficacy."],
["Moderators","Vividness and controllability of imagery moderate effects; people differ in both, and training improves them."]],
depth:[
["Imagery rescripting","Rewriting traumatic memory images reduces their emotional charge in therapy."],
["Motor imagery","Imagined practice activates motor circuits, aiding rehabilitation and skill."]]},
"hedonic-eudaimonic-pair":{
hook:"Feel good and function well: hedonic pleasure and eudaimonic meaning are two halves of flourishing, neither alone enough.",
learn:[
["Compared","Hedonic wellbeing is pleasure and satisfaction; eudaimonic is meaning, virtue and self-realisation. The pair distinguishes feeling good from functioning well, Aristippus from Aristotle."],
["Different interventions","Interventions differ: savouring and pleasant-activity scheduling for hedonic; purpose-building, strengths use and contribution for eudaimonic. Neither alone is flourishing; complete wellbeing needs both."],
["Relations","The two correlate substantially yet separate in prediction: meaning buffers adversity pleasure cannot."]],
depth:[
["PERMA","Seligman's model blends hedonic emotion with eudaimonic meaning and accomplishment."],
["Cultural weighting","Cultures differ in prizing pleasure against duty and harmony."]]},
"hiv-aids-psychology":{
hook:"Prevent, adhere, destigmatise: HIV is a manageable chronic infection where behaviour decides outcomes.",
learn:[
["Prevention","Psychology covers prevention behaviour: safe sex and needle safety, testing uptake, and communication with partners. Behavioural prevention works when skills and norms, not only knowledge, change."],
["Adherence","Adherence to antiretroviral therapy keeps viral load suppressed, protecting health and preventing transmission. Routines, support and side-effect management are psychological work."],
["Stigma and coping","Stigma compounds illness burden, deterring testing and disclosure; coping with chronic infection includes identity, relationships and meaning."]],
depth:[
["Treatment as prevention","Suppressed viral load means untransmittable — adherence is public health."],
["Disclosure support","Guided disclosure protects partners and relieves secrecy stress."]]},
"humanistic-existential-school":{
hook:"Growth, meaning, free will — the third force: humanism restored the person psychoanalysis and behaviourism had divided.",
learn:[
["Third force","Humanistic-existential psychology emphasises subjective experience, meaning, agency and personal growth — third force after psychoanalysis and behaviourism. Rogers and Maslow lead the school; existential thinkers add freedom, responsibility and death."],
["Core ideas","Self-actualisation is the direction of growth; unconditional positive regard enables it by removing conditions of worth. Free will against determinism: persons choose, within limits, who they become."],
["Method","Phenomenological description and the therapeutic relationship replace laboratory reduction as evidence."]],
depth:[
["Positive psychology","Seligman's movement institutionalised humanistic themes with experimental methods."],
["Existential therapy","Meaning, isolation and freedom become explicit therapeutic work."]]},
"hypertension-psychology":{
hook:"No symptoms, real danger: hypertension is silent, so adherence must be motivated by consequences patients cannot feel.",
learn:[
["Silent condition","Hypertension is chronically elevated blood pressure, largely silent. Risk rises with obesity, atherosclerosis, salt, inactivity and stress exposure. Stroke and heart disease are the loud consequences of the quiet condition."],
["Adherence problem","Adherence fails because the condition has no symptoms to relieve and medication can cause side effects felt immediately. Silent condition, loud consequences — motivation must come from understanding and routine."],
["Psychological treatment","Stress management, weight and activity programmes, and adherence support lower pressure alongside drugs."]],
depth:[
["White-coat effect","Clinic readings exceed home readings for many; ambulatory monitoring corrects."],
["Hostility link","Chronic hostility and job strain predict pressure elevation over years."]]},
"india-identity-crisis":{
hook:"Imitative of the West, irrelevant at home: the 1990s crisis accused Indian psychology of borrowing without belonging.",
learn:[
["The accusation","The disciplinary identity crisis held Indian psychology imitated Western research and ignored Indian social reality — questions, methods and journals oriented abroad."],
["Voices","Nandy criticised imitative research as colonial in spirit; D. Sinha called for indigenous concepts and theories fitted to Indian conditions."],
["Crisis and remedy","Crisis is the complaint; indigenization is the remedy. Distinguish naming the problem from the programme answering it."]],
depth:[
["Publication incentives","Career rewards for foreign journals sustained imitation structurally."],
["Relevance tests","Research judged by Indian problems addressed became a reform criterion."]]},
"integral-yoga-paradigm":{
hook:"Transform the whole being: Integral Yoga as paradigm integrates physical, mental and spiritual development.",
learn:[
["Integration","Sri Aurobindo's Integral Yoga integrates physical, mental and spiritual transformation — whole-person transformation, broader than physical postures. No faculty is amputated; each is educated and unified."],
["Psychic being and aim","The psychic being guides transformation from within; the supramental aim reaches beyond mind to a consciousness transforming nature itself."],
["Paradigm status","As paradigm it offers ontology of evolving consciousness, method of integral practice and goal of transformed life."]],
depth:[
["Descent","Higher consciousness descends into body and life, not only ascends from them."],
["Education","Integral education applies the paradigm to schooling of the whole child."]]},
"interview-method":{
hook:"Structure trades comparability against depth: every interview format buys one with the other.",
learn:[
["Formats","Interviews gather data through direct questioning. Structured: fixed questions, comparable answers, quantifiable. Semi-structured: guide plus probes, balancing coverage and depth. Unstructured: conversation around themes, maximum discovery. Face to face or remote changes rapport and access."],
["Gains","Rapport and probing are gains: follow-ups clarify, examples surface, sensitive material emerges with trust."],
["Costs","Interviewer bias and social desirability are costs; standardisation and training contain them."]],
depth:[
["Cognitive interviewing","Probing how respondents interpret questions improves survey design."],
["Recording and transcription","Verbatim records permit analysis; summaries filter through the interviewer."]]},
"james-founding-path":{
hook:"Consciousness in use, not in pieces: James founded functionalism on the stream of thought serving adaptation.",
learn:[
["Principles and stream","William James's Principles of Psychology, 1890, founded functionalism: consciousness studied for its use in everyday adaptation. Stream of consciousness — thought flows, personal, continuous, selective — against element inventories."],
["Darwin's influence","Mind as adaptive organ, Darwin's influence throughout: habits, emotions and reasoning exist because they helped organisms cope. James equals function where Titchener equals structure."],
["Founding path","Beside Wundt's laboratory, Freud's clinic and Dilthey's understanding, James is the pragmatic, functional founding path."]],
depth:[
["James-Lange emotion","Bodily change felt is emotion — his theory still anchors feedback research."],
["Habit","Habit as society's fly-wheel: James's psychology of automaticity and character."]]},
"kohlberg-moral-stages":{
hook:"Punishment, exchange, approval, law, contract, principle: Kohlberg scored the reasoning, not the choice.",
learn:[
["Six stages, three levels","Preconventional: punishment-obedience, then instrumental exchange. Conventional: good-boy approval, then law-and-order. Postconventional: social contract, then universal ethical principles. Sequence is invariant; top stages are rare; conventional is the majority adult level."],
["Reasoning scored","Stage is scored from reasoning structure in dilemmas like Heinz, not the choice made: stealing or not can each be argued at several stages."],
["Development engine","Role-taking and cognitive conflict move children between stages; moral education discusses dilemmas one stage up."]],
depth:[
["Gilligan's critique","Care ethics challenged justice-only scoring and its gendered samples."],
["Moral action gap","Reasoning stage predicts behaviour imperfectly; situation and identity intervene."]]}
,
"law-applications":{
hook:"Certain witnesses, uncertain memories: the courtroom's favourite cue, confidence, poorly predicts accuracy.",
learn:[
["Eyewitness memory","Law applications cover eyewitness testimony and its errors: memory is reconstructive and suggestion-prone, post-event information contaminates recall, and line-up procedures bias identification when the suspect stands out or the administrator knows who he is. Blind, sequential line-ups protect the innocent."],
["Juries and confessions","Jury decision-making follows story models and group polarisation; interrogation pressure produces false confessions, especially from juveniles and the suggestible, which juries nonetheless believe."],
["Procedural justice","Procedural justice — voice, neutrality, respect — builds legitimacy and compliance beyond outcome favourability."]],
depth:[
["Confidence reforms","Initial confidence, recorded immediately under fair conditions, predicts better than courtroom certainty."],
["Expert testimony","Psychologists testify on memory science, not on whether this witness lies."]]},
"lindsley-theory":{
hook:"One dial of emotion: Lindsley held intensity is cortical activation, from sleep's calm to panic's peak.",
learn:[
["Activation continuum","Lindsley's activation theory holds emotion varies with level of cortical activation via the reticular activating system: low activation, sleep and calm; high activation, intense emotion. Emotions sit on a single arousal continuum; activation level is emotional intensity."],
["What it cannot do","It explains intensity, not which emotion: joy and rage share high activation. Quality needs appraisal or pattern beyond the dial."],
["Chronology","Emotion theory order runs James-Lange, Cannon-Bard, Lindsley, Schachter-Singer — bodily feeling, central pattern, activation, then cognition labelling arousal."]],
depth:[
["Arousal and performance","Activation theory underwrites inverted-U relations between arousal and performance."],
["EEG evidence","Cortical desynchronisation indexes activation, Lindsley's physiological anchor."]]},
"logical-empiricism":{
hook:"Positivism's philosophy of science: objective reality, dualist knower and known, experiment as arbiter.",
learn:[
["Commitments","Logical empiricism tied psychology to positivist assumptions: objective reality independent of observers, dualist separation of knower and known, and experimental method as knowledge's route. Realism plus objectivism plus manipulation form the package."],
["Critiques","Critiques cite context-stripping, theory-ladenness of observation — data never arrive uninterpreted — and exclusion of meaning from science. Logical empiricism's own philosophers found its verification principle untenable."],
["Legacy","Operational definitions and hypothesis testing descend from it, even as its philosophy faded."]],
depth:[
["Unity of science","The movement sought one language and method for all sciences, psychology included."],
["Post-positivism","Fallible realism replaced certainty while keeping empirical discipline."]]},
"macro-conflict-resolution":{
hook:"Institutions must change, not only fighters: macro resolution rebuilds the structures that made violence rational.",
learn:[
["Tools at scale","Macro-level conflict resolution works through diplomacy, peacekeeping, truth commissions and institutional reform after mass violence. Diplomacy negotiates, peacekeeping protects space, truth commissions establish record."],
["Transitional justice","Transitional justice balances accountability with rebuilding trust: trials, amnesties, reparations and reform in combinations each society negotiates. Reconciliation needs truth and justice, not only ceasefire."],
["Ceasefire is not reconciliation","Stopping killing is negative peace; repaired institutions and relations are the macro goal."]],
depth:[
["Spoilers","Actors profiting from conflict sabotage settlements; managing them is design work."],
["Local ownership","Imposed settlements decay; locally owned institutions endure."]]},
"marginalisation":{
hook:"Pushed to the edge of participation: marginalisation is structural exclusion from resources, participation and recognition.",
learn:[
["Structural position","Marginalisation is exclusion from resources, participation and recognition at society's edges. It is a structural position, not merely feeling left out, produced by discrimination, stigma and institutional design."],
["Relation to discrimination","Discrimination is the behavioural engine; marginalisation is the resulting position. Groups can be marginalised by accumulated rules without any single discriminator."],
["Empowerment answers","Empowerment models answer marginalisation by restoring participation: voice in decisions, access to resources, recognition of identity."]],
depth:[
["Intersectionality","Marginalisations compound across caste, gender, disability and poverty."],
["Centre and periphery","Fanon and dependency traditions frame marginalisation globally as well as locally."]]},
"testing-military-settings":{
hook:"Mass screening and classification: testing's first big job was sorting a million soldiers, and group testing was born there.",
learn:[
["Army Alpha and Beta","Military testing began with large-scale screening in the First World War: Army Alpha, verbal, for literate recruits; Army Beta, non-verbal, for others. Group testing itself was born of military need — individual Binet testing could not scale."],
["Classification continues","Aptitude classification for roles and training continues through batteries such as the ASVAB, matching recruits to specialties by measured abilities."],
["Cut scores","Cut scores balance quality against manpower: raise them and quality rises while numbers fall, a policy trade statistics informs."]],
depth:[
["Validity legacy","Military selection research built modern validity and utility analysis."],
["Fairness debates","Alpha and Beta results fed immigration and eugenics controversies, testing's cautionary history."]]},
"mbct":{
hook:"Notice thoughts, don't fuse: MBCT prevents depressive relapse by changing relationship to thoughts, not their content.",
learn:[
["Target and origin","Mindfulness-based cognitive therapy, by Segal, Williams and Teasdale, prevents depressive relapse in recurrent depression. It combines mindfulness meditation with cognitive therapy elements in an eight-week group programme."],
["Decentring","Decentring changes relationship, not content: thoughts are noticed as mental events passing, not facts to obey or dispute. Early warning signs of relapse are met with awareness instead of rumination."],
["Evidence","Relapse reduction is strongest for patients with three or more previous episodes."]],
depth:[
["Rumination","MBCT interrupts ruminative cycles that convert low mood into episode."],
["Against CBT","CBT restructures thought content; MBCT de-centres from thoughts altogether."]]},
"media-conflict-resolution":{
hook:"Choose frames that open dialogue: peace media reports causes and solutions, not only casualties.",
learn:[
["Peace media","Media and conflict resolution covers peace media, early warning and responsible reporting in divided societies. Peace journalism reports causes and solutions, not only casualties and winners."],
["Selection shapes perception","Selection shapes perception: which violence is covered, whose voices quoted, what history supplied. More coverage is not better coverage when frames inflame."],
["Early warning","Media monitoring can warn of escalation — hate speech spikes, rumour cascades — enabling prevention."]],
depth:[
["Soap operas for peace","Entertainment-education dramas model intergroup cooperation to mass audiences."],
["Journalist safety","Reporting conflict responsibly requires protecting reporters from all sides."]]},
"media-conflict-role":{
hook:"Frames inflame or humanise: media's role in conflict is never neutral when frames assign blame.",
learn:[
["Framing and agenda","Media's role spans framing — how stories define problem and culprit; agenda-setting — selecting what matters; peace journalism; and countering hate propaganda. Frames assign blame before facts are weighed."],
["Escalate or de-escalate","Media can escalate through enemy images, dehumanising labels and rumour, or de-escalate through humanising coverage showing ordinary life across lines."],
["Responsibility","Reporting conflict is not neutral when frames blame; professional standards are conflict interventions themselves."]],
depth:[
["Propaganda history","Radio incitement in Rwanda shows media as weapon; counter-speech is the reply."],
["Social media","Algorithmic amplification rewards outrage, a new escalation structure."]]},
"medieval-period-psychology":{
hook:"Soul, morality, theology: medieval thought housed psychology's questions inside faith and philosophy.",
learn:[
["Soul and morality central","Medieval thought treated soul, knowledge and morality inside philosophical and religious frameworks. Aristotle filtered through Aquinas: faculties of soul, virtue and vice, reason and will. Knowledge was tied to faith-reason debates."],
["No independent discipline","No independent discipline of psychology yet existed; its questions lived in theology, medicine and moral philosophy. Modern contrast: mind studied within science, by experiment."],
["Preservation","Medieval scholars preserved and commented Greek works, transmitting psychology's inheritance."]],
depth:[
["Faculty psychology","Powers of soul — vegetative, sensitive, rational — prefigure functional analysis."],
["Melancholy","Humoral medicine medicalised mood within theological culture."]]},
"meditation-stress":{
hook:"Train attention, lower reactivity: meditation is a family of practices, broader than mindfulness alone.",
learn:[
["Two families","Meditation includes concentrative practice, attention on one object, and mindfulness, open monitoring of experience. Both train attention; regular practice lowers physiological arousal and improves attention regulation. Effects build with practice dose."],
["Stress mechanism","Decentering and reduced reactivity interrupt stress appraisal cycles; breath and body awareness down-regulate autonomic arousal."],
["Umbrella term","Meditation is the umbrella, broader than mindfulness; mantra, visualisation and movement forms sit under it."]],
depth:[
["Adverse effects","Intensive practice can surface anxiety and trauma; guidance and screening matter."],
["Dose research","Minutes daily outperform occasional retreats for stress outcomes in most trials."]]},
"mental-status-examination":{
hook:"Look, listen, test, judge insight: the MSE is psychiatry's physical examination, headings in order.",
learn:[
["Headings","Mental Status Examination structures assessment of appearance, behaviour, speech, mood, affect, thought, perception, cognition and insight. Headings in order are examinable; completeness prevents missing risk or cognition."],
["Distinctions","Mood is sustained feeling inside, reported; affect is expressed emotion outside, observed. Thought form is how thinking flows — loosening, flight of ideas; thought content is what it contains — delusions, obsessions, suicidal ideas."],
["Insight and judgement","Insight grades awareness of illness; judgement tests practical reasoning. Both guide treatment planning."]],
depth:[
["Cognitive screening","Orientation, attention and memory tests anchor the cognition heading."],
["Risk assessment","Suicidal and violent ideation are asked directly within thought content."]]},
"migration-consequences":{
hook:"New place, old identity, both negotiated: migration's stress is load, not weakness.",
learn:[
["Acculturative stress","Psychological consequences include acculturative stress, loss, discrimination and resilience in resettlement. Stress rises with cultural distance, language loss and status drop — the physician driving a taxi carries identity injury beyond income loss."],
["Berry's strategies","Integration, assimilation, separation and marginalisation organise outcomes; integration generally protects mental health best."],
["Resilience","Migrants often show resilience and selection effects; stress is load to support, not weakness to pathologise."]],
depth:[
["Second generation","Children negotiate parents' heritage against school culture, a distinct stress."],
["Refugee trauma","Forced migration adds persecution trauma to acculturation load."]]},
"migration":{
hook:"Move, adapt, negotiate identity: migration joins geography to psychology through acculturation.",
learn:[
["Movement and motives","Migration is movement across regions or borders for work, safety or family, with acculturation stress and identity negotiation following arrival. Push and pull factors explain flows; psychology explains adjustment."],
["Berry's four","Integration keeps heritage and joins new culture; assimilation drops heritage; separation keeps heritage, rejects new; marginalisation loses both. Two questions — maintain heritage, engage host — generate the four."],
["Host society","Receiving society attitudes constrain which strategies are available; integration needs welcome."]],
depth:[
["Transnational ties","Remittances, calls and visits sustain identity across borders."],
["Internal migration","Rural-urban moves within countries carry similar acculturation psychology."]]},
"moral-development-domain":{
hook:"Feeling, reasoning, acting: moral development is not one thing, and its parts can lag each other.",
learn:[
["Integrated domain","Moral development integrates conscience, empathy, prosocial behaviour and moral reasoning. Empathy and perspective-taking underpin comforting and helping from toddlerhood."],
["Reasoning's territory","Reasoning structure is Kohlberg's territory; behaviour and emotion live in this broader domain. Behaviour can lag reasoning — knowing right, doing otherwise, under temptation or pressure."],
["Conscience","Guilt after transgression and pride in repair mark internalised standards, socialised through discipline that explains rather than merely punishes."]],
depth:[
["Moral identity","Seeing oneself as a moral person bridges reasoning and action."],
["Domain theory","Children distinguish moral rules from conventions early, harm-based and universal."]]},
"motivational-competence":{
hook:"Right goals, sustained effort, timely letting go: competence manages motivation across time, including quitting well.",
learn:[
["Components","Motivational competence is capacity to set realistic goals, sustain effort, use feedback and disengage or re-engage when goals block. Selection, persistence and flexible adjustment together — fit among goals, effort and feedback."],
["Letting go","Rigid persistence on impossible goals is incompetence, not strength: it wastes resources and health. Disengagement frees capacity; re-engagement with new goals restores purpose."],
["Self-regulation","Efficacy beliefs and feedback loops calibrate effort to progress, preventing both premature quitting and futile grinding."]],
depth:[
["Goal adjustment in ageing","Selective optimisation with compensation is motivational competence across lifespan."],
["Burnout","Persistence without recovery or progress is competence failure, not virtue."]]},
"multiculturalism-school":{
hook:"Culture shapes the process itself: multiculturalism treats diversity as substance, not decoration.",
learn:[
["Core claim","Multiculturalism holds culture, identity and context shape psychological processes and practice — not merely add noise to universal laws. Perception, self, emotion and reasoning develop inside cultural practices."],
["Practice implications","Cultural context belongs in assessment and therapy: language, norms, explanatory models. Bias in tests and categories is a central concern, audited rather than assumed away."],
["Diversity as substance","Diversity is substance, not decoration: different psychologies, not one psychology with varied samples."]],
depth:[
["Cultural competence","Therapist skill in client's cultural frame predicts engagement and outcome."],
["Indigenous psychologies","Multiculturalism licences theory built from local concepts."]]},
"music-therapy":{
hook:"Music as treatment, not wallpaper: a trained therapist, clinical goals, and music made or heard on purpose.",
learn:[
["Structured use","Music therapy is structured use of music — listening, improvisation, songwriting — by a trained therapist to reduce stress, anxiety and pain. Clinical goals distinguish it from background music."],
["Listening and making","Passive listening lowers arousal; active music-making adds expression, mastery and social connection. Listening calms; making expresses."],
["Settings","Hospitals, dementia care, rehabilitation and mental health use music where words or movement are limited."]],
depth:[
["Entrainment","Rhythm entrains movement and breathing, aiding gait rehabilitation."],
["Preference","Preferred music works best; imposed taste can irritate rather than soothe."]]},
"dimensions-of-research":{
hook:"Name the dimension before the label: research varies by aim, data, setting, time and generality.",
learn:[
["Dimensions","Research varies along dimensions: basic-applied aim, quantitative-qualitative data, laboratory-field setting, cross-sectional-longitudinal time, nomothetic-idiographic generality. A study takes a position on each; labels name positions, not essences."],
["Nomothetic and idiographic","Nomothetic seeks general laws across people; idiographic studies the unique individual case. Both are psychology; they answer different questions."],
["Cautions","Longitudinal is not automatically experimental; field is not automatically qualitative. Dimensions cross freely."]],
depth:[
["Mixed positions","Programmes of research move along dimensions as questions mature."],
["Ecological validity","Setting dimension trades control against real-world resemblance."]]},
"nature-development":{
hook:"Ordered change across the whole lifespan: development is multidimensional, multidirectional and plastic.",
learn:[
["Systematic change","Development is systematic, organised change across the lifespan — growth, maturation and learning producing qualitative as well as quantitative change. New structures emerge, not only bigger old ones."],
["Three properties","Multidimensional: biological, cognitive, socioemotional together. Multidirectional: gains and losses at every age. Plastic: modifiable by experience within limits. Decline and reorganisation are development too, not its absence."],
["Context","Historical and cultural contexts shape pathways; cohorts develop differently in different times."]],
depth:[
["Lifespan theory","Baltes's principles frame development as lifelong, contextual and multidisciplinary."],
["Sensitive periods","Plasticity is greatest early for some systems, lifelong for others."]]}
,
"nature-social-psychology":{
hook:"Actual, imagined, implied: Allport's three presences define social psychology's territory in one sentence.",
learn:[
["Allport's definition","Social psychology is the scientific study of how thoughts, feelings and behaviours are influenced by the actual, imagined or implied presence of others — Gordon Allport, 1954, verbatim. An imagined audience and implied norms influence as surely as a crowd."],
["Situation over disposition","Situation over disposition is its founding bet: small situational changes produce large behaviour changes, from bystander diffusion to obedience. Individuals in social context, experimentally studied, are the unit."],
["Neighbours","Sociology studies groups and institutions; personality studies stable individual differences; social psychology studies the person-situation transaction."]],
depth:[
["Social cognition","Later decades added how people think about the social world to how it moves them."],
["Culture","Cross-cultural work tests which situational effects are universal."]]},
"need-affiliation":{
hook:"Affiliation wants company, not command: McClelland's need for friendly relationships and acceptance.",
learn:[
["The need","Need for affiliation is desire for friendly, close relationships and acceptance, measured through TAT imagery of companionship. High-affiliation people seek approval, avoid conflict and work well cooperatively."],
["Workplace signature","They are poor disciplinarians, reluctant to make hard decisions that cost liking, but good cooperators and team builders. Affiliation wants company; power wants impact; achievement wants standards."],
["Measurement","TAT stories scored for companionship imagery reveal the motive below self-report."]],
depth:[
["Affiliation and stress","Affiliation need rises under threat; misery loves company, measurably."],
["Leadership fit","High affiliation undermines managerial effectiveness where tough calls dominate."]]},
"need-power":{
hook:"Power wants impact: personalised power serves the self, socialised power serves the group and marks leaders.",
learn:[
["The need","Need for power is desire to influence, control or have impact on others, measured through TAT imagery of dominance and prestige. Power wants impact; achievement wants standards of excellence; affiliation wants company."],
["Two kinds","Personalised power serves the self — dominance, status, winning. Socialised power serves the group — organising, empowering, institution-building — and marks effective leaders in McClelland's research."],
["Leadership motive pattern","Effective leaders combine high socialised power, moderate achievement and low affiliation."]],
depth:[
["Power and responsibility","Socialised power pairs influence with restraint and long time horizons."],
["Power stress","Blocked power motives raise stress hormones in high-power people."]]},
"non-violence":{
hook:"Resist the act, spare the person: non-violence is active resistance without harming, not passive submission.",
learn:[
["Principled refusal","Non-violence is principled refusal of violence with active resistance — satyagraha, truth-force; civil disobedience; constructive programme building alternatives. It confronts injustice without harming persons, converting opponents rather than defeating them."],
["Gandhi's anchor","Gandhi anchors the Indian tradition: means and ends are inseparable, so violent means corrupt the peace they claim to win."],
["Effectiveness","Non-violent campaigns succeed more often than violent ones in research on civil resistance, through participation breadth and legitimacy."]],
depth:[
["Ahimsa","Non-harming extends to thought and speech, an inner discipline before tactic."],
["Constructive programme","Building the alternative — schools, cooperatives, sanitation — is resistance's positive half."]]},
"ocd-related-disorders":{
hook:"Intrusion, ritual, brief relief, repeat: OCD's cycle teaches the brain that rituals saved it, so rituals return.",
learn:[
["The cycle","Obsessions intrude — unwanted thoughts, images, urges; compulsions neutralise — rituals performed to reduce distress. Brief relief reinforces the ritual and prevents learning the obsession was harmless. Repeat."],
["Related disorders","The chapter groups body dysmorphic disorder, hoarding, trichotillomania and excoriation with OCD: repetitive behaviours and preoccupations unite them. DSM-5 gave them their own chapter, not anxiety disorders."],
["Treatment","Exposure and response prevention is treatment of choice: face the obsession, block the ritual, let anxiety fall on its own."]],
depth:[
["Insight varies","Some patients know rituals are excessive; others are convinced — insight specifiers capture this."],
["Brain circuits","Cortico-striatal loops hyperactivate; treatment normalises them."]]},
"one-way-anova":{
hook:"One factor, degrees of freedom k minus 1 and N minus k: one-way ANOVA compares means across levels of a single factor.",
learn:[
["Structure","One-way ANOVA compares means across levels of a single factor: df-between equals k minus 1 groups, df-within equals N minus k. F equals MS-between over MS-within. One factor: df (k-1, N-k)."],
["Relation to t","With two groups, F equals independent t squared — ANOVA generalises the t-test to many groups in one omnibus test controlling Type I error."],
["After F","Omnibus test first; post-hoc comparisons locate which means differ."]],
depth:[
["Effect size","Eta squared reports variance explained alongside F."],
["Assumptions","Independence, normality, equal variances — robustness grows with balanced n."]]},
"microelectrode-studies":{
hook:"One neuron at a time: microelectrodes trade coverage for precision, and Hubel and Wiesel read vision cell by cell.",
learn:[
["Single-unit recording","Microelectrode studies record single neurons or small populations with fine electrodes, revealing receptive fields and response properties. Precision over coverage: one cell's tuning, exactly known."],
["Hubel and Wiesel","Visual cortex work is the landmark: orientation-selective cells responding to edges at angles, ocular dominance columns organising eye input. Feature detection became physiology."],
["Signal type","Electrical activity, not blood flow, is measured — spikes directly, unlike imaging's vascular proxy."]],
depth:[
["Place cells","Hippocampal place cells, found by microelectrodes, map space neuron by neuron."],
["Ethics and limits","Invasive recording is largely animal work; human use is clinical and rare."]]},
"paradigmatic-controversies":{
hook:"Paradigm fights are about assumptions, not data points: one experiment cannot settle them.",
learn:[
["What is disputed","Paradigmatic controversies are disputes over reality, knowledge and method — ontology, epistemology, methodology triples compared across paradigms. Positivism versus its alternatives is the standing example."],
["Why data do not settle","Each paradigm defines what counts as data and evidence, so findings persuade only inside shared assumptions. Assumptions, not data points, are the battleground."],
["Productive outcome","Controversies clarify commitments and sometimes birth hybrid programmes."]],
depth:[
["Kuhn's incommensurability","Paradigms may lack common measure, making debate partly translation."],
["Indian debates","Positivism against indigenous paradigms is the local form of the fight."]]},
"parental-mediation":{
hook:"Discuss, limit, share — in balance: parental mediation shapes children's digital lives three ways.",
learn:[
["Three forms","Parental mediation of digital usage takes three forms: active discussion of content, restrictive rules on time and access, and co-use, sharing the experience. Discuss, limit, share."],
["What works","Active mediation discusses content and builds critical literacy best; restriction alone teaches avoidance, not judgement, and can drive secret use. Co-use shares experience and opens conversation naturally."],
["Age gradient","Restriction suits young children; active mediation grows as autonomy does."]],
depth:[
["Modelling","Parents' own phone habits mediate more than their rules."],
["Technical tools","Filters support but cannot replace conversation and literacy."]]},
"product-moment-correlation":{
hook:"Interval data, linear relation, df equals n minus 2: Pearson's r prices straight-line association.",
learn:[
["Definition","Pearson's product-moment correlation measures linear association between two interval or ratio variables. r ranges minus 1 to plus 1; sign is direction, magnitude is strength. Significance test df equals n minus 2."],
["Assumptions","Linearity, roughly bivariate normal distribution, and no extreme outliers distorting the line. Outliers distort Pearson badly — one point can manufacture or destroy r."],
["Choice tested","Pearson versus Spearman choice is tested: ordinal or monotonic-but-curved data belong to Spearman's ranks."]],
depth:[
["r squared","Squaring r gives shared variance, the interpretable effect size."],
["Restriction of range","Narrow samples shrink r below population truth."]]},
"peer-pressure":{
hook:"Sideways pressure from equals: peer pressure peaks in adolescence and pushes toward whatever the group norms prize.",
learn:[
["Sideways, not vertical","Peer pressure is influence from age-mates toward group norms — sideways pressure from equals, against obedience's vertical pressure from authority. It operates through normative conformity and identification with the group."],
["Adolescent peak","Strongest in adolescence, when belonging and identity are developmental tasks and adult authority is being renegotiated."],
["Direction follows norms","Direction depends on reference group norms — toward risk or protection alike. Prosocial peer groups pressure toward achievement and kindness."]],
depth:[
["Selection against socialisation","Adolescents choose peers like themselves; similarity is partly selection, not only pressure."],
["Resistance skills","Refusal rehearsal and alternative belonging reduce harmful compliance."]]},
"performing-art-therapy":{
hook:"Act it out to work it through: performing art therapy enacts what discussion alone cannot reach.",
learn:[
["Enactment as mechanism","Performing art therapy uses drama, dance, movement and music therapeutically for expression, embodiment and social connection. Enactment, not discussion alone, is mechanism: the body rehearses new responses in scene."],
["Psychodrama","Moreno's psychodrama enacts roles and scenes — protagonist, auxiliaries, director — to gain insight and practise alternatives. Role reversal builds perspective-taking concretely."],
["Separate from visual art","Separate from visual art therapy: performance is temporal, embodied and social where drawing is object-based."]],
depth:[
["Dance movement therapy","Movement patterns mirror emotional states; changing movement shifts feeling."],
["Safety","Enactment needs containment; scenes are titrated to tolerance."]]},
"personal-space":{
hook:"A bubble you carry: personal space moves with the person, territory stays — invasion triggers compensation.",
learn:[
["Hall's zones","Personal space is the portable, invisible bubble around the body whose invasion causes discomfort. Hall's zones run intimate, personal, social and public, expanding with formality and strangeness."],
["Variation and compensation","Size varies by culture, relationship, gender and setting. Invasion triggers compensation: step back, avert gaze, angle the body — restoring equilibrium without words."],
["Space against territory","Personal space moves with the person; territory is a place defended. NET swaps them."]],
depth:[
["Crowding link","Forced invasion in lifts and queues produces the classic stare-at-floor compensation."],
["Design","Seating arrangements and queue design manage bubbles architecturally."]]},
"persuasion":{
hook:"Change the mind first, behaviour follows: persuasion works through source, message and receiver.",
learn:[
["Variables","Persuasion is deliberate attempts to change attitudes through communication. Source credibility and attractiveness, message structure, and receiver involvement decide impact. Change the mind first; behaviour follows when conditions allow."],
["Message findings","Two-sided messages with refutation persuade resistant audiences better than one-sided. Fear appeals work at moderate intensity with a clear remedy; terror without remedy produces denial."],
["Routes","Central processing of arguments yields durable change; peripheral cues yield temporary compliance — elaboration likelihood."]],
depth:[
["Inoculation","Pre-exposing weak counterarguments builds resistance to later persuasion."],
["Reactance","Perceived pressure to comply can boomerang into opposite attitudes."]]},
"post-positivism":{
hook:"Realism without certainty: post-positivism keeps objective reality and admits our knowledge of it is fallible.",
learn:[
["Critical realism","Post-positivism keeps realism but admits fallibility: theory-ladenness, context and values limit objectivity. Critical realism is its ontology — reality exists, mechanisms are real, knowledge is probable. Findings are probably true, never certain."],
["Not anything goes","Positivism with humility, not relativism: evidence still arbitrates, replication still matters, some accounts are simply better supported."],
["Method pluralism","Triangulation across methods compensates individual fallibilities."]],
depth:[
["Popper's falsification","Conjecture and refutation replaced verification as science's logic."],
["Values in science","Values choose questions and applications; evidence constrains answers."]]},
"postcolonialism-psychology":{
hook:"Whose categories count as knowledge? Postcolonialism questions the categories themselves, not only the examples.",
learn:[
["Category critique","Postcolonialism asks how inherited Western categories decide what counts as legitimate psychological knowledge. Not adding local examples to Western theory, but questioning the categories themselves — intelligence, self, disorder as framed."],
["Local traditions as sources","Local traditions count as knowledge sources, not data: Indian concepts theorise, they do not merely illustrate. Critique targets assumptions, not chronology."],
["Power and knowledge","Colonial institutions installed the categories; decolonising psychology examines that installation's continuing effects."]],
depth:[
["Epistemic justice","Whose testimony counts is a justice question inside science."],
["Indigenous programme","Indian psychology is postcolonial critique turned constructive."]]},
"primary-secondary-motives":{
hook:"Primary keeps body alive; secondary keeps self in society: motives divide by origin and function.",
learn:[
["Primary motives","Primary motives are unlearned and physiological — hunger, thirst, sex, sleep — serving homeostasis. They arise from bodily states and press for restoration. Sex is primary, however socially elaborated."],
["Secondary motives","Secondary motives are learned and social — achievement, affiliation, power, approval — acquired through socialisation and reinforcement. Achievement is secondary: no tissue deficit drives it."],
["Interaction","Secondary motives can override primary ones, as hunger strikes and celibacy prove hierarchy is not fixed."]],
depth:[
["Functional autonomy","Allport: learned motives become independent of their origins."],
["Culture shapes secondary","Which secondary motives dominate varies by society and upbringing."]]},
"psychoanalytical-school":{
hook:"Unconscious conflict drives behaviour: psychoanalysis made repressed wishes psychology's hidden engine.",
learn:[
["Core system","Psychoanalysis centres unconscious processes, repressed wishes and conflict as drivers of behaviour. Freud's id, ego and superego struggle; defence mechanisms manage the anxiety conflict generates; psychosexual stages structure early development."],
["Aim of therapy","Aim is to bring repressed material to consciousness through free association, dream analysis and transference interpretation — insight loosening repetition."],
["School status","As a school it founded clinical psychology's talking cure while its scientific claims remain contested."]],
depth:[
["Neo-Freudians","Adler, Jung, Horney revised drives toward society, meaning and culture."],
["Modern psychodynamics","Attachment and mentalisation carry psychoanalytic ideas into evidence-based practice."]]},
"psychoanalytical-development":{
hook:"Oral to genital, conflict at every stage: Freud's development runs on libido's changing address.",
learn:[
["Stages","Psychosexual stages run oral, anal, phallic, latency, genital — erogenous focus shifting with maturation. Latency is sexual quiet while superego consolidates and skills grow."],
["Fixation","Fixation — libido stuck at a stage through excess frustration or indulgence — shapes adult traits: oral dependency, anal orderliness in the classic claims."],
["Structure","Id, ego and superego conflict drives development; Oedipal resolution installs conscience."]],
depth:[
["Erikson's revision","Psychosocial stages extended development across the lifespan."],
["Evidence verdict","Stage specifics lack support; early experience's importance survived."]]},
"psychodynamic-social":{
hook:"Groups dream together, in this telling: psychodynamic social psychology reads crowds through unconscious processes.",
learn:[
["Freud's group psychology","Freud read groups through identification with a leader as father figure: in-group love purchased with out-group hostility. Libidinal ties bind members to leader and each other."],
["Bion's groups","Bion's basic-assumption groups — dependency, fight-flight, pairing — describe groups abandoning their task for unconscious emotional agendas."],
["Scapegoating","Scapegoating is displacement surviving: hostility toward the powerful redirected onto safe out-groups."]],
depth:[
["Tavistock tradition","Group relations conferences study authority and unconscious group life experientially."],
["Modern integration","Identity and emotion research absorbed psychodynamic insights in testable form."]]}
,
"rank-order-correlation":{
hook:"Ranks in, rho out; monotonic is enough: Spearman prices consistent direction, straight line or not.",
learn:[
["Pearson on ranks","Spearman's rank-order correlation is Pearson's formula applied to ranks, for ordinal data or monotonic relationships. Ranking discards interval information, buying robustness."],
["Outliers and curves","It resists outliers and captures any consistently increasing or decreasing relationship, linear or not — monotonic enough. Pearson would understate a curved but consistent relation; rho captures it."],
["Ties","Tied ranks take average ranks, with correction when ties are many."]],
depth:[
["Kendall's tau","Tau counts concordant against discordant pairs, an alternative rank correlation."],
["Choice rule","Interval and linear: Pearson. Ordinal, skewed or monotonic: Spearman."]]},
"reactance":{
hook:"Threaten my choice and I choose harder: reactance defends freedom, not the original attitude.",
learn:[
["Freedom restoration","Reactance, Brehm's theory: when freedom is threatened, people are motivated to restore it — doing the forbidden thing or valuing it more. The boomerang effect: forbidden option valued more precisely because forbidden."],
["Triggers","Forewarning and obvious persuasion attempts trigger reactance, raising resistance. Heavy-handed health warnings and parental prohibitions can advertise what they ban."],
["Defends freedom","Reactance defends freedom, not original attitude: even liked options sour when imposed, disliked ones sweeten when banned."]],
depth:[
["Choice architecture","Preserving felt choice makes nudges acceptable where mandates provoke backlash."],
["Adolescence","Reactance peaks where autonomy is developmental business."]]},
"physiological-perception-approach":{
hook:"Receptors to cortex: perception as neural computation, hardware transforming input into objects and space.",
learn:[
["Machinery","The physiological approach explains perception through receptors, neural pathways and cortical processing — what the hardware does to input. Feature detectors build form from parts; lateral inhibition sharpens contrast at edges."],
["Streams","Dorsal stream: where and how, location and action. Ventral stream: what, identity and form. Parallel pathways divide labour from retina to cortex."],
["Mechanism against organisation","Mechanism versus Gestalt organisation: physiology supplies implementation, Gestalt the principles implemented."]],
depth:[
["Receptive fields","Centre-surround organisation explains contrast illusions neurally."],
["Lesion evidence","Stream damage dissociates recognition from reaching, proving the split."]]},
"partial-correlation":{
hook:"Remove the third variable from both, then correlate: partial correlation is statistical control in correlational dress.",
learn:[
["Statistical control","Partial correlation is correlation between two variables with the linear effect of one or more other variables removed from both. It is the correlational analogue of holding a variable constant — ice cream and drowning, partialling out temperature."],
["Degrees of freedom","First-order partial, one variable removed, has df equals n minus 3. Semi-partial removes the third variable from one variable only, answering incremental prediction questions."],
["Cautions","Partialling mediators removes real effects; partialling colliders creates spurious ones. Control is theory, not ritual."]],
depth:[
["Regression kinship","Partial correlations and regression coefficients tell the same control story."],
["Spuriousness test","If partial r collapses to zero, the original correlation was third-variable artefact."]]},
"research-problems":{
hook:"Asking an answerable question: every study stands or falls on its problem statement.",
learn:[
["Kerlinger's form","A research problem states a relationship between variables in question form, Kerlinger's criterion. Topics become problems only when variables and their possible relation are specified — stress as topic, does examination stress impair recall as problem."],
["Criteria","Criteria: clarity, researchability, feasibility, significance and ethical acceptability. A good problem can actually be investigated with available resources and matters enough to justify effort."],
["Delimitation against limitation","Delimitations are boundaries the researcher sets; limitations are weaknesses beyond control. NET swaps them."]],
depth:[
["Sources","Theory gaps, contradictory findings and practical problems all generate research problems."],
["Operationalisation","Variables in the problem must survive translation into measures."]]},
"school-guidance-setup":{
hook:"Team, records, referral pathway: guidance is a school-wide programme, not one office with a counsellor inside.",
learn:[
["Organisation","Organizational setup comprises guidance committee, counsellor, teachers, records and referral links. Counsellor coordinates the programme; teachers identify and refer; records track progress across years."],
["Programme, not office","Guidance is school-wide programme, not one office: classroom guidance, information services and follow-up involve the whole staff."],
["Referral pathway","Clear referral links route serious problems to clinical and community services beyond school competence."]],
depth:[
["Cumulative records","Records following the child prevent guidance restarting blind each year."],
["Evaluation","Programme evaluation closes the loop on services delivered."]]},
"science-spirituality":{
hook:"Science measures outside; spirituality transforms inside: two ways of knowing, related, not identical, not simply opposed.",
learn:[
["Two ways of knowing","Science and spirituality are two ways of knowing — outer measurement and inner transformation — and the question is how they relate. Not identical: methods and aims differ. Not simply opposed: both pursue truth and human flourishing by their lights."],
["Not organised religion","Spirituality is not the same as organised religion; it names inner experience and transformation, which institutions may house or hinder."],
["Dialogue","Consciousness research is where the two meet most directly, first-person training informing third-person measurement."]],
depth:[
["Contemplative science","Meditation research operationalises spiritual practice for scientific study."],
["Category care","Conflating spirituality with religion misclassifies both in research."]]},
"scope-social-psychology":{
hook:"One mind in company to groups in conflict: scope runs intrapersonal to intergroup, Doise's levels.",
learn:[
["Territory","Scope runs from social cognition and perception through attitudes, influence, group processes and intergroup relations to aggression, prosocial behaviour and applications in health, law and environment."],
["Doise's levels","Doise's levels of analysis run intrapersonal, interpersonal, positional and ideological — explanations locate at different heights for the same behaviour."],
["Boundary","Therapy of disorders is clinical, not social, psychology — scope has edges NET tests."]],
depth:[
["Applied growth","Health, law, environment and organisations employ social psychology's findings."],
["Levels integration","Complete accounts combine levels rather than choosing one."]]},
"primacy-self-knowledge":{
hook:"Self-knowledge first: the Indian psychology signature puts knowing the self before knowing objects.",
learn:[
["Signature aim","Indian psychology gives primacy to self-knowledge: knowing the self is the central aim, before knowing objects. Western psychology studies the self as one topic among many; here it is the point."],
["Inner states as data","Inner states and consciousness are primary data, trained by discipline and observed with rigour, not relegated to error term."],
["Liberation","Liberation through self-knowledge is the fruit: ignorance of self binds, knowledge frees."]],
depth:[
["Transformation","Knowing transforms the knower; information alone does not."],
["Method implication","First-person methods are necessities, not concessions."]]},
"self-regulation":{
hook:"Observe, judge, react: Bandura's cycle makes the self its own manager through standards and feedback.",
learn:[
["The cycle","Self-regulation is directing behaviour toward goals through standards, self-monitoring, feedback and correction. Bandura's cycle runs self-observation, judgement against standards, self-reaction — pride or dissatisfaction fuelling adjustment. Discrepancy from standard motivates correction, TOTE's test-operate-test-exit loop."],
["Childhood marker","Delay of gratification is its childhood marker, predicting later outcomes as regulation capacity made visible."],
["Process, not belief","Self-regulation is process, not belief; self-efficacy, the belief, powers the process."]],
depth:[
["Implementation intentions","If-then plans automate regulation, sparing willpower."],
["Depletion debate","Ego depletion effects shrank under replication; motivation accounts compete."]]},
"self-serving-bias":{
hook:"Credit in, blame out: success is my ability, failure is the task, the luck, the referee.",
learn:[
["The pattern","Self-serving bias attributes successes internally — ability, effort — and failures externally — luck, task difficulty — protecting self-esteem. Credit in, blame out. It serves self-enhancement and presentation to audiences."],
["Depression contrast","Depressed individuals show reduced or reversed pattern, blaming self for failure and discounting success — depressive realism's attribution face."],
["Group version","Groups claim ingroup success as character and failure as circumstance, feeding prejudice."]],
depth:[
["Motivational against cognitive","Expectation and information processing also produce the pattern; motives need not act alone."],
["Culture","Collectivist settings show weaker self-serving bias, sometimes self-effacing patterns."]]},
"sherif-influence":{
hook:"Ambiguity makes the group the reference: Sherif's stationary light moved, and groups agreed how far.",
learn:[
["Autokinetic effect","Sherif used the autokinetic effect: in darkness a stationary light seems to move. Alone, judgements vary widely; in groups they converge on a shared norm. Ambiguity makes the group the reference for reality."],
["Internalisation","Norms persisted when participants later judged alone — internalisation, not mere compliance. Informational influence: the group was believed, because no one had better information."],
["Contrast Asch","Sherif: ambiguous stimulus, private acceptance. Asch: clear stimulus, public yielding. The pair defines influence types."]],
depth:[
["Robbers Cave","Sherif's camp studies extended norms to intergroup conflict and superordinate goals."],
["Norm formation","Emergent norms from interaction explain fashions, panics and standards."]]},
"social-suffering":{
hook:"Structures wound, persons suffer: social suffering is pain produced by forces beyond individual disorder.",
learn:[
["Socially patterned","Social suffering is pain produced by social, political and economic forces — violence, poverty, exclusion. Suffering is socially patterned, not randomly distributed: it concentrates where structures press hardest."],
["Causes and symptoms","Causes sit in structures, symptoms in persons. Framing only as individual disorder mislocates both explanation and remedy. Kleinman's work anchors the concept."],
["Response","Intervention must address conditions producing suffering alongside treating sufferers."]],
depth:[
["Structural violence","Galtung's term for harm built into arrangements, suffering without a single assailant."],
["Medicalisation critique","Diagnosing structural pain as individual illness can depoliticise it."]]},
"socio-cultural-determinants":{
hook:"Culture writes the script temperament performs: family, class and norms shape the personality rewarded for showing.",
learn:[
["Determinants","Socio-cultural determinants — family rearing, culture, social class, roles and norms — shape personality through socialisation from birth, interacting with temperament. Culture writes the script; temperament performs it in its own style."],
["Self-construal","Collectivist cultures reward interdependent self-construal, self defined by relationships; individualist cultures reward independent self-construal, self as autonomous — Markus and Kitayama's distinction."],
["Contrast items","Contrast items against biological determinants: genes and temperament there, culture and rearing here."]],
depth:[
["Parenting styles","Authoritative, authoritarian and permissive rearing pattern personality outcomes."],
["Role demands","Occupational and gender roles train traits their performance requires."]]},
"stress-inoculation":{
hook:"Vaccinate against stress: graded exposure to manageable stress builds coping self-efficacy before the real dose.",
learn:[
["Three phases","Stress inoculation training, Meichenbaum's, prepares for stressors in three phases: conceptualisation, understanding stress reactions; skills acquisition and rehearsal; application and follow-through under graded real stress. Conceptualise, rehearse skills, apply under fire — order matters."],
["Vaccine logic","Like a vaccine, graded exposure to manageable stress builds coping self-efficacy for stronger doses. Coping self-talk is the cognitive core, rehearsed until automatic."],
["Uses","Medical procedures, examinations, military and athletic performance use inoculation formats."]],
depth:[
["Self-instruction","Guided self-talk replaces catastrophic inner speech step by step."],
["Relapse prevention","Follow-through plans for lapses as learning, not failure."]]},
"sufism-paradigm":{
hook:"Purify the self, remember the divine: Sufism as paradigm joins inner purification to remembrance and love.",
learn:[
["Paradigm shape","Sufism as paradigm: inner purification, remembrance and transformation of the self. Its ontology is divine unity, its method dhikr and devotion, its goal annihilation of ego in God and subsistence transformed."],
["Progression","Shariah, Tariqah, Haqiqah progression: outer law, inner path, direct truth. Love and devotion drive transformation beyond fear-based obedience."],
["Psychology inside","Stages of the nafs, heart polishing and ego dissolution form a developmental psychology of self-transcendence."]],
depth:[
["Guide and community","The sheikh and order provide scaffolding for inner work."],
["Poetry as data","Rumi and others encode phenomenology of the path in verse."]]},
"classical-conditioning-issues":{
hook:"Surprise teaches; redundancy does not: conditioning learns predictions, not mere pairings.",
learn:[
["What is learned","Related issues ask what exactly is learned: S-S association, CS-US expectancy, against S-R accounts of stamped responses. Evidence favours expectancy — animals learn what predicts what."],
["Rescorla-Wagner","Learning occurs only when the US is surprising; prediction error drives change. Contingency beats mere contiguity: CS must add information beyond background. Blocking is redundancy's proof."],
["Preparedness","Biological preparedness limits equipotentiality: taste-illness learns in one trial across long delays, Garcia's demonstration."]],
depth:[
["Occasion setting","Some stimuli modulate other associations rather than eliciting responses directly."],
["Modern synthesis","Prediction-error learning now spans conditioning, perception and brain theory."]]},
"territoriality":{
hook:"Marked place, defended claim: territoriality is place-based, unlike body-based personal space.",
learn:[
["Three territories","Territoriality is claiming, marking and defending a place: primary territories, home, long-term and personalised; secondary, the regular seat; public, the park bench briefly held. Personalisation signals ownership and deters intrusion."],
["Defence gradient","Intrusion into primary territory provokes strongest defence; public territory yields with a glance. Markers — fences, belongings, names — communicate claim without confrontation."],
["Against personal space","Place-based, unlike body-based space: territory stays when you leave, bubble travels with you."]],
depth:[
["Workplace territory","Desk personalisation predicts satisfaction and identity at work."],
["Defensible space","Design that clarifies ownership reduces crime in housing."]]},
"testing-clinical-settings":{
hook:"Tests inform clinical judgement; they do not replace it. No single test diagnoses.",
learn:[
["Clinical jobs","In clinical settings tests support diagnosis, case formulation, treatment planning and outcome evaluation — intelligence, personality such as MMPI, neuropsychological and symptom measures combined with interview and history. Convergent evidence is standard."],
["Base rates","Base rates govern false positives: in low-prevalence settings even good tests produce many false alarms. Interpretation without prevalence misleads."],
["Judgement integration","Tests inform judgement; they do not replace it — scores enter formulation alongside life context."]],
depth:[
["Neuropsychological assessment","Pattern analysis localises cognitive strengths and deficits for rehabilitation."],
["Outcome monitoring","Repeated brief measures track therapy progress session by session."]]},
"sign-test":{
hook:"Direction without magnitude: the sign test counts pluses and minuses and asks if the coin is fair.",
learn:[
["How it works","The sign test asks only whether paired scores tend to go up or down. Each pair contributes a plus or minus; ties are discarded and n reduced — a favourite exam trap. Under the null, pluses and minuses are equally likely, a binomial coin toss with probability one half."],
["When to use","Use it for paired or matched observations, or one sample against a hypothesised median, when only direction is trustworthy — ordinal judgements, crude measures."],
["Power cost","It ignores magnitude, so it is less powerful than Wilcoxon signed-rank when differences can be ranked. Simplicity is bought with information."]],
depth:[
["McNemar relation","McNemar's test is the sign test's cousin for paired categorical change."],
["Exact binomial","Small n uses exact binomial probabilities rather than normal approximation."]]}
,
"transpersonal-personality":{
hook:"Beyond the self: transpersonal psychology, the fourth force, treats transcendence as personality's top storey.",
learn:[
["Fourth force","Transpersonal psychology, the fourth force beyond humanism, studies spiritual experience, altered states and self-transcendence. Maslow added self-transcendence above self-actualisation; Grof and Wilber developed the approach. Spirituality is data, not symptom."],
["Approach to personality","As personality approach it asks what persons become beyond ego-identity: peak experiences, unity, compassion as developmental achievements."],
["Not Jungian","Not Jungian analytical psychology, though Jung is an ancestor; transpersonal is its own movement with its own theorists."]],
depth:[
["Spectrum models","Wilber mapped consciousness levels from pre-personal to transpersonal."],
["Evidence debate","Experiential claims challenge conventional method; contemplative science mediates."]]},
"transpersonal-school":{
hook:"Beyond personal identity: the school extends inquiry to altered states and spiritual dimensions humanism stopped short of.",
learn:[
["Extension beyond humanism","Transpersonal psychology extends inquiry beyond ordinary personal identity to altered states and spiritual dimensions of experience. Humanism stops at personal growth; transpersonal continues to self-transcendence as centre."],
["States and stages","Expanded states of consciousness — meditation, peak experience, near-death reports — are studied as data about mind's range, not only pathology."],
["Indian links","Links to Indian psychology's consciousness themes are explicit: liberation and self-knowledge as developmental aims."]],
depth:[
["Fourth force chronology","Psychoanalysis, behaviourism, humanism, transpersonal: the forces sequence NET expects."],
["Clinical use","Spiritual emergencies are distinguished from psychosis in transpersonal practice."]]},
"trauma-stressor-disorders":{
hook:"Trauma returns uninvited: intrusion, avoidance, negative mood and hyperarousal after events that overwhelmed coping.",
learn:[
["PTSD clusters","Trauma- and stressor-related disorders include PTSD, acute stress disorder, adjustment disorders and reactive attachment disorder. PTSD clusters intrusion — flashbacks, nightmares; avoidance of reminders; negative cognition and mood; and hyperarousal — startle, vigilance, insomnia. Duration beyond one month."],
["Neighbours","Acute stress disorder is the same picture inside one month. Adjustment disorder is disproportionate response to a stressor without full PTSD clusters. Reactive attachment follows early neglect."],
["Treatment","Trauma-focused CBT and EMDR process memory until it files as past."]],
depth:[
["Complex PTSD","Chronic interpersonal trauma adds emotion dysregulation and relational disturbance."],
["Resilience majority","Most trauma-exposed people do not develop PTSD; risk concentrates with severity and prior vulnerability."]]},
"tetrachoric-correlation":{
hook:"Two artificial dichotomies: tetrachoric estimates the correlation continuous measures would have shown.",
learn:[
["Underlying continua","Tetrachoric correlation estimates association between two artificially dichotomised variables, each assumed to reflect an underlying normal continuum — pass/fail hiding ability, diagnosed/not hiding liability. It estimates what Pearson's r would be if both were measured continuously."],
["Against phi","True dichotomies take phi instead; artificial ones take tetrachoric. The distinction is the whole NET question: was the split in nature or in the ruler?"],
["Assumption cost","Underlying normality is assumed, not tested; extreme splits make estimates unstable."]],
depth:[
["Biserial family","One artificial dichotomy takes biserial; two take tetrachoric; true ones point-biserial and phi."],
["Factor analysis","Tetrachoric matrices underlie factor analysis of binary items."]]},
"type-b-behaviour":{
hook:"Same goals, slower pulse: Type B is Type A's relaxed counterpart, not laziness in disguise.",
learn:[
["The counterpart","Type B behaviour is patient, easy-going, less competitive, with lower time urgency and lower coronary risk than Type A. It is defined by absence of Type A urgency and hostility, not by laziness or low achievement — Type B people reach goals without hurry sickness."],
["Health contrast","Lower coronary risk than Type A, largely through absent hostility, the toxic component."],
["Balance","Most people mix patterns by situation; types are poles of a dimension."]],
depth:[
["Structured interview","Type classification by interview behaviour beats self-report questionnaires."],
["Workplace value","Type B steadiness suits roles where patience outperforms urgency."]]},
"type-c-behaviour":{
hook:"Type C swallows what Type A spits: suppression, compliance and unassertiveness as a proposed pattern.",
learn:[
["Temoshok's pattern","Type C behaviour is the cancer-prone pattern proposed by Temoshok: suppression of negative emotion, compliance, unassertiveness and difficulty expressing anger. Where Type A externalises, Type C internalises."],
["Evidence verdict","Evidence for a direct cancer link is weak and contested; the pattern is asked as definition, not established cause. Suppression harms wellbeing whether or not it causes disease."],
["Clinical point","Emotional expression work helps adjustment in illness regardless of aetiology claims."]],
depth:[
["Alexithymia overlap","Difficulty identifying feelings overlaps the Type C description."],
["Blame caution","Personality-causes-cancer claims risk blaming patients; evidence discipline matters."]]},
"type-d-behaviour":{
hook:"Distressed inside, inhibited outside: Type D combines negative affectivity with social inhibition, both required.",
learn:[
["Two components","Type D, distressed personality, combines high negative affectivity — tendency to worry, irritability, gloom — with social inhibition, suppressing expression for fear of disapproval. Both components must be present; either alone is not Type D."],
["Denollet's predictor","Denollet proposed it as predictor of poor cardiac prognosis: distressed, inhibited patients fare worse after cardiac events, partly through adherence and support pathways."],
["Against Type A","Type A hurries and competes outwardly; Type D suffers quietly inwardly."]],
depth:[
["Screening","DS14 scale classifies Type D in cardiac rehabilitation."],
["Intervention","Social support and expression training target the inhibition half."]]},
"wallach-kogan-creativity":{
hook:"Untimed games, fluent associations: Wallach and Kogan freed creativity testing from the clock.",
learn:[
["Ideational fluency","Wallach and Kogan, 1965, defined creativity as ideational fluency and uniqueness — many ideas, unusual ideas — measured in game-like, untimed conditions in children. Associative theory: generating remote but apt associations is the creative act."],
["Against timed testing","Timed testing confounds anxiety and intelligence with creativity; untimed play lets associative fluency show. Their measures separated from IQ better than timed ones."],
["Uniqueness","Uniqueness, ideas nobody else in the group produced, weights originality beyond mere count."]],
depth:[
["Associative hierarchy","Mednick's remote associates test shares the associative theory."],
["Classroom climate","Playful, unevaluated settings elicit creativity tests elsewhere suppress."]]},
"neuroplasticity-mechanisms":{
hook:"Use it and it rewires; lose input and maps shift: the nervous system changes with experience across life.",
learn:[
["Capacity to change","Neuroplasticity is the nervous system's capacity to change with experience: synapses strengthen or weaken, cortical maps reorganise, and undamaged areas can partly compensate after injury. Hebb's rule — fire together, wire together — and LTP are its mechanisms."],
["Map shifts","Lose input and maps shift: after amputation, neighbouring cortex invades the silent territory, sometimes producing phantom limb sensations. Training expands maps for practised skills, musicians' finger areas being the classic case."],
["Limits","Plasticity is not unlimited recovery; critical periods and lesion size bound it."]],
depth:[
["Rehabilitation","Constraint-induced movement therapy forces use, driving rewiring after stroke."],
["Lifelong learning","Adult brains keep plastic capacity; learning remains physical change at every age."]]},
"violence-nonviolence-pair":{
hook:"Conflict without harm: violence and non-violence both recognise conflict; they differ on whether harm is an acceptable tool.",
learn:[
["Compared","Violence and non-violence compared: coercion against persuasion, harm against transformation. Both recognise conflict as real; they differ on whether harm is acceptable tool for resolving it."],
["Strategy and ethic","Non-violence is strategy and ethic, not absence of conflict: active resistance, civil disobedience and constructive programme confront injustice while sparing persons."],
["Outcomes","Non-violent campaigns achieve goals more often and leave democracies more often than violent ones."]],
depth:[
["Means-ends unity","Violent means seed violent orders; non-violent means prefigure peace."],
["Psychological mechanisms","Legitimacy and participation breadth explain non-violence's advantage."]]},
"violence-peace":{
hook:"Direct, structural, cultural: Galtung's triangle shows violence includes structures, not only blows.",
learn:[
["Three forms","Violence is behaviour intended to harm, in direct, structural and cultural forms. Direct violence wounds bodies. Structural violence harms through unequal arrangements without a single actor — poverty that shortens lives by design of systems. Cultural violence legitimises the other two through beliefs and symbols."],
["Triangle dynamics","The forms reinforce: culture justifies structure, structure provokes direct revolt, direct violence entrenches structure. Peace work must address all three corners."],
["Positive peace","Absence of direct violence is negative peace; absence of structural and cultural violence is positive peace."]],
depth:[
["Peace psychology task","Each form has psychological mechanisms: prejudice, obedience, dehumanisation."],
["Measurement","Structural violence hides in statistics of preventable death."]]},
"sdt-applications":{
hook:"Wherever yes/no meets noise, SDT applies: radiology, radar, line-ups and pain all separate sensitivity from criterion.",
learn:[
["Domain","Applications of signal detection theory cover any yes/no judgement under uncertainty: radiology reading scans, radar operators, quality control, eyewitness line-ups, pain reports. Each judge has sensitivity d-prime and a criterion for saying yes."],
["Payoffs and training","Payoffs shift criterion, not sensitivity: punish misses and judges say yes more, hits and false alarms rising together. Training and feedback can raise d-prime itself. Check false alarms before claiming gains."],
["ROC analysis","Receiver operating curves display the hit/false-alarm trade across criteria."]],
depth:[
["Medical screening","Sensitivity-specificity trade-offs in screening are SDT in clinical dress."],
["Memory research","Recognition memory separates memory strength from response bias the same way."]]},
"yogasana":{
hook:"Posture plus breath plus attention: yogasana is one limb of eight, not the whole of yoga.",
learn:[
["Asana within yoga","Yogasana is physical postures within yoga, combining movement, breath and attention, used for stress reduction and autonomic balance. Asana is one limb of Patanjali's eight; pranayama, breath regulation, and dhyana, meditation, are separate limbs. Not the whole of yoga."],
["Stress effects","Postures with slow breathing shift autonomic balance parasympathetic, easing muscle tension and arousal; attention training adds regulation skill."],
["Practice care","Alignment and gradual progression prevent injury; benefits need regularity, not intensity."]],
depth:[
["Eight limbs","Yama, niyama, asana, pranayama, pratyahara, dharana, dhyana, samadhi in sequence."],
["Evidence","Yoga programmes show moderate benefits for stress, pain and mood."]]}

});
