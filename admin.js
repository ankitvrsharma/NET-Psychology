(function(){
'use strict';
const OWNER='ankitvrsharma',REPO='ankitvrsharma/NET-Psychology',BRANCH='main',CONTENT_BRANCH_PREFIX='admin-content/';
const VERIFICATION_BUCKETS=['microtopics','deepDive','activeRecall','revision','practice','questions','quickCards'];
const root=document.querySelector('#adminApp'),esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
let verificationState={schema_version:3,items:{microtopics:{},deepDive:{},activeRecall:{},revision:{},practice:{},questions:{},quickCards:{}},updated_at:''};
let instructions={schema_version:1,enabled:true,default_instruction:'',user_instruction:'',target_microtopics:[],updated_at:'',updated_by:''};
let data=null,rawSyllabus=null,microPool={},deepPool={},recallPool={},revisionPool={},practicePool={},questionStore=null,questions=[];
let filterUnit='ALL',filterTopic='ALL',searchText='',filterType='MICRO-TOPICS',filterReview='ALL',filterHealth='ALL',filterVisibility='VISIBLE';
const PAGE_SIZE=50,SEARCH_DEBOUNCE_MS=150;
let currentPage=1,searchDebounceTimer=null,previewObserver=null,lastOpenedPr=null;
let questionById=new Map(),titleByKey=new Map(),indexedRows=[];
let microCoreLoaded=false,companionMicroPoolsLoaded=false,questionsPoolLoaded=false,queueRenderSeq=0;
const ADMIN_HIDDEN_KEY='netPsychAdminHiddenContent:v1';
let hiddenForMe=new Set();
try{hiddenForMe=new Set(JSON.parse(localStorage.getItem(ADMIN_HIDDEN_KEY)||'[]'))}catch(e){}
const adminHiddenKey=(type,id)=>type+'::'+String(id);
const isHiddenForMe=(type,id)=>hiddenForMe.has(adminHiddenKey(type,id));
const saveHiddenForMe=()=>localStorage.setItem(ADMIN_HIDDEN_KEY,JSON.stringify(Array.from(hiddenForMe)));
const DATA_VERSION=()=>String(window.NETPSY_DATA_VERSION||'1.11.21');
const poolPromiseCache=new Map();
const loadJSON=(path,opts={})=>{
  const force=Boolean(opts?.force);
  const key=String(path)+'::'+DATA_VERSION();
  if(!force&&poolPromiseCache.has(key))return poolPromiseCache.get(key);
  const url='./'+path+'?v='+encodeURIComponent(DATA_VERSION());
  const promise=fetch(url,{cache:'no-cache'}).then(r=>{
    if(!r.ok)throw new Error(path+' '+r.status);
    return r.json();
  }).catch(err=>{
    poolPromiseCache.delete(key);
    throw err;
  });
  poolPromiseCache.set(key,promise);
  return promise;
};
const SYLLABUS_PATH='data/syllabus-index.json';
const MICRO_CORE_PATH='content/microtopics/micro_topics.json';
const MICRO_COMPANION_PATHS=['content/deep-dive/deep_dive.json','content/active-recall/active_recall.json','content/revision/revision_guidance.json','content/practice/practice_mcqs.json'];
const QUESTIONS_PATH='content/questions/questions.json';
const ADMIN_POOL_PATHS=[SYLLABUS_PATH,MICRO_CORE_PATH,...MICRO_COMPANION_PATHS,QUESTIONS_PATH];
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
  if(status==='NEEDS_REVISION')return '<span class="admin-pill is-revision">NEEDS REVISION</span>';
  if(status==='AI REVIEWED')return '<span class="admin-pill is-ai">AI REVIEWED</span>';
  return '<span class="admin-pill is-unverified">UNVERIFIED</span>';
}
function publishSharedSyllabus(syllabus){
  if(!syllabus||typeof syllabus!=='object')return;
  rawSyllabus=syllabus;
  window.NETPSY_ADMIN_SHARED=window.NETPSY_ADMIN_SHARED||{};
  window.NETPSY_ADMIN_SHARED.syllabus=syllabus;
  if(typeof window.dispatchEvent==='function'&&typeof CustomEvent==='function'){
    window.dispatchEvent(new CustomEvent('netpsy-admin-syllabus-ready',{detail:{syllabus}}));
  }
}
function filterNeedsQuestions(type){return type==='QUESTIONS'||type==='PYQ'||type==='MCQ'||type==='ALL';}
function filterNeedsMicros(type){return type==='MICRO-TOPICS'||type==='ALL';}
async function ensureMicroCorePool(opts={}){
  if(microCoreLoaded&&!opts.force)return microPool;
  const micro=await loadJSON(MICRO_CORE_PATH,opts);
  microPool=micro||{};
  microCoreLoaded=true;
  if(rawSyllabus){data=buildAdminData(rawSyllabus,microPool);rebuildIndexes();}
  return microPool;
}
async function ensureCompanionMicroPools(opts={}){
  if(companionMicroPoolsLoaded&&!opts.force)return;
  const [deep,recall,revision,practice]=await Promise.all(MICRO_COMPANION_PATHS.map(p=>loadJSON(p,opts)));
  deepPool=deep||{};
  recallPool=recall||{};
  revisionPool=revision||{};
  practicePool=practice||{};
  companionMicroPoolsLoaded=true;
  if(data)rebuildIndexes();
}
async function ensureQuestionsPool(opts={}){
  if(questionsPoolLoaded&&!opts.force)return questionStore;
  const qpool=await loadJSON(QUESTIONS_PATH,opts);
  questionStore=qpool;
  questions=Array.isArray(qpool)?qpool:[...(Array.isArray(qpool?.pyq)?qpool.pyq:[]),...(Array.isArray(qpool?.practice)?qpool.practice:[])];
  questionsPoolLoaded=true;
  if(data)rebuildIndexes();
  return questionStore;
}
async function handleFilterChange(nextFilterType){
  const seq=++queueRenderSeq;
  const needsQ=filterNeedsQuestions(nextFilterType)&&!questionsPoolLoaded;
  const needsM=filterNeedsMicros(nextFilterType)&&!microCoreLoaded;
  if(!needsQ&&!needsM){
    renderQueue();
    return;
  }
  const shell=ensureQueueShell();
  if(shell?.results){
    shell.results.innerHTML='<section class="card admin-loading" aria-live="polite"><h2>Loading content pool…</h2><p>Fetching requested records from static JSON.</p></section>';
  }
  try{
    const tasks=[];
    if(needsM)tasks.push(ensureMicroCorePool());
    if(needsQ)tasks.push(ensureQuestionsPool());
    await Promise.all(tasks);
    if(seq!==queueRenderSeq)return;
    rebuildIndexes();
    renderQueue();
  }catch(e){
    if(seq!==queueRenderSeq)return;
    if(shell?.results){
      shell.results.innerHTML='<section class="card admin-empty"><h2>Could not load content pool</h2><p>'+esc(e?.message||e)+'</p></section>';
    }
  }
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

async function loadAuditState(){const r=await fetch('./data/verification-state.json?v='+encodeURIComponent(DATA_VERSION()),{cache:'no-cache'});if(r.ok)verificationState=normalizeVerificationState(await r.json());else verificationState=normalizeVerificationState(verificationState);}
function packageText(value){if(Array.isArray(value))return value.map(packageText).join('\n');if(value&&typeof value==='object')return Object.entries(value).map(([k,v])=>k+': '+packageText(v)).join('\n');return String(value??'');}
async function loadInstructions(){const r=await fetch('./data/content-enrichment-instructions.json?v='+encodeURIComponent(DATA_VERSION()),{cache:'no-cache'});if(r.ok)instructions=await r.json();if(!Array.isArray(instructions.target_microtopics))instructions.target_microtopics=[]}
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
function buildAdminData(syllabus,microPool){return {...syllabus,units:(syllabus.units||[]).map(u=>({...u,topics:(u.topics||[]).map(t=>({...t,microtopics:(t.microtopics||[]).map(ref=>{const content=microPool[String(u.id)+'-'+String(t.id)+'-'+String(ref.id)];return content?{...content,id:ref.id}:ref;})}))}))};}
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
        titleByKey.set('microtopics::'+String(u.id)+'-'+String(t.id)+'-'+String(m.id),u.title+' · '+t.title+' · '+m.title);
      }
    }
  }
  for(const q of questions){
    if(q&&q.id!==undefined){
      const key='questions::'+String(q.id);
      if(!titleByKey.has(key)&&(q.question||q.q))titleByKey.set(key,q.question||q.q);
    }
  }
  const micros=(data?.units||[]).flatMap(u=>(u.topics||[]).flatMap(t=>(t.microtopics||[]).map(m=>({type:'microtopics',id:String(u.id)+'-'+String(t.id)+'-'+String(m.id),unitId:u.id,topicId:t.id}))));
  const qs=questions.map(q=>({type:'questions',id:String(q.id),unitId:null,topicId:null}));
  indexedRows=[...micros,...qs].map(entry=>{
    const x={type:entry.type,id:entry.id};
    const q=x.type==='questions'?questionInStore(x.id):null;
    const a=x.type==='microtopics'?packageHealth(x.id):questionHealth(q);
    const qtype=String(q?.type||'').toLowerCase();
    const haystack=[x.id,titleFor(x.type,x.id),q?.question,q?.q].join(' ').toLowerCase();
    const microHasContent=x.type==='microtopics'?hasContent(microInStore(x.id)||{}):false;
    return {x,a,unitId:entry.unitId,topicId:entry.topicId,qtype,haystack,microHasContent};
  });
}
function hrefFor(type,id){if(type==='microtopics'){const [u,t,m]=String(id).split('-');return 'microtopic.html?unit='+encodeURIComponent(u)+'&topic='+encodeURIComponent(t)+'&micro='+encodeURIComponent(m)}return 'practice.html'}
function questionInStore(id){return questionById.get(String(id))||null}
function microInStore(id){return microPool?.[String(id)]||null}
function editorField(label,key,value,rows=6){return '<label class="admin-editor-field"><span>'+esc(label)+'</span><textarea data-edit-field="'+esc(key)+'" rows="'+rows+'">'+esc(value||'')+'</textarea></label>'}
function editorFor(type,id){
  if(type==='microtopics'){
    const item=microInStore(id);if(!item)return '<div class="admin-editor-error">Content item could not be loaded.</div>';
    const coreKey=Object.prototype.hasOwnProperty.call(item,'expert_explanation')?'expert_explanation':'content_notes';
    const detailKey=Object.prototype.hasOwnProperty.call(item,'detailed_explanation')?'detailed_explanation':Object.prototype.hasOwnProperty.call(item,'deep_learning')?'deep_learning':Object.prototype.hasOwnProperty.call(item,'deep')?'deep':'';
    return '<div class="admin-editor" hidden data-editor-type="'+type+'" data-editor-id="'+esc(id)+'"><div class="admin-editor-head"><div><span class="eyebrow">PR-GATED CONTENT EDIT</span><strong>Micro-topic explanation</strong><p>Saving creates an <code>admin-content/*</code> branch and opens a validated GitHub Pull Request. Nothing publishes directly to <code>main</code>.</p></div><button class="btn admin-edit-close" type="button">CANCEL</button></div>'+editorField('Core explanation · shown to learners',coreKey,item[coreKey],8)+(detailKey?editorField('Detailed explanation · Deep Dive fallback',detailKey,item[detailKey],8):'')+'<div class="admin-editor-actions"><button class="btn primary admin-save-content" type="button">OPEN REVIEW PR</button></div><div class="admin-editor-status" aria-live="polite"></div></div>';
  }
  const q=questionInStore(id);if(!q)return '<div class="admin-editor-error">Question could not be loaded.</div>';
  const opts=Array.isArray(q.options)?q.options:(Array.isArray(q.o)?q.o:[]);
  return '<div class="admin-editor" hidden data-editor-type="'+type+'" data-editor-id="'+esc(id)+'"><div class="admin-editor-head"><div><span class="eyebrow">PR-GATED CONTENT EDIT</span><strong>Question</strong><p>Saving creates an <code>admin-content/*</code> branch and opens a validated GitHub Pull Request. Nothing publishes directly to <code>main</code>.</p></div><button class="btn admin-edit-close" type="button">CANCEL</button></div>'+editorField('Question','question',q.question||q.q,7)+'<div class="admin-option-grid">'+opts.map((v,i)=>editorField('Option '+String.fromCharCode(65+i),'option-'+i,v,3)).join('')+'</div><label class="admin-editor-field"><span>Correct answer</span><select data-edit-field="answer">'+opts.map((v,i)=>'<option value="'+i+'" '+(Number(q.answer)===i?'selected':'')+'>'+String.fromCharCode(65+i)+'</option>').join('')+'</select></label>'+editorField('Explanation shown after answering','explanation',q.explanation,7)+'<div class="admin-editor-actions"><button class="btn primary admin-save-content" type="button">OPEN REVIEW PR</button></div><div class="admin-editor-status" aria-live="polite"></div></div>';
}
function slugForBranch(value){
  return String(value||'item').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,36)||'item';
}
async function saveContent(type,id,editor){
  if(!window.NETPSY_AUTH?.githubWrite)throw new Error('Secure GitHub bridge is unavailable. Sign in again.');
  const branch=CONTENT_BRANCH_PREFIX+slugForBranch(type+'-'+id)+'-'+Date.now();
  const itemId=String(id);
  let path='',fields={},commitMessage='',prTitle='',prBody='',applyLocalUpdate=null;
  if(type==='microtopics'){
    const existing=microInStore(itemId);if(!existing)throw new Error('Micro-topic not found.');
    const nextItem={...existing};
    editor.querySelectorAll('[data-edit-field]').forEach(field=>{
      const key=field.dataset.editField;
      const val=field.value.trim();
      fields[key]=val;
      nextItem[key]=val;
    });
    if(!String(nextItem.expert_explanation||nextItem.content_notes||'').trim())throw new Error('Core explanation cannot be empty.');
    path=MICRO_CORE_PATH;
    commitMessage='Admin: edit micro-topic '+itemId;
    prTitle='Content review: edit micro-topic '+itemId;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: micro-topic `'+itemId+'` ('+titleFor(type,itemId)+')\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
    applyLocalUpdate=()=>{
      microPool={...microPool,[itemId]:nextItem};
      const row=indexedRows.find(r=>r.x.type==='microtopics'&&r.x.id===itemId);
      if(row){
        row.a=packageHealth(itemId);
        row.microHasContent=hasContent(nextItem);
      }
    };
  }else{
    const existing=questionInStore(itemId);if(!existing)throw new Error('Question not found.');
    const nextQuestion={...existing};
    const stemEl=editor.querySelector('[data-edit-field="question"]');
    const stemVal=stemEl?stemEl.value.trim():String(existing.question||existing.q||'').trim();
    if(Object.prototype.hasOwnProperty.call(existing,'question')||!Object.prototype.hasOwnProperty.call(existing,'q'))nextQuestion.question=stemVal;
    else nextQuestion.q=stemVal;
    const baseOpts=Array.isArray(existing.options)?[...existing.options]:Array.isArray(existing.o)?[...existing.o]:[];
    editor.querySelectorAll('[data-edit-field^="option-"]').forEach(field=>{
      const i=Number(field.dataset.editField.split('-')[1]);
      if(Number.isInteger(i)&&i>=0)baseOpts[i]=field.value.trim();
    });
    if(Array.isArray(existing.options)||!Array.isArray(existing.o))nextQuestion.options=baseOpts;
    else nextQuestion.o=baseOpts;
    const answerEl=editor.querySelector('[data-edit-field="answer"]');
    const answerVal=answerEl?Number(answerEl.value):Number(existing.answer);
    const explanationEl=editor.querySelector('[data-edit-field="explanation"]');
    const explanationVal=explanationEl?explanationEl.value.trim():String(existing.explanation||'').trim();
    nextQuestion.answer=answerVal;
    nextQuestion.explanation=explanationVal;
    if(!stemVal)throw new Error('Question cannot be empty.');
    if(!explanationVal)throw new Error('Explanation cannot be empty.');
    fields={question:stemVal,options:baseOpts,answer:answerVal,explanation:explanationVal};
    path=QUESTIONS_PATH;
    commitMessage='Admin: edit question '+itemId;
    prTitle='Content review: edit question '+itemId;
    prBody='## PR-gated Admin Workbench content edit\n\n- Target: question `'+itemId+'`\n- File: `'+path+'`\n- Validation: `scripts/validate_content.py` runs automatically on this pull request before merge.\n\nCreated from the owner-only Content Audit workbench.';
    applyLocalUpdate=()=>{
      if(Array.isArray(questionStore)){
        questionStore=questionStore.map(q=>String(q?.id)===itemId?nextQuestion:q);
      }else if(questionStore&&typeof questionStore==='object'){
        const nextStore={...questionStore};
        for(const [bucket,list] of Object.entries(questionStore)){
          if(!Array.isArray(list))continue;
          const idx=list.findIndex(q=>String(q?.id)===itemId);
          if(idx>=0){
            const copy=[...list];
            copy[idx]=nextQuestion;
            nextStore[bucket]=copy;
            break;
          }
        }
        questionStore=nextStore;
      }
      const qIdx=questions.findIndex(q=>String(q?.id)===itemId);
      if(qIdx>=0){questions=[...questions];questions[qIdx]=nextQuestion;}
      questionById.set(itemId,nextQuestion);
      if(nextQuestion.question||nextQuestion.q)titleByKey.set('questions::'+itemId,nextQuestion.question||nextQuestion.q);
      const row=indexedRows.find(r=>r.x.type==='questions'&&r.x.id===itemId);
      if(row){
        row.a=questionHealth(nextQuestion);
        row.haystack=[itemId,titleFor('questions',itemId),nextQuestion.question,nextQuestion.q].join(' ').toLowerCase();
      }
    };
  }
  await window.NETPSY_AUTH.githubWrite('create_branch',{branch_name:branch,base_ref:BRANCH});
  await window.NETPSY_AUTH.githubWrite('patch_content_item',{path,branch,item_id:itemId,fields,message:commitMessage});
  const pr=await window.NETPSY_AUTH.githubWrite('create_pull_request',{head:branch,base:BRANCH,title:prTitle,body:prBody});
  if(applyLocalUpdate)applyLocalUpdate();
  lastOpenedPr={branch,url:pr?.url||pr?.html_url||('https://github.com/'+REPO+'/pulls'),number:pr?.number||null,target:type+':'+itemId};
  return lastOpenedPr;
}
function toggleVisibility(type,id){
  const key=adminHiddenKey(type,id);
  if(hiddenForMe.has(key))hiddenForMe.delete(key);else hiddenForMe.add(key);
  saveHiddenForMe();
  renderQueue();
}
function titleFor(type,id){return titleByKey.get(type+'::'+String(id))||id}
function learnerHref(type,id){const parts=String(id).split('-');return type==='microtopics'?'microtopic.html?unit='+encodeURIComponent(parts[0])+'&topic='+encodeURIComponent(parts[1])+'&micro='+encodeURIComponent(parts[2])+'&preview=1':'practice-session.html?previewQuestion='+encodeURIComponent(id)}
function componentReview(component,id){
  return String(verificationState?.items?.[component]?.[String(id)]||'');
}
function componentReviewActions(component,id){
  const status=componentReview(component,id);
  const verifyBtn=status==='EXPERT VERIFIED'?'':'<button class="btn primary admin-component-review" type="button" data-component-review="'+component+'" data-id="'+esc(id)+'" data-review-value="SATISFACTORY">MARK EXPERT VERIFIED</button>';
  const reviseBtn=status==='NEEDS_REVISION'?'':'<button class="btn admin-component-review" type="button" data-component-review="'+component+'" data-id="'+esc(id)+'" data-review-value="NOT_SATISFACTORY">MARK NEEDS REVISION</button>';
  const clearBtn=status?'<button class="btn admin-component-review clear" type="button" data-component-review="'+component+'" data-id="'+esc(id)+'" data-review-value="">CLEAR</button>':'';
  return verifyBtn+reviseBtn+clearBtn;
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
  const components=['microtopics','deepDive','activeRecall','revision','practice'];
  const verifiedCount=components.filter(c=>componentReview(c,id)==='EXPERT VERIFIED').length;
  const practiceQuestions=Array.isArray(practice.questions)?practice.questions:[];
  const practiceBody=practiceQuestions.map((q,i)=>'Q'+(i+1)+': '+packageText(q.question)+' (Ans: '+packageText(q.correct_answer)+')').join(' · ');
  const revisionBody=[revision.recall_before_review,revision.self_check,revision.weak_point_prompt].filter(Boolean).join(' · ');
  const recallBody=Array.isArray(recall.prompts)?recall.prompts.map((p,i)=>(i+1)+'. '+packageText(p.prompt)).join(' · '):'';
  const visibilityBtn=hidden?'<button class="btn admin-show" type="button" data-type="'+type+'" data-id="'+esc(id)+'">RESTORE TO MY LIST</button>':'<button class="btn admin-hide" type="button" data-type="'+type+'" data-id="'+esc(id)+'">HIDE FOR NOW</button>';
  const healthBadge='<span class="admin-pill '+(audit.status==='PASS'?'is-verified':'is-revision')+'">'+audit.score+'% '+esc(audit.status)+'</span>';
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
    editorFor(type,id)+'</article>';
}
function makeItem(type,id,audit){
  if(type==='microtopics') return makePackageItem(type,id,audit);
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
function rowsFor(selectedFilter='ALL'){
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
    if(filterType==='PYQ'&&(x.type!=='questions'||!qtype.includes('pyq')))continue;
    if(filterType==='MCQ'&&(x.type!=='questions'||qtype.includes('pyq')))continue;
    const rv=review(x.type,x.id);
    if(filterReview==='NEED REVIEW'&&(a.status==='PASS'||rv))continue;
    if(filterReview==='NOT YET REVIEWED'&&rv)continue;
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
  const types=[{value:'ALL',label:'All content types'},{value:'MICRO-TOPICS',label:'Micro-topics'},{value:'QUESTIONS',label:'All questions'},{value:'PYQ',label:'Previous-year questions'},{value:'MCQ',label:'Practice MCQs'}];
  const reviews=[{value:'ALL',label:'All review statuses'},{value:'NEED REVIEW',label:'Needs owner review'},{value:'NEEDS_REVISION',label:'Needs revision'},{value:'NOT YET REVIEWED',label:'Not yet reviewed'},{value:'AI REVIEWED',label:'AI reviewed'},{value:'EXPERT VERIFIED',label:'Expert verified'}];
  const health=[{value:'ALL',label:'All content health'},{value:'CONTENT PASS',label:'Content pass'},{value:'CONTENT FAIL',label:'Content fail'},{value:'MISSING CONTENT',label:'Missing content'},{value:'CONTENT READY',label:'Content ready'}];
  const visibility=[{value:'VISIBLE',label:'Visible to learners'},{value:'REMOVED FROM MY LIST',label:'Removed from my list'}];
  return '<section class="admin-filter-groups card"><div class="admin-filter-top"><label class="admin-search"><span class="sr-only">Search content</span><input id="adminSearch" type="search" value="'+esc(searchText)+'" placeholder="Search by title, question, or content ID…"></label><button class="btn admin-reset-filters" id="resetAdminFilters" type="button">Reset filters</button></div>'+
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
function ensureQueueShell(){
  const queue=root.querySelector('#adminQueue');
  if(!queue)return null;
  let toolbar=queue.querySelector('#adminToolbar');
  let controls=queue.querySelector('#adminFilterControls');
  let results=queue.querySelector('#adminResults');
  if(!toolbar||!controls||!results){
    queue.innerHTML='<section id="adminToolbar" class="admin-toolbar card" aria-label="Content status summary"></section><div id="adminFilterControls"></div><div id="adminResults" class="admin-results"></div>';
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
    const typeEl=controls.querySelector('#adminTypeFilter');
    if(typeEl)typeEl.onchange=()=>{filterType=typeEl.value;currentPage=1;handleFilterChange(filterType);};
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
        filterType='MICRO-TOPICS';filterReview='ALL';filterHealth='ALL';filterVisibility='VISIBLE';filterUnit='ALL';filterTopic='ALL';searchText='';currentPage=1;
        syncFilterControlValues();
        handleFilterChange(filterType);
      };
    }
  }
  return {toolbar,controls,results};
}
function paginationControls(page,totalPages,totalItems,startIdx,endIdx){
  if(totalPages<=1)return '';
  return '<nav class="admin-pagination card" aria-label="Queue pagination"><span class="admin-pagination-info">Showing <b>'+(startIdx+1).toLocaleString('en-IN')+'–'+endIdx.toLocaleString('en-IN')+'</b> of <b>'+totalItems.toLocaleString('en-IN')+'</b> · Page <b>'+page+'</b> of <b>'+totalPages+'</b></span><div class="admin-pagination-actions"><button class="btn admin-page-prev" type="button" '+(page<=1?'disabled':'')+'>Previous</button><button class="btn admin-page-next" type="button" '+(page>=totalPages?'disabled':'')+'>Next</button></div></nav>';
}
function renderQueue(){
  const shell=ensureQueueShell();
  if(!shell)return;
  const {toolbar,results}=shell;
  const visible=rowsFor('ALL'),need=visible.filter(r=>r.a.status!=='PASS'&&!r.reviewStatus).length,sat=visible.filter(r=>r.reviewStatus==='EXPERT VERIFIED').length,hiddenCount=hiddenForMe.size;
  const microCount=visible.filter(r=>r.x.type==='microtopics').length;
  const questionMetric=questionsPoolLoaded?questions.length.toLocaleString('en-IN'):'—';
  toolbar.innerHTML='<div class="admin-metric"><strong>'+questionMetric+'</strong><span>Questions</span></div><div class="admin-metric"><strong>'+microCount.toLocaleString('en-IN')+'</strong><span>Micro-topics in view</span></div><div class="admin-metric"><strong>'+need.toLocaleString('en-IN')+'</strong><span>Awaiting review</span></div><div class="admin-metric"><strong>'+sat.toLocaleString('en-IN')+'</strong><span>Expert verified</span></div><div class="admin-metric"><strong>'+hiddenCount.toLocaleString('en-IN')+'</strong><span>Hidden from my list</span></div>';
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
  results.querySelectorAll('.admin-edit').forEach(b=>b.onclick=()=>{const editor=b.closest('.admin-item')?.querySelector('.admin-editor');if(editor){editor.hidden=!editor.hidden;if(!editor.hidden)editor.scrollIntoView({behavior:'smooth',block:'start'})}});
  results.querySelectorAll('.admin-edit-close').forEach(b=>b.onclick=()=>{const editor=b.closest('.admin-editor');if(editor)editor.hidden=true});
  results.querySelectorAll('.admin-save-content').forEach(b=>b.onclick=async()=>{const editor=b.closest('.admin-item')?.querySelector('.admin-editor');if(!editor)return;const statusEl=editor.querySelector('.admin-editor-status');b.disabled=true;b.textContent='SAVING…';if(statusEl)statusEl.textContent='Creating review PR…';try{const pr=await saveContent(editor.dataset.editorType,editor.dataset.editorId,editor);if(statusEl)statusEl.textContent='Review PR opened: '+(pr?.url||'open Pull Requests tab');b.disabled=false;b.textContent='OPEN REVIEW PR';}catch(e){if(statusEl)statusEl.textContent='Could not save content: '+e.message;alert('Could not save content: '+e.message);b.disabled=false;b.textContent='OPEN REVIEW PR'}});
  mountLearnerPreviews();
  if(!companionMicroPoolsLoaded&&pageItems.some(r=>r.x.type==='microtopics')){
    const seq=queueRenderSeq;
    ensureCompanionMicroPools().then(()=>{
      if(seq!==queueRenderSeq)return;
      rebuildIndexes();
      renderQueue();
    }).catch(()=>{});
  }
}
async function changeReview(type,id,value){
  verificationState=normalizeVerificationState(verificationState);
  verificationState.items[type]=verificationState.items[type]||{};
  if(value==='SATISFACTORY'||value==='EXPERT VERIFIED')verificationState.items[type][String(id)]='EXPERT VERIFIED';
  else if(value==='NOT_SATISFACTORY'||value==='NEEDS_REVISION')verificationState.items[type][String(id)]='NEEDS_REVISION';
  else delete verificationState.items[type][String(id)];
  verificationState.updated_at=new Date().toISOString();
  try{
    await window.NETPSY_AUTH.githubWrite('write_file',{path:'data/verification-state.json',content:JSON.stringify(verificationState,null,2)+'\n',message:'Admin: '+(value?'set '+value.toLowerCase().replace(/_/g,' '):'clear verification')+' '+type+' '+id});
    await loadAuditState();renderQueue();
  }catch(e){alert('Could not save the verification status: '+e.message)}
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
  poolPromiseCache.clear();
  microCoreLoaded=false;companionMicroPoolsLoaded=false;questionsPoolLoaded=false;
  const tasks=[loadJSON(SYLLABUS_PATH,{force:true})];
  if(filterNeedsMicros(filterType))tasks.push(ensureMicroCorePool({force:true}),ensureCompanionMicroPools({force:true}));
  if(filterNeedsQuestions(filterType))tasks.push(ensureQuestionsPool({force:true}));
  const [syllabus]=await Promise.all(tasks);
  publishSharedSyllabus(syllabus);
  data=buildAdminData(syllabus,microPool);
  rebuildIndexes();
  renderQueue();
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
function renderHealthCards(){
  const container=root.querySelector('#adminHealth');
  if(!container)return;
  container.innerHTML=
    '<section class="card admin-health-card"><div class="admin-health-copy"><div class="eyebrow">STATIC CONTENT SOURCE</div><strong class="admin-health-state is-ok"><span class="admin-dot is-ok"></span>CANONICAL STATIC POOLS</strong><p>Audit reads published static JSON pools directly; Supabase is not a content source.</p></div></section>'+
    bridgeStatusCard()+
    '<section class="card admin-health-card"><div class="admin-health-copy"><div class="eyebrow">WEBSITE STATUS</div><strong class="admin-health-state '+(siteRunning?'is-ok':'is-warn')+'"><span class="admin-dot '+(siteRunning?'is-ok':'is-warn')+'"></span>'+(siteRunning?'RUNNING':'CHECK FAILED')+'</strong><p>Core pages, runtime, stylesheet, and static content pools '+(siteRunning?'are responding.':'did not all respond.')+'</p></div></section>';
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
function websiteStatusCard(running){
  const status=running===null?'CHECKING…':running?'RUNNING':'CHECK FAILED';
  const message=running===null?'Checking core pages, runtime and stylesheet…':'Core pages, runtime, stylesheet and published content pools '+(running?'are responding.':'did not all respond.');
  const cls=running===false?'card admin-health admin-health-warning':'card admin-health';
  return '<section class="'+cls+'" id="websiteStatusCard"><div><div class="eyebrow">WEBSITE STATUS</div><strong>'+status+'</strong><p>'+message+'</p></div></section>';
}
let dashboardRunId=0;
async function dashboard(){
  const runId=++dashboardRunId;
  clearTimeout(searchDebounceTimer);searchDebounceTimer=null;
  if(previewObserver){previewObserver.disconnect();previewObserver=null;}
  root.innerHTML='<section class="admin-hero"><div class="eyebrow">CONTENT MANAGEMENT</div><h1>Content Audit</h1><p>Each item opens in its real learner-facing view. Edit the canonical content, prepare a ChatGPT content packet, hide it temporarily, or record your expert review without leaving this page.</p></section><div id="contentTaskBox">'+instructionCard()+'</div><div id="adminQueue" class="admin-queue"><div class="card">Loading content…</div></div>';
  try{
    const bootstrapTasks=[loadJSON(SYLLABUS_PATH),loadAuditState(),loadInstructions()];
    if(filterNeedsMicros(filterType))bootstrapTasks.push(ensureMicroCorePool());
    if(filterNeedsQuestions(filterType))bootstrapTasks.push(ensureQuestionsPool());
    const [syllabus]=await Promise.all(bootstrapTasks);
    data=buildAdminData(syllabus,microPool);
    publishSharedSyllabus(syllabus);
    rebuildIndexes();
    root.querySelector('#adminQueue').insertAdjacentHTML('afterbegin','<section class="card admin-health"><div><div class="eyebrow">STATIC CONTENT SOURCE</div><strong>CANONICAL STATIC POOLS</strong><p>Owner audit reads the published static content pools directly. Supabase is not an audit source.</p></div></section>'+bridgeStatusCard()+websiteStatusCard(null));
    const saveEnrichment=root.querySelector('#saveEnrichment');
    if(saveEnrichment)saveEnrichment.onclick=saveInstructions;
    const generationMode=root.querySelector('#generationMode');if(generationMode)generationMode.onchange=populateGenerationTargets;
    populateGenerationTargets();
    bindRetryBridge();
    renderQueue();
    checkSite(true).then(running=>{
      if(runId!==dashboardRunId)return;
      const card=root.querySelector('#websiteStatusCard');
      if(card)card.outerHTML=websiteStatusCard(running);
    });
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
