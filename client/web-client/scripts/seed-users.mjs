#!/usr/bin/env node
/**
 * Seed GATEGUARD administrator accounts through the Supabase Admin API.
 *
 * Required environment variables:
 *   SUPABASE_SERVICE_ROLE_KEY  (never commit; do not expose to the browser)
 *   SUPABASE_SEED_PASSWORD     (initial password for the seeded accounts)
 *
 * Supabase URL is read from SUPABASE_URL / VITE_SUPABASE_URL or client/web-client/.env.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const webClientDir = path.resolve(scriptDir, '..')
const envPath = path.join(webClientDir, '.env')

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {}
  const values = {}
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const index = line.indexOf('=')
    if (index <= 0) continue
    const key = line.slice(0, index).trim()
    let value = line.slice(index + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    values[key] = value
  }
  return values
}

const fileEnv = readEnvFile(envPath)
const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || fileEnv.SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '').trim()
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
const seedPassword = process.env.SUPABASE_SEED_PASSWORD || ''
const publishableKey = (fileEnv.SUPABASE_PUBLISHABLE_KEY || fileEnv.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()

if (!supabaseUrl) {
  console.error('Missing Supabase URL. Set SUPABASE_URL or add it to client/web-client/.env.')
  process.exit(1)
}
if (!serviceRoleKey) {
  console.error('Missing SUPABASE_SERVICE_ROLE_KEY. Provide it in your shell for this command only; never commit it or expose it to the browser.')
  process.exit(1)
}
if (serviceRoleKey === publishableKey) {
  console.error('SUPABASE_SERVICE_ROLE_KEY must be the service-role key, not the publishable key. Seeding auth users requires the service-role key.')
  process.exit(1)
}
if (!seedPassword || seedPassword.length < 8) {
  console.error('Set SUPABASE_SEED_PASSWORD to a password of at least 8 characters for the seeded accounts.')
  process.exit(1)
}

// Replace these details if you want different seeded administrator accounts.
const SEED_USERS = [
  { email: 'elfrenjamescoopera@gmail.com', fullName: 'Adrian Velasco', contactNumber: '+63 917 100 2001', role: 'Super Admin', status: 'Active' },
  { email: 'sophia.reyes@gatevision.ph', fullName: 'Sophia Reyes', contactNumber: '+63 917 100 2002', role: 'System Admin', status: 'Active' },
  { email: 'daniel.navarro@gatevision.ph', fullName: 'Daniel Navarro', contactNumber: '+63 917 100 2003', role: 'Security Personnel', status: 'Active' },
  { email: 'grace.flores@gatevision.ph', fullName: 'Grace Flores', contactNumber: '+63 917 100 2004', role: 'Gate Operator', status: 'Active' },
  { email: 'marco.aquino@gatevision.ph', fullName: 'Marco Aquino', contactNumber: '+63 917 100 2005', role: 'Viewer', status: 'Inactive' },
]

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function findAuthUserByEmail(email) {
  const normalized = email.toLowerCase()
  for (let page = 1; page <= 100; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    const users = data?.users || []
    const match = users.find(user => user.email?.toLowerCase() === normalized)
    if (match) return match
    if (users.length < 1000) return null
  }
  throw new Error('Unable to scan all auth users while looking up an email.')
}

async function seedUser(account) {
  const email = account.email.toLowerCase()
  let user = await findAuthUserByEmail(email)
  let created = false

  if (user) {
    const { data, error } = await supabase.auth.admin.updateUserById(user.id, {
      password: seedPassword,
      email_confirm: true,
      user_metadata: {
        full_name: account.fullName,
        contact_number: account.contactNumber,
      },
    })
    if (error) throw error
    user = data.user
  } else {
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password: seedPassword,
      email_confirm: true,
      user_metadata: {
        full_name: account.fullName,
        contact_number: account.contactNumber,
      },
    })
    if (error) throw error
    user = data.user
    created = true
  }

  if (!user) throw new Error(`Supabase did not return an auth user for ${email}.`)

  const { error: profileError } = await supabase
    .from('profiles')
    .upsert({
      id: user.id,
      email,
      full_name: account.fullName,
      contact_number: account.contactNumber,
      role: account.role,
      status: account.status,
    }, { onConflict: 'id' })

  if (profileError) {
    throw new Error(`Auth user ${email} was saved, but the profile could not be seeded: ${profileError.message}. Apply supabase/migrations/20261226000000_profiles.sql first.`)
  }

  console.log(`${created ? 'Created' : 'Updated'} ${account.role} account: ${email} (${account.status})`)
}

async function main() {
  console.log(`Seeding ${SEED_USERS.length} GATEGUARD users into Supabase...`)
  for (const account of SEED_USERS) {
    await seedUser(account)
  }
  console.log('Done. Seeded accounts can sign in with the password from SUPABASE_SEED_PASSWORD.')
}

main().catch((error) => {
  console.error('User seed failed:', error?.message || String(error))
  process.exit(1)
})
