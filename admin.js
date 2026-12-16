(function(){
'use strict';
const OWNER='ankitvrsharma',REPO='ankitvrsharma/NET-Psychology',BRANCH='main',CONTENT_BRANCH_PREFIX='admin-content/';
const VERIFICATION_BUCKETS=['microtopics','deepDive','activeRecall','revision','practice','questions','quickCards'];
const root=document.querySelector('#adminApp'),esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
let verificationState={schema_version:3,items:{microtopics:{},deepDive:{},activeRecall:{},revision:{},practice:{},questions:{},quickCards:{}},updated_at:''};
let instructions={schema_version:1,enabled:true,default_instruction:'',user_instruction:'',target_microtopics:[],updated_at:'',updated_by:''};
let data=null,microPool={},deepPool={},recallPool={},revisionPool={},practicePool={},questionStore=null,questions=[];
let filterUnit='ALL',filterTopic='ALL',searchText='',filterType='ALL',filterReview='ALL',filterHealth='ALL',filterVisibility='VISIBLE';
let activeTab='library',displayLimit=40,siteRunning=true,packetBoxOpen=false;
let feedbackRows=[],feedbackFilter='open',feedbackError='',feedbackLoaded=false,openFeedbackCount=0;
let lastOpenedPr=null;
const ADMIN_HIDDEN_KEY='netPsychAdminHiddenContent:v1';
let hiddenForMe=new Set();
try{hiddenForMe=new Set(JSON.parse(localStorage.getItem(ADMIN_HIDDEN_KEY)||'[]'))}catch(e){}
const adminHiddenKey=(type,id)=>type+'::'+String(id);
const isHiddenForMe=(type,id)=>hiddenForMe.has(adminHiddenKey(type,id));
const saveHiddenForMe=()=>localStorage.setItem(ADMIN_HIDDEN_KEY,JSON.stringify(Array.from(hiddenForMe)));
const loadJSON=async(path)=>{const r=await fetch('./'+path+'?v=20261006-audit-static-pools',{cache:'no-store'});if(!r.ok)throw new Error(path+' '+r.status);return r.json()};
function normalizeVerificationState(raw){
  const items={};
  for(const bucket of VERIFICATION_BUCKETS){
    items[bucket]=(raw?.items&&typeof raw.items[bucket]==='object'&&raw.items[bucket])?{...raw.items[bucket]}:{};
  }
  return {schema_version:3,items,updated_at:String(raw?.updated_at||'')};
}
const review=(type,id)=>String(verificationState?.items?.[type]?.[String(id)]||'');
const ownerReview=(type,id)=>review(type,id)==='EXPERT VERIFIED'?'EXPERT VERIFIED':'';
const aiReview=(type,id)=>['AI REVIEWED','EXPERT VERIFIED'].includes(review(type,id));
const hasContent=m=>{const values=[m.expert_explanation,m.detailed_explanation,m.deep_learning,m.deep,m.content_notes,m.study_notes,m.application_question,m.recall_cue,m.memory_hook,m.exam_takeaway];const text=values.map(v=>Array.isArray(v)?v.map(x=>typeof x==='object'&&x?JSON.stringify(x):String(x||'')).join(' '):v&&typeof v==='object'?JSON.stringify(v):String(v||'')).join(' ').replace(/\s+/g,' ').trim();return text.length>=80};
function packageHealth(id){
  const item=microInStore(id)||{},deep=deepPool?.[String(id)]||{},recall=recallPool?.[String(id)]||{},revision=revisionPool?.[String(id)]||{},practice=practicePool?.[String(id)]||{};
  const practiceItems=Array.isArray(practice.questions)?practice.questions:[];
  const checks={
    microtopic:String(item.expert_explanation||item.content_notes||'').trim().length>=80,
    deepDive:String(deep.detailed_explanation||deep.deep_learning||deep.deep||'').trim().length>=80,
    activeRecall:Array.isArray(recall.prompts)&&recall.prompts.length>0,
    revision:['recall_before_review','self_check','weak_point_prompt','rating_instruction'].every(k=>String(revision[k]||'').trim()),
    practice:Array.isArray(practiceItems)&&practiceItems.length>0&&practiceItems.every(q=>q&&String(q.question||'').trim()&&Array.isArray(q.options)&&q.options.length>=2&&String(q.correct_answer||'').trim()&&String(q.explanation||'').trim())
  };
  const labels={microtopic:'Micro-topic',deepDive:'Deep Dive',activeRecall:'Active Recall',revision:'Revision',practice:'Practice'};
  const missing=Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>labels[key]);
  const score=Math.round(Object.values(checks).filter(Boolean).length/5*100);
  return {status:missing.length?'FAIL':'PASS',score,issues:missing.length?['Missing or incomplete: '+missing.join(', ')]:[],checks};
}
function questionHealth(q){
  const ok=Boolean(q&&String(q.question||q.q||'').trim()&&Array.isArray(q.options||q.o)&&(q.options||q.o).length===4&&Number.isInteger(q.answer)&&q.answer>=0&&q.answer<4&&String(q.explanation||'').trim());
  return {status:ok?'PASS':'FAIL',score:ok?100:0,issues:ok?[]:['Question fields are incomplete or invalid.']};
}

async function loadAuditState(){const r=await fetch('./data/verification-state.json?v=20261006-verification',{cache:'no-store'});if(r.ok)verificationState=normalizeVerificationState(await r.json());else verificationState=normalizeVerificationState(verificationState);}
function packageText(value){if(Array.isArray(value))return value.map(packageText).join('\n');if(value&&typeof value==='object')return Object.entries(value).map(([k,v])=>k+': '+packageText(v)).join('\n');return String(value??'');}
async function loadInstructions(){const r=await fetch('./data/content-enrichment-instructions.json?v=20261006-enrichment',{cache:'no-store'});if(r.ok)instructions=await r.json();if(!Array.isArray(instructions.target_microtopics))instructions.target_microtopics=[]}
function instructionCard(){return `<section class="card admin-instructions"><div class="eyebrow">CONTENT GENERATION</div><h2>Prepare a source-grounded ChatGPT task</h2><p>Choose the content operation. Every packet applies the full standing instructions and uses only source files already present in this repository. ChatGPT runs manually in any conversation; no model API key is needed.</p><div class="admin-learning-contract"><b>Learning contract:</b> Micro-topic → Deep Dive → Active Recall → Revision → Practice. Authentic PYQs remain distinct and are never rewritten as practice questions.</div><label class="admin-field"><span>What should be improved in this run?</span><select id="generationMode"><option value="package_rewrite">Rewrite a connected micro-topic learning package</option><option value="unit_rewrite">First-time enrichment / rewrite a whole unit</option><option value="quick_cards_rewrite">Rewrite Quick Learn cards</option><option value="mcq_improvement">Improve MCQ formatting and explanations</option><option value="pyq_improvement">Improve PYQ formatting and explanations</option></select></label><label class="admin-field" id="unitTargetField"><span>Unit for whole-unit enrichment</span><select id="targetUnit"><option value="">Choose a unit</option></select></label><label class="admin-field"><span id="targetIdsLabel">Optional micro-topic IDs</span><input id="enrichmentTargets" type="text" value="" placeholder="Example: 5-3-2, 5-3-3"></label><label class="admin-field"><span>Task-specific guidance (optional but recommended)</span><textarea id="enrichmentInstruction" rows="5" placeholder="Example: Improve conceptual distinctions and explanation quality using only the repository sources. Preserve expert-verified content and authentic PYQ wording."></textarea></label><div class="admin-generation-actions"><button class="btn primary" id="saveEnrichment">PREPARE CHATGPT PACKET</button></div><p class="admin-help">Whole-unit mode includes every canonical micro-topic in the selected unit. Quick Learn mode rewrites card content while preserving IDs and syllabus mapping. MCQ mode may improve stem/options formatting and explanation; PYQ mode preserves the authentic question, options, answer and year and improves only its explanation/presentation. Returned JSON is validated and proposed for review; nothing publishes directly to main.</p><div id="enrichmentStatus" class="admin-status-note" aria-live="polite"></div></section>`;}
function populateGenerationTargets(){const select=document.querySelector('#targetUnit');if(!select||!data?.units)return;const previous=select.value;select.innerHTML='<option value="">Choose a unit</option>'+(data.units||[]).map(u=>'<option value="'+esc(u.id)+'">'+esc('Unit '+u.id+' · '+u.title)+'</option>').join('');if(previous)select.value=previous;const mode=document.querySelector('#generationMode')?.value||'package_rewrite';const field=document.querySelector('#unitTargetField');if(field)field.hidden=false;const unitLabel=field?.querySelector('span');if(unitLabel)unitLabel.textContent=mode==='unit_rewrite'?'Unit for whole-unit enrichment':'Optional unit scope';const label=document.querySelector('#targetIdsLabel');const input=document.querySelector('#enrichmentTargets');if(label&&input){const cfg={package_rewrite:['Optional micro-topic IDs','Example: 5-3-2, 5-3-3'],unit_rewrite:['Micro-topic IDs (optional; leave blank for entire unit)','Blank means all micro-topics in the selected unit'],quick_cards_rewrite:['Optional Quick Learn card IDs','Blank means all eligible cards in the selected unit or repository'],mcq_improvement:['Optional MCQ IDs','Blank means eligible MCQs from repository question pool'],pyq_improvement:['Optional PYQ IDs','Blank means eligible authentic PYQs from repository question pool']};const v=cfg[mode]||cfg.package_rewrite;label.textContent=v[0];input.placeholder=v[1];}}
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
    target_microtopics:mode==='package_rewrite'||mode==='unit_rewrite'?targets:[],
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
function titleFor(type,id){if(type==='microtopics'||['deepDive','activeRecall','revision','practice'].includes(type)){const [u,t,m]=String(id).split('-').map(Number),unit=data?.units?.find(x=>x.id===u),topic=unit?.topics?.find(x=>x.id===t),micro=topic?.microtopics?.find(x=>x.id===m);return micro?'Unit '+u+' · '+unit.title+' · '+micro.title:id}const q=questions.find(x=>String(x.id)===String(id));return q?.question||q?.q||id}
function learnerHref(type,id){const parts=String(id).split('-');if(type==='microtopics'||['deepDive','activeRecall','revision','practice'].includes(type))return 'microtopic.html?unit='+encodeURIComponent(parts[0])+'&topic='+encodeURIComponent(parts[1])+'&micro='+encodeURIComponent(parts[2])+'&preview=1';return 'practice-session.html?previewQuestion='+encodeURIComponent(id)}
function questionInStore(id){if(Array.isArray(questionStore))return questionStore.find(q=>String(q?.id)===String(id))||null;for(const value of Object.values(questionStore||{})){if(Array.isArray(value)){const q=value.find(x=>String(x?.id)===String(id));if(q)return q;}}return null}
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
function statusBadgeHTML(status){
  if(status==='EXPERT VERIFIED')return '<span class="admin-pill is-verified">EXPERT VERIFIED</span>';
  if(status==='NEEDS_REVISION')return '<span class="admin-pill is-revision">NEEDS REVISION</span>';
  if(status==='AI REVIEWED')return '<span class="admin-pill is-ai">AI REVIEWED</span>';
  return '<span class="admin-pill is-unverified">UNVERIFIED</span>';
}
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
function rowsFor(){
  const audit=x=>x.type==='microtopics'?packageHealth(x.id):questionHealth(questionInStore(x.id));
  const micros=(data?.units||[]).flatMap(u=>(u.topics||[]).flatMap(t=>(t.microtopics||[]).map(m=>({type:'microtopics',id:String(u.id)+'-'+String(t.id)+'-'+String(m.id)}))));
  const qs=questions.map(q=>({type:'questions',id:String(q.id)}));
  const rows=[...micros,...qs].map(x=>{const a=audit(x),reviewStatus=review(x.type,x.id),meta=rowMeta(x);return{x,a,reviewStatus,unitId:meta.unitId,topicId:meta.topicId}});
  return rows.filter(r=>{
    const h=isHiddenForMe(r.x.type,r.x.id),a=r.a,rv=r.reviewStatus,q=questionInStore(r.x.id),qtype=String(q?.type||'').toLowerCase();
    if(filterVisibility==='REMOVED FROM MY LIST'?!h:h)return false;
    if(filterUnit!=='ALL'&&(r.unitId==null||String(r.unitId)!==String(filterUnit)))return false;
    if(filterTopic!=='ALL'&&(r.topicId==null||String(r.topicId)!==String(filterTopic)))return false;
    if(searchText){const haystack=[r.x.id,titleFor(r.x.type,r.x.id),q?.question,q?.q].join(' ').toLowerCase();if(!haystack.includes(searchText.toLowerCase().trim()))return false;}
    if(filterType==='MICRO-TOPICS'&&r.x.type!=='microtopics')return false;
    if(filterType==='QUESTIONS'&&r.x.type!=='questions')return false;
    if(filterType==='PYQ'&&(r.x.type!=='questions'||!qtype.includes('pyq')))return false;
    if(filterType==='MCQ'&&(r.x.type!=='questions'||qtype.includes('pyq')))return false;
    if(filterReview==='NEED REVIEW'&&(a.status==='PASS'||rv))return false;
    if(filterReview==='NOT YET REVIEWED'&&rv)return false;
    if(filterReview==='NEEDS_REVISION'&&rv!=='NEEDS_REVISION')return false;
    if(filterReview==='AI REVIEWED'&&!aiReview(r.x.type,String(r.x.id)))return false;
    if(filterReview==='EXPERT VERIFIED'&&rv!=='EXPERT VERIFIED')return false;
    if(filterHealth==='CONTENT PASS'&&a.status!=='PASS')return false;
    if(filterHealth==='CONTENT FAIL'&&a.status!=='FAIL')return false;
    if(filterHealth==='MISSING CONTENT'&&(r.x.type!=='microtopics'||hasContent(microInStore(r.x.id)||{})))return false;
    if(filterHealth==='CONTENT READY'&&(r.x.type!=='microtopics'||!hasContent(microInStore(r.x.id)||{})))return false;
    return true;
  }).sort((a,b)=>a.a.score-b.a.score);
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
function prBannerHTML(){
  if(!lastOpenedPr)return '';
  const label=lastOpenedPr.number?'PR #'+lastOpenedPr.number:'Open Pull Request';
  return '<section class="card admin-pr-banner" role="status"><div><span class="eyebrow">REVIEW PULL REQUEST CREATED</span><p>Branch <code>'+esc(lastOpenedPr.branch)+'</code> opened for review. CI will run <code>scripts/validate_content.py</code> before merge.</p></div><a class="btn primary" target="_blank" rel="noopener" href="'+esc(lastOpenedPr.url)+'">VIEW '+esc(label)+' ↗</a></section>';
}
function renderWorkspaceBar(){
  const bar=root.querySelector('#adminWorkspaceBar');
  if(!bar)return;
  const totalItems=(data?.units||[]).reduce((sum,u)=>sum+(u.topics||[]).reduce((s,t)=>s+(t.microtopics||[]).length,0),0)+questions.length;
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
function renderQueue(){
  const queue=root.querySelector('#adminQueue');
  if(!queue)return;
  const visible=rowsFor();
  const need=visible.filter(r=>r.a.status!=='PASS'&&!r.reviewStatus).length;
  const sat=visible.filter(r=>r.reviewStatus==='EXPERT VERIFIED').length;
  const rev=visible.filter(r=>r.reviewStatus==='NEEDS_REVISION').length;
  const shown=visible.slice(0,displayLimit);
  queue.innerHTML=prBannerHTML()+
    '<section class="admin-toolbar card" aria-label="Content status summary">'+
      '<div class="admin-metric"><strong>'+questions.length.toLocaleString('en-IN')+'</strong><span>Questions</span></div>'+
      '<div class="admin-metric"><strong>'+visible.filter(r=>r.x.type==='microtopics').length.toLocaleString('en-IN')+'</strong><span>Micro-topics in view</span></div>'+
      '<div class="admin-metric"><strong>'+need.toLocaleString('en-IN')+'</strong><span>Awaiting review</span></div>'+
      '<div class="admin-metric"><strong>'+sat.toLocaleString('en-IN')+'</strong><span>Expert verified</span></div>'+
      '<div class="admin-metric"><strong>'+rev.toLocaleString('en-IN')+'</strong><span>Needs revision</span></div>'+
    '</section>'+
    filterControls()+
    '<p class="admin-result-count" aria-live="polite">Showing <b>'+shown.length+'</b> of <b>'+visible.length+'</b> matching items</p>'+
    (shown.length?shown.map(r=>makeItem(r.x.type,r.x.id,r.a)).join(''):'<section class="card admin-empty"><h2>No matching content</h2><p>Try adjusting your search or clearing one or more filters.</p></section>')+
    (visible.length>shown.length?'<div class="admin-load-more"><button class="btn" id="adminLoadMore" type="button">SHOW MORE ('+(visible.length-shown.length)+' REMAINING)</button></div>':'');
  const search=queue.querySelector('#adminSearch');
  if(search){search.oninput=()=>{const pos=search.selectionStart;searchText=search.value;displayLimit=40;renderQueue();const next=queue.querySelector('#adminSearch');next?.focus();next?.setSelectionRange(pos,pos)}}
  const bind=(id,fn)=>{const el=queue.querySelector('#'+id);if(el)el.onchange=()=>{fn(el.value);displayLimit=40;renderQueue()}};
  bind('adminTypeFilter',v=>filterType=v);bind('adminReviewFilter',v=>filterReview=v);bind('adminHealthFilter',v=>filterHealth=v);bind('adminVisibilityFilter',v=>filterVisibility=v);
  const reset=queue.querySelector('#resetAdminFilters');
  if(reset)reset.onclick=()=>{filterType='ALL';filterReview='ALL';filterHealth='ALL';filterVisibility='VISIBLE';filterUnit='ALL';filterTopic='ALL';searchText='';displayLimit=40;renderQueue()};
  bind('adminUnitFilter',v=>{filterUnit=v;filterTopic='ALL'});bind('adminTopicFilter',v=>filterTopic=v);
  const loadMore=queue.querySelector('#adminLoadMore');
  if(loadMore)loadMore.onclick=()=>{displayLimit+=40;renderQueue()};
  queue.querySelectorAll('.admin-review').forEach(b=>b.onclick=()=>changeReview(b.dataset.type,b.dataset.id,b.dataset.review));
  queue.querySelectorAll('.admin-component-review').forEach(b=>b.onclick=()=>changeReview(b.dataset.componentReview,b.dataset.id,b.dataset.reviewValue));
  queue.querySelectorAll('.admin-clear').forEach(b=>b.onclick=()=>changeReview(b.dataset.type,b.dataset.id,''));
  queue.querySelectorAll('.admin-hide,.admin-show').forEach(b=>b.onclick=()=>toggleVisibility(b.dataset.type,b.dataset.id));
  queue.querySelectorAll('.admin-edit').forEach(b=>b.onclick=()=>{const editor=b.closest('.admin-item')?.querySelector('.admin-editor');if(editor){editor.hidden=!editor.hidden;if(!editor.hidden)editor.scrollIntoView({behavior:'smooth',block:'start'})}});
  queue.querySelectorAll('.admin-edit-close').forEach(b=>b.onclick=()=>{const editor=b.closest('.admin-editor');if(editor)editor.hidden=true});
  queue.querySelectorAll('.admin-save-content').forEach(b=>b.onclick=async()=>{
    const editor=b.closest('.admin-item')?.querySelector('.admin-editor');if(!editor)return;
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
    searchText=b.dataset.id||'';activeTab='library';displayLimit=40;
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
async function checkSite(){const checks=await Promise.all(['./index.html','./app/runtime.js','./style.css','./data/syllabus-index.json','./content/microtopics/micro_topics.json','./content/deep-dive/deep_dive.json','./content/active-recall/active_recall.json','./content/revision/revision_guidance.json','./content/practice/practice_mcqs.json','./content/questions/questions.json'].map(async path=>{try{const r=await fetch(path+'?health='+Date.now(),{cache:'no-store'});return r.ok}catch{return false}}));return checks.every(Boolean)}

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
async function dashboard(){
  root.innerHTML='<section class="admin-hero"><div class="eyebrow">CONTENT MANAGEMENT</div><h1>Content Audit</h1><p>Source-backed editorial review, semantic health checks, and PR-gated edits for canonical UGC NET Psychology content.</p></section><section id="adminHealth" class="admin-health-strip" aria-label="System health"></section><section id="adminWorkspaceBar" class="admin-workspace-bar"></section><div id="contentTaskBox" hidden>'+instructionCard()+'</div><div id="adminQueue" class="admin-queue"><div class="card">Loading content…</div></div><div id="adminFeedback" class="admin-feedback-view" hidden></div>';
  try{
    const [syllabus,micro,deep,recall,revision,practice,qpool]=await Promise.all([loadJSON('data/syllabus-index.json'),loadJSON('content/microtopics/micro_topics.json'),loadJSON('content/deep-dive/deep_dive.json'),loadJSON('content/active-recall/active_recall.json'),loadJSON('content/revision/revision_guidance.json'),loadJSON('content/practice/practice_mcqs.json'),loadJSON('content/questions/questions.json'),loadAuditState(),loadInstructions()]);
    microPool=micro||{};deepPool=deep||{};recallPool=recall||{};revisionPool=revision||{};practicePool=practice||{};questionStore=qpool;data=buildAdminData(syllabus,microPool);
    questions=Array.isArray(qpool)?qpool:[...(Array.isArray(qpool?.pyq)?qpool.pyq:[]),...(Array.isArray(qpool?.practice)?qpool.practice:[])];
    siteRunning=await checkSite();
    renderHealthCards();
    renderWorkspaceBar();
    const saveEnrichment=root.querySelector('#saveEnrichment');
    if(saveEnrichment)saveEnrichment.onclick=saveInstructions;
    const generationMode=root.querySelector('#generationMode');if(generationMode)generationMode.onchange=populateGenerationTargets;
    populateGenerationTargets();
    renderActiveWorkspace();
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
