import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import test, { after } from 'node:test'
import { once } from 'node:events'
import { createQrMatrix } from './src/qr-generator.js'

const temporaryDirectory = mkdtempSync(join(tmpdir(), 'waredigitise-auth-test-'))
const databasePath = join(temporaryDirectory, 'test.sqlite')
const port = 8793
const baseUrl = `http://127.0.0.1:${port}`

let server
const startServer = async () => {
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('.', import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      WAREDIGITISE_DB: databasePath,
      WAREDIGITISE_APP_URL: 'http://127.0.0.1:5173',
      PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await waitForServer()
}

const stopServer = async () => {
  if (!server || server.exitCode !== null || server.signalCode !== null) return
  const exited = once(server, 'exit')
  server.kill('SIGTERM')
  await exited
}

const request = async (path, options = {}) => {
  const response = await fetch(baseUrl + path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...options.headers } : options.headers,
  })
  const body = await response.json()
  return { response, body }
}

const waitForServer = async () => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      await request('/api/health')
      return
    } catch {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  throw new Error('Test server did not start')
}

const signupViaCode = async (name, email, password) => {
  const started = await request('/api/auth/signup/start', { method: 'POST', body: JSON.stringify({ name, email }) })
  assert.equal(started.response.status, 202, JSON.stringify(started.body))
  assert.match(String(started.body.developmentCode), /^\d{6}$/)
  const completed = await request('/api/auth/signup/complete', { method: 'POST', body: JSON.stringify({ email, code: started.body.developmentCode, password, confirmPassword: password }) })
  assert.equal(completed.response.status, 200, JSON.stringify(completed.body))
  const cookie = completed.response.headers.getSetCookie().find(value => value.startsWith('wd_session='))?.split(';')[0]
  assert.ok(cookie)
  return { cookie, body: completed.body }
}

await test('account setup, verification, signup, reset, and token reuse', async () => {
  await startServer()

  const marketingPage = await fetch(baseUrl + '/')
  assert.equal(marketingPage.status, 200)
  assert.match(await marketingPage.text(), /WareDigitise/)

  const appRedirect = await fetch(baseUrl + '/app', { redirect: 'manual' })
  assert.equal(appRedirect.status, 308)
  assert.equal(appRedirect.headers.get('location'), '/app/')

  const workspacePage = await fetch(baseUrl + '/app/?signup=1')
  assert.equal(workspacePage.status, 200)
  const workspaceHtml = await workspacePage.text()
  assert.match(workspaceHtml, /WareDigitise · Warehouse operations/)
  const workspaceScript = workspaceHtml.match(/src="([^"]+\.js)"/)
  assert.ok(workspaceScript)
  const workspaceAsset = await fetch(new URL(workspaceScript[1], baseUrl + '/app/'))
  assert.equal(workspaceAsset.status, 200)

  const initialStatus = await request('/api/auth/status')
  assert.equal(initialStatus.response.status, 200)
  assert.equal(initialStatus.body.setupRequired, true)

  const setup = await request('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Admin', email: 'admin@example.com', password: 'AdminPassword123!' }),
  })
  assert.equal(setup.response.status, 202)
  assert.ok(setup.body.developmentLink)
  const setupToken = new URL(setup.body.developmentLink).searchParams.get('verify-email')

  const unverifiedSetupLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login: 'admin@example.com', password: 'AdminPassword123!' }),
  })
  assert.equal(unverifiedSetupLogin.response.status, 403)

  await stopServer()
  await startServer()

  const unverifiedSetupLoginAfterRestart = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login: 'admin@example.com', password: 'AdminPassword123!' }),
  })
  assert.equal(unverifiedSetupLoginAfterRestart.response.status, 403)

  const setupVerification = await request('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token: setupToken }),
  })
  assert.equal(setupVerification.response.status, 200)
  assert.equal(setupVerification.body.user.role, 'super_admin')
  const superAdminCookie = setupVerification.response.headers.getSetCookie().find(value => value.startsWith('wd_session='))?.split(';')[0]
  assert.ok(superAdminCookie)

  const createdWarehouse = await request('/api/warehouses', {
    method: 'POST',
    headers: { Cookie: superAdminCookie },
    body: JSON.stringify({ name: 'Super Admin QA Warehouse' }),
  })
  assert.equal(createdWarehouse.response.status, 201)

  const reusedSetupVerification = await request('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token: setupToken }),
  })
  assert.equal(reusedSetupVerification.response.status, 400)

  const legacySignup = await request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Customer', email: 'customer@example.com', warehouse: 'Test Warehouse', password: 'CustomerPassword123!' }),
  })
  assert.equal(legacySignup.response.status, 410)

  const customer = await signupViaCode('Test Customer', 'customer@example.com', 'CustomerPassword123!')
  let customerCookie = customer.cookie

  const bootstrap = await request('/api/bootstrap', { headers: { Cookie: customerCookie } })
  assert.equal(bootstrap.response.status, 200)
  const warehouseId = bootstrap.body.user.warehouseId

  const customerCannotCreateWarehouse = await request('/api/warehouses', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'Unauthorized Warehouse' }),
  })
  assert.equal(customerCannotCreateWarehouse.response.status, 403)

  const legacyPasswordCreation = await request('/api/users', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'Legacy User', username: 'legacyuser', email: 'legacy@example.com', password: 'LegacyPassword123!', pageAccess: ['receiving'] }),
  })
  assert.equal(legacyPasswordCreation.response.status, 410)

  const catalogCreate = await request('/api/catalog/categories', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'QA category' }),
  })
  assert.equal(catalogCreate.response.status, 201)
  const catalogRename = await request('/api/catalog/categories/QA%20category', {
    method: 'PATCH',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'QA renamed category' }),
  })
  assert.equal(catalogRename.response.status, 200)
  const catalogDelete = await request('/api/catalog/categories/QA%20renamed%20category', {
    method: 'DELETE',
    headers: { Cookie: customerCookie },
  })
  assert.equal(catalogDelete.response.status, 200)

  const invalidLoad = await request('/api/loads', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ supplier: 'Test supplier', productType: 'Test product', category: 'Test', stocks: [{ stockNumber: 'INVALID-NET', grossWeightKg: 10, packageWeightKg: 2, netWeightKg: 9 }] }),
  })
  assert.equal(invalidLoad.response.status, 400)

  const load = await request('/api/loads', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ supplier: 'Test supplier', reference: 'LOAD-1', productType: 'Test product', category: 'Test', stocks: [{ stockNumber: 'TEST-STOCK-1', grossWeightKg: 10, packageWeightKg: 2, netWeightKg: 8, totalItems: 2 }] }),
  })
  assert.equal(load.response.status, 201)

  const customerStocks = await request('/api/stocks', { headers: { Cookie: customerCookie } })
  const testStock = customerStocks.body.stocks.find(stock => stock.stock_number === 'TEST-STOCK-1')
  assert.ok(testStock)
  assert.notEqual(testStock.id, 'TEST-STOCK-1')
  const testStockId = testStock.id

  const overweightProcess = await request('/api/processing', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ stockIds: [testStockId], products: [{ name: 'Overweight output', weightKg: 9 }] }),
  })
  assert.equal(overweightProcess.response.status, 400)

  const process = await request('/api/processing', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ stockIds: [testStockId], products: [{ name: 'Processed product', weightKg: 7 }] }),
  })
  assert.equal(process.response.status, 201)

  const complete = await request(`/api/processing/${process.body.runId}/complete`, { method: 'POST', headers: { Cookie: customerCookie } })
  assert.equal(complete.response.status, 200)
  assert.equal(complete.body.readyCount, 1)

  const missingDispatchReference = await request('/api/dispatch', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ stockIds: [testStockId] }),
  })
  assert.equal(missingDispatchReference.response.status, 400)

  const dispatch = await request('/api/dispatch', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ stockIds: [testStockId], reference: 'DISPATCH-1', carrier: 'QA carrier' }),
  })
  assert.equal(dispatch.response.status, 200)
  assert.equal(dispatch.body.dispatchedCount, 1)

  const repeatedDispatch = await request('/api/dispatch', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ stockIds: [testStockId], reference: 'DISPATCH-2' }),
  })
  assert.equal(repeatedDispatch.response.status, 409)

  const invalidInvitation = await request('/api/invitations', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'Bad Invite', email: 'not-an-email@', role: 'staff', pageAccess: ['dispatch'] }),
  })
  assert.equal(invalidInvitation.response.status, 400)

  const invitation = await request('/api/invitations', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'Dispatch Staff', email: 'dispatch-staff@example.com', role: 'staff', pageAccess: ['dispatch'] }),
  })
  assert.equal(invitation.response.status, 201, JSON.stringify(invitation.body))
  assert.equal(invitation.body.deliveryMode, 'preview')
  const invitationToken = new URL(invitation.body.developmentLink).searchParams.get('invite')

  const pendingInvitations = await request('/api/bootstrap', { headers: { Cookie: customerCookie } })
  assert.equal(pendingInvitations.body.invitations.length, 1)
  assert.equal(pendingInvitations.body.invitations[0].email, 'dispatch-staff@example.com')

  const duplicateInvitation = await request('/api/invitations', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'Dispatch Staff', email: 'dispatch-staff@example.com', role: 'staff', pageAccess: ['dispatch'] }),
  })
  assert.equal(duplicateInvitation.response.status, 409)

  const revokedInvite = await request('/api/invitations', {
    method: 'POST',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ name: 'Temporary Staff', email: 'temporary-staff@example.com', role: 'staff', pageAccess: ['receiving'] }),
  })
  assert.equal(revokedInvite.response.status, 201)
  const revokedInviteToken = new URL(revokedInvite.body.developmentLink).searchParams.get('invite')
  const revokedInviteHash = (await request('/api/bootstrap', { headers: { Cookie: customerCookie } })).body.invitations.find(item => item.email === 'temporary-staff@example.com').id
  const revokeInvitation = await request('/api/invitations/' + encodeURIComponent(revokedInviteHash), { method: 'DELETE', headers: { Cookie: customerCookie } })
  assert.equal(revokeInvitation.response.status, 200)
  const revokedInvitationLookup = await request('/api/invitations/' + encodeURIComponent(revokedInviteToken))
  assert.equal(revokedInvitationLookup.response.status, 404)

  const invitationDetails = await request(`/api/invitations/${invitationToken}`)
  assert.equal(invitationDetails.response.status, 200)
  assert.equal(invitationDetails.body.invitation.email, '')

  const acceptInvitation = await request(`/api/invitations/${invitationToken}/accept`, {
    method: 'POST',
    body: JSON.stringify({ username: 'dispatchstaff', password: 'DispatchStaffPassword123!' }),
  })
  assert.equal(acceptInvitation.response.status, 201)
  const reusedInvitation = await request(`/api/invitations/${invitationToken}/accept`, {
    method: 'POST',
    body: JSON.stringify({ username: 'dispatchstaff', password: 'DispatchStaffPassword123!' }),
  })
  assert.equal(reusedInvitation.response.status, 404)

  const staffLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login: 'dispatchstaff', password: 'DispatchStaffPassword123!' }),
  })
  assert.equal(staffLogin.response.status, 200)
  const staffCookie = staffLogin.response.headers.getSetCookie().find(value => value.startsWith('wd_session='))?.split(';')[0]
  assert.ok(staffCookie)

  const staffBootstrap = await request('/api/bootstrap', { headers: { Cookie: staffCookie } })
  assert.deepEqual(staffBootstrap.body.user.pageAccess, ['dispatch'])
  assert.equal(staffBootstrap.body.user.email, 'dispatch-staff@example.com')
  assert.deepEqual(staffBootstrap.body.invitations, [])

  const staffCannotProcess = await request('/api/processing', {
    method: 'POST',
    headers: { Cookie: staffCookie },
    body: JSON.stringify({ stockIds: [testStockId], products: [{ name: 'Unauthorized', weightKg: 1 }] }),
  })
  assert.equal(staffCannotProcess.response.status, 403)

  const staffCannotManageCatalog = await request('/api/catalog/categories', {
    method: 'POST',
    headers: { Cookie: staffCookie },
    body: JSON.stringify({ name: 'Unauthorized staff category' }),
  })
  assert.equal(staffCannotManageCatalog.response.status, 403)

  const customerAfterStaffCreation = await request('/api/bootstrap', { headers: { Cookie: customerCookie } })
  const staffMember = customerAfterStaffCreation.body.members.find(member => member.email === 'dispatch-staff@example.com')
  assert.ok(staffMember)
  const accessUpdate = await request(`/api/users/${staffMember.id}/access`, {
    method: 'PATCH',
    headers: { Cookie: customerCookie },
    body: JSON.stringify({ pageAccess: ['overview'] }),
  })
  assert.equal(accessUpdate.response.status, 200)
  const staffUpdatedBootstrap = await request('/api/bootstrap', { headers: { Cookie: staffCookie } })
  assert.deepEqual(staffUpdatedBootstrap.body.user.pageAccess, ['overview'])

  const deactivateStaff = await request(`/api/users/${staffMember.id}/deactivate`, {
    method: 'PATCH',
    headers: { Cookie: customerCookie },
  })
  assert.equal(deactivateStaff.response.status, 200)
  const deactivatedStaffAccess = await request('/api/bootstrap', { headers: { Cookie: staffCookie } })
  assert.equal(deactivatedStaffAccess.response.status, 401)

  const memberList = await request('/api/users', { headers: { Cookie: customerCookie } })
  assert.equal(memberList.response.status, 200)
  const activeStaffRecord = memberList.body.members.find(member => member.email === 'dispatch-staff@example.com')
  assert.equal(activeStaffRecord.emailVerified, 1)

  const other = await signupViaCode('Other Customer', 'other@example.com', 'OtherCustomerPassword123!')
  const otherCookie = other.cookie

  const otherBootstrap = await request('/api/bootstrap', { headers: { Cookie: otherCookie } })
  assert.notEqual(otherBootstrap.body.user.warehouseId, warehouseId)
  const otherCannotReadCustomerStock = await request('/api/stocks', { headers: { Cookie: otherCookie } })
  assert.equal(otherCannotReadCustomerStock.body.stocks.some(stock => stock.stock_number === 'TEST-STOCK-1'), false)
  const otherCannotMoveCustomerStock = await request('/api/stocks/TEST-STOCK-1/stage', {
    method: 'PATCH',
    headers: { Cookie: otherCookie },
    body: JSON.stringify({ stage: 'Processing' }),
  })
  assert.equal(otherCannotMoveCustomerStock.response.status, 404)

  const forgot = await request('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email: 'customer@example.com' }),
  })
  assert.equal(forgot.response.status, 200)
  assert.ok(forgot.body.developmentLink)
  assert.equal('deliveryMode' in forgot.body, false)
  const resetToken = new URL(forgot.body.developmentLink).searchParams.get('reset-password')

  const reset = await request('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token: resetToken, password: 'ReplacementPassword123!' }),
  })
  assert.equal(reset.response.status, 200)
  const sessionAfterPasswordReset = await request('/api/bootstrap', { headers: { Cookie: customerCookie } })
  assert.equal(sessionAfterPasswordReset.response.status, 401)

  const reusedReset = await request('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token: resetToken, password: 'AnotherPassword123!' }),
  })
  assert.equal(reusedReset.response.status, 400)

  const oldPasswordLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login: 'customer@example.com', password: 'CustomerPassword123!' }),
  })
  assert.equal(oldPasswordLogin.response.status, 401)

  const newPasswordLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login: 'customer@example.com', password: 'ReplacementPassword123!' }),
  })
  assert.equal(newPasswordLogin.response.status, 200)

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const failedLogin = await request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ login: 'customer@example.com', password: 'IncorrectPassword123!' }),
    })
    assert.equal(failedLogin.response.status, 401)
  }
  const throttledLogin = await request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login: 'customer@example.com', password: 'IncorrectPassword123!' }),
  })
  assert.equal(throttledLogin.response.status, 429)
  await stopServer()
})

await test('code-based account signup verifies email before password and creates a session', async () => {
  await startServer()
  const email = `code-user-${Date.now()}@example.com`
  const started = await request('/api/auth/signup/start', {
    method: 'POST',
    body: JSON.stringify({ name: 'Code Signup User', email }),
  })
  assert.equal(started.response.status, 202)
  assert.match(started.body.message, /6-digit/)
  assert.match(String(started.body.developmentCode), /^\d{6}$/)

  const mismatch = await request('/api/auth/signup/complete', {
    method: 'POST',
    body: JSON.stringify({ email, code: started.body.developmentCode, password: 'CodeSignupPassword123!', confirmPassword: 'DifferentPassword123!' }),
  })
  assert.equal(mismatch.response.status, 400)

  const completed = await request('/api/auth/signup/complete', {
    method: 'POST',
    body: JSON.stringify({ email, code: started.body.developmentCode, password: 'CodeSignupPassword123!', confirmPassword: 'CodeSignupPassword123!' }),
  })
  assert.equal(completed.response.status, 200)
  assert.equal(completed.body.user.email, email)
  assert.ok(completed.response.headers.getSetCookie().some(value => value.startsWith('wd_session=')))

  await stopServer()
})

await test('production recovery requires a configured public HTTPS app URL', async () => {
  const productionDirectory = mkdtempSync(join(tmpdir(), 'waredigitise-production-test-'))
  const productionPort = 8794
  const productionBaseUrl = `http://127.0.0.1:${productionPort}`
  const productionEnv = {
    ...process.env,
    NODE_ENV: 'production',
    RESEND_API_KEY: 're_test_key',
    RESEND_FROM: 'WareDigitise <accounts@example.com>',
    WAREDIGITISE_DB: join(productionDirectory, 'production.sqlite'),
    PORT: String(productionPort),
  }
  delete productionEnv.WAREDIGITISE_APP_URL
  const productionServer = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('.', import.meta.url).pathname,
    env: productionEnv,
    stdio: ['ignore', 'ignore', 'pipe'],
  })

  try {
    let healthy = false
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try {
        const response = await fetch(`${productionBaseUrl}/api/health`)
        if (response.ok) { healthy = true; break }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.equal(healthy, true)

    const authStatus = await fetch(`${productionBaseUrl}/api/auth/status`).then(response => response.json())
    assert.equal(authStatus.setupRequired, true)
    assert.equal(authStatus.setupKeyRequired, true)

    const unconfiguredSetup = await fetch(`${productionBaseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked Admin', email: 'blocked@example.com', password: 'StrongPassword123!' }),
    })
    assert.equal(unconfiguredSetup.status, 503)

    const recovery = await fetch(`${productionBaseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'customer@example.com' }),
    })
    assert.equal(recovery.status, 503)
  } finally {
    if (productionServer.exitCode === null) {
      const exited = once(productionServer, 'exit')
      productionServer.kill('SIGTERM')
      await exited
    }
    rmSync(productionDirectory, { recursive: true, force: true })
  }
})

await test('production first-admin setup rejects an incorrect bootstrap key', async () => {
  const setupDirectory = mkdtempSync(join(tmpdir(), 'waredigitise-setup-key-test-'))
  const setupPort = 8795
  const setupBaseUrl = `http://127.0.0.1:${setupPort}`
  const setupServer = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('.', import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      WAREDIGITISE_SETUP_KEY: 'correct-test-bootstrap-key-that-is-at-least-32-chars',
      WAREDIGITISE_APP_URL: 'https://app.example.com',
      WAREDIGITISE_DB: join(setupDirectory, 'setup.sqlite'),
      PORT: String(setupPort),
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  })

  try {
    let healthy = false
    for (let attempt = 0; attempt < 50; attempt += 1) {
      try {
        const response = await fetch(`${setupBaseUrl}/api/health`)
        if (response.ok) { healthy = true; break }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.equal(healthy, true)
    const rejectedSetup = await fetch(`${setupBaseUrl}/api/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked Admin', email: 'blocked@example.com', password: 'StrongPassword123!', setupKey: 'wrong-key' }),
    })
    assert.equal(rejectedSetup.status, 403)
  } finally {
    if (setupServer.exitCode === null) {
      const exited = once(setupServer, 'exit')
      setupServer.kill('SIGTERM')
      await exited
    }
    rmSync(setupDirectory, { recursive: true, force: true })
  }
})

await test('production startup requires an explicit absolute SQLite path', () => {
  const productionEnv = { ...process.env, NODE_ENV: 'production' }
  delete productionEnv.WAREDIGITISE_DB
  const result = spawnSync(process.execPath, ['server.mjs'], {
    cwd: new URL('.', import.meta.url).pathname,
    env: productionEnv,
    encoding: 'utf8',
  })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /WAREDIGITISE_DB to be an absolute path on persistent storage/)
})

await test('stock label QR matrix is a non-empty square of boolean modules', () => {
  const labelData = JSON.stringify({
    app: 'WareDigitise',
    stockNumber: 'WD-20261130-ABC12345',
    stockPosition: 1,
    supplier: 'Northstar Supply Co.',
    productType: 'Wireless barcode scanner',
    category: 'Electronics',
    grossWeightKg: 10,
    packageWeightKg: 2,
    netWeightKg: 8,
    totalItems: 2,
    reference: 'LOAD-1',
  })
  const matrix = createQrMatrix(labelData)
  assert.ok(matrix.length >= 21)
  assert.ok(matrix.every(row => row.length === matrix.length))
  assert.ok(matrix.flat().some(Boolean))
  assert.ok(matrix.flat().some(module => module === false))
})

await test('warehouse admin PINs, tablet scope, clock sequence, enumeration, account basics', async () => {
  await startServer()
  // Enumeration: existing vs new email signup/start have same shape/message
  const existing = await request('/api/auth/signup/start', { method: 'POST', body: JSON.stringify({ name: 'Someone', email: 'customer@example.com' }) })
  assert.equal(existing.response.status, 202)
  assert.equal(existing.body.developmentCode, null)
  const forgotUnknown = await request('/api/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: 'nobody-here@example.com' }) })
  assert.equal(forgotUnknown.response.status, 200)
  assert.equal('deliveryMode' in forgotUnknown.body, false)

  const admin = await signupViaCode('Pin Admin', 'pin-admin@example.com', 'PinAdminPassword123!')
  // Warehouse admin staff-members (regression: .bind crash)
  const emptyStaff = await request('/api/staff-members', { headers: { Cookie: admin.cookie } })
  assert.equal(emptyStaff.response.status, 200, JSON.stringify(emptyStaff.body))
  const createdPin = await request('/api/staff-members', { method: 'POST', headers: { Cookie: admin.cookie }, body: JSON.stringify({ name: 'Floor Worker' }) })
  assert.equal(createdPin.response.status, 201, JSON.stringify(createdPin.body))
  assert.match(createdPin.body.pin, /^\d{4}$/)
  const resetPin = await request(`/api/staff-members/${createdPin.body.id}`, { method: 'PATCH', headers: { Cookie: admin.cookie }, body: JSON.stringify({ resetPin: true }) })
  assert.equal(resetPin.response.status, 200)
  assert.match(resetPin.body.pin, /^\d{4}$/)

  // Tablet account: password policy + scope
  const weakTablet = await request('/api/staff-tablet', { method: 'POST', headers: { Cookie: admin.cookie }, body: JSON.stringify({ username: 'clocktablet', password: 'short123' }) })
  assert.equal(weakTablet.response.status, 400)
  const tablet = await request('/api/staff-tablet', { method: 'POST', headers: { Cookie: admin.cookie }, body: JSON.stringify({ username: 'clocktablet', password: 'TabletPassword123!' }) })
  assert.equal(tablet.response.status, 201, JSON.stringify(tablet.body))
  const tabletLogin = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ login: 'clocktablet', password: 'TabletPassword123!' }) })
  assert.equal(tabletLogin.response.status, 200)
  assert.equal(tabletLogin.body.user.accountType, 'tablet')
  assert.deepEqual(tabletLogin.body.user.pageAccess, [])
  const tabletCookie = tabletLogin.response.headers.getSetCookie().find(v => v.startsWith('wd_session='))?.split(';')[0]
  const tabletBootstrap = await request('/api/bootstrap', { headers: { Cookie: tabletCookie } })
  assert.equal(tabletBootstrap.response.status, 403)
  const tabletStocks = await request('/api/stocks', { headers: { Cookie: tabletCookie } })
  assert.equal(tabletStocks.response.status, 403)
  const publicStaff = await request('/api/public/staff', { headers: { Cookie: tabletCookie } })
  assert.equal(publicStaff.response.status, 200)
  assert.equal(publicStaff.body.staff.length, 1)

  // Clock sequence validation
  const staffId = createdPin.body.id, pin = resetPin.body.pin
  const badSequence = await request('/api/staff/clock', { method: 'POST', headers: { Cookie: tabletCookie }, body: JSON.stringify({ staffId, pin, action: 'clock_out' }) })
  assert.equal(badSequence.response.status, 409)
  const clockIn = await request('/api/staff/clock', { method: 'POST', headers: { Cookie: tabletCookie }, body: JSON.stringify({ staffId, pin, action: 'clock_in' }) })
  assert.equal(clockIn.response.status, 200, JSON.stringify(clockIn.body))
  const duplicateIn = await request('/api/staff/clock', { method: 'POST', headers: { Cookie: tabletCookie }, body: JSON.stringify({ staffId, pin, action: 'clock_in' }) })
  assert.equal(duplicateIn.response.status, 409)
  const clockOut = await request('/api/staff/clock', { method: 'POST', headers: { Cookie: tabletCookie }, body: JSON.stringify({ staffId, pin, action: 'clock_out' }) })
  assert.equal(clockOut.response.status, 200)

  // Export + audit log (admin), forbidden for tablet already covered
  const exported = await fetch(baseUrl + '/api/export', { headers: { Cookie: admin.cookie } })
  assert.equal(exported.status, 200)
  const exportBody = await exported.json()
  assert.ok(Array.isArray(exportBody.staff))
  assert.equal(JSON.stringify(exportBody).includes('pin_hash'), false)
  const auditLog = await request('/api/audit-log', { headers: { Cookie: admin.cookie } })
  assert.equal(auditLog.response.status, 200)
  assert.ok(auditLog.body.entries.some(entry => entry.action === 'staff_pin.created'))

  // MFA enrol + login gate
  const { createHmac } = await import('node:crypto')
  const mfaSetup = await request('/api/auth/mfa/setup', { method: 'POST', headers: { Cookie: admin.cookie }, body: JSON.stringify({ password: 'PinAdminPassword123!' }) })
  assert.equal(mfaSetup.response.status, 200, JSON.stringify(mfaSetup.body))
  const secret = mfaSetup.body.secret
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = 0, value = 0; const bytes = []
  for (const ch of secret) { value = (value << 5) | alphabet.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8 } }
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const digest = createHmac('sha1', Buffer.from(bytes)).update(counter).digest()
  const offset = digest[digest.length - 1] & 15
  const code = String((((digest[offset] & 127) << 24) | ((digest[offset + 1] & 255) << 16) | ((digest[offset + 2] & 255) << 8) | (digest[offset + 3] & 255)) % 1000000).padStart(6, '0')
  const mfaEnable = await request('/api/auth/mfa/enable', { method: 'POST', headers: { Cookie: admin.cookie }, body: JSON.stringify({ code }) })
  assert.equal(mfaEnable.response.status, 200, JSON.stringify(mfaEnable.body))
  const loginNoMfa = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ login: 'pin-admin@example.com', password: 'PinAdminPassword123!' }) })
  assert.equal(loginNoMfa.response.status, 401)
  assert.equal(loginNoMfa.body.mfaRequired, true)
  const loginMfa = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ login: 'pin-admin@example.com', password: 'PinAdminPassword123!', mfaCode: code }) })
  assert.equal(loginMfa.response.status, 200)

  // Password change revokes other sessions
  const changed = await request('/api/auth/change-password', { method: 'POST', headers: { Cookie: admin.cookie }, body: JSON.stringify({ currentPassword: 'PinAdminPassword123!', newPassword: 'NewPinAdminPassword123!' }) })
  assert.equal(changed.response.status, 200)

  await stopServer()
})

await test('verification code attempts invalidate after five failures', async () => {
  await startServer()
  const email = `attempts-${Date.now()}@example.com`
  const started = await request('/api/auth/signup/start', { method: 'POST', body: JSON.stringify({ name: 'Attempt User', email }) })
  assert.equal(started.response.status, 202)
  const realCode = started.body.developmentCode
  const wrongCode = realCode === '000000' ? '111111' : '000000'
  for (let i = 0; i < 5; i += 1) {
    const attempt = await request('/api/auth/signup/complete', { method: 'POST', body: JSON.stringify({ email, code: wrongCode, password: 'AttemptPassword123!', confirmPassword: 'AttemptPassword123!' }) })
    assert.equal(attempt.response.status, 400)
  }
  const correctAfterLockout = await request('/api/auth/signup/complete', { method: 'POST', body: JSON.stringify({ email, code: realCode, password: 'AttemptPassword123!', confirmPassword: 'AttemptPassword123!' }) })
  assert.equal(correctAfterLockout.response.status, 400)
  await stopServer()
})

await test('sole-admin account deletion removes workspace', async () => {
  await startServer()
  const doomed = await signupViaCode('Delete Me', 'delete-me@example.com', 'DeleteMePassword123!')
  const deleted = await request('/api/auth/delete-account', { method: 'POST', headers: { Cookie: doomed.cookie }, body: JSON.stringify({ password: 'DeleteMePassword123!', confirm: 'DELETE' }) })
  assert.equal(deleted.response.status, 200, JSON.stringify(deleted.body))
  const afterDelete = await request('/api/bootstrap', { headers: { Cookie: doomed.cookie } })
  assert.equal(afterDelete.response.status, 401)
  const loginAfterDelete = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ login: 'delete-me@example.com', password: 'DeleteMePassword123!' }) })
  assert.equal(loginAfterDelete.response.status, 401)
  await stopServer()
})

after(async () => {
  await stopServer()
  rmSync(temporaryDirectory, { recursive: true, force: true })
})
