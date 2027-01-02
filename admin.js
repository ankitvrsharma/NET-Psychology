(function(){
'use strict';
const OWNER='ankitvrsharma',REPO='ankitvrsharma/NET-Psychology',BRANCH='main',CONTENT_BRANCH_PREFIX='admin-content/';
const VERIFICATION_BUCKETS=['microtopics','deepDive','activeRecall','revision','practice','questions','quickCards'];
const PACKAGE_COMPONENTS=['microtopics','deepDive','activeRecall','revision','practice'];
const root=document.querySelector('#adminApp'),esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
let verificationState={schema_version:3,items:{microtopics:{},deepDive:{},activeRecall:{},revision:{},practice:{},questions:{},quickCards:{}},updated_at:''};
let instructions={schema_version:1,enabled:true,default_instruction:'',user_instruction:'',target_microtopics:[],updated_at:'',updated_by:''};
let data=null,microPool={},deepPool={},recallPool={},revisionPool={},practicePool={},questionStore=null,questions=[],quickCardsPool={},quickCards=[];
let filterUnit='ALL',filterTopic='ALL',searchText='',filterType='ALL',filterReview='ALL',filterHealth='ALL',filterVisibility='VISIBLE';
let activeTab='library',siteRunning=null,packetBoxOpen=false;
let feedbackRows=[],feedbackFilter='open',feedbackError='',feedbackLoaded=false,openFeedbackCount=0;
let lastOpenedPr=null;
let verificationWriteChain=Promise.resolve();
const PAGE_SIZE=50,SEARCH_DEBOUNCE_MS=150;
let currentPage=1,searchDebounceTimer=null,previewObserver=null;
let questionById=new Map(),titleByKey=new Map(),indexedRows=[];
const ADMIN_HIDDEN_KEY='netPsychAdminHiddenContent:v1';
let hiddenForMe=new Set();
try{hiddenForMe=new Set(JSON.parse(localStorage.getItem(ADMIN_HIDDEN_KEY)||'[]'))}catch(e){}
const adminHiddenKey=(type,id)=>type+'::'+String(id);
const isHiddenForMe=(type,id)=>hiddenForMe.has(adminHiddenKey(type,id));
const saveHiddenForMe=()=>localStorage.setItem(ADMIN_HIDDEN_KEY,JSON.stringify(Array.from(hiddenForMe)));
const loadJSON=async(path)=>{const r=await fetch('./'+path+'?v=20261006-audit-static-pools&adminRead='+Date.now(),{cache:'no-store'});if(!r.ok)throw new Error(path+' '+r.status);return r.json()};
const ADMIN_POOL_PATHS=['data/syllabus-index.json','content/microtopics/micro_topics.json','content/deep-dive/deep_dive.json','content/active-recall/active_recall.json','content/revision/revision_guidance.json','content/practice/practice_mcqs.json','content/questions/questions.json','content/quick-learn/quick_cards.json'];
const SITE_SHELL_PATHS=['./index.html','./app/runtime.js','./style.css'];
function normalizeVerificationState(raw){
  const items={};
  for(const bucket of VERIFICATION_BUCKETS){
    items[bucket]=(raw?.items&&typeof raw.items[bucket]==='object'&&raw.items[bucket])?{...raw.items[bucket]}:{};
  }
  return {schema_version:3,items,updated_at:String(raw?.updated_at||'')};
}
function statusBadgeHTML(status){
  if(status==='EXPERT VERIFIED')return '<span class="admin-pill is-verified">EXPERT VERIFIED</span>';
  if(status==='VERIFIED')return '<span class="admin-pill is-verified">VERIFIED</span>';
  if(status==='NEEDS_REVISION')return '<span class="admin-pill is-revision">NEEDS REVISION</span>';
  if(status==='AI REVIEWED')return '<span class="admin-pill is-ai">AI REVIEWED</span>';
  return '<span class="admin-pill is-unverified">UNVERIFIED</span>';
}
function prBannerHTML(){
  if(!lastOpenedPr)return '';
  const label=lastOpenedPr.number?'PR #'+lastOpenedPr.number:'Open Pull Request';
  return '<section class="card admin-pr-banner" role="status"><div><span class="eyebrow">REVIEW PULL REQUEST CREATED</span><p>Branch <code>'+esc(lastOpenedPr.branch)+'</code> opened for review. CI will run <code>scripts/validate_content.py</code> before merge.</p></div><a class="btn primary" target="_blank" rel="noopener" href="'+esc(lastOpenedPr.url)+'">VIEW '+esc(label)+' ↗</a></section>';
}
const review=(type,id)=>String(verificationState?.items?.[type]?.[String(id)]||'');
const ownerReview=(type,id)=>review(type,id)==='EXPERT VERIFIED'?'EXPERT VERIFIED':'';
const aiReview=(type,id)=>['AI REVIEWED','EXPERT VERIFIED'].includes(review(type,id));
const placeholderPattern=/(?:source-grounded UGC NET Psychology micro-topic|Identify its defining construct|application.context|Use source terminology and do not infer beyond the study material)/i;
const scaffoldLinePattern=/^\s*(?:#+\s*)?(?:ACADEMIC CORE|MICRO-TOPIC MAP|SOURCE BASIS|EXAM USE)\s*:?\s*$/im;
const rawSourceFooterPattern=/^\s*(?:[-•]\s*)?(?:powerwithin|ciccarelli-white|baron-misra|self-teaching-guide|kaplan-ap|chromeias-personality|simply-psychology)(?:\s*[•|,;/]\s*(?:powerwithin|ciccarelli-white|baron-misra|self-teaching-guide|kaplan-ap|chromeias-personality|simply-psychology))*\s*\.?\s*$/m;
const genericRevisionChecks=new Set([
  'use source terminology and do not infer beyond the study material.',
  'recall the central idea and two supporting points before checking the note.',
  'recall the central idea and two supporting points before reopening the explanation.'
]);
const boilerplateRecallAnswers=new Set([
  'definition/core construct',
  'mechanism or classification',
  'definition and central mechanism',
  'major named construct/stage/process where supported',
  'definition and central psychological/social mechanism',
  'relevant distinction or contextual factor',
  'core definition and mechanism',
  'closest distinction or comparison',
  'use source terminology and do not infer beyond the study material.',
  'use the source-supported definition, mechanism and distinction; do not add unsupported claims.',
  'match the stem to the defining construct or mechanism, then verify the distinguishing feature.',
  'match the stem to the central proposition, then verify the relevant term/person, mechanism, classification or distinction.',
  'start with the central proposition, then match the named term/person, mechanism or distinction to the wording of the question.',
  'the net source supplies the exam framework; additional uploaded textbooks provide complementary definitions, distinctions and applications.'
]);
const boilerplateRecallPrefixes=[
  'the net source supplies the exam framework;',
  'match the stem to the central proposition,',
  'match the stem to the defining construct or mechanism,',
  'use the source-supported definition, mechanism and distinction;',
  'start with the central proposition, then match the named term/person,'
];
const isContaminatedText=text=>{const s=String(text||'').trim();return !s||placeholderPattern.test(s)||scaffoldLinePattern.test(s)||rawSourceFooterPattern.test(s);};
const isBoilerplateRecall=(answer,title='')=>{
  const s=String(answer||'').replace(/\s+/g,' ').trim();
  if(!s||isContaminatedText(s))return true;
  const low=s.toLowerCase();
  if(title&&low===String(title).replace(/\s+/g,' ').trim().toLowerCase())return true;
  if(boilerplateRecallAnswers.has(low))return true;
  return boilerplateRecallPrefixes.some(p=>low.startsWith(p));
};
const hasContent=m=>{const values=[m.expert_explanation,m.detailed_explanation,m.deep_learning,m.deep,m.content_notes,m.study_notes,m.application_question,m.recall_cue,m.memory_hook,m.exam_takeaway];const text=values.map(v=>Array.isArray(v)?v.map(x=>typeof x==='object'&&x?JSON.stringify(x):String(x||'')).join(' '):v&&typeof v==='object'?JSON.stringify(v):String(v||'')).join(' ').replace(/\s+/g,' ').trim();if(placeholderPattern.test(text))return false;return text.length>=80};
function packageHealth(id){
  const item=microInStore(id)||{},deep=deepPool?.[String(id)]||{},recall=recallPool?.[String(id)]||{},revision=revisionPool?.[String(id)]||{},practice=practicePool?.[String(id)]||{};
  const title=String(item.title||deep.title||recall.title||revision.title||'').trim();
  const microText=String(item.expert_explanation||item.content_notes||'').trim();
  const deepText=String(deep.detailed_explanation||deep.deep_learning||deep.deep||'').trim();
  const recallPrompts=Array.isArray(recall.prompts)?recall.prompts:[];
  const hasLegacyRevision=['recall_first','weak_point','next_step'].some(k=>Object.prototype.hasOwnProperty.call(revision,k));
  const revisionCanonicalOk=!hasLegacyRevision&&['recall_before_review','self_check','weak_point_prompt','rating_instruction'].every(k=>{
    const val=String(revision[k]||'').trim();
    return val&&!isContaminatedText(val)&&!(k==='self_check'&&genericRevisionChecks.has(val.toLowerCase()));
  });
  const practiceItems=Array.isArray(practice.questions)?practice.questions:[];
  const checks={
    microtopic:microText.length>=80&&!isContaminatedText(microText),
    deepDive:deepText.length>=80&&!isContaminatedText(deepText),
    activeRecall:recallPrompts.length>0&&recallPrompts.every(p=>p&&!isContaminatedText(p.prompt)&&!isBoilerplateRecall(p.answer,title)),
    revision:revisionCanonicalOk,
    practice:Array.isArray(practiceItems)&&practiceItems.length>0&&practiceItems.every(q=>q&&!isContaminatedText(q.question)&&Array.isArray(q.options)&&q.options.length>=2&&String(q.correct_answer||'').trim()&&!isContaminatedText(q.explanation))
  };
  const labels={microtopic:'Micro-topic',deepDive:'Deep Dive',activeRecall:'Active Recall',revision:'Revision',practice:'Practice'};
  const missing=Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>labels[key]);
  const score=Math.round(Object.values(checks).filter(Boolean).length/5*100);
  return {status:missing.length?'FAIL':'PASS',score,issues:missing.length?['Missing or incomplete: '+missing.join(', ')]:[],checks};
}
function questionHealth(q){
  if(q?.quarantined){
    return {status:'FAIL',score:0,issues:['Quarantined: '+String(q.quarantine_reason||'Excluded from learner delivery pending verification.')]};
  }
  const ok=Boolean(q&&String(q.question||q.q||'').trim()&&Array.isArray(q.options||q.o)&&(q.options||q.o).length===4&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<4&&String(q.explanation||'').trim());
  return {status:ok?'PASS':'FAIL',score:ok?100:0,issues:ok?[]:['Question fields are incomplete or invalid.']};
}
function quickCardHealth(card){
  const title=String(card?.title||'').trim();
  const explanation=String(card?.explanation||'').trim();
  const ok=Boolean(card&&title&&explanation.length>=20&&!isContaminatedText(explanation));
  return {status:ok?'PASS':'FAIL',score:ok?100:0,issues:ok?[]:['Quick Learn card title or explanation is missing or contaminated.']};
}

async function loadAuditState(){
  if(window.NETPSY_AUTH?.githubWrite){
    try{
      const res=await window.NETPSY_AUTH.githubWrite('read_file',{path:'data/verification-state.json',branch:BRANCH});
      if(res&&typeof res.content==='string'){
        verificationState=normalizeVerificationState(JSON.parse(res.content));
        return verificationState;
      }
    }catch(e){}
  }
  const r=await fetch('./data/verification-state.json?adminRead='+Date.now(),{cache:'no-store'});
  if(r.ok)verificationState=normalizeVerificationState(await r.json());
  else verificationState=normalizeVerificationState(verificationState);
  return verificationState;
}
function packageText(value){if(Array.isArray(value))return value.map(packageText).join('\n');if(value&&typeof value==='object')return Object.entries(value).map(([k,v])=>k+': '+packageText(v)).join('\n');return String(value??'');}
async function loadInstructions(){const r=await fetch('./data/content-enrichment-instructions.json?v=20261006-enrichment&adminRead='+Date.now(),{cache:'no-store'});if(r.ok)instructions=await r.json();if(!Array.isArray(instructions.target_microtopics))instructions.target_microtopics=[]}
function instructionCard(){return `<section class="card admin-instructions"><div class="eyebrow">CONTENT GENERATION</div><h2>Prepare a source-grounded ChatGPT task</h2><p>Choose the content operation. Every packet applies the full standing instructions and uses only source files already present in this repository. ChatGPT runs manually in any conversation; no model API key is needed.</p><div class="admin-learning-contract"><b>Learning contract:</b> Micro-topic → Deep Dive → Active Recall → Revision → Practice. Authentic PYQs remain distinct and are never rewritten as practice questions.</div><label class="admin-field"><span>What should be improved in this run?</span><select id="generationMode"><option value="package_rewrite">Rewrite a connected micro-topic learning package</option><option value="unit_rewrite">First-time enrichment / rewrite a whole unit</option><option value="practice_mcq_generation">Generate Practice MCQs for uncovered micro-topics</option><option value="quick_cards_rewrite">Rewrite Quick Learn cards</option><option value="mcq_improvement">Improve MCQ formatting and explanations</option><option value="pyq_improvement">Improve PYQ formatting and explanations</option></select></label><label class="admin-field" id="unitTargetField"><span>Unit for whole-unit enrichment</span><select id="targetUnit"><option value="">Choose a unit</option></select></label><label class="admin-field"><span id="targetIdsLabel">Optional micro-topic IDs</span><input id="enrichmentTargets" type="text" value="" placeholder="Example: 5-3-2, 5-3-3"></label><label class="admin-field"><span>Task-specific guidance (optional but recommended)</span><textarea id="enrichmentInstruction" rows="5" placeholder="Example: Improve conceptual distinctions and explanation quality using only the repository sources. Preserve expert-verified content and authentic PYQ wording."></textarea></label><div class="admin-generation-actions"><button class="btn primary" id="saveEnrichment">PREPARE CHATGPT PACKET</button></div><p class="admin-help">Whole-unit mode includes every canonical micro-topic in the selected unit. Quick Learn mode rewrites card content while preserving IDs and syllabus mapping. MCQ mode may improve stem/options formatting and explanation; PYQ mode preserves the authentic question, options, answer and year and improves only its explanation/presentation. Returned JSON is validated and proposed for review; nothing publishes directly to main.</p><div id="enrichmentStatus" class="admin-status-note" aria-live="polite"></div></section>`;}
function populateGenerationTargets(){const select=document.querySelector('#targetUnit');if(!select||!data?.units)return;const previous=select.value;select.innerHTML='<option value="">Choose a unit</option>'+(data.units||[]).map(u=>'<option value="'+esc(u.id)+'">'+esc('Unit '+u.id+' · '+u.title)+'</option>').join('');if(previous)select.value=previous;const mode=document.querySelector('#generationMode')?.value||'package_rewrite';const field=document.querySelector('#unitTargetField');if(field)field.hidden=false;const unitLabel=field?.querySelector('span');if(unitLabel)unitLabel.textContent=mode==='unit_rewrite'?'Unit for whole-unit enrichment':'Optional unit scope';const label=document.querySelector('#targetIdsLabel');const input=document.querySelector('#enrichmentTargets');if(label&&input){const cfg={package_rewrite:['Optional micro-topic IDs','Example: 5-3-2, 5-3-3'],unit_rewrite:['Micro-topic IDs (optional; leave blank for entire unit)','Blank means all micro-topics in the selected unit'],practice_mcq_generation:['Optional micro-topic IDs','Blank means uncovered micro-topics in the selected unit or repository'],quick_cards_rewrite:['Optional Quick Learn card IDs','Blank means all eligible cards in the selected unit or repository'],mcq_improvement:['Optional MCQ IDs','Blank means eligible MCQs from repository question pool'],pyq_improvement:['Optional PYQ IDs','Blank means eligible authentic PYQs from repository question pool']};const v=cfg[mode]||cfg.package_rewrite;label.textContent=v[0];input.placeholder=v[1];}}
async function saveInstructions(){
  const userInstruction=document.querySelector('#enrichmentInstruction')?.value.trim()||'';
  const mode=document.querySelector('#generationMode')?.value||'package_rewrite';
  const targetUnitId=document.querySelector('#targetUnit')?.value||'';
  const targets=(document.querySelector('#enrichmentTargets')?.value||'').split(',').map(x=>x.trim()).filter(Boolean);
  const note=document.querySelector('#enrichmentStatus');
  if(mode==='unit_rewrite'&&!targetUnitId){if(note)note.textContent='Choose a unit for whole-unit enrichment.';return}
  if(mode==='package_rewrite'&&!targets.length){if(note)note.textContent='Choose one or more micro-topic IDs, or use whole-unit enrichment.';return}
  if(['quick_cards_rewrite','mcq_improvement','pyq_improvement'].includes(mode)&&!targets.length&&!targetUnitId){if(note)note.textContent='Choose a unit scope or enter specific record IDs.';return}
  if(!window.NETPSY_AUTH?.githubWrite){
    if(note)note.textContent='The secure generation bridge is unavailable. Please sign in again.';
    return
  }
  const button=document.querySelector('#saveEnrichment');
  if(button){button.disabled=true;button.textContent='STARTING…'}
  if(note)note.textContent='Submitting the source-grounded ChatGPT packet request…';
  const request={
    schema_version:2,
    request_id:'admin-'+Date.now(),
    operation:mode,
    target_unit_id:targetUnitId,
    instruction:userInstruction,
    target_microtopics:mode==='package_rewrite'||mode==='unit_rewrite'||mode==='practice_mcq_generation'?targets:[],
    target_record_ids:mode==='quick_cards_rewrite'||mode==='mcq_improvement'||mode==='pyq_improvement'?targets:[],
    requested_at:new Date().toISOString(),
    requested_by:OWNER
  };
  try{
    await window.NETPSY_AUTH.githubWrite('write_file',{
      path:'data/content-generation-request.json',
      content:JSON.stringify(request,null,2)+'\n',
      message:'Admin: request source-grounded content generation'
    });
    if(note)note.textContent='Request submitted. GitHub Actions will prepare a source-grounded packet using the standing instructions and approved source library. Download the packet artifact, use it in any ChatGPT conversation, then add the returned JSON as content-staging/chatgpt-response.json on a new branch. The workflow validates it and opens a review PR; it does not publish directly to main.';
    renderQueue()
  }catch(e){
    if(note)note.textContent='Could not submit generation request: '+e.message
  }finally{
    const current=document.querySelector('#saveEnrichment');
    if(current){current.disabled=false;current.textContent='PREPARE CHATGPT PACKET'}
  }
}
function buildAdminData(syllabus,microMap){return {...syllabus,units:(syllabus.units||[]).map(u=>({...u,topics:(u.topics||[]).map(t=>({...t,microtopics:(t.microtopics||[]).map(ref=>{const content=microMap[String(u.id)+'-'+String(t.id)+'-'+String(ref.id)];return content?{...content,id:ref.id}:ref;})}))}))};}
function rebuildIndexes(){
  questionById=new Map();
  if(Array.isArray(questionStore)){
    for(const q of questionStore){if(q&&q.id!==undefined){const key=String(q.id);if(!questionById.has(key))questionById.set(key,q);}}
  }else if(questionStore&&typeof questionStore==='object'){
    for(const value of Object.values(questionStore)){
      if(!Array.isArray(value))continue;
      for(const q of value){if(q&&q.id!==undefined){const key=String(q.id);if(!questionById.has(key))questionById.set(key,q);}}
    }
  }
  titleByKey=new Map();
  for(const u of data?.units||[]){
    for(const t of u.topics||[]){
      for(const m of t.microtopics||[]){
        const mid=String(u.id)+'-'+String(t.id)+'-'+String(m.id);
        const label=u.title+' · '+t.title+' · '+m.title;
        for(const comp of PACKAGE_COMPONENTS)titleByKey.set(comp+'::'+mid,label);
      }
    }
  }
  for(const q of questions){
    if(q&&q.id!==undefined){
      const key='questions::'+String(q.id);
      if(!titleByKey.has(key)&&(q.question||q.q))titleByKey.set(key,q.question||q.q);
    }
  }
  for(const card of quickCards){
    if(card&&card.id!==undefined){
      const key='quickCards::'+String(card.id);
      const label=(card.title||String(card.id))+(card.angle?' · '+card.angle:'');
      titleByKey.set(key,label);
    }
  }
  const micros=(data?.units||[]).flatMap(u=>(u.topics||[]).flatMap(t=>(t.microtopics||[]).map(m=>({type:'microtopics',id:String(u.id)+'-'+String(t.id)+'-'+String(m.id),unitId:u.id,topicId:t.id}))));
  const qs=questions.map(q=>({type:'questions',id:String(q.id),unitId:q.unit??null,topicId:q.topic??null}));
  const qcs=quickCards.map(c=>({type:'quickCards',id:String(c.id),unitId:c.unit??null,topicId:c.topic??null}));
  indexedRows=[...micros,...qs,...qcs].map(entry=>{
    const x={type:entry.type,id:entry.id};
    const q=x.type==='questions'?questionInStore(x.id):null;
    const qc=x.type==='quickCards'?quickCardInStore(x.id):null;
    const a=x.type==='microtopics'?packageHealth(x.id):x.type==='questions'?questionHealth(q):quickCardHealth(qc);
    const qtype=String(q?.type||'').toLowerCase();
    const haystack=[x.id,titleFor(x.type,x.id),q?.question,q?.q,qc?.title,qc?.angle,qc?.explanation].join(' ').toLowerCase();
    const microHasContent=x.type==='microtopics'?hasContent(microInStore(x.id)||{}):x.type==='quickCards'?a.status==='PASS':false;
    return {x,a,unitId:entry.unitId,topicId:entry.topicId,qtype,haystack,microHasContent};
  });
}
function hrefFor(type,id){
  if(PACKAGE_COMPONENTS.includes(type)){const [u,t,m]=String(id).split('-');return 'microtopic.html?unit='+encodeURIComponent(u)+'&topic='+encodeURIComponent(t)+'&micro='+encodeURIComponent(m)}
  if(type==='quickCards'){const c=quickCardInStore(id);if(c?.unit&&c?.topic&&c?.micro)return 'microtopic.html?unit='+encodeURIComponent(c.unit)+'&topic='+encodeURIComponent(c.topic)+'&micro='+encodeURIComponent(c.micro);return 'index.html#quickLearn'}
  return 'practice.html';
}
function questionInStore(id){return questionById.get(String(id))||null}
function microInStore(id){return microPool?.[String(id)]||null}
function quickCardInStore(id){return quickCardsPool?.[String(id)]||null}
function editorField(label,key,value,rows=6){return '<label class="admin-editor-field"><span>'+esc(label)+'</span><textarea data-edit-field="'+esc(key)+'" rows="'+rows+'">'+esc(value||'')+'</textarea></label>'}
function editorInputField(label,key,value){return '<label class="admin-editor-field"><span>'+esc(label)+'</span><input type="text" data-edit-field="'+esc(key)+'" value="'+esc(value||'')+'"></label>'}
function editorShell(type,id,heading,bodyHtml){
  return '<div class="admin-editor" hidden data-editor-type="'+esc(type)+'" data-editor-id="'+esc(id)+'"><div class="admin-editor-head"><div><span class="eyebrow">PR-GATED CONTENT EDIT</span><strong>'+esc(heading)+'</strong><p>Saving creates an <code>admin-content/*</code> branch and opens a validated GitHub Pull Request. Nothing publishes directly to <code>main</code>.</p></div><button class="btn admin-edit-close" type="button">CANCEL</button></div>'+bodyHtml+'<div class="admin-editor-actions"><button class="btn primary admin-save-content" type="button">OPEN REVIEW PR</button></div><div class="admin-editor-status" aria-live="polite"></div></div>';
}
function editorFor(type,id){
  if(type==='microtopics'){
    const item=microInStore(id);if(!item)return '<div class="admin-editor-error">Content item could not be loaded.</div>';
    const coreKey=Object.prototype.hasOwnProperty.call(item,'expert_explanation')?'expert_explanation':'content_notes';
    const detailKey=Object.prototype.hasOwnProperty.call(item,'detailed_explanation')?'detailed_explanation':Object.prototype.hasOwnProperty.call(item,'deep_learning')?'deep_learning':Object.prototype.hasOwnProperty.call(item,'deep')?'deep':'';
    return editorShell(type,id,'Micro-topic explanation',editorField('Core explanation · shown to learners',coreKey,item[coreKey],8)+(detailKey?editorField('Detailed explanation · Deep Dive fallback',detailKey,item[detailKey],8):''));
  }
  if(type==='deepDive'){
    const deep=deepPool?.[String(id)]||{};
    const deepKey=Object.prototype.hasOwnProperty.call(deep,'detailed_explanation')?'detailed_explanation':Object.prototype.hasOwnProperty.call(deep,'deep_learning')?'deep_learning':Object.prototype.hasOwnProperty.call(deep,'deep')?'deep':'detailed_explanation';
    return editorShell(type,id,'Deep Dive explanation',editorField('Detailed explanation · Deep Dive',deepKey,deep[deepKey]||'',8)+editorField('Content notes (optional)','content_notes',deep.content_notes||'',5));
  }
  if(type==='activeRecall'){
    const recall=recallPool?.[String(id)]||{};
    const prompts=Array.isArray(recall.prompts)&&recall.prompts.length?recall.prompts:[{type:'FREE RECALL',prompt:'',answer:''}];
    const fields=prompts.map((p,i)=>'<div class="admin-editor-subblock"><span class="eyebrow">PROMPT '+(i+1)+'</span>'+editorInputField('Prompt type','prompt-type-'+i,p.type||'FREE RECALL')+editorField('Prompt','prompt-text-'+i,p.prompt||'',3)+editorField('Model answer','prompt-answer-'+i,p.answer||'',4)+'</div>').join('');
    return editorShell(type,id,'Active Recall prompts',fields);
  }
  if(type==='revision'){
    const rev=revisionPool?.[String(id)]||{};
    return editorShell(type,id,'Revision guidance',editorField('Recall before review cue','recall_before_review',rev.recall_before_review||'',3)+editorField('Self-check prompt','self_check',rev.self_check||'',4)+editorField('Weak-point prompt','weak_point_prompt',rev.weak_point_prompt||'',4)+editorField('Rating instruction','rating_instruction',rev.rating_instruction||'',3));
  }
  if(type==='practice'){
    const prac=practicePool?.[String(id)]||{};
    const qs=Array.isArray(prac.questions)&&prac.questions.length?prac.questions:[{id:String(id)+'-MCQ-1',question:'',options:['','','',''],correct_answer:'',explanation:''}];
    const fields=qs.map((q,qi)=>{
      const opts=Array.isArray(q.options)?q.options:['','','',''];
      return '<div class="admin-editor-subblock"><span class="eyebrow">PRACTICE MCQ '+(qi+1)+'</span>'+editorField('Question','pq-question-'+qi,q.question||'',4)+'<div class="admin-option-grid">'+opts.map((v,oi)=>editorField('Option '+String.fromCharCode(65+oi),'pq-option-'+qi+'-'+oi,v,2)).join('')+'</div>'+editorInputField('Correct answer (exact option text)','pq-correct-'+qi,q.correct_answer||'')+editorField('Explanation','pq-explanation-'+qi,q.explanation||'',4)+'</div>';
    }).join('');
    return editorShell(type,id,'Practice MCQs',fields);
  }
  if(type==='quickCards'){
    const card=quickCardInStore(id);if(!card)return '<div class="admin-editor-error">Quick Learn card could not be loaded.</div>';
    return editorShell(type,id,'Quick Learn card',editorInputField('Card title','title',card.title||'')+editorField('Explanation · shown on Quick Learn card','explanation',card.explanation||'',6)+(Object.prototype.hasOwnProperty.call(card,'visual')?editorField('Visual / secondary cue','visual',card.visual||'',3):''));
  }
  const q=questionInStore(id);if(!q)return '<div class="admin-editor-error">Question could not be loaded.</div>';
  const opts=Array.isArray(q.options)?q.options:(Array.isArray(q.o)?q.o:[]);
  return editorShell(type,id,'Question',editorField('Question','question',q.question||q.q,7)+'<div class="admin-option-grid">'+opts.map((v,i)=>editorField('Option '+String.fromCharCode(65+i),'option-'+i,v,3)).join('')+'</div><label class="admin-editor-field"><span>Correct answer</span><select data-edit-field="answer">'+opts.map((v,i)=>'<option value="'+i+'" '+(Number(q.answer)===i?'selected':'')+'>'+String.fromCharCode(65+i)+'</option>').join('')+'</select></label>'+editorField('Explanation shown after answering','explanation',q.explanation,7));
}
function slugForBranch(value){
  return String(value||'item').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36)||'item';
}
async function saveContent(type,id,editor){
  if(!window.NETPSY_AUTH?.githubWrite)throw new Error('Secure GitHub bridge is unavailable. Sign in again.');
  const branch=CONTENT_BRANCH_PREFIX+slugForBranch(type+'-'+id)+'-'+Date.now();
  let path='',payloadText='',commitMessage='',prTitle='',prBody='';
  if(type==='microtopics'){
    const clonedPool=JSON.parse(JSON.stringify(microPool));
    const item=clonedPool?.[String(id)];if(!item)throw new Error('Micro-topic not found.');
    editor.querySelectorAll('[data-edit-field]').forEach(field=>{item[field.dataset.editField]=field.value.trim()});
    if(!String(item.expert_explanation||item.content_notes||'').trim())throw new Error('Core explanation cannot be empty.');
    path='content/microtopics/micro_topics.json';
    payloadText=JSON.stringify(clonedPool,null,2)+'\n';
    commitMessage='Admin: edit micro-topic '+id;
    prTitle='Content review: edit micro-topic '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: micro-topic `'+id+'` ('+titleFor(type,id)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }else if(type==='deepDive'){
    const clonedPool=JSON.parse(JSON.stringify(deepPool));
    const baseTitle=microInStore(id)?.title||String(id);
    const entry=clonedPool[String(id)]||(clonedPool[String(id)]={id:String(id),title:baseTitle});
    editor.querySelectorAll('[data-edit-field]').forEach(field=>{entry[field.dataset.editField]=field.value.trim()});
    if(!String(entry.detailed_explanation||entry.deep_learning||entry.deep||'').trim())throw new Error('Detailed explanation cannot be empty.');
    path='content/deep-dive/deep_dive.json';
    payloadText=JSON.stringify(clonedPool,null,2)+'\n';
    commitMessage='Admin: edit deep dive '+id;
    prTitle='Content review: edit deep dive '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: deep dive `'+id+'` ('+titleFor(type,id)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }else if(type==='activeRecall'){
    const clonedPool=JSON.parse(JSON.stringify(recallPool));
    const baseTitle=microInStore(id)?.title||String(id);
    const entry=clonedPool[String(id)]||(clonedPool[String(id)]={id:String(id),title:baseTitle,prompts:[]});
    const promptTextFields=Array.from(editor.querySelectorAll('[data-edit-field^="prompt-text-"]'));
    const nextPrompts=promptTextFields.map(field=>{
      const idx=field.dataset.editField.replace('prompt-text-','');
      const pType=editor.querySelector('[data-edit-field="prompt-type-'+idx+'"]')?.value.trim()||'FREE RECALL';
      const pText=field.value.trim();
      const pAns=editor.querySelector('[data-edit-field="prompt-answer-'+idx+'"]')?.value.trim()||'';
      return {type:pType,prompt:pText,answer:pAns};
    }).filter(p=>p.prompt||p.answer);
    if(!nextPrompts.length||nextPrompts.some(p=>!p.prompt||!p.answer))throw new Error('Every Active Recall prompt must include both a prompt and an answer.');
    entry.prompts=nextPrompts;
    path='content/active-recall/active_recall.json';
    payloadText=JSON.stringify(clonedPool,null,2)+'\n';
    commitMessage='Admin: edit active recall '+id;
    prTitle='Content review: edit active recall '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: active recall `'+id+'` ('+titleFor(type,id)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }else if(type==='revision'){
    const clonedPool=JSON.parse(JSON.stringify(revisionPool));
    const baseTitle=microInStore(id)?.title||String(id);
    const entry=clonedPool[String(id)]||(clonedPool[String(id)]={id:String(id),title:baseTitle});
    editor.querySelectorAll('[data-edit-field]').forEach(field=>{entry[field.dataset.editField]=field.value.trim()});
    if(['recall_before_review','self_check','weak_point_prompt','rating_instruction'].some(k=>!String(entry[k]||'').trim()))throw new Error('All four revision guidance fields are required.');
    path='content/revision/revision_guidance.json';
    payloadText=JSON.stringify(clonedPool,null,2)+'\n';
    commitMessage='Admin: edit revision guidance '+id;
    prTitle='Content review: edit revision guidance '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: revision guidance `'+id+'` ('+titleFor(type,id)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }else if(type==='practice'){
    const clonedPool=JSON.parse(JSON.stringify(practicePool));
    const baseTitle=microInStore(id)?.title||String(id);
    const existing=clonedPool[String(id)]||{id:String(id)+'P',microtopic_id:String(id),title:baseTitle,questions:[]};
    const existingQs=Array.isArray(existing.questions)?existing.questions:[];
    const qFields=Array.from(editor.querySelectorAll('[data-edit-field^="pq-question-"]'));
    const nextQuestions=qFields.map(field=>{
      const qi=Number(field.dataset.editField.replace('pq-question-',''));
      const prev=existingQs[qi]||{id:String(id)+'-MCQ-'+(qi+1)};
      const opts=Array.from(editor.querySelectorAll('[data-edit-field^="pq-option-'+qi+'-"]')).map(f=>f.value.trim()).filter(Boolean);
      const correct=editor.querySelector('[data-edit-field="pq-correct-'+qi+'"]')?.value.trim()||'';
      const explanation=editor.querySelector('[data-edit-field="pq-explanation-'+qi+'"]')?.value.trim()||'';
      return {...prev,question:field.value.trim(),options:opts,correct_answer:correct,explanation};
    });
    if(!nextQuestions.length||nextQuestions.some(q=>!q.question||q.options.length<2||!q.correct_answer||!q.explanation))throw new Error('Every practice MCQ requires a question, at least 2 options, a correct answer, and an explanation.');
    clonedPool[String(id)]={...existing,id:existing.id||String(id)+'P',microtopic_id:String(id),title:existing.title||baseTitle,questions:nextQuestions};
    path='content/practice/practice_mcqs.json';
    payloadText=JSON.stringify(clonedPool,null,2)+'\n';
    commitMessage='Admin: edit practice MCQs '+id;
    prTitle='Content review: edit practice MCQs '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: practice MCQs `'+id+'` ('+titleFor(type,id)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }else if(type==='quickCards'){
    const clonedPool=JSON.parse(JSON.stringify(quickCardsPool));
    const card=clonedPool?.[String(id)];if(!card)throw new Error('Quick Learn card not found.');
    editor.querySelectorAll('[data-edit-field]').forEach(field=>{card[field.dataset.editField]=field.value.trim()});
    if(!String(card.title||'').trim())throw new Error('Quick Learn card title cannot be empty.');
    if(!String(card.explanation||'').trim())throw new Error('Quick Learn card explanation cannot be empty.');
    path='content/quick-learn/quick_cards.json';
    payloadText=JSON.stringify(clonedPool,null,2)+'\n';
    commitMessage='Admin: edit quick card '+id;
    prTitle='Content review: edit quick card '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: quick card `'+id+'` ('+titleFor(type,id)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }else{
    const clonedStore=JSON.parse(JSON.stringify(questionStore));
    const findInStore=store=>{
      if(Array.isArray(store))return store.find(q=>String(q?.id)===String(id))||null;
      for(const value of Object.values(store||{})){if(Array.isArray(value)){const q=value.find(x=>String(x?.id)===String(id));if(q)return q;}}
      return null;
    };
    const q=findInStore(clonedStore);if(!q)throw new Error('Question not found.');
    const stem=editor.querySelector('[data-edit-field="question"]');if(stem){if(Object.prototype.hasOwnProperty.call(q,'question'))q.question=stem.value.trim();else q.q=stem.value.trim();}
    editor.querySelectorAll('[data-edit-field^="option-"]').forEach(field=>{const i=Number(field.dataset.editField.split('-')[1]);if(Array.isArray(q.options))q.options[i]=field.value.trim();else if(Array.isArray(q.o))q.o[i]=field.value.trim()});
    q.answer=Number(editor.querySelector('[data-edit-field="answer"]').value);
    q.explanation=editor.querySelector('[data-edit-field="explanation"]').value.trim();
    if(!String(q.question||q.q||'').trim())throw new Error('Question cannot be empty.');
    if(!String(q.explanation||'').trim())throw new Error('Explanation cannot be empty.');
    path='content/questions/questions.json';
    payloadText=JSON.stringify(clonedStore,null,2)+'\n';
    commitMessage='Admin: edit question '+id;
    prTitle='Content review: edit question '+id;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: question `'+id+'`\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
  }
  await window.NETPSY_AUTH.githubWrite('create_branch',{branch_name:branch,base_ref:BRANCH});
  await window.NETPSY_AUTH.githubWrite('write_file',{path,content:payloadText,message:commitMessage,branch});
  const pr=await window.NETPSY_AUTH.githubWrite('create_pull_request',{head:branch,base:BRANCH,title:prTitle,body:prBody});
  lastOpenedPr={branch,url:pr?.url||pr?.html_url||('https://github.com/'+REPO+'/pulls'),number:pr?.number||null,target:type+':'+id};
  return lastOpenedPr;
}
function toggleVisibility(type,id){
  const key=adminHiddenKey(type,id);
  if(hiddenForMe.has(key))hiddenForMe.delete(key);else hiddenForMe.add(key);
  saveHiddenForMe();
  renderQueue();
}
function titleFor(type,id){return titleByKey.get(type+'::'+String(id))||id}
function learnerHref(type,id){
  if(PACKAGE_COMPONENTS.includes(type)){const parts=String(id).split('-');return 'microtopic.html?unit='+encodeURIComponent(parts[0])+'&topic='+encodeURIComponent(parts[1])+'&micro='+encodeURIComponent(parts[2])+'&preview=1'}
  if(type==='quickCards'){const c=quickCardInStore(id);if(c?.unit&&c?.topic&&c?.micro)return 'microtopic.html?unit='+encodeURIComponent(c.unit)+'&topic='+encodeURIComponent(c.topic)+'&micro='+encodeURIComponent(c.micro)+'&preview=1';return 'index.html#quickLearn'}
  return 'practice-session.html?previewQuestion='+encodeURIComponent(id);
}
function componentReview(component,id){
  return String(verificationState?.items?.[component]?.[String(id)]||'');
}
function componentReviewActions(component,id){
  const status=componentReview(component,id);
  const editBtn='<button class="btn admin-component-edit" type="button" data-edit-target="'+component+'" data-id="'+esc(id)+'">EDIT</button>';
  const verifyBtn=status==='EXPERT VERIFIED'?'':'<button class="btn primary admin-component-review" type="button" data-component-review="'+component+'" data-id="'+esc(id)+'" data-review-value="SATISFACTORY">MARK EXPERT VERIFIED</button>';
  const reviseBtn=status==='NEEDS_REVISION'?'':'<button class="btn admin-component-review" type="button" data-component-review="'+component+'" data-id="'+esc(id)+'" data-review-value="NOT_SATISFACTORY">MARK NEEDS REVISION</button>';
  const clearBtn=status?'<button class="btn admin-component-review clear" type="button" data-component-review="'+component+'" data-id="'+esc(id)+'" data-review-value="">CLEAR</button>':'';
  return editBtn+verifyBtn+reviseBtn+clearBtn;
}
function packageComponent(component,title,body,id){
  const safeBody=packageText(body).trim();
  const status=componentReview(component,id);
  return '<div class="admin-package-row"><div class="admin-package-row-copy"><div class="admin-package-row-meta"><span class="eyebrow">'+esc(title)+'</span>'+statusBadgeHTML(status)+'</div>'+
    (safeBody?'<p class="admin-package-snippet">'+esc(safeBody.length>420?safeBody.slice(0,420)+'…':safeBody)+'</p>':'<p class="admin-package-empty">No published content for this component yet.</p>')+
    '</div><div class="admin-package-row-actions">'+componentReviewActions(component,id)+'</div></div>';
}
function makePackageItem(type,id,audit){
  const item=microInStore(id)||{},deep=deepPool?.[String(id)]||{},recall=recallPool?.[String(id)]||{},revision=revisionPool?.[String(id)]||{},practice=practicePool?.[String(id)]||{};
  const hidden=isHiddenForMe(type,id);
  const verifiedCount=PACKAGE_COMPONENTS.filter(c=>componentReview(c,id)==='EXPERT VERIFIED').length;
  const practiceQuestions=Array.isArray(practice.questions)?practice.questions:[];
  const practiceBody=practiceQuestions.map((q,i)=>'Q'+(i+1)+': '+packageText(q.question)+' (Ans: '+packageText(q.correct_answer)+')').join(' · ');
  const revisionBody=[revision.recall_before_review,revision.self_check,revision.weak_point_prompt].filter(Boolean).join(' · ');
  const recallBody=Array.isArray(recall.prompts)?recall.prompts.map((p,i)=>(i+1)+'. '+packageText(p.prompt)).join(' · '):'';
  const visibilityBtn=hidden?'<button class="btn admin-show" type="button" data-type="'+type+'" data-id="'+esc(id)+'">RESTORE TO MY LIST</button>':'<button class="btn admin-hide" type="button" data-type="'+type+'" data-id="'+esc(id)+'">HIDE FOR NOW</button>';
  const healthBadge='<span class="admin-pill '+(audit.status==='PASS'?'is-verified':'is-revision')+'">'+audit.score+'% '+esc(audit.status)+'</span>';
  const editorsHtml=PACKAGE_COMPONENTS.map(comp=>editorFor(comp,id)).join('');
  return '<article class="admin-item admin-item-package" data-item-type="'+type+'" data-item-id="'+esc(id)+'">'+
    '<div class="admin-package-head"><div><div class="admin-package-title-row"><h3>'+esc(titleFor(type,id))+'</h3>'+healthBadge+'</div><p class="admin-package-sub">'+verifiedCount+' of 5 Expert Verified · ID '+esc(id)+(audit.issues?.length?' · '+esc(audit.issues.join(', ')):'')+'</p></div><a class="admin-learner-link" target="_blank" rel="noopener" href="'+learnerHref(type,id)+'">OPEN LEARNER VIEW ↗</a></div>'+
    '<div class="admin-package-list">'+
      packageComponent('microtopics','1 · CORE CONCEPT · MICRO-TOPIC',item.expert_explanation||item.content_notes||'',id)+
      packageComponent('deepDive','2 · EXPAND · DEEP DIVE',deep.detailed_explanation||deep.deep_learning||deep.deep||'',id)+
      packageComponent('activeRecall','3 · RETRIEVE · ACTIVE RECALL',recallBody,id)+
      packageComponent('revision','4 · REINFORCE · REVISION SUMMARY',revisionBody,id)+
      packageComponent('practice','5 · APPLY · PRACTICE MCQs',practiceBody,id)+
    '</div>'+
    '<div class="admin-card-footer"><div class="admin-footer-info">Edits open a validated GitHub Pull Request on <code>admin-content/*</code></div><div class="admin-actions">'+visibilityBtn+'<button class="btn admin-edit" type="button">EDIT MICRO-TOPIC</button></div></div>'+
    editorsHtml+'</article>';
}
function makeQuickCardItem(id,audit){
  const status=review('quickCards',id),hidden=isHiddenForMe('quickCards',id),card=quickCardInStore(id)||{};
  const verifyBtn=status==='EXPERT VERIFIED'?'':'<button class="btn primary admin-review" type="button" data-review="SATISFACTORY" data-type="quickCards" data-id="'+esc(id)+'">MARK EXPERT VERIFIED</button>';
  const reviseBtn=status==='NEEDS_REVISION'?'':'<button class="btn admin-review" type="button" data-review="NOT_SATISFACTORY" data-type="quickCards" data-id="'+esc(id)+'">MARK NEEDS REVISION</button>';
  const clearBtn=status?'<button class="btn admin-clear" type="button" data-type="quickCards" data-id="'+esc(id)+'">CLEAR</button>':'';
  const visibilityButton=hidden?'<button class="btn admin-show" type="button" data-type="quickCards" data-id="'+esc(id)+'">RESTORE TO MY LIST</button>':'<button class="btn admin-hide" type="button" data-type="quickCards" data-id="'+esc(id)+'">HIDE FOR NOW</button>';
  const healthBadge='<span class="admin-pill '+(audit.status==='PASS'?'is-verified':'is-revision')+'">'+audit.score+'% '+esc(audit.status)+'</span>';
  const kind='QUICK CARD'+(card.angle?' · '+card.angle:'')+' · ID '+id;
  const snippet=String(card.explanation||'').trim();
  return '<article class="admin-item admin-item-learner" data-item-type="quickCards" data-item-id="'+esc(id)+'">'+
    '<div class="admin-package-head"><div><div class="admin-package-title-row"><span class="eyebrow">'+esc(kind)+'</span>'+healthBadge+statusBadgeHTML(status)+'</div><h3>'+esc(card.title||id)+'</h3><p class="admin-package-sub">'+esc(snippet.length>360?snippet.slice(0,360)+'…':snippet||'No explanation text yet.')+'</p></div><a class="admin-learner-link" target="_blank" rel="noopener" href="'+learnerHref('quickCards',id)+'">OPEN LEARNER VIEW ↗</a></div>'+
    '<div class="admin-card-footer"><div class="admin-footer-info">Edits open a validated GitHub Pull Request on <code>admin-content/*</code></div><div class="admin-actions"><button class="btn admin-edit" type="button">EDIT QUICK CARD</button>'+visibilityButton+verifyBtn+reviseBtn+clearBtn+'</div></div>'+
    editorFor('quickCards',id)+'</article>';
}
function makeItem(type,id,audit){
  if(type==='microtopics') return makePackageItem(type,id,audit);
  if(type==='quickCards') return makeQuickCardItem(id,audit);
  const status=review(type,id),hidden=isHiddenForMe(type,id),q=questionInStore(id)||{};
  const verifyBtn=status==='EXPERT VERIFIED'?'':'<button class="btn primary admin-review" type="button" data-review="SATISFACTORY" data-type="'+type+'" data-id="'+esc(id)+'">MARK EXPERT VERIFIED</button>';
  const reviseBtn=status==='NEEDS_REVISION'?'':'<button class="btn admin-review" type="button" data-review="NOT_SATISFACTORY" data-type="'+type+'" data-id="'+esc(id)+'">MARK NEEDS REVISION</button>';
  const clearBtn=status?'<button class="btn admin-clear" type="button" data-type="'+type+'" data-id="'+esc(id)+'">CLEAR</button>':'';
  const visibilityButton=hidden?'<button class="btn admin-show" type="button" data-type="'+type+'" data-id="'+esc(id)+'">RESTORE TO MY LIST</button>':'<button class="btn admin-hide" type="button" data-type="'+type+'" data-id="'+esc(id)+'">HIDE FOR NOW</button>';
  const healthBadge='<span class="admin-pill '+(audit.status==='PASS'?'is-verified':'is-revision')+'">'+audit.score+'% '+esc(audit.status)+'</span>';
  const qKind=String(q.type||'QUESTION').toUpperCase()+(q.session?' · '+q.session:'');
  return '<article class="admin-item admin-item-learner" data-item-type="'+type+'" data-item-id="'+esc(id)+'">'+
    '<div class="admin-package-head"><div><div class="admin-package-title-row"><span class="eyebrow">'+esc(qKind)+' · ID '+esc(id)+'</span>'+healthBadge+statusBadgeHTML(status)+'</div><h3>'+esc(titleFor(type,id))+'</h3><p class="admin-package-sub">'+esc((audit.issues||[]).join(', ')||'All required question fields are valid.')+'</p></div><a class="admin-learner-link" target="_blank" rel="noopener" href="'+learnerHref(type,id)+'">OPEN LEARNER VIEW ↗</a></div>'+
    '<div class="admin-card-footer"><div class="admin-footer-info">Edits open a validated GitHub Pull Request on <code>admin-content/*</code></div><div class="admin-actions"><button class="btn admin-edit" type="button">EDIT QUESTION</button>'+visibilityButton+verifyBtn+reviseBtn+clearBtn+'</div></div>'+
    editorFor(type,id)+'</article>';
}
function rowMeta(x){
  if(x.type!=='microtopics')return {unitId:null,topicId:null};
  const parts=String(x.id).split('-').map(Number);
  return {unitId:parts[0],topicId:parts[1]};
}
function hasNeedsRevision(type,id){
  if(review(type,id)==='NEEDS_REVISION')return true;
  if(type==='microtopics')return PACKAGE_COMPONENTS.some(c=>componentReview(c,id)==='NEEDS_REVISION');
  return false;
}
function rowsFor(){
  const query=searchText.toLowerCase().trim();
  const out=[];
  for(const item of indexedRows){
    const {x,a,unitId,topicId,qtype,haystack,microHasContent}=item;
    const h=isHiddenForMe(x.type,x.id);
    if(filterVisibility==='REMOVED FROM MY LIST'?!h:h)continue;
    if(filterUnit!=='ALL'&&(unitId==null||String(unitId)!==String(filterUnit)))continue;
    if(filterTopic!=='ALL'&&(topicId==null||String(topicId)!==String(filterTopic)))continue;
    if(query&&!haystack.includes(query))continue;
    if(filterType==='MICRO-TOPICS'&&x.type!=='microtopics')continue;
    if(filterType==='QUESTIONS'&&x.type!=='questions')continue;
    if(filterType==='QUICK-CARDS'&&x.type!=='quickCards')continue;
    if(filterType==='PYQ'&&(x.type!=='questions'||!qtype.includes('pyq')))continue;
    if(filterType==='MCQ'&&(x.type!=='questions'||qtype.includes('pyq')))continue;
    const rv=review(x.type,x.id);
    if(filterReview==='NEED REVIEW'&&(a.status==='PASS'||rv))continue;
    if(filterReview==='NOT YET REVIEWED'&&rv)continue;
    if(filterReview==='NEEDS_REVISION'&&!hasNeedsRevision(x.type,x.id))continue;
    if(filterReview==='AI REVIEWED'&&!aiReview(x.type,String(x.id)))continue;
    if(filterReview==='EXPERT VERIFIED'&&rv!=='EXPERT VERIFIED')continue;
    if(filterHealth==='CONTENT PASS'&&a.status!=='PASS')continue;
    if(filterHealth==='CONTENT FAIL'&&a.status!=='FAIL')continue;
    if(filterHealth==='MISSING CONTENT'&&(x.type!=='microtopics'||microHasContent))continue;
    if(filterHealth==='CONTENT READY'&&(x.type!=='microtopics'||!microHasContent))continue;
    out.push({x,a,reviewStatus:rv,unitId,topicId});
  }
  return out.sort((a,b)=>a.a.score-b.a.score);
}
function mountLearnerPreviews(){
  if(previewObserver){previewObserver.disconnect();previewObserver=null;}
  const resultsEl=root.querySelector('#adminResults')||root;
  const frames=Array.from(resultsEl.querySelectorAll('.admin-preview-frame[data-src]'));
  const load=frame=>{if(frame.dataset.loaded==='1')return;frame.dataset.loaded='1';frame.src=frame.dataset.src+'&previewRefresh='+Date.now()};
  if('IntersectionObserver' in window){
    if(!frames.length)return;
    const io=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){load(entry.target);io.unobserve(entry.target)}}),{rootMargin:'900px 0px'});
    previewObserver=io;
    frames.forEach(frame=>io.observe(frame));
  }else frames.slice(0,3).forEach(load);
}
function filterControls(){
  const units=data?.units||[];
  const selectedUnit=units.find(u=>String(u.id)===String(filterUnit));
  const topics=selectedUnit?.topics||[];
  const select=(id,label,value,options)=>'<label class="admin-control"><span>'+label+'</span><select id="'+id+'">'+options.map(o=>'<option value="'+esc(o.value)+'" '+(value===o.value?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select></label>';
  const types=[{value:'ALL',label:'All content types'},{value:'MICRO-TOPICS',label:'Micro-topics (5-component packages)'},{value:'QUICK-CARDS',label:'Quick Learn cards'},{value:'QUESTIONS',label:'All questions'},{value:'PYQ',label:'Previous-year questions'},{value:'MCQ',label:'Practice MCQs'}];
  const reviews=[{value:'ALL',label:'All review statuses'},{value:'NEED REVIEW',label:'Needs owner review'},{value:'NEEDS_REVISION',label:'Needs revision'},{value:'NOT YET REVIEWED',label:'Not yet reviewed'},{value:'AI REVIEWED',label:'AI reviewed'},{value:'EXPERT VERIFIED',label:'Expert verified'}];
  const health=[{value:'ALL',label:'All content health'},{value:'CONTENT PASS',label:'Content pass'},{value:'CONTENT FAIL',label:'Content fail'},{value:'MISSING CONTENT',label:'Missing content'},{value:'CONTENT READY',label:'Content ready'}];
  const visibility=[{value:'VISIBLE',label:'Visible to learners'},{value:'REMOVED FROM MY LIST',label:'Removed from my list'}];
  return '<section class="admin-filter-groups card"><div class="admin-filter-top"><label class="admin-search"><span class="sr-only">Search content</span><input id="adminSearch" type="search" value="'+esc(searchText)+'" placeholder="Search by title, question, quick card, or content ID…"></label><button class="btn admin-reset-filters" id="resetAdminFilters" type="button">Reset filters</button></div>'+
    '<div class="admin-filter-grid">'+select('adminTypeFilter','CONTENT TYPE',filterType,types)+select('adminReviewFilter','REVIEW STATUS',filterReview,reviews)+select('adminHealthFilter','CONTENT HEALTH',filterHealth,health)+select('adminVisibilityFilter','VISIBILITY',filterVisibility,visibility)+'</div>'+
    '<details class="admin-advanced-filters"><summary>Filter by syllabus unit and topic</summary><div class="admin-filter-selects"><label><span>UNIT</span><select id="adminUnitFilter"><option value="ALL">All units</option>'+units.map(u=>'<option value="'+esc(u.id)+'" '+(String(filterUnit)===String(u.id)?'selected':'')+'>'+esc(u.title)+'</option>').join('')+'</select></label><label><span>TOPIC</span><select id="adminTopicFilter" '+(selectedUnit?'':'disabled')+'><option value="ALL">All topics</option>'+topics.map(t=>'<option value="'+esc(t.id)+'" '+(String(filterTopic)===String(t.id)?'selected':'')+'>'+esc(t.title)+'</option>').join('')+'</select></label></div></details></section>';
}
function syncTopicFilterOptions(){
  const topicSelect=root.querySelector('#adminTopicFilter');
  if(!topicSelect)return;
  const selectedUnit=(data?.units||[]).find(u=>String(u.id)===String(filterUnit));
  const topics=selectedUnit?.topics||[];
  topicSelect.disabled=!selectedUnit;
  topicSelect.innerHTML='<option value="ALL">All topics</option>'+topics.map(t=>'<option value="'+esc(t.id)+'" '+(String(filterTopic)===String(t.id)?'selected':'')+'>'+esc(t.title)+'</option>').join('');
  topicSelect.value=filterTopic;
}
function syncFilterControlValues(){
  const setVal=(id,val)=>{const el=root.querySelector('#'+id);if(el)el.value=val;};
  setVal('adminSearch',searchText);
  setVal('adminTypeFilter',filterType);
  setVal('adminReviewFilter',filterReview);
  setVal('adminHealthFilter',filterHealth);
  setVal('adminVisibilityFilter',filterVisibility);
  setVal('adminUnitFilter',filterUnit);
  syncTopicFilterOptions();
}
function renderWorkspaceBar(){
  const bar=root.querySelector('#adminWorkspaceBar');
  if(!bar)return;
  const totalItems=indexedRows.length;
  bar.innerHTML='<div class="admin-tabs" role="tablist" aria-label="Content Audit workspace">'+
    '<button class="admin-tab'+(activeTab==='library'?' is-active':'')+'" type="button" role="tab" aria-selected="'+(activeTab==='library')+'" data-admin-tab="library">Content Library ('+totalItems.toLocaleString('en-IN')+')</button>'+
    '<button class="admin-tab'+(activeTab==='feedback'?' is-active':'')+'" type="button" role="tab" aria-selected="'+(activeTab==='feedback')+'" data-admin-tab="feedback">Learner Error Reports <span class="admin-tab-badge">'+openFeedbackCount+'</span></button>'+
  '</div>'+
  '<button class="btn admin-packet-toggle" id="togglePacketBox" type="button" aria-expanded="'+packetBoxOpen+'">PREPARE CHATGPT PACKET</button>';
  bar.querySelectorAll('[data-admin-tab]').forEach(btn=>btn.onclick=()=>{
    activeTab=btn.dataset.adminTab;
    packetBoxOpen=false;
    const box=root.querySelector('#contentTaskBox');
    if(box)box.hidden=true;
    renderWorkspaceBar();
    renderActiveWorkspace();
    if(activeTab==='feedback'&&!feedbackLoaded)loadFeedbackQueue();
  });
  const toggleBtn=bar.querySelector('#togglePacketBox');
  if(toggleBtn)toggleBtn.onclick=()=>{
    packetBoxOpen=!packetBoxOpen;
    const box=root.querySelector('#contentTaskBox');
    if(box)box.hidden=!packetBoxOpen;
    toggleBtn.setAttribute('aria-expanded',String(packetBoxOpen));
  };
}
function renderActiveWorkspace(){
  const queue=root.querySelector('#adminQueue');
  const fb=root.querySelector('#adminFeedback');
  if(queue)queue.hidden=activeTab!=='library';
  if(fb)fb.hidden=activeTab!=='feedback';
  if(activeTab==='library')renderQueue();
  else renderFeedbackQueue();
}
function ensureQueueShell(){
  const queue=root.querySelector('#adminQueue');
  if(!queue)return null;
  let banner=queue.querySelector('#adminPrBanner');
  let toolbar=queue.querySelector('#adminToolbar');
  let controls=queue.querySelector('#adminFilterControls');
  let results=queue.querySelector('#adminResults');
  if(!banner||!toolbar||!controls||!results){
    queue.innerHTML='<div id="adminPrBanner"></div><section id="adminToolbar" class="admin-toolbar card" aria-label="Content status summary"></section><div id="adminFilterControls"></div><div id="adminResults" class="admin-results"></div>';
    banner=queue.querySelector('#adminPrBanner');
    toolbar=queue.querySelector('#adminToolbar');
    controls=queue.querySelector('#adminFilterControls');
    results=queue.querySelector('#adminResults');
  }
  if(!controls.dataset.mounted){
    controls.innerHTML=filterControls();
    controls.dataset.mounted='1';
    const search=controls.querySelector('#adminSearch');
    if(search){
      search.addEventListener('input',()=>{
        searchText=search.value;
        currentPage=1;
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer=setTimeout(()=>{
          searchDebounceTimer=null;
          renderQueue();
        },SEARCH_DEBOUNCE_MS);
      });
    }
    const bind=(id,fn)=>{const el=controls.querySelector('#'+id);if(el)el.onchange=()=>{fn(el.value);currentPage=1;renderQueue();}};
    bind('adminTypeFilter',v=>{filterType=v;});
    bind('adminReviewFilter',v=>{filterReview=v;});
    bind('adminHealthFilter',v=>{filterHealth=v;});
    bind('adminVisibilityFilter',v=>{filterVisibility=v;});
    bind('adminUnitFilter',v=>{filterUnit=v;filterTopic='ALL';syncTopicFilterOptions();});
    bind('adminTopicFilter',v=>{filterTopic=v;});
    const reset=controls.querySelector('#resetAdminFilters');
    if(reset){
      reset.onclick=()=>{
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer=null;
        filterType='ALL';filterReview='ALL';filterHealth='ALL';filterVisibility='VISIBLE';filterUnit='ALL';filterTopic='ALL';searchText='';currentPage=1;
        syncFilterControlValues();
        renderQueue();
      };
    }
  }
  return {banner,toolbar,controls,results};
}
function paginationControls(page,totalPages,totalItems,startIdx,endIdx){
  if(totalPages<=1)return '';
  return '<nav class="admin-pagination card" aria-label="Queue pagination"><span class="admin-pagination-info">Showing <b>'+(startIdx+1).toLocaleString('en-IN')+'–'+endIdx.toLocaleString('en-IN')+'</b> of <b>'+totalItems.toLocaleString('en-IN')+'</b> · Page <b>'+page+'</b> of <b>'+totalPages+'</b></span><div class="admin-pagination-actions"><button class="btn admin-page-prev" type="button" '+(page<=1?'disabled':'')+'>Previous</button><button class="btn admin-page-next" type="button" '+(page>=totalPages?'disabled':'')+'>Next</button></div></nav>';
}
function renderQueue(){
  const shell=ensureQueueShell();
  if(!shell)return;
  const {banner,toolbar,results}=shell;
  banner.innerHTML=prBannerHTML();
  const visible=rowsFor();
  const need=visible.filter(r=>r.a.status!=='PASS'&&!r.reviewStatus).length;
  const sat=visible.filter(r=>r.reviewStatus==='EXPERT VERIFIED').length;
  const rev=visible.filter(r=>hasNeedsRevision(r.x.type,r.x.id)).length;
  const microCount=visible.filter(r=>r.x.type==='microtopics').length;
  const quickCount=visible.filter(r=>r.x.type==='quickCards').length;
  toolbar.innerHTML='<div class="admin-metric"><strong>'+microCount.toLocaleString('en-IN')+'</strong><span>Micro-topics</span></div><div class="admin-metric"><strong>'+quickCount.toLocaleString('en-IN')+'</strong><span>Quick cards</span></div><div class="admin-metric"><strong>'+questions.length.toLocaleString('en-IN')+'</strong><span>Questions</span></div><div class="admin-metric"><strong>'+sat.toLocaleString('en-IN')+'</strong><span>Expert verified</span></div><div class="admin-metric"><strong>'+(rev||need).toLocaleString('en-IN')+'</strong><span>'+(rev?'Needs revision':'Awaiting review')+'</span></div>';
  const totalPages=Math.ceil(visible.length/PAGE_SIZE);
  if(totalPages===0)currentPage=1;
  else if(currentPage>totalPages)currentPage=totalPages;
  else if(currentPage<1)currentPage=1;
  const startIdx=(currentPage-1)*PAGE_SIZE;
  const pageItems=visible.slice(startIdx,startIdx+PAGE_SIZE);
  const endIdx=startIdx+pageItems.length;
  const countText=visible.length&&totalPages>1
    ?'Showing <b>'+(startIdx+1).toLocaleString('en-IN')+'–'+endIdx.toLocaleString('en-IN')+'</b> of <b>'+visible.length.toLocaleString('en-IN')+'</b> matching items (Page '+currentPage+' of '+totalPages+')'
    :'Showing <b>'+visible.length.toLocaleString('en-IN')+'</b> matching items';
  const pagerHtml=paginationControls(currentPage,totalPages,visible.length,startIdx,endIdx);
  results.innerHTML='<p class="admin-result-count" aria-live="polite">'+countText+'</p>'+(pageItems.length?pageItems.map(r=>makeItem(r.x.type,r.x.id,r.a)).join('')+pagerHtml:'<section class="card admin-empty"><h2>No matching content</h2><p>Try adjusting your search or clearing one or more filters.</p></section>');
  results.querySelectorAll('.admin-page-prev').forEach(b=>b.onclick=()=>{if(currentPage>1){currentPage--;renderQueue();results.scrollIntoView?.({behavior:'smooth',block:'start'});}});
  results.querySelectorAll('.admin-page-next').forEach(b=>b.onclick=()=>{if(currentPage<totalPages){currentPage++;renderQueue();results.scrollIntoView?.({behavior:'smooth',block:'start'});}});
  results.querySelectorAll('.admin-review').forEach(b=>b.onclick=()=>changeReview(b.dataset.type,b.dataset.id,b.dataset.review));
  results.querySelectorAll('.admin-component-review').forEach(b=>b.onclick=()=>changeReview(b.dataset.componentReview,b.dataset.id,b.dataset.reviewValue));
  results.querySelectorAll('.admin-clear').forEach(b=>b.onclick=()=>changeReview(b.dataset.type,b.dataset.id,''));
  results.querySelectorAll('.admin-hide,.admin-show').forEach(b=>b.onclick=()=>toggleVisibility(b.dataset.type,b.dataset.id));
  results.querySelectorAll('.admin-edit').forEach(b=>b.onclick=()=>{
    const card=b.closest('.admin-item');
    const targetType=card?.dataset.itemType;
    const editor=card?.querySelector('.admin-editor[data-editor-type="'+targetType+'"]')||card?.querySelector('.admin-editor');
    if(editor){
      const willOpen=editor.hidden;
      card.querySelectorAll('.admin-editor').forEach(ed=>{ed.hidden=true});
      editor.hidden=!willOpen;
      if(!editor.hidden)editor.scrollIntoView?.({behavior:'smooth',block:'start'});
    }
  });
  results.querySelectorAll('.admin-component-edit').forEach(b=>b.onclick=()=>{
    const card=b.closest('.admin-item');
    const targetType=b.dataset.editTarget;
    const editor=card?.querySelector('.admin-editor[data-editor-type="'+targetType+'"]');
    if(editor){
      const willOpen=editor.hidden;
      card.querySelectorAll('.admin-editor').forEach(ed=>{ed.hidden=true});
      editor.hidden=!willOpen;
      if(!editor.hidden)editor.scrollIntoView?.({behavior:'smooth',block:'start'});
    }
  });
  results.querySelectorAll('.admin-edit-close').forEach(b=>b.onclick=()=>{const editor=b.closest('.admin-editor');if(editor)editor.hidden=true});
  results.querySelectorAll('.admin-save-content').forEach(b=>b.onclick=async()=>{
    const editor=b.closest('.admin-editor');if(!editor)return;
    const statusEl=editor.querySelector('.admin-editor-status');
    b.disabled=true;b.textContent='OPENING PR…';
    if(statusEl)statusEl.textContent='Creating admin-content/* branch and opening review PR…';
    try{
      const pr=await saveContent(editor.dataset.editorType,editor.dataset.editorId,editor);
      if(statusEl)statusEl.innerHTML='Review PR created: <a target="_blank" rel="noopener" href="'+esc(pr.url)+'">'+esc(pr.number?'PR #'+pr.number:pr.url)+'</a>';
      renderQueue();
    }catch(e){
      if(statusEl)statusEl.textContent='Could not open review PR: '+e.message;
      b.disabled=false;b.textContent='OPEN REVIEW PR';
    }
  });
  mountLearnerPreviews();
}
function categoryLabel(cat){
  return ({factual_error:'Factual error',wrong_answer:'Wrong answer / distractor',typo_formatting:'Typo or formatting',unclear_explanation:'Unclear explanation',other:'Other'})[cat]||cat||'Other';
}
async function loadFeedbackQueue(){
  feedbackError='';
  if(!window.NETPSY_AUTH?.listContentFeedback){
    feedbackError='Feedback triage client is unavailable.';
    feedbackLoaded=true;
    if(activeTab==='feedback')renderFeedbackQueue();
    return;
  }
  try{
    const rows=await window.NETPSY_AUTH.listContentFeedback(feedbackFilter);
    feedbackRows=Array.isArray(rows)?rows:[];
    if(feedbackFilter==='open')openFeedbackCount=feedbackRows.length;
    else openFeedbackCount=feedbackRows.filter(r=>r.status==='open').length;
    feedbackLoaded=true;
  }catch(e){
    feedbackError=String(e?.message||e||'Could not load learner error reports.');
    feedbackRows=[];
    feedbackLoaded=true;
  }
  renderWorkspaceBar();
  if(activeTab==='feedback')renderFeedbackQueue();
}
function renderFeedbackQueue(){
  const container=root.querySelector('#adminFeedback');
  if(!container)return;
  const cards=feedbackRows.map(r=>{
    const created=r.created_at?new Date(r.created_at).toLocaleString():'';
    const statusPill=r.status==='resolved'?'is-verified':r.status==='dismissed'?'is-unverified':'is-revision';
    return '<article class="card admin-feedback-card" data-feedback-row="'+esc(r.id)+'">'+
      '<div class="admin-feedback-head"><div><div class="admin-package-title-row"><span class="eyebrow">'+esc(r.content_type)+' · '+esc(r.content_id)+'</span><span class="admin-pill is-ai">'+esc(categoryLabel(r.category))+'</span><span class="admin-pill '+statusPill+'">'+esc(String(r.status||'open').toUpperCase())+'</span></div><h3>'+esc(titleFor(r.content_type,r.content_id))+'</h3><p class="admin-package-sub">'+esc(created)+(r.content_version?' · v'+esc(r.content_version):'')+'</p></div><a class="admin-learner-link" target="_blank" rel="noopener" href="'+learnerHref(r.content_type,r.content_id)+'">OPEN LEARNER VIEW ↗</a></div>'+
      '<p class="admin-feedback-note">'+esc(r.note)+'</p>'+
      '<div class="admin-feedback-actions">'+
        '<button class="btn admin-fb-locate" type="button" data-id="'+esc(r.content_id)+'">FIND IN LIBRARY</button>'+
        '<button class="btn admin-fb-flag" type="button" data-type="'+esc(r.content_type)+'" data-id="'+esc(r.content_id)+'">MARK NEEDS REVISION</button>'+
        (r.status!=='resolved'?'<button class="btn primary admin-fb-status" type="button" data-fb-id="'+esc(r.id)+'" data-fb-status="resolved">MARK RESOLVED</button>':'')+
        (r.status!=='dismissed'?'<button class="btn admin-fb-status" type="button" data-fb-id="'+esc(r.id)+'" data-fb-status="dismissed">DISMISS</button>':'')+
      '</div></article>';
  }).join('');
  container.innerHTML='<section class="card admin-feedback-bar"><div><span class="eyebrow">SUPABASE TRIAGE QUEUE</span><h2>Learner Error Reports</h2><p>Reports submitted by anonymous or signed-in learners. Resolve after opening a validated PR or dismiss invalid reports.</p></div><div class="admin-feedback-controls"><select id="feedbackStatusFilter"><option value="open"'+(feedbackFilter==='open'?' selected':'')+'>Open reports</option><option value="resolved"'+(feedbackFilter==='resolved'?' selected':'')+'>Resolved</option><option value="dismissed"'+(feedbackFilter==='dismissed'?' selected':'')+'>Dismissed</option><option value="all"'+(feedbackFilter==='all'?' selected':'')+'>All reports</option></select><button class="btn" id="refreshFeedback" type="button">REFRESH</button></div></section>'+
    (feedbackError?'<section class="card admin-empty"><h3>Feedback queue unavailable</h3><p>'+esc(feedbackError)+'</p></section>':
    (cards||'<section class="card admin-empty"><h3>No learner error reports in this view</h3><p>When learners flag a micro-topic or question, their reports appear here for triage.</p></section>'));
  const statusSelect=container.querySelector('#feedbackStatusFilter');
  if(statusSelect)statusSelect.onchange=()=>{feedbackFilter=statusSelect.value;loadFeedbackQueue()};
  const refreshBtn=container.querySelector('#refreshFeedback');
  if(refreshBtn)refreshBtn.onclick=()=>loadFeedbackQueue();
  container.querySelectorAll('.admin-fb-locate').forEach(b=>b.onclick=()=>{
    searchText=b.dataset.id||'';activeTab='library';currentPage=1;
    syncFilterControlValues();
    renderWorkspaceBar();renderActiveWorkspace();
  });
  container.querySelectorAll('.admin-fb-flag').forEach(b=>b.onclick=()=>changeReview(b.dataset.type,b.dataset.id,'NEEDS_REVISION'));
  container.querySelectorAll('.admin-fb-status').forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    try{
      await window.NETPSY_AUTH.updateContentFeedback(b.dataset.fbId,{status:b.dataset.fbStatus});
      await loadFeedbackQueue();
    }catch(e){
      alert('Could not update report status: '+e.message);
      b.disabled=false;
    }
  });
}
function normalizeReviewValue(value){
  if(value==='SATISFACTORY'||value==='EXPERT VERIFIED')return 'EXPERT VERIFIED';
  if(value==='VERIFIED')return 'VERIFIED';
  if(value==='NOT_SATISFACTORY'||value==='NEEDS_REVISION')return 'NEEDS_REVISION';
  if(value==='AI REVIEWED')return 'AI REVIEWED';
  return '';
}
function changeReview(type,id,value){
  const bucket=String(type||'');
  const itemId=String(id||'');
  const normalized=normalizeReviewValue(value);
  const run=async()=>{
    const prevState=normalizeVerificationState(verificationState);
    const nextState=normalizeVerificationState(verificationState);
    nextState.items[bucket]=nextState.items[bucket]||{};
    if(normalized)nextState.items[bucket][itemId]=normalized;
    else delete nextState.items[bucket][itemId];
    nextState.updated_at=new Date().toISOString();
    verificationState=nextState;
    renderQueue();
    const message='Admin: '+(normalized?'set '+normalized.toLowerCase().replace(/_/g,' '):'clear verification')+' '+bucket+' '+itemId;
    try{
      const res=await window.NETPSY_AUTH.githubWrite('update_verification',{bucket,id:itemId,status:normalized,message});
      if(res?.state)verificationState=normalizeVerificationState(res.state);
      renderQueue();
    }catch(err){
      if(/Unknown admin action/i.test(String(err?.message||''))){
        try{
          await window.NETPSY_AUTH.githubWrite('write_file',{path:'data/verification-state.json',content:JSON.stringify(nextState,null,2)+'\n',message});
          verificationState=nextState;
          renderQueue();
          return;
        }catch(fallbackErr){
          verificationState=prevState;
          renderQueue();
          alert('Could not save the verification status: '+fallbackErr.message);
          return;
        }
      }
      verificationState=prevState;
      renderQueue();
      alert('Could not save the verification status: '+err.message);
    }
  };
  verificationWriteChain=verificationWriteChain.then(run,run);
  return verificationWriteChain;
}
async function probeShellAsset(path){
  const url=path+'?health='+Date.now();
  try{
    const head=await fetch(url,{method:'HEAD',cache:'no-store'});
    if(head.status===405||head.status===501){
      const get=await fetch(url,{method:'GET',cache:'no-store'});
      return get.ok;
    }
    return head.ok;
  }catch{return false}
}
async function checkSite(poolsHealthy=true){
  if(!poolsHealthy)return false;
  const checks=await Promise.all(SITE_SHELL_PATHS.map(probeShellAsset));
  return checks.every(Boolean);
}
async function reloadAdminContent(){
  const [syllabus,micro,deep,recall,revision,practice,qpool,qcards]=await Promise.all(ADMIN_POOL_PATHS.map(loadJSON));
  microPool=micro||{};deepPool=deep||{};recallPool=recall||{};revisionPool=revision||{};practicePool=practice||{};questionStore=qpool;quickCardsPool=qcards||{};
  data=buildAdminData(syllabus,microPool);
  questions=Array.isArray(qpool)?qpool:[...(Array.isArray(qpool?.pyq)?qpool.pyq:[]),...(Array.isArray(qpool?.practice)?qpool.practice:[])];
  quickCards=Object.values(quickCardsPool).filter(c=>c&&c.id!==undefined);
  rebuildIndexes();
  renderWorkspaceBar();
  renderActiveWorkspace();
}

let bridgeHealth={ok:false,error:'Checking connection…',checked:false};
function bridgeMessage(error){
  const raw=String(error?.message||error||'Unknown bridge error');
  if(/Failed to fetch|NetworkError|Load failed/i.test(raw)) return 'The browser could not reach the secure GitHub bridge. Check Edge Function deployment, CORS, or HTTPS.';
  if(/GITHUB_ADMIN_TOKEN/i.test(raw)) return 'The Supabase Edge Function is reachable, but its GitHub credential is not configured.';
  if(/Admin access required|Admin role required|403/i.test(raw)) return 'The secure bridge rejected this account. Confirm that the signed-in Supabase profile has the admin role.';
  if(/404/i.test(raw)) return 'The secure GitHub bridge endpoint was not found. Deploy admin-github-write to Supabase.';
  return raw;
}
function bridgeStatusCard(){
  if(bridgeHealth.ok) return '<section id="adminBridgeCard" class="card admin-health-card"><div class="admin-health-copy"><div class="eyebrow">SECURE GITHUB BRIDGE</div><strong class="admin-health-state is-ok"><span class="admin-dot is-ok"></span>CONNECTED</strong><p>Admin writes and review PRs reach GitHub through the protected Edge Function.</p></div></section>';
  const label=bridgeHealth.checked?'NOT CONNECTED':'CHECKING…';
  return '<section id="adminBridgeCard" class="card admin-health-card'+(bridgeHealth.checked?' admin-health-warning':'')+'"><div class="admin-health-copy"><div class="eyebrow">SECURE GITHUB BRIDGE</div><strong class="admin-health-state '+(bridgeHealth.checked?'is-warn':'is-pending')+'"><span class="admin-dot '+(bridgeHealth.checked?'is-warn':'is-pending')+'"></span>'+label+'</strong><p>'+esc(bridgeHealth.checked?bridgeMessage(bridgeHealth.error):'Verifying secure bridge connectivity…')+'</p>'+(bridgeHealth.checked?'<button class="btn primary" id="retryBridge" type="button">RETRY CONNECTION</button>':'')+'</div></section>';
}
function websiteStatusCard(running){
  const status=running===null?'CHECKING…':running?'RUNNING':'CHECK FAILED';
  const stateCls=running===null?'is-pending':running?'is-ok':'is-warn';
  const message=running===null?'Checking core pages, runtime and stylesheet…':'Core pages, runtime, stylesheet and published content pools '+(running?'are responding.':'did not all respond.');
  const cls=running===false?'card admin-health-card admin-health-warning':'card admin-health-card';
  return '<section class="'+cls+'" id="websiteStatusCard"><div class="admin-health-copy"><div class="eyebrow">WEBSITE STATUS</div><strong class="admin-health-state '+stateCls+'"><span class="admin-dot '+stateCls+'"></span>'+status+'</strong><p>'+message+'</p></div></section>';
}
function renderHealthCards(){
  const container=root.querySelector('#adminHealth');
  if(!container)return;
  container.innerHTML=
    '<section class="card admin-health-card"><div class="admin-health-copy"><div class="eyebrow">STATIC CONTENT SOURCE</div><strong class="admin-health-state is-ok"><span class="admin-dot is-ok"></span>CANONICAL STATIC POOLS</strong><p>Audit reads published static JSON pools directly; Supabase is not a content source.</p></div></section>'+
    bridgeStatusCard()+
    websiteStatusCard(siteRunning);
  bindRetryBridge();
}
function updateBridgeCard(){
  const current=root.querySelector('#adminBridgeCard');
  if(current){current.outerHTML=bridgeStatusCard();bindRetryBridge();}
}
function bindRetryBridge(){
  const retry=root.querySelector('#retryBridge');
  if(retry)retry.onclick=async()=>{retry.disabled=true;retry.textContent='CHECKING…';await checkBridge();updateBridgeCard();};
}
async function checkBridge(){
  try{
    await window.NETPSY_AUTH.githubWrite('health',{repository:REPO});
    bridgeHealth={ok:true,error:'',checked:true};
  }catch(e){bridgeHealth={ok:false,error:e,checked:true}}
  return bridgeHealth.ok;
}
let dashboardRunId=0;
async function dashboard(){
  const runId=++dashboardRunId;
  clearTimeout(searchDebounceTimer);searchDebounceTimer=null;
  if(previewObserver){previewObserver.disconnect();previewObserver=null;}
  siteRunning=null;
  root.innerHTML='<section class="admin-hero"><div class="eyebrow">CONTENT MANAGEMENT</div><h1>Content Audit</h1><p>Source-backed editorial review, learner error report triage, and PR-gated edits across all 7 UGC NET Psychology content pools.</p></section><section id="adminHealth" class="admin-health-strip" aria-label="System health"></section><section id="adminWorkspaceBar" class="admin-workspace-bar"></section><div id="contentTaskBox" hidden>'+instructionCard()+'</div><div id="adminQueue" class="admin-queue"><div class="card">Loading content…</div></div><div id="adminFeedback" class="admin-feedback-view" hidden></div>';
  try{
    const [syllabus,micro,deep,recall,revision,practice,qpool,qcards]=await Promise.all([...ADMIN_POOL_PATHS.map(loadJSON),loadAuditState(),loadInstructions()]);
    microPool=micro||{};deepPool=deep||{};recallPool=recall||{};revisionPool=revision||{};practicePool=practice||{};questionStore=qpool;quickCardsPool=qcards||{};
    data=buildAdminData(syllabus,microPool);
    questions=Array.isArray(qpool)?qpool:[...(Array.isArray(qpool?.pyq)?qpool.pyq:[]),...(Array.isArray(qpool?.practice)?qpool.practice:[])];
    quickCards=Object.values(quickCardsPool).filter(c=>c&&c.id!==undefined);
    rebuildIndexes();
    renderHealthCards();
    renderWorkspaceBar();
    const saveEnrichment=root.querySelector('#saveEnrichment');
    if(saveEnrichment)saveEnrichment.onclick=saveInstructions;
    const generationMode=root.querySelector('#generationMode');if(generationMode)generationMode.onchange=populateGenerationTargets;
    populateGenerationTargets();
    renderQueue();
    checkSite(true).then(running=>{
      if(runId!==dashboardRunId)return;
      siteRunning=running;
      const card=root.querySelector('#websiteStatusCard');
      if(card)card.outerHTML=websiteStatusCard(running);
    });
    loadFeedbackQueue();
  }catch(e){
    root.innerHTML='<section class="card"><h2>Could not load audit data</h2><p>'+esc(e.message)+'</p><button class="btn" id="adminLogout" type="button">SIGN OUT</button></section>';
    const btn=document.querySelector('#adminLogout');
    if(btn)btn.onclick=()=>window.NETPSY_AUTH?.signOut?.().then(()=>location.href='login.html');
  }
}
async function start(){
  try{
    if(window.NETPSY_AUTH?.ready) await window.NETPSY_AUTH.ready;
    if(!window.NETPSY_AUTH?.getUser?.()){location.href='login.html';return}
    if(!window.NETPSY_AUTH.isAdmin()){location.href='progress.html';return}
  }catch(e){
    root.innerHTML='<section class="card admin-auth"><div class="eyebrow">OWNER AUDIT</div><h1>Content Audit</h1><p>We could not initialise your admin session.</p><p class="admin-help">'+esc(e.message)+'</p></section>';
    return;
  }
  await dashboard();
  checkBridge().then(()=>updateBridgeCard());
}
start();
})();
