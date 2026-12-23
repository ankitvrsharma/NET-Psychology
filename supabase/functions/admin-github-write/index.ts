import { withSupabase } from 'npm:@supabase/server@^1'

const OWNER = 'ankitvrsharma'
const REPO = 'ankitvrsharma/NET-Psychology'
const GITHUB_API = 'https://api.github.com'
const BRIDGE_VERSION = 'admin-profile-v2-timeout-diagnostics'
const PROFILE_TIMEOUT_MS = 4000
const GITHUB_TIMEOUT_MS = 5000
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
  'content/deep-dive/deep_dive.json',
  'content/active-recall/active_recall.json',
  'content/revision/revision_guidance.json',
  'content/practice/practice_mcqs.json',
  'content/questions/questions.json',
  'content/quick-learn/quick_cards.json'
])
const VERIFICATION_FILE = 'data/verification-state.json'
const VERIFICATION_BUCKETS = new Set([
  'microtopics',
  'deepDive',
  'activeRecall',
  'revision',
  'practice',
  'questions',
  'quickCards'
])
const ALLOWED_VERIFICATION_STATUSES = new Set([
  '',
  'EXPERT VERIFIED',
  'VERIFIED',
  'NEEDS_REVISION',
  'AI REVIEWED'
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

async function github(path: string, options: RequestInit = {}) {
  const token = Deno.env.get('GITHUB_ADMIN_TOKEN')
  if (!token) throw new Error('GITHUB_ADMIN_TOKEN is not configured in Supabase Edge Function secrets.')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), GITHUB_TIMEOUT_MS)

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
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!response.ok) {
    const message = data?.message || ('GitHub API ' + response.status)
    throw new Error(message)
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

function decodeBase64(value: string) {
  const clean = String(value || '').replace(/\s+/g, '')
  const binary = atob(clean)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

function isReadablePath(path: string) {
  return ALLOWED_FILES.has(path) || CONTENT_EDIT_FILES.has(path) || path === 'data/syllabus-index.json' || path === SITE_CONFIG_FILE
}

async function readFile(path: string, branch = 'main') {
  if (!isReadablePath(path)) throw new Error('This admin bridge cannot read that repository path.')
  const validBranch = branch === 'main' || /^(admin-structure|admin-site|admin-content)\/[a-z0-9-]+$/.test(branch)
  if (!validBranch) throw new Error('This admin bridge cannot read from that branch.')
  const file = await github('/repos/' + REPO + '/contents/' + path + '?ref=' + encodeURIComponent(branch))
  return {
    path,
    branch,
    sha: String(file?.sha || ''),
    content: decodeBase64(String(file?.content || ''))
  }
}

function normalizeVerificationState(raw: any) {
  const items: Record<string, Record<string, string>> = {}
  for (const bucket of VERIFICATION_BUCKETS) {
    items[bucket] = raw?.items && typeof raw.items[bucket] === 'object' && raw.items[bucket] ? { ...raw.items[bucket] } : {}
  }
  return { schema_version: 3, items, updated_at: String(raw?.updated_at || '') }
}

async function updateVerification(bucket: string, id: string, status: string, message?: string) {
  if (!VERIFICATION_BUCKETS.has(bucket)) throw new Error('Invalid verification bucket: ' + bucket)
  const cleanId = String(id || '').trim()
  if (!cleanId) throw new Error('Missing verification target ID.')
  const normalizedStatus = status === 'SATISFACTORY' ? 'EXPERT VERIFIED' : status === 'NOT_SATISFACTORY' ? 'NEEDS_REVISION' : String(status || '').trim()
  if (!ALLOWED_VERIFICATION_STATUSES.has(normalizedStatus)) throw new Error('Invalid verification status: ' + normalizedStatus)

  const commitMessage = String(message || ('Admin: ' + (normalizedStatus ? 'set ' + normalizedStatus.toLowerCase().replace(/_/g, ' ') : 'clear verification') + ' ' + bucket + ' ' + cleanId))
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt++) {
    const file = await github('/repos/' + REPO + '/contents/' + VERIFICATION_FILE + '?ref=main')
    let parsed: any = null
    try { parsed = JSON.parse(decodeBase64(String(file?.content || '{}'))) } catch { parsed = {} }
    const nextState = normalizeVerificationState(parsed)
    if (normalizedStatus) nextState.items[bucket][cleanId] = normalizedStatus
    else delete nextState.items[bucket][cleanId]
    nextState.updated_at = new Date().toISOString()
    try {
      const result = await github('/repos/' + REPO + '/contents/' + VERIFICATION_FILE, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMessage,
          content: encodeBase64(JSON.stringify(nextState, null, 2) + '\n'),
          sha: file.sha,
          branch: 'main'
        })
      })
      return { state: nextState, sha: result?.content?.sha || null }
    } catch (err) {
      lastError = err
      const msg = err instanceof Error ? err.message : String(err || '')
      if (!/409|conflict|does not match/i.test(msg) || attempt === 2) throw err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to update verification state.')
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
  })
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

    if (action === 'read_file') {
      const file = await readFile(String(body.path || ''), String(body.branch || 'main'))
      return json({ ok: true, ...file, bridge_version: BRIDGE_VERSION, stage: 'read_file' }, 200, req)
    }

    if (action === 'update_verification') {
      const result = await updateVerification(
        String(body.bucket || ''),
        String(body.id || ''),
        String(body.status ?? ''),
        body.message ? String(body.message) : undefined
      )
      return json({ ok: true, ...result, bridge_version: BRIDGE_VERSION, stage: 'update_verification' }, 200, req)
    }

    if (action === 'write_file') {
      await writeFile(String(body.path || ''), String(body.content || ''), String(body.message || 'Admin content update'), String(body.branch || 'main'))
      return json({ ok: true, bridge_version: BRIDGE_VERSION, stage: 'write_file' }, 200, req)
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
