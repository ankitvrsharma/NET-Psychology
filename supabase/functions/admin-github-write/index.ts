import { withSupabase } from 'npm:@supabase/server@^1'

const OWNER = 'ankitvrsharma'
const REPO = 'ankitvrsharma/NET-Psychology'
const GITHUB_API = 'https://api.github.com'
const BRIDGE_VERSION = 'admin-profile-v3-targeted-patch'
const PROFILE_TIMEOUT_MS = 4000
const GITHUB_TIMEOUT_MS = 5000
const GITHUB_WRITE_TIMEOUT_MS = 20000
const MICROTOPIC_EDITABLE_FIELDS = new Set([
  'expert_explanation',
  'content_notes',
  'detailed_explanation',
  'deep_learning',
  'deep'
])
const ALLOWED_FILES = new Set([
  'data/verification-state.json',
  'data/content-enrichment-instructions.json',
  'data/content-approval-queue.json',
  'data/content-generation-request.json'
])
const EDIT_BRANCH_PREFIX = 'admin-structure/'
const SITE_EDIT_BRANCH_PREFIX = 'admin-site/'
const CONTENT_EDIT_BRANCH_PREFIX = 'admin-content/'
const CONTENT_EDIT_FILES = new Set([
  'content/microtopics/micro_topics.json',
  'content/questions/questions.json'
])
const SITE_CONFIG_FILE = 'data/site-studio.json'
const ALLOWED_WORKFLOW = 'publish-approved-content.yml'
const ALLOWED_ORIGINS = new Set([
  'https://ankitvrsharma.github.io',
  'http://localhost:3000'
])

function corsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : 'https://ankitvrsharma.github.io',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin'
  }
}

const json = (body: unknown, status = 200, req?: Request) =>
  Response.json(body, { status, headers: corsHeaders(req || new Request('https://localhost')) })

async function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: number | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms)
      })
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

async function github(path: string, options: RequestInit = {}, timeoutMs = GITHUB_TIMEOUT_MS) {
  const token = Deno.env.get('GITHUB_ADMIN_TOKEN')
  if (!token) throw new Error('GITHUB_ADMIN_TOKEN is not configured in Supabase Edge Function secrets.')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response
  try {
    response = await fetch(GITHUB_API + path, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: 'Bearer ' + token,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.headers || {})
      }
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('GitHub request timed out: ' + path)
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }

  const text = await response.text()
  const acceptHeader = String((options.headers as Record<string, string> | undefined)?.Accept || '')
  let data: any = null
  if (acceptHeader.includes('application/vnd.github.raw+json')) {
    if (!response.ok) {
      try { data = text ? JSON.parse(text) : null } catch { data = text }
    } else {
      data = text
    }
  } else {
    try { data = text ? JSON.parse(text) : null } catch { data = text }
  }
  if (!response.ok) {
    const message = (data && typeof data === 'object' ? data.message : null) || ('GitHub API ' + response.status)
    const err = new Error(message) as Error & { status?: number }
    err.status = response.status
    throw err
  }
  return data
}

function encodeBase64(value: string) {
  const bytes = new TextEncoder().encode(value)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)))
  }
  return btoa(binary)
}

async function writeFile(path: string, content: string, message: string, branch = 'main') {
  const isStructureEdit = branch.startsWith(EDIT_BRANCH_PREFIX) && path === 'data/syllabus-index.json'
  const isSiteStudioEdit = branch.startsWith(SITE_EDIT_BRANCH_PREFIX) && path === SITE_CONFIG_FILE
  const isContentEdit = branch.startsWith(CONTENT_EDIT_BRANCH_PREFIX) && CONTENT_EDIT_FILES.has(path)
  const isExistingAdminWrite = branch === 'main' && ALLOWED_FILES.has(path)
  if (!isStructureEdit && !isSiteStudioEdit && !isContentEdit && !isExistingAdminWrite) throw new Error('This admin bridge cannot write that repository path or branch.')
  const file = await github('/repos/' + REPO + '/contents/' + path + '?ref=' + encodeURIComponent(branch))
  return github('/repos/' + REPO + '/contents/' + path, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: encodeBase64(content), sha: file.sha, branch })
  }, GITHUB_WRITE_TIMEOUT_MS)
}

async function readLargeFileWithSha(path: string, branch: string): Promise<{ sha: string; text: string }> {
  const slashIdx = path.lastIndexOf('/')
  const parentDir = slashIdx >= 0 ? path.slice(0, slashIdx) : ''
  const fileName = slashIdx >= 0 ? path.slice(slashIdx + 1) : path
  const dirEntries = await github('/repos/' + REPO + '/contents/' + parentDir + '?ref=' + encodeURIComponent(branch))
  if (!Array.isArray(dirEntries)) throw new Error('Could not resolve directory listing for ' + path)
  const entry = dirEntries.find((item: any) => item && (item.path === path || item.name === fileName))
  if (!entry?.sha) throw new Error('Target file not found on branch: ' + path)

  let text: string
  try {
    text = await github('/repos/' + REPO + '/contents/' + path + '?ref=' + encodeURIComponent(branch), {
      headers: { Accept: 'application/vnd.github.raw+json' }
    }, GITHUB_WRITE_TIMEOUT_MS)
  } catch {
    text = await github('/repos/' + REPO + '/git/blobs/' + encodeURIComponent(entry.sha), {
      headers: { Accept: 'application/vnd.github.raw+json' }
    }, GITHUB_WRITE_TIMEOUT_MS)
  }
  return { sha: String(entry.sha), text: String(text) }
}

function applyContentPatch(path: string, parsed: any, itemId: string, fields: Record<string, unknown>) {
  if (path === 'content/microtopics/micro_topics.json') {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid micro-topic pool format.')
    }
    const item = parsed[itemId]
    if (!item || typeof item !== 'object') {
      throw new Error('Micro-topic not found: ' + itemId)
    }
    let updatedCount = 0
    for (const [key, value] of Object.entries(fields)) {
      if (!MICROTOPIC_EDITABLE_FIELDS.has(key)) continue
      item[key] = String(value ?? '').trim()
      updatedCount++
    }
    if (!updatedCount) throw new Error('No valid editable micro-topic fields provided.')
    if (!String(item.expert_explanation || item.content_notes || '').trim()) {
      throw new Error('Core explanation cannot be empty.')
    }
    return parsed
  }

  if (path === 'content/questions/questions.json') {
    let target: any = null
    if (Array.isArray(parsed)) {
      target = parsed.find((q: any) => String(q?.id) === itemId) || null
    } else if (parsed && typeof parsed === 'object') {
      for (const value of Object.values(parsed)) {
        if (!Array.isArray(value)) continue
        const found = value.find((q: any) => String(q?.id) === itemId)
        if (found) { target = found; break }
      }
    }
    if (!target) throw new Error('Question not found: ' + itemId)

    if (Object.prototype.hasOwnProperty.call(fields, 'question')) {
      const stem = String(fields.question ?? '').trim()
      if (!stem) throw new Error('Question cannot be empty.')
      if (Object.prototype.hasOwnProperty.call(target, 'question') || !Object.prototype.hasOwnProperty.call(target, 'q')) {
        target.question = stem
      } else {
        target.q = stem
      }
    }
    if (Object.prototype.hasOwnProperty.call(fields, 'options')) {
      if (!Array.isArray(fields.options) || fields.options.length < 2) {
        throw new Error('Question options must be a non-empty array.')
      }
      const cleaned = fields.options.map((v: unknown) => String(v ?? '').trim())
      if (Array.isArray(target.options) || !Array.isArray(target.o)) {
        target.options = cleaned
      } else {
        target.o = cleaned
      }
    }
    if (Object.prototype.hasOwnProperty.call(fields, 'answer')) {
      const answerNum = Number(fields.answer)
      const opts = Array.isArray(target.options) ? target.options : (Array.isArray(target.o) ? target.o : [])
      if (!Number.isInteger(answerNum) || answerNum < 0 || (opts.length && answerNum >= opts.length)) {
        throw new Error('Invalid question answer index.')
      }
      target.answer = answerNum
    }
    if (Object.prototype.hasOwnProperty.call(fields, 'explanation')) {
      const explanation = String(fields.explanation ?? '').trim()
      if (!explanation) throw new Error('Explanation cannot be empty.')
      target.explanation = explanation
    }
    if (!String(target.question || target.q || '').trim()) throw new Error('Question cannot be empty.')
    if (!String(target.explanation || '').trim()) throw new Error('Explanation cannot be empty.')
    return parsed
  }

  throw new Error('Unsupported patch target path: ' + path)
}

async function patchContentItem(
  path: string,
  branch: string,
  itemId: string,
  fields: Record<string, unknown>,
  message: string
) {
  if (!branch.startsWith(CONTENT_EDIT_BRANCH_PREFIX) || !CONTENT_EDIT_FILES.has(path)) {
    throw new Error('This admin bridge cannot patch that repository path or branch.')
  }
  if (!itemId.trim()) throw new Error('Missing item_id for patch_content_item.')
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new Error('Missing fields object for patch_content_item.')
  }

  const { sha, text } = await readLargeFileWithSha(path, branch)
  const parsed = JSON.parse(text)
  applyContentPatch(path, parsed, itemId, fields)
  const updatedContent = JSON.stringify(parsed, null, 2) + '\n'

  return github('/repos/' + REPO + '/contents/' + path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: message || ('Admin: patch ' + itemId),
      content: encodeBase64(updatedContent),
      sha,
      branch
    })
  }, GITHUB_WRITE_TIMEOUT_MS)
}

const authenticatedFetch = withSupabase({ auth: 'user' }, async (req, ctx) => {
  if (req.method !== 'POST') return json({ error: 'POST required' }, 405, req)

  let profileResult: { data: { role?: string } | null; error: unknown }
  try {
    profileResult = await withTimeout(
      ctx.supabase
        .from('profiles')
        .select('role')
        .eq('id', ctx.userClaims.id)
        .maybeSingle(),
      PROFILE_TIMEOUT_MS,
      'Admin profile lookup timed out.'
    )
  } catch (error) {
    return json({
      error: error instanceof Error ? error.message : 'Admin profile lookup failed.',
      bridge_version: BRIDGE_VERSION,
      stage: 'profile_lookup'
    }, 502, req)
  }

  if (profileResult.error) {
    const profileError = profileResult.error as {
      code?: string
      message?: string
      details?: string
      hint?: string
    }
    return json({
      error: 'Admin profile lookup failed.',
      code: profileError?.code || null,
      details: profileError?.details || null,
      hint: profileError?.hint || null,
      message: profileError?.message || null,
      bridge_version: BRIDGE_VERSION,
      stage: 'profile_lookup'
    }, 502, req)
  }

  const profile = profileResult.data
  if (!profile) {
    return json({
      error: 'Admin profile not found.',
      bridge_version: BRIDGE_VERSION,
      stage: 'profile_authorization'
    }, 403, req)
  }

  if (profile.role !== 'admin') {
    return json({
      error: 'Admin role required.',
      bridge_version: BRIDGE_VERSION,
      stage: 'profile_authorization'
    }, 403, req)
  }

  try {
    const body = await req.json()
    const action = String(body?.action || '')

    if (action === 'health') {
      const me = await github('/user')
      if (me?.login !== OWNER) {
        return json({
          ok: false,
          message: 'Configured GitHub credential is not the site owner.',
          bridge_version: BRIDGE_VERSION,
          stage: 'github_identity'
        }, 403, req)
      }
      await github('/repos/' + REPO)
      return json({
        ok: true,
        login: me.login,
        repository: REPO,
        bridge_version: BRIDGE_VERSION,
        stage: 'github_health'
      }, 200, req)
    }

    if (action === 'create_branch') {
      const branch = String(body.branch_name || '')
      const base = String(body.base_ref || 'main')
      if (!/^(admin-structure|admin-site|admin-content)\/[a-z0-9-]+$/.test(branch) || base !== 'main') {
        throw new Error('Only admin-structure/*, admin-site/*, and admin-content/* review branches from main may be created.')
      }
      const ref = await github('/repos/' + REPO + '/git/ref/heads/main')
      await github('/repos/' + REPO + '/git/refs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'refs/heads/' + branch, sha: ref.object.sha })
      })
      return json({ ok: true, branch }, 200, req)
    }

    if (action === 'create_pull_request') {
      const head = String(body.head || '')
      const base = String(body.base || 'main')
      if (!(head.startsWith(EDIT_BRANCH_PREFIX) || head.startsWith(SITE_EDIT_BRANCH_PREFIX) || head.startsWith(CONTENT_EDIT_BRANCH_PREFIX)) || base !== 'main') {
        throw new Error('Only admin-structure/*, admin-site/*, and admin-content/* branches may open a PR against main.')
      }
      const result = await github('/repos/' + REPO + '/pulls', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: String(body.title || 'Review syllabus content edits').slice(0, 200),
          body: String(body.body || 'Review syllabus content edits before merging.').slice(0, 10000),
          head, base, maintainer_can_modify: false
        })
      })
      return json({ ok: true, number: result.number, url: result.html_url }, 200, req)
    }

    if (action === 'write_file') {
      await writeFile(String(body.path || ''), String(body.content || ''), String(body.message || 'Admin content update'), String(body.branch || 'main'))
      return json({ ok: true, bridge_version: BRIDGE_VERSION, stage: 'write_file' }, 200, req)
    }

    if (action === 'patch_content_item') {
      const path = String(body.path || '')
      const branch = String(body.branch || '')
      const itemId = String(body.item_id || '')
      const fields = body.fields && typeof body.fields === 'object' && !Array.isArray(body.fields) ? body.fields : null
      const message = String(body.message || 'Admin content patch')
      if (!fields) throw new Error('Missing fields object for patch_content_item.')
      await patchContentItem(path, branch, itemId, fields, message)
      return json({ ok: true, bridge_version: BRIDGE_VERSION, stage: 'patch_content_item', path, branch, item_id: itemId }, 200, req)
    }

    if (action === 'dispatch_workflow') {
      const workflow = String(body.workflow || '')
      if (workflow !== ALLOWED_WORKFLOW) throw new Error('This admin bridge cannot dispatch that workflow.')
      const ref = String(body.ref || 'main')
      const inputs = body.inputs && typeof body.inputs === 'object' ? body.inputs : {}
      await github('/repos/' + REPO + '/actions/workflows/' + workflow + '/dispatches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref, inputs })
      })
      return json({ ok: true, bridge_version: BRIDGE_VERSION, stage: 'dispatch_workflow' }, 200, req)
    }

    return json({ error: 'Unknown admin action.', bridge_version: BRIDGE_VERSION }, 400, req)
  } catch (error) {
    const status = (error as { status?: number })?.status
    if (status === 409) {
      return json({
        error: 'Conflict (409): the target file changed on the branch before your edit could be saved. Please reload and retry.',
        bridge_version: BRIDGE_VERSION,
        stage: 'github_conflict'
      }, 409, req)
    }
    return json({
      error: error instanceof Error ? error.message : 'Admin GitHub operation failed.',
      bridge_version: BRIDGE_VERSION,
      stage: 'github_operation'
    }, 502, req)
  }
})

export default {
  async fetch(req: Request) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) })
    const response = await authenticatedFetch(req)
    const headers = new Headers(response.headers)
    Object.entries(corsHeaders(req)).forEach(([key, value]) => headers.set(key, value))
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  }
}
